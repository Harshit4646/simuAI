import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { Client } = require(path.resolve('backend/node_modules/pg'));
const dotenv = require(path.resolve('backend/node_modules/dotenv'));

dotenv.config({ path: path.resolve('.env') });

async function ensureDatabaseExists() {
  const dbName = process.env.PGDATABASE || 'simucity_ai';
  const adminClient = new Client({
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    database: 'postgres',
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '',
  });

  await adminClient.connect();
  const existsRes = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (existsRes.rowCount === 0) {
    console.log(`[Migrate] Creating database "${dbName}"...`);
    await adminClient.query(`CREATE DATABASE "${dbName}"`);
  } else {
    console.log(`[Migrate] Database "${dbName}" already exists.`);
  }
  await adminClient.end();
}

async function runMigrations() {
  await ensureDatabaseExists();

  const client = new Client({
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE || 'simucity_ai',
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '',
  });

  await client.connect();

  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const migrationsDir = path.resolve('database/migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    const check = await client.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [file]);
    if (check.rowCount > 0) {
      console.log(`[Migrate] Skipping already applied migration: ${file}`);
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    console.log(`[Migrate] Applying migration: ${file}`);
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`[Migrate] Successfully applied: ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  }

  const seedsDir = path.resolve('database/seeds');
  if (fs.existsSync(seedsDir)) {
    const seedFiles = fs.readdirSync(seedsDir).filter((f) => f.endsWith('.sql')).sort();
    for (const seed of seedFiles) {
      const sql = fs.readFileSync(path.join(seedsDir, seed), 'utf8');
      console.log(`[Seed] Running seed: ${seed}`);
      await client.query(sql);
    }
  }

  await client.end();
  console.log('[Migrate] All migrations and seeds completed.');
}

runMigrations().catch((err) => {
  console.error('[Migrate Error]', err.message);
  process.exit(1);
});
