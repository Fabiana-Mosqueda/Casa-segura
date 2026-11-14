import re, subprocess, json
src = open('app/CasaSeguraApp.jsx', encoding='utf-8').read()
src = re.sub(r"import React[^\n]*\n", "const { useState, useEffect, useMemo, useRef } = React;\n", src)
src = src.replace("export default function CasaSeguraApp", "function CasaSeguraApp")
for n in "NAVY NAVY_DARK PAPER CARD INK MUTE LINE GREEN GREEN_BG AMBER AMBER_BG RED RED_BG RED_DARK".split():
    src = re.sub(r"const %s = '#[0-9A-Fa-f]{6}';" % n, "const %s = 'var(--%s)';" % (n, n.lower().replace('_','-')), src)
src = src.replace("'#EEECE4'", "'var(--mutebg)'").replace("'#EFEAE0'", "'var(--notebg)'").replace("'#D8D5C9'", "'var(--bar0)'")
new_io = """function loadJSON(key, fallback) { try { const v = localStorage.getItem(key); return Promise.resolve(v ? JSON.parse(v) : fallback); } catch (e) { return Promise.resolve(fallback); } }
function saveJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} return Promise.resolve(); }
"""
src = re.sub(r"async function loadJSON[\s\S]*?\n}\nasync function saveJSON[\s\S]*?\n}\n", new_io, src)
src = re.sub(r"const reset = \(\) => \{[\s\S]*?\n  \};", "const [armed, setArmed] = useState(false);\n  const reset = () => { if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 4000); return; } setArmed(false); setOcupantes([]); setRespuestas({}); };", src)
src = src.replace(">Reiniciar caso<", ">{armed ? 'Tocá de nuevo para confirmar el borrado' : 'Reiniciar caso'}<")
open('dist/app_plain.jsx','w',encoding='utf-8').write(src)
js = subprocess.run(['node','-e',"const e=require('esbuild');process.stdout.write(e.transformSync(require('fs').readFileSync('dist/app_plain.jsx','utf8'),{loader:'jsx'}).code)"],capture_output=True,text=True,check=True).stdout
css = """:root{--navy:#16324F;--navy-dark:#0E2238;--paper:#F5F3EE;--card:#FFFFFF;--ink:#20303F;--mute:#6B7A88;--line:#E2E0D8;--green:#2E7D46;--green-bg:#E7F3EA;--amber:#C97A1A;--amber-bg:#FBEEDD;--red:#B23A2E;--red-bg:#F7E7E4;--red-dark:#7A1F17;--mutebg:#EEECE4;--notebg:#EFEAE0;--bar0:#D8D5C9;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--paper:#12171C;--card:#1C2329;--ink:#E8EBEE;--mute:#9AA7B3;--line:#2D353D;--green:#5DBB7A;--green-bg:#1B3324;--amber:#E5A04B;--amber-bg:#3A2A14;--red:#E2776B;--red-bg:#3B1E1A;--red-dark:#F0A399;--mutebg:#2A323A;--notebg:#232A31;--bar0:#3A444D;color-scheme:dark}}
:root[data-theme="dark"]{--paper:#12171C;--card:#1C2329;--ink:#E8EBEE;--mute:#9AA7B3;--line:#2D353D;--green:#5DBB7A;--green-bg:#1B3324;--amber:#E5A04B;--amber-bg:#3A2A14;--red:#E2776B;--red-bg:#3B1E1A;--red-dark:#F0A399;--mutebg:#2A323A;--notebg:#232A31;--bar0:#3A444D;color-scheme:dark}
:root{box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}
html,body{margin:0;background:var(--paper);color:var(--ink)}*{box-sizing:border-box}button{font:inherit}input{font:inherit;color:var(--ink)}"""
html = f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Casa Segura® — Inspector de campo</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@600;700&family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans:wght@400;600;700&display=swap">
<style>{css}</style></head><body><div id="root"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js"></script>
<script>
{js}
ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(CasaSeguraApp));
</script></body></html>"""
open('dist/CasaSeguraApp.html','w',encoding='utf-8').write(html)
open('dist/test.html','w',encoding='utf-8').write(html)
print(len(html))
