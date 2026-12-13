import fs from 'fs';
import path from 'path';
import { getPgPool } from './supabase.ts';
import { logger } from '../services/logger.ts';

export async function runMigrations(migrationsDir = path.resolve(process.cwd(), 'supabase/migrations')): Promise<{
  executed: string[];
  skipped: string[];
}> {
  const pool = getPgPool();
  if (!pool) {
    throw new Error('DATABASE_URL is required to execute SQL migrations.');
  }

  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const executed: string[] = [];
  const skipped: string[] = [];

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public._schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const appliedRes = await client.query<{ filename: string }>(
      'SELECT filename FROM public._schema_migrations'
    );
    const appliedSet = new Set(appliedRes.rows.map((r) => r.filename));

    for (const file of files) {
      if (appliedSet.has(file)) {
        skipped.push(file);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO public._schema_migrations (filename) VALUES ($1)',
          [file]
        );
        await client.query('COMMIT');
        executed.push(file);
        logger.info(`Applied database migration: ${file}`, { context: 'Migrations' });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    client.release();
  }

  return { executed, skipped };
}

// Allow standalone CLI execution: npx tsx src/server/database/migrate.ts
if (process.argv[1] && process.argv[1].endsWith('migrate.ts')) {
  runMigrations()
    .then((res) => {
      console.log('Migration run complete:', JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
