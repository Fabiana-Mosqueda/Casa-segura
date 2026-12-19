// Genera los PNG del ícono de la app (PWA) a partir de app/icons/icon.svg.
// Uso: node tools/generate_icons.mjs   (requiere Playwright con Chromium instalado)
// Los PNG quedan versionados en app/icons/, así el build normal no necesita Playwright.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(root, 'app', 'icons');
const svg = await readFile(path.join(iconsDir, 'icon.svg'), 'utf8');

// "maskable": el sistema puede recortar el ícono en círculo; el diseño ya deja margen.
// "any" y apple-touch: mismas proporciones, fondo lleno (iOS no admite transparencia).
const outputs = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'icon-maskable-512.png', size: 512 },
  { file: 'apple-touch-icon.png', size: 180 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size } of outputs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: path.join(iconsDir, file), clip: { x: 0, y: 0, width: size, height: size } });
  console.log(`OK ${file}`);
}
await browser.close();
