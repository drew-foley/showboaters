// Builds the static site (dist/index.html) from data/league.json.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNarrator } from './narrative.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'data', 'league.json'), 'utf8'));
const storiesFile = join(root, 'content', 'stories.json');
const stories = existsSync(storiesFile) ? JSON.parse(readFileSync(storiesFile, 'utf8')) : {};

const HERO = 1; // ESPN team id of the Show Boaters, the site's home team
const REG_SEASON_WEEKS = 11;
const LAST_WEEK = 17;
const cur = data.currentWeek;
// The first week that is not finished yet. ESPN only rolls its own week over on Tuesday,
// so a week also counts as done once every NFL game in it has ended.
const openWeek = data.currentWeekComplete ? cur + 1 : cur;
const teams = new Map(data.teams.map(t => [t.id, t]));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (Math.round(n * 10) / 10).toFixed(1);
const pts = (week, teamId) => data.weeks[week]?.[teamId]?.pts ?? 0;
const name = id => teams.get(id)?.name ?? `Team ${id}`;
const isHero = id => id === HERO;

// ---------- Regular season (weeks 1-11) ----------
const rec = new Map(data.teams.map(t => [t.id, { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, allW: 0, allL: 0 }]));
const regGames = [];
for (const m of data.schedule) {
  if (m.week > REG_SEASON_WEEKS || m.week >= openWeek) continue;
  const hp = pts(m.week, m.home), ap = pts(m.week, m.away);
  regGames.push({ week: m.week, home: m.home, away: m.away, hp, ap });
  const h = rec.get(m.home), a = rec.get(m.away);
  h.pf += hp; h.pa += ap; a.pf += ap; a.pa += hp;
  if (hp > ap) { h.w++; a.l++; } else if (ap > hp) { a.w++; h.l++; } else { h.t++; a.t++; }
}
const gamesPlayed = Math.min(REG_SEASON_WEEKS, openWeek - 1);
// "All-play": how each team would have done playing every other team every week.
for (let w = 1; w <= gamesPlayed; w++) {
  for (const a of rec.values()) for (const b of rec.values()) {
    if (a.id === b.id) continue;
    if (pts(w, a.id) > pts(w, b.id)) a.allW++; else if (pts(w, a.id) < pts(w, b.id)) a.allL++;
  }
}
// Seeding: record first, total points scored as the tiebreaker.
const standings = [...rec.values()].sort((a, b) => (b.w + b.t / 2) - (a.w + a.t / 2) || b.pf - a.pf);
standings.forEach((r, i) => { r.seed = i + 1; });
const seedOf = id => rec.get(id).seed;
const regSeasonDone = openWeek > REG_SEASON_WEEKS;
const winnerOf = g => (g.hp >= g.ap ? [g.home, g.away, g.hp, g.ap] : [g.away, g.home, g.ap, g.hp]);
function regMeeting(a, b) {
  const g = regGames.find(m => (m.home === a && m.away === b) || (m.home === b && m.away === a));
  if (!g) return null;
  const [winner, , wp, lp] = winnerOf(g);
  return { week: g.week, winner, wp, lp };
}

