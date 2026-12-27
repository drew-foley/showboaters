// Pulls each league's data from ESPN's fantasy API and saves a slimmed-down copy to data/:
//   data/<slug>.json   one file per league: teams, schedule, weekly scores and lineups
//   data/nfl.json      NFL teams, who plays whom each week, and live game status
//   data/players.json  a card for every rostered player: season numbers, game log, news
//   data/lines.json    the betting lines opened and locked by earlier updates (the site's own copy)
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Where the last published copy of the site's data is read from (SITE_URL is for testing).
const SITE = process.env.SITE_URL || 'https://showboaters.com';

// League ids come from .env on this PC, or from environment variables when run by GitHub.
const LEAGUES = [
  { slug: 'degenerates', idVar: 'ESPN_LEAGUE_ID' },
  { slug: 'keepers', idVar: 'ESPN_LEAGUE_ID_KS' },
];

const env = {};
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}
for (const k of ['ESPN_SEASON', 'ESPN_S2', 'ESPN_SWID', ...LEAGUES.map(l => l.idVar)]) {
  if (!env[k] && process.env[k]) env[k] = process.env[k].trim();
}
for (const k of ['ESPN_SEASON', ...LEAGUES.map(l => l.idVar)]) {
  if (!env[k]) { console.error(`Missing ${k} (set it in .env or as an environment variable)`); process.exit(1); }
}
const season = env.ESPN_SEASON;

const host = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
const headers = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
// Both leagues are viewable to the public, so no login is needed. If one is ever made private
// again, the ESPN_S2 and ESPN_SWID cookies are used when they are available.
const cookie = env.ESPN_S2 && env.ESPN_SWID ? `espn_s2=${env.ESPN_S2}; SWID=${env.ESPN_SWID}` : null;
let useCookie = false;

// cookieOk: false for guest leagues, which are only ever read the way the public sees them.
async function ask(url, filter, cookieOk = true) {
  const h = { ...headers };
  if (filter) h['x-fantasy-filter'] = JSON.stringify(filter);
  if (useCookie && cookieOk) h.Cookie = cookie;
  const res = await fetch(url, { headers: h });
  if (res.status === 401 || res.status === 403) {
    if (!cookieOk) throw new Error('ESPN says this league is not viewable to the public');
    if (cookie && !useCookie) { useCookie = true; return ask(url, filter); }
    throw new Error(cookie
      ? `ESPN refused the login cookies (HTTP ${res.status}). They have probably expired: copy fresh espn_s2 and SWID values into .env.`
      : `ESPN says a league is private (HTTP ${res.status}). Make it viewable to the public again, or provide ESPN_S2 and ESPN_SWID cookies.`);
  }
  if (!res.ok) throw new Error(`ESPN returned HTTP ${res.status}`);
  return res.json();
}
const views = (...v) => v.map(x => `view=${x}`).join('&');
const round = n => Math.round((n ?? 0) * 100) / 100;
const LAST_WEEK = 17;

// ---------- NFL schedule and game status ----------
const nfl = { teams: {}, games: {}, status: {} };
try {
  const pro = await ask(`${host}/seasons/${season}?view=proTeamSchedules_wl`);
  for (const t of pro.settings.proTeams) {
    nfl.teams[t.id] = { abbrev: t.abbrev, name: `${t.location ?? ''} ${t.name ?? ''}`.trim(), bye: t.byeWeek };
    for (const [w, list] of Object.entries(t.proGamesByScoringPeriod ?? {})) {
      for (const g of list) {
        (nfl.games[w] ??= {})[t.id] = { opp: g.homeProTeamId === t.id ? g.awayProTeamId : g.homeProTeamId, home: g.homeProTeamId === t.id, date: g.date, event: String(g.id) };
      }
    }
  }
} catch (e) { console.warn('Could not load the NFL schedule: ' + e.message); }

