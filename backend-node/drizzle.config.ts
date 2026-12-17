import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { defineConfig } from 'drizzle-kit';

loadDotenv({ path: resolve(process.cwd(), '../.env'), quiet: true });
loadDotenv({ path: resolve(process.cwd(), '.env'), quiet: true });

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL must be set to generate or apply database migrations.');
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: '../migrations/drizzle',
  dbCredentials: { url: process.env.DATABASE_URL },
  strict: true,
  verbose: true,
});
