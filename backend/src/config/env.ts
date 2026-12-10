import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const buildingFloorHeightMeters = Number(process.env.BUILDING_FLOOR_HEIGHT_METERS ?? 3.4);
if (!Number.isFinite(buildingFloorHeightMeters) || buildingFloorHeightMeters <= 0) {
  throw new Error('BUILDING_FLOOR_HEIGHT_METERS must be a positive number.');
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.BACKEND_PORT || 5000),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  pgHost: process.env.PGHOST || 'localhost',
  pgPort: Number(process.env.PGPORT || 5432),
  pgDatabase: process.env.PGDATABASE || 'simucity_ai',
  pgUser: process.env.PGUSER || 'postgres',
  pgPassword: process.env.PGPASSWORD || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-jwt-secret-change-before-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  simulationServiceUrl: process.env.SIMULATION_SERVICE_URL || 'http://localhost:8000',
  simulationTimeoutMs: Number(process.env.SIMULATION_TIMEOUT_MS || 120000),
  buildingFloorHeightMeters,
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 300),
};
