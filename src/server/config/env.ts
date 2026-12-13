import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Ephemeral dev-only fallback secrets (regenerated per process, never hardcoded)
// Production strictly fails validation if real secrets are missing.
const ephemeralDevJwtSecret = !isProduction ? crypto.randomBytes(32).toString('hex') : '';
const ephemeralDevPiiSalt = !isProduction ? crypto.randomBytes(32).toString('hex') : '';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabaseJwtSecret = process.env.SUPABASE_JWT_SECRET || '';
const databaseUrl = process.env.DATABASE_URL || '';

const jwtSecret = process.env.JWT_SECRET || ephemeralDevJwtSecret;
const piiHashSalt = process.env.PII_HASH_SALT || ephemeralDevPiiSalt;

const rawOtpProvider = (process.env.OTP_PROVIDER || 'none').toLowerCase();
const otpProvider: 'none' | 'supabase_phone' =
  rawOtpProvider === 'supabase_phone' ? 'supabase_phone' : 'none';

const enableDemoMode = !isProduction && process.env.ENABLE_DEMO_MODE === 'true';

const ephemeralDevCronSecret = !isProduction ? crypto.randomBytes(24).toString('hex') : '';
const cronSecret = process.env.CRON_SECRET || ephemeralDevCronSecret;
const enableLiveGovtFeeds = process.env.ENABLE_LIVE_GOVT_FEEDS === 'true';

export interface OfficialFeedConfig {
  key: string;
  name: string;
  url: string;
  state: string;
  category: 'welfare' | 'labour_laws' | 'employment' | 'skill_india' | 'announcements';
  isOfficialPib: boolean;
}

function parseConfiguredFeeds(): OfficialFeedConfig[] {
  const raw = process.env.GOVT_NEWS_FEEDS_JSON;
  if (!raw || !raw.trim() || raw.length > 20_000) return [];
  const allowedCategories = new Set(['welfare', 'labour_laws', 'employment', 'skill_india', 'announcements']);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((feed): feed is Record<string, unknown> => Boolean(feed && typeof feed === 'object' && !Array.isArray(feed)))
      .filter((feed) => {
        if (typeof feed.key !== 'string' || !/^[a-z0-9_-]{2,64}$/i.test(feed.key)) return false;
        if (typeof feed.name !== 'string' || !feed.name.trim() || feed.name.length > 120) return false;
        if (typeof feed.url !== 'string' || feed.url.length > 2048) return false;
        try {
          const url = new URL(feed.url);
          if (url.protocol !== 'https:' || url.username || url.password) return false;
        } catch { return false; }
        if (typeof feed.state !== 'string' || !feed.state.trim() || feed.state.length > 80) return false;
        if (typeof feed.category !== 'string' || !allowedCategories.has(feed.category)) return false;
        return typeof feed.isOfficialPib === 'boolean';
      })
      .slice(0, 10)
      .map((feed) => ({
        key: feed.key as string,
        name: (feed.name as string).trim(),
        url: (feed.url as string).trim(),
        state: (feed.state as string).trim(),
        category: feed.category as OfficialFeedConfig['category'],
        isOfficialPib: feed.isOfficialPib as boolean,
      }));
  } catch {
    // Invalid feed configuration fails closed: no external URLs are fetched.
  }
  return [];
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  // Set only to the exact trusted proxy hop count for the hosting topology.
  // Leave unset/0 when the server is directly exposed to the internet.
  trustProxyHops: Math.max(0, Math.min(10, Number.parseInt(process.env.TRUST_PROXY_HOPS || '0', 10) || 0)),
  nodeEnv,
  isProduction,
  jwtSecret,
  piiHashSalt,
  cronSecret,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  supabase: {
    url: supabaseUrl,
    anonKey: supabaseAnonKey,
    serviceRoleKey: supabaseServiceRoleKey,
    jwtSecret: supabaseJwtSecret,
    databaseUrl,
  },
  otp: {
    provider: otpProvider,
    isConfigured: otpProvider === 'supabase_phone' && Boolean(supabaseUrl && supabaseAnonKey),
  },
  enableDemoMode,
  scheduler: {
    enableDevIntervals: !isProduction && process.env.ENABLE_DEV_SCHEDULER !== 'false',
    lockLeaseSeconds: 300,
  },
  feeds: {
    enableLiveFetch: enableLiveGovtFeeds,
    configuredFeeds: parseConfiguredFeeds(),
  },
  rateLimit: {
    windowMs: 60 * 1000, // 1 minute
    maxRequestsPerIp: 120,
    maxAuthAttempts: 15,
  },
  upload: {
    maxFileSize: 5 * 1024 * 1024, // 5 MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    uploadDir: process.env.UPLOAD_DIR || './uploads',
  },
  database: {
    maxPoolSize: 20,
    idleTimeoutMs: 30000,
    connectionTimeoutMs: 5000,
    devStorePath: process.env.DEV_STORE_PATH || './.data/kaamsaathi-dev-db.json',
  },
  backup: {
    backupDir: process.env.BACKUP_DIR || './.backups',
    intervalMs: 12 * 60 * 60 * 1000, // Every 12 hours
    retentionDays: 30,
  },
};

