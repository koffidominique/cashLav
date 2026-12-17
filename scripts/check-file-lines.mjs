import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIMIT = 220;
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.sh', '.sql']);
const HISTORICAL_MIGRATIONS = new Set([
  'migrations/001_init_schema.sql',
  'migrations/002_node_tickets_numbering_idempotency.sql',
  'migrations/drizzle/0000_chubby_lorna_dane.sql',
]);
const IGNORED = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', 'dev-dist']);

export function physicalLines(content) {
  if (!content) return 0;
  return content.split(/\r\n|\r|\n/).length - (/\r\n$|\r$|\n$/.test(content) ? 1 : 0);
}

export function sourceFiles(root, directory = root) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (IGNORED.has(entry.name)) return [];
    const path = join(directory, entry.name);
    const name = relative(root, path).split('\\').join('/');
    // Existing migrations are immutable; new SQL migrations remain subject to the limit.
    if (HISTORICAL_MIGRATIONS.has(name)) return [];
    if (entry.isDirectory()) return sourceFiles(root, path);
    if (!entry.isFile() || !EXTENSIONS.has(extname(entry.name))) return [];
    if (entry.name.endsWith('.min.js') || entry.name.endsWith('.min.css')) return [];
    return [name];
  });
}

export function checkFiles(root, baseline) {
  const errors = [];
  for (const name of sourceFiles(root).sort()) {
    const lines = physicalLines(readFileSync(join(root, name), 'utf8'));
    const allowed = Math.max(LIMIT, baseline[name] ?? LIMIT);
    if (lines > allowed) errors.push(`${name}: ${lines} lignes (maximum ${allowed})`);
  }
  return errors;
}

function main() {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const baseline = JSON.parse(readFileSync(join(root, 'scripts/file-lines-baseline.json'), 'utf8'));
  const errors = checkFiles(root, baseline);
  if (errors.length) {
    console.error('Limite de taille dépassée :\n' + errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Contrôle des lignes réussi (limite 220, dette historique plafonnée).');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
