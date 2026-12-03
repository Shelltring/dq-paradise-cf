import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconDirectory = resolve(root, 'apps/web/public/icons');
const svgPath = resolve(iconDirectory, 'onigiri.svg');
const svg = await readFile(svgPath, 'utf8');
const maskableSvg = svg
  .replace(/<rect width="512" height="512" rx="\d+"/, '<rect width="512" height="512"')
  .replace('fill="url(#onigiri-bg)"', 'fill="#D7EBDD"')
  .replace(
    '<g id="onigiri-foreground">',
    '<g id="onigiri-foreground" transform="translate(256 256) scale(0.6) translate(-256 -256)">',
  );

await mkdir(iconDirectory, { recursive: true });

const outputs = [
  ['favicon-32.png', svg, 32],
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['maskable-512.png', maskableSvg, 512],
  ['apple-touch-icon-180.png', svg, 180],
];

for (const [name, source, size] of outputs) {
  await sharp(Buffer.from(source))
    .resize(size, size)
    .png()
    .toFile(resolve(iconDirectory, name));
}

console.log(`Generated ${outputs.length} onigiri icons in ${iconDirectory}`);
