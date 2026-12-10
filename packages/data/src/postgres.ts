import { PostgresDialect } from '@zenstackhq/orm/dialects/postgres';
import { Pool, type PoolConfig } from 'pg';

/**
 * A PostgreSQL database as the app's database: `DATABASE_URL`, or the pool settings given here.
 */
export function postgres(options: PoolConfig = {}) {
  const connectionString = options.connectionString ?? process.env.DATABASE_URL;
  if (!connectionString && !options.host)
    throw new Error('DATABASE_URL is required for PostgreSQL.');
  return new PostgresDialect({
    pool: async () => {
      const pool = new Pool({ ...options, connectionString });
      // An idle connection the server closed is reported as an `error` event; unheard, it ends the process.
      pool.on('error', () => undefined);
      return pool;
    },
  });
}
