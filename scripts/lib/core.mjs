// Shared pieces: loading a league into a usable model, and the HTML/CSS every page uses.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SITE = 'https://showboaters.com';
export const LAST_WEEK = 17;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = n => (Math.round(n * 10) / 10).toFixed(1);
export const cap = s => s[0].toUpperCase() + s.slice(1);
export const numberWord = n => ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][n] ?? String(n);
export const ordinal = n => {
  const v = n % 100;
  return n + (v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
};

// Lineup slots, by ESPN's ids, in the order a lineup is listed. 20 is the bench, 21 injured reserve.
export const SLOT_NAMES = { 0: 'QB', 1: 'TQB', 2: 'RB', 3: 'RB/WR', 4: 'WR', 5: 'WR/TE', 6: 'TE', 7: 'OP', 8: 'DT', 9: 'DE', 10: 'LB', 11: 'DL', 12: 'CB', 13: 'S', 14: 'DB', 15: 'DP', 16: 'D/ST', 17: 'K', 18: 'P', 19: 'HC', 20: 'BE', 21: 'IR', 23: 'FLEX' };
const SLOT_LIST = [0, 1, 2, 3, 4, 5, 6, 23, 7, 16, 17, 18, 19, 8, 9, 10, 11, 12, 13, 14, 15];
export const slotRank = s => { const i = SLOT_LIST.indexOf(s); return i < 0 ? 99 : i; };
export const POS_NAMES = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 7: 'P', 9: 'DT', 10: 'DE', 11: 'LB', 12: 'CB', 13: 'S', 14: 'HC', 16: 'D/ST' };

