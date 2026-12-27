// The numbers behind the extra pages: best-possible lineups, power rankings, win
// probability, draft value and keeper costs. Everything here is worked out from the
// league model (see core.mjs) and has no opinions; the pages add those.

// Which player positions each lineup slot accepts (ESPN's ids).
const ELIGIBLE = { 0: [1], 1: [1], 2: [2], 3: [2, 3], 4: [3], 5: [3, 4], 6: [4], 7: [1, 2, 3, 4], 8: [9], 9: [10], 10: [11], 11: [9, 10], 12: [12], 13: [13], 14: [12, 13], 15: [9, 10, 11, 12, 13], 16: [16], 17: [5], 18: [7], 19: [14], 23: [2, 3, 4] };
const FLEX = 23, FLEX_POS = new Set([2, 3, 4]);
const DEFAULT_SLOTS = { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 23: 2 };

// ---------- Best-possible lineups ----------
// The highest-scoring legal lineup a team could have started from its starters and bench.
export function bestLineup(lineup, slots = DEFAULT_SLOTS) {
  const pool = lineup.filter(p => p.slot !== 21).sort((a, b) => b.pts - a.pts);
  const taken = new Set();
  const chosen = [];
  // Fill the pickiest slots first (a quarterback slot before a flex before a superflex).
  const order = Object.entries(slots).map(([s, n]) => [Number(s), n]).filter(([s]) => ELIGIBLE[s]).sort((a, b) => ELIGIBLE[a[0]].length - ELIGIBLE[b[0]].length);
  for (const [slot, count] of order) {
    let left = count;
    for (const p of pool) {
      if (!left) break;
      if (ELIGIBLE[slot].includes(p.pos) && !taken.has(p.id)) { taken.add(p.id); chosen.push(p); left--; }
    }
  }
  return { pts: chosen.reduce((s, p) => s + p.pts, 0), ids: taken, players: chosen };
}

// One entry per team per finished week it had a game: what it scored, what it could have
// scored, and the worst single decision (a benched player who should have started).
export function reportCards(m) {
  const { data, openWeek, lineupOf } = m;
  const slots = data.slots && Object.keys(data.slots).length ? data.slots : DEFAULT_SLOTS;
  const lastDone = Math.min(openWeek - 1, m.lastWeek ?? 17);
  const weeks = {};
  for (let w = 1; w <= lastDone; w++) {
    const list = [];
    for (const g of data.schedule.filter(s => s.week === w)) {
      for (const [id, opp] of [[g.home, g.away], [g.away, g.home]]) {
        const lineup = lineupOf(w, id);
        if (!lineup.length) continue;
        const starters = lineup.filter(p => p.slot !== 20 && p.slot !== 21);
        const actual = starters.reduce((s, p) => s + p.pts, 0);
        const best = bestLineup(lineup, slots);
        // The swap that would have helped most: the best benched player who belonged in the
        // lineup, against the weakest starter he could have replaced.
        let swap = null;
        for (const b of lineup.filter(p => p.slot === 20 && best.ids.has(p.id))) {
          const outs = starters.filter(s => !best.ids.has(s.id) && (s.pos === b.pos || ELIGIBLE[s.slot]?.includes(b.pos) || (slots[FLEX] > 0 && FLEX_POS.has(s.pos) && FLEX_POS.has(b.pos))));
          const out = outs.sort((x, y) => x.pts - y.pts)[0];
          if (out && (!swap || b.pts - out.pts > swap.gain)) swap = { in: b.name, inPts: b.pts, out: out.name, outPts: out.pts, gain: b.pts - out.pts };
        }
        const mine = m.pts(w, id), theirs = m.pts(w, opp);
        const left = Math.max(0, best.pts - actual);
        list.push({ week: w, id, opp, actual, best: Math.max(best.pts, actual), left, eff: best.pts > 0 ? Math.min(1, actual / best.pts) : 1, swap, lost: mine < theirs, margin: Math.abs(mine - theirs), cost: mine < theirs && left > theirs - mine });
      }
    }
    if (list.length) weeks[w] = list;
  }
  const season = new Map();
  for (const list of Object.values(weeks)) {
    for (const c of list) {
      const s = season.get(c.id) ?? { id: c.id, actual: 0, best: 0, left: 0, games: 0, costly: 0, perfect: 0, worst: null };
      s.actual += c.actual; s.best += c.best; s.left += c.left; s.games++;
      if (c.cost) s.costly++;
      if (c.left < 0.05) s.perfect++;
      if (!s.worst || c.left > s.worst.left) s.worst = c;
      season.set(c.id, s);
    }
  }
  for (const s of season.values()) s.eff = s.best > 0 ? s.actual / s.best : 1;
  return { weeks, season, lastDone };
}

