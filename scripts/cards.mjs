// Draws the result-card images (1200x630 PNGs) that show up as the preview when a finished
// game's page is texted. Runs after build.mjs, which lists the cards it wants in
// dist/cards/manifest.json.
//
// A card never changes once its game is final, so each one is drawn only once: later runs
// fetch the copy already on the site. Drawing needs Chrome (GitHub's runners have it; set
// CHROME_BIN to point at one elsewhere). If a card can't be made, its page falls back to
// the league's standard preview image.
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir, homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://showboaters.com';
const dir = join(root, 'dist', 'cards');
const manifestFile = join(dir, 'manifest.json');
if (!existsSync(manifestFile)) { console.log('No result cards to draw (run the build first).'); process.exit(0); }
const cards = JSON.parse(readFileSync(manifestFile, 'utf8'));

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { return execFileSync('which', [name], { encoding: 'utf8' }).trim(); } catch { /* try the next one */ }
  }
  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(cache)) {
    for (const d of readdirSync(cache).filter(x => x.startsWith('chromium_headless_shell')).sort().reverse()) {
      const bin = join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (existsSync(bin)) return bin;
    }
  }
  return null;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const logo = pathToFileURL(join(root, 'assets', 'showboaters.jpg')).href;
// A guest league's title card: its name, where this site's own pages show the site's name.
function titleHtml(d) {
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{position:relative;background:repeating-linear-gradient(90deg,#1f7f3b 0 10%,#1a7135 10% 20%);font-family:Anton,Impact,sans-serif;color:#fff}
body::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(10% - 3px),#ffffff8c calc(10% - 3px) 10%)}
body::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 30%,transparent 30%,#04140ab3 100%)}
.c{position:absolute;inset:0;z-index:2;padding:60px 70px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center}
.k{font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:36px;letter-spacing:.2em;text-transform:uppercase;color:#ffd21f}
h1{margin:10px 0 26px;font-weight:400;font-size:${d.title.length > 30 ? 72 : d.title.length > 22 ? 84 : d.title.length > 14 ? 98 : 128}px;padding:0 .12em;line-height:1.04;text-transform:uppercase;font-style:italic;text-shadow:0 5px 0 #0b3d1c,0 12px 30px #000a;max-height:330px;overflow:hidden}
.s{display:inline-block;background:#ffd21f;color:#161200;font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:38px;letter-spacing:.08em;text-transform:uppercase;padding:8px 26px;transform:skewX(-10deg);box-shadow:6px 6px 0 #0007}
.f{position:absolute;bottom:26px;right:40px;z-index:2;font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:26px;letter-spacing:.14em;text-transform:uppercase;color:#ffffffb3}
</style></head><body><div class="c"><div class="k">${esc(d.kicker)}</div><h1>${esc(d.title)}</h1><div class="s">${esc(d.sub)}</div></div><div class="f">showboaters.com</div></body></html>`;
}
function cardHtml(d) {
  if (d.title) return titleHtml(d);
  const row = t => `<div class="row ${t.won ? 'won' : 'lost'} ${t.hero ? 'me' : ''}">${t.hero && !t.nocrest ? `<img src="${logo}" alt="">` : ''}<span class="n ${t.name.length > 20 ? 'long' : ''}">${esc(t.name)}</span><span class="p">${esc(t.pts)}</span></div>`;
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{position:relative;background:repeating-linear-gradient(90deg,#1f7f3b 0 10%,#1a7135 10% 20%);font-family:Anton,Impact,sans-serif;color:#fff}
body::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(10% - 3px),#ffffff66 calc(10% - 3px) 10%)}
body::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 20%,#04140a66 20%,#04140ae6 100%)}
.c{position:absolute;inset:0;z-index:2;padding:40px 56px;display:flex;flex-direction:column}
.k{font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:32px;letter-spacing:.16em;text-transform:uppercase;color:#ffd21f}
.k2{font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:26px;letter-spacing:.16em;text-transform:uppercase;color:#ffffffcc;margin-top:2px}
.rows{flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px}
.row{display:flex;align-items:center;gap:22px;padding:12px 26px;background:#0b100ccc;border-left:12px solid #5d7a65;border-radius:8px}
.row img{width:84px;height:84px;object-fit:cover;object-position:50% 4%;border-radius:50%;background:#fff;box-shadow:0 0 0 4px #2f6fe0;flex:none}
.n{flex:1;min-width:0;font-size:68px;line-height:1.1;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.n.long{font-size:52px}
.p{font-size:96px;line-height:1;letter-spacing:.01em}
.won{border-left-color:#ffd21f}.won .p{color:#ffd21f}
.lost .n,.lost .p{opacity:.62}
.me .n{color:#9cc0ff}.me.lost .n,.me.lost .p{opacity:.9}
.foot{display:flex;justify-content:space-between;align-items:flex-end;gap:24px}
.h{display:inline-block;background:#ffd21f;color:#161200;font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:40px;letter-spacing:.04em;text-transform:uppercase;padding:6px 24px;transform:skewX(-10deg);box-shadow:6px 6px 0 #0007;max-width:860px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.h.long{font-size:30px}
.s{font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:28px;letter-spacing:.14em;text-transform:uppercase;color:#ffffffb3;white-space:nowrap}
</style></head><body><div class="c">
<div class="k">${esc(d.kicker)}</div><div class="k2">${esc(d.label)} · Final</div>
<div class="rows">${row(d.a)}${row(d.b)}</div>
<div class="foot"><div class="h ${d.headline.length > 30 ? 'long' : ''}">${esc(d.headline)}</div><div class="s">showboaters.com</div></div>
</div></body></html>`;
}

mkdirSync(dir, { recursive: true });
const wanted = new Set(cards.map(c => c.file.replace(/^cards\//, '')));
for (const f of readdirSync(dir)) if (f.endsWith('.png') && !wanted.has(f)) rmSync(join(dir, f));

const need = cards.filter(c => !existsSync(join(root, 'dist', c.file)));
// Already on the site from an earlier run?
let fetched = 0;
async function download(c) {
  try {
    const res = await fetch(`${SITE}/${c.file}`);
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('image/png')) return;
    writeFileSync(join(root, 'dist', c.file), Buffer.from(await res.arrayBuffer()));
    fetched++;
  } catch { /* draw it instead */ }
}
if (!process.argv.includes('--redraw')) for (let i = 0; i < need.length; i += 6) await Promise.all(need.slice(i, i + 6).map(download));

const toDraw = cards.filter(c => !existsSync(join(root, 'dist', c.file)));
const chrome = toDraw.length ? findChrome() : null;
let drawn = 0, failed = 0;
if (toDraw.length) {
  const tmp = mkdtempSync(join(tmpdir(), 'cards-'));
  for (const c of toDraw) {
    const out = join(root, 'dist', c.file);
    try {
      if (!chrome) throw new Error('no Chrome found');
      const html = join(tmp, 'card.html');
      writeFileSync(html, cardHtml(c.data));
      execFileSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630', '--virtual-time-budget=6000', `--screenshot=${out}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 60000 });
      if (!existsSync(out)) throw new Error('no image was written');
      drawn++;
    } catch (e) {
      // No card: point this game's page at the league's standard preview image instead.
      failed++;
      const swap = page => writeFileSync(page, readFileSync(page, 'utf8').replaceAll(`${SITE}/${c.file}`, `${SITE}/${c.fallback}`));
      if (c.page && existsSync(join(root, 'dist', c.page))) swap(join(root, 'dist', c.page));
      // A title card is used by every page of its league.
      if (c.dir && existsSync(join(root, 'dist', c.dir))) for (const f of readdirSync(join(root, 'dist', c.dir), { recursive: true })) if (String(f).endsWith('index.html')) swap(join(root, 'dist', c.dir, String(f)));
      if (failed === 1) console.warn(`Could not draw result cards: ${e.message}`);
    }
  }
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`Result cards: ${cards.length} wanted, ${cards.length - need.length} already here, ${fetched} fetched from the site, ${drawn} drawn${failed ? `, ${failed} fell back to the standard image` : ''}`);
