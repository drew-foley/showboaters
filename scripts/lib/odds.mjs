// The sportsbook: a point spread, moneyline and total for every game, the way a bookmaker
// would post them, at three moments:
//   opening line   the first time ESPN shows the week's lineups
//   kickoff line   as things stood at the week's first NFL kickoff; frozen from then on
//   live line      right now: points already scored plus projections for whoever is left
//
// A static site has no memory, so the frozen lines are kept in data/lines.json, and the
// copy published on the site is what the next update reads back (see fetch.mjs). If that
// copy is ever missing, a kickoff line is rebuilt from the kickoff projections of the
// lineup as it stands, and marked as rebuilt.
//
// Managers can change their lineups after a matchup starts (any player whose NFL game has
// not kicked off). The kickoff line never moves; the live line follows the lineup as set,
// and the board names every player swapped in or out since kickoff.
import { esc, fmt } from './core.mjs';
import { outlook, phi, playerMean } from './analysis.mjs';

// ---------- Pricing ----------
const VIG = 1.045; // the book's cut: both sides of an even game are priced at -110
function american(p) {
  const q = Math.min(0.99, Math.max(0.01, p * VIG));
  const raw = q >= 0.5 ? -100 * q / (1 - q) : 100 * (1 - q) / q;
  const mag = Math.abs(raw);
  const step = mag < 200 ? 5 : mag < 500 ? 10 : mag < 1000 ? 25 : mag < 3000 ? 100 : 500;
  const v = Math.max(100, Math.round(mag / step) * step);
  return raw < 0 && v > 100 ? -v : v;
}
// snap: { ma, mb, sd } - each side's expected final score and the spread of the margin.
export function price(snap) {
  const diff = snap.ma - snap.mb;
  const p = snap.sd < 0.01 ? (diff > 0 ? 1 : diff < 0 ? 0 : 0.5) : phi(diff / snap.sd);
  const spread = Math.round(Math.abs(diff) * 2) / 2;
  return { p, spread, fav: spread === 0 ? null : diff > 0 ? 'a' : 'b', total: Math.round((snap.ma + snap.mb) * 2) / 2, mlA: american(p), mlB: american(1 - p) };
}
const ml = v => (v > 0 ? `+${v}` : `−${-v}`);
const half = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));
// How a line did against the final score.
export function gradeLine(pr, aPts, bPts) {
  const winner = aPts >= bPts ? 'a' : 'b';
  const favMargin = pr.fav === 'b' ? bPts - aPts : aPts - bPts;
  const ats = pr.fav == null ? winner : favMargin > pr.spread ? pr.fav : favMargin < pr.spread ? (pr.fav === 'a' ? 'b' : 'a') : 'push';
  const sum = aPts + bPts;
  return { winner, ats, ou: sum > pr.total ? 'over' : sum < pr.total ? 'under' : 'push', winnerMl: winner === 'a' ? pr.mlA : pr.mlB, upset: pr.fav != null && winner !== pr.fav };
}

export const ODDS_CSS = `
.bk{border-top:1px solid var(--line);background:var(--bg2);padding:10px 14px 12px}
.bk-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:10px 18px}
.bk-h{display:flex;justify-content:space-between;gap:8px;align-items:baseline;font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--flag);margin-bottom:4px}
.bk-h span+span{color:var(--muted);font-size:11px;letter-spacing:.06em;text-align:right}
.bk table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px}
.bk th{font:700 10px "Barlow Condensed",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);text-align:right;padding:2px 0 2px 6px;width:60px}
.bk th:first-child{width:auto}
.bk td{padding:4px 0 4px 6px;border-top:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums;font-weight:600;color:var(--text);white-space:nowrap}
.bk td.t{text-align:left;padding-left:0;font-weight:600;color:var(--soft);overflow:hidden;text-overflow:ellipsis}
.bk td.t.me{color:var(--boat2)}
.bk td.fav{color:var(--flag)}
.bk-off{border-top:1px solid var(--line);padding:8px 0 2px;font-size:13px;color:var(--muted)}
.bk-notes{margin:8px 0 0;padding:0;list-style:none;font-size:12.5px;color:var(--soft)}
.bk-notes li{padding:3px 0 3px 12px;border-left:2px solid var(--line);margin-top:4px}
.bk-notes li.mv{border-color:var(--flag)}
.bk-notes li.sw{border-color:var(--orange)}
.bk-notes li.hero{border-color:var(--boat)}
.bk-notes b{color:var(--text)}
.bk-warn{margin:8px 0 0;font-size:11.5px;color:var(--muted)}
`;

