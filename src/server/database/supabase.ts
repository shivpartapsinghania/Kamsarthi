import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Pool, PoolClient } from 'pg';
import { config } from '../config/env.ts';
import { logger } from '../services/logger.ts';

let adminClient: SupabaseClient | null = null;
let anonClient: SupabaseClient | null = null;
let pgPool: Pool | null = null;

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(config.supabase.url && config.supabase.anonKey);
}

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(config.supabase.url && config.supabase.serviceRoleKey);
}

export function isPostgresPoolConfigured(): boolean {
  return Boolean(config.supabase.databaseUrl);
}

/**
 * Anonymous/public Supabase client (only anon key, never service role).
 */
export function getSupabaseAnonClient(): SupabaseClient {
  if (!isSupabaseAuthConfigured()) {
    throw new Error('Supabase URL and Anon Key are not configured.');
  }
  if (!anonClient) {
    anonClient = createClient(config.supabase.url, config.supabase.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return anonClient;
}

/**
 * User-scoped Supabase client using the caller's verified JWT token.
 * PostgreSQL Row Level Security (auth.uid()) is enforced natively on every query.
 */
export function createUserScopedClient(accessToken: string): SupabaseClient {
  if (!isSupabaseAuthConfigured()) {
    throw new Error('Supabase URL and Anon Key are not configured.');
  }
  return createClient(config.supabase.url, config.supabase.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Privileged service-role client. ONLY invoke after explicit server-side RBAC/ownership checks
 * or for system-level background tasks and JWT verification.
 */
export function getServiceAdminClient(): SupabaseClient {
  if (!isSupabaseAdminConfigured()) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured.');
  }
  if (!adminClient) {
    adminClient = createClient(config.supabase.url, config.supabase.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminClient;
}

/**
 * Direct PostgreSQL Pool for SQL migrations, PostGIS queries, and explicit ACID transactions.
 */
export function getPgPool(): Pool | null {
  if (!isPostgresPoolConfigured()) {
    return null;
  }
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: config.supabase.databaseUrl,
      max: config.database.maxPoolSize,
      idleTimeoutMillis: config.database.idleTimeoutMs,
      connectionTimeoutMillis: config.database.connectionTimeoutMs,
      ssl: config.supabase.databaseUrl.includes('localhost') || config.supabase.databaseUrl.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
    });

    pgPool.on('error', (err) => {
      logger.error('PostgreSQL pool error', err, { context: 'PgPool' });
    });
  }
  return pgPool;
}

/**
 * Runs an atomic PostgreSQL transaction. When actorContext is provided, sets
 * transaction-local RLS context variables for SQL policies.
 */
export async function withPgTransaction<T>(
  operation: (client: PoolClient) => Promise<T>,
  actorContext?: { userId: string; role: string }
): Promise<T> {
  const pool = getPgPool();
  if (!pool) {
    throw new Error('DATABASE_URL is not configured for direct PostgreSQL transactions.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (actorContext) {
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [actorContext.userId]);
      await client.query(`SELECT set_config('app.current_user_role', $1, true)`, [actorContext.role]);
    }
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closeDatabaseConnections(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}