// Letter grade for a share of the best-possible score.
export function grade(eff) {
  const p = eff * 100;
  return p >= 97 ? 'A+' : p >= 93 ? 'A' : p >= 90 ? 'A-' : p >= 87 ? 'B+' : p >= 84 ? 'B' : p >= 81 ? 'B-' : p >= 78 ? 'C+' : p >= 75 ? 'C' : p >= 72 ? 'C-' : p >= 66 ? 'D' : 'F';
}

// ---------- Power rankings ----------
// A rating for each team after each finished week: half season-long scoring, three tenths
// the last three weeks, two tenths winning. Returns { week, ranks: [{id, score, rank, prev, ppg, last3}] }
// for the latest week, plus every team's rank history.
export function powerRankings(m) {
  const { data, openWeek, pts, regGames, regWeeks } = m;
  const lastDone = Math.min(openWeek - 1, m.lastWeek ?? 17);
  const ids = data.teams.map(t => t.id);
  const history = new Map(ids.map(id => [id, []]));
  let latest = [];
  for (let w = 1; w <= lastDone; w++) {
    const avg = (id, from) => { let s = 0, n = 0; for (let k = Math.max(1, from); k <= w; k++) { s += pts(k, id); n++; } return n ? s / n : 0; };
    const season = ids.map(id => avg(id, 1)), recent = ids.map(id => avg(id, w - 2));
    const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1) || 1;
    const sm = mean(season), rm = mean(recent);
    const rows = ids.map((id, i) => {
      const gs = regGames.filter(g => g.week <= Math.min(w, regWeeks) && (g.home === id || g.away === id));
      const wins = gs.filter(g => (g.home === id ? g.hp > g.ap : g.ap > g.hp)).length;
      const winPct = gs.length ? wins / gs.length : 0.5;
      return { id, ppg: season[i], last3: recent[i], score: 50 * season[i] / sm + 30 * recent[i] / rm + 20 * (0.5 + winPct) };
    }).sort((a, b) => b.score - a.score);
    rows.forEach((r, i) => { r.rank = i + 1; r.prev = history.get(r.id).at(-1) ?? null; history.get(r.id).push(i + 1); });
    latest = rows;
  }
  return { week: lastDone, ranks: latest, history };
}

// ---------- Win probability and betting lines ----------
export const phi = z => { // normal cumulative distribution
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
};
// How much of an NFL game is left, from ESPN's short status text ("3:24 - 2nd", "Halftime").
export function gameLeft(detail = '') {
  if (/half/i.test(detail)) return 0.5;
  if (/OT/i.test(detail)) return 0.04;
  const q = /(1st|2nd|3rd|4th)/i.exec(detail)?.[1]?.toLowerCase();
  if (!q) return 0.5;
  const n = { '1st': 1, '2nd': 2, '3rd': 3, '4th': 4 }[q];
  if (/end/i.test(detail)) return (4 - n) / 4;
  const c = /(\d+):(\d+)/.exec(detail);
  const mins = c ? Number(c[1]) + Number(c[2]) / 60 : 7.5;
  return Math.min(1, ((4 - n) * 15 + mins) / 60);
}
// What a starter is expected to score, and how far off that usually is. Fitted to both
// leagues' 2026 results (3,200 starts): ESPN's projections run about right for every
// position but defenses, which beat theirs, and a player's miss grows with his projection.
const BIAS = { 1: 0.98, 2: 0.96, 3: 1, 4: 0.96, 5: 1, 16: 1.14 };
export const playerMean = p => (p.proj > 0 ? p.proj * (BIAS[p.pos] ?? 1) : 0);
export const playerSd = p => (p.proj > 0 ? (p.pos === 16 ? 5.6 : p.pos === 5 ? 4.5 : 3.2 + 0.33 * p.proj) : 0);
// Teammates' scores move together a little, so a lineup swings more than its players would
// separately. This brings the team figure up to what was observed (about 21.6 points).
const TEAM_SPREAD = 1.17;

// Where one team's week is heading: the expected final score and the uncertainty left in it.
// pregame: ignore everything that has been played and price the lineup from projections alone.
export function outlook(m, nfl, week, id, { pregame = false } = {}) {
  const starters = m.starters(week, id);
  if (!starters.length) return null;
  let mean = 0, variance = 0, left = 0, open = 0;
  for (const p of starters) {
    const game = nfl.games?.[week]?.[p.pro];
    const st = game ? nfl.status?.[game.event] : null;
    const state = pregame ? 'pre' : !game ? 'none' : st?.state ?? 'pre';
    const mu = playerMean(p), sd = playerSd(p);
    if (state === 'pre') { mean += mu; variance += sd * sd; if (!pregame) { left++; open++; } }
    else if (state === 'in') { const f = gameLeft(st.detail); mean += p.pts + mu * f; variance += sd * sd * f; left++; }
    else mean += p.pts;
  }
  return { mean, variance: variance * TEAM_SPREAD, left, open, starters: starters.map(p => [p.id, p.name, p.proj, p.pos]) };
}
// Chance that team a beats team b in a game this week, from what is already scored and
// ESPN's projections for whoever is left. Returns null when there is nothing to go on.
export function winProbability(m, nfl, g) {
  if (g.status === 'final' || g.aTeam == null || g.bTeam == null) return null;
  const a = outlook(m, nfl, g.week, g.aTeam), b = outlook(m, nfl, g.week, g.bTeam);
  if (!a || !b) return null;
  const sd = Math.sqrt(a.variance + b.variance);
  const p = sd < 0.01 ? (a.mean > b.mean ? 1 : a.mean < b.mean ? 0 : 0.5) : phi((a.mean - b.mean) / sd);
  return { a: p, b: 1 - p, aExp: a.mean, bExp: b.mean, aLeft: a.left, bLeft: b.left };
}