// ---------- The book for one league ----------
// store: this league's saved lines, { gameId: { a, b, week, open, kick, frozen } }. It is
// read from the last published copy and updated in place as lines open and lock.
export function createBook(m, { nfl = {}, store = {} } = {}) {
  const { data, name, isHero, heroId: HERO, openWeek } = m;
  const now = Date.parse(data.fetchedAt);
  const when = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  const at = t => `${when.format(new Date(t))} ET`;
  const firstKick = week => { const dates = Object.values(nfl.games?.[week] ?? {}).map(g => g.date).filter(Boolean); return dates.length ? Math.min(...dates) : null; };
  // Old weeks only need their numbers, not the lineups behind them.
  for (const rec of Object.values(store)) if (rec.week < openWeek - 1) for (const k of ['open', 'kick']) if (rec[k]) delete rec[k].starters;

  function snapshot(g, pregame) {
    const a = outlook(m, nfl, g.week, g.aTeam, { pregame }), b = outlook(m, nfl, g.week, g.bTeam, { pregame });
    if (!a || !b || a.mean + b.mean < 20) return null;
    const snap = { at: data.fetchedAt, ma: Math.round(a.mean * 100) / 100, mb: Math.round(b.mean * 100) / 100, sd: Math.round(Math.sqrt(a.variance + b.variance) * 100) / 100 };
    if (pregame) snap.starters = { a: a.starters.map(([id, n, proj, pos]) => [id, n, proj, pos]), b: b.starters.map(([id, n, proj, pos]) => [id, n, proj, pos]) };
    else Object.assign(snap, { left: a.left + b.left, openA: a.open, openB: b.open });
    return snap;
  }

  const cache = new Map();
  // Everything the board needs for one game, or null when there is no line yet.
  function line(g) {
    if (cache.has(g.id)) return cache.get(g.id);
    const out = build(g);
    cache.set(g.id, out);
    return out;
  }
  function build(g) {
    if (g.aTeam == null || g.bTeam == null) return null;
    const kickoff = firstKick(g.week);
    let rec = store[g.id];
    if (rec && (rec.a !== g.aTeam || rec.b !== g.bTeam || rec.week !== g.week)) { delete store[g.id]; rec = undefined; }
    const pre = snapshot(g, true);

    if (g.status === 'final') {
      const kick = rec?.kick ?? (pre ? { ...pre, rebuilt: true } : null);
      if (!kick) return null;
      const kp = price(kick);
      return { phase: 'final', kick, kp, grade: gradeLine(kp, g.aPts, g.bPts) };
    }
    const started = kickoff != null ? now >= kickoff : g.status !== 'upcoming';
    if (!started) {
      if (!pre) return null;
      if (!rec) rec = store[g.id] = { a: g.aTeam, b: g.bTeam, week: g.week, open: pre };
      rec.kick = pre; rec.frozen = false;
      return { phase: 'pre', open: rec.open, op: price(rec.open), kick: pre, kp: price(pre), kickoff };
    }
    if (!rec?.kick) {
      if (!pre) return null;
      rec = store[g.id] = { a: g.aTeam, b: g.bTeam, week: g.week, open: null, kick: { ...pre, rebuilt: true } };
    }
    rec.frozen = true;
    const kick = rec.kick, kp = price(kick);
    const live = snapshot(g, false);
    if (!live) return { phase: 'live', kick, kp, kickoff, live: null };
    const lp = price(live);
    // Who has been swapped in or out of each lineup since the kickoff line locked.
    const changes = {};
    let shift = 0;
    for (const side of ['a', 'b']) {
      const then = kick.starters?.[side] ?? [], nowIn = pre?.starters?.[side] ?? [];
      const was = new Set(then.map(p => p[0])), is = new Set(nowIn.map(p => p[0]));
      const ins = kick.rebuilt ? [] : nowIn.filter(p => !was.has(p[0])), outs = kick.rebuilt ? [] : then.filter(p => !is.has(p[0]));
      const worth = list => list.reduce((s, [, , proj, pos]) => s + playerMean({ proj, pos }), 0);
      const delta = worth(ins) - worth(outs);
      changes[side] = { ins, outs, delta };
      shift += side === 'a' ? delta : -delta;
    }
    const move = (live.ma - live.mb) - (kick.ma - kick.mb);
    return { phase: 'live', kick, kp, live, lp, kickoff, changes, shift, move, off: live.left === 0 || lp.p > 0.985 || lp.p < 0.015 };
  }

  // ---------- The board ----------
  function table(g, pr) {
    const row = side => {
      const id = side === 'a' ? g.aTeam : g.bTeam, fav = pr.fav === side;
      const sp = pr.fav == null ? 'PK' : fav ? `−${half(pr.spread)}` : `+${half(pr.spread)}`;
      return `<tr><td class="t ${isHero(id) ? 'me' : ''}">${esc(name(id))}</td><td class="${fav ? 'fav' : ''}">${sp}</td><td class="${fav ? 'fav' : ''}">${ml(side === 'a' ? pr.mlA : pr.mlB)}</td><td>${side === 'a' ? 'O' : 'U'} ${half(pr.total)}</td></tr>`;
    };
    return `<table><thead><tr><th></th><th>Spread</th><th>Money</th><th>Total</th></tr></thead><tbody>${row('a')}${row('b')}</tbody></table>`;
  }
  const board = (title, sub, inner) => `<div><div class="bk-h"><span>${esc(title)}</span><span>${esc(sub)}</span></div>${inner}</div>`;
  const same = (x, y) => x.spread === y.spread && x.fav === y.fav && x.total === y.total && x.mlA === y.mlA;
  const WARN = 'Open to manipulation: lines follow the lineups as set, and either manager can move one at any time by changing a lineup.';

  // The odds block under a game. full: include every note (the sportsbook page does).
  function block(g, { full = false } = {}) {
    const L = line(g);
    if (!L) return g.status === 'final' ? '' : `<div class="bk"><div class="bk-h"><span>The line</span><span>Not posted yet</span></div><div class="bk-off">The book opens this game when ESPN posts the week's lineups and projections, usually on Tuesday.</div></div>`;
    const hero = isHero(g.aTeam) ? 'a' : isHero(g.bTeam) ? 'b' : null;
    const opp = hero === 'a' ? g.bTeam : g.aTeam;
    const notes = [];
    let boards;
    if (L.phase === 'pre') {
      const locks = L.kickoff ? `Locks ${at(L.kickoff)}` : 'Locks at kickoff';
      boards = same(L.op, L.kp)
        ? board('Opening line', locks, table(g, L.kp))
        : board('Opening line', `Posted ${at(Date.parse(L.open.at))}`, table(g, L.op)) + board('Line now', locks, table(g, L.kp));
      const d = (L.kick.ma - L.kick.mb) - (L.open.ma - L.open.mb);
      if (Math.abs(d) >= 1) notes.push(['mv', `The line has moved <b>${half(Math.round(Math.abs(d) * 2) / 2)} points</b> toward <b>${esc(name(d > 0 ? g.aTeam : g.bTeam))}</b> since it opened.`]);
    } else if (L.phase === 'live') {
      const kickSub = L.kick.rebuilt ? 'Rebuilt from kickoff projections' : L.kickoff ? `Locked ${at(L.kickoff)}` : 'Locked at kickoff';
      const liveInner = !L.live ? '<div class="bk-off">No live line right now.</div>'
        : L.off ? `<div class="bk-off"><b style="color:var(--text)">Off the board.</b> ${L.live.left === 0 ? 'Every starter has finished.' : 'The book has seen enough and stopped taking this one.'}</div>`
        : table(g, L.lp);
      boards = board('Kickoff line', kickSub, table(g, L.kp)) + board('Live line', `As of ${at(now)}`, liveInner);
      if (L.live && !L.off) {
        const pts = Math.round(Math.abs(L.move) * 2) / 2;
        notes.push(['mv', pts < 1 ? 'The line has barely moved since kickoff.' : `The line has moved <b>${half(pts)} points</b> toward <b>${esc(name(L.move > 0 ? g.aTeam : g.bTeam))}</b> since kickoff.`]);
      }
      if (L.changes) {
        for (const side of ['a', 'b']) {
          const c = L.changes[side], id = side === 'a' ? g.aTeam : g.bTeam;
          if (!c.ins.length && !c.outs.length) continue;
          const list = l => l.map(([, n, proj]) => `${esc(n)} (proj ${fmt(proj)})`).join(', ');
          notes.push(['sw', `<b>Lineup change since kickoff:</b> ${esc(name(id))} ${c.ins.length ? `put in ${list(c.ins)}` : ''}${c.ins.length && c.outs.length ? ' and ' : ''}${c.outs.length ? `took out ${list(c.outs)}` : ''}. Worth <b>${c.delta >= 0 ? '+' : '−'}${fmt(Math.abs(c.delta))}</b> to their side of the line.`]);
        }
        if (full && L.live && !L.off && (L.live.openA || L.live.openB)) {
          notes.push(['', `Still changeable: ${[['a', L.live.openA], ['b', L.live.openB]].filter(x => x[1]).map(([s, n]) => `${esc(name(s === 'a' ? g.aTeam : g.bTeam))} has ${n} ${n === 1 ? 'starter' : 'starters'} yet to kick off`).join('; ')}. Any of them can be swapped, and the live line will move if they are.`]);
        }
        if (full && L.kick.rebuilt) notes.push(['', 'This kickoff line was rebuilt after the fact, so lineup changes made before the book opened are not shown.']);
      }
    } else {
      boards = board('Closing line', L.kick.rebuilt ? 'Rebuilt from kickoff projections' : 'Locked at kickoff', table(g, L.kp));
      const G = L.grade, w = G.winner === 'a' ? g.aTeam : g.bTeam, margin = Math.abs(g.aPts - g.bPts), total = g.aPts + g.bPts;
      const fav = L.kp.fav == null ? null : L.kp.fav === 'a' ? g.aTeam : g.bTeam;
      const atsId = G.ats === 'push' ? null : G.ats === 'a' ? g.aTeam : g.bTeam;
      const cover = fav == null ? `${esc(name(w))} won a pick 'em by ${fmt(margin)}`
        : G.ats === 'push' ? `${esc(name(fav))} won by exactly ${half(L.kp.spread)}, a push`
        : atsId === fav ? `${esc(name(fav))} won by ${fmt(margin)} and covered −${half(L.kp.spread)}`
        : G.upset ? `${esc(name(w))} won outright at ${ml(G.winnerMl)}` : `${esc(name(fav))} won by ${fmt(margin)} but did not cover −${half(L.kp.spread)}`;
      notes.push(['mv', hero && w !== HERO
        ? `<b>Result:</b> graded for ${esc(name(opp))}, under protest. The Boaters have asked to see the book's license. ${fmt(total)} total points went ${G.ou} ${half(L.kp.total)}.`
        : `<b>Result:</b> ${cover}. ${fmt(total)} total points went ${G.ou} ${half(L.kp.total)}.`]);
    }
    if (hero && L.phase !== 'final') {
      const favored = (hero === 'a' ? L.kp.p : 1 - L.kp.p) >= 0.5;
      notes.push(['hero', `${favored ? 'The book has the Boaters favored. The book is learning.' : 'The book lists the Boaters as underdogs. The book has been wrong before and is about to be again.'} Front-office line: Boaters −45.5 (−10000). The book declined to post it.`]);
    }
    const two = (boards.match(/class="bk-h"/g) ?? []).length > 1;
    return `<div class="bk"><div class="${two ? 'bk-two' : ''}">${boards}</div>
      ${notes.length ? `<ul class="bk-notes">${notes.map(([c, t]) => `<li class="${c}">${t}</li>`).join('')}</ul>` : ''}
      ${L.phase !== 'final' ? `<p class="bk-warn">${WARN}</p>` : ''}</div>`;
  }

  // A few words for the home page scoreboard, such as "Lil' Puppy −6.5 live".
  function short(g) {
    const L = line(g);
    if (!L || L.phase === 'final') return '';
    const pr = L.phase === 'live' ? (L.live && !L.off ? L.lp : null) : L.kp;
    if (!pr) return L.phase === 'live' ? 'Off the board' : '';
    return `${pr.fav == null ? "Pick 'em" : `${name(pr.fav === 'a' ? g.aTeam : g.bTeam)} −${half(pr.spread)}`}${L.phase === 'live' ? ' live' : ''}`;
  }
  return { line, block, short, at, now };
}
