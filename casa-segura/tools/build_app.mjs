import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appFile = path.join(root, 'app', 'CasaSeguraApp.jsx');
const dist = path.join(root, 'dist');
await mkdir(dist, { recursive: true });

let source = await readFile(appFile, 'utf8');
source = source.replace(/const (NAVY|NAVY_DARK|PAPER|CARD|INK|MUTE|LINE|GREEN|GREEN_BG|AMBER|AMBER_BG|RED|RED_BG|RED_DARK) = '(#[0-9A-Fa-f]{6})';/g,
  (_, name) => `const ${name} = 'var(--${name.toLowerCase().replaceAll('_', '-')})';`);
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
const result = await build({
  stdin: { contents: entry, resolveDir: path.dirname(appFile), sourcefile: 'entry.jsx', loader: 'jsx' },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  outfile: 'app.bundle.js',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
  logLevel: 'silent'
});
const js = result.outputFiles[0].text;
const css = `:root{--navy:#16324F;--navy-dark:#0E2238;--paper:#F5F3EE;--card:#fff;--ink:#20303F;--mute:#6B7A88;--line:#E2E0D8;--green:#2E7D46;--green-bg:#E7F3EA;--amber:#C97A1A;--amber-bg:#FBEEDD;--red:#B23A2E;--red-bg:#F7E7E4;--red-dark:#7A1F17;--mutebg:#EEECE4;--notebg:#EFEAE0;--bar0:#D8D5C9;color-scheme:light}@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){--paper:#12171C;--card:#1C2329;--ink:#E8EBEE;--mute:#9AA7B3;--line:#2D353D;--green:#5DBB7A;--green-bg:#1B3324;--amber:#E5A04B;--amber-bg:#3A2A14;--red:#E2776B;--red-bg:#3B1E1A;--red-dark:#F0A399;--mutebg:#2A323A;--notebg:#232A31;--bar0:#3A444D;color-scheme:dark}}:root[data-theme="dark"]{--paper:#12171C;--card:#1C2329;--ink:#E8EBEE;--mute:#9AA7B3;--line:#2D353D;--green:#5DBB7A;--green-bg:#1B3324;--amber:#E5A04B;--amber-bg:#3A2A14;--red:#E2776B;--red-bg:#3B1E1A;--red-dark:#F0A399;--mutebg:#2A323A;--notebg:#232A31;--bar0:#3A444D;color-scheme:dark}:root{box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}html,body{margin:0;background:var(--paper);color:var(--ink)}*{box-sizing:border-box}button{font:inherit}input{font:inherit;color:var(--ink)}`;
const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Casa Segura® — Inspector de campo</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`;
await Promise.all([
  writeFile(path.join(dist, 'CasaSeguraApp.html'), html, 'utf8'),
  writeFile(path.join(root, 'app', 'CasaSeguraApp.html'), html, 'utf8')
]);
console.log(`Build OK: app/CasaSeguraApp.html y dist/CasaSeguraApp.html (${html.length} caracteres)`);
