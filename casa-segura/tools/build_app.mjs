// Build de Casa Segura®. Genera dos salidas a partir de app/CasaSeguraApp.jsx:
//  1. app/CasaSeguraApp.html — un solo archivo autocontenido, para abrir con doble clic
//     (o descargarlo con curl). Sin service worker: un archivo local no puede instalarse.
//  2. dist/ — versión instalable (PWA) para publicar en https (Vercel u otro hosting):
//     index.html + app.<hash>.js + manifest + sw.js + íconos. Funciona sin conexión.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appFile = path.join(root, 'app', 'CasaSeguraApp.jsx');
const iconsDir = path.join(root, 'app', 'icons');
const dist = path.join(root, 'dist');

const TITLE = 'Casa Segura® — Inspector de campo';
const THEME = '#16324F';

/* ---------- fuente: colores → variables CSS (modo oscuro) ---------- */
let source = await readFile(appFile, 'utf8');
const COLOR_NAMES = ['NAVY', 'NAVY_DARK', 'PAPER', 'CARD', 'INK', 'MUTE', 'LINE', 'GREEN', 'GREEN_BG', 'AMBER', 'AMBER_BG', 'RED', 'RED_BG', 'RED_DARK',
  'SOLID_GREEN', 'SOLID_AMBER', 'SOLID_RED', 'SOLID_MUTE', 'ACCENT'];
const colorPattern = new RegExp(`const (${COLOR_NAMES.join('|')}) = '(#[0-9A-Fa-f]{6})';`, 'g');
const foundColors = new Set();
source = source.replace(colorPattern, (_, name) => {
  foundColors.add(name);
  return `const ${name} = 'var(--${name.toLowerCase().replaceAll('_', '-')})';`;
});
const missingColors = COLOR_NAMES.filter((name) => !foundColors.has(name));
if (missingColors.length) throw new Error(`Faltan constantes de color en CasaSeguraApp.jsx: ${missingColors.join(', ')}`);
source = source.replaceAll("'#EEECE4'", "'var(--mutebg)'")
  .replaceAll("'#EFEAE0'", "'var(--notebg)'")
  .replaceAll("'#D8D5C9'", "'var(--bar0)'");
const reactImport = /^import React, \{([^}]+)\} from 'react';\r?\n/m;
const reactImportMatch = source.match(reactImport);
if (!reactImportMatch) throw new Error('No se encontró el import de React y sus hooks en CasaSeguraApp.jsx.');
const importedHooks = reactImportMatch[1].split(',').map((hook) => hook.trim());
for (const requiredHook of ['useState', 'useEffect', 'useMemo', 'useRef']) {
  if (!importedHooks.includes(requiredHook)) throw new Error(`Falta el hook ${requiredHook} en el import de React.`);
}
source = source.replace(reactImport, `const { ${importedHooks.join(', ')} } = React;\n`);
const entry = `import React from 'react';
import { createRoot } from 'react-dom/client';
${source}
createRoot(document.getElementById('root')).render(React.createElement(CasaSeguraApp));`;

async function bundle(pwa) {
  const result = await build({
    stdin: { contents: entry, resolveDir: path.dirname(appFile), sourcefile: 'entry.jsx', loader: 'jsx' },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    outfile: 'app.bundle.js',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"', __PWA__: String(pwa) },
    legalComments: 'none',
    logLevel: 'silent'
  });
  return result.outputFiles[0].text;
}

/* ---------- estilos globales ---------- */
// Claro: todos los textos de estado cumplen WCAG AA (≥ 4,5:1) sobre blanco y sobre su fondo.
// Los SOLID_* (fondos con texto blanco) no cambian en modo oscuro.
const LIGHT = '--navy:#16324F;--navy-dark:#0E2238;--paper:#F5F3EE;--card:#fff;--ink:#20303F;--mute:#55636F;--line:#E2E0D8;--green:#246A39;--green-bg:#E7F3EA;--amber:#8A5208;--amber-bg:#FBEEDD;--red:#A3342A;--red-bg:#F7E7E4;--red-dark:#7A1F17;--mutebg:#EEECE4;--notebg:#EFEAE0;--bar0:#D8D5C9;--accent:#16324F;--solid-green:#246A39;--solid-amber:#8A5208;--solid-red:#A3342A;--solid-mute:#55636F;color-scheme:light';
const DARK = '--paper:#12171C;--card:#1C2329;--ink:#E8EBEE;--mute:#A9B5C0;--line:#2D353D;--green:#6CC488;--green-bg:#1B3324;--amber:#E9A95A;--amber-bg:#3A2A14;--red:#EC8A7F;--red-bg:#3B1E1A;--red-dark:#F0A399;--mutebg:#2A323A;--notebg:#232A31;--bar0:#3A444D;--accent:#9FC3E6;color-scheme:dark';
// Oscuro por defecto; el botón de tema pone data-theme="light" (queda guardado en el dispositivo).
// Al imprimir o guardar el PDF siempre se usa la paleta clara.
const css = `:root{${LIGHT}}:root:not([data-theme="light"]){${DARK}}@media print{html:root:not([data-theme]),html:root[data-theme]{${LIGHT}}}`
  + 'html,body{margin:0;background:var(--paper);color:var(--ink);-webkit-text-size-adjust:100%}'
  + '*{box-sizing:border-box}button{font:inherit;touch-action:manipulation;-webkit-tap-highlight-color:transparent}input,textarea,select{font:inherit;color:var(--ink)}'
  + ':focus-visible{outline:3px solid #3B82C4;outline-offset:2px}'
  // Contenedor tipo teléfono: en pantallas grandes la app queda centrada como una columna.
  + '.cs-shell{max-width:480px;margin:0 auto;min-height:100vh;min-height:100dvh}'
  + '.cs-with-nav{padding-bottom:calc(72px + env(safe-area-inset-bottom,0px))}'
  + '.cs-with-nav.cs-with-guide{padding-bottom:calc(140px + env(safe-area-inset-bottom,0px))}'
  + '@media(min-width:560px){body{background:var(--mutebg)}.cs-shell{border-left:1px solid var(--line);border-right:1px solid var(--line);overflow:clip}}'
  + '@media print{@page{size:A4;margin:14mm}html,body{background:#fff!important}.cs-noprint{display:none!important}.cs-shell{max-width:none!important;border:0!important;overflow:visible!important;padding:0!important;background:#fff!important}.cs-report{margin:0!important;padding:0!important;border:0!important;border-radius:0!important}.cs-avoid-break{break-inside:avoid;page-break-inside:avoid}h2{break-after:avoid;page-break-after:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}'
  + '@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}';

