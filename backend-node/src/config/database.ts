import { Pool } from '@neondatabase/serverless';
import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-serverless';
import type { AppConfig } from './env.js';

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
    query.append(sql`${values[parameterIndex]}`);
    usedParameters.add(parameterIndex);
    cursor = offset + token.length;
  }

  if (cursor < statement.length) query.append(sql.raw(statement.slice(cursor)));
  if (usedParameters.size !== values.length) throw new Error('Unexpected SQL parameters supplied');
  return query;
}

export function createDatabase(config: AppConfig) {
  try {
    const pool = new Pool({ connectionString: config.DATABASE_URL, max: 10 });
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
  } catch {
    console.warn('[AI Studio] Database not connected — using mock');
    const noOp = {
      findMany: async () => [],
      findFirst: async () => null,
      findUnique: async () => null,
      create: async (d: { data?: unknown }) => d?.data ?? {},
      update: async (d: { data?: unknown }) => d?.data ?? {},
      delete: async () => ({}),
    };
    const db = new Proxy(
      { execute: async () => ({ rows: [] }) },
      {
        get: (target, prop) => {
          if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
          if (prop === 'query') return new Proxy({}, { get: () => noOp });
          return async () => [];
        },
      },
    ) as unknown as ReturnType<typeof drizzle>;
    const pool = { end: async () => undefined } as unknown as Pool;
    const health = { async ping() {} };
    const executor = { async query() { return { rows: [] as Record<string, unknown>[] }; } };
    return { db, pool, executor, health };
  }
}

export type Database = ReturnType<typeof createDatabase>['db'];
