import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { SupabaseClient } from '@supabase/supabase-js';
import { db } from '../database/db.ts';
import {
  createUserScopedClient,
  getSupabaseAnonClient,
  isSupabaseAuthConfigured,
} from '../database/supabase.ts';
import { config } from '../config/env.ts';
import { User, UserRole } from '../../types/index.ts';
import { logger } from '../services/logger.ts';

export interface AuthenticatedRequest extends Request {
  user?: User;
  actorId?: string;
  actorRole?: UserRole;
  accessToken?: string;
  userClient?: SupabaseClient;
  requestId?: string;
}

interface SignedTokenPayload {
  sub: string;
  role: UserRole;
  iss: string;
  iat: number;
  exp: number;
  jti: string;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64').toString('utf8');
}

/**
 * Signs a short-lived HMAC-SHA256 JWT token using the server's secret.
 * Used for dev/test sessions when Supabase Auth is not externally provisioned,
 * or for server-issued OTP/session assertions.
 */
export function signServerSessionToken(
  user: Pick<User, 'id' | 'role'>,
  ttlSeconds = 3600
): string {
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET is not configured.');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: SignedTokenPayload = {
    sub: user.id,
    role: user.role,
    iss: 'kaamsaathi-auth',
    iat: now,
    exp: now + ttlSeconds,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const payloadEnc = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${header}.${payloadEnc}`;
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', config.jwtSecret).update(signingInput).digest()
  );
  return `${signingInput}.${sig}`;
}

function verifyHmacJwt(token: string, secret: string): Record<string, any> | null {
  if (!secret || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const signingInput = `${headerB64}.${payloadB64}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(signingInput).digest()
  );

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsedHeader = JSON.parse(base64UrlDecode(headerB64));
    if (parsedHeader.alg !== 'HS256') return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp < now) {
      return null;
    }
    if (!payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface VerifiedSessionResult {
  user: User;
  isSupabaseJwt: boolean;
  userClient?: SupabaseClient;
}

/**
 * Cryptographically verifies a Bearer JWT token via:
 * 1. Supabase Auth (`supabase.auth.getUser(token)` / `SUPABASE_JWT_SECRET`), resolving `auth.uid()` -> `public.users`
 * 2. Server-signed session JWT (`JWT_SECRET`, iss: 'kaamsaathi-auth')
 * NEVER accepts raw user IDs or untrusted browser headers.
 */
export async function verifyAccessToken(token: string): Promise<VerifiedSessionResult | null> {
  if (!token || typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed || trimmed.split('.').length !== 3) {
    // Reject non-JWT raw strings such as "usr_worker_1" immediately
    return null;
  }

  // 1. Check Supabase Auth token if configured
  if (isSupabaseAuthConfigured()) {
    try {
      const anonClient = getSupabaseAnonClient();
      const { data, error } = await anonClient.auth.getUser(trimmed);

      if (!error && data?.user) {
        const authUser = data.user;
        const userClient = createUserScopedClient(trimmed);

        let appUser = await db.findUserByAuthUserId(authUser.id);
        if (!appUser) {
          // Auto-provision safe default 'worker' profile on first authenticated Supabase login
          // Never allow metadata from browser to elevate to 'admin'!
          const requestedRole = authUser.user_metadata?.role === 'employer' ? 'employer' : 'worker';
          const rawPhone = authUser.phone || authUser.user_metadata?.phone || '';
          const maskedPhone =
            rawPhone.length >= 10
              ? `+91 ${rawPhone.slice(-10, -8)}XXX-XX${rawPhone.slice(-3)}`
              : '+91 00XXX-XX000';
          const phoneHash = rawPhone
            ? crypto.createHmac('sha256', config.piiHashSalt).update(rawPhone).digest('hex')
            : crypto.createHmac('sha256', config.piiHashSalt).update(authUser.id).digest('hex');

          appUser = {
            id: `usr_${requestedRole}_${authUser.id.replace(/-/g, '').slice(0, 12)}`,
            authUserId: authUser.id,
            name:
              authUser.user_metadata?.full_name ||
              authUser.user_metadata?.name ||
              authUser.email?.split('@')[0] ||
              'KaamSaathi Member',
            phone: maskedPhone,
            phoneHash,
            role: requestedRole,
            email: authUser.email || undefined,
            preferredLanguage: authUser.user_metadata?.preferred_language || 'hi',
            city: authUser.user_metadata?.city || 'Bengaluru',
            state: authUser.user_metadata?.state || 'Karnataka',
            verifiedBadges: {
              mobile: Boolean(authUser.phone_confirmed_at),
              identity: false,
              business: false,
              skills: false,
            },
            kycStatus: 'pending',
            status: 'active',
            createdAt: new Date().toISOString(),
          };

          await db.saveUserWithProfile({ user: appUser });
        }

        return { user: appUser, isSupabaseJwt: true, userClient };
      }
    } catch (err) {
      logger.warn('Supabase JWT verification error', {
        context: 'AuthMiddleware',
        metadata: { error: String(err) },
      });
    }
  }

  // 2. Fallback: verify Supabase JWT locally if SUPABASE_JWT_SECRET is explicitly set
  if (config.supabase.jwtSecret) {
    const sbClaims = verifyHmacJwt(trimmed, config.supabase.jwtSecret);
    if (sbClaims && sbClaims.sub) {
      const appUser =
        (await db.findUserByAuthUserId(sbClaims.sub)) || (await db.findUserById(sbClaims.sub));
      if (appUser) {
        return {
          user: appUser,
          isSupabaseJwt: true,
          userClient: isSupabaseAuthConfigured() ? createUserScopedClient(trimmed) : undefined,
        };
      }
    }
  }

  // 3. Verify server-signed KaamSaathi session JWT (only valid when signed by this server's secret)
  const serverClaims = verifyHmacJwt(trimmed, config.jwtSecret);
  if (serverClaims && serverClaims.iss === 'kaamsaathi-auth') {
    const user = await db.findUserById(serverClaims.sub);
    if (user) {
      return { user, isSupabaseJwt: false };
    }
  }

  return null;
}

/**
 * Strict authentication middleware. Rejects missing, raw, expired, or forged tokens with 401.
 */
export async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    logger.security('Unauthenticated request blocked (missing Bearer token)', {
      ip: req.ip,
      path: req.originalUrl,
      method: req.method,
    });
    return res.status(401).json({
      error: 'Unauthorized: Valid Bearer authentication token is required.',
      code: 'AUTH_REQUIRED',
    });
  }

  const token = authHeader.substring(7).trim();
  const verified = await verifyAccessToken(token);

  if (!verified) {
    logger.security('Invalid or forged authentication token rejected', {
      ip: req.ip,
      path: req.originalUrl,
      method: req.method,
    });
    return res.status(401).json({
      error: 'Unauthorized: Invalid, expired, or forged authentication token.',
      code: 'INVALID_TOKEN',
    });
  }

  req.user = verified.user;
  req.actorId = verified.user.id;
  req.actorRole = verified.user.role;
  req.accessToken = token;
  req.userClient = verified.userClient;
  req.requestId = `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  next();
}

/**
 * Optional authentication for public-readable endpoints (e.g. GET /api/jobs).
 * Attaches verified user if Bearer token is valid, otherwise proceeds anonymously without leaking user data.
 */
export async function optionalAuthenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    const verified = await verifyAccessToken(token);
    if (verified) {
      req.user = verified.user;
      req.actorId = verified.user.id;
      req.actorRole = verified.user.role;
      req.accessToken = token;
      req.userClient = verified.userClient;
    }
  }
  next();
}
