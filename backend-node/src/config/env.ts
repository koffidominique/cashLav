import './load-env.js';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().url().refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), 'DATABASE_URL must be a PostgreSQL URL.'),
  NEON_AUTH_BASE_URL: z.string().url().min(1),
  NEON_AUTH_ISSUER: z.string().url().optional(),
  NEON_AUTH_AUDIENCE: z.string().min(1).optional(),
  NEON_AUTH_JWKS_URL: z.string().url().min(1),
  FRONTEND_URL: z.string().url(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TICKETS_WRITES_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  REDIS_URL: z.string().url().optional(),
}).superRefine((value, ctx) => {
  if (value.NODE_ENV === 'production') {
    if (!value.NEON_AUTH_ISSUER || !value.NEON_AUTH_AUDIENCE) {
      ctx.addIssue({ code: 'custom', path: ['NEON_AUTH_ISSUER'], message: 'NEON_AUTH_ISSUER and NEON_AUTH_AUDIENCE are required in production.' });
    }
    if (!value.NEON_AUTH_BASE_URL.startsWith('https://') || !value.NEON_AUTH_JWKS_URL.startsWith('https://') || !value.FRONTEND_URL.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['FRONTEND_URL'], message: 'Production Auth and frontend URLs must use HTTPS.' });
    }
  }
});

export type AppConfig = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;
  const summary = result.error.issues.map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`).join('; ');
  throw new Error(`Invalid server configuration: ${summary}`);
}