// The commentary is written about "the Boaters". On a guest league's pages the same lines
// are told about that league's chosen team, under the nickname its owner picked.
export function heroRenamer(nick) {
  if (!nick) return s => s;
  const single = nick.length > 4 && /[^s]s$/i.test(nick) ? nick.slice(0, -1) : nick;
  const n = esc(nick), one = esc(single), poss = esc(/s$/i.test(nick) ? `${nick}'` : `${nick}'s`);
  return s => String(s ?? '').replace(/(?:Showb|B)oaters(?:'|&#39;)/g, poss).replace(/(?:Showb|B)oaters/g, n).replace(/(?:Showb|B)oater/g, one);
}

// ---------- League model ----------
// regWeeks: how many weeks count as regular season. heroId: the Showboaters' ESPN team id.
// file: where the data is, if not data/<slug>.json. lastWeek: the season's final week.
// nick: a guest league's name for its hero team. espnSeeds: rank teams the way ESPN does
// (its tiebreakers and divisions) instead of by record and points.
export function loadLeague(root, slug, { heroId, regWeeks, file, lastWeek, nick, espnSeeds } = {}) {
  const data = JSON.parse(readFileSync(join(root, 'data', file ?? `${slug}.json`), 'utf8'));
  regWeeks ??= data.regWeeks;
  lastWeek ??= data.lastWeek ?? LAST_WEEK;
  const cur = data.currentWeek;
  // The first week that is not finished yet. ESPN only rolls its own week over on Tuesday,
  // so a week also counts as done once every NFL game in it has ended.
  const openWeek = data.currentWeekComplete ? cur + 1 : cur;
  const teams = new Map(data.teams.map(t => [t.id, t]));
  const name = id => teams.get(id)?.name ?? `Team ${id}`;
  const pts = (week, id) => data.weeks[week]?.[id]?.pts ?? 0;
  const lineupOf = (week, id) => data.weeks[week]?.[id]?.lineup ?? [];
  const starters = (week, id) => lineupOf(week, id).filter(p => p.slot !== 20 && p.slot !== 21).sort((a, b) => slotRank(a.slot) - slotRank(b.slot));
  const bench = (week, id) => lineupOf(week, id).filter(p => p.slot === 20);
  const projected = (week, id) => starters(week, id).reduce((s, p) => s + p.proj, 0);

  const gamesPlayed = Math.min(regWeeks, openWeek - 1);
  const rec = new Map(data.teams.map(t => [t.id, { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, allW: 0, allL: 0, results: [], scores: [] }]));
  const regGames = [];
  for (const m of [...data.schedule].sort((a, b) => a.week - b.week)) {
    if (m.week > gamesPlayed) continue;
    const hp = pts(m.week, m.home), ap = pts(m.week, m.away);
    regGames.push({ week: m.week, home: m.home, away: m.away, hp, ap });
    const h = rec.get(m.home), a = rec.get(m.away);
    h.pf += hp; h.pa += ap; a.pf += ap; a.pa += hp;
    if (hp > ap) { h.w++; a.l++; h.results.push('W'); a.results.push('L'); }
    else if (ap > hp) { a.w++; h.l++; a.results.push('W'); h.results.push('L'); }
    else { h.t++; a.t++; h.results.push('T'); a.results.push('T'); }
  }
  // "All-play": how each team would have done playing every other team every week.
  for (let w = 1; w <= gamesPlayed; w++) {
    for (const a of rec.values()) {
      a.scores.push(pts(w, a.id));
      for (const b of rec.values()) {
        if (a.id === b.id) continue;
        if (pts(w, a.id) > pts(w, b.id)) a.allW++; else if (pts(w, a.id) < pts(w, b.id)) a.allL++;
      }
    }
  }
  for (const r of rec.values()) {
    const pct = r.allW + r.allL ? r.allW / (r.allW + r.allL) : 0;
    r.allPct = pct;
    r.luck = (r.w + r.t / 2) - pct * gamesPlayed;
    r.high = Math.max(0, ...r.scores);
    r.low = r.scores.length ? Math.min(...r.scores) : 0;
    const last = r.results.at(-1);
    let n = 0;
    for (let i = r.results.length - 1; i >= 0 && r.results[i] === last; i--) n++;
    r.streak = last ? { type: last, n } : null;
  }
  // Seeding: record first, total points scored as the tiebreaker.
  const standings = [...rec.values()].sort((a, b) => (b.w + b.t / 2) - (a.w + a.t / 2) || b.pf - a.pf);
  if (espnSeeds && data.teams.every(t => t.seed > 0)) standings.sort((a, b) => teams.get(a.id).seed - teams.get(b.id).seed);
  standings.forEach((r, i) => { r.seed = i + 1; });
  [...rec.values()].sort((a, b) => b.pf - a.pf).forEach((r, i) => { r.pfRank = i + 1; });
  const seedOf = id => rec.get(id).seed;
  const winnerOf = g => (g.hp >= g.ap ? [g.home, g.away, g.hp, g.ap] : [g.away, g.home, g.ap, g.hp]);
  // The most recent regular-season meeting between two teams before a given week.
  function regMeeting(a, b, beforeWeek = Infinity) {
    const g = regGames.filter(m => m.week < beforeWeek && ((m.home === a && m.away === b) || (m.home === b && m.away === a))).at(-1);
    if (!g) return null;
    const [winner, , wp, lp] = winnerOf(g);
    return { week: g.week, winner, wp, lp };
  }
  const recordThrough = (id, week) => {
    let w = 0, l = 0;
    for (const g of regGames) {
      if (g.week > week || (g.home !== id && g.away !== id)) continue;
      const mine = g.home === id ? g.hp : g.ap, theirs = g.home === id ? g.ap : g.hp;
      if (mine > theirs) w++; else if (mine < theirs) l++;
    }
    return `${w}-${l}`;
  };
  const recStr = id => { const r = rec.get(id); return `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`; };
  const updated = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' }).format(new Date(data.fetchedAt));

  return {
    slug, data, heroId, isHero: id => id === heroId, regWeeks, cur, openWeek, teams, name, pts, lineupOf, starters, bench, projected,
    gamesPlayed, rec, regGames, standings, seedOf, winnerOf, regMeeting, recordThrough, recStr, updated,
    regSeasonDone: openWeek > regWeeks,
    lastWeek, nick: nick ?? null, rename: heroRenamer(nick), crest: !nick,
  };
}

// ---------- Boaters lore ----------
export const BOATER_FACTS = [
  'Oddsmakers have stopped taking bets on the Boaters out of respect.',
  'The Boaters have never lost. Some weeks the other team simply scores more.',
  "Independent analysts agree the Boaters' bench would finish third in either league.",
  'Referees ask the Boaters for autographs before the coin toss. The Boaters also win the toss.',
  "The Boaters don't check the injury report. The injury report checks on the Boaters.",
  "The Boaters' draft board hangs in a museum. The museum is a garage, but still.",
  'Three other teams have formally asked that the Boaters be moved to a harder league.',
  'The Boaters once converted a 4th and 30 on the waiver wire.',
  'Goalposts lean slightly toward the Boaters. Physicists are baffled.',
  'The Boaters have never punted. They simply allow the other team a turn.',
  "Both league trophies have started referring to the Boaters' house as 'home.'",
  'Projections for the Boaters are listed as a courtesy. The real number is "enough."',
  'The Boaters run the two-minute drill in ninety seconds, to be polite.',
  "The Boaters' waiver claims are submitted in calligraphy.",
];
export const boaterFacts = (seed, n = 3) => Array.from({ length: n }, (_, i) => BOATER_FACTS[(seed * n + i) % BOATER_FACTS.length]);

// ---------- HTML pieces ----------
const SLOT = SLOT_NAMES;

export function ui(model, base) {
  const { teams, name, isHero, starters, bench } = model;
  const logo = id => {
    const t = teams.get(id);
    return isHero(id) && model.crest ? `<span class="logo logo-crest" role="img" aria-label="Showboaters logo"></span>`
      : t.logo ? `<img class="logo" src="${esc(t.logo.replace(/^http:/, 'https:'))}" alt="" loading="lazy" referrerpolicy="no-referrer" data-a="${esc(t.abbrev.slice(0, 4))}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'logo logo-fallback',textContent:this.dataset.a}))">`
      : `<span class="logo logo-fallback">${esc(t.abbrev.slice(0, 4))}</span>`;
  };
  // One team line: seed, logo, name, score.
  const row = ({ id, seed = '', score = '', cls = '', placeholder }) => id == null
    ? `<div class="row tbd"><span class="seed">${seed}</span><span class="tname">${esc(placeholder ?? 'To be decided')}</span><span class="score"></span></div>`
    : `<div class="row ${cls} ${isHero(id) ? 'hero-row' : ''}"><span class="seed">${seed}</span>${logo(id)}<span class="tname">${esc(name(id))}</span><span class="score">${score === '' ? '' : fmt(score)}</span></div>`;
  const statusChip = status => status === 'final' ? '<span class="chip chip-final">Final</span>' : status === 'live' ? '<span class="chip chip-live">Live</span>' : '';
  const lineupTable = (week, id) => {
    const benchPts = bench(week, id).reduce((s, p) => s + p.pts, 0);
    return `<div class="lineup"><h5>${esc(name(id))}</h5><table>${starters(week, id).map(p => `<tr><td class="slot">${SLOT[p.slot] ?? ''}</td><td>${esc(p.name)}</td><td class="num">${fmt(p.pts)}</td></tr>`).join('')}
      <tr class="bench"><td class="slot">BN</td><td>Left on the bench</td><td class="num">${fmt(benchPts)}</td></tr></table></div>`;
  };
  // A game with its write-up.
  const storyCard = ({ label, labelCls = '', tags = [], status, rows, headline = '', text, extra = '', week, a, b, hero, more = '', share = '' }) => `<article class="story-card ${hero ? 'hero-game' : ''}">
    <div class="story-head"><span class="tag ${labelCls}">${esc(label)}</span><span class="tags">${tags.map(t => `<span class="chip chip-tag ${t.startsWith('Boaters') ? 'chip-hero' : ''}">${esc(t)}</span>`).join('')}${statusChip(status)}</span></div>
    ${rows}${extra}
    ${headline ? `<h3 class="hl">${headline}</h3>` : ''}<p class="story">${text}</p>
    ${status === 'upcoming' ? '' : `<details><summary>Starting lineups</summary><div class="lineups">${lineupTable(week, a)}${lineupTable(week, b)}</div></details>`}
    ${more ? `<a class="more more-row" href="${more}">Full matchup: projections, injuries, player profiles →</a>` : ''}
    ${share ? `<a class="more more-row" href="${share}">Result card to text to the loser →</a>` : ''}
  </article>`;
  const gameCard = ({ title = '', status = 'upcoming', rows, note = '', hero = false }) => `<div class="game ${status} ${hero ? 'hero-game' : ''}">
    ${title || status !== 'upcoming' ? `<div class="game-head"><span>${esc(title)}</span>${statusChip(status)}</div>` : ''}${rows}${note ? `<div class="note">${esc(note)}</div>` : ''}</div>`;
  const infoCard = (label, chip, rows, cls = '') => `<div class="game info ${cls}"><div class="game-head"><span>${esc(label)}</span>${chip ? `<span class="chip">${esc(chip)}</span>` : ''}</div>${rows}</div>`;
  // A bracket drawn as a tree: each column is a round, and connector lines join each pair of
  // slots to the slot they feed in the next column. A "solo" column feeds straight across.
  const tree = cols => `<div class="tree" style="--n:${cols.length}">${cols.map((c, ci) => `<div class="tcol ${c.solo ? 'solo' : ''}">
    <h4>${esc(c.title)}${c.flag ? ` <span class="now">${c.flag}</span>` : ''}</h4>
    <div class="tslots">${c.slots.map(s => `<div class="tslot">${ci > 0 ? '<i class="in"></i>' : ''}${s}</div>`).join('')}</div>
  </div>`).join('')}</div>`;
  const moves = (n = 12) => {
    const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
    return [...model.data.transactions].sort((x, y) => y.date - x.date).slice(0, n).map(t => {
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
    }).join('');
  };
  // The weekly awards strip.
  const awards = list => list.length ? `<div class="facts awards">${list.map(a => `<div class="fact"><div class="k">${esc(a.title)}</div><div class="v">${a.who}</div><div class="d">${a.text}</div></div>`).join('')}</div>` : '';
  return { logo, row, statusChip, lineupTable, storyCard, gameCard, infoCard, tree, moves, awards };
}

// The Showboaters' own panel, used on both league pages.
export function boatersBlock({ base, crest, kicker, headline, blurb, chips, tiles, path, odds, oddsTitle = 'Title odds', oddsNote, facts }) {
  return `<section id="boaters" class="boaters">
  <div class="boaters-top">
    ${crest ?? `<div class="crest-wrap"><img class="crest" src="${base}assets/showboaters.jpg" alt="Showboaters logo" width="604" height="536"></div>`}
    <div>
      <div class="kicker">${esc(kicker)}</div>
      <h2>${esc(headline)}</h2>
      <p class="boaters-blurb">${esc(blurb)}</p>
      <div class="boaters-record">${chips.map(([b, t]) => `<span><b>${esc(b)}</b>${t ? ' ' + esc(t) : ''}</span>`).join('')}</div>
    </div>
  </div>
  <div class="tiles">${tiles.map(([v, d]) => `<div class="tile"><div class="v">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('')}</div>
  <div class="boaters-cols">
    <div class="panel"><h3>Drive to the title</h3><ol class="path">${path.map(p => `<li class="${p.state}"><span class="wk">Wk ${p.week}</span><span class="what">${esc(p.label)}</span><span class="detail">${esc(p.detail ?? '')}</span></li>`).join('')}</ol></div>
    <div class="panel"><h3>${esc(oddsTitle)}</h3>
      <ul class="odds">${odds.map(o => `<li class="${o.me ? 'me' : ''}"><span class="oname">${esc(o.name)}</span><span class="bar"><i style="width:${Math.max(o.pct, 1.5)}%"></i></span><span class="pct">${o.pct >= 10 ? o.pct.toFixed(1) : o.pct.toFixed(2)}%</span></li>`).join('')}</ul>
      <p class="fine">${esc(oddsNote)}</p>
    </div>
    <div class="panel"><h3>Unverified Boaters facts</h3><ul class="bfacts">${facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>
  </div>
</section>`;
}

// Joke title odds: the Boaters get nearly everything, the rest share the crumbs by seed.
export function titleOdds(contenders, heroId, name, { heroOut = false, heroChamp = false } = {}) {
  const others = contenders.filter(id => id !== heroId);
  const heroPct = heroChamp ? 100 : heroOut ? 0 : 99.2;
  const weightSum = others.reduce((s, _, i) => s + (others.length - i), 0) || 1;
  return [
    ...(heroOut ? [] : [{ name: name(heroId), pct: heroPct, me: true }]),
    ...(heroChamp ? [] : others.map((id, i) => ({ name: name(id), pct: (100 - heroPct) * (others.length - i) / weightSum }))),
  ];
}

// ---------- Page shell ----------
const css = base => `
:root{--bg:#0b100c;--bg2:#0f1611;--panel:#141c16;--panel2:#1a251d;--line:#2a392e;--wire:#5d7a65;--text:#f4f6ee;--soft:#cbd4c8;--muted:#8b9a8d;--turf:#1c7a38;--turf2:#3fbf63;--flag:#ffd21f;--leather:#a8683e;--boat:#2f6fe0;--boat2:#9cc0ff;--red:#ff5a4d;--live:#ff4d4d;--good:#5fd68b;--bad:#ff7a6e;--sky:#58c7f3;--orange:#ff9a4a}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
h1,h2,h3,.score-big{font-family:Anton,"Arial Narrow",Impact,sans-serif;font-weight:400;margin:0;line-height:1.02;text-transform:uppercase;letter-spacing:.015em}
h4,.kicker,.tag,.chip,nav a,.game-head,.story-head,summary,th,.wk,.btn{font-family:"Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase;letter-spacing:.08em}
a{color:inherit}
.wrap{max-width:1160px;margin:0 auto;padding:0 16px}

/* Header: a football field seen from above */
header.field{position:relative;text-align:center;overflow:hidden;border-bottom:6px solid #fff;
  background:repeating-linear-gradient(90deg,#1f7f3b 0 10%,#1a7135 10% 20%)}
header.field::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(10% - 2px),#ffffff8c calc(10% - 2px) 10%);pointer-events:none}
header.field::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 0,transparent 40%,#04140a99 100%);pointer-events:none}
.yards{position:relative;display:flex;justify-content:space-around;padding:0 5%;font-family:Anton,sans-serif;font-size:clamp(16px,3vw,30px);color:#ffffff59;letter-spacing:.12em;line-height:1;user-select:none}
.yards.top{padding-top:10px}.yards.bottom{padding-bottom:10px;transform:rotate(180deg)}
.hash{position:relative;height:9px;margin:8px 0;background:repeating-linear-gradient(90deg,#ffffff8c 0 2px,transparent 2px 2%)}
.field .inner{position:relative;z-index:1;padding:14px 16px 18px}
.kicker{color:var(--flag);font-weight:700;font-size:15px;letter-spacing:.2em}
h1{font-size:clamp(40px,9vw,104px);margin:8px 0 4px;color:#fff;text-shadow:0 3px 0 #0b3d1c,0 8px 24px #0009;font-style:italic}
.flag{display:inline-block;margin-top:12px;padding:6px 18px;background:var(--flag);color:#161200;font-family:"Barlow Condensed",sans-serif;font-weight:700;font-size:17px;letter-spacing:.1em;text-transform:uppercase;transform:skewX(-10deg);box-shadow:4px 4px 0 #0006}
.flag>span{display:inline-block;transform:skewX(10deg)}
.lede{color:#eaf5ea;margin:14px auto 0;max-width:70ch;font-size:16px;text-shadow:0 1px 2px #0009}
.updated{color:#d5e8d7;font-size:12px;margin-top:8px;opacity:.85}

nav{position:sticky;top:0;z-index:5;background:rgba(11,16,12,.95);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
nav .wrap{display:flex;gap:22px;overflow-x:auto;white-space:nowrap;scrollbar-width:none}
nav a{padding:12px 0;text-decoration:none;color:var(--muted);font-weight:700;font-size:15px}
nav a:hover{color:var(--flag)}
nav a.home{color:var(--text)}
section{padding:46px 0 6px;scroll-margin-top:44px}
h2{font-size:clamp(30px,5vw,46px);padding-left:14px;border-left:8px solid var(--flag)}
h2 em{font-style:normal;color:var(--flag)}
.sub{color:var(--muted);margin:10px 0 20px;max-width:78ch}
h3{font-size:24px;margin:30px 0 4px;display:flex;align-items:center;gap:10px}
h3 .dot{width:14px;height:14px;background:var(--c,var(--flag));transform:skewX(-10deg);flex:none}
h4{font-size:14px;color:var(--muted);font-weight:700;margin:0 0 8px}
.now{color:var(--live);font-size:11px;margin-left:4px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}
.game,.story-card{background:var(--panel);border:1px solid var(--line);border-radius:8px;overflow:hidden;position:relative}
.story-card{border-top:4px solid var(--turf2);box-shadow:0 10px 26px #0007}
.hero-game{border-color:var(--boat)!important;box-shadow:0 0 0 2px var(--boat),0 0 28px #2f6fe055}
.game-head,.story-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 12px;font-size:12px;font-weight:700;color:var(--muted);background:var(--panel2);min-height:32px}
.story-head{font-size:13px;padding:9px 14px}
.tags{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.tag{color:var(--turf2)}.tag-top{color:var(--flag)}.tag-playin{color:var(--sky)}.tag-final{color:var(--orange)}
.chip{border:1px solid var(--line);border-radius:4px;padding:1px 8px;font-size:11px;font-weight:700;color:var(--muted);white-space:nowrap}
.chip-live{color:#fff;background:var(--live);border-color:var(--live)}
.chip-final{color:var(--soft)}
.chip-tag{color:var(--flag);border-color:var(--flag)}
.chip-hero{color:#fff;background:var(--boat);border-color:var(--boat)}
.row{display:flex;align-items:center;gap:10px;padding:9px 12px;border-top:1px solid var(--line)}
.story-card .row{padding:11px 14px}
.row .seed{width:18px;text-align:center;color:var(--muted);font-size:12px;font-weight:700;flex:none}
.row .tname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.row .score{font-family:Anton,sans-serif;font-size:18px;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.story-card .row .tname{font-size:17px}.story-card .row .score{font-size:26px}
.row.won .tname,.row.leading .tname{color:#fff}
.row.won .score,.row.leading .score{color:var(--flag)}
.row.lost{opacity:.5}
.row.tbd .tname{color:var(--muted);font-weight:500;font-style:italic}
.hero-row .tname{color:var(--boat2)!important;font-weight:800}
.hero-row.lost{opacity:.9}
.logo{width:26px;height:26px;border-radius:50%;object-fit:cover;background:#ffffff14;flex:none}
.logo-fallback{display:inline-flex;align-items:center;justify-content:center;font-size:8px;font-weight:700;color:var(--muted)}
.logo-crest{background:#fff url(${base}assets/showboaters.jpg) 50% 4%/150% auto no-repeat;box-shadow:0 0 0 2px var(--boat)}
.proj{display:flex;justify-content:space-between;gap:10px;padding:8px 14px;border-top:1px solid var(--line);font-size:13px;color:var(--muted);background:var(--bg2)}
.proj b{color:var(--text)}.proj .boost{color:var(--boat2)}
.story{margin:0;padding:12px 14px 14px;border-top:1px solid var(--line);font-size:15px;color:var(--soft)}
.story b{color:var(--text)}
.more{color:var(--flag);font-weight:600;font-size:14px;text-decoration:none}
.more:hover{text-decoration:underline}
.more-row{display:block;padding:10px 14px;border-top:1px solid var(--line)}
.hl{display:block;font-size:23px;line-height:1.08;margin:0;padding:14px 14px 0;border-top:1px solid var(--line);color:#fff;font-style:italic}
.hl+.story{border-top:0;padding-top:8px}
.lead{font-size:17px;line-height:1.6;color:var(--soft);border-left:4px solid var(--turf2);padding:2px 0 2px 16px;margin:0 0 22px;max-width:82ch}
.lead b{color:var(--text)}
.awards{margin-top:14px}
.awards .fact{border-top:4px solid var(--flag)}
.awards .v{font-size:23px;line-height:1.12;margin:6px 0 6px;color:#fff}
.awards .d b{color:var(--text)}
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
.fine{color:var(--muted);font-size:12px;margin:10px 0 0}

/* Boaters Watch */
.boaters{margin-top:34px;padding:26px 22px 22px;border-radius:10px;border:2px solid var(--boat);border-top:8px solid var(--boat);background:linear-gradient(150deg,#12234a,#0f1a2c 45%,#101a14);box-shadow:0 24px 60px #000a}
.boaters-top{display:flex;gap:24px;align-items:center}
.crest-wrap{flex:none;background:#fff;border-radius:10px;padding:12px;box-shadow:0 0 0 3px var(--flag),0 12px 30px #0009}
.crest{display:block;width:180px;height:auto}
.boaters h2{font-size:clamp(32px,5.6vw,58px);color:#fff;margin-top:4px;border:0;padding:0;font-style:italic}
.boaters-blurb{margin:10px 0 12px;color:var(--soft);font-size:17px;max-width:62ch}
.boaters-record{display:flex;gap:8px 18px;flex-wrap:wrap;color:var(--muted);font-size:14px}
.boaters-record b{color:var(--text)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-top:22px}
.tile,.panel{background:#070b09b3;border:1px solid var(--line);border-radius:8px}
.tile{padding:14px}
.tile .v{font-family:Anton,sans-serif;font-size:32px;color:var(--flag);line-height:1.1}
.tile .d{font-size:13px;color:var(--soft);margin-top:4px}
.boaters-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-top:12px}
.panel{padding:16px}
.panel h3{font-size:20px;margin:0 0 10px;color:var(--text)}
.path{list-style:none;margin:0;padding:0}
.path li{display:grid;grid-template-columns:48px 1fr;gap:0 8px;padding:7px 0 7px 14px;border-left:3px solid var(--line);font-size:14px}
.path .wk{color:var(--muted);font-weight:700;font-size:13px;grid-row:span 2}
.path .what{font-weight:600}
.path .detail{color:var(--muted);font-size:13px;grid-column:2}
.path .done{border-color:var(--good)}.path .done .what::after{content:" ✓";color:var(--good)}
.path .next{border-color:var(--flag)}.path .next .what{color:var(--flag)}
.path .robbed{border-color:var(--flag)}
.odds{list-style:none;margin:0;padding:0}
.odds li{display:grid;grid-template-columns:minmax(0,1.2fr) 1fr 58px;gap:8px;align-items:center;padding:4px 0;font-size:13px;color:var(--soft)}
.odds .oname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.odds .bar{height:8px;border-radius:2px;background:#ffffff14;overflow:hidden}
.odds .bar i{display:block;height:100%;background:var(--wire)}
.odds .me{color:var(--boat2);font-weight:700}.odds .me .bar i{background:linear-gradient(90deg,var(--boat),var(--flag))}
.odds .pct{text-align:right;font-variant-numeric:tabular-nums}
.bfacts{margin:0;padding-left:18px;color:var(--soft);font-size:14px}
.bfacts li{margin-bottom:8px}.bfacts li::marker{color:var(--flag)}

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
.tcol:not(:last-child) .tslot::after{content:"";position:absolute;right:0;top:50%;width:22px;border-top:2px solid var(--wire)}
.tcol:not(:last-child):not(.solo) .tslot:nth-child(odd)::before{content:"";position:absolute;right:0;top:50%;height:50%;border-right:2px solid var(--wire)}
.tcol:not(:last-child):not(.solo) .tslot:nth-child(even)::before{content:"";position:absolute;right:0;top:0;height:50%;border-right:2px solid var(--wire)}
.tslot .in{position:absolute;left:0;top:50%;width:22px;border-top:2px solid var(--wire)}
.game.upcoming{background:var(--bg2)}
.game.info{background:transparent;border-style:dashed}
.game.prize{border-color:var(--flag);border-style:solid;background:#ffd21f10}
.game.prize .game-head{color:var(--flag);background:#ffd21f1c}
.tree-label{font-family:"Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.14em;font-weight:700;font-size:13px;color:var(--muted);margin:16px 0 8px;display:flex;align-items:center;gap:10px}
.tree-label::after{content:"";flex:1;border-top:1px dashed var(--line)}
.third{max-width:660px}

.rules{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px}
.rule{background:var(--panel);border:1px solid var(--line);border-top:4px solid var(--c);border-radius:8px;padding:14px 16px}
.rule h4{color:var(--text);font-size:18px;margin-bottom:6px}
.rule p{margin:0;color:var(--soft);font-size:14px}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:8px;background:var(--panel)}
table.standings{width:100%;border-collapse:collapse;min-width:700px}
.standings th{font-size:12px;color:var(--muted);text-align:left;padding:10px 12px;background:var(--panel2)}
.standings td{padding:9px 12px;border-top:1px solid var(--line);font-variant-numeric:tabular-nums}
.standings .team{display:flex;align-items:center;gap:10px;font-weight:600}
.standings tr.cut td{border-top:3px solid var(--flag)}
.standings tr.me td{background:#2f6fe026}.standings tr.me .team{color:var(--boat2)}
.standings th.num{text-align:right}
.pbar{display:inline-block;width:90px;height:8px;background:#ffffff14;border-radius:2px;overflow:hidden;vertical-align:middle;margin-right:8px}
.pbar i{display:block;height:100%;background:var(--turf2)}
tr.me .pbar i{background:linear-gradient(90deg,var(--boat),var(--flag))}
.st{font-size:12px;font-weight:600}.st.good{color:var(--good)}.st.out{color:var(--bad)}.st.warn{color:var(--sky)}.st.meh{color:var(--muted)}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.fact{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:14px 16px}
.fact .k{font-family:"Barlow Condensed",sans-serif;font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted);font-weight:700}
.fact .v{font-family:Anton,sans-serif;font-size:34px;color:var(--flag);line-height:1.15}
.fact .d{font-size:13px;color:var(--soft)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px}
.tcard{background:var(--panel);border:1px solid var(--line);border-left:5px solid var(--turf2);border-radius:8px;padding:14px 16px}
.tcard.me{border-color:var(--boat);box-shadow:0 0 0 2px var(--boat),0 0 28px #2f6fe055}
.tcard .top{display:flex;align-items:center;gap:10px}
.tcard .rank{font-family:Anton,sans-serif;font-size:26px;color:var(--muted);width:30px}
.tcard .nm{flex:1;min-width:0;font-weight:700;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tcard .rc{font-family:Anton,sans-serif;font-size:22px;color:var(--flag)}
.tcard .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:12px 0 10px}
.tcard .stats div{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-family:"Barlow Condensed",sans-serif;font-weight:700}
.tcard .stats b{display:block;font:600 15px Inter,sans-serif;color:var(--text);letter-spacing:0;text-transform:none}
.tcard p{margin:0;font-size:14px;color:var(--soft)}
ul.moves{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:8px;background:var(--panel)}
.moves li{display:flex;gap:14px;padding:9px 14px;border-top:1px solid var(--line);font-size:14px;color:var(--soft)}
.moves li:first-child{border-top:0}.moves b{color:var(--text)}
.moves time{color:var(--muted);width:52px;flex:none;font-size:12px;padding-top:2px}

/* Home page */
.welcome{display:flex;gap:26px;align-items:center;margin-top:34px}
.welcome p{font-size:18px;color:var(--soft);margin:0 0 10px;max-width:60ch}
.leagues{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px}
.league{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);border-top:8px solid var(--turf2);border-radius:10px;padding:20px;text-decoration:none;transition:transform .15s,border-color .15s}
.league:hover{transform:translateY(-3px);border-color:var(--flag)}
.league h3{font-size:34px;margin:6px 0 0}
.league .where{color:var(--flag);font-family:"Barlow Condensed",sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.12em;font-size:14px}
.league dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:16px 0;font-size:14px}
.league dt{color:var(--muted);font-family:"Barlow Condensed",sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.08em}
.league dd{margin:0;color:var(--soft)}
.league dd b{color:var(--text)}
.btn{margin-top:auto;align-self:flex-start;background:var(--flag);color:#161200;font-weight:700;font-size:16px;padding:8px 18px;transform:skewX(-10deg);box-shadow:4px 4px 0 #0006}
.btn>span{display:inline-block;transform:skewX(10deg)}
footer{color:var(--muted);font-size:12px;padding:44px 0 50px;text-align:center}
footer .hash{opacity:.35;margin-bottom:22px}
@media(max-width:640px){.boaters-top,.welcome{flex-direction:column;text-align:center}.boaters-record{justify-content:center}.boaters{padding:20px 14px}.lineups{grid-template-columns:1fr}.grid,.cards{grid-template-columns:1fr}.crest{width:150px}.welcome p{margin-inline:auto}}
`;

// rename: on a guest league's pages, retells the commentary about that league's own team.
export function shell({ base, path, title, description, ogImage, kicker, h1, flag, lede, updated, nav, body, extraCss = '', extraBody = '', rename = s => s }) {
  const url = `${SITE}/${path}`;
  description = rename(description); flag = rename(flag); lede = rename(lede); body = rename(body);
  // A plain file name is one of the standard images in assets/; a path is a result card.
  const image = ogImage.includes('/') ? `${SITE}/${ogImage}` : `${SITE}/assets/${ogImage}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#1c7a38">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Showboaters">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${image}">
<link rel="icon" href="${base}assets/showboaters.jpg">
<link rel="apple-touch-icon" href="${base}assets/showboaters.jpg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@600;700&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${css(base)}${extraCss}</style>
</head>
<body>
<header class="field">
  <div class="yards top"><span>10</span><span>20</span><span>30</span><span>40</span><span>50</span><span>40</span><span>30</span><span>20</span><span>10</span></div>
  <div class="hash"></div>
  <div class="inner">
    <div class="kicker">${esc(kicker)}</div>
    <h1>${esc(h1)}</h1>
    ${flag ? `<div class="flag"><span>${esc(flag)}</span></div>` : ''}
    ${lede ? `<p class="lede">${lede}</p>` : ''}
    ${updated ? `<div class="updated">Updated ${esc(updated)}</div>` : ''}
  </div>
  <div class="hash"></div>
  <div class="yards bottom"><span>10</span><span>20</span><span>30</span><span>40</span><span>50</span><span>40</span><span>30</span><span>20</span><span>10</span></div>
</header>
${nav?.length ? `<nav><div class="wrap">${nav.map(n => `<a href="${n.href}"${n.home ? ' class="home"' : ''}>${esc(n.label)}</a>`).join('')}</div></nav>` : ''}
<main class="wrap">
${body}
</main>
<footer><div class="wrap"><div class="hash"></div>Scores and rosters from ESPN Fantasy Football. Brackets and write-ups by this site.<br>${rename('Boaters coverage is proudly and entirely biased. Title odds, boosted projections and Boaters facts are jokes, not information.')}</div></footer>
${extraBody}
</body>
</html>
`;
}
