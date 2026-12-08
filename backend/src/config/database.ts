import { Pool, QueryResult, QueryResultRow } from 'pg';
import { env } from './env';

const poolConfig = env.databaseUrl
  ? { connectionString: env.databaseUrl }
  : {
      host: env.pgHost,
      port: env.pgPort,
      database: env.pgDatabase,
      user: env.pgUser,
      password: env.pgPassword,
    };

export const pool = new Pool({
  ...poolConfig,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]', err.message);
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  postgisInstalled: boolean;
  postgisVersion: string | null;
  error?: string;
}> {
  if (!env.databaseUrl && !env.pgPassword) {
    return {
      connected: false,
      postgisInstalled: false,
      postgisVersion: null,
      error: 'Database credentials not configured (set DATABASE_URL or PGPASSWORD in .env)',
    };
  }

  try {
    await pool.query('SELECT 1 AS ok');
    const postgisRes = await pool.query<{ version: string }>(
      "SELECT extversion AS version FROM pg_extension WHERE extname = 'postgis'"
    );
    const postgisRow = postgisRes.rows[0];
    return {
      connected: true,
      postgisInstalled: Boolean(postgisRow),
      postgisVersion: postgisRow?.version ?? null,
    };
  } catch (err) {
    return {
      connected: false,
      postgisInstalled: false,
      postgisVersion: null,
      error: err instanceof Error ? err.message : 'Unknown database error',
    };
  }
}
