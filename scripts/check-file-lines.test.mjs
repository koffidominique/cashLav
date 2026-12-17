import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkFiles, physicalLines } from './check-file-lines.mjs';

test('compte les lignes physiques avec ou sans fin de ligne', () => {
  assert.equal(physicalLines(''), 0);
  assert.equal(physicalLines('a\nb\n'), 2);
  assert.equal(physicalLines('a\r\nb'), 2);
  assert.equal(physicalLines('\n'), 1);
});

test('bloque les nouveaux dépassements et toute augmentation historique', () => {
  const root = mkdtempSync(join(tmpdir(), 'line-limit-'));
  try {
    writeFileSync(join(root, 'new.ts'), 'x\n'.repeat(221));
    writeFileSync(join(root, 'legacy.ts'), 'x\n'.repeat(250));
    mkdirSync(join(root, 'migrations'));
    writeFileSync(join(root, 'migrations', '001_init_schema.sql'), 'x\n'.repeat(500));
    assert.deepEqual(checkFiles(root, { 'legacy.ts': 250 }), [
      'new.ts: 221 lignes (maximum 220)',
    ]);
    writeFileSync(join(root, 'legacy.ts'), 'x\n'.repeat(251));
    assert.equal(checkFiles(root, { 'legacy.ts': 250 }).length, 2);
    writeFileSync(join(root, 'new.ts'), 'x\n'.repeat(220));
    assert.deepEqual(checkFiles(root, { 'legacy.ts': 251 }), []);
    writeFileSync(join(root, 'migrations', 'new.sql'), 'x\n'.repeat(221));
    assert.deepEqual(checkFiles(root, { 'legacy.ts': 251 }), [
      'migrations/new.sql: 221 lignes (maximum 220)',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
