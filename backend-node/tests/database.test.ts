import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { bindPositionalParameters } from '../src/config/database.js';

const dialect = new PgDialect();

describe('Drizzle parameter binding', () => {
  it('converts repeated PostgreSQL placeholders to bound parameters', () => {
    const query = dialect.sqlToQuery(bindPositionalParameters('SELECT * FROM t WHERE a = $1 AND b = $2 OR c = $1', ['safe', 7]));
    expect(query.params).toEqual(['safe', 7, 'safe']);
    expect(query.sql).not.toContain('safe');
    expect(query.sql).not.toContain('7');
  });

  it('rejects missing, extra, and out-of-range parameters', () => {
    expect(() => bindPositionalParameters('SELECT $1', [])).toThrow();
    expect(() => bindPositionalParameters('SELECT $2', ['unused'])).toThrow();
    expect(() => bindPositionalParameters('SELECT $1', ['one', 'extra'])).toThrow();
  });
});
