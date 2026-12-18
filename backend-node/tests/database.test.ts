import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { findOpenSessionQuery } from '../src/modules/cash/cash-open-service.js';
import { bindPositionalParameters } from '../src/config/database.js';

const dialect = new PgDialect();

describe('Drizzle parameter binding', () => {
  it('converts repeated PostgreSQL placeholders to bound parameters', () => {
    const query = dialect.sqlToQuery(bindPositionalParameters('SELECT * FROM t WHERE a = $1 AND b = $2 OR c = $1', ['safe', 7]));
    expect(query.params).toEqual(['safe', 7, 'safe']);
    expect(query.sql).not.toContain('safe');
    expect(query.sql).not.toContain('7');
  });

  it('binds UUID arrays as one value rather than expanding them', () => {
    const values = ['a', 'b'];
    const query = dialect.sqlToQuery(bindPositionalParameters('SELECT $1::text[]', [values]));
    expect(query.params).toEqual([values]);
    expect(query.sql).toBe('SELECT $1::text[]');
  });

  it('rejects missing, extra, and out-of-range parameters', () => {
    expect(() => bindPositionalParameters('SELECT $1', [])).toThrow();
    expect(() => bindPositionalParameters('SELECT $2', ['unused'])).toThrow();
    expect(() => bindPositionalParameters('SELECT $1', ['one', 'extra'])).toThrow();
  });
});


describe('open cash session query', () => {
  it('binds scope while matching each closed status as a SQL literal', () => {
    const query = dialect.sqlToQuery(findOpenSessionQuery('tenant-a', 'station-a'));
    expect(query.params).toEqual(['tenant-a', 'station-a']);
    expect(query.sql).toContain("NOT IN ('CLOTUREE', 'CLOSED', 'FERMEE', 'FERMÉE')");
  });
});
