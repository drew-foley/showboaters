// One-off: saves every past season's games to content/history/<slug>.json, for the rivalry
// pages. Past seasons are only visible to league members, so this needs the ESPN_S2 and
// SWID cookies in .env and is run by hand on this PC (npm run history), not by GitHub.
// Past seasons never change, so the saved files are committed and only need refreshing
// once a year.
//
// Teams are matched to today's teams by owner, and only today's team ids are saved:
// no owner ids, no owner names and no old team names.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = {};
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0 && !line.trim().startsWith('#')) env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}
if (!env.ESPN_S2 || !env.ESPN_SWID) { console.error('Past seasons need ESPN_S2 and ESPN_SWID in .env'); process.exit(1); }

const LEAGUES = [{ slug: 'degenerates', idVar: 'ESPN_LEAGUE_ID' }, { slug: 'keepers', idVar: 'ESPN_LEAGUE_ID_KS' }];
const host = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
const headers = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', Cookie: `espn_s2=${env.ESPN_S2}; SWID=${env.ESPN_SWID}` };
const V = 'view=mTeam&view=mMatchupScore&view=mSettings&view=mStatus';
const verbose = process.argv.includes('--verbose');
const round = n => Math.round((n ?? 0) * 100) / 100;

async function get(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) return null;
  const d = await res.json();
  return Array.isArray(d) ? d[0] : d;
}
// ESPN keeps 2018 and later at one address and older seasons at another.
const season = async (id, year) => (await get(`${host}/seasons/${year}/segments/0/leagues/${id}?${V}`)) ?? (await get(`${host}/leagueHistory/${id}?seasonId=${year}&${V}`));

for (const { slug, idVar } of LEAGUES) {
  const id = env[idVar];
  const now = await season(id, env.ESPN_SEASON);
  if (!now) { console.error(`${slug}: could not read the current season (have the cookies expired?)`); process.exit(1); }
  const ownersNow = new Map(); // owner id -> today's team id
  for (const t of now.teams) for (const o of t.owners ?? [t.primaryOwner]) if (o) ownersNow.set(o, t.id);

  const seasons = [];
  for (const year of now.status.previousSeasons ?? []) {
    const d = await season(id, year);
    if (!d?.schedule) { console.warn(`${slug} ${year}: not available`); continue; }
    // Past team id -> today's team id, or 0 for an owner who has since left the league.
    const map = new Map(d.teams.map(t => [t.id, (t.owners ?? [t.primaryOwner]).map(o => ownersNow.get(o)).find(Boolean) ?? 0]));
    const reg = d.settings.scheduleSettings.matchupPeriodCount;
    const tiers = new Set(d.schedule.map(s => s.playoffTierType));
    // In seasons run with this league's own playoff format, ESPN sees one long regular
    // season; the real one is the single round robin at the start.
    const custom = !tiers.has('WINNERS_BRACKET') || reg >= 16;
    const regWeeks = custom ? d.teams.length - 1 : reg;
    const games = [];
    for (const s of d.schedule) {
      if (!s.home || !s.away) continue;
      const hp = s.home.totalPoints, ap = s.away.totalPoints;
      if (!(hp > 0 || ap > 0)) continue;
      const week = s.matchupPeriodId;
      // 0 regular season, 1 playoff bracket, 2 consolation, 3 seeding tournament or play-in.
      const kind = week <= regWeeks ? 0 : custom ? (week >= 15 ? 1 : 3) : s.playoffTierType === 'WINNERS_BRACKET' ? 1 : 2;
      games.push({ week, a: s.home.teamId, b: s.away.teamId, ap: round(hp), bp: round(ap), kind });
    }
    const won = g => (g.ap >= g.bp ? g.a : g.b);
    let champion = null, runnerUp = null, finals = [];
    if (custom) {
      // ESPN's own week 18 "playoff" is not part of this format, and in week 17 only the two
      // games between the week 16 teams are real: the final and the third-place game.
      const semis = games.filter(g => g.week === 16);
      const inSemis = new Set(semis.flatMap(g => [g.a, g.b])), semiWinners = new Set(semis.map(won));
      for (let i = games.length - 1; i >= 0; i--) {
        const g = games[i];
        if (g.week > 17 || (g.week === 17 && !(inSemis.has(g.a) && inSemis.has(g.b)))) games.splice(i, 1);
      }
      finals = games.filter(g => g.week === 17 && semiWinners.has(g.a) && semiWinners.has(g.b));
      if (semis.length === 2 && finals.length === 1) { champion = map.get(won(finals[0])); runnerUp = map.get(won(finals[0]) === finals[0].a ? finals[0].b : finals[0].a); }
    } else {
      const top = d.teams.find(t => t.rankCalculatedFinal === 1), second = d.teams.find(t => t.rankCalculatedFinal === 2);
      if (top) { champion = map.get(top.id); runnerUp = second ? map.get(second.id) : null; }
      const lastWeek = Math.max(...games.map(g => g.week));
      finals = games.filter(g => g.kind === 1 && g.week === lastWeek);
    }
    const finalsNote = finals.map(g => `${g.a}v${g.b}`).join(',');
    if (verbose) {
      const perWeek = {};
      for (const g of games) perWeek[g.week] = (perWeek[g.week] ?? 0) + 1;
      console.log(`${slug} ${year}: ${d.teams.length} teams, ESPN regular season ${reg}, ${custom ? 'own format' : 'ESPN playoffs'}, tiers ${[...tiers].join('/')}, games per week ${Object.values(perWeek).join(' ')}, candidates for the final ${finalsNote || 'none'}, champion is today's team ${champion}, runner-up ${runnerUp}, ${[...map.values()].filter(Boolean).length} of today's owners`);
    }
    seasons.push({
      year, teams: d.teams.length, regWeeks, format: custom ? 'own' : 'espn', champion, runnerUp,
      games: games.map(g => [g.week, map.get(g.a), map.get(g.b), g.ap, g.bp, g.kind]),
    });
  }
  mkdirSync(join(root, 'content', 'history'), { recursive: true });
  writeFileSync(join(root, 'content', 'history', `${slug}.json`), JSON.stringify({ savedAt: new Date().toISOString().slice(0, 10), seasons }));
  console.log(`Saved content/history/${slug}.json: ${seasons.length} seasons, ${seasons.reduce((s, x) => s + x.games.length, 0)} games`);
}
