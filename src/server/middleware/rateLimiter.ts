import { Request, Response, NextFunction } from 'express';
import { logger } from '../services/logger.ts';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

// This is a bounded, per-process fallback limiter. For multi-instance production
// deployments use a shared store (for example Redis/Upstash) so limits are global.
const ipBuckets = new Map<string, RateLimitRecord>();
const MAX_BUCKETS = 50_000;
const CLEANUP_EVERY = 256;
let requestsSinceCleanup = 0;

function pruneExpiredBuckets(now: number) {
  for (const [key, record] of ipBuckets) {
    if (now > record.resetAt) ipBuckets.delete(key);
  }
}

export function rateLimiter(options: {
  windowMs?: number;
  maxRequests?: number;
  message?: string;
} = {}) {
  const windowMs = options.windowMs || 60 * 1000;
  const maxRequests = options.maxRequests || 120;
  const errorMessage = options.message || 'Too many requests. Please slow down and try again.';

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
    const key = `${ip}_${req.baseUrl || req.path}`;
    const now = Date.now();

    requestsSinceCleanup += 1;
    if (requestsSinceCleanup >= CLEANUP_EVERY || ipBuckets.size >= MAX_BUCKETS) {
      pruneExpiredBuckets(now);
      requestsSinceCleanup = 0;
    }

    let record = ipBuckets.get(key);

    if (!record || now > record.resetAt) {
      // Fail closed rather than allowing unbounded memory growth during an IP/path flood.
      if (!record && ipBuckets.size >= MAX_BUCKETS) {
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
          error: 'Request protection is temporarily at capacity. Please retry shortly.',
          code: 'RATE_LIMIT_CAPACITY',
        });
      }
      record = { count: 1, resetAt: now + windowMs };
      ipBuckets.set(key, record);
    } else {
      record.count += 1;
    }

    const remaining = Math.max(0, maxRequests - record.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((record.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));

    if (record.count > maxRequests) {
      res.setHeader('Retry-After', retryAfterSeconds);
      logger.warn(`Rate limit exceeded for IP: ${ip}`, {
        path: req.originalUrl,
        ip,
        metadata: { count: record.count, limit: maxRequests },
      });

      return res.status(429).json({
        error: errorMessage,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
      });
    }

    next();
  };
}

// Stricter limiter for sensitive auth routes (OTP request, verification).
export const authRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 15,
  message: 'Too many authentication attempts. Please wait 1 minute before retrying.',
});
