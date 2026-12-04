#!/usr/bin/env node
/**
 * Sube los documentos de `contexto/` (ignorada por git) a KV para la página
 * privada de contexto. Sustituye la lista entera: lo que no esté en la carpeta
 * desaparece de la página.
 *
 *   pnpm contexto:subir                 # producción
 *   pnpm contexto:subir --env staging   # dev.alamia.es
 *   pnpm contexto:subir --local         # wrangler dev en local
 *   pnpm contexto:subir --dry-run       # solo lista lo que subiría
 *
 * Archivos .md y .txt, en orden alfabético. El nombre del archivo es el título;
 * un prefijo numérico ("01-", "02_") sirve para ordenar y no se muestra.
 */
import { readdir, readFile, stat, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'contexto');
const args = process.argv.slice(2);
const envIndex = args.indexOf('--env');
const envName = envIndex >= 0 ? args[envIndex + 1] : null;
const local = args.includes('--local');
const dryRun = args.includes('--dry-run');

const slugify = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'documento';

let files;
try {
  files = (await readdir(dir))
    .filter((f) => ['.md', '.txt'].includes(extname(f).toLowerCase()) && !f.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
} catch {
  console.error(`No existe la carpeta ${dir}. Créala y pon dentro los .md o .txt.`);
  process.exit(1);
}

const used = new Set();
const docs = [];
for (const file of files) {
  const path = join(dir, file);
  const title = basename(file, extname(file)).replace(/^\d+[-_ ]+/, '').trim() || file;
  let slug = slugify(title);
  for (let n = 2; used.has(slug); n++) slug = `${slugify(title)}-${n}`;
  used.add(slug);
  const content = (await readFile(path, 'utf8')).replace(/\r\n/g, '\n').trimEnd();
  const updated = (await stat(path)).mtime.toISOString().slice(0, 10);
  docs.push({ slug, title, content, updated });
}

const target = local ? 'local' : envName ? `remoto (${envName})` : 'remoto (producción)';
console.log(`${docs.length} documento(s) → ${target}`);
for (const d of docs) console.log(`  · ${d.title}  [#${d.slug}]  ${d.content.length} caracteres`);
if (dryRun) process.exit(0);

const tmp = await mkdtemp(join(tmpdir(), 'contexto-'));
const jsonPath = join(tmp, 'docs.json');
await writeFile(jsonPath, JSON.stringify(docs));

const wranglerArgs = [
  'kv', 'key', 'put', 'contexto:docs',
  '--path', jsonPath,
  '--binding', 'REVIEWS_KV',
  '--config', join(root, 'worker/wrangler.toml'),
  local ? '--local' : '--remote',
];
if (envName) wranglerArgs.push('--env', envName);

const result = spawnSync('wrangler', wranglerArgs, { stdio: 'inherit', cwd: root });
await rm(tmp, { recursive: true, force: true });
process.exit(result.status ?? 1);
