import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { config } from './config/env.ts';
import { db, evaluateJobWorkerMatch } from './database/db.ts';
import { DbOperations } from './database/operations.ts';
import {
  getServiceAdminClient,
  getSupabaseAnonClient,
  isPostgresPoolConfigured,
  isSupabaseAdminConfigured,
  isSupabaseAuthConfigured,
} from './database/supabase.ts';
import { BackupService } from './database/backup.ts';
import { logger } from './services/logger.ts';
import { StorageService, upload } from './services/storageService.ts';
import { runBackendTestSuite } from './tests/backendTests.ts';
import {
  authenticate,
  optionalAuthenticate,
  verifyAccessToken,
  signServerSessionToken,
  AuthenticatedRequest,
} from './middleware/auth.ts';
import { requireRole } from './middleware/rbac.ts';
import {
  checkDiaryOwnership,
  checkApplicationAccess,
  checkComplaintAccess,
  checkDocumentAccess,
} from './middleware/rls.ts';
import { rateLimiter, authRateLimiter } from './middleware/rateLimiter.ts';
import { sanitizeBody, validateJobPayload, validateDiaryPayload } from './middleware/validator.ts';
import {
  JobPosting,
  WorkDiaryEntry,
  Complaint,
  AuditLog,
  JobNotification,
  EvidenceItem,
  AccountAppeal,
} from '../types/index.ts';
import { TrustSafetyEngine } from './services/trustSafetyEngine.ts';
import { GovernmentContentEngine } from './services/governmentContentEngine.ts';
import { BackgroundJobService } from './services/backgroundJobs.ts';

