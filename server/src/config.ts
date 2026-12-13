import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_DIR = path.resolve(here, '..');
dotenv.config({ path: path.join(SERVER_DIR, '.env'), quiet: true } as dotenv.DotenvConfigOptions);

const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(SERVER_DIR, 'data');

export const config = {
  port: Number(process.env.PORT) || 8787,
  adminPassword: process.env.ADMIN_PASSWORD || '',
  dataDir,
  dbPath: path.join(dataDir, 'office.db'),
  /** minutos sem evento até um agente external ser considerado offline */
  ingestTimeoutMin: Number(process.env.INGEST_TIMEOUT_MIN) > 0 ? Number(process.env.INGEST_TIMEOUT_MIN) : 10,
  clientDist: path.resolve(SERVER_DIR, '..', 'client', 'dist'),
};

export const env = (name: string): string => (process.env[name] || '').trim();
