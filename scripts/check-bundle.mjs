import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve } from 'node:path';

const root = resolve('apps/web/dist');
const manifestPath = resolve(root, '.vite/manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const entryKey = Object.keys(manifest).find((key) => key.endsWith('index.html'))
  ?? Object.keys(manifest).find((key) => manifest[key].isEntry);
if (!entryKey) throw new Error('Vite manifest 中没有入口');

const files = new Set();
function collect(key) {
  const item = manifest[key];
  if (!item || files.has(item.file)) return;
  files.add(item.file);
  for (const imported of item.imports ?? []) collect(imported);
}
collect(entryKey);

let total = 0;
for (const file of files) {
  const path = resolve(root, file);
  const size = gzipSync(readFileSync(path)).byteLength;
  total += size;
  console.log(`${file} ${(size / 1024).toFixed(2)} KiB gzip`);
}
const limit = 200 * 1024;
console.log(`首屏入口合计 ${(total / 1024).toFixed(2)} KiB gzip / 限制 200.00 KiB`);
if (total > limit) process.exit(1);