function normalizeIndianPhoneE164(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

function paginate<T>(items: T[], pageRaw: any, limitRaw: any, defaultLimit = 50) {
  const page = Math.max(1, Number(pageRaw) || 1);
  const limit = Math.min(100, Math.max(1, Number(limitRaw) || defaultLimit));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (page - 1) * limit;
  return {
    items: items.slice(offset, offset + limit),
    total,
    page,
    limit,
    totalPages,
  };
}

export interface KaamSaathiServerInstance {
  app: express.Express;
  server: http.Server;
  wss: WebSocketServer;
  close: () => Promise<void>;
}

export function createKaamSaathiServer(options?: {
  rateLimitOverrides?: {
    globalMaxRequests?: number;
    authMaxRequests?: number;
    authWindowMs?: number;
  };
}): KaamSaathiServerInstance {
  const app = express();
  if (config.trustProxyHops > 0) app.set('trust proxy', config.trustProxyHops);
  const server = http.createServer(app);

  // Security Headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Request-Id', `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(sanitizeBody);

  app.use(
    '/api',
    rateLimiter({
      windowMs: 60 * 1000,
      maxRequests: options?.rateLimitOverrides?.globalMaxRequests ?? 240,
    })
  );

  const sensitiveAuthLimiter = options?.rateLimitOverrides?.authMaxRequests
    ? rateLimiter({
        windowMs: options.rateLimitOverrides.authWindowMs ?? 60 * 1000,
        maxRequests: options.rateLimitOverrides.authMaxRequests,
        message: 'Too many authentication attempts. Please wait before retrying.',
      })
    : authRateLimiter;

  const ai = config.geminiApiKey
    ? new GoogleGenAI({
        apiKey: config.geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      })
    : null;

  // --- SECURE WEBSOCKET REAL-TIME NOTIFICATION ENGINE ---
  // Bound WebSocket memory/connection exposure. Clients should exchange small
  // control messages only; application data is fetched through authenticated APIs.
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
    perMessageDeflate: false,
  });
  const wsClients = new Map<string, Set<WebSocket>>();
  const wsIpConnections = new Map<string, number>();
  const MAX_WS_CONNECTIONS_PER_IP = 20;
  const MAX_WS_CONNECTIONS_PER_USER = 5;
  const configuredWebSocketOrigins = [
    config.appUrl,
    ...(process.env.WEBSITE_URL || '').split(','),
    ...(process.env.WS_ALLOWED_ORIGINS || '').split(','),
  ];
  const allowedWebSocketOrigins = new Set(configuredWebSocketOrigins
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      try { return new URL(value).origin; } catch { return ''; }
    })
    .filter(Boolean));

  // Validate browser origins before completing the WebSocket handshake.
  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (origin) {
      let normalizedOrigin = '';
      try {
        normalizedOrigin = new URL(origin).origin;
      } catch {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        // socket.end() gracefully closes after sending the 403 response.
        return;
      }

      if (!allowedWebSocketOrigins.has(normalizedOrigin)) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        // socket.end() gracefully closes after sending the 403 response.
        return;
      }
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  async function bindSocketToUser(ws: WebSocket, userId: string) {
    if (!wsClients.has(userId)) {
      wsClients.set(userId, new Set());
    }
    const userSockets = wsClients.get(userId)!;
    if (!userSockets.has(ws) && userSockets.size >= MAX_WS_CONNECTIONS_PER_USER) {
      ws.close(4429, 'User connection limit exceeded');
      return;
    }
    userSockets.add(ws);

    try {
      const [workerNotifs, prefs] = await Promise.all([
        DbOperations.listNotifications(userId),
        DbOperations.getWorkerPreferences(userId),
      ]);

      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'INIT_STATE',
            userId,
            notifications: workerNotifs,
            unreadCount: workerNotifs.filter((n) => !n.read).length,
            preferences: prefs,
          })
        );
      }
    } catch (err) {
      logger.warn('Failed to load WebSocket initial state', { metadata: { userId, error: String(err) } });
    }
  }

  wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage) => {
    const origin = req.headers.origin;
    // A browser Origin must always match an explicit allowlist. An empty or
    // malformed allowlist therefore fails closed instead of silently allowing all sites.
    if (origin && !allowedWebSocketOrigins.has(origin)) {
      ws.close(4403, 'Origin not allowed');
      return;
    }

    const connectionIp = req.socket.remoteAddress || 'unknown-ip';
    const currentIpConnections = wsIpConnections.get(connectionIp) || 0;
    if (currentIpConnections >= MAX_WS_CONNECTIONS_PER_IP) {
      ws.close(4429, 'Connection limit exceeded');
      return;
    }
    wsIpConnections.set(connectionIp, currentIpConnections + 1);
    let connectionCountReleased = false;
    const releaseIpConnection = () => {
      if (connectionCountReleased) return;
      connectionCountReleased = true;
      const count = wsIpConnections.get(connectionIp) || 0;
      if (count <= 1) wsIpConnections.delete(connectionIp);
      else wsIpConnections.set(connectionIp, count - 1);
    };

    let boundUserId: string | null = null;

    // Authentication is sent in the first IDENTIFY message over the WebSocket.
    // Do not accept bearer tokens in query strings: URLs can leak into proxy logs,
    // browser history, telemetry and monitoring systems.

    // Require authentication within 5 seconds after connection.
    const authTimeout = setTimeout(() => {
      if (!boundUserId && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'AUTH_ERROR', code: 'AUTH_REQUIRED', error: 'Authentication token required.' }));
        ws.close(4401, 'Authentication timeout');
      }
    }, 5000);

    ws.on('message', async (raw: string) => {
      try {
        const data = JSON.parse(raw.toString());

        if (data.type === 'IDENTIFY') {
          if (!data.token || typeof data.token !== 'string') {
            logger.security('WebSocket impersonation/unauthenticated IDENTIFY blocked', {
              ip: req.socket.remoteAddress,
              metadata: { claimedUserId: data.userId || null },
            });
            ws.send(
              JSON.stringify({
                type: 'AUTH_ERROR',
                code: 'AUTH_REQUIRED',
                error: 'WebSocket IDENTIFY requires a verified JWT token. Raw userId claims are rejected.',
              })
            );
            ws.close(4401, 'Authentication required');
            return;
          }

          const verified = await verifyAccessToken(data.token);
          if (!verified) {
            logger.security('WebSocket forged token rejected', {
              ip: req.socket.remoteAddress,
            });
            ws.send(
              JSON.stringify({
                type: 'AUTH_ERROR',
                code: 'INVALID_TOKEN',
                error: 'Invalid or forged WebSocket token.',
              })
            );
            ws.close(4401, 'Invalid token');
            return;
          }

          // Block impersonation if client explicitly tries to claim a different userId
          if (data.userId && data.userId !== verified.user.id) {
            logger.security('WebSocket user impersonation attempt blocked', {
              actorId: verified.user.id,
              ip: req.socket.remoteAddress,
              metadata: { attemptedTargetUserId: data.userId },
            });
            ws.send(
              JSON.stringify({
                type: 'AUTH_ERROR',
                code: 'IMPERSONATION_BLOCKED',
                error: 'Impersonation blocked: token identity does not match requested userId.',
              })
            );
            ws.close(4403, 'Impersonation blocked');
            return;
          }

          clearTimeout(authTimeout);
          if (boundUserId && boundUserId !== verified.user.id && wsClients.has(boundUserId)) {
            const previousSockets = wsClients.get(boundUserId)!;
            previousSockets.delete(ws);
            if (previousSockets.size === 0) wsClients.delete(boundUserId);
          }
          boundUserId = verified.user.id;
          await bindSocketToUser(ws, boundUserId);
        } else if (data.type === 'PING') {
          if (!boundUserId) {
            ws.send(JSON.stringify({ type: 'AUTH_ERROR', code: 'AUTH_REQUIRED' }));
            ws.close(4401, 'Unauthenticated');
            return;
          }
          ws.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
        }
      } catch (err) {
        logger.warn('WebSocket message error:', { metadata: { error: String(err) } });
      }
    });

    ws.on('close', () => {
      releaseIpConnection();
      clearTimeout(authTimeout);
      if (boundUserId && wsClients.has(boundUserId)) {
        wsClients.get(boundUserId)!.delete(ws);
        if (wsClients.get(boundUserId)!.size === 0) {
          wsClients.delete(boundUserId);
        }
      }
    });
    ws.on('error', () => {
      releaseIpConnection();
    });
  });

  async function broadcastJobMatchNotifications(job: JobPosting): Promise<JobNotification[]> {
    const generatedNotifs: JobNotification[] = [];
    const [users, workerProfiles, allPrefs] = await Promise.all([
      DbOperations.listUsers(),
      DbOperations.listWorkerProfiles(),
      DbOperations.listWorkerAlertPreferences(),
    ]);

    for (const worker of users) {
      if (worker.role !== 'worker') continue;
      const profile = workerProfiles.find((w) => w.userId === worker.id);
      if (!profile) continue;

      const prefs = allPrefs.find((p) => p.userId === worker.id) || {
        userId: worker.id,
        enabled: true,
        preferredTrades: [profile.occupation],
        maxRadiusKm: 25,
        minDailyWage: Math.max(0, Number(profile.expectedDailyWage) || 0),
        alertSound: true,
      };

      if (!prefs.enabled) continue;

      const matchResult = evaluateJobWorkerMatch(job, profile, prefs);
      if (matchResult.isMatch) {
        const notif: JobNotification = {
          id: `notif_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
          workerId: worker.id,
          jobId: job.id,
          jobTitle: job.title,
          occupation: job.occupation,
          employerName: job.employerName,
          wageAmount: job.wageAmount,
          locationArea: `${job.location.area}, ${job.location.city}`,
          distanceKm: matchResult.distanceKm,
          matchReasons: matchResult.reasons,
          matchScorePercent: matchResult.scorePercent,
          read: false,
          createdAt: new Date().toISOString(),
        };

        generatedNotifs.push(notif);

        const targetSockets = wsClients.get(worker.id);
        if (targetSockets && targetSockets.size > 0) {
          const payload = JSON.stringify({
            type: 'NEW_JOB_ALERT',
            notification: notif,
            message: `New matching job: ${job.title} at ${job.location.area} (₹${job.wageAmount}/day)`,
          });
          for (const client of targetSockets) {
            if (client.readyState === WebSocket.OPEN) {
              client.send(payload);
            }
          }
        }
      }
    }

    if (generatedNotifs.length > 0) {
      await DbOperations.saveNotifications(generatedNotifs);
    }

    return generatedNotifs;
  }

  // --- HEALTH & CONFIGURATION ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      environment: config.nodeEnv,
      databaseBackend: db.getStorageBackend(),
      supabaseAuthConfigured: isSupabaseAuthConfigured(),
      supabaseAdminConfigured: isSupabaseAdminConfigured(),
      postgresConfigured: isPostgresPoolConfigured(),
      otpConfigured: config.otp.isConfigured,
    });
  });

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({
      supabaseConfigured: isSupabaseAuthConfigured(),
      otpConfigured: config.otp.isConfigured,
      otpProvider: config.otp.provider,
      demoModeEnabled: config.enableDemoMode,
      databaseBackend: db.getStorageBackend(),
    });
  });

  // --- AUTH & SESSION ENDPOINTS ---
  app.get('/api/auth/me', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const [workerProfile, employerProfile] = await Promise.all([
        user.role === 'worker' ? DbOperations.getWorkerProfile(user.id, req.userClient) : Promise.resolve(null),
        user.role === 'employer' ? DbOperations.getEmployerProfile(user.id, req.userClient) : Promise.resolve(null),
      ]);

      res.json({
        user,
        workerProfile,
        employerProfile,
      });
    } catch (err) {
      next(err);
    }
  });

  // Dev-only demo personas listing (never active in production)
  app.get('/api/auth/demo-personas', async (_req: Request, res: Response, next: NextFunction) => {
    if (config.isProduction || !config.enableDemoMode) {
      return res.status(403).json({
        error: 'Demo personas are disabled.',
        code: 'DEMO_DISABLED',
      });
    }
    try {
      const users = await DbOperations.listUsers();
      const personas = users.map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        city: u.city,
        state: u.state,
        phone: u.phone,
        status: u.status,
      }));
      res.json({ personas });
    } catch (err) {
      next(err);
    }
  });

  // Removed from production. Only issues a signed dev token when ENABLE_DEMO_MODE=true in non-production.
  app.post('/api/auth/switch-user', sensitiveAuthLimiter, async (req: Request, res: Response) => {
    if (config.isProduction || !config.enableDemoMode) {
      return res.status(403).json({
        error: 'Unauthenticated role switching is disabled in production. Use Supabase Auth sign-in.',
        code: 'DEMO_DISABLED',
      });
    }

    const { userId } = req.body;
    const user = await db.findUserById(String(userId || ''));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const accessToken = signServerSessionToken(user);

    await db.appendAuditLog({
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorId: user.id,
      actorRole: user.role,
      action: 'DEV_SESSION_TOKEN_ISSUED',
      details: `Issued signed dev token for ${user.name} (${user.role})`,
      ipAddress: req.ip || '127.0.0.1',
    });

    res.json({ success: true, accessToken, activeUser: user });
  });

  // Real Supabase Email/Password Login
  app.post('/api/auth/login', sensitiveAuthLimiter, async (req: Request, res: Response) => {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    if (!isSupabaseAuthConfigured()) {
      return res.status(503).json({
        configured: false,
        status: 'auth_setup_pending',
        error: 'Supabase Auth is not configured yet. Set SUPABASE_URL and SUPABASE_ANON_KEY.',
      });
    }

    try {
      const sb = getSupabaseAnonClient();
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.session) {
        return res.status(401).json({ error: error?.message || 'Invalid credentials.' });
      }

      const verified = await verifyAccessToken(data.session.access_token);
      if (!verified) {
        return res.status(401).json({ error: 'Failed to resolve authenticated user profile.' });
      }

      res.json({
        success: true,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        user: verified.user,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Authentication error' });
    }
  });

  // Real Supabase Email/Password Signup
  app.post('/api/auth/signup', sensitiveAuthLimiter, async (req: Request, res: Response) => {
    const { email, password, name, role, phone, city, state } = req.body;
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!isSupabaseAuthConfigured()) {
      return res.status(503).json({
        configured: false,
        status: 'auth_setup_pending',
        error: 'Supabase Auth is not configured yet. Set SUPABASE_URL and SUPABASE_ANON_KEY.',
      });
    }

    const safeRole = role === 'employer' ? 'employer' : 'worker';

    try {
      const sb = getSupabaseAnonClient();
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: name,
            role: safeRole,
            phone: phone || '',
            city: city || 'Bengaluru',
            state: state || 'Karnataka',
          },
        },
      });
      if (error) {
        return res.status(400).json({ error: error.message });
      }

      if (data.session?.access_token) {
        const verified = await verifyAccessToken(data.session.access_token);
        return res.json({
          success: true,
          accessToken: data.session.access_token,
          user: verified?.user || null,
          requiresEmailConfirmation: false,
        });
      }

      res.json({
        success: true,
        requiresEmailConfirmation: true,
        message: 'Signup initiated. Please verify your email address before signing in.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Signup failed' });
    }
  });

  // Honest OTP Delivery (NEVER returns a fake demo OTP like 123456)
  app.post('/api/auth/send-otp', sensitiveAuthLimiter, async (req: Request, res: Response) => {
    const { phone } = req.body;
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number' });
    }

    if (!config.otp.isConfigured) {
      return res.status(503).json({
        success: false,
        configured: false,
        status: 'otp_setup_pending',
        error:
          'SMS OTP delivery setup is pending. Configure Supabase Phone Auth (Twilio / MSG91) and set OTP_PROVIDER=supabase_phone.',
      });
    }

    try {
      const e164 = normalizeIndianPhoneE164(digits);
      const { error } = await getSupabaseAnonClient().auth.signInWithOtp({ phone: e164 });
      if (error) {
        return res.status(400).json({ success: false, error: error.message });
      }

      res.json({
        success: true,
        configured: true,
        provider: 'supabase_phone',
        message: `Verification OTP sent via SMS to ${e164.slice(0, 5)}****${e164.slice(-3)}.`,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send OTP' });
    }
  });

  app.post('/api/auth/verify-otp', sensitiveAuthLimiter, async (req: Request, res: Response) => {
    const { phone, otp } = req.body;
    if (!phone || !otp) {
      return res.status(400).json({ error: 'Phone number and OTP code are required.' });
    }

    if (!config.otp.isConfigured) {
      return res.status(503).json({
        success: false,
        configured: false,
        status: 'otp_setup_pending',
        error: 'SMS OTP verification setup is pending. Configure Supabase Phone Auth first.',
      });
    }

    try {
      const e164 = normalizeIndianPhoneE164(phone);
      const { data, error } = await getSupabaseAnonClient().auth.verifyOtp({
        phone: e164,
        token: String(otp).trim(),
        type: 'sms',
      });
      if (error || !data.session) {
        return res.status(401).json({ success: false, error: error?.message || 'Invalid or expired OTP.' });
      }

      const verified = await verifyAccessToken(data.session.access_token);
      res.json({
        success: true,
        accessToken: data.session.access_token,
        user: verified?.user || null,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'OTP verification failed' });
    }
  });

  // Protected Worker Onboarding (requires authenticated session; binds strictly to req.user.id)
  app.post('/api/auth/register-worker', authenticate, async (req: AuthenticatedRequest, res: Response) => {
    const { name, phone, preferredLanguage, city, state, occupation, skills, experienceYears, expectedDailyWage } = req.body;

    if (!name || !occupation) {
      return res.status(400).json({ error: 'Full name and trade occupation are required' });
    }

    const currentUser = req.user!;
    const rawDigits = String(phone || '').replace(/\D/g, '');
    const maskedPhone =
      rawDigits.length >= 10
        ? `+91 ${rawDigits.slice(-10, -8)}XXX-XX${rawDigits.slice(-3)}`
        : currentUser.phone;
    const phoneHash = rawDigits.length >= 10 ? TrustSafetyEngine.hashIdentifier(rawDigits) : currentUser.phoneHash;

    const updatedUser = {
      ...currentUser,
      name,
      phone: maskedPhone,
      phoneHash,
      role: 'worker' as const,
      preferredLanguage: preferredLanguage || currentUser.preferredLanguage || 'hi',
      city: city || currentUser.city || 'Bengaluru',
      state: state || currentUser.state || 'Karnataka',
    };

    const newProfile = {
      userId: currentUser.id,
      occupation,
      skills: Array.isArray(skills) ? skills : [occupation],
      experienceYears: Number(experienceYears) || 2,
      expectedDailyWage: Number(expectedDailyWage) || 700,
      availability: 'immediate' as const,
      rating: 5.0,
      completedJobsCount: 0,
      currentLocation: {
        lat: 12.9716,
        lng: 77.5946,
        city: updatedUser.city,
        area: 'Central',
        state: updatedUser.state,
        pincode: '560001',
      },
      emergencyContacts: [],
    };

    const prefs = {
      userId: currentUser.id,
      enabled: true,
      preferredTrades: [occupation],
      maxRadiusKm: 25,
      minDailyWage: Number(expectedDailyWage) || 700,
      alertSound: true,
    };

    await db.saveUserWithProfile({ user: updatedUser, workerProfile: newProfile, preferences: prefs });
    await db.appendAuditLog({
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorId: currentUser.id,
      actorRole: 'worker',
      action: 'WORKER_PROFILE_SAVED',
      details: `Worker profile updated: ${name} (${occupation})`,
      ipAddress: req.ip || '0.0.0.0',
    });

    res.json({ success: true, user: updatedUser, profile: newProfile });
  });

  // Protected Employer Onboarding (requires authenticated session; binds strictly to req.user.id)
  app.post('/api/auth/register-employer', authenticate, async (req: AuthenticatedRequest, res: Response) => {
    const { name, companyName, businessType, phone, email, address, gstin, city, state } = req.body;

    if (!name || !companyName) {
      return res.status(400).json({ error: 'Name and Company/Trade Name are required' });
    }

    const currentUser = req.user!;
    const rawDigits = String(phone || '').replace(/\D/g, '');
    const maskedPhone =
      rawDigits.length >= 10
        ? `+91 ${rawDigits.slice(-10, -8)}XXX-XX${rawDigits.slice(-3)}`
        : currentUser.phone;
    const phoneHash = rawDigits.length >= 10 ? TrustSafetyEngine.hashIdentifier(rawDigits) : currentUser.phoneHash;

    const updatedUser = {
      ...currentUser,
      name,
      phone: maskedPhone,
      phoneHash,
      role: currentUser.role === 'admin' ? ('admin' as const) : ('employer' as const),
      email: email || currentUser.email,
      city: city || currentUser.city || 'Bengaluru',
      state: state || currentUser.state || 'Karnataka',
      verifiedBadges: {
        ...currentUser.verifiedBadges,
        business: Boolean(gstin),
      },
    };

    const newEmployerProfile = {
      userId: currentUser.id,
      companyName,
      businessType: businessType || 'Contractor',
      gstin: gstin || undefined,
      businessAddress: address || `${updatedUser.city}, ${updatedUser.state}`,
      verifiedAt: gstin ? new Date().toISOString() : undefined,
      rating: 5.0,
      totalHires: 0,
    };

    await db.saveUserWithProfile({ user: updatedUser, employerProfile: newEmployerProfile });
    await db.appendAuditLog({
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorId: currentUser.id,
      actorRole: updatedUser.role,
      action: 'EMPLOYER_PROFILE_SAVED',
      details: `Employer profile updated: ${companyName} (${businessType || 'Contractor'})`,
      ipAddress: req.ip || '0.0.0.0',
    });

    res.json({ success: true, user: updatedUser, profile: newEmployerProfile });
  });

  // --- JOBS & GEOSPATIAL SEARCH ENDPOINTS ---
  app.get('/api/jobs', optionalAuthenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const {
        search,
        occupation,
        city,
        locality,
        pincode,
        wageType,
        experience,
        radius,
        userLat,
        userLng,
        minWage,
        page,
        limit,
      } = req.query;

      const lat = userLat ? Number(userLat) : 12.9716;
      const lng = userLng ? Number(userLng) : 77.5946;

      const data = await DbOperations.listJobs({
        search: search ? String(search) : undefined,
        occupation: occupation ? String(occupation) : undefined,
        city: city ? String(city) : undefined,
        locality: locality ? String(locality) : undefined,
        pincode: pincode ? String(pincode) : undefined,
        wageType: wageType ? String(wageType) : undefined,
        experience: experience !== undefined && experience !== '' ? Number(experience) : undefined,
        radius: radius ? Number(radius) : undefined,
        userLat: userLat ? lat : undefined,
        userLng: userLng ? lng : undefined,
        minWage: minWage ? Number(minWage) : undefined,
        page: page ? Number(page) : undefined,
        limit: limit ? Number(limit) : undefined,
        actorId: req.user?.id,
        actorRole: req.user?.role,
        userClient: req.userClient,
      });

      res.json({
        total: data.total,
        page: data.page,
        limit: data.limit,
        totalPages: data.totalPages,
        jobs: data.jobs,
        userLocation: { lat, lng, city: city || 'Bengaluru' },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/maps/config', (_req: Request, res: Response) => {
    const apiKey =
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.GMP_API_KEY ||
      '';
    res.json({ apiKey });
  });

  app.post(
    '/api/jobs',
    authenticate,
    requireRole(['employer', 'admin']),
    validateJobPayload,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const {
          title,
          occupation,
          requiredSkills,
          wageAmount,
          wageType,
          location,
          vacancies,
          workingHours,
          duration,
          perks,
          description,
          requiredExperienceYears,
        } = req.body;
        const currentEmployer = req.user!;

        if (currentEmployer.status === 'suspended') {
          return res.status(403).json({
            error: `Account Suspended: ${currentEmployer.suspensionReason || 'Your account is under administrative inquest.'}`,
            code: 'ACCOUNT_SUSPENDED',
          });
        }

        const empProfile = await DbOperations.getEmployerProfile(currentEmployer.id, req.userClient);

        const newJob: JobPosting = {
          id: `job_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
          employerId: currentEmployer.id,
          employerName: empProfile?.companyName || currentEmployer.name || 'Verified Employer',
          employerVerified: currentEmployer.verifiedBadges.business ?? false,
          title,
          occupation,
          requiredSkills: Array.isArray(requiredSkills) ? requiredSkills : [occupation],
          wageAmount: Number(wageAmount),
          wageType: wageType || 'daily',
          location: {
            lat: location?.lat ? Number(location.lat) : 12.9716,
            lng: location?.lng ? Number(location.lng) : 77.5946,
            city: location?.city || 'Bengaluru',
            area: location?.area || 'Koramangala',
            state: location?.state || 'Karnataka',
            pincode: location?.pincode || '560034',
            landmark: location?.landmark || '',
          },
          vacancies: Number(vacancies) || 2,
          filledCount: 0,
          workingHours: workingHours || '9:00 AM - 6:00 PM',
          duration: duration || '10 Days',
          perks: {
            accommodation: Boolean(perks?.accommodation),
            food: Boolean(perks?.food),
            transport: Boolean(perks?.transport),
            safetyGear: Boolean(perks?.safetyGear ?? true),
          },
          description: description || 'Skilled workers required for on-site execution.',
          status: 'open',
          postedAt: new Date().toISOString(),
          isSampleListing: false,
          requiredExperienceYears: Number(requiredExperienceYears) || 1,
        };

        await db.insertJobTx(newJob, {
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: currentEmployer.id,
          actorRole: currentEmployer.role,
          action: 'JOB_POSTED',
          details: `Posted job: ${title} (${newJob.vacancies} vacancies @ ₹${wageAmount}/${newJob.wageType}) at ${newJob.location.area}, ${newJob.location.pincode}.`,
          ipAddress: req.ip || '0.0.0.0',
        });

        const matchedNotifications = await broadcastJobMatchNotifications(newJob);

        res.json({ success: true, job: newJob, matchedNotificationsCount: matchedNotifications.length });
      } catch (err) {
        next(err);
      }
    }
  );

  // Protected: Employers and Admins only
  app.post(
    '/api/jobs/simulate-match',
    authenticate,
    requireRole(['employer', 'admin']),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { trade = 'Plumber', wage = 850, area = 'Whitefield' } = req.body;

        const simulatedJob: JobPosting = {
          id: `job_sim_${Date.now()}`,
          employerId: req.user!.id,
          employerName: req.user!.name || 'Verified Contractor',
          employerVerified: true,
          title: `Immediate ${trade} Requirement - High Priority Project`,
          occupation: trade,
          requiredSkills: [trade, 'Safety Standards', 'Installation'],
          wageAmount: Number(wage),
          wageType: 'daily',
          location: {
            lat: 12.9716,
            lng: 77.7505,
            city: 'Bengaluru',
            area,
            state: 'Karnataka',
            pincode: '560066',
            landmark: 'Near ITPL Gate 2',
          },
          vacancies: 4,
          filledCount: 0,
          workingHours: '8:30 AM - 5:30 PM',
          duration: '10 Days',
          perks: { accommodation: false, food: true, transport: true, safetyGear: true },
          description: `Contractor urgent booking for ${trade}. Immediate joining required.`,
          status: 'open',
          postedAt: new Date().toISOString(),
          isSampleListing: true,
        };

        await db.insertJobTx(simulatedJob, {
          id: `log_sim_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'SIMULATED_JOB_MATCH_TRIGGERED',
          details: `Triggered job match notification test for ${trade}`,
          ipAddress: req.ip || '0.0.0.0',
        });

        const notifs = await broadcastJobMatchNotifications(simulatedJob);

        res.json({
          success: true,
          message: `Contractor job published. Dispatched ${notifs.length} matching alerts over WebSocket.`,
          job: simulatedJob,
          notifications: notifs,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/jobs/:id/apply',
    authenticate,
    requireRole(['worker']),
    async (req: AuthenticatedRequest, res: Response) => {
      const jobId = req.params.id;
      const { dailyWageBid, note } = req.body;

      try {
        const application = await DbOperations.applyToJob({
          jobId,
          workerId: req.user!.id,
          dailyWageBid: dailyWageBid ? Number(dailyWageBid) : undefined,
          note,
          ipAddress: req.ip || '0.0.0.0',
          userClient: req.userClient,
        });
        res.json({ success: true, application });
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('JOB_NOT_FOUND')) return res.status(404).json({ error: 'Job not found' });
        if (msg.includes('JOB_NOT_OPEN')) return res.status(400).json({ error: 'This job is no longer open for applications' });
        if (msg.includes('JOB_VACANCIES_FILLED')) return res.status(400).json({ error: 'All vacancies for this job are filled' });
        if (msg.includes('DUPLICATE_APPLICATION')) return res.status(400).json({ error: 'You have already applied for this job' });
        res.status(500).json({ error: 'Failed to submit job application' });
      }
    }
  );

  app.get('/api/applications', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const actor = req.user!;
      const result = await DbOperations.listApplications({
        actorId: actor.id,
        actorRole: actor.role,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        userClient: req.userClient,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get(
    '/api/applications/:id',
    authenticate,
    checkApplicationAccess,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const application = await DbOperations.getApplicationById(req.params.id, req.userClient);
        if (!application) return res.status(404).json({ error: 'Application not found' });
        res.json({ application });
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/applications/:id/status',
    authenticate,
    requireRole(['employer', 'admin']),
    checkApplicationAccess,
    async (req: AuthenticatedRequest, res: Response) => {
      const appId = req.params.id;
      const { status } = req.body;
      const allowedStatuses = ['applied', 'shortlisted', 'hired', 'rejected'];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ error: 'Invalid application status value.' });
      }

      try {
        const application = await DbOperations.updateApplicationStatus({
          appId,
          status,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          ipAddress: req.ip || '0.0.0.0',
          userClient: req.userClient,
        });
        res.json({ success: true, application });
      } catch (err: any) {
        if (err?.message === 'APPLICATION_NOT_FOUND') {
          return res.status(404).json({ error: 'Application not found' });
        }
        res.status(500).json({ error: 'Failed to update application status' });
      }
    }
  );

  // --- REAL-TIME NOTIFICATIONS & PREFERENCES (Strictly Authenticated) ---
  app.get('/api/notifications', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const userNotifs = await DbOperations.listNotifications(userId);
      const unreadCount = userNotifs.filter((n) => !n.read).length;
      const paginated = paginate(userNotifs, req.query.page, req.query.limit, 50);

      res.json({
        total: paginated.total,
        unreadCount,
        notifications: paginated.items,
        page: paginated.page,
        limit: paginated.limit,
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/notifications/:id/read', authenticate, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const notif = await DbOperations.markNotificationRead(req.params.id, req.user!.id, req.userClient);
      if (!notif) {
        return res.status(404).json({ error: 'Notification not found' });
      }
      res.json({ success: true, notification: notif });
    } catch (err: any) {
      if (err?.message === 'RLS_VIOLATION') {
        return res.status(403).json({
          error: 'Access Denied: Cannot modify notifications belonging to another user.',
          code: 'RLS_VIOLATION',
        });
      }
      res.status(500).json({ error: 'Failed to update notification' });
    }
  });

  app.post('/api/notifications/mark-all-read', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await DbOperations.markAllNotificationsRead(req.user!.id, req.userClient);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/worker/preferences', authenticate, requireRole(['worker']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const prefs = await DbOperations.getWorkerPreferences(req.user!.id, undefined, req.userClient);
      res.json({ preferences: prefs });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/worker/preferences', authenticate, requireRole(['worker']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { enabled, preferredTrades, maxRadiusKm, minDailyWage, alertSound } = req.body;
      const userId = req.user!.id;

      const prefs = await DbOperations.getWorkerPreferences(userId, undefined, req.userClient);

      if (typeof enabled === 'boolean') prefs.enabled = enabled;
      if (Array.isArray(preferredTrades)) prefs.preferredTrades = preferredTrades;
      if (maxRadiusKm) prefs.maxRadiusKm = Number(maxRadiusKm);
      if (minDailyWage) prefs.minDailyWage = Number(minDailyWage);
      if (typeof alertSound === 'boolean') prefs.alertSound = alertSound;

      await DbOperations.upsertPreferences(
        prefs,
        {
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: userId,
          actorRole: 'worker',
          action: 'JOB_ALERT_PREFERENCES_UPDATED',
          details: `Updated preferences: Radius ${prefs.maxRadiusKm}km, Min Wage ₹${prefs.minDailyWage}/day`,
          ipAddress: req.ip || '0.0.0.0',
        },
        req.userClient
      );

      res.json({ success: true, preferences: prefs });
    } catch (err) {
      next(err);
    }
  });

  // --- WORK DIARY & EARNINGS ENDPOINTS (Strict RLS, Atomicity & Financial Accuracy) ---
  app.get('/api/diary', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const actor = req.user!;
      const result = await DbOperations.listWorkDiaries({
        actorId: actor.id,
        actorRole: actor.role,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        userClient: req.userClient,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/diary/:id', authenticate, checkDiaryOwnership, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const entry = await DbOperations.getWorkDiaryById(req.params.id, req.userClient);
      if (!entry) return res.status(404).json({ error: 'Work diary entry not found' });
      res.json({ entry });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/diary/log',
    authenticate,
    requireRole(['worker']),
    validateDiaryPayload,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const {
          workDate,
          employerId,
          employerName,
          jobTitle,
          agreedDailyWage,
          hoursWorked,
          overtimeHours,
          paymentReceived,
          notes,
          clientSyncId,
          clientTimestamp,
        } = req.body;
        const workerId = req.user!.id;
        const resolvedSyncId =
          (typeof clientSyncId === 'string' && clientSyncId.trim()) ||
          req.header('x-client-sync-id')?.trim() ||
          undefined;

        const wage = Number(agreedDailyWage);
        const hrs = Number(hoursWorked);
        const otHrs = overtimeHours !== undefined && overtimeHours !== '' ? Number(overtimeHours) : 0;
        const received = paymentReceived !== undefined && paymentReceived !== '' ? Number(paymentReceived) : 0;

        if (!Number.isFinite(wage) || wage <= 0 || !Number.isFinite(hrs) || hrs <= 0 || hrs > 24) {
          return res.status(400).json({ error: 'Valid positive agreedDailyWage and hoursWorked (1-24) are required.' });
        }

        const otWage = Math.round(otHrs * (wage / hrs) * 1.5);
        const total = Math.round(wage + otWage);

        if (received > total) {
          return res.status(400).json({
            error: `Payment received (₹${received}) cannot exceed total earned (₹${total}).`,
            code: 'PAYMENT_EXCEEDS_EARNED',
          });
        }

        const pending = Math.max(0, total - Math.round(received));
        const createdTimestamp =
          typeof clientTimestamp === 'string' && !Number.isNaN(Date.parse(clientTimestamp))
            ? new Date(clientTimestamp).toISOString()
            : new Date().toISOString();

        const newEntry: WorkDiaryEntry = {
          id: `wde_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
          workerId,
          employerId: typeof employerId === 'string' && employerId.trim() ? employerId.trim() : undefined,
          employerName: employerName || 'Direct Site Contractor',
          jobTitle: jobTitle || 'General Site Work',
          workDate: workDate || new Date().toISOString().split('T')[0],
          hoursWorked: hrs,
          agreedDailyWage: Math.round(wage),
          overtimeHours: otHrs,
          overtimeWage: otWage,
          totalEarned: total,
          paymentReceived: Math.round(received),
          balancePending: pending,
          status: 'recorded',
          notes: notes || 'Recorded via KaamSaathi digital diary.',
          clientSyncId: resolvedSyncId,
          updatedAt: createdTimestamp,
          createdAt: createdTimestamp,
        };

        const txResult = await db.insertDiaryEntryTx(newEntry, {
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: workerId,
          actorRole: 'worker',
          action: resolvedSyncId ? 'WORK_DIARY_OFFLINE_SYNCED' : 'WORK_DIARY_ENTRY_CREATED',
          details: `[DIARY:${newEntry.id}] Work logged for ${newEntry.workDate}: ₹${total} earned, ₹${newEntry.paymentReceived} reported received, ₹${pending} pending`,
          ipAddress: req.ip || '0.0.0.0',
        });

        res.json({ success: true, deduplicated: txResult.deduplicated, entry: txResult.entry });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/diary/:id/payment',
    authenticate,
    checkDiaryOwnership,
    async (req: AuthenticatedRequest, res: Response) => {
      const entryId = req.params.id;
      const { paymentAmount, note } = req.body;
      const idempotencyKey =
        (typeof req.body.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
        req.header('idempotency-key')?.trim() ||
        undefined;
      const amt = Number(paymentAmount);
      if (isNaN(amt) || amt <= 0) {
        return res.status(400).json({ error: 'Payment amount must be greater than zero.', code: 'INVALID_PAYMENT_AMOUNT' });
      }

      try {
        const entry = await db.recordDiaryPaymentTx({
          entryId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          amount: amt,
          note,
          ipAddress: req.ip || '0.0.0.0',
          idempotencyKey,
        });
        res.json({ success: true, entry });
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('DUPLICATE_PAYMENT')) {
          return res.status(409).json({
            error: 'Duplicate payment submission prevented by idempotency key.',
            code: 'DUPLICATE_PAYMENT',
          });
        }
        if (msg.includes('PAYMENT_EXCEEDS_BALANCE')) {
          return res.status(400).json({
            error: 'Payment amount exceeds remaining pending balance due.',
            code: 'PAYMENT_EXCEEDS_BALANCE',
          });
        }
        if (msg.includes('INVALID_PAYMENT_AMOUNT')) {
          return res.status(400).json({ error: 'Payment amount must be positive.', code: 'INVALID_PAYMENT_AMOUNT' });
        }
        if (msg.includes('DIARY_NOT_FOUND') || msg.includes('NOT_FOUND')) {
          return res.status(404).json({ error: 'Diary entry not found' });
        }
        if (msg.includes('RLS_VIOLATION')) {
          return res.status(403).json({ error: 'Access denied to this work diary entry.', code: 'RLS_VIOLATION' });
        }
        res.status(500).json({ error: 'Failed to record payment update' });
      }
    }
  );

  app.patch(
    '/api/diary/:id/confirm',
    authenticate,
    requireRole(['employer', 'admin']),
    checkDiaryOwnership,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const entry = await db.confirmDiaryEntryTx({
          entryId: req.params.id,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          ipAddress: req.ip || '0.0.0.0',
        });
        res.json({ success: true, entry });
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('DIARY_NOT_FOUND') || msg.includes('NOT_FOUND')) {
          return res.status(404).json({ error: 'Diary entry not found' });
        }
        if (msg.includes('RLS_VIOLATION')) {
          return res.status(403).json({
            error: 'Only the assigned employer or an administrator can confirm this diary entry.',
            code: 'RLS_VIOLATION',
          });
        }
        res.status(500).json({ error: 'Failed to confirm diary entry' });
      }
    }
  );

  // Worker-only attendance / self-reported entry edit with timestamp conflict check
  app.patch(
    '/api/diary/:id',
    authenticate,
    requireRole(['worker', 'admin']),
    checkDiaryOwnership,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { hoursWorked, agreedDailyWage, overtimeHours, notes, expectedUpdatedAt, clientTimestamp } = req.body;
        const entry = await db.updateDiaryEntryTx({
          entryId: req.params.id,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          hoursWorked: hoursWorked !== undefined ? Number(hoursWorked) : undefined,
          agreedDailyWage: agreedDailyWage !== undefined ? Number(agreedDailyWage) : undefined,
          overtimeHours: overtimeHours !== undefined ? Number(overtimeHours) : undefined,
          notes: typeof notes === 'string' ? notes : undefined,
          expectedUpdatedAt: expectedUpdatedAt || clientTimestamp,
          ipAddress: req.ip || '0.0.0.0',
        });
        res.json({ success: true, entry });
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('SYNC_CONFLICT')) {
          return res.status(409).json({
            error: 'Server record has newer changes. Review conflict before overwriting.',
            code: 'SYNC_CONFLICT',
            serverEntry: err.serverEntry || null,
          });
        }
        if (msg.includes('ENTRY_LOCKED')) {
          return res.status(409).json({
            error: 'Verified or disputed diary entries cannot be edited directly. Flag a formal dispute instead.',
            code: 'ENTRY_LOCKED',
          });
        }
        if (msg.includes('INVALID_DIARY_UPDATE') || msg.includes('INVALID_PAYMENT')) {
          return res.status(400).json({ error: 'Invalid hours/wage edit or wage fell below received payments.' });
        }
        if (msg.includes('DIARY_NOT_FOUND')) {
          return res.status(404).json({ error: 'Diary entry not found' });
        }
        if (msg.includes('RLS_VIOLATION')) {
          return res.status(403).json({ error: 'Access denied to modify this work diary entry.', code: 'RLS_VIOLATION' });
        }
        res.status(500).json({ error: 'Failed to update diary entry' });
      }
    }
  );

  // Two-Way Cryptographic Wage / Hour Discrepancy Dispute Workflow
  app.post(
    '/api/diary/:id/dispute',
    authenticate,
    checkDiaryOwnership,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { reason, claimedAmount, note } = req.body;
        if (!reason || String(reason).trim().length < 5) {
          return res.status(400).json({ error: 'Please specify a clear dispute reason (at least 5 characters).' });
        }
        const result = await db.flagDiaryDisputeTx({
          entryId: req.params.id,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          reason: String(reason),
          claimedAmount: claimedAmount !== undefined && claimedAmount !== '' ? Number(claimedAmount) : undefined,
          note: typeof note === 'string' ? note : undefined,
          ipAddress: req.ip || '0.0.0.0',
        });
        res.json({ success: true, entry: result.entry, evidenceHash: result.evidenceHash });
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('DIARY_NOT_FOUND')) return res.status(404).json({ error: 'Diary entry not found' });
        if (msg.includes('RLS_VIOLATION')) {
          return res.status(403).json({ error: 'Access denied to dispute this work diary entry.', code: 'RLS_VIOLATION' });
        }
        res.status(500).json({ error: 'Failed to flag diary discrepancy' });
      }
    }
  );

  app.post(
    '/api/diary/:id/dispute-response',
    authenticate,
    requireRole(['employer', 'admin']),
    checkDiaryOwnership,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { responseNote, resolutionAction } = req.body;
        if (!responseNote || String(responseNote).trim().length < 4) {
          return res.status(400).json({ error: 'Please provide an official response explanation.' });
        }
        const action = resolutionAction === 'accept_and_confirm' ? 'accept_and_confirm' : 'counter_note';
        const result = await db.respondToDiaryDisputeTx({
          entryId: req.params.id,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          responseNote: String(responseNote),
          resolutionAction: action,
          ipAddress: req.ip || '0.0.0.0',
        });
        res.json({ success: true, entry: result.entry, evidenceHash: result.evidenceHash });
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('DIARY_NOT_FOUND')) return res.status(404).json({ error: 'Diary entry not found' });
        if (msg.includes('ENTRY_NOT_DISPUTED')) {
          return res.status(400).json({ error: 'Entry is not currently in disputed state.' });
        }
        if (msg.includes('RLS_VIOLATION')) {
          return res.status(403).json({ error: 'Only the assigned employer or admin can respond.', code: 'RLS_VIOLATION' });
        }
        res.status(500).json({ error: 'Failed to submit dispute response' });
      }
    }
  );

  app.get(
    '/api/diary/:id/audit',
    authenticate,
    checkDiaryOwnership,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const [auditLogs, paymentRecords] = await Promise.all([
          db.getDiaryAuditTrail(req.params.id),
          DbOperations.listPaymentRecords(req.params.id),
        ]);
        res.json({ entryId: req.params.id, auditLogs, paymentRecords });
      } catch (err) {
        res.status(500).json({ error: 'Failed to load diary audit trail' });
      }
    }
  );

  // --- SECURE DOCUMENT UPLOAD & KYC VAULT ---
  app.post(
    '/api/documents/upload',
    authenticate,
    upload.single('file'),
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.file) {
        return res.status(400).json({ error: 'Please select a document file to upload (JPEG, PNG, WebP, or PDF, max 5MB).' });
      }

      const allowedTypes = ['Aadhaar', 'LabourCard', 'TradeCertificate', 'GSTIN', 'GrievanceEvidence'];
      const documentType = allowedTypes.includes(req.body.documentType)
        ? req.body.documentType
        : 'TradeCertificate';

      try {
        const docRecord = await StorageService.saveDocument(req, req.file, documentType);
        res.json({
          success: true,
          message: 'Document uploaded and verified via SHA-256 hash successfully.',
          document: docRecord,
        });
      } catch (err: any) {
        logger.error('Document upload failure', err);
        const storageUnavailable = String(err?.message || '').startsWith('REMOTE_STORAGE_UNAVAILABLE:');
        res.status(storageUnavailable ? 503 : 400).json({
          error: storageUnavailable ? 'Secure document storage is temporarily unavailable. Please retry later.' : (err?.message || 'Failed to securely store document'),
          code: storageUnavailable ? 'DOCUMENT_STORAGE_UNAVAILABLE' : 'DOCUMENT_UPLOAD_FAILED',
        });
      }
    }
  );

  app.get('/api/documents', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const actor = req.user!;
      const documents = await DbOperations.listDocuments(actor.id, actor.role, req.userClient);
      res.json({ documents });
    } catch (err) {
      next(err);
    }
  });

  app.get(
    '/api/documents/:id/download',
    authenticate,
    checkDocumentAccess,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const doc = await DbOperations.getDocumentById(req.params.id, req.userClient);
        if (!doc) return res.status(404).json({ error: 'Document not found' });

        if (doc.storageBucket === 'documents' && isSupabaseAdminConfigured()) {
          const { data, error } = await getServiceAdminClient()
            .storage.from('documents')
            .createSignedUrl(doc.storagePath, 60);
          if (error || !data?.signedUrl) {
            return res.status(500).json({ error: 'Failed to generate secure signed download URL.' });
          }
          return res.json({ signedUrl: data.signedUrl, document: doc });
        }

        const resolved = path.resolve(doc.storagePath);
        const uploadRoot = path.resolve(config.upload.uploadDir);
        const relativePath = path.relative(uploadRoot, resolved);
        if (relativePath.startsWith('..') || path.isAbsolute(relativePath) || !fs.existsSync(resolved)) {
          return res.status(404).json({ error: 'Document binary not found in vault.' });
        }
        res.setHeader('Content-Type', doc.mimeType);
        res.setHeader('Content-Disposition', `attachment; filename="${doc.originalName}"`);
        return res.sendFile(resolved);
      } catch (err) {
        next(err);
      }
    }
  );

  // --- GOVERNMENT SCHEMES & PUBLIC WELFARE CENTRE ---
  app.get('/api/schemes', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { category, state, search } = req.query;
      let results = await DbOperations.listGovernmentSchemes();

      if (category && category !== 'all') {
        results = results.filter((s) => s.category === category);
      }
      if (state && state !== 'all') {
        results = results.filter((s) => s.stateCoverage.includes('All India') || s.stateCoverage.includes(String(state)));
      }
      if (search && String(search).trim()) {
        const q = String(search).toLowerCase();
        results = results.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.hindiName && s.hindiName.toLowerCase().includes(q)) ||
            (s.kannadaName && s.kannadaName.toLowerCase().includes(q)) ||
            s.description.toLowerCase().includes(q) ||
            s.targetBeneficiaries.toLowerCase().includes(q)
        );
      }

      res.json({ total: results.length, schemes: results });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/government-centre/items', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { category, state, occupation, language, search, staleOnly } = req.query;
      const items = await GovernmentContentEngine.getItems({
        category: category ? (String(category) as any) : undefined,
        state: state ? String(state) : undefined,
        occupation: occupation ? String(occupation) : undefined,
        language: language ? (String(language) as any) : undefined,
        search: search ? String(search) : undefined,
        staleOnly: staleOnly === 'true',
      });
      res.json({ total: items.length, items, lastSyncAt: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/government-centre/items/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const item = await GovernmentContentEngine.getItemById(req.params.id);
      if (!item) return res.status(404).json({ error: 'Government information item not found' });
      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/government-centre/sync',
    authenticate,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const [feedSync, centreSync] = await Promise.all([
          GovernmentContentEngine.syncOfficialNewsFeeds(),
          GovernmentContentEngine.runScheduledSync(req.user!.id),
        ]);
        res.json({ ...centreSync, feedSync });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/government-centre/items/:id/verify',
    authenticate,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const item = await GovernmentContentEngine.verifyItem(req.params.id, req.user!.id, req.ip || '0.0.0.0');
        res.json({ success: true, item, message: 'Item marked verified and freshness timestamp renewed.' });
      } catch (err: any) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.put(
    '/api/government-centre/items/:id',
    authenticate,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const { adminCorrectionNotes = 'Routine official circular revision' } = req.body;
      try {
        const item = await GovernmentContentEngine.correctItem(
          req.params.id,
          req.body,
          req.user!.id,
          adminCorrectionNotes,
          req.ip || '0.0.0.0'
        );
        res.json({ success: true, item, message: 'Government information corrected and audit log recorded.' });
      } catch (err: any) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.post(
    '/api/government-centre/items',
    authenticate,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const item = await GovernmentContentEngine.createItem(req.body, req.user!.id, req.ip || '0.0.0.0');
        res.json({ success: true, item, message: 'Government entry verified and published successfully.' });
      } catch (err: any) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.get('/api/news', optionalAuthenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const includePending = req.user?.role === 'admin';
      const [articles, syncRuns] = await Promise.all([
        DbOperations.listNewsArticles(includePending),
        DbOperations.listFeedSyncRuns(10),
      ]);
      const lastSuccessfulRun = syncRuns.find((r) => r.status === 'synced') || null;
      const latestRun = syncRuns[0] || null;
      const feedStatus =
        latestRun?.status || (config.feeds.enableLiveFetch ? 'idle' : 'integration_pending');

      res.json({
        total: articles.length,
        articles,
        lastSuccessfulSyncAt: lastSuccessfulRun?.syncedAt || null,
        lastRefreshedAt: lastSuccessfulRun?.syncedAt || articles[0]?.publishedAt || null,
        feedStatus,
        syncRuns,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/news/:id/verify',
    authenticate,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { status } = req.body;
        if (status !== 'verified' && status !== 'rejected') {
          return res.status(400).json({ error: 'Verification status must be either "verified" or "rejected".' });
        }
        const article = await GovernmentContentEngine.verifyNewsArticle(
          req.params.id,
          req.user!.id,
          status,
          req.ip || '0.0.0.0'
        );
        if (!article) {
          return res.status(404).json({ error: 'News article not found' });
        }
        res.json({ success: true, article });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/learning', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { category } = req.query;
      const items = await DbOperations.listLearningResources(category ? String(category) : undefined);
      res.json({ total: items.length, resources: items });
    } catch (err) {
      next(err);
    }
  });

  // Admin-only AI-assisted Learning Studio Script & Storyboard Generator
  // Honest workflow: generates script, storyboard, narration (EN/HI/KN) & quiz for human review. Does NOT pretend to render video.
  app.post(
    '/api/learning/produce',
    authenticate,
    requireRole(['admin']),
    rateLimiter({ windowMs: 60 * 1000, maxRequests: 15 }),
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        topic,
        category = 'safety',
        targetLanguage = 'hi',
        visualStyle = 'Illustrated Storytelling',
        level = 'Beginner',
      } = req.body || {};

      if (!topic || String(topic).trim().length < 3) {
        return res.status(400).json({ error: 'Lesson topic is required (minimum 3 characters).' });
      }

      const cleanTopic = String(topic).trim();

      if (!ai) {
        return res.status(503).json({
          error: 'AI content studio requires GEMINI_API_KEY configuration on the server. Integration pending.',
          code: 'AI_INTEGRATION_PENDING',
        });
      }

      try {
        const prompt = `Create an original educational lesson script & storyboard draft for Indian workers on KaamSaathi Learning Studio.
Topic: ${cleanTopic}
Category: ${category}
Primary Audience Language: ${targetLanguage}
Visual Format: ${visualStyle}
Skill Level: ${level}

Use simple, respectful, everyday language understandable by construction workers, electricians, plumbers, painters, and factory staff in India. Never fabricate government scheme grants or guarantee job placement.`;

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
                productionInstructions: { type: Type.STRING },
                storyboardScenes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sceneNumber: { type: Type.INTEGER },
                      durationSeconds: { type: Type.INTEGER },
                      visualDescription: { type: Type.STRING },
                      illustrationPrompt: { type: Type.STRING },
                      narrationEn: { type: Type.STRING },
                      narrationHi: { type: Type.STRING },
                      narrationKn: { type: Type.STRING },
                    },
                  },
                },
                quizQuestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      correctIndex: { type: Type.INTEGER },
                      explanation: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        });

        const parsed = JSON.parse((response.text || '{}').trim());
        res.json({
          draft: {
            title: parsed.title || cleanTopic,
            category,
            targetLanguage,
            visualStyle,
            status: 'draft_pending_human_review',
            videoRendered: false,
            notice:
              'Script & storyboard draft generated for authorized human review. Video rendering requires uploading an original recorded video or connecting an authorized external video source.',
            learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives : [],
            storyboardScenes: Array.isArray(parsed.storyboardScenes) ? parsed.storyboardScenes : [],
            quizQuestions: Array.isArray(parsed.quizQuestions) ? parsed.quizQuestions : [],
            productionInstructions:
              parsed.productionInstructions ||
              'Review multilingual voiceover timing, record demonstration footage or 2D animation frames, and attach verified subtitles before publishing.',
          },
        });
      } catch (err: any) {
        logger.error('Learning Studio AI script generation failed', err, { context: 'LearningStudio' });
        res.status(502).json({
          error: 'Unable to generate lesson storyboard right now. Please try again shortly.',
          code: 'AI_GENERATION_FAILED',
        });
      }
    }
  );

  // Admin-only Publish Human-Approved Learning Video Module
  app.post(
    '/api/learning',
    authenticate,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const {
          title,
          hindiTitle,
          kannadaTitle,
          category = 'safety',
          channelName = 'KaamSaathi Learning Studio',
          durationMinutes = 10,
          videoUrl,
          thumbnailUrl = '/src/assets/images/skill_training_workshop_1794203448943.jpg',
          description,
          level = 'Beginner',
          humanReviewed,
        } = req.body || {};

        if (!humanReviewed) {
          return res.status(400).json({
            error: 'Human review confirmation is required before publishing educational modules.',
            code: 'HUMAN_REVIEW_REQUIRED',
          });
        }
        if (!title || !videoUrl || !description) {
          return res.status(400).json({ error: 'Title, authorized videoUrl, and description are required.' });
        }

        const safeUrl = String(videoUrl).trim();
        const sourceCheck = GovernmentContentEngine.verifySourceUrl(safeUrl);
        if (!sourceCheck.isVerified) {
          return res.status(400).json({
            error: 'Use a direct HTTPS resource hosted by an approved government or institutional domain. Social/video platforms are not accepted as government verification.',
            code: 'UNAPPROVED_LEARNING_SOURCE',
          });
        }

        const resource = await DbOperations.insertLearningResource({
          id: `lrn_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
          title: String(title).trim(),
          hindiTitle: hindiTitle ? String(hindiTitle).trim() : undefined,
          kannadaTitle: kannadaTitle ? String(kannadaTitle).trim() : undefined,
          category: String(category).trim() as any,
          channelName: String(channelName).trim(),
          durationMinutes: Math.max(1, Number(durationMinutes) || 10),
          videoUrl: safeUrl,
          thumbnailUrl: String(thumbnailUrl).trim(),
          description: String(description).trim(),
          level: (['Beginner', 'Intermediate', 'Advanced'].includes(level) ? level : 'Beginner') as any,
        });

        await db.appendAuditLog({
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: req.user!.id,
          actorRole: 'admin',
          action: 'LEARNING_MODULE_PUBLISHED',
          details: `Published human-reviewed learning module "${resource.title}" (${resource.category})`,
          ipAddress: req.ip || '0.0.0.0',
        });

        res.json({ success: true, resource });
      } catch (err) {
        next(err);
      }
    }
  );

  // Privacy-safe Worker Discovery for Authenticated Employers / Admins (No raw phone, Aadhaar, or KYC docs)
  app.get(
    '/api/employer/workers',
    authenticate,
    requireRole(['employer', 'admin']),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { trade, city, availability } = req.query;
        const [users, profiles] = await Promise.all([
          DbOperations.listUsers(),
          DbOperations.listWorkerProfiles(),
        ]);

        const workerUserMap = new Map(
          users.filter((u) => u.role === 'worker' && u.status !== 'suspended').map((u) => [u.id, u])
        );

        let directory = profiles
          .map((p) => {
            const u = workerUserMap.get(p.userId);
            if (!u) return null;
            return {
              userId: p.userId,
              name: u.name,
              occupation: p.occupation,
              skills: p.skills,
              experienceYears: p.experienceYears,
              expectedDailyWage: p.expectedDailyWage,
              availability: p.availability,
              rating: p.rating,
              completedJobsCount: p.completedJobsCount,
              city: p.currentLocation?.city || u.city,
              area: p.currentLocation?.area || '',
              state: p.currentLocation?.state || u.state,
              verifiedBadges: u.verifiedBadges,
              kycStatus: u.kycStatus,
            };
          })
          .filter((w): w is NonNullable<typeof w> => Boolean(w));

        if (trade && String(trade) !== 'all') {
          const tLower = String(trade).toLowerCase();
          directory = directory.filter((w) => w.occupation.toLowerCase().includes(tLower));
        }
        if (city && String(city).trim()) {
          const cLower = String(city).trim().toLowerCase();
          directory = directory.filter(
            (w) => w.city.toLowerCase().includes(cLower) || w.area.toLowerCase().includes(cLower)
          );
        }
        if (availability && String(availability) !== 'all') {
          directory = directory.filter((w) => w.availability === availability);
        }

        res.json({ total: directory.length, workers: directory });
      } catch (err) {
        next(err);
      }
    }
  );

  // --- COMPLAINTS & FRAUD PREVENTION (Strictly Protected) ---
  app.get('/api/complaints', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const actor = req.user!;
      const result = await DbOperations.listComplaints({
        actorId: actor.id,
        actorRole: actor.role,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        userClient: req.userClient,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/complaints', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { targetType, targetId, targetName, reason, description, evidenceNotes } = req.body;
      const actor = req.user!;

      if (!targetName || !reason || !description) {
        return res.status(400).json({ error: 'Target name, grievance reason and detailed description are required' });
      }

      const complaintId = `KS-CMP-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      const newComplaint: Complaint = {
        id: `cmp_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        complaintId,
        reporterId: actor.id,
        reporterRole: actor.role,
        targetType: targetType || 'employer',
        targetId: targetId || `target_${Date.now()}`,
        targetName,
        reason,
        description,
        evidenceNotes,
        status: 'submitted',
        createdAt: new Date().toISOString(),
      };

      await DbOperations.createComplaint(
        newComplaint,
        {
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: actor.id,
          actorRole: actor.role,
          action: 'FRAUD_COMPLAINT_SUBMITTED',
          details: `Filed grievance ${complaintId} against ${targetName} for ${reason}`,
          ipAddress: req.ip || '0.0.0.0',
        },
        req.userClient
      );

      res.json({ success: true, complaint: newComplaint });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/complaints/:id/status',
    authenticate,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const complaintKey = req.params.id;
        const { status, adminNotes } = req.body;

        const cmp = await DbOperations.getComplaintById(complaintKey, req.userClient);
        if (!cmp) {
          return res.status(404).json({ error: 'Complaint not found' });
        }

        cmp.status = status;
        if (adminNotes) cmp.adminNotes = adminNotes;
        if (status === 'action_taken' || status === 'dismissed') {
          cmp.resolvedAt = new Date().toISOString();
        }

        await DbOperations.updateComplaintStatus(cmp, {
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: req.user!.id,
          actorRole: 'admin',
          action: 'COMPLAINT_INVESTIGATION_ACTION',
          details: `Grievance ${cmp.complaintId} status updated to ${status}.`,
          ipAddress: req.ip || '0.0.0.0',
        });

        res.json({ success: true, complaint: cmp });
      } catch (err) {
        next(err);
      }
    }
  );

  // Evidence Management (Strictly Reporter, Target, or Admin via checkComplaintAccess)
  app.get(
    '/api/complaints/:id/evidence',
    authenticate,
    checkComplaintAccess,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await DbOperations.listEvidence(req.params.id, req.userClient);
        res.json({ evidence: items });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/complaints/:id/evidence',
    authenticate,
    checkComplaintAccess,
    async (req: AuthenticatedRequest, res: Response) => {
      const complaintKey = req.params.id;
      const { title, documentType, storageRef, notes } = req.body;
      const actor = req.user!;

      if (!title) {
        return res.status(400).json({ error: 'Evidence title is required' });
      }

      const samplePayload = `${title}_${complaintKey}_${Date.now()}`;
      const checksum = crypto.createHash('sha256').update(samplePayload).digest('hex');

      const newEvidence: EvidenceItem = {
        id: `evd_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        complaintId: complaintKey,
        uploaderId: actor.id,
        uploaderName: actor.name || 'Complainant',
        title,
        documentType: documentType || 'SupportingDocument',
        storageRef: storageRef || `./uploads/evidence_${Date.now()}.pdf`,
        sha256Checksum: checksum,
        notes,
        verifiedByOfficer: false,
        uploadedAt: new Date().toISOString(),
      };

      await DbOperations.createEvidence(
        newEvidence,
        {
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorId: actor.id,
          actorRole: actor.role,
          action: 'GRIEVANCE_EVIDENCE_SUBMITTED',
          details: `Uploaded evidence "${title}" for grievance ${complaintKey}. SHA256: ${checksum.substring(0, 16)}...`,
          ipAddress: req.ip || '0.0.0.0',
        },
        req.userClient
      );

      res.json({ success: true, evidence: newEvidence });
    }
  );

  // Pre-registration phone check (rate-limited, never exposes matched user IDs or PII)
  app.post('/api/safety/check-registration', sensitiveAuthLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone } = req.body;
      if (!phone) {
        return res.status(400).json({ error: 'Phone number is required' });
      }

      const phoneAnalysis = TrustSafetyEngine.analyzePhonePattern(phone);
      const dupCheck = await TrustSafetyEngine.detectDuplicateAccounts(phone);

      res.json({
        phoneAnalysis,
        duplicateCheck: {
          isDuplicate: dupCheck.isDuplicate,
          duplicateCount: dupCheck.duplicateCount,
        },
        isSafeToRegister: !dupCheck.isDuplicate && !phoneAnalysis.isSuspicious,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/safety/risk-assessment/user/:id', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const targetUser = await db.findUserById(req.params.id);
      if (!targetUser) return res.status(404).json({ error: 'User not found' });
      const assessment = await TrustSafetyEngine.evaluateUserRisk(targetUser);
      res.json({ assessment });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/safety/risk-assessment/job/:id', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const targetJob = await DbOperations.getJobById(req.params.id);
      if (!targetJob) return res.status(404).json({ error: 'Job not found' });
      const assessment = await TrustSafetyEngine.evaluateJobRisk(targetJob);
      res.json({ assessment });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/safety/analyze-job-ai',
    authenticate,
    requireRole(['employer', 'admin']),
    rateLimiter({ windowMs: 60 * 1000, maxRequests: 30 }),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { title, description, wage, occupation } = req.body;
        if (!title || !description) {
          return res.status(400).json({ error: 'Title and description are required' });
        }
        const wageNum = Number(wage);
        const parsedWage = Number.isFinite(wageNum) && wageNum > 0 ? wageNum : 0;
        const analysis = await TrustSafetyEngine.analyzeJobWithAI(title, description, parsedWage, occupation || 'General Worker');
        res.json({ analysis });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/safety/risk-scoreboard', authenticate, requireRole(['admin']), async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const [users, jobsData] = await Promise.all([
        DbOperations.listUsers(),
        DbOperations.listJobs({ actorRole: 'admin', limit: 100 }),
      ]);

      const userRisks = (
        await Promise.all(
          users
            .filter((u) => u.role !== 'admin')
            .map(async (u) => ({
              user: u,
              risk: await TrustSafetyEngine.evaluateUserRisk(u),
            }))
        )
      ).sort((a, b) => b.risk.score - a.risk.score);

      const jobRisks = (
        await Promise.all(
          jobsData.jobs.map(async (j) => ({
            job: j,
            risk: await TrustSafetyEngine.evaluateJobRisk(j),
          }))
        )
      ).sort((a, b) => b.risk.score - a.risk.score);

      res.json({
        userRisks,
        jobRisks,
        evaluatedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // Account Enforcement (Admin only)
  app.post('/api/admin/users/:id/suspend', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.params.id;
      const { reason } = req.body;
      const actor = req.user!;

      const user = await db.findUserById(userId);
      if (!user) return res.status(404).json({ error: 'User not found' });

      user.status = 'suspended';
      user.suspensionReason = reason || 'Administrative hold pending dispute investigation';

      await DbOperations.updateUserAccountStatus(user, {
        id: `log_suspend_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: actor.id,
        actorRole: 'admin',
        action: 'ACCOUNT_SUSPENDED_BY_OFFICER',
        details: `Suspended account ${user.name} (${user.id}). Reason: ${user.suspensionReason}`,
        ipAddress: req.ip || '0.0.0.0',
      });

      logger.security(`Officer ${actor.id} suspended account ${user.id}`, {
        actorId: actor.id,
        metadata: { targetUserId: user.id, reason },
      });

      res.json({ success: true, message: `Account ${user.name} suspended. User can submit an appeal.`, user });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/users/:id/reinstate', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.params.id;
      const actor = req.user!;

      const user = await db.findUserById(userId);
      if (!user) return res.status(404).json({ error: 'User not found' });

      user.status = 'active';
      user.suspensionReason = undefined;

      await DbOperations.updateUserAccountStatus(user, {
        id: `log_reinstate_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: actor.id,
        actorRole: 'admin',
        action: 'ACCOUNT_REINSTATED_BY_OFFICER',
        details: `Reinstated account ${user.name} (${user.id}) after investigation review.`,
        ipAddress: req.ip || '0.0.0.0',
      });

      res.json({ success: true, message: `Account ${user.name} reinstated to active status.`, user });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/jobs/:id/freeze', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const job = await DbOperations.updateJobStatus(req.params.id, 'paused', {
        id: `log_freeze_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: req.user!.id,
        actorRole: 'admin',
        action: 'JOB_LISTING_FROZEN_BY_OFFICER',
        details: `Paused job listing [${req.params.id}]`,
        ipAddress: req.ip || '0.0.0.0',
      });
      if (!job) return res.status(404).json({ error: 'Job not found' });

      res.json({ success: true, message: `Job listing "${job.title}" paused.`, job });
    } catch (err) {
      next(err);
    }
  });

  // Account Appeals Workflow
  app.get('/api/safety/appeals', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const actor = req.user!;
      const appeals = await DbOperations.listAppeals(actor.id, actor.role, req.userClient);
      res.json({ appeals });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/safety/appeals', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { reason, statement, evidenceNotes } = req.body;
      const actor = req.user!;

      if (!statement) {
        return res.status(400).json({ error: 'Detailed statement is required for an appeal' });
      }

      const appealId = `KS-APL-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      const newAppeal: AccountAppeal = {
        id: `apl_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        appealId,
        userId: actor.id,
        userName: actor.name || 'Appellant',
        userRole: actor.role,
        reason: reason || 'Disputed Administrative Action',
        statement,
        evidenceNotes,
        status: 'submitted',
        submittedAt: new Date().toISOString(),
      };

      await DbOperations.createAppeal(newAppeal, actor, {
        id: `log_appeal_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ACCOUNT_APPEAL_SUBMITTED',
        details: `Submitted formal appeal ${appealId}: "${newAppeal.reason}"`,
        ipAddress: req.ip || '0.0.0.0',
      });

      res.json({ success: true, appeal: newAppeal });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/safety/appeals/:id/review', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response) => {
    const appealKey = req.params.id;
    const { status, adminRemarks } = req.body;
    const allowedStatuses = ['under_review', 'appeal_approved', 'appeal_rejected'];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid appeal status.' });
    }

    try {
      const result = await DbOperations.reviewAppealTx({
        appealKey,
        status,
        adminRemarks,
        adminId: req.user!.id,
        ipAddress: req.ip || '0.0.0.0',
      });
      res.json({ success: true, appeal: result.appeal, user: result.user });
    } catch (err: any) {
      if (err?.message === 'APPEAL_NOT_FOUND') {
        return res.status(404).json({ error: 'Appeal not found' });
      }
      res.status(500).json({ error: 'Failed to adjudicate appeal' });
    }
  });

  // --- ADMIN DASHBOARD, AUDIT LOGS & RELIABLE SCHEDULER ---
  app.get('/api/admin/stats', authenticate, requireRole(['admin']), async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const stats = await DbOperations.getAdminStats();
      res.json(stats);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/audit-logs', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await DbOperations.listAuditLogs(
        Number(req.query.page) || 1,
        Number(req.query.limit) || 100
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/system-logs', authenticate, requireRole(['admin']), (_req: AuthenticatedRequest, res: Response) => {
    res.json({ logs: logger.getRecentLogs() });
  });

  app.get('/api/backup/list', authenticate, requireRole(['admin']), async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const backups = await BackupService.listBackups();
      res.json({ backups });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/backup/create', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const snapshot = await BackupService.createBackup(req.user!.id);
      res.json({
        success: true,
        message: snapshot.note,
        snapshot,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/backup/:id/restore', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await BackupService.restoreBackup(req.params.id, req.user!.id);
      res.json(result);
    } catch (err: any) {
      if (err?.message?.includes('MANAGED_RESTORE_REQUIRED')) {
        return res.status(400).json({ error: err.message, code: 'MANAGED_RESTORE_REQUIRED' });
      }
      res.status(500).json({ error: err?.message || 'Restoration failed' });
    }
  });

  app.get('/api/admin/background-jobs', authenticate, requireRole(['admin']), async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const jobs = await BackgroundJobService.getJobStatuses();
      res.json({ jobs });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/background-jobs/:id/run', authenticate, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!BackgroundJobService.isKnownJob(req.params.id)) {
        return res.status(404).json({ error: `Background job ${req.params.id} not found.` });
      }
      const idempotencyKey =
        (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
        req.header('idempotency-key')?.trim() ||
        undefined;
      const result = await BackgroundJobService.executeJob(req.params.id, {
        triggerSource: 'admin_manual',
        idempotencyKey,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // External Cron Webhook Endpoints (secured by CRON_SECRET timing-safe check OR Admin JWT)
  async function authorizeCronOrAdmin(req: Request, res: Response): Promise<boolean> {
    const providedCronSecret =
      req.header('x-cron-secret')?.trim() ||
      (req.header('authorization')?.startsWith('Bearer ')
        ? req.header('authorization')!.slice(7).trim()
        : '');

    if (config.cronSecret && providedCronSecret) {
      const expectedBuf = Buffer.from(config.cronSecret, 'utf8');
      const providedBuf = Buffer.from(providedCronSecret, 'utf8');
      if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
        return true;
      }
    }

    const authHeader = req.header('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const verified = await verifyAccessToken(token);
      if (verified) {
        if (verified.user.role === 'admin') {
          return true;
        }
        res.status(403).json({
          error: 'Forbidden: Only external cron secret or Administrator role may trigger scheduled jobs.',
          code: 'CRON_FORBIDDEN',
        });
        return false;
      }
    }

    res.status(401).json({
      error: 'Unauthorized: Valid CRON_SECRET header or Administrator bearer token is required.',
      code: 'CRON_UNAUTHORIZED',
    });
    return false;
  }

  app.post('/api/cron/run/:jobId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!(await authorizeCronOrAdmin(req, res))) return;
      const { jobId } = req.params;
      if (!BackgroundJobService.isKnownJob(jobId)) {
        return res.status(404).json({ error: `Unknown cron job ID "${jobId}".`, code: 'JOB_NOT_FOUND' });
      }
      const idempotencyKey =
        req.header('idempotency-key')?.trim() ||
        (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
        undefined;
      const result = await BackgroundJobService.executeJob(jobId, {
        triggerSource: 'external_cron',
        idempotencyKey,
      });
      res.json({ jobId, ...result });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/cron/run-all', async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!(await authorizeCronOrAdmin(req, res))) return;
      const idempotencyPrefix =
        req.header('idempotency-key')?.trim() ||
        (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
        undefined;
      const results = await BackgroundJobService.executeAllJobs('external_cron', idempotencyPrefix);
      res.json({ success: true, results });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/run-tests', authenticate, requireRole(['admin']), async (_req: AuthenticatedRequest, res: Response) => {
    const report = await runBackendTestSuite();
    res.json({ success: true, report });
  });

  // --- KAAMSAATHI AI GUIDE: PERSONAL DIGITAL TEACHER (Public tutorial Q&A + optional user context) ---
  app.post(
    '/api/ai/guide',
    optionalAuthenticate,
    rateLimiter({ windowMs: 60 * 1000, maxRequests: 30 }),
    async (req: AuthenticatedRequest, res: Response) => {
      const { topic, question, language = 'hi' } = req.body || {};

      if (!question || !String(question).trim()) {
        return res.status(400).json({ error: 'Guide question is required.' });
      }

      const cleanQuestion = String(question).trim();
      const cleanTopic = String(topic || 'Platform Guidance').trim();

      if (!ai) {
        return res.status(503).json({
          available: false,
          error: 'AI Guidance assistant requires GEMINI_API_KEY configuration on the server. Step-by-step interactive tutorials and verified platform guides remain available below.',
          code: 'AI_INTEGRATION_PENDING',
        });
      }

      try {
        const schemes = await DbOperations.listGovernmentSchemes();
        const verifiedSchemesList = schemes
          .slice(0, 5)
          .map((s) => `${s.name} (${s.officialUrl})`)
          .join('; ');

        const systemInstruction = `You are "KaamSaathi AI Guide", a patient, warm personal digital teacher helping Indian skilled and informal workers (masons, electricians, plumbers, painters, carpenters, drivers, helpers) learn how to use KaamSaathi safely and grow their career.
Language: Respond strictly in ${language === 'hi' ? 'simple everyday Hindi (Devanagari)' : language === 'kn' ? 'simple everyday Kannada' : 'simple clear English'}.
Active Learning Topic: ${cleanTopic}.
Verified Government Portals on KaamSaathi: ${verifiedSchemesList}.
Rules:
1. Explain step-by-step using a relatable Indian workplace example.
2. Never guarantee scheme eligibility, loan approval, or job placement.
3. Never ask for Aadhaar numbers, bank PINs, or OTPs. Warn against advance-fee job scams and remind workers that National Labour Helpline is 14434.
4. Keep formatting clear, calm, and practical (short numbered steps).`;

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: cleanQuestion,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const answerText =
          response.text ||
          (language === 'hi'
            ? 'कृपया अपना प्रश्न फिर से पूछें या नीचे दिए गए चरण-दर-चरण पाठ चुनें।'
            : language === 'kn'
            ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಮತ್ತೊಮ್ಮೆ ಕೇಳಿ ಅಥವಾ ಕೆಳಗಿನ ಹಂತ-ಹಂತದ ಪಾಠಗಳನ್ನು ನೋಡಿ.'
            : 'Please rephrase your question or explore the step-by-step interactive lessons below.');

        res.json({
          available: true,
          answer: answerText,
          audioText: answerText.replace(/[*#_`]/g, ''),
          language,
          topic: cleanTopic,
        });
      } catch (err: any) {
        logger.warn('KaamSaathi AI Guide fallback', { metadata: { error: String(err) } });
        res.status(503).json({
          available: false,
          error: 'AI Guide is temporarily unavailable. You can continue using the verified step-by-step lessons and quizzes.',
          code: 'AI_TEMPORARILY_UNAVAILABLE',
        });
      }
    }
  );

  // --- SKILL-TO-OPPORTUNITY BRIDGE & PERSONAL AI CAREER COMPANION ---
  app.post(
    '/api/ai/career-bridge',
    optionalAuthenticate,
    rateLimiter({ windowMs: 60 * 1000, maxRequests: 30 }),
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        mode = 'bridge',
        desiredRole = 'Industrial Electrician & Site Maintenance',
        currentSkills = [],
        question = '',
        language = 'en',
      } = req.body || {};

      const allowedModes = ['bridge', 'interview_prep', 'explain_requirements', 'profile_coach'];
      const cleanMode = allowedModes.includes(mode) ? mode : 'bridge';
      const cleanRole = String(desiredRole || 'Skilled Trade Professional').trim().slice(0, 120);
      const cleanQuestion = String(question || '').trim().slice(0, 500);
      const cleanLang: 'en' | 'hi' | 'kn' = language === 'hi' || language === 'kn' ? language : 'en';

      const inputSkills: string[] = Array.isArray(currentSkills)
        ? currentSkills.map((s) => String(s).trim()).filter(Boolean).slice(0, 15)
        : [];

      const [jobsResult, allResources, workerProfile, diaryResult] = await Promise.all([
        DbOperations.listJobs({
          actorId: req.user?.id,
          actorRole: req.user?.role,
          limit: 40,
        }),
        DbOperations.listLearningResources(),
        req.user?.id
          ? DbOperations.getWorkerProfile(req.user.id, req.userClient).catch(() => null)
          : Promise.resolve(null),
        req.user?.id
          ? DbOperations.listWorkDiaries({
              actorId: req.user.id,
              actorRole: req.user.role,
              limit: 20,
              userClient: req.userClient,
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const mergedSkills = Array.from(
        new Set([
          ...inputSkills,
          ...(workerProfile?.skills || []),
          ...(workerProfile?.occupation ? [workerProfile.occupation] : []),
        ])
      ).slice(0, 15);

      const openJobs = (jobsResult.jobs || []).filter((j) => j.status === 'open');
      const roleTokens = cleanRole
        .toLowerCase()
        .split(/[^a-z0-9\u0900-\u097f\u0c80-\u0cff]+/)
        .filter((w) => w.length >= 3);

      const scoredJobs = openJobs
        .map((job) => {
          const hay = `${job.title} ${job.occupation} ${job.description} ${(job.requiredSkills || []).join(' ')}`.toLowerCase();
          const roleScore = roleTokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 3 : 0), 0);
          const skillScore = mergedSkills.reduce(
            (acc, sk) => acc + (hay.includes(sk.toLowerCase()) ? 2 : 0),
            0
          );
          return { job, score: roleScore + skillScore };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map((x) => x.job);

      const scoredCourses = allResources
        .map((resItem) => {
          const hay = `${resItem.title} ${resItem.category} ${resItem.description}`.toLowerCase();
          const roleScore = roleTokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 3 : 0), 0);
          const safetyBoost = hay.includes('safety') || hay.includes('ppe') ? 1 : 0;
          return { resItem, score: roleScore + safetyBoost };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map((x) => x.resItem);

      const derivedRequiredSkills = Array.from(
        new Set([
          ...scoredJobs.flatMap((j) => j.requiredSkills || []),
          'Workplace Safety & PPE',
          'Measurement & Tool Inspection',
          'Digital Attendance & Wage Tracking',
        ])
      ).slice(0, 8);

      const lowerMerged = mergedSkills.map((s) => s.toLowerCase());
      const derivedGaps = derivedRequiredSkills
        .filter((reqSkill) => !lowerMerged.some((m) => reqSkill.toLowerCase().includes(m) || m.includes(reqSkill.toLowerCase())))
        .slice(0, 5);

      const disclaimer =
        cleanLang === 'hi'
          ? 'यह मार्गदर्शन केवल सीखने और करियर योजना के लिए है — कामसाथी एआई नौकरी मिलने या वेतन वृद्धि की गारंटी नहीं देता।'
          : cleanLang === 'kn'
          ? 'ಈ ಮಾರ್ಗದರ್ಶನ ಕಲಿಕೆ ಮತ್ತು ವೃತ್ತಿ ಯೋಜನೆಗಾಗಿ ಮಾತ್ರ — ಕಾಮ್‌ಸಾಥಿ ಎಐ ಉದ್ಯೋಗ ಅಥವಾ ವೇತನ ಹೆಚ್ಚಳದ ಖಾತರಿ ನೀಡುವುದಿಲ್ಲ.'
          : 'Guidance only — KaamSaathi AI does not guarantee job placement, employer selection, or wage increases.';

      if (ai) {
        try {
          const jobsContext = scoredJobs
            .map(
              (j) =>
                `[${j.id}] ${j.title} (${j.occupation}, ${j.location.area}, ₹${j.wageAmount}/${j.wageType}, skills: ${(j.requiredSkills || []).join(', ')})`
            )
            .join('\n');
          const coursesContext = scoredCourses
            .map((c) => `[${c.id}] ${c.title} (category: ${c.category}, ${c.level}, ${c.durationMinutes}m)`)
            .join('\n');

          const diaryNote = diaryResult
            ? `${diaryResult.summary.totalDaysWorked} work days logged in Work Diary.`
            : 'No logged work diary entries available.';

          const modePrompt =
            cleanMode === 'interview_prep'
              ? 'Focus coachingTips on realistic Indian worksite/employer interview questions and confident, practical sample answers.'
              : cleanMode === 'explain_requirements'
              ? 'Focus coachingTips and summary on breaking down tool safety, shift expectations, PPE gear, and practical skills required by employers.'
              : cleanMode === 'profile_coach'
              ? 'Focus coachingTips on factual, honest ways to improve profile completeness (adding verified skills, setting clear availability, tracking work history) without exaggerating.'
              : 'Compare current skills with the desired role requirements, identify realistic learning gaps, and connect matching courses and open job openings.';

          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Desired Role: ${cleanRole}
User Current Skills: ${mergedSkills.join(', ') || 'None specified yet'}
User Work Context: ${diaryNote}
Specific Question: ${cleanQuestion || 'Provide practical guidance for this role.'}

Available Open Jobs on KaamSaathi:
${jobsContext || 'No matching open jobs currently listed.'}

Available Learning Universe Courses:
${coursesContext || 'General safety and trade lessons available.'}`,
            config: {
              systemInstruction: `You are "KaamSaathi Career Companion", helping Indian workers, skilled tradespeople, drivers, and professionals plan realistic career progression.
Language: Respond strictly in ${cleanLang === 'hi' ? 'simple everyday Hindi (Devanagari)' : cleanLang === 'kn' ? 'simple everyday Kannada' : 'clear, respectful English'}.
Task Mode: ${cleanMode}. ${modePrompt}
Rules:
1. Only reference job IDs from the provided list in matchingJobIds, and course IDs from the provided list in suggestedCourseIds.
2. Never guarantee employment, hiring, or salary increases.
3. Never invent fake employers, certifications, or wages.`,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  currentStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                  requiredSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                  learningGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
                  suggestedCourseIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  matchingJobIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  coachingTips: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
            },
          });

          const parsed = JSON.parse((response.text || '{}').trim());
          const validCourseSet = new Set(scoredCourses.map((c) => c.id));
          const validJobSet = new Set(scoredJobs.map((j) => j.id));

          const suggestedCourses = scoredCourses.filter((c) =>
            Array.isArray(parsed.suggestedCourseIds) && parsed.suggestedCourseIds.includes(c.id)
          );
          const matchingJobs = scoredJobs.filter((j) =>
            Array.isArray(parsed.matchingJobIds) && parsed.matchingJobIds.includes(j.id)
          );

          return res.json({
            aiPowered: true,
            mode: cleanMode,
            desiredRole: cleanRole,
            summary: parsed.summary || `Career plan prepared for ${cleanRole}.`,
            currentStrengths:
              Array.isArray(parsed.currentStrengths) && parsed.currentStrengths.length > 0
                ? parsed.currentStrengths.slice(0, 6)
                : mergedSkills,
            requiredSkills:
              Array.isArray(parsed.requiredSkills) && parsed.requiredSkills.length > 0
                ? parsed.requiredSkills.slice(0, 8)
                : derivedRequiredSkills,
            learningGaps:
              Array.isArray(parsed.learningGaps) && parsed.learningGaps.length > 0
                ? parsed.learningGaps.slice(0, 6)
                : derivedGaps,
            suggestedCourses:
              suggestedCourses.length > 0 && validCourseSet.size > 0 ? suggestedCourses : scoredCourses.slice(0, 3),
            matchingJobs:
              matchingJobs.length > 0 && validJobSet.size > 0 ? matchingJobs : scoredJobs.slice(0, 3),
            coachingTips:
              Array.isArray(parsed.coachingTips) && parsed.coachingTips.length > 0
                ? parsed.coachingTips.slice(0, 5)
                : ['Verify site safety requirements before starting any shift.'],
            disclaimer,
          });
        } catch (err) {
          logger.warn('Career bridge Gemini fallback engaged', { metadata: { error: String(err) } });
        }
      }

      // Deterministic, honest DB-backed fallback when GEMINI_API_KEY is not configured
      const fallbackSummary =
        cleanLang === 'hi'
          ? `${cleanRole} के लिए आपके वर्तमान कौशल और उपलब्ध अवसरों की तुलना नीचे दी गई है।`
          : cleanLang === 'kn'
          ? `${cleanRole} ಪಾತ್ರಕ್ಕಾಗಿ ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಕೌಶಲ್ಯಗಳು ಮತ್ತು ಲಭ್ಯವಿರುವ ಅವಕಾಶಗಳ ಹೋಲಿಕೆ ಕೆಳಗಿದೆ.`
          : `Skill-to-opportunity comparison for ${cleanRole} based on active jobs and Learning Universe courses (offline matching mode).`;

      const fallbackTips =
        cleanMode === 'interview_prep'
          ? [
              'Explain two recent jobs or projects you completed safely and on time.',
              'Be ready to describe which hand tools, power tools, or safety gear (PPE) you inspect daily.',
              'Clarify shift timing, overtime rate, and payment schedule respectfully before accepting a job.',
            ]
          : cleanMode === 'explain_requirements'
          ? [
              'Employers commonly check trade familiarity, punctual site attendance, and PPE compliance.',
              'Sample demonstration listings on KaamSaathi are marked clearly—always inspect live employer notes.',
            ]
          : cleanMode === 'profile_coach'
          ? [
              'Keep your primary occupation, city, and expected daily wage accurate in your profile.',
              'Log real daily work in your Work Diary and request employer confirmation where applicable.',
            ]
          : [
              'Start with the linked Learning Universe tracks below to close any remaining skill gaps.',
              'Review matching local openings in Find Jobs to inspect exact wage and location requirements.',
            ];

      res.json({
        aiPowered: false,
        mode: cleanMode,
        desiredRole: cleanRole,
        summary: fallbackSummary,
        currentStrengths: mergedSkills.length > 0 ? mergedSkills : ['Ready to build foundational trade profile'],
        requiredSkills: derivedRequiredSkills,
        learningGaps: derivedGaps,
        suggestedCourses: scoredCourses.slice(0, 3),
        matchingJobs: scoredJobs.slice(0, 3),
        coachingTips: fallbackTips,
        disclaimer,
      });
    }
  );

  // --- GEMINI AI ASSISTANT: "KAAMSAATHI DOST" (Protected & Scoped to req.user) ---
  app.post(
    '/api/ai/dost',
    authenticate,
    rateLimiter({ windowMs: 60 * 1000, maxRequests: 30 }),
    async (req: AuthenticatedRequest, res: Response) => {
      const { message, language = 'hi' } = req.body;

      if (!message || !String(message).trim()) {
        return res.status(400).json({ error: 'Message query is required' });
      }

      const rawText = String(message).trim();
      const lowerText = rawText.toLowerCase();

      const currentUser = req.user!;
      const [workerProfile, diaryResult, jobsResult, governmentSchemes] = await Promise.all([
        DbOperations.getWorkerProfile(currentUser.id, req.userClient),
        DbOperations.listWorkDiaries({ actorId: currentUser.id, actorRole: currentUser.role, limit: 100, userClient: req.userClient }),
        DbOperations.listJobs({ actorId: currentUser.id, actorRole: currentUser.role, limit: 10 }),
        DbOperations.listGovernmentSchemes(),
      ]);

      const userDiary = diaryResult.entries;
      const totalEarned = diaryResult.summary.totalEarned;
      const totalReceived = diaryResult.summary.totalReceived;
      const totalPending = diaryResult.summary.totalPending;

      // Detect consequential intent requiring explicit user confirmation before saving/navigating
      let pendingConfirmation:
        | {
            type: 'log_diary' | 'edit_diary' | 'navigate_tab' | 'apply_job' | 'wage_inquiry';
            title: string;
            summary: string;
            payload: any;
          }
        | undefined;

      const wantsAttendanceEdit =
        currentUser.role === 'worker' &&
        userDiary.length > 0 &&
        /(edit.*attendance|change.*hours|update.*wage|badlo|ghante.*badal|mazdoori.*sudhar|हाजिरी बदल|घंटे बदल|तಿದ್ದುಪಡಿ|ಬದಲಾಯಿಸಿ)/i.test(
          lowerText
        );

      const wantsAttendanceLog =
        !wantsAttendanceEdit &&
        currentUser.role === 'worker' &&
        /(record.*attendance|log.*attendance|attendance.*today|mark.*present|aaj.*haziri|aaj.*kaam|हाजिरी|डायरी में दर्ज|ಇಂದಿನ ಹಾಜರಾತಿ|ಹಾಜರಾತಿ ನಮೂದಿಸಿ)/i.test(
          lowerText
        );

      const wantsJobApply =
        currentUser.role === 'worker' &&
        /(apply.*job|apply.*kaam|naukri.*apply|kaam.*apply|आवेदन|अप्लाई|ಕೆಲಸಕ್ಕೆ ಅರ್ಜಿ|ಅರ್ಜಿ ಹಾಕು)/i.test(lowerText);

      const wantsWageInquiry =
        /(bakaya|kitna.*paisa|hisab|balance|pending.*wage|pending.*payment|calculate.*wage|बकाया|हिसाब|कमाई|ಬಾಕಿ ಹಣ|ಲೆಕ್ಕ|ಗಳಿಕೆ)/i.test(
          lowerText
        );

      const wantsNavJobs = /(find.*job|nearby.*job|kaam.*dikhao|naukri.*dikhao|काम दिखा|नजदीकी काम|ಹತ್ತಿರದ ಉದ್ಯೋಗ|ಕೆಲಸ ಹುಡುಕ)/i.test(
        lowerText
      );
      const wantsNavDiary = /(open.*diary|work diary|diary kholo|ಡೈರಿ ತೆರೆಯಿರಿ)/i.test(lowerText);
      const wantsNavLearn = /(video|learn|training|sikho|सीख|ತರಬೇತಿ|ವಿಡಿಯೋ)/i.test(lowerText);
      const wantsNavGuide = /(guide|tutorial|how to|kaise kare|कैसे करें|ಮಾರ್ಗದರ್ಶಿ)/i.test(lowerText);
      const wantsNavSchemes = /(scheme|e-shram|bocw|yojana|योजना|ಯೋಜನೆ)/i.test(lowerText);

      if (wantsAttendanceEdit) {
        const editableEntry = userDiary.find((e) => e.status === 'recorded') || userDiary[0];
        const wageMatch = rawText.match(/\b(\d{3,4})\b/);
        const hoursMatch = rawText.match(/\b(\d{1,2})\s*(hours|hrs|ghante|गंटे|घंटे|ಗಂಟೆ)/i);
        const newWage = wageMatch ? Number(wageMatch[1]) : editableEntry.agreedDailyWage;
        const newHours = hoursMatch ? Math.min(24, Math.max(1, Number(hoursMatch[1]))) : editableEntry.hoursWorked;
        pendingConfirmation = {
          type: 'edit_diary',
          title:
            language === 'hi'
              ? 'पुष्टि करें: डायरी प्रविष्टि बदलें'
              : language === 'kn'
              ? 'ದೃಢೀಕರಿಸಿ: ಡೈರಿ ನಮೂದು ತಿದ್ದುಪಡಿ'
              : 'Confirm: Update Self-Reported Entry',
          summary:
            language === 'hi'
              ? `${editableEntry.workDate} (${editableEntry.employerName}) · ${newHours} घंटे · ₹${newWage} दैनिक मजदूरी।`
              : language === 'kn'
              ? `${editableEntry.workDate} (${editableEntry.employerName}) · ${newHours} ಗಂಟೆ · ₹${newWage} ದಿನಗೂಲಿ.`
              : `Date ${editableEntry.workDate} (${editableEntry.employerName}) · ${newHours} hrs · ₹${newWage}/day.`,
          payload: {
            entryId: editableEntry.id,
            workDate: editableEntry.workDate,
            hoursWorked: newHours,
            agreedDailyWage: newWage,
            expectedUpdatedAt: editableEntry.updatedAt || editableEntry.createdAt,
            notes: `${editableEntry.notes || 'Work diary'} · Voice update confirmed`,
          },
        };
      } else if (wantsAttendanceLog) {
        const wageNumMatch = rawText.match(/\b(\d{3,4})\b/);
        const hoursMatch = rawText.match(/\b(\d{1,2})\s*(hours|hrs|ghante|घंटे|ಗಂಟೆ)/i);
        const suggestedWage = wageNumMatch ? Number(wageNumMatch[1]) : workerProfile?.expectedDailyWage || 750;
        const suggestedHours = hoursMatch ? Math.min(24, Math.max(1, Number(hoursMatch[1]))) : 8;
        const today = new Date().toISOString().split('T')[0];
        pendingConfirmation = {
          type: 'log_diary',
          title:
            language === 'hi'
              ? 'पुष्टि करें: आज की हाजिरी दर्ज करें'
              : language === 'kn'
              ? 'ದೃಢೀಕರಿಸಿ: ಇಂದಿನ ಹಾಜರಾತಿ ದಾಖಲಿಸಿ'
              : "Confirm: Record Today's Attendance",
          summary:
            language === 'hi'
              ? `दिनांक ${today} · तय दैनिक मजदूरी ₹${suggestedWage} (${suggestedHours} घंटे) — आपकी सहमति के बाद ही सुरक्षित होगा।`
              : language === 'kn'
              ? `ದಿನಾಂಕ ${today} · ದಿನಗೂಲಿ ₹${suggestedWage} (${suggestedHours} ಗಂಟೆ) — ನಿಮ್ಮ ಒಪ್ಪಿಗೆಯ ನಂತರವೇ ಉಳಿಸಲಾಗುವುದು.`
              : `Date ${today} · Daily wage ₹${suggestedWage} (${suggestedHours} hrs) — will only be saved after you confirm.`,
          payload: {
            workDate: today,
            employerName: 'Direct Site Contractor',
            agreedDailyWage: suggestedWage,
            hoursWorked: suggestedHours,
            overtimeHours: 0,
            paymentReceived: 0,
            notes: 'Confirmed via KaamSaathi Dost voice assistant',
          },
        };
      } else if (wantsJobApply) {
        const topJob = jobsResult.jobs.find((j) => j.status === 'open');
        if (topJob) {
          pendingConfirmation = {
            type: 'apply_job',
            title:
              language === 'hi'
                ? 'पुष्टि करें: नौकरी के लिए आवेदन भेजें'
                : language === 'kn'
                ? 'ದೃಢೀಕರಿಸಿ: ಉದ್ಯೋಗಕ್ಕೆ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ'
                : 'Confirm: Apply for Matching Job',
            summary: `${topJob.title} · ${topJob.employerName} (${topJob.location.area}) · ₹${topJob.wageAmount}/${topJob.wageType}`,
            payload: {
              jobId: topJob.id,
              jobTitle: topJob.title,
              employerName: topJob.employerName,
              dailyWageBid: topJob.wageAmount,
              note: 'Applied after voice review with KaamSaathi Dost',
            },
          };
        }
      } else if (wantsWageInquiry) {
        pendingConfirmation = {
          type: 'wage_inquiry',
          title:
            language === 'hi'
              ? 'आपका वेतन हिसाब व UPI QR खोलें?'
              : language === 'kn'
              ? 'ವೇತನ ಲೆಕ್ಕ ಮತ್ತು UPI QR ತೆರೆಯಿರಿ?'
              : 'Review Wage Balance & Open UPI QR?',
          summary:
            language === 'hi'
              ? `कुल कमाई ₹${totalEarned} · प्राप्त ₹${totalReceived} · बकाया ₹${totalPending}`
              : language === 'kn'
              ? `ಒಟ್ಟು ಗಳಿಕೆ ₹${totalEarned} · ಸ್ವೀಕರಿಸಿದ ಹಣ ₹${totalReceived} · ಬಾಕಿ ₹${totalPending}`
              : `Total Earned ₹${totalEarned} · Received ₹${totalReceived} · Pending Balance ₹${totalPending}`,
          payload: {
            tab: 'diary',
            totalEarned,
            totalReceived,
            totalPending,
            daysLogged: userDiary.length,
          },
        };
      } else if (wantsNavJobs) {
        pendingConfirmation = {
          type: 'navigate_tab',
          title: language === 'hi' ? 'काम खोज पेज खोलें?' : language === 'kn' ? 'ಉದ್ಯೋಗ ಹುಡುಕಾಟ ತೆರೆಯಿರಿ' : 'Open Find Jobs Radar?',
          summary: `${jobsResult.jobs.filter((j) => j.status === 'open').length} verified listings available to browse.`,
          payload: { tab: 'jobs' },
        };
      } else if (wantsNavLearn) {
        pendingConfirmation = {
          type: 'navigate_tab',
          title: language === 'hi' ? 'लर्निंग स्टूडियो खोलें?' : language === 'kn' ? 'ಕಲಿಕಾ ಸ್ಟುಡಿಯೋ ತೆರೆಯಿರಿ' : 'Open Learning Studio?',
          summary: 'Browse trade videos, safety lessons, and short quizzes.',
          payload: { tab: 'learn' },
        };
      } else if (wantsNavSchemes) {
        pendingConfirmation = {
          type: 'navigate_tab',
          title: language === 'hi' ? 'सरकारी योजना केंद्र खोलें?' : language === 'kn' ? 'ಸರ್ಕಾರಿ ಯೋಜನೆಗಳ ಕೇಂದ್ರ ತೆರೆಯಿರಿ' : 'Open Government Schemes Portal?',
          summary: 'Inspect official .gov.in worker benefits and eligibility rules.',
          payload: { tab: 'schemes' },
        };
      } else if (wantsNavGuide) {
        pendingConfirmation = {
          type: 'navigate_tab',
          title: language === 'hi' ? 'AI गाइड खोलें?' : language === 'kn' ? 'AI ಮಾರ್ಗದರ್ಶಿ ತೆರೆಯಿರಿ' : 'Open KaamSaathi AI Guide?',
          summary: 'Step-by-step interactive digital teacher.',
          payload: { tab: 'guide' },
        };
      } else if (wantsNavDiary) {
        pendingConfirmation = {
          type: 'navigate_tab',
          title: language === 'hi' ? 'कार्य डायरी खोलें?' : language === 'kn' ? 'ಕೆಲಸದ ಡೈರಿ ತೆರೆಯಿರಿ' : 'Open Work Diary & UPI QR?',
          summary: `Tracked: ₹${totalEarned} earned · ₹${totalPending} pending.`,
          payload: { tab: 'diary' },
        };
      }

      const availableJobsBrief = jobsResult.jobs
        .filter((j) => j.status === 'open')
        .slice(0, 4)
        .map((j) => `- ${j.title} (${j.occupation}) at ${j.location.area}, ${j.location.city}: ₹${j.wageAmount}/day`)
        .join('\n');

      const availableSchemesBrief = governmentSchemes
        .slice(0, 6)
        .map((s) => `- ${s.name} (${s.category}): ${s.description.slice(0, 100)}... Link: ${s.officialUrl}`)
        .join('\n');

      const systemInstruction = `You are "KaamSaathi Dost", a warm, trustworthy voice-first AI companion for Indian informal workers.
Support Hindi (हिन्दी), Kannada (ಕನ್ನಡ), English, and natural code-switching (Hinglish / Kanglish). Answer in (${language}).
Context of authenticated user ONLY:
- Name: ${currentUser.name}
- Role: ${currentUser.role}
- Trade: ${workerProfile?.occupation || 'General Trade'}
- Total Days Logged: ${userDiary.length} days
- Total Earned: ₹${totalEarned}
- Total Received: ₹${totalReceived}
- Pending Balance: ₹${totalPending}
Verified open jobs:
${availableJobsBrief}
Government schemes:
${availableSchemesBrief}
Never fabricate approvals or invent fake payments. Never claim an action is saved before the user taps Confirm.`;

      try {
        if (!ai) {
          throw new Error('GEMINI_API_KEY not configured');
        }
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: rawText,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const replyText =
          response.text ||
          'नमस्ते! मैं कामसाथी दोस्त हूँ। आप मुझसे नौकरी, दिहाड़ी का हिसाब, या सरकारी योजनाओं के बारे में पूछ सकते हैं।';

        let suggestedPrompts = [
          'मेरा कितना पैसा बकाया है?',
          'नजदीकी इलेक्ट्रीशियन और प्लंबर काम दिखाओ',
          'ई-श्रम और पेंशन योजना की जानकारी दो',
          'आज का काम डायरी में दर्ज करो',
        ];
        if (language === 'kn') {
          suggestedPrompts = [
            'ನನ್ನ ಬಾಕಿ ಹಣ ಎಷ್ಟು?',
            'ನನ್ನ ಹತ್ತಿರದ ಉದ್ಯೋಗಗಳನ್ನು ತೋರಿಸಿ',
            'ಕಟ್ಟಡ ಕಾರ್ಮಿಕ ಮಂಡಳಿ (BOCW) ಯೋಜನೆಗಳು',
            'ಇಂದಿನ ಹಾಜರಾತಿ ನಮೂದಿಸಿ',
          ];
        } else if (language === 'en') {
          suggestedPrompts = [
            'How much payment is still pending?',
            'Find plumber & electrician jobs near me',
            'Tell me about e-Shram and BOCW benefits',
            "Record today's work attendance",
          ];
        }

        res.json({
          message: replyText,
          audioText: replyText.replace(/[*#_]/g, ''),
          language,
          pendingConfirmation,
          suggestedPrompts,
        });
      } catch (err: any) {
        logger.warn('KaamSaathi Dost fallback response used', { metadata: { error: String(err) } });
        const fallbackMessage =
          language === 'hi'
            ? `नमस्ते ${currentUser.name}! आपका कुल हिसाब: ${userDiary.length} दिन, कुल कमाई ₹${totalEarned}, प्राप्त ₹${totalReceived}, बकाया ₹${totalPending}।`
            : language === 'kn'
            ? `ನಮಸ್ಕಾರ ${currentUser.name}! ನಿಮ್ಮ ಲೆಕ್ಕ: ${userDiary.length} ದಿನಗಳು, ಒಟ್ಟು ಗಳಿಕೆ ₹${totalEarned}, ಬಂದಿರುವುದು ₹${totalReceived}, ಬಾಕಿ ₹${totalPending}.`
            : `Hello ${currentUser.name}! Your recorded ledger: ${userDiary.length} days logged, ₹${totalEarned} earned, ₹${totalReceived} received, ₹${totalPending} outstanding.`;

        res.json({
          message: fallbackMessage,
          audioText: fallbackMessage,
          language,
          pendingConfirmation,
          suggestedPrompts: [
            'मेरा कितना पैसा बकाया है?',
            'नजदीकी काम दिखाओ',
            'ई-श्रम योजना कैसे लें?',
          ],
        });
      }
    }
  );

  // --- GEMINI AI VOICEOVER / MULTILINGUAL TEXT-TO-SPEECH (Honest availability check) ---
  app.post(
    '/api/ai/tts',
    optionalAuthenticate,
    rateLimiter({ windowMs: 60 * 1000, maxRequests: 25 }),
    async (req: AuthenticatedRequest, res: Response) => {
      const { text, language = 'hi', voiceName } = req.body || {};
      const cleanText = String(text || '').replace(/[*#_`]/g, '').trim().slice(0, 700);
      const cleanLang: 'en' | 'hi' | 'kn' = language === 'hi' || language === 'kn' ? language : 'en';

      if (!cleanText) {
        return res.status(400).json({
          available: false,
          audioGenerated: false,
          error: 'Text is required for speech generation.',
        });
      }

      if (!ai) {
        return res.json({
          available: false,
          audioGenerated: false,
          language: cleanLang,
          reason: 'GEMINI_API_KEY is not configured on the server; client captions/browser speech fallback may be used.',
        });
      }

      const selectedVoice =
        typeof voiceName === 'string' && voiceName.trim()
          ? voiceName.trim()
          : cleanLang === 'hi'
          ? 'Kore'
          : cleanLang === 'kn'
          ? 'Aoede'
          : 'Puck';

      try {
        const ttsResponse = await ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: cleanText,
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: selectedVoice,
                },
              },
            },
          },
        });

        const audioPart = ttsResponse.candidates?.[0]?.content?.parts?.find((part: any) => part?.inlineData?.data);
        const audioBase64 = audioPart?.inlineData?.data;
        const mimeType = audioPart?.inlineData?.mimeType || 'audio/wav';

        if (!audioBase64) {
          return res.json({
            available: false,
            audioGenerated: false,
            language: cleanLang,
            reason: 'Gemini TTS returned empty audio payload.',
          });
        }

        return res.json({
          available: true,
          audioGenerated: true,
          language: cleanLang,
          voiceName: selectedVoice,
          mimeType,
          audioBase64,
        });
      } catch (err: any) {
        logger.warn('Gemini TTS fallback engaged', { metadata: { error: String(err) } });
        return res.json({
          available: false,
          audioGenerated: false,
          language: cleanLang,
          reason: 'Gemini TTS temporarily unavailable; falling back to captions/browser speech.',
        });
      }
    }
  );

  // Explicit JSON 404 for unknown /api routes (must come before SPA HTML fallback in server.ts)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'API endpoint not found',
      code: 'API_NOT_FOUND',
    });
  });

  // Centralized API Error Handler
  app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('Unhandled API route error', err, { context: 'APIErrorHandler' });
    const status = err?.statusCode || err?.status || 500;
    res.status(status).json({
      error: config.isProduction ? 'Internal server error' : err?.message || 'Internal server error',
      code: err?.code || 'INTERNAL_SERVER_ERROR',
    });
  });

  return {
    app,
    server,
    wss,
    close: async () => {
      for (const sockets of wsClients.values()) {
        for (const ws of sockets) {
          try {
            ws.terminate();
          } catch {
            // ignore
          }
        }
      }
      wsClients.clear();
      await new Promise<void>((resolve) => {
        wss.close(() => {
          server.close(() => resolve());
        });
      });
    },
  };
}
