import { Pool } from 'pg';
import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { AppConfig } from './env.js';

/**
 * Neon exige TLS sur ses endpoints TCP ; l'URL du tableau de bord porte déjà
 * `sslmode=` (que node-postgres lit nativement). Si le sslmode est absent d'un
 * hôte Neon, on force le TLS vérifié plutôt que de tomber en clair.
 */
function sslFor(connectionString: string): { ssl?: { rejectUnauthorized: boolean } } {
  if (/[?&]sslmode=/i.test(connectionString)) return {};
  try {
    const host = new URL(connectionString).hostname;
    if (host.endsWith('.neon.tech')) return { ssl: { rejectUnauthorized: true } };
  } catch { /* URL invalide : laisser pg produire son erreur standard */ }
  return {};
}

/** Converts trusted positional SQL templates to Drizzle SQL with bound values. */
export function bindPositionalParameters(statement: string, values: readonly unknown[] = []): SQL {
  const matches = [...statement.matchAll(/\$(\d+)/g)];
  const query = sql.empty();
  const usedParameters = new Set<number>();
  let cursor = 0;

  for (const match of matches) {
    const token = match[0];
    const offset = match.index;
    const parameterIndex = Number(match[1]) - 1;
    if (offset === undefined || parameterIndex < 0 || parameterIndex >= values.length) {
      throw new Error('SQL parameter placeholder does not match provided values');
    }
    query.append(sql.raw(statement.slice(cursor, offset)));
    query.append(sql`${sql.param(values[parameterIndex])}`);
    usedParameters.add(parameterIndex);
    cursor = offset + token.length;
  }

  if (cursor < statement.length) query.append(sql.raw(statement.slice(cursor)));
  if (usedParameters.size !== values.length) throw new Error('Unexpected SQL parameters supplied');
  return query;
}

export function createDatabase(config: AppConfig) {
  const pool = new Pool({ connectionString: config.DATABASE_URL, max: 10, ...sslFor(config.DATABASE_URL) });
  const db = drizzle({ client: pool });
  const health = {
    async ping() {
      await db.execute(sql`SELECT 1`);
    },
  };
  const executor = {
    async query(statement: string, values: unknown[] = []) {
      const result = await db.execute(bindPositionalParameters(statement, values));
      return { rows: result.rows as Record<string, unknown>[] };
    },
  };
  return { db, pool, executor, health };
}

export type Database = ReturnType<typeof createDatabase>['db'];