// ---------- Playoff brackets ----------
// Weeks 12-14: seeds 1-4 play a double-elimination tournament for playoff seeding;
// seeds 5-12 play single elimination for the last two playoff spots.
// Weeks 15-17: six-team bracket, seeds 1 and 2 on a bye in week 15. Fixed bracket, no reseeding.
const games = [
  { id: 'T1', bracket: 'top', week: 12, a: { seed: 1 }, b: { seed: 4 }, win: 'plays for the 1 seed in week 13', lose: 'drops to the week 13 game where the loser becomes the 4 seed' },
  { id: 'T2', bracket: 'top', week: 12, a: { seed: 2 }, b: { seed: 3 }, win: 'plays for the 1 seed in week 13', lose: 'drops to the week 13 game where the loser becomes the 4 seed' },
  { id: 'T3', bracket: 'top', week: 13, title: 'For the 1 seed', a: { w: 'T1', ph: 'Winner of 1 v 4' }, b: { w: 'T2', ph: 'Winner of 2 v 3' }, win: 'takes the 1 seed, a week 14 rest and a week 15 bye', lose: 'plays in week 14 for the 2 seed' },
  { id: 'T4', bracket: 'top', week: 13, title: 'Loser is the 4 seed', a: { l: 'T1', ph: 'Loser of 1 v 4' }, b: { l: 'T2', ph: 'Loser of 2 v 3' }, win: 'plays in week 14 for the 2 seed', lose: 'is locked in as the 4 seed' },
  { id: 'T5', bracket: 'top', week: 14, title: 'For the 2 seed', a: { l: 'T3', ph: 'Loser of the 1-seed game' }, b: { w: 'T4', ph: 'Week 13 survivor' }, win: 'takes the 2 seed and a week 15 bye', lose: 'is the 3 seed' },

  { id: 'P1', bracket: 'playin', week: 12, a: { seed: 5 }, b: { seed: 12 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P2', bracket: 'playin', week: 12, a: { seed: 8 }, b: { seed: 9 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P3', bracket: 'playin', week: 12, a: { seed: 6 }, b: { seed: 11 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P4', bracket: 'playin', week: 12, a: { seed: 7 }, b: { seed: 10 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P5', bracket: 'playin', week: 13, title: 'Winner makes the playoffs', a: { w: 'P1', ph: 'Winner of 5 v 12' }, b: { w: 'P2', ph: 'Winner of 8 v 9' }, win: 'clinches a playoff spot', lose: 'is eliminated' },
  { id: 'P6', bracket: 'playin', week: 13, title: 'Winner makes the playoffs', a: { w: 'P3', ph: 'Winner of 6 v 11' }, b: { w: 'P4', ph: 'Winner of 7 v 10' }, win: 'clinches a playoff spot', lose: 'is eliminated' },
  { id: 'P7', bracket: 'playin', week: 14, title: 'For the 5 seed', a: { w: 'P5', ph: 'Week 13 winner' }, b: { w: 'P6', ph: 'Week 13 winner' }, win: 'is the 5 seed', lose: 'is the 6 seed' },

  { id: 'F1', bracket: 'final', week: 15, title: 'Quarterfinal', a: { l: 'T4', ps: 4, ph: '4 seed' }, b: { w: 'P7', ps: 5, ph: '5 seed' }, win: 'faces the 1 seed in the semifinals', lose: 'is eliminated' },
  { id: 'F2', bracket: 'final', week: 15, title: 'Quarterfinal', a: { l: 'T5', ps: 3, ph: '3 seed' }, b: { l: 'P7', ps: 6, ph: '6 seed' }, win: 'faces the 2 seed in the semifinals', lose: 'is eliminated' },
  { id: 'F3', bracket: 'final', week: 16, title: 'Semifinal', a: { w: 'T3', ps: 1, ph: '1 seed' }, b: { w: 'F1', ph: 'Winner of 4 v 5' }, win: 'plays for the championship', lose: 'is eliminated' },
  { id: 'F4', bracket: 'final', week: 16, title: 'Semifinal', a: { w: 'T5', ps: 2, ph: '2 seed' }, b: { w: 'F2', ph: 'Winner of 3 v 6' }, win: 'plays for the championship', lose: 'is eliminated' },
  { id: 'F5', bracket: 'final', week: 17, title: 'Championship', a: { w: 'F3', ph: 'Semifinal winner' }, b: { w: 'F4', ph: 'Semifinal winner' }, win: 'is the league champion', lose: 'finishes second' },
];
const byId = new Map(games.map(g => [g.id, g]));
const playoffSeed = new Map(); // teamId -> seed in the final six-team bracket
const eliminated = new Map(); // teamId -> week knocked out
let champion = null;

function resolveSlot(slot) {
  if (!regSeasonDone) return null;
  if (slot.seed) return standings[slot.seed - 1].id;
  const src = byId.get(slot.w ?? slot.l);
  return (slot.w ? src.winner : src.loser) ?? null;
}
for (const g of games) {
  g.aTeam = resolveSlot(g.a);
  g.bTeam = resolveSlot(g.b);
  g.ready = g.aTeam != null && g.bTeam != null;
  g.status = 'upcoming';
  if (!g.ready) continue;
  g.aPts = pts(g.week, g.aTeam);
  g.bPts = pts(g.week, g.bTeam);
  if (g.week < openWeek) g.status = 'final';
  else if (g.week === openWeek && (g.aPts > 0 || g.bPts > 0)) g.status = 'live';
  if (g.status === 'final') {
    // A tie goes to the better regular-season seed (flagged on the page).
    g.tie = g.aPts === g.bPts;
    const aWins = g.tie ? seedOf(g.aTeam) < seedOf(g.bTeam) : g.aPts > g.bPts;
    g.winner = aWins ? g.aTeam : g.bTeam;
    g.loser = aWins ? g.bTeam : g.aTeam;
    if (g.lose === 'is eliminated') eliminated.set(g.loser, g.week);
    if (g.id === 'T3') playoffSeed.set(g.winner, 1);
    if (g.id === 'T4') playoffSeed.set(g.loser, 4);
    if (g.id === 'T5') { playoffSeed.set(g.winner, 2); playoffSeed.set(g.loser, 3); }
    if (g.id === 'P7') { playoffSeed.set(g.winner, 5); playoffSeed.set(g.loser, 6); }
    if (g.id === 'F5') champion = g.winner;
  }
}
const clinched = new Set();
for (const s of standings.slice(0, 4)) if (regSeasonDone) clinched.add(s.id);
for (const id of ['P5', 'P6']) if (byId.get(id).winner) clinched.add(byId.get(id).winner);

function teamStatus(id) {
  if (!regSeasonDone) return { cls: '', text: 'Regular season' };
  if (champion === id) return { cls: 'good', text: 'Champion' };
  if (eliminated.has(id)) return isHero(id) ? { cls: 'good', text: `Robbed in week ${eliminated.get(id)}` } : { cls: 'out', text: `Eliminated in week ${eliminated.get(id)}` };
  if (playoffSeed.has(id)) return { cls: 'good', text: `Playoff ${playoffSeed.get(id)} seed` };
  if (clinched.has(id)) return { cls: 'good', text: seedOf(id) <= 4 ? 'In the playoffs, playing for seeding' : 'Clinched a playoff spot' };
  return { cls: 'warn', text: 'Alive in the play-in' };
}

// ---------- Lineups and stories ----------
const SLOT = { 0: 'QB', 2: 'RB', 4: 'WR', 6: 'TE', 16: 'D/ST', 17: 'K', 23: 'FLEX' };
const SLOT_ORDER = [0, 2, 4, 6, 23, 16, 17];
const lineupOf = (week, id) => data.weeks[week]?.[id]?.lineup ?? [];
const starters = (week, id) => lineupOf(week, id).filter(p => p.slot !== 20 && p.slot !== 21).sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
const bench = (week, id) => lineupOf(week, id).filter(p => p.slot === 20);
const narrator = createNarrator({ season: data.season, heroId: HERO, name, seedOf, starters, bench, regMeeting, weekPts: pts, stories });

// ---------- Small HTML pieces ----------
// The Boaters' ESPN logo link is dead, so the site draws its own riverboat crest.
const crest = (size = 26) => `<svg class="crest" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="Show Boaters crest">
<circle cx="60" cy="60" r="57" fill="#0e1a3a" stroke="#f2c14e" stroke-width="5"/>
<circle cx="60" cy="60" r="48" fill="none" stroke="#f2c14e" stroke-width="1.5" stroke-dasharray="2 5"/>
<path d="M40 30c-4-6 2-10 0-16M56 30c-4-6 2-10 0-16" fill="none" stroke="#c9d3ee" stroke-width="3" stroke-linecap="round" opacity=".7"/>
<rect x="36" y="32" width="9" height="24" fill="#f2c14e"/><rect x="52" y="32" width="9" height="24" fill="#f2c14e"/>
<rect x="36" y="32" width="9" height="5" fill="#e4572e"/><rect x="52" y="32" width="9" height="5" fill="#e4572e"/>
<rect x="30" y="54" width="44" height="11" rx="1" fill="#f6ecd4"/><rect x="24" y="65" width="58" height="12" rx="1" fill="#e4572e"/>
<path d="M30 59h44M34 54v11M44 54v11M54 54v11M64 54v11" stroke="#0e1a3a" stroke-width="1.5"/>
<path d="M16 77h84l-9 13H27z" fill="#f6ecd4"/>
<circle cx="92" cy="74" r="14" fill="#0e1a3a" stroke="#f2c14e" stroke-width="3"/>
<path d="M92 60v28M78 74h28M82 64l20 20M102 64L82 84" stroke="#f2c14e" stroke-width="2"/>
<path d="M12 96q8-6 16 0t16 0 16 0 16 0 16 0 16 0" fill="none" stroke="#2ec4b6" stroke-width="3" stroke-linecap="round"/>
<path d="M22 104q8-6 16 0t16 0 16 0 16 0 16 0" fill="none" stroke="#2ec4b6" stroke-width="3" stroke-linecap="round" opacity=".6"/>
</svg>`;
const logo = t => isHero(t.id) ? `<span class="logo logo-crest">${crest(26)}</span>`
  : t.logo ? `<img class="logo" src="${esc(t.logo.replace(/^http:/, 'https:'))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'logo logo-fallback',textContent:'${esc(t.abbrev.slice(0, 4)).replace(/\\/g, '')}'}))">`
  : `<span class="logo logo-fallback">${esc(t.abbrev.slice(0, 4))}</span>`;

const statusChip = g => g.status === 'final' ? '<span class="chip chip-final">Final</span>'
  : g.status === 'live' ? '<span class="chip chip-live">Live</span>' : '';

function displaySeed(g, id, slot) {
  return slot.ps ?? (g.bracket === 'final' ? (playoffSeed.get(id) ?? seedOf(id)) : seedOf(id));
}
function teamRow(g, side) {
  const id = side === 'a' ? g.aTeam : g.bTeam;
  const slot = g[side];
  if (id == null) return `<div class="row tbd"><span class="seed">${slot.ps ?? ''}</span><span class="tname">${esc(slot.ph ?? 'To be decided')}</span><span class="score"></span></div>`;
  const score = side === 'a' ? g.aPts : g.bPts;
  const other = side === 'a' ? g.bPts : g.aPts;
  const cls = g.status === 'final' ? (g.winner === id ? 'won' : 'lost') : g.status === 'live' && score > other ? 'leading' : '';
  return `<div class="row ${cls} ${isHero(id) ? 'hero-row' : ''}"><span class="seed">${displaySeed(g, id, slot)}</span>${logo(teams.get(id))}<span class="tname">${esc(name(id))}</span><span class="score">${g.status === 'upcoming' ? '' : fmt(score)}</span></div>`;
}
function gameCard(g) {
  const hero = g.ready && (isHero(g.aTeam) || isHero(g.bTeam));
  return `<div class="game ${g.status} ${hero ? 'hero-game' : ''}">
    ${g.title || g.status !== 'upcoming' ? `<div class="game-head"><span>${esc(g.title ?? '')}</span>${statusChip(g)}</div>` : ''}
    ${teamRow(g, 'a')}${teamRow(g, 'b')}
    ${g.tie ? '<div class="note">Tied, so the higher seed advances</div>' : ''}
  </div>`;
}
function infoCard(label, chip, rows, cls = '') {
  return `<div class="game info ${cls}"><div class="game-head"><span>${esc(label)}</span>${chip ? `<span class="chip">${esc(chip)}</span>` : ''}</div>${rows}</div>`;
}
const slotRow = (teamId, seed, placeholder) => teamId != null
  ? `<div class="row ${isHero(teamId) ? 'hero-row' : ''}"><span class="seed">${seed ?? ''}</span>${logo(teams.get(teamId))}<span class="tname">${esc(name(teamId))}</span><span class="score"></span></div>`
  : `<div class="row tbd"><span class="seed">${seed ?? ''}</span><span class="tname">${esc(placeholder)}</span><span class="score"></span></div>`;

// A bracket drawn as a tree: each column is a round, and connector lines join each pair of
// slots to the slot they feed in the next column. A "solo" column feeds straight across.
function tree(cols) {
  return `<div class="tree" style="--n:${cols.length}">${cols.map((c, ci) => `<div class="tcol ${c.solo ? 'solo' : ''}">
    <h4>${esc(c.title)}${c.week === openWeek && openWeek <= LAST_WEEK ? ` <span class="now">${cur === openWeek ? 'now' : 'next'}</span>` : ''}</h4>
    <div class="tslots">${c.slots.map(s => s == null ? '<div class="tslot empty"></div>' : `<div class="tslot">${ci > 0 && !c.noIn ? '<i class="in"></i>' : ''}${s}</div>`).join('')}</div>
  </div>`).join('')}</div>`;
}
const G = id => gameCard(byId.get(id));
const oneSeed = byId.get('T3').winner ?? null, twoSeed = byId.get('T5').winner ?? null;
const topLosers = ['T1', 'T2'].map(id => byId.get(id).loser).filter(x => x != null);

const topBracket = tree([
  { title: 'Week 12', week: 12, slots: [G('T1'), G('T2')] },
  { title: 'Week 13 · winners', week: 13, solo: true, slots: [G('T3')] },
  { title: 'Week 14', week: 14, slots: [infoCard('1 seed', 'Rests', slotRow(oneSeed, 1, 'Winner of the 1-seed game'), 'prize')] },
]) + `<div class="tree-label">Second chance</div>` + tree([
  { title: 'Week 12 losers', solo: true, slots: [infoCard('Dropped down', '', topLosers.length === 2 ? topLosers.map(id => slotRow(id, seedOf(id))).join('') : slotRow(null, '', 'Loser of 1 v 4') + slotRow(null, '', 'Loser of 2 v 3'), 'drop')] },
  { title: 'Week 13 · losers', week: 13, solo: true, slots: [G('T4')] },
  { title: 'Week 14', week: 14, slots: [G('T5')] },
]);
const playinBracket = tree([
  { title: 'Week 12', week: 12, slots: [G('P1'), G('P2'), G('P3'), G('P4')] },
  { title: 'Week 13', week: 13, slots: [G('P5'), G('P6')] },
  { title: 'Week 14', week: 14, slots: [G('P7')] },
]);
const finalBracket = tree([
  { title: 'Week 15 · quarterfinals', week: 15, slots: [
    infoCard('1 seed', 'Bye', slotRow(oneSeed, 1, 'Top-4 winner'), 'prize'), G('F1'), G('F2'),
    infoCard('2 seed', 'Bye', slotRow(twoSeed, 2, 'Top-4 runner-up'), 'prize')] },
  { title: 'Week 16 · semifinals', week: 16, slots: [G('F3'), G('F4')] },
  { title: 'Week 17 · championship', week: 17, solo: true, slots: [G('F5')] },
  { title: 'Champion', slots: [infoCard('League champion', '🏆', slotRow(champion, '', 'To be decided'), 'prize champ')] },
]);

// ---------- Story cards ----------
function lineupTable(week, id) {
  const benchPts = bench(week, id).reduce((s, p) => s + p.pts, 0);
  return `<div class="lineup"><h5>${esc(name(id))}</h5><table>${starters(week, id).map(p => `<tr><td class="slot">${SLOT[p.slot] ?? ''}</td><td>${esc(p.name)}</td><td class="num">${fmt(p.pts)}</td></tr>`).join('')}
    <tr class="bench"><td class="slot">BN</td><td>Left on the bench</td><td class="num">${fmt(benchPts)}</td></tr></table></div>`;
}
function storyCard(g) {
  const label = { top: 'Seeding tournament', playin: 'Play-in', final: 'Playoffs' }[g.bracket];
  const text = g.status === 'final' ? narrator.recap(g) : g.status === 'live' ? narrator.live(g) : narrator.preview(g);
  const hero = isHero(g.aTeam) || isHero(g.bTeam);
  return `<article class="story-card ${hero ? 'hero-game' : ''}">
    <div class="story-head"><span class="tag tag-${g.bracket}">${label}${g.title ? ' · ' + esc(g.title) : ''}</span><span class="tags">${narrator.tags(g).map(t => `<span class="chip chip-tag ${t.startsWith('Boaters') ? 'chip-hero' : ''}">${esc(t)}</span>`).join('')}${statusChip(g)}</span></div>
    ${teamRow(g, 'a')}${teamRow(g, 'b')}
    <p class="story">${text}</p>
    ${g.status === 'upcoming' ? '' : `<details><summary>Starting lineups</summary><div class="lineups">${lineupTable(g.week, g.aTeam)}${lineupTable(g.week, g.bTeam)}</div></details>`}
  </article>`;
}
const thisWeek = Math.min(openWeek, LAST_WEEK);
const thisGames = regSeasonDone && openWeek <= LAST_WEEK ? games.filter(g => g.week === thisWeek && g.ready) : [];
const lastGames = games.filter(g => g.week === openWeek - 1 && g.status === 'final');
const liveNow = thisGames.some(g => g.status === 'live');
const inThis = new Set(thisGames.flatMap(g => [g.aTeam, g.bTeam]));
const resting = thisGames.length ? data.teams.filter(t => !inThis.has(t.id) && !eliminated.has(t.id)) : [];

const recapSection = lastGames.length ? `<section id="recap">
  <h2>Week ${openWeek - 1} <em>recap</em></h2>
  <p class="sub">What just happened, with only the appropriate amount of bias.</p>
  <div class="grid">${lastGames.map(storyCard).join('')}</div>
</section>` : '';
const thisSection = thisGames.length ? `<section id="week">
  <h2>${liveNow ? `Week ${thisWeek} <em>live</em>` : `Up next <em>week ${thisWeek}</em>`}</h2>
  <p class="sub">${liveNow ? 'Scores can still change until the week goes final.' : 'What is at stake, and who should be nervous.'}</p>
  <div class="grid">${thisGames.map(storyCard).join('')}</div>
  ${resting.length ? `<p class="idle">Not playing in week ${thisWeek}: ${resting.map(t => `<b>${esc(t.name)}</b>`).join(', ')}.</p>` : ''}
</section>` : '';
const regSection = !regSeasonDone ? `<section id="week"><h2>Week ${cur}</h2><div class="grid">${data.schedule.filter(m => m.week === cur).map(m => `<article class="story-card">
  <div class="row"><span class="seed">${seedOf(m.home)}</span>${logo(teams.get(m.home))}<span class="tname">${esc(name(m.home))}</span><span class="score">${fmt(pts(cur, m.home))}</span></div>
  <div class="row"><span class="seed">${seedOf(m.away)}</span>${logo(teams.get(m.away))}<span class="tname">${esc(name(m.away))}</span><span class="score">${fmt(pts(cur, m.away))}</span></div></article>`).join('')}</div></section>` : '';

// ---------- Boaters Watch ----------
const hero = rec.get(HERO);
const heroGames = games.filter(g => g.ready && (isHero(g.aTeam) || isHero(g.bTeam)));
const heroOut = eliminated.has(HERO);
const heroChamp = champion === HERO;
const heroIn = clinched.has(HERO);
const playoffWins = heroGames.filter(g => g.winner === HERO).length;
const playoffLosses = heroGames.filter(g => g.loser === HERO).length;
const outscored = [...rec.values()].filter(r => r.id !== HERO && r.pf < hero.pf).length;
const heroLosses = regGames.filter(g => winnerOf(g)[1] === HERO).map(g => { const [, , a, b] = winnerOf(g); return a - b; });
const closeLosses = heroLosses.filter(m => m < 5);
const heroScores = Array.from({ length: Math.min(openWeek - 1, LAST_WEEK) }, (_, i) => ({ week: i + 1, pts: pts(i + 1, HERO) }));
const heroLatest = heroScores.at(-1);
const heroHigh = [...heroScores].sort((a, b) => b.pts - a.pts)[0];
const heroBench = heroLatest ? bench(heroLatest.week, HERO).filter(p => p.proj >= 10).sort((a, b) => b.proj - a.proj).slice(0, 2).map(p => p.name) : [];
const allPct = hero.allW + hero.allL ? Math.round(100 * hero.allW / (hero.allW + hero.allL)) : 0;

const heroTiles = [];
if (heroLatest) heroTiles.push([fmt(heroLatest.pts), heroLatest.week === heroHigh.week ? `points in week ${heroLatest.week}, their best of the season. They are peaking on schedule.` : `points in week ${heroLatest.week}. The season high of ${fmt(heroHigh.pts)} remains available on request.`]);
if (gamesPlayed) heroTiles.push([fmt(hero.pf), `regular-season points, more than ${outscored} of the other ${data.teams.length - 1} teams.`]);
if (closeLosses.length >= 2) heroTiles.push([fmt(closeLosses.reduce((s, m) => s + m, 0)), `total points decided ${closeLosses.length} of their losses. The Boaters were a rounding error from ${hero.w + closeLosses.length}-${hero.l - closeLosses.length}.`]);
if (gamesPlayed) heroTiles.push([`${allPct}%`, `of all possible matchups won this season (${hero.allW}-${hero.allL} against the whole league, every week).`]);
if (heroBench.length) heroTiles.push([`${heroBench.length} deep`, `${heroBench.join(' and ')} sat on the bench last week. Other teams call that a starting lineup.`]);

const stages = seedOf(HERO) >= 5
  ? [[12, 'Win the play-in opener'], [13, 'Clinch a playoff spot'], [14, 'Play for the 5 seed'], [15, 'Quarterfinal'], [16, 'Semifinal'], [17, 'Lift the trophy']]
  : [[12, 'Seeding tournament'], [13, 'Seeding tournament'], [14, 'Seeding tournament'], [15, 'Quarterfinal or a bye'], [16, 'Semifinal'], [17, 'Lift the trophy']];
const path = stages.map(([week, label]) => {
  const g = heroGames.find(x => x.week === week);
  const opp = g ? (isHero(g.aTeam) ? g.bTeam : g.aTeam) : null;
  let state = 'future', detail = '';
  if (g?.status === 'final') {
    const [hp, op] = isHero(g.aTeam) ? [g.aPts, g.bPts] : [g.bPts, g.aPts];
    state = g.winner === HERO ? 'done' : 'robbed';
    detail = g.winner === HERO ? `Beat ${name(opp)} ${fmt(hp)}–${fmt(op)}` : `${name(opp)} scored more, somehow`;
  } else if (g) { state = week === openWeek ? 'next' : 'future'; detail = `vs ${name(opp)}`; }
  else if (heroOut && week > eliminated.get(HERO)) { state = 'future'; detail = 'Rescheduled for 2027'; }
  else if (week === openWeek) state = 'next';
  return `<li class="${state}"><span class="wk">Wk ${week}</span><span class="what">${esc(label)}</span><span class="detail">${esc(detail)}</span></li>`;
});

// Title odds "as calculated by the Boaters' front office". Not real odds.
const contenders = standings.filter(r => !eliminated.has(r.id) && r.id !== HERO);
const heroOdds = heroChamp ? 100 : heroOut ? 0 : 99.2;
const weightSum = contenders.reduce((s, _, i) => s + (contenders.length - i), 0) || 1;
const odds = champion && !heroChamp ? [] : [
  ...(heroOut ? [] : [{ id: HERO, pct: heroOdds }]),
  ...(heroChamp ? [] : contenders.map((r, i) => ({ id: r.id, pct: (100 - (heroOut ? 0 : heroOdds)) * (contenders.length - i) / weightSum }))),
];

const BOATER_FACTS = [
  'Oddsmakers have stopped taking bets on the Boaters out of respect.',
  "The Boaters' waiver claims are submitted in calligraphy.",
  "Independent analysts agree the Boaters' bench would finish third in this league.",
  'The Boaters have never lost. Some weeks the other team simply scores more.',
  'Every time the Boaters set a lineup, a bald eagle lands on a riverboat somewhere.',
  "The league trophy has started referring to the Boaters' house as 'home.'",
  "The Boaters don't check the injury report. The injury report checks on the Boaters.",
  'All paddle wheels spin in honor of the Boaters. Ask any paddle wheel.',
  "The Boaters' draft board hangs in a museum. The museum is a garage, but still.",
  'Three other teams have formally asked that the Boaters be moved to a harder league.',
  'The Mississippi was briefly renamed for the Boaters, according to the Boaters.',
  'Projections for the Boaters are listed as a courtesy. The real number is "enough."',
];
const boaterFacts = [0, 1, 2].map(i => BOATER_FACTS[(openWeek * 3 + i) % BOATER_FACTS.length]);

const mustWins = stages.filter(([week, label]) => week >= openWeek && !/5 seed|Seeding|bye/.test(label)).length;
const numberWord = n => ['zero', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n);
const cap = s => s[0].toUpperCase() + s.slice(1);
const nextHeroGame = heroGames.find(g => g.status !== 'final');
const nextOpp = nextHeroGame ? name(isHero(nextHeroGame.aTeam) ? nextHeroGame.bTeam : nextHeroGame.aTeam) : null;
const [heroHeadline, heroBlurb] = heroChamp ? ['Champions. As foretold.', 'The Boaters have completed the formality of winning the league. The trophy has been informed and is thrilled.']
  : heroOut ? ['The Boaters were robbed.', 'An inquiry has been opened. The Boaters remain the best team in the league on merit, on vibes and on this website, and the 2027 title run has already begun.']
  : heroIn ? ['The Boaters are in. Hide your trophies.', `Playoff spot secured. ${cap(numberWord(mustWins))} more ${mustWins === 1 ? 'win' : 'wins'} and the league finally gets the champion it deserves.`]
  : !regSeasonDone ? ['The Boaters are coming.', 'The regular season is a formality the Boaters are politely observing.']
  : ['The Boaters are coming.', `${cap(numberWord(mustWins))} ${mustWins === 1 ? 'win' : 'wins'} from the trophy${nextOpp ? `, starting with ${nextOpp}` : ''}. Every team still alive has been notified. Several have asked whether it's too late to forfeit with dignity.`];

const boatersSection = `<section id="boaters" class="boaters">
  <div class="boaters-top">
    <div class="crest-wrap">${crest(150)}</div>
    <div>
      <div class="kicker">Boaters Watch · the people's champions</div>
      <h2>${esc(heroHeadline)}</h2>
      <p class="boaters-blurb">${esc(heroBlurb)}</p>
      <div class="boaters-record"><span><b>${hero.w}-${hero.l}${hero.t ? '-' + hero.t : ''}</b> regular season</span>${playoffWins + playoffLosses ? `<span><b>${playoffWins}-${playoffLosses}</b> since week 12</span>` : ''}<span><b>${esc(teamStatus(HERO).text)}</b></span></div>
    </div>
  </div>
  <div class="tiles">${heroTiles.map(([v, d]) => `<div class="tile"><div class="v">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('')}</div>
  <div class="boaters-cols">
    <div class="panel"><h3>Route to the trophy</h3><ol class="path">${path.join('')}</ol></div>
    <div class="panel"><h3>Title odds</h3>
      <ul class="odds">${odds.map(o => `<li class="${isHero(o.id) ? 'me' : ''}"><span class="oname">${esc(name(o.id))}</span><span class="bar"><i style="width:${Math.max(o.pct, 1.5)}%"></i></span><span class="pct">${o.pct >= 10 ? o.pct.toFixed(1) : o.pct.toFixed(2)}%</span></li>`).join('')}</ul>
      <p class="fine">As calculated by the Boaters' front office, using a proprietary method called wanting it more.</p>
    </div>
    <div class="panel"><h3>Unverified Boaters facts</h3><ul class="bfacts">${boaterFacts.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>
  </div>
</section>`;

// ---------- Season numbers (regular season) ----------
const teamWeeks = [];
for (let w = 1; w <= gamesPlayed; w++) for (const t of data.teams) teamWeeks.push({ week: w, id: t.id, pts: pts(w, t.id) });
const hi = [...teamWeeks].sort((a, b) => b.pts - a.pts)[0];
const lo = [...teamWeeks].filter(x => !isHero(x.id)).sort((a, b) => a.pts - b.pts)[0];
const notHeroLoss = g => !isHero(winnerOf(g)[1]);
const blowout = regGames.filter(notHeroLoss).sort((a, b) => Math.abs(b.hp - b.ap) - Math.abs(a.hp - a.ap))[0];
const nailbiter = regGames.filter(notHeroLoss).sort((a, b) => Math.abs(a.hp - a.ap) - Math.abs(b.hp - b.ap))[0];
for (const r of rec.values()) {
  const pct = r.allW + r.allL ? r.allW / (r.allW + r.allL) : 0;
  r.luck = (r.w + r.t / 2) - pct * gamesPlayed;
}
const lucky = [...rec.values()].filter(r => !isHero(r.id)).sort((a, b) => b.luck - a.luck)[0];
const unlucky = [...rec.values()].sort((a, b) => a.luck - b.luck)[0];
const playerGames = [];
for (let w = 1; w <= Math.min(openWeek, LAST_WEEK); w++) for (const t of data.teams) for (const p of starters(w, t.id)) playerGames.push({ ...p, week: w, teamId: t.id });
const bestPlayer = playerGames.sort((a, b) => b.pts - a.pts)[0];
const allScores = [];
for (let w = 1; w <= Math.min(openWeek - 1, LAST_WEEK); w++) for (const t of data.teams) allScores.push({ week: w, id: t.id, pts: pts(w, t.id) });
const seasonHigh = allScores.sort((a, b) => b.pts - a.pts)[0];

const facts = [];
if (seasonHigh) facts.push(['Highest score', fmt(seasonHigh.pts), `${name(seasonHigh.id)}, week ${seasonHigh.week}`]);
if (lo) facts.push(['Lowest score', fmt(lo.pts), `${name(lo.id)}, week ${lo.week}`]);
if (blowout) { const [w, l, a, b] = winnerOf(blowout); facts.push(['Biggest blowout', `${fmt(a - b)} pts`, `${name(w)} over ${name(l)}, week ${blowout.week}`]); }
if (nailbiter) { const [w, l, a, b] = winnerOf(nailbiter); facts.push(['Closest game', `${fmt(a - b)} pts`, `${name(w)} over ${name(l)}, week ${nailbiter.week}`]); }
if (bestPlayer) facts.push(['Best single game', fmt(bestPlayer.pts), `${bestPlayer.name} for ${name(bestPlayer.teamId)}, week ${bestPlayer.week}`]);
if (lucky && gamesPlayed) facts.push(['Luckiest team', `+${fmt(lucky.luck)} wins`, `${name(lucky.id)} won more than their scoring deserved`]);
if (unlucky && gamesPlayed) facts.push(['Unluckiest team', `${fmt(unlucky.luck)} wins`, `${name(unlucky.id)} scored better than their record shows`]);

// ---------- Roster moves ----------
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const moves = [...data.transactions].sort((a, b) => b.date - a.date).slice(0, 14).map(t => {
  let text;
  if (t.type === 'TRADE_ACCEPT') {
    const sides = new Map();
    for (const i of t.items) { if (!sides.has(i.to)) sides.set(i.to, []); sides.get(i.to).push(i.player); }
    text = 'Trade: ' + [...sides].map(([to, ps]) => `<b>${esc(name(to))}</b> get ${esc(ps.join(', '))}`).join('; ');
  } else {
    const adds = t.items.filter(i => i.type === 'ADD').map(i => i.player);
    const drops = t.items.filter(i => i.type === 'DROP').map(i => i.player);
    text = `<b>${esc(name(t.teamId))}</b> ${adds.length ? `added ${esc(adds.join(', '))}` : ''}${adds.length && drops.length ? ' and ' : ''}${drops.length ? `dropped ${esc(drops.join(', '))}` : ''}`;
  }
  return `<li><time>${dateFmt.format(new Date(t.date))}</time><span>${text}</span></li>`;
});

// ---------- Page ----------
const updated = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' }).format(new Date(data.fetchedAt));
const phase = !regSeasonDone ? `Week ${cur} of the regular season`
  : champion ? `${name(champion)} are the ${data.season} champions`
  : thisWeek <= 14 ? `Week ${thisWeek} · seeding tournament and play-in · round ${thisWeek - 11} of 3`
  : thisWeek === 15 ? 'Week 15 · playoff quarterfinals' : thisWeek === 16 ? 'Week 16 · playoff semifinals' : 'Week 17 · the championship';
const outList = [...eliminated.keys()].filter(id => !isHero(id));
const aliveCount = data.teams.length - eliminated.size;
const lede = !regSeasonDone ? ''
  : champion ? `<b>${esc(name(champion))}</b> won it all.`
  : `${aliveCount} of ${data.teams.length} teams are still alive. ${outList.length ? `Out so far: ${outList.map(id => esc(name(id))).join(', ')}.` : 'Nobody has been eliminated yet.'}`;

const css = `
:root{--bg:#090d1c;--bg2:#0e1428;--panel:#131b34;--panel2:#18223f;--line:#2a3660;--wire:#4a5a94;--text:#f6ecd4;--soft:#cfd6ea;--muted:#8f9ac0;--gold:#f2c14e;--gold2:#ffe08a;--red:#e4572e;--teal:#2ec4b6;--violet:#b995ff;--live:#ff5a5a;--good:#58d39b;--bad:#f0766b}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;background-image:radial-gradient(1200px 500px at 50% -100px,#1c2a5c 0,transparent 70%)}
h1,h2,h3{font-family:"Alfa Slab One","Rockwell",Georgia,serif;font-weight:400;margin:0;line-height:1.05;letter-spacing:.01em}
h4,.kicker,.tag,.chip,nav a,.game-head,.story-head,summary,th,.wk{font-family:"Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase;letter-spacing:.08em}
.wrap{max-width:1160px;margin:0 auto;padding:0 16px}
.bulbs{height:14px;background:radial-gradient(circle,var(--gold2) 0 3.5px,transparent 4.5px) 0 0/26px 14px repeat-x;filter:drop-shadow(0 0 5px var(--gold));animation:blink 1.6s steps(2,jump-none) infinite}
.bulbs.b2{animation-delay:.8s}
@keyframes blink{50%{opacity:.45}}
@media(prefers-reduced-motion:reduce){.bulbs{animation:none}html{scroll-behavior:auto}}
header.hero{text-align:center;border-bottom:1px solid var(--line);position:relative;overflow:hidden}
.hero .inner{padding:34px 16px 54px}
.kicker{color:var(--gold);font-weight:700;font-size:14px;letter-spacing:.2em}
h1{font-size:clamp(40px,9.5vw,104px);margin:10px 0 6px;background:linear-gradient(180deg,#fff3c4,var(--gold) 55%,#d98a1f);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 0 #7a1f0e) drop-shadow(0 0 28px #f2c14e33)}
.phase{display:inline-block;margin-top:14px;padding:6px 16px;border:1px solid var(--gold);border-radius:99px;color:var(--gold2);font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:17px;letter-spacing:.1em;text-transform:uppercase}
.lede{color:var(--soft);margin:14px auto 0;max-width:68ch}
.updated{color:var(--muted);font-size:12px;margin-top:10px}
.waves{position:absolute;left:0;right:0;bottom:0;height:26px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='26'%3E%3Cpath d='M0 14q10-10 20 0t20 0 20 0 20 0v12H0z' fill='%23131b34'/%3E%3Cpath d='M0 14q10-10 20 0t20 0 20 0 20 0' fill='none' stroke='%232ec4b6' stroke-width='2' opacity='.7'/%3E%3C/svg%3E") repeat-x}
nav{position:sticky;top:0;z-index:5;background:rgba(9,13,28,.93);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
nav .wrap{display:flex;gap:22px;overflow-x:auto;white-space:nowrap;scrollbar-width:none}
nav a{padding:12px 0;text-decoration:none;color:var(--muted);font-weight:700;font-size:15px}
nav a:hover{color:var(--gold2)}
section{padding:44px 0 6px;scroll-margin-top:44px}
h2{font-size:clamp(28px,4.6vw,42px)}
h2 em{font-style:normal;color:var(--gold)}
.sub{color:var(--muted);margin:8px 0 20px;max-width:75ch}
h3{font-size:22px;margin:30px 0 4px;display:flex;align-items:center;gap:10px}
h3 .dot{width:12px;height:12px;border-radius:50%;background:var(--c,var(--gold));box-shadow:0 0 10px var(--c,var(--gold));flex:none}
h4{font-size:14px;color:var(--muted);font-weight:700;margin:0 0 8px}
.now{color:var(--live);font-size:11px;margin-left:4px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}
.game,.story-card{background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;position:relative}
.story-card{box-shadow:0 10px 30px #0006}
.hero-game{border-color:var(--gold);box-shadow:0 0 0 1px #f2c14e55,0 0 26px #f2c14e22}
.game-head,.story-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 12px;font-size:12px;font-weight:700;color:var(--muted);background:var(--panel2);min-height:32px}
.story-head{font-size:13px;padding:9px 14px}
.tags{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.tag-top{color:var(--gold)}.tag-playin{color:var(--teal)}.tag-final{color:var(--violet)}
.chip{border:1px solid var(--line);border-radius:99px;padding:1px 9px;font-size:11px;font-weight:700;color:var(--muted);white-space:nowrap}
.chip-live{color:#fff;background:var(--live);border-color:var(--live)}
.chip-final{color:var(--soft)}
.chip-tag{color:var(--red);border-color:var(--red)}
.chip-hero{color:#1a1200;background:var(--gold);border-color:var(--gold)}
.row{display:flex;align-items:center;gap:10px;padding:9px 12px;border-top:1px solid var(--line)}
.story-card .row{padding:11px 14px}
.row .seed{width:18px;text-align:center;color:var(--muted);font-size:12px;font-weight:700;flex:none}
.row .tname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.row .score{font-variant-numeric:tabular-nums;font-weight:700;font-size:16px}
.story-card .row .tname{font-size:17px}.story-card .row .score{font-family:"Alfa Slab One",serif;font-weight:400;font-size:22px}
.row.won .tname,.row.leading .tname{color:#fff}
.row.won .score,.row.leading .score{color:var(--gold)}
.row.lost{opacity:.5}
.row.tbd .tname{color:var(--muted);font-weight:500;font-style:italic}
.hero-row .tname{color:var(--gold2)!important}
.hero-row.lost{opacity:.85}
.logo{width:26px;height:26px;border-radius:50%;object-fit:cover;background:#ffffff14;flex:none}
.logo-fallback{display:inline-flex;align-items:center;justify-content:center;font-size:8px;font-weight:700;color:var(--muted)}
.logo-crest{background:none;display:inline-flex}.crest{display:block}
.story{margin:0;padding:12px 14px 14px;border-top:1px solid var(--line);font-size:15px;color:var(--soft)}
.story b{color:var(--text)}
.note{padding:6px 12px;font-size:12px;color:var(--muted);border-top:1px solid var(--line)}
details{border-top:1px solid var(--line)}
summary{cursor:pointer;padding:9px 14px;font-size:12px;font-weight:700;color:var(--muted)}
.lineups{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:0 14px 12px}
.lineup h5{margin:0 0 4px;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lineup table{width:100%;border-collapse:collapse;font-size:12px}
.lineup td{padding:2px 0}
.lineup .slot{color:var(--muted);width:34px;font-size:10px}
.lineup .bench td{color:var(--muted);padding-top:5px}
.num{text-align:right;font-variant-numeric:tabular-nums}
.idle{margin-top:14px;color:var(--muted);font-size:14px}.idle b{color:var(--text)}

/* Boaters Watch */
.boaters{margin-top:34px;padding:26px 22px 22px;border:2px solid var(--gold);border-radius:18px;background:linear-gradient(160deg,#1a2550,#111938 55%,#1b1430);box-shadow:0 0 0 6px #f2c14e14,0 24px 60px #000a}
.boaters-top{display:flex;gap:24px;align-items:center}
.crest-wrap{flex:none;filter:drop-shadow(0 8px 18px #0009)}
.boaters h2{font-size:clamp(30px,5.4vw,54px);color:var(--gold2);margin-top:4px}
.boaters-blurb{margin:10px 0 12px;color:var(--soft);font-size:17px;max-width:62ch}
.boaters-record{display:flex;gap:8px 18px;flex-wrap:wrap;color:var(--muted);font-size:14px}
.boaters-record b{color:var(--text)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-top:22px}
.tile{background:#0b1026aa;border:1px solid var(--line);border-radius:12px;padding:14px}
.tile .v{font-family:"Alfa Slab One",serif;font-size:30px;color:var(--gold);line-height:1.1}
.tile .d{font-size:13px;color:var(--soft);margin-top:4px}
.boaters-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-top:12px}
.panel{background:#0b1026aa;border:1px solid var(--line);border-radius:12px;padding:16px}
.panel h3{font-size:18px;margin:0 0 10px;color:var(--text)}
.path{list-style:none;margin:0;padding:0}
.path li{display:grid;grid-template-columns:48px 1fr;gap:0 8px;padding:7px 0 7px 14px;border-left:3px solid var(--line);font-size:14px}
.path .wk{color:var(--muted);font-weight:700;font-size:13px;grid-row:span 2}
.path .what{font-weight:600}
.path .detail{color:var(--muted);font-size:13px;grid-column:2}
.path .done{border-color:var(--good)}.path .done .what::after{content:" ✓";color:var(--good)}
.path .next{border-color:var(--gold)}.path .next .what{color:var(--gold2)}
.path .robbed{border-color:var(--gold)}
.odds{list-style:none;margin:0;padding:0}
.odds li{display:grid;grid-template-columns:minmax(0,1.2fr) 1fr 58px;gap:8px;align-items:center;padding:4px 0;font-size:13px;color:var(--soft)}
.odds .oname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.odds .bar{height:8px;border-radius:9px;background:#ffffff12;overflow:hidden}
.odds .bar i{display:block;height:100%;background:var(--wire);border-radius:9px}
.odds .me{color:var(--gold2);font-weight:700}.odds .me .bar i{background:linear-gradient(90deg,var(--red),var(--gold))}
.odds .pct{text-align:right;font-variant-numeric:tabular-nums}
.fine{color:var(--muted);font-size:12px;margin:10px 0 0}
.bfacts{margin:0;padding-left:18px;color:var(--soft);font-size:14px}
.bfacts li{margin-bottom:8px}.bfacts li::marker{color:var(--gold)}

/* Bracket trees */
.tree{display:grid;grid-template-columns:repeat(var(--n),minmax(236px,1fr));overflow-x:auto;padding-bottom:8px}
.tcol{display:flex;flex-direction:column;min-width:0}
.tcol h4{padding:0 22px}
.tcol:first-child h4{padding-left:0}
.tslots{flex:1;display:flex;flex-direction:column}
.tslot{flex:1;display:flex;align-items:center;position:relative;padding:7px 22px}
.tcol:first-child .tslot{padding-left:0}
.tcol:last-child .tslot{padding-right:0}
.tslot>.game{width:100%}
.tcol:not(:last-child) .tslot:not(.empty)::after{content:"";position:absolute;right:0;top:50%;width:22px;border-top:2px solid var(--wire)}
.tcol:not(:last-child):not(.solo) .tslot:nth-child(odd)::before{content:"";position:absolute;right:0;top:50%;height:50%;border-right:2px solid var(--wire)}
.tcol:not(:last-child):not(.solo) .tslot:nth-child(even)::before{content:"";position:absolute;right:0;top:0;height:50%;border-right:2px solid var(--wire)}
.tslot .in{position:absolute;left:0;top:50%;width:22px;border-top:2px solid var(--wire)}
.game.upcoming{background:var(--bg2)}
.game.info{background:transparent;border-style:dashed}
.game.prize{border-color:var(--gold);border-style:solid;background:#f2c14e10}
.game.prize .game-head{color:var(--gold2);background:#f2c14e1c}
.game.champ .row .tname{font-size:16px}
.tree-label{font-family:"Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.14em;font-weight:700;font-size:13px;color:var(--muted);margin:16px 0 8px;display:flex;align-items:center;gap:10px}
.tree-label::after{content:"";flex:1;border-top:1px dashed var(--line)}

.rules{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px}
.rule{background:var(--panel);border:1px solid var(--line);border-top:3px solid var(--c);border-radius:12px;padding:14px 16px}
.rule h4{color:var(--text);font-size:18px;margin-bottom:6px}
.rule p{margin:0;color:var(--soft);font-size:14px}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
table.standings{width:100%;border-collapse:collapse;min-width:660px}
.standings th{font-size:12px;color:var(--muted);text-align:left;padding:10px 12px;background:var(--panel2)}
.standings td{padding:9px 12px;border-top:1px solid var(--line);font-variant-numeric:tabular-nums}
.standings .team{display:flex;align-items:center;gap:10px;font-weight:600}
.standings tr.cut td{border-top:2px solid var(--gold)}
.standings tr.me td{background:#f2c14e10}.standings tr.me .team{color:var(--gold2)}
.standings th.num{text-align:right}
.st{font-size:12px;font-weight:600}.st.good{color:var(--good)}.st.out{color:var(--bad)}.st.warn{color:var(--teal)}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.fact{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.fact .k{font-family:"Barlow Condensed",sans-serif;font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted);font-weight:700}
.fact .v{font-family:"Alfa Slab One",serif;font-size:32px;color:var(--gold);line-height:1.15}
.fact .d{font-size:13px;color:var(--soft)}
ul.moves{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.moves li{display:flex;gap:14px;padding:9px 14px;border-top:1px solid var(--line);font-size:14px;color:var(--soft)}
.moves li:first-child{border-top:0}.moves b{color:var(--text)}
.moves time{color:var(--muted);width:52px;flex:none;font-size:12px;padding-top:2px}
footer{color:var(--muted);font-size:12px;padding:40px 0 50px;text-align:center}
@media(max-width:640px){.boaters-top{flex-direction:column;text-align:center}.boaters-record{justify-content:center}.boaters{padding:20px 14px}.lineups{grid-template-columns:1fr}.grid{grid-template-columns:1fr}.crest-wrap svg{width:110px;height:110px}}
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Downtown Degenerates</title>
<meta name="description" content="Scores, brackets and proudly biased coverage of the Downtown Degenerates fantasy football league, home of the Show Boaters.">
<meta name="theme-color" content="#090d1c">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Barlow+Condensed:wght@600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
<header class="hero">
  <div class="bulbs"></div>
  <div class="inner">
    <div class="kicker">${esc(String(data.season))} season · live from the riverboat</div>
    <h1>Downtown Degenerates</h1>
    <div class="phase">${esc(phase)}</div>
    ${lede ? `<p class="lede">${lede}</p>` : ''}
    <div class="updated">Updated ${esc(updated)}</div>
  </div>
  <div class="waves"></div>
</header>
<nav><div class="wrap"><a href="#boaters">Boaters Watch</a>${recapSection && !liveNow ? '<a href="#recap">Recap</a>' : ''}${thisSection || regSection ? `<a href="#week">${liveNow ? 'Live' : 'Up next'}</a>` : ''}${recapSection && liveNow ? '<a href="#recap">Recap</a>' : ''}<a href="#brackets">Brackets</a><a href="#format">How it works</a><a href="#standings">Standings</a><a href="#numbers">Numbers</a><a href="#moves">Moves</a></div></nav>
<main class="wrap">

${boatersSection}

${liveNow ? thisSection + recapSection : recapSection + thisSection}${regSection}

<section id="brackets">
  <h2>The <em>brackets</em></h2>
  <p class="sub">Numbers beside each team are seeds. Weeks 12–14 use regular-season seeds; the playoff bracket uses the seeds earned in those three weeks.</p>
  <h3 style="--c:var(--gold)"><span class="dot"></span>Seeding tournament · top 4</h3>
  <p class="sub">All four are already in the playoffs. Win twice and you are the 1 seed. Lose once and you get a second chance below.</p>
  ${topBracket}
  <h3 style="--c:var(--teal)"><span class="dot"></span>Play-in · seeds 5–12</h3>
  <p class="sub">Single elimination for the last two playoff spots. Win twice and you are in; the week 14 game only decides who is the 5 seed and who is the 6.</p>
  ${playinBracket}
  <h3 style="--c:var(--violet)"><span class="dot"></span>The playoffs · weeks 15–17</h3>
  <p class="sub">Six teams, fixed bracket, no reseeding.</p>
  ${finalBracket}
</section>

<section id="format">
  <h2>How it <em>works</em></h2>
  <p class="sub">The league plays a format ESPN doesn't track, so this site keeps the brackets.</p>
  <div class="rules">
    <div class="rule" style="--c:var(--muted)"><h4>Weeks 1–11</h4><p>Everyone plays everyone exactly once. Seeds are set by record, with total points scored as the tiebreaker.</p></div>
    <div class="rule" style="--c:var(--gold)"><h4>Weeks 12–14 · top 4</h4><p>A double-elimination tournament for seeding. Win twice and you are the 1 seed. The week 14 winner is the 2 seed and the loser is the 3 seed. Lose twice by week 13 and you are the 4 seed.</p></div>
    <div class="rule" style="--c:var(--teal)"><h4>Weeks 12–14 · bottom 8</h4><p>Single elimination. The two teams left after week 13 take the last playoff spots, then play in week 14 for the 5 seed.</p></div>
    <div class="rule" style="--c:var(--violet)"><h4>Weeks 15–17</h4><p>Week 15: 4 v 5 and 3 v 6, with the 1 and 2 seeds on a bye. Week 16: the 1 seed plays the 4 v 5 winner and the 2 seed plays the 3 v 6 winner. Week 17: the championship.</p></div>
  </div>
</section>

<section id="standings">
  <h2>Regular season <em>standings</em></h2>
  <p class="sub">${regSeasonDone ? 'Final after week 11. The gold line is the cut between the seeding tournament and the play-in.' : `Through week ${gamesPlayed}.`}</p>
  <div class="tablewrap"><table class="standings">
    <thead><tr><th>Seed</th><th>Team</th><th>Record</th><th class="num">Points for</th><th class="num">Points against</th><th>All-play</th><th>Now</th></tr></thead>
    <tbody>${standings.map(r => { const s = teamStatus(r.id); return `<tr class="${r.seed === 5 ? 'cut' : ''} ${isHero(r.id) ? 'me' : ''}"><td>${r.seed}</td><td><span class="team">${logo(teams.get(r.id))}${esc(name(r.id))}</span></td><td>${r.w}-${r.l}${r.t ? '-' + r.t : ''}</td><td class="num">${fmt(r.pf)}</td><td class="num">${fmt(r.pa)}</td><td>${r.allW}-${r.allL}</td><td><span class="st ${s.cls}">${esc(s.text)}</span></td></tr>`; }).join('')}</tbody>
  </table></div>
  <p class="sub" style="margin-top:10px">All-play is each team's record if it had played every other team every week, which strips out schedule luck.</p>
</section>

<section id="numbers">
  <h2>Season <em>numbers</em></h2>
  <p class="sub">Luck, blowouts and close games are from the regular season. High score and best single game include weeks 12 and later.</p>
  <div class="facts">${facts.map(([k, v, d]) => `<div class="fact"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('')}</div>
</section>

<section id="moves">
  <h2>Roster <em>moves</em></h2>
  <p class="sub">The latest adds and drops.</p>
  <ul class="moves">${moves.join('')}</ul>
</section>

</main>
<footer><div class="wrap">Scores and rosters from ESPN Fantasy Football. Brackets are calculated by this site.<br>Boaters coverage is proudly and entirely biased. Title odds and Boaters facts are jokes, not information.</div><div class="bulbs b2" style="margin-top:26px"></div></footer>
</body>
</html>
`;

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'index.html'), html);
console.log(`Built dist/index.html (${(html.length / 1024).toFixed(0)} KB): week ${cur}${data.currentWeekComplete ? ' complete' : ''}, ${eliminated.size} eliminated, ${lastGames.length} recaps, ${thisGames.length} games this week`);