const HEAD_COMMON = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="${THEME}"><meta name="color-scheme" content="dark light"><title>${TITLE}</title>`;

/* ---------- 1. HTML autocontenido ---------- */
const singleJs = await bundle(false);
const singleHtml = `<!DOCTYPE html><html lang="es"><head>${HEAD_COMMON}<style>${css}</style></head><body><div id="root"></div><script>${singleJs}</script></body></html>`;
await writeFile(path.join(root, 'app', 'CasaSeguraApp.html'), singleHtml, 'utf8');

/* ---------- 2. PWA en dist/ ---------- */
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);
await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, 'icons'), { recursive: true });

const pwaJs = await bundle(true);
const jsName = `app.${hash(pwaJs)}.js`;
const cssName = `app.${hash(css)}.css`;
// Sin scripts ni estilos en línea en <head>: la CSP solo permite código del propio sitio.
// 'unsafe-inline' en style-src es por los atributos style que usa React.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";
const iconFiles = (await readdir(iconsDir)).filter((file) => file.endsWith('.png'));
for (const file of iconFiles) await copyFile(path.join(iconsDir, file), path.join(dist, 'icons', file));

const manifest = {
  name: 'Casa Segura® — Inspector de campo',
  short_name: 'Casa Segura',
  description: 'Inspección domiciliaria de riesgos con índice ICS. Funciona sin conexión; los datos quedan en el dispositivo.',
  lang: 'es-AR',
  dir: 'ltr',
  id: './',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#F5F3EE',
  theme_color: THEME,
  categories: ['productivity', 'utilities'],
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]
};
const manifestText = JSON.stringify(manifest, null, 2);

const indexHtml = `<!DOCTYPE html><html lang="es"><head>${HEAD_COMMON}<meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="description" content="${manifest.description}"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Casa Segura"><link rel="stylesheet" href="${cssName}"></head><body><div id="root"></div><noscript>Casa Segura necesita JavaScript activado.</noscript><script src="${jsName}" defer></script></body></html>`;

const precache = ['./', 'index.html', jsName, cssName, 'manifest.webmanifest', ...iconFiles.map((file) => `icons/${file}`)];
const version = hash([indexHtml, pwaJs, css, manifestText].join('\n'));
// Service worker: guarda la app completa al instalarse y la sirve desde el dispositivo
// (funciona sin señal). Una versión nueva queda en espera hasta que la persona toca «Actualizar».
const sw = `/* Casa Segura® — service worker generado por tools/build_app.mjs. No editar a mano. */
const CACHE = 'casa-segura-${version}';
const PRECACHE = ${JSON.stringify(precache)};
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('casa-segura-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(caches.match('index.html').then((cached) => cached || fetch(request)));
    return;
  }
  event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
`;

await Promise.all([
  writeFile(path.join(dist, 'index.html'), indexHtml, 'utf8'),
  writeFile(path.join(dist, jsName), pwaJs, 'utf8'),
  writeFile(path.join(dist, cssName), css, 'utf8'),
  writeFile(path.join(dist, 'manifest.webmanifest'), manifestText, 'utf8'),
  writeFile(path.join(dist, 'sw.js'), sw, 'utf8')
]);

const kb = (text) => `${Math.round(Buffer.byteLength(text) / 1024)} KB`;
console.log(`Build OK:
  app/CasaSeguraApp.html (archivo único, ${kb(singleHtml)})
  dist/ (PWA instalable: index.html, ${jsName} ${kb(pwaJs)}, sw.js versión ${version}, ${iconFiles.length} íconos)`);