// Loads one week of the NFL scoreboard into nfl.status and says whether every game has ended.
// ESPN's fantasy side only marks a week final on Tuesday; the scoreboard knows sooner.
const weekDone = new Map();
async function scoreboard(week) {
  if (weekDone.has(week)) return weekDone.get(week);
  let complete = false;
  try {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${week}&dates=${season}`);
    if (res.ok) {
      const events = (await res.json()).events ?? [];
      complete = events.length > 0 && events.every(e => e.status?.type?.completed === true);
      for (const e of events) {
        const scores = {};
        for (const c of e.competitions?.[0]?.competitors ?? []) scores[c.team?.id] = Number(c.score ?? 0);
        nfl.status[e.id] = { state: e.status?.type?.state ?? 'pre', detail: e.status?.type?.shortDetail ?? '', scores };
      }
    }
  } catch (e) { console.warn(`Could not check the NFL scoreboard for week ${week}: ${e.message}`); }
  weekDone.set(week, complete);
  return complete;
}

// A player's stat line for one game, from ESPN's raw stat ids.
function statLine(s) {
  if (!s) return '';
  const n = k => Math.round(s[k] ?? 0);
  const yds = k => `${n(k)} ${n(k) === 1 ? 'yd' : 'yds'}`;
  const parts = [];
  if (n(0) > 0) parts.push(`${n(1)}/${n(0)}, ${yds(3)}${n(4) ? `, ${n(4)} TD` : ''}${n(20) ? `, ${n(20)} INT` : ''}`);
  if (n(23) > 0) parts.push(`${n(23)} car, ${yds(24)}${n(25) ? `, ${n(25)} TD` : ''}`);
  if (n(58) > 0 || n(53) > 0) parts.push(`${n(53)} rec${n(58) ? ` on ${n(58)} tgt` : ''}, ${yds(42)}${n(43) ? `, ${n(43)} TD` : ''}`);
  if (n(72) > 0) parts.push(`${n(72)} fumble${n(72) > 1 ? 's' : ''} lost`);
  return parts.join(' · ');
}

// Player id -> name, for roster moves.
const names = new Map();
try {
  const players = await ask(`${host}/seasons/${season}/players?view=players_wl&scoringPeriodId=0`, { filterActive: { value: true } });
  for (const p of players) names.set(p.id, p.fullName);
} catch (e) { console.warn('Could not load player names: ' + e.message); }

// Bump when the shape of a league file changes, so saved copies of guest leagues are not reused.
const DATA_V = 1;
const today = new Date().toISOString().slice(0, 10);

// Reads one league. guest: a league signed up by someone else (content/guests.json): read
// without login cookies, checked for a format this site can show, and filled in from prev
// (the copy already on the site) for weeks that are long finished.
// Returns the league file, its address, and the players who need a card (everyone on a
// roster in the last two weeks: id -> last news time).
async function fetchLeague({ slug, id, guest = false, prev = null }) {
  const get = (url, filter) => ask(url, filter, !guest);
  const base = `${host}/seasons/${season}/segments/0/leagues/${id}`;
  const league = await get(`${base}?${views('mSettings', 'mTeam', 'mStatus', 'mMatchupScore', 'mStandings', 'mDraftDetail')}`);
  if (guest) {
    if (league.settings?.scoringSettings?.scoringType !== 'H2H_POINTS') throw new Error('Only head-to-head points leagues are supported');
    if (Object.values(league.settings?.scheduleSettings?.matchupPeriods ?? {}).some(p => p.length !== 1)) throw new Error('Leagues with two-week matchups are not supported yet');
  }
  const current = league.scoringPeriodId;
  const lastWeek = guest ? Math.min(18, Math.max(1, ...league.schedule.map(m => m.matchupPeriodId))) : LAST_WEEK;
  const lastFetched = Math.min(current, lastWeek);
  const rostered = new Map();
  const saved = prev && prev.v === DATA_V && prev.season === league.seasonId && !prev.error ? prev : null;
  const settled = w => (saved && w < lastFetched - 1 && saved.weeks?.[w] ? saved : null);

  // One entry per team per week: points, plus the lineup that produced them.
  const weeks = {};
  for (let w = 1; w <= lastFetched; w++) {
    if (settled(w)) { weeks[w] = saved.weeks[w]; continue; }
    const d = await get(`${base}?${views('mMatchup', 'mMatchupScore')}&scoringPeriodId=${w}`);
    const out = {};
    for (const m of d.schedule) {
      if (m.matchupPeriodId !== w) continue;
      for (const side of [m.home, m.away]) {
        if (!side) continue;
        const roster = side.rosterForCurrentScoringPeriod;
        const lineup = (roster?.entries ?? []).map(e => {
          const p = e.playerPoolEntry?.player ?? {};
          const mine = s => s.scoringPeriodId === w && s.statSplitTypeId === 1;
          const proj = (p.stats ?? []).find(s => s.statSourceId === 1 && mine(s));
          const actual = (p.stats ?? []).find(s => s.statSourceId === 0 && mine(s));
          if (p.fullName) names.set(e.playerId, p.fullName);
          if (w >= lastFetched - 1) rostered.set(e.playerId, p.lastNewsDate ?? null);
          return {
            slot: e.lineupSlotId,
            id: e.playerId,
            name: p.fullName,
            pos: p.defaultPositionId,
            pro: p.proTeamId,
            pts: round(e.playerPoolEntry?.appliedStatTotal),
            proj: round(proj?.appliedTotal),
            locked: !!e.playerPoolEntry?.lineupLocked,
            inj: p.injuryStatus ?? null,
            line: statLine(actual?.stats),
          };
        });
        const pts = side.pointsByScoringPeriod?.[w] ?? side.totalPointsLive ?? roster?.appliedStatTotal ?? side.totalPoints ?? 0;
        out[side.teamId] = { pts: round(pts), lineup };
      }
    }
    weeks[w] = out;
  }

  const transactions = [];
  for (let w = 1; w <= lastFetched; w++) {
    if (settled(w)) { transactions.push(...(saved.transactions ?? []).filter(t => t.week === w)); continue; }
    try {
      const d = await get(`${base}?view=mTransactions2&scoringPeriodId=${w}`);
      for (const t of d.transactions ?? []) {
        if (t.status !== 'EXECUTED' || !['FREEAGENT', 'WAIVER', 'TRADE_ACCEPT'].includes(t.type) || !t.items?.length) continue;
        transactions.push({
          type: t.type,
          week: t.scoringPeriodId,
          date: t.processDate ?? t.proposedDate,
          teamId: t.teamId,
          items: t.items
            .filter(i => ['ADD', 'DROP', 'TRADE'].includes(i.type))
            .map(i => ({ type: i.type, player: names.get(i.playerId) ?? `Player ${i.playerId}`, from: i.fromTeamId, to: i.toTeamId })),
        });
      }
    } catch (e) { console.warn(`${slug}: could not load week ${w} roster moves: ${e.message}`); }
  }

  // The draft, with what each pick went on to score in this league's scoring.
  const picks = league.draftDetail?.picks ?? [];
  const drafted = new Map();
  // A guest league's draft numbers are refreshed once a day.
  const draftSaved = saved?.draftDay === today && saved.draft?.length === picks.length ? saved.draft : null;
  for (let i = 0; i < picks.length && !draftSaved; i += 50) {
    try {
      const d = await get(`${base}?view=kona_player_info`, {
        players: { filterIds: { value: picks.slice(i, i + 50).map(p => p.playerId) }, filterStatsForTopScoringPeriodIds: { value: 1, additionalValue: [`00${season}`] } },
      });
      for (const e of d.players ?? []) {
        const p = e.player ?? {};
        const total = (p.stats ?? []).find(s => String(s.seasonId) === String(season) && s.statSourceId === 0 && s.statSplitTypeId === 0);
        drafted.set(e.id, { name: p.fullName, pos: p.defaultPositionId, pro: p.proTeamId, pts: round(total?.appliedTotal), rank: e.ratings?.['0']?.positionalRanking ?? null });
      }
    } catch (e) { console.warn(`${slug}: could not load draft results: ${e.message}`); }
  }
  const draft = draftSaved ?? picks.map(p => {
    const c = drafted.get(p.playerId) ?? {};
    return { round: p.roundId, pick: p.overallPickNumber, teamId: p.teamId, id: p.playerId, name: c.name ?? names.get(p.playerId) ?? `Player ${p.playerId}`, pos: c.pos ?? null, pts: c.pts ?? 0, rank: c.rank ?? null, keeper: !!p.keeper };
  });

  // Every team's roster as it stands today, for the keeper report.
  const rosters = [];
  try {
    const d = await get(`${base}?view=mRoster`);
    for (const t of d.teams ?? []) {
      for (const e of t.roster?.entries ?? []) {
        const p = e.playerPoolEntry?.player ?? {};
        const total = (p.stats ?? []).find(s => String(s.seasonId) === String(season) && s.statSourceId === 0 && s.statSplitTypeId === 0);
        rosters.push({ teamId: t.id, id: e.playerId, name: p.fullName, pos: p.defaultPositionId, pts: round(total?.appliedTotal), avg: round(total?.appliedAverage), rank: e.playerPoolEntry?.ratings?.['0']?.positionalRanking ?? null, how: e.acquisitionType ?? null, inj: p.injuryStatus ?? null });
      }
    }
  } catch (e) { console.warn(`${slug}: could not load rosters: ${e.message}`); }

  const currentWeekComplete = await scoreboard(current);
  if (current > 1) await scoreboard(current - 1);

  const sched = league.settings.scheduleSettings;
  const out = {
    v: DATA_V,
    fetchedAt: new Date().toISOString(),
    currentWeekComplete,
    name: league.settings.name,
    season: league.seasonId,
    currentWeek: current,
    regWeeks: sched.matchupPeriodCount,
    playoffTeams: sched.playoffTeamCount,
    // How many of each lineup slot a team starts (slot id -> count).
    slots: Object.fromEntries(Object.entries(league.settings.rosterSettings?.lineupSlotCounts ?? {}).filter(([k, n]) => n > 0 && k !== '20' && k !== '21')),
    keepers: league.settings.draftSettings?.keeperCount ?? 0,
    lastWeek,
    draftType: league.settings.draftSettings?.type ?? null,
    draftDay: today,
    teams: league.teams.map(t => ({
      id: t.id,
      name: (t.name ?? '').trim(),
      abbrev: (t.abbrev ?? '').trim(),
      logo: t.logo ?? null,
      // ESPN's own view of the standings and its playoff simulation.
      seed: t.playoffSeed,
      clinch: t.playoffClinchType,
      playoffPct: t.currentSimulationResults?.playoffPct ?? null,
      projWins: t.currentSimulationResults?.modeRecord?.wins ?? null,
      projLosses: t.currentSimulationResults?.modeRecord?.losses ?? null,
    })),
    schedule: league.schedule
      .filter(m => m.home && m.away)
      .map(m => ({ week: m.matchupPeriodId, home: m.home.teamId, away: m.away.teamId, tier: m.playoffTierType, winner: m.winner })),
    weeks,
    transactions,
    draft,
    rosters,
  };
  return { out, base, rostered };
}

// ---------- Player cards ----------
// A card for each of the given players, scored the way the league at `base` scores.
// cached: cards from the last update, for the news (see below).
async function playerCards(base, rostered, cached, cookieOk = true) {
const get = (url, filter) => ask(url, filter, cookieOk);
const players = {};
const ids = [...rostered.keys()];
for (let i = 0; i < ids.length; i += 40) {
  try {
    const d = await get(`${base}?view=kona_player_info`, {
      players: { filterIds: { value: ids.slice(i, i + 40) }, filterStatsForTopScoringPeriodIds: { value: 18, additionalValue: [`00${season}`, `10${season}`] } },
    });
    for (const e of d.players ?? []) {
      const p = e.player ?? {};
      const stats = (p.stats ?? []).filter(s => String(s.seasonId) === String(season));
      const log = {};
      for (const s of stats) if (s.statSourceId === 0 && s.statSplitTypeId === 1) log[s.scoringPeriodId] = round(s.appliedTotal);
      players[e.id] = {
        name: p.fullName,
        pos: p.defaultPositionId,
        pro: p.proTeamId,
        jersey: p.jersey ?? null,
        inj: p.injuryStatus ?? null,
        pts: round(stats.find(s => s.statSourceId === 0 && s.statSplitTypeId === 0)?.appliedTotal),
        rank: e.ratings?.['0']?.positionalRanking ?? null,
        owned: p.ownership?.percentOwned ?? null,
        started: p.ownership?.percentStarted ?? null,
        log,
        newsAt: p.lastNewsDate ?? rostered.get(e.id) ?? null,
        news: [],
      };
    }
  } catch (e) { console.warn('Could not load player cards: ' + e.message); }
}

// News. The copy of the cards already on the site is the cache: a player's news is only
// fetched again when ESPN reports a newer item for them.
const needNews = [];
for (const [id, p] of Object.entries(players)) {
  if (!p.newsAt || Number(id) < 0) continue;
  const old = cached[id];
  if (old?.newsAt === p.newsAt && Array.isArray(old.news)) p.news = old.news;
  else needNews.push(id);
}
async function loadNews(id) {
  try {
    const res = await fetch(`https://site.api.espn.com/apis/fantasy/v2/games/ffl/news/players?limit=12&playerId=${id}`, { headers });
    if (!res.ok) return;
    // Written updates only (no video clips). Just the headline is kept; the page links to
    // ESPN for the full story.
    players[id].news = ((await res.json()).feed ?? [])
      .filter(f => f.type === 'Rotowire' && f.headline)
      .slice(0, 3)
      .map(f => ({ at: f.published, text: String(f.headline).slice(0, 320), src: 'Rotowire' }));
  } catch { /* leave this player's news empty */ }
}
for (let i = 0; i < needNews.length; i += 6) await Promise.all(needNews.slice(i, i + 6).map(loadNews));
return { players, refreshed: needNews.length };
}
const published = async path => { try { const res = await fetch(`${SITE}/${path}`); return res.ok ? await res.json() : null; } catch { return null; } };

