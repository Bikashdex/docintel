import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

function intFromEnv(value, fallback, { min, max, name }) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid ${name}: "${value}" (expected an integer between ${min} and ${max})`);
  }
  return parsed;
}

/**
 * Reads runtime configuration from environment variables. Kept deliberately
 * small: everything else is a fixed engineering decision documented in README.
 */
export function loadConfig(env = process.env) {
  const port = intFromEnv(env.PORT, 3000, { min: 0, max: 65535, name: 'PORT' });
  const dbFile = env.DB_FILE
    ? path.resolve(PROJECT_ROOT, env.DB_FILE)
    : path.join(PROJECT_ROOT, 'data', 'docintel.sqlite');

  return {
    port,
    dbFile,
    nodeEnv: env.NODE_ENV ?? 'development',
    autoSeed: env.AUTO_SEED !== 'false',
    logRequests: env.LOG_REQUESTS !== 'false',
    publicDir: path.join(PROJECT_ROOT, 'public'),
  };
}
