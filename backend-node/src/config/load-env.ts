import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

// Resolve the shared project-level .env when invoked from backend-node scripts.
// Existing process environment always takes precedence (dotenv default override=false).
loadDotenv({ path: resolve(process.cwd(), '../.env'), quiet: true });
loadDotenv({ path: resolve(process.cwd(), '.env'), quiet: true });
