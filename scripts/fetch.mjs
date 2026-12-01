// Pulls each league's data from ESPN's fantasy API and saves a slimmed-down copy to data/<slug>.json.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// League ids come from .env on this PC, or from environment variables when run by GitHub.
const LEAGUES = [
  { slug: 'degenerates', idVar: 'ESPN_LEAGUE_ID' },
  { slug: 'keepers', idVar: 'ESPN_LEAGUE_ID_KS' },
];

const env = {};
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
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

const host = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
const headers = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
// Both leagues are viewable to the public, so no login is needed. If one is ever made private
// again, the ESPN_S2 and ESPN_SWID cookies are used when they are available.
const cookie = env.ESPN_S2 && env.ESPN_SWID ? `espn_s2=${env.ESPN_S2}; SWID=${env.ESPN_SWID}` : null;
let useCookie = false;

async function get(url, filter) {
  const h = { ...headers };
  if (filter) h['x-fantasy-filter'] = JSON.stringify(filter);
  if (useCookie) h.Cookie = cookie;
  const res = await fetch(url, { headers: h });
  if (res.status === 401 || res.status === 403) {
    if (cookie && !useCookie) { useCookie = true; return get(url, filter); }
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

// Player id -> name, for roster moves.
const names = new Map();
try {
  const players = await get(`${host}/seasons/${env.ESPN_SEASON}/players?view=players_wl&scoringPeriodId=0`, { filterActive: { value: true } });
  for (const p of players) names.set(p.id, p.fullName);
} catch (e) { console.warn('Could not load player names: ' + e.message); }

async function fetchLeague({ slug, idVar }) {
  const base = `${host}/seasons/${env.ESPN_SEASON}/segments/0/leagues/${env[idVar]}`;
  const league = await get(`${base}?${views('mSettings', 'mTeam', 'mStatus', 'mMatchupScore', 'mStandings')}`);
  const current = league.scoringPeriodId;
  const lastFetched = Math.min(current, LAST_WEEK);

  // One entry per team per week: points, plus the lineup that produced them.
  const weeks = {};
  for (let w = 1; w <= lastFetched; w++) {
    const d = await get(`${base}?${views('mMatchup', 'mMatchupScore')}&scoringPeriodId=${w}`);
    const out = {};
    for (const m of d.schedule) {
      if (m.matchupPeriodId !== w) continue;
      for (const side of [m.home, m.away]) {
        if (!side) continue;
        const roster = side.rosterForCurrentScoringPeriod;
        const lineup = (roster?.entries ?? []).map(e => {
          const p = e.playerPoolEntry?.player ?? {};
          const proj = (p.stats ?? []).find(s => s.statSourceId === 1 && s.scoringPeriodId === w && s.statSplitTypeId === 1);
          if (p.fullName) names.set(e.playerId, p.fullName);
          return {
            slot: e.lineupSlotId,
            id: e.playerId,
            name: p.fullName,
            pos: p.defaultPositionId,
            pro: p.proTeamId,
            pts: round(e.playerPoolEntry?.appliedStatTotal),
            proj: round(proj?.appliedTotal),
            locked: !!e.playerPoolEntry?.lineupLocked,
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

  // ESPN's fantasy side only marks a week final on Tuesday. The NFL scoreboard knows sooner:
  // once every NFL game of the week is over, the fantasy scores are in.
  let currentWeekComplete = false;
  try {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${current}&dates=${env.ESPN_SEASON}`);
    if (res.ok) {
      const events = (await res.json()).events ?? [];
      currentWeekComplete = events.length > 0 && events.every(e => e.status?.type?.completed === true);
    }
  } catch (e) { console.warn('Could not check the NFL scoreboard: ' + e.message); }

  const sched = league.settings.scheduleSettings;
  const out = {
    fetchedAt: new Date().toISOString(),
    currentWeekComplete,
    name: league.settings.name,
    season: league.seasonId,
    currentWeek: current,
    regWeeks: sched.matchupPeriodCount,
    playoffTeams: sched.playoffTeamCount,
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
  };
  mkdirSync(join(root, 'data'), { recursive: true });
  writeFileSync(join(root, 'data', `${slug}.json`), JSON.stringify(out));
  console.log(`${useCookie ? 'Used login cookies. ' : ''}Saved data/${slug}.json: ${out.name}, week ${current}${currentWeekComplete ? ' (complete)' : ''}, ${out.teams.length} teams, ${transactions.length} roster moves`);
}

for (const l of LEAGUES) await fetchLeague(l);
