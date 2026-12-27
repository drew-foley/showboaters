// Builds the static site into dist/: a home page, one page per league, and each league's
// sub-pages (full matchups, trophy room, report cards, draft, rivalries, scenario machine,
// and a page to text for every finished game).
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDegenerates } from './degenerates.mjs';
import { buildKeepers } from './keepers.mjs';
import { buildHome } from './home.mjs';
import { buildLeague } from './league.mjs';
import { buildSignup, guestProblemPage } from './signup.mjs';
import { resultPage } from './extras.mjs';
import { fmt } from './lib/core.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const storiesFile = join(root, 'content', 'stories.json');
const stories = existsSync(storiesFile) ? JSON.parse(readFileSync(storiesFile, 'utf8')) : {};

// Start clean, so pages for games that no longer exist don't linger. Result cards already
// drawn are kept: they are slow to make and never change.
for (const dir of ['degenerates', 'keepers', 'a', 'data', 'assets']) rmSync(join(root, 'dist', dir), { recursive: true, force: true });

function write(path, html) {
  const file = join(root, 'dist', path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

// Player cards and the NFL schedule for the full matchup pages, and past seasons for the
// rivalry pages (saved once by scripts/history.mjs).
const readJson = (file, empty) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : empty);
const extras = {
  players: readJson(join(root, 'data', 'players.json'), { players: {} }),
  nfl: readJson(join(root, 'data', 'nfl.json'), { teams: {}, games: {}, status: {} }),
  // The betting lines saved by earlier updates (see lib/odds.mjs).
  lines: readJson(join(root, 'data', 'lines.json'), {}),
  history: {
    degenerates: readJson(join(root, 'content', 'history', 'degenerates.json'), null),
    keepers: readJson(join(root, 'content', 'history', 'keepers.json'), null),
  },
};

for (const slug of ['degenerates', 'keepers']) extras.lines[slug] ??= {};

// League pages live one folder down, so their links back to shared files start with "../".
const own = [buildDegenerates(root, stories, '../', extras), buildKeepers(root, stories, '../', extras)];

// Guest leagues: signed up by their own members and approved here (content/guests.json).
// Each lives at /a/<league id>/. One that can't be built gets a page saying why, and
// never stops the rest of the site from building.
const guests = readJson(join(root, 'content', 'guests.json'), []);
const hosted = [];
const problems = [];
for (const g of guests) {
  const file = join(root, 'data', 'guests', `${g.id}.json`);
  const data = readJson(file, { error: 'This league has not been downloaded yet' });
  try {
    if (data.error) throw new Error(data.error);
    hosted.push(buildLeague(root, extras, g));
    mkdirSync(join(root, 'dist', 'data', 'guests'), { recursive: true });
    cpSync(file, join(root, 'dist', 'data', 'guests', `${g.id}.json`)); // the next update's starting point (see fetch.mjs)
  } catch (e) {
    console.warn(`Guest league ${g.id} was not built: ${e.message}`);
    problems.push({ id: g.id, message: e.message });
  }
}
const leagues = [...own, ...hosted];
const cards = []; // result-card images for scripts/cards.mjs to draw
let pages = 0;
for (const L of leagues) {
  const path = L.ctx.leaguePath;
  write(path, L.html);
  write(`${path}matchups`, L.matchupsHtml);
  for (const [sub, html] of Object.entries(L.pages)) { write(`${path}${sub}`, html); pages++; }
  for (const r of L.results) {
    const { g } = r;
    const aWon = g.winner === g.aTeam;
    const side = (id, pts, won) => ({ name: L.m.name(id), pts: fmt(pts), won, hero: L.m.isHero(id), ...(L.m.crest ? {} : { nocrest: true }) });
    const data = {
      kicker: `${L.ctx.league} · Week ${g.week}`, label: g.label, headline: L.m.rename(r.headline).replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
      a: side(g.aTeam, g.aPts, aWon), b: side(g.bTeam, g.bPts, !aWon),
    };
    // The file name carries a fingerprint of what is on the card, so a stat correction
    // makes a new image and everything else is reused.
    const file = `cards/${L.m.slug}-${g.id}-${createHash('sha1').update(JSON.stringify(data)).digest('hex').slice(0, 8)}.png`;
    const page = `${path}results/${g.id}`;
    write(page, resultPage(L.m, L.ctx, g, { headline: r.headline, text: r.text, image: r.card ? file : L.ctx.ogImage }));
    if (r.card) cards.push({ file, page: `${page}/index.html`, fallback: L.titleCard ? 'assets/og-home.png' : `assets/${L.ctx.ogImage}`, data });
  }
  // A guest league's own link preview, used by every one of its pages.
  if (L.titleCard) cards.push({ file: L.titleCard.file, dir: path, fallback: 'assets/og-home.png', data: L.titleCard.data });
}
for (const p of problems) write(`a/${p.id}`, guestProblemPage(p));
write('a', buildSignup({ season: own[0].m.data.season, hosted: hosted.map(L => ({ id: Number(L.ctx.leaguePath.split('/')[1]), ...L.summary })) }));
write('', buildHome(own.map(L => L.summary), '', { guests: hosted.map(L => L.summary) }));
mkdirSync(join(root, 'dist', 'cards'), { recursive: true });
writeFileSync(join(root, 'dist', 'cards', 'manifest.json'), JSON.stringify(cards));

cpSync(join(root, 'assets'), join(root, 'dist', 'assets'), { recursive: true });
// The published copy of the player cards doubles as the news cache for the next update (see fetch.mjs).
if (existsSync(join(root, 'data', 'players.json'))) {
  mkdirSync(join(root, 'dist', 'data'), { recursive: true });
  cpSync(join(root, 'data', 'players.json'), join(root, 'dist', 'data', 'players.json'));
}
// Likewise the betting lines: the next update reads back what was opened and locked here.
// Lines from an earlier season are dropped, so each season starts a new book.
const season = leagues[0].m.data.season;
const lines = {};
for (const L of leagues) {
  lines[L.m.slug] = Object.fromEntries(Object.entries(extras.lines[L.m.slug]).filter(([, rec]) => !rec.season || rec.season === season));
  for (const rec of Object.values(lines[L.m.slug])) rec.season = season;
}
mkdirSync(join(root, 'dist', 'data'), { recursive: true });
writeFileSync(join(root, 'dist', 'data', 'lines.json'), JSON.stringify(lines));
// Hand-made pages that are published as they are (not linked from the site's navigation).
if (existsSync(join(root, 'static'))) cpSync(join(root, 'static'), join(root, 'dist'), { recursive: true });
console.log(`Built dist/: home, sign-up page, ${leagues.length} league pages (${hosted.length} guest${hosted.length === 1 ? '' : 's'}${problems.length ? `, ${problems.length} not built` : ''}), ${leagues.length} matchup pages, ${pages} extra pages, ${leagues.reduce((s, L) => s + L.results.length, 0)} result pages (${cards.length} with a card to draw)`);
