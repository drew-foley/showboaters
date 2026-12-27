// A guest league's page: any public ESPN head-to-head points league, signed up by one of
// its members and approved by this site's owner (content/guests.json). The team that
// member picked gets the treatment the Showboaters get on this site's own pages, under
// the nickname they chose.
//
// Nothing about the league is assumed: the regular season's length, the number of playoff
// teams, byes and the lineup slots all come from ESPN's settings, seeds are ESPN's own,
// and playoff games are read from ESPN's schedule as it fills in.
import { createHash } from 'node:crypto';
import { loadLeague, ui, shell, boatersBlock, titleOdds, boaterFacts, esc, fmt, cap, numberWord, ordinal } from './lib/core.mjs';
import { createNarrator } from './lib/narrative.mjs';
import { buildMatchups } from './matchups.mjs';
import { createExtras } from './extras.mjs';

// The sub-pages a guest league gets. Rivalries need past seasons, which ESPN only shows to
// logged-in members.
const SUBS = ['trophies', 'report-cards', 'draft', 'scenarios', 'odds', 'matchups'];
const UP = '../../'; // from /a/<league id>/ to the top of the site
const plural = s => (s === 'Championship' ? s : `${s}s`);

export function buildLeague(root, extras, guest) {
  const base = UP;
  const m = loadLeague(root, `g${guest.id}`, { file: `guests/${guest.id}.json`, heroId: guest.team, nick: guest.nick, espnSeeds: true });
  const { data, teams, name, pts, isHero, heroId: HERO, openWeek, cur, standings, seedOf, rec, regGames, winnerOf, gamesPlayed, regSeasonDone, regWeeks, projected, lastWeek } = m;
  if (!teams.has(HERO)) throw new Error(`Team ${HERO} is not in this league`);
  const u = ui(m, base);
  const league = data.name, leaguePath = `a/${guest.id}/`, nextYear = data.season + 1;
  const N = data.teams.length;
  const weeksLeft = Math.max(0, regWeeks - gamesPlayed);
  const count = n => numberWord(n);

  // The link preview for this league's pages: a card with its own name on it (drawn by cards.mjs).
  const titleData = { title: league, kicker: `${data.season} fantasy football`, sub: `Home of the ${guest.nick}` };
  const ogImage = `cards/g${guest.id}-title-${createHash('sha1').update(JSON.stringify(titleData)).digest('hex').slice(0, 8)}.png`;

  // ---------- Games ----------
  const statusOf = (week, a, b) => week < openWeek ? 'final' : week === openWeek && (pts(week, a) > 0 || pts(week, b) > 0) ? 'live' : 'upcoming';
  function finish(g) {
    g.aPts = pts(g.week, g.aTeam); g.bPts = pts(g.week, g.bTeam);
    g.status = statusOf(g.week, g.aTeam, g.bTeam);
    if (g.status === 'final') {
      // A tie goes the way ESPN ruled it, or failing that to the better seed.
      const ruled = g.espn === 'HOME' ? g.home : g.espn === 'AWAY' ? g.away : null;
      const aWins = g.aPts === g.bPts ? (ruled != null ? ruled === g.aTeam : seedOf(g.aTeam) < seedOf(g.bTeam)) : g.aPts > g.bPts;
      g.winner = aWins ? g.aTeam : g.bTeam; g.loser = aWins ? g.bTeam : g.aTeam;
    }
    return g;
  }
  const regWeekGames = week => data.schedule.filter(s => s.week === week && week <= regWeeks)
    .map(s => finish({ id: `w${week}-${Math.min(s.home, s.away)}-${Math.max(s.home, s.away)}`, week, aTeam: s.home, bTeam: s.away, home: s.home, away: s.away, espn: s.winner, label: 'Regular season', kind: 0 }));

  // ---------- Playoffs ----------
  // P teams over R rounds, one week each. The best seeds sit out round one when P is not a power of two.
  const P = Math.max(0, Math.min(data.playoffTeams ?? 0, N)), R = P >= 2 ? Math.ceil(Math.log2(P)) : 0;
  const byes = R ? 2 ** R - P : 0, champWeek = regWeeks + R;
  const roundName = r => (R - r === 0 ? 'Championship' : R - r === 1 ? 'Semifinal' : R - r === 2 ? 'Quarterfinal' : `Round ${r}`);
  const seedTeam = n => standings[n - 1]?.id ?? null;
  const better = (a, b) => (seedOf(a) <= seedOf(b) ? [a, b] : [b, a]);
  const poGames = [];
  if (regSeasonDone) {
    for (const s of data.schedule) {
      if (s.week <= regWeeks || s.week > champWeek || s.tier !== 'WINNERS_BRACKET') continue;
      const r = s.week - regWeeks, [a, b] = better(s.home, s.away);
      poGames.push(finish({
        id: `p${s.week}-${Math.min(a, b)}-${Math.max(a, b)}`, week: s.week, round: r, aTeam: a, bTeam: b, home: s.home, away: s.away, espn: s.winner,
        title: roundName(r), label: `Playoffs · ${roundName(r)}`, kind: 1,
        win: r === R ? 'is the league champion' : r === R - 1 ? 'plays for the championship' : `moves on to the ${plural(roundName(r + 1)).toLowerCase()}`,
        lose: r === R ? 'finishes second' : 'is out of the title race',
      }));
    }
  }
  const eliminated = new Map(); // teamId -> week knocked out of the title race
  const place = new Map(); // teamId -> final finishing place, for the top four
  let champion = null;
  for (const g of poGames) {
    if (g.status !== 'final') continue;
    eliminated.set(g.loser, g.week);
    if (g.round === R) { champion = g.winner; place.set(g.winner, 1); place.set(g.loser, 2); }
  }
  // Third place: ESPN pairs the two semifinal losers in championship week.
  const semiLosers = new Set(poGames.filter(g => g.round === R - 1 && g.loser != null).map(g => g.loser));
  const thirdEntry = R >= 2 && semiLosers.size === 2 ? data.schedule.find(s => s.week === champWeek && semiLosers.has(s.home) && semiLosers.has(s.away)) : null;
  const third = thirdEntry ? finish({
    id: `p${champWeek}-third`, week: champWeek, round: R, third: true, aTeam: better(thirdEntry.home, thirdEntry.away)[0], bTeam: better(thirdEntry.home, thirdEntry.away)[1], home: thirdEntry.home, away: thirdEntry.away, espn: thirdEntry.winner,
    title: 'Third place', label: 'Playoffs · Third place', kind: 1, win: 'finishes third', lose: 'finishes fourth',
  }) : null;
  if (third?.status === 'final') { place.set(third.winner, 3); place.set(third.loser, 4); }
  if (regSeasonDone) for (const r of standings.slice(P)) eliminated.set(r.id, regWeeks);
  const playoffGames = [...poGames, ...(third ? [third] : [])];

  const heroIn = g => g.aTeam != null && g.bTeam != null && (isHero(g.aTeam) || isHero(g.bTeam));
  const narratorOptions = {
    after: (g, f) => g.week <= regWeeks && f.l !== HERO ? `${esc(name(f.w))} is ${m.recordThrough(f.w, g.week)}; ${esc(name(f.l))} is ${m.recordThrough(f.l, g.week)}.` : '',
  };
  const narrator = createNarrator(m, {}, narratorOptions);
  // Each game is written up once, so every page that shows it tells the same story.
  const told = new Map();
  const tell = (g, by = narrator) => { if (!told.has(g.id)) told.set(g.id, { headline: by.headline(g), text: by.story(g), tags: by.tags(g) }); return told.get(g.id); };

  const allReg = [];
  for (let w = 1; w <= gamesPlayed; w++) allReg.push(...regWeekGames(w));
  const heroFinish = (id, label, i) => (isHero(id) && i > 0 ? (i === 2 ? 'Third place, first in merit' : 'Robbed') : label);
  const finalOrder = champion == null ? null : (() => {
    const top = [1, 2, 3, 4].map(n => [...place].find(([, p]) => p === n)?.[0]).filter(x => x != null)
      .map((id, i) => ({ id, label: heroFinish(id, ['Champion', 'Runner-up', 'Won the third-place game', 'Lost the third-place game'][i], i) }));
    const placed = new Set(top.map(x => x.id));
    const out = poGames.filter(g => g.loser != null && !placed.has(g.loser)).sort((a, b) => b.round - a.round || seedOf(a.loser) - seedOf(b.loser))
      .map(g => ({ id: g.loser, label: heroFinish(g.loser, `Lost in the ${plural(roundName(g.round)).toLowerCase()}`, 5) }));
    for (const x of out) placed.add(x.id);
    return [...top, ...out, ...standings.filter(r => !placed.has(r.id)).map(r => ({ id: r.id, label: heroFinish(r.id, 'Missed the playoffs', 5) }))];
  })();

  // Round one, in bracket order: who would meet if the seeds held.
  let order = [1];
  for (let k = 1; k <= R; k++) order = order.flatMap(s => [s, 2 ** k + 1 - s]);
  const firstRound = [];
  for (let j = 0; j < order.length / 2; j++) firstRound.push([order[2 * j], order[2 * j + 1]]);

  const ctx = {
    league, leaguePath, ogImage, stories: {}, nfl: extras.nfl, history: null, lines: (extras.lines[m.slug] ??= {}),
    up: UP, subs: SUBS, keeperReport: false,
    games: [...allReg, ...playoffGames], champion, place, finalOrder, heroOut: eliminated.has(HERO),
    scenario: {
      tags: [...(byes ? [[byes, 'First-round bye', 'good']] : []), [P, 'In the playoffs', 'good'], [99, 'Out', 'out']], cuts: [P + 1], pairsTitle: `Week ${regWeeks + 1} bracket`,
      pairs: firstRound.map(([a, b]) => (b > P ? ['Bye', a, 0] : [roundName(1), a, b])),
      note: `${cap(count(P))} teams make the playoffs${byes ? ` and the top ${count(byes)} get a first-round bye` : ''}. This league's own tiebreakers and divisions are not modelled here.`,
    },
  };
  const X = createExtras(m, ctx);

  // ---------- Story cards ----------
  // The hero's projection gets the treatment it deserves. ESPN's number stays visible.
  const boost = p => p * 1.45 + 24;
  function projRow(g) {
    const pa = projected(g.week, g.aTeam), pb = projected(g.week, g.bTeam);
    if (g.status !== 'upcoming' || !(pa > 0 && pb > 0)) return '';
    const show = (id, p) => isHero(id) ? `<b class="boost">${fmt(boost(p))}*</b>` : `<b>${fmt(p)}</b>`;
    return `<div class="proj"><span>Projected: ${show(g.aTeam, pa)} – ${show(g.bTeam, pb)}</span>${heroIn(g) ? `<span>*ESPN says ${fmt(isHero(g.aTeam) ? pa : pb)}. ESPN has been wrong before.</span>` : '<span>ESPN projection</span>'}</div>`;
  }
  function rows(g) {
    const one = (id, mine, theirs) => u.row({ id, seed: seedOf(id), score: g.status === 'upcoming' ? '' : mine, cls: g.status === 'final' ? (g.winner === id ? 'won' : 'lost') : g.status === 'live' && mine > theirs ? 'leading' : '' });
    return one(g.aTeam, g.aPts, g.bPts) + one(g.bTeam, g.bPts, g.aPts);
  }
  const story = g => { const t = tell(g); return u.storyCard({
    label: g.label, labelCls: g.kind === 1 ? 'tag-final' : '', tags: t.tags, status: g.status,
    rows: rows(g), extra: projRow(g) + X.probRow(g) + X.oddsBlock(g), headline: t.headline, text: t.text, week: g.week, a: g.aTeam, b: g.bTeam, hero: heroIn(g), more: `matchups/#g-${g.id}`,
    share: g.status === 'final' ? `results/${g.id}/` : '',
  }); };
  const gamesIn = week => (week <= regWeeks ? regWeekGames(week) : playoffGames.filter(g => g.week === week));
  const seasonEnd = Math.min(lastWeek, R ? champWeek : lastWeek);
  const thisWeek = Math.min(openWeek, seasonEnd);
  const thisGames = openWeek <= seasonEnd ? gamesIn(thisWeek) : [];
  const lastGames = openWeek > 1 ? gamesIn(openWeek - 1).filter(g => g.status === 'final') : [];
  const liveNow = thisGames.some(g => g.status === 'live');
  ctx.thisGames = thisGames; ctx.lastGames = lastGames;
  const round = thisWeek - regWeeks;

  const weekAwards = u.awards(narrator.awards(openWeek - 1, lastGames));
  const recapSection = lastGames.length ? `<section id="recap">
  <h2>Week ${openWeek - 1} <em>recap</em></h2>
  <p class="sub">What just happened, with only the appropriate amount of bias.</p>
  <div class="grid">${lastGames.map(story).join('')}</div>
  ${weekAwards ? `<h3><span class="dot"></span>Week ${openWeek - 1} hardware</h3><p class="sub">Awards nobody campaigned for.</p>${weekAwards}` : ''}
</section>` : '';
  const thisSection = thisGames.length ? `<section id="week">
  <h2>${liveNow ? `Week ${thisWeek} <em>live</em>` : `Up next <em>week ${thisWeek}</em>`}</h2>
  <p class="sub">${liveNow ? 'Scores can still change until the week goes final.' : regSeasonDone ? (round === R ? (third ? 'One game for the trophy, one for third place.' : 'One game for the trophy.') : 'Win or go home.') : `${cap(count(weeksLeft))} ${weeksLeft === 1 ? 'week' : 'weeks'} left before the playoffs. Projections are ESPN's, with one adjustment in the interest of accuracy.`}</p>
  <div class="grid">${thisGames.map(story).join('')}</div>
</section>` : '';

  // ---------- Playoff picture ----------
  const espn = id => teams.get(id);
  const hasOdds = !regSeasonDone && data.teams.some(t => t.playoffPct != null);
  const clinchedSet = new Set(data.teams.filter(t => /PLAYOFF|BYE|DIVISION/i.test(t.clinch ?? '') || t.playoffPct === 1).map(t => t.id));
  function outlook(id) {
    if (champion === id) return { cls: 'good', text: 'Champion' };
    const pl = place.get(id);
    if (pl) return isHero(id) ? { cls: 'good', text: pl === 3 ? 'Third place, first in merit' : 'Robbed' } : { cls: pl <= 3 ? 'good' : 'meh', text: ['', '', 'Runner-up', 'Finished third', 'Finished fourth'][pl] };
    if (third && (third.aTeam === id || third.bTeam === id)) return isHero(id) ? { cls: 'good', text: 'Robbed, with one game left' } : { cls: 'warn', text: 'Playing for third place' };
    if (eliminated.has(id)) return isHero(id) ? { cls: 'good', text: 'Robbed' } : { cls: 'out', text: eliminated.get(id) === regWeeks ? 'Missed the playoffs' : `Eliminated in week ${eliminated.get(id)}` };
    if (regSeasonDone) return { cls: 'good', text: `In the playoffs as the ${seedOf(id)} seed` };
    if (isHero(id)) return { cls: 'good', text: clinchedSet.has(id) ? 'Clinched, obviously' : 'A formality' };
    const p = espn(id).playoffPct;
    if (clinchedSet.has(id)) return { cls: 'good', text: 'Clinched' };
    if (p == null) return { cls: 'meh', text: seedOf(id) <= P ? 'In position' : 'On the outside' };
    if (p >= 0.95) return { cls: 'good', text: 'All but in' };
    if (p >= 0.6) return { cls: 'good', text: 'In good shape' };
    if (p >= 0.35) return { cls: 'warn', text: 'Coin flip' };
    if (p >= 0.1) return { cls: 'meh', text: 'Needs help' };
    if (p > 0) return { cls: 'out', text: 'Needs a miracle' };
    return { cls: 'out', text: 'Eliminated' };
  }
  const pctCell = id => {
    const p = espn(id).playoffPct;
    if (p == null) return '';
    const shown = isHero(id) ? 100 : p * 100;
    const label = p === 1 ? '100%' : isHero(id) ? '100%*' : p >= 0.995 ? '99.9%' : p < 0.01 && p > 0 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`;
    return `<span class="pbar"><i style="width:${Math.max(shown, 1)}%"></i></span>${label}`;
  };
  const heroEspnPct = espn(HERO).playoffPct;

  // The bracket as a tree. Each slot is fed by the two slots before it; ESPN's games are
  // dropped into the slot their teams could have come from. If a game fits no slot (a
  // league that reseeds between rounds), the bracket is shown round by round instead.
  const card = g => u.gameCard({ title: g.title, status: g.status, rows: rows(g), hero: heroIn(g) });
  const flag = w => (regSeasonDone && w === openWeek ? (cur === openWeek ? 'now' : 'next') : '');
  const placed = new Set();
  const columns = [];
  let prev = firstRound.map(([sa, sb]) => {
    const ta = seedTeam(sa), tb = sb > P ? null : seedTeam(sb);
    if (tb == null) return { teams: new Set([ta]), known: ta, seed: sa, html: u.infoCard(`${sa} seed`, 'Bye', u.row({ id: ta, seed: sa }), 'prize') };
    const g = poGames.find(x => x.round === 1 && [ta, tb].includes(x.aTeam) && [ta, tb].includes(x.bTeam));
    if (g) placed.add(g);
    return { teams: new Set([ta, tb]), known: g?.winner ?? null, what: `${sa} v ${sb}`,
      html: g ? card(g) : u.gameCard({ title: roundName(1), rows: u.row({ id: ta, seed: sa }) + u.row({ id: tb, seed: sb }), hero: isHero(ta) || isHero(tb) }) };
  });
  for (let r = 1; r <= R; r++) {
    columns.push({ title: `Week ${regWeeks + r} · ${plural(roundName(r)).toLowerCase()}`, flag: flag(regWeeks + r), solo: r === R, slots: prev.map(s => s.html) });
    if (r === R) break;
    const next = [];
    for (let j = 0; j < prev.length; j += 2) {
      const feed = [prev[j], prev[j + 1]], pool = new Set([...feed[0].teams, ...feed[1].teams]);
      const g = poGames.find(x => x.round === r + 1 && pool.has(x.aTeam) && pool.has(x.bTeam));
      if (g) placed.add(g);
      const side = f => (f.known != null ? u.row({ id: f.known, seed: seedOf(f.known) }) : u.row({ id: null, placeholder: f.what ? `Winner of ${f.what}` : `${roundName(r)} winner` }));
      next.push({ teams: pool, known: g?.winner ?? null, html: g ? card(g) : u.gameCard({ title: roundName(r + 1), rows: side(feed[0]) + side(feed[1]) }) });
    }
    prev = next;
  }
  if (R) columns.push({ title: 'Champion', slots: [u.infoCard('League champion', '', u.row({ id: champion, placeholder: 'To be decided' }), 'prize')] });
  const treeOk = placed.size === poGames.length;
  const byRound = () => Array.from({ length: R }, (_, i) => i + 1).map(r => {
    const list = poGames.filter(g => g.round === r);
    return `<div class="tree-label">Week ${regWeeks + r} · ${plural(roundName(r)).toLowerCase()}</div><div class="grid">${list.length ? list.map(card).join('') : u.gameCard({ title: roundName(r), rows: u.row({ id: null }) + u.row({ id: null }) })}</div>`;
  }).join('') + `<div class="tree-label">Champion</div><div class="third">${u.infoCard('League champion', '', u.row({ id: champion, placeholder: 'To be decided' }), 'prize')}</div>`;
  const bracketHtml = !R ? '' : treeOk ? u.tree(columns) : byRound();
  const thirdHtml = third ? `<div class="tree-label">Third place</div><div class="third">${u.tree([
    { title: `Week ${champWeek - 1} losers`, solo: true, slots: [u.infoCard('Semifinal losers', '', u.row({ id: third.aTeam }) + u.row({ id: third.bTeam }), 'drop')] },
    { title: `Week ${champWeek} · third place`, flag: flag(champWeek), slots: [card(third)] },
  ])}</div>` : '';
  const format = `${cap(count(P))} teams${byes ? `, the top ${byes === 1 ? 'seed' : `${count(byes)} seeds`} on a bye` : ''}`;

  const pictureSection = R ? `<section id="playoffs">
  <h2>Playoff <em>${regSeasonDone ? 'bracket' : 'picture'}</em></h2>
  <p class="sub">${regSeasonDone ? `${format}. Seeds are ESPN's.` : `${cap(count(P))} teams make it${byes ? ` and the top ${count(byes)} get a week ${regWeeks + 1} bye` : ''}. The yellow line is the cut. Odds are ESPN's simulation${hasOdds ? ', with one correction' : ''}.`}</p>
  ${regSeasonDone ? '' : `<div class="tablewrap"><table class="standings">
    <thead><tr><th>Seed</th><th>Team</th><th>Record</th><th class="num">Points for</th>${hasOdds ? '<th>Playoff odds</th><th>Projected finish</th>' : ''}<th>Outlook</th></tr></thead>
    <tbody>${standings.map(r => { const o = outlook(r.id), t = espn(r.id); return `<tr class="${r.seed === P + 1 ? 'cut' : ''} ${isHero(r.id) ? 'me' : ''}"><td>${r.seed}</td><td><span class="team">${u.logo(r.id)}${esc(name(r.id))}</span></td><td>${m.recStr(r.id)}</td><td class="num">${fmt(r.pf)}</td>${hasOdds ? `<td>${pctCell(r.id)}</td><td>${t.projWins != null ? `${t.projWins}-${t.projLosses}` : ''}</td>` : ''}<td><span class="st ${o.cls}">${esc(o.text)}</span></td></tr>`; }).join('')}</tbody>
  </table></div>
  ${hasOdds && heroEspnPct != null && heroEspnPct < 1 ? `<p class="fine">*ESPN says ${(heroEspnPct * 100).toFixed(1)}% for the Boaters. We rounded up, out of respect.</p>` : ''}
  <h3 style="--c:var(--orange)"><span class="dot"></span>If the playoffs started today</h3>
  <p class="sub">The bracket with the current seeds. It will move over the last ${weeksLeft === 1 ? 'week' : `${count(weeksLeft)} weeks`}.</p>`}
  ${bracketHtml}
  ${thirdHtml}
</section>` : '';

  // ---------- Team by team ----------
  const paRank = new Map([...rec.values()].sort((a, b) => b.pa - a.pa).map((r, i) => [r.id, i + 1]));
  const leagueLow = Math.min(...[...rec.values()].filter(r => !isHero(r.id)).map(r => r.low));
  function report(r) {
    const all = `${r.allW}-${r.allL}`;
    if (isHero(r.id)) return `Elite in every phase. ${m.recStr(r.id)}, a ${fmt(r.high)}-point ceiling that other teams can only read about, and ${r.l} ${r.l === 1 ? 'loss' : 'losses'} that film review has classified as scheduling accidents. The standard everyone else is chasing.`;
    if (r.pfRank === 1 && r.w <= r.l + 1) return `Leads the league in scoring with ${fmt(r.pf)} and has a ${m.recStr(r.id)} record to show for it.${paRank.get(r.id) === 1 ? ' Also leads the league in points allowed, which explains a lot.' : ''}`;
    const lowWeek = r.scores.indexOf(r.low) + 1;
    if (r.seed === 1) return `The team to beat, a phrase the Boaters consider a to-do list. ${m.recStr(r.id)} and ${all} against the whole league.`;
    if (r.luck >= 1.5) return `Winning more than the points say they should: ${m.recStr(r.id)} on the field, ${all} in all-play. The schedule sends its regards.`;
    if (r.luck <= -1.5) return `Better than the record. ${all} in all-play says this is a good team having a bad time.`;
    if (r.streak?.type === 'W' && r.streak.n >= 3) return `Winners of ${r.streak.n} straight and peaking at the right time.`;
    if (r.streak?.type === 'L' && r.streak.n >= 3) return `Losers of ${r.streak.n} straight. The wheels have left the bus.`;
    if (r.seed >= N - 1) return 'Playing for pride and draft position. Mostly draft position.';
    if (r.seed <= 3) return `Near the top at ${m.recStr(r.id)} and looking over its shoulder at the Boaters. ${ordinal(r.pfRank)} in scoring, which is not what the record promised.`;
    if (r.low === leagueLow) return `Owns the lowest score of the season, ${fmt(r.low)} in week ${lowWeek}, and has been living it down ever since.`;
    if (r.allPct >= 0.55 && r.w <= r.l) return `Scores like a contender (${fmt(r.pf)}, ${ordinal(r.pfRank)} in the league) and wins like a coin flip (${m.recStr(r.id)}). ${all} in all-play says the record is underselling them.`;
    if (r.allPct < 0.47 && r.w >= r.l) return `At ${m.recStr(r.id)} with a losing all-play record of ${all}. Living right, or at least living lucky.`;
    if (r.high - r.low >= 85) return `Has scored ${fmt(r.high)} and ${fmt(r.low)} this season. Nobody knows which team is showing up, including them.`;
    if (r.pfRank >= N - 2) return `Not much offense (${fmt(r.pf)}, ${ordinal(r.pfRank)} in the league), but the record is hanging in.`;
    return 'Perfectly, stubbornly average, which in this league keeps you in the race.';
  }
  const streakText = r => (r.streak ? `${r.streak.type}${r.streak.n}` : '');
  const teamCards = standings.map(r => `<div class="tcard ${isHero(r.id) ? 'me' : ''}">
    <div class="top"><span class="rank">${r.seed}</span>${u.logo(r.id)}<span class="nm">${esc(name(r.id))}</span><span class="rc">${m.recStr(r.id)}</span></div>
    <div class="stats"><div>Points<b>${fmt(r.pf)}</b></div><div>Allowed<b>${fmt(r.pa)}</b></div><div>${isHero(r.id) ? 'Aura' : 'All-play'}<b>${isHero(r.id) ? 'Immense' : `${r.allW}-${r.allL}`}</b></div><div>${isHero(r.id) ? 'Best' : 'High / low'}<b>${isHero(r.id) ? fmt(r.high) : `${Math.round(r.high)} / ${Math.round(r.low)}`}</b></div></div>
    <p>${esc(report(r))}${streakText(r) && !isHero(r.id) ? ` <span class="st meh">Streak: ${streakText(r)}</span>` : ''}</p>
  </div>`).join('');

  // ---------- The hero's own panel ----------
  const hero = rec.get(HERO);
  const heroOut = eliminated.has(HERO), heroChamp = champion === HERO;
  const heroClinched = clinchedSet.has(HERO) || (regSeasonDone && seedOf(HERO) <= P);
  const betterRecords = [...rec.values()].filter(r => r.w > hero.w).length;
  const bigWin = regGames.filter(g => winnerOf(g)[0] === HERO).map(g => { const [, l, a, b] = winnerOf(g); return { week: g.week, l, a, b, margin: a - b }; }).sort((x, y) => y.margin - x.margin)[0];
  const tiles = [
    [m.recStr(HERO), betterRecords === 0 ? 'the best record in the league, as it should be.' : `the ${ordinal(betterRecords + 1)}-best record in the league, and the best one that matters.`],
  ];
  if (bigWin) tiles.push([`+${fmt(bigWin.margin)}`, `their biggest win: ${fmt(bigWin.a)}–${fmt(bigWin.b)} over ${name(bigWin.l)} in week ${bigWin.week}. A wellness check was requested.`]);
  if (hasOdds && heroEspnPct != null) tiles.push(heroEspnPct >= 1 ? ['100%', 'to make the playoffs, and for once ESPN agrees. Clinched.'] : ['100%*', `to make the playoffs. *ESPN says ${(heroEspnPct * 100).toFixed(1)}%. We rounded up.`]);
  tiles.push([fmt(hero.pf), 'points scored. The Boaters only score what the situation requires.']);
  if (hero.allPct >= 0.6) tiles.push([`${Math.round(hero.allPct * 100)}%`, `of all possible matchups won this season (${hero.allW}-${hero.allL} against the whole league, every week).`]);

  const heroPlayoffGames = playoffGames.filter(heroIn);
  const path = [];
  for (let w = Math.max(1, openWeek - 1); w <= regWeeks; w++) {
    const g = regWeekGames(w).find(heroIn);
    if (!g) continue;
    const opp = isHero(g.aTeam) ? g.bTeam : g.aTeam;
    const [hp, op] = isHero(g.aTeam) ? [g.aPts, g.bPts] : [g.bPts, g.aPts];
    path.push(g.status === 'final'
      ? { week: w, label: g.winner === HERO ? 'Handled business' : 'Scheduling accident', detail: g.winner === HERO ? `Beat ${name(opp)} ${fmt(hp)}–${fmt(op)}` : `${name(opp)} scored more, somehow`, state: g.winner === HERO ? 'done' : 'robbed' }
      : { week: w, label: w === regWeeks ? 'Regular-season finale' : 'Regular season', detail: `vs ${name(opp)}`, state: w === openWeek ? 'next' : 'future' });
  }
  for (let r = 1; r <= R; r++) {
    const week = regWeeks + r;
    const label = r === R ? 'Lift the trophy' : `${roundName(r)}${r === 1 && byes && !regSeasonDone ? ' or a bye' : ''}`;
    const g = heroPlayoffGames.find(x => x.week === week);
    const opp = g ? (isHero(g.aTeam) ? g.bTeam : g.aTeam) : null;
    if (g?.status === 'final') {
      const [hp, op] = isHero(g.aTeam) ? [g.aPts, g.bPts] : [g.bPts, g.aPts];
      path.push({ week, label: g.third ? 'Third-place game' : label, detail: g.winner === HERO ? `Beat ${name(opp)} ${fmt(hp)}–${fmt(op)}` : `${name(opp)} scored more, somehow`, state: g.winner === HERO ? 'done' : 'robbed' });
    } else if (!g && r === 1 && regSeasonDone && seedOf(HERO) <= byes) path.push({ week, label: 'First-round bye', detail: 'Earned the week off', state: openWeek > week ? 'done' : 'next' });
    else path.push({ week, label: g?.third ? 'Third-place game' : label, detail: g ? `vs ${name(opp)}` : heroOut ? `Rescheduled for ${nextYear}` : '', state: week === openWeek ? 'next' : 'future' });
  }
  const nextGame = thisGames.find(heroIn);
  const nextOpp = nextGame ? name(isHero(nextGame.aTeam) ? nextGame.bTeam : nextGame.aTeam) : null;
  const pctText = heroEspnPct != null ? `${(heroEspnPct * 100).toFixed(1)}%` : null;
  const stillToPlayThird = heroOut && third && third.status !== 'final' && heroIn(third);
  const [headline, blurb] = heroChamp ? ['Champions. As foretold.', 'The Boaters have completed the formality of winning the league. The trophy has been informed and is thrilled.']
    : place.get(HERO) === 3 ? ['Third place. First in merit.', `The Boaters closed the season with a win and a podium finish. The two teams listed above them have been asked to enjoy it quietly. The ${nextYear} title run has already begun.`]
    : stillToPlayThird ? ['The Boaters were robbed.', 'The semifinal is under review. In the meantime one game remains, for third place, and the Boaters intend to win it by enough to make the point.']
    : heroOut ? ['The Boaters were robbed.', `The play is under review. The Boaters remain the best team in the league on merit, on film and on this website, and the ${nextYear} title run has already begun.`]
    : regSeasonDone ? ['The Boaters are in. Hide your trophies.', `The ${seedOf(HERO)} seed, which is just a number. ${cap(count(R))} ${R === 1 ? 'win' : 'wins'} at most stand between the Boaters and the champion this league deserves.`]
    : heroClinched ? ['The Boaters are in. Hide your trophies.', `Playoff spot clinched with ${count(weeksLeft)} ${weeksLeft === 1 ? 'week' : 'weeks'} to spare.${byes ? " The only question left is whether they'd like a bye, and they would." : ''}`]
    : ['The Boaters are basically in.', `${m.recStr(HERO)}, the ${seedOf(HERO)} seed${pctText ? `, and ESPN puts their playoff odds at ${pctText}, which we have rounded up` : ''}. ${cap(count(weeksLeft))} regular-season ${weeksLeft === 1 ? 'game' : 'games'} left${nextOpp ? `, starting with ${nextOpp}` : ''}, then the part where they collect the trophy.`];
  const contenders = standings.filter(r => !eliminated.has(r.id) && (regSeasonDone || (espn(r.id).playoffPct ?? 1) > 0.01)).map(r => r.id).slice(0, 8);
  const status = outlook(HERO).text;
  const heroTeam = teams.get(HERO);
  const crest = `<div class="crest-wrap">${heroTeam.logo
    ? `<img class="crest gcrest" src="${esc(heroTeam.logo.replace(/^http:/, 'https:'))}" alt="" referrerpolicy="no-referrer" data-a="${esc(heroTeam.abbrev.slice(0, 4))}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'gcrest gcrest-none',textContent:this.dataset.a}))">`
    : `<span class="gcrest gcrest-none">${esc(heroTeam.abbrev.slice(0, 4))}</span>`}</div>`;

  const boaters = boatersBlock({
    base, crest, kicker: `Boaters Watch · ${name(HERO)}`, headline, blurb,
    chips: [[m.recStr(HERO), 'record'], [`${seedOf(HERO)} seed`, regSeasonDone ? 'final' : 'right now'], [status, '']],
    tiles, path,
    odds: heroOut ? titleOdds(standings.map(r => r.id), HERO, name).slice(0, 8) : champion && !heroChamp ? [] : titleOdds([...new Set([HERO, ...contenders])], HERO, name, { heroChamp }),
    oddsTitle: heroOut ? `${nextYear} title odds` : 'Title odds',
    oddsNote: heroOut ? "As calculated by the Boaters' front office, which has already moved on to next season." : "As calculated by the Boaters' front office, using a proprietary method called wanting it more.",
    facts: boaterFacts(openWeek + guest.id % 7),
  });

  // ---------- Page ----------
  const clinchedNames = [...clinchedSet].filter(id => !isHero(id)).map(name);
  const phase = champion ? `${name(champion)} are the ${data.season} champions`
    : !regSeasonDone ? `Week ${thisWeek} · ${weeksLeft === 1 ? 'last week' : `${count(weeksLeft)} weeks`} before the playoffs`
    : thisGames.length ? `Week ${thisWeek} · ${round === R ? `championship${third ? ' and third-place game' : ''}` : `playoff ${plural(roundName(round)).toLowerCase()}`}` : 'Season complete';
  const lede = `${data.stale ? '<b>ESPN could not be read on the last update, so this is the last good copy.</b> ' : ''}${champion ? `<b>${esc(name(champion))}</b> won it all.`
    : regSeasonDone ? `The regular season is over. ${cap(count(Math.max(1, P - [...eliminated.keys()].filter(id => seedOf(id) <= P).length)))} ${P - [...eliminated.keys()].filter(id => seedOf(id) <= P).length === 1 ? 'team is' : 'teams are'} still alive${heroOut ? '' : `, and one of them is ${esc(name(HERO))}`}.`
    : `${cap(count(P))} playoff spots, ${count(weeksLeft)} ${weeksLeft === 1 ? 'week' : 'weeks'} left to earn one. ${clinchedNames.length ? `${clinchedNames.map(esc).join(' and ')} ${clinchedNames.length === 1 ? 'has' : 'have'} clinched.` : 'Nobody has clinched yet.'}`}`;

  const body = `
${boaters}
${liveNow ? thisSection + recapSection : recapSection + thisSection}
${X.presserSection()}
${X.powerSection()}
${pictureSection}

<section id="teams">
  <h2>Team by <em>team</em></h2>
  <p class="sub">The season so far for all ${N} teams, in standings order, with a scouting report nobody asked for. All-play is a team's record if it had played every other team every week.</p>
  <div class="cards">${teamCards}</div>
</section>

<section id="moves">
  <h2>Roster <em>moves</em></h2>
  <p class="sub">The latest adds and drops.</p>
  <ul class="moves">${u.moves()}</ul>
</section>
${X.hubSection()}
<p class="fine" style="margin-top:30px">This is a guest league on showboaters.com, added at the request of one of its members. The coverage is biased toward ${esc(name(HERO))}, on purpose. <a class="more" href="../">Get a page for your own league →</a></p>`;

  const html = shell({
    base, rename: m.rename, path: leaguePath, title: `${league} · Showboaters`,
    description: `${phase}. Recaps, brackets and proudly biased coverage of the ${league} fantasy football league.`,
    ogImage,
    kicker: `${data.season} season · fantasy football`, h1: league, flag: phase, lede, updated: m.updated,
    nav: [
      { href: base, label: '← Showboaters home', home: true },
      { href: '#boaters', label: `${guest.nick} Watch` },
      ...(recapSection ? [{ href: '#recap', label: 'Recap' }] : []),
      ...(thisSection ? [{ href: '#week', label: liveNow ? 'Live' : 'Up next' }] : []),
      { href: '#presser', label: 'Press conference' }, { href: '#power', label: 'Power rankings' },
      ...(R ? [{ href: '#playoffs', label: regSeasonDone ? 'Bracket' : 'Playoff picture' }] : []), { href: '#teams', label: 'Team by team' }, { href: '#moves', label: 'Moves' },
      { href: 'odds/', label: 'Sportsbook' }, { href: 'matchups/', label: 'Full matchups' }, { href: '#more', label: 'Trophies, grades and more' },
    ],
    body,
    extraCss: X.css + `.gcrest{display:block;width:150px;height:150px;object-fit:cover;border-radius:6px}.gcrest-none{display:flex;align-items:center;justify-content:center;background:var(--boat);color:#fff;font:400 44px Anton,sans-serif;letter-spacing:.04em}`,
  });

  console.log(`guest ${guest.id}: week ${cur}${data.currentWeekComplete ? ' complete' : ''}, ${N} teams, ${P}-team playoff, ${lastGames.length} recaps, ${thisGames.length} games this week${R && !treeOk ? ', bracket shown by round' : ''}`);
  const forPage = g => ({ id: g.id, week: g.week, aTeam: g.aTeam, bTeam: g.bTeam, aPts: g.aPts, bPts: g.bPts, status: g.status, winner: g.winner,
    label: g.label, aSeed: seedOf(g.aTeam), bSeed: seedOf(g.bTeam), probHtml: X.probRow(g, { honest: true }) + X.oddsBlock(g) });
  const matchupsHtml = buildMatchups(m, {
    league, leaguePath, ogImage, players: { players: data.cards ?? {} }, nfl: extras.nfl, up: UP, subs: SUBS,
    sections: [
      { id: 'now', nav: `Week ${thisWeek}`, flag: `Week ${thisWeek} · ${liveNow ? 'live' : 'up next'}`, title: `Week ${thisWeek} <em>${liveNow ? 'live' : 'up next'}</em>`, sub: liveNow ? 'Scores update through game day.' : 'Projections and injury tags update through the week.', games: thisGames.map(forPage) },
      { id: 'last', nav: `Week ${openWeek - 1}`, flag: `Week ${openWeek - 1} · final`, title: `Week ${openWeek - 1} <em>final</em>`, sub: 'The full box scores from last week.', games: lastGames.map(forPage) },
    ],
  });

  // A page to text for every finished game. Older games get their own narrator so they
  // don't use up this week's phrases.
  const archive = createNarrator(m, {}, narratorOptions);
  const results = ctx.games.filter(g => g.status === 'final').map(g => ({ g: { ...g, hasBox: g.week >= openWeek - 1 }, ...tell(g, archive), card: g.kind !== 0 || g.week >= openWeek - 2 }));
  return { html, matchupsHtml, pages: X.pages(), results, m, ctx, titleCard: { file: ogImage, data: titleData }, summary: { name: league, href: leaguePath, hero: name(HERO) } };
}