// ---------- This site's own leagues ----------
mkdirSync(join(root, 'data', 'guests'), { recursive: true });
const rosteredAll = new Map();
let mainBase = null;
for (const { slug, idVar } of LEAGUES) {
  const { out, base, rostered } = await fetchLeague({ slug, id: env[idVar] });
  writeFileSync(join(root, 'data', `${slug}.json`), JSON.stringify(out));
  console.log(`${useCookie ? 'Used login cookies. ' : ''}Saved data/${slug}.json: ${out.name}, week ${out.currentWeek}${out.currentWeekComplete ? ' (complete)' : ''}, ${out.teams.length} teams, ${out.transactions.length} roster moves, ${out.draft.length} draft picks`);
  for (const [k, v] of rostered) rosteredAll.set(k, v);
  mainBase = base;
}
{
  const { players, refreshed } = await playerCards(mainBase, rosteredAll, (await published('data/players.json'))?.players ?? {});
  writeFileSync(join(root, 'data', 'players.json'), JSON.stringify({ fetchedAt: new Date().toISOString(), players }));
  console.log(`Saved data/players.json: ${Object.keys(players).length} players, news refreshed for ${refreshed}`);
}

// ---------- Guest leagues ----------
// Leagues other people signed up and this site's owner approved (content/guests.json).
// Each gets its own file, player cards included. If ESPN can't be read, the copy already
// on the site is kept, so one bad league or a slow night at ESPN doesn't take pages down.
const guestsFile = join(root, 'content', 'guests.json');
const guests = existsSync(guestsFile) ? JSON.parse(readFileSync(guestsFile, 'utf8')) : [];
for (const g of guests) {
  const file = join(root, 'data', 'guests', `${g.id}.json`);
  const prev = await published(`data/guests/${g.id}.json`);
  try {
    const { out, base, rostered } = await fetchLeague({ slug: `guest ${g.id}`, id: g.id, guest: true, prev });
    const { players, refreshed } = await playerCards(base, rostered, prev?.cards ?? {}, false);
    out.cards = players;
    writeFileSync(file, JSON.stringify(out));
    console.log(`Saved guest league ${g.id}: ${out.name}, week ${out.currentWeek}, ${out.teams.length} teams, news refreshed for ${refreshed}`);
  } catch (e) {
    console.warn(`Guest league ${g.id} could not be read: ${e.message}`);
    writeFileSync(file, JSON.stringify(prev && !prev.error ? { ...prev, stale: e.message } : { error: e.message }));
  }
}
writeFileSync(join(root, 'data', 'nfl.json'), JSON.stringify(nfl));

// Betting lines. The book has to remember the line it posted at kickoff, and the copy of
// lines.json already on the site is that memory. If the site can't be reached, any copy
// from an earlier run on this machine is left in place.
try {
  const res = await fetch(`${SITE}/data/lines.json`);
  if (res.ok) { writeFileSync(join(root, 'data', 'lines.json'), JSON.stringify(await res.json())); console.log('Saved data/lines.json'); }
  else console.log(`No saved betting lines on the site yet (HTTP ${res.status})`);
} catch (e) { console.warn('Could not load the saved betting lines: ' + e.message); }