// ---------- Draft value ----------
// How many players at each position a 12-team league actually uses. A player's value is
// the points he scored above the last of those ("replacement level").
const USED = { 1: 14, 2: 34, 3: 34, 4: 14, 5: 12, 16: 14 };
export function draftReport(m) {
  const { data } = m;
  const draft = data.draft ?? [];
  // Auction drafts have no pick order to judge value by, so they are not graded.
  if (!draft.length || data.draftType === 'AUCTION') return null;
  const teamsN = data.teams.length || 12;
  // Everyone we have season totals for: drafted players and anyone on a roster today.
  const known = new Map();
  for (const p of draft) known.set(p.id, { id: p.id, name: p.name, pos: p.pos, pts: p.pts, rank: p.rank });
  for (const p of data.rosters ?? []) if (!known.has(p.id)) known.set(p.id, { id: p.id, name: p.name, pos: p.pos, pts: p.pts, rank: p.rank });
  const repl = {};
  for (const pos of Object.keys(USED)) {
    const list = [...known.values()].filter(p => p.pos === Number(pos)).sort((a, b) => b.pts - a.pts);
    repl[pos] = list[Math.min(Math.max(1, Math.round(USED[pos] * teamsN / 12)), list.length) - 1]?.pts ?? 0;
  }
  const value = p => Math.max(0, (p.pts ?? 0) - (repl[p.pos] ?? 0));

  // What a pick at each spot usually returned this year: the average value of the picks
  // around it, never rising as the draft goes on.
  const picks = [...draft].sort((a, b) => a.pick - b.pick).map(p => ({ ...p, value: value(p) }));
  const smooth = picks.map((_, i) => {
    const near = picks.slice(Math.max(0, i - 8), i + 9);
    return near.reduce((s, x) => s + x.value, 0) / near.length;
  });
  for (let i = smooth.length - 2; i >= 0; i--) smooth[i] = Math.max(smooth[i], smooth[i + 1]);
  picks.forEach((p, i) => { p.expected = smooth[i]; p.surplus = p.value - smooth[i]; });
  const roundValue = r => { // typical value of a pick in round r (1-based); later than the draft ran counts as nothing
    const list = picks.filter(p => p.round === r);
    return list.length ? list.reduce((s, p) => s + p.expected, 0) / list.length : 0;
  };

  const byTeam = new Map(data.teams.map(t => [t.id, { id: t.id, picks: [], surplus: 0, value: 0 }]));
  for (const p of picks) { const t = byTeam.get(p.teamId); if (!t) continue; t.picks.push(p); t.surplus += p.surplus; t.value += p.value; }
  const teams = [...byTeam.values()].sort((a, b) => b.surplus - a.surplus);
  teams.forEach((t, i) => { t.rank = i + 1; t.best = [...t.picks].sort((a, b) => b.surplus - a.surplus)[0]; t.worst = [...t.picks].filter(p => p.round <= 8).sort((a, b) => a.surplus - b.surplus)[0]; });

  // Keeper costs: a kept player costs a pick three rounds earlier than he went this year.
  // Anyone who went undrafted counts as a 17th-rounder, so he costs a 14th.
  const rounds = Math.max(...picks.map(p => p.round));
  const draftedRound = new Map(picks.map(p => [p.id, p.round]));
  // A keeper is judged at a full-season pace, so a good player who missed time still counts.
  const pace = p => (p.avg > 0 && p.pts / p.avg >= 5 ? Math.max(p.pts, p.avg * 15) : p.pts ?? 0);
  const keeperTeams = data.teams.map(t => {
    const players = (data.rosters ?? []).filter(p => p.teamId === t.id).map(p => {
      const round = draftedRound.get(p.id) ?? null;
      const cost = (round ?? rounds + 1) - 3;
      const keepValue = Math.max(0, pace(p) - (repl[p.pos] ?? 0));
      return { ...p, round, cost, eligible: cost >= 1, keepValue, keepSurplus: cost >= 1 ? keepValue - roundValue(cost) : -Infinity, kept: !!picks.find(x => x.id === p.id && x.keeper) };
    }).sort((a, b) => b.keepSurplus - a.keepSurplus || b.keepValue - a.keepValue);
    return { id: t.id, players };
  });
  return { picks, teams, repl, roundValue, rounds, teamsN, keeperTeams, value };
}