export interface EnvValidationResult {
  valid: boolean;
  missingRequired: string[];
  warnings: string[];
}

export function validateEnvironment(throwOnFailure = isProduction): EnvValidationResult {
  const missingRequired: string[] = [];
  const warnings: string[] = [];

  if (isProduction && process.env.ENABLE_DEMO_MODE === 'true') {
    const msg = 'SECURITY VIOLATION: ENABLE_DEMO_MODE=true is strictly forbidden in production.';
    missingRequired.push('ENABLE_DEMO_MODE_MUST_BE_FALSE');
    if (throwOnFailure) {
      throw new Error(msg);
    }
  }

  const requiredInProduction: Array<[string, string]> = [
    ['SUPABASE_URL', config.supabase.url],
    ['SUPABASE_ANON_KEY', config.supabase.anonKey],
    ['SUPABASE_SERVICE_ROLE_KEY', config.supabase.serviceRoleKey],
    ['JWT_SECRET', process.env.JWT_SECRET || ''],
    ['PII_HASH_SALT', process.env.PII_HASH_SALT || ''],
  ];

  // Production requires either DATABASE_URL or Supabase admin credentials for persistent storage
  if (isProduction && !config.supabase.databaseUrl && !(config.supabase.url && config.supabase.serviceRoleKey)) {
    missingRequired.push('DATABASE_URL_OR_SUPABASE_CREDENTIALS');
  }

  for (const [key, val] of requiredInProduction) {
    if (!val || val.trim().length === 0) {
      if (isProduction) {
        missingRequired.push(key);
      } else {
        warnings.push(`${key} is not configured (running in local development mode).`);
      }
    }
  }

  if (isProduction && (config.jwtSecret.length < 32 || config.piiHashSalt.length < 32)) {
    missingRequired.push('JWT_SECRET_AND_PII_HASH_SALT_MIN_32_CHARS');
  }

  if (isProduction && (!process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16)) {
    warnings.push('CRON_SECRET is not set (>=16 chars recommended); /api/cron/* endpoints will accept Admin JWT only.');
  }

  if (!config.otp.isConfigured) {
    warnings.push('OTP_PROVIDER is not configured (OTP endpoints will report setup pending).');
  }

  if (!config.feeds.enableLiveFetch) {
    warnings.push('ENABLE_LIVE_GOVT_FEEDS is disabled (news sync reports integration_pending without fabricating content).');
  }

  if (throwOnFailure && missingRequired.length > 0) {
    throw new Error(
      `Missing or invalid required production environment variables: ${missingRequired.join(', ')}. Server refused to start insecurely.`
    );
  }

  return {
    valid: missingRequired.length === 0,
    missingRequired,
    warnings,
  };
}
