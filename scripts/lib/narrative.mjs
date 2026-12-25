// Writes the commentary: a headline and story for each game (a recap once it is final, a
// preview before it starts, a short line while it is being played), plus the weekly intro,
// awards and team reports.
//
// Hand-written pieces in content/stories.json win when they still match the facts.
// Everything else is assembled from phrase pools. A phrase is chosen by a hash of the game,
// so the wording stays the same between rebuilds, and no phrase is used twice on one page.
//
// House rule: the hero team (the Boaters) is never criticised, win or lose.
import { esc, fmt } from './core.mjs';

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// A game is { id, week, aTeam, bTeam, aPts, bPts, status, winner?, win?, lose? }.
// win/lose are optional phrases for what the result means ("is eliminated").
// after(g) may return an extra closing sentence, such as the teams' new records.
// seedFor(g, id) may give the seed to quote for a team in a particular game.
export function createNarrator(model, stories, { after, seedFor } = {}) {
  const { name, seedOf, starters, bench, regMeeting, pts, heroId, slug } = model;
  const season = model.data.season;
  const seed = (g, id) => seedFor?.(g, id) ?? seedOf(id);
  const used = new Map();
  // Deterministic choice that skips phrases already used on this page.
  function pick(pool, key) {
    if (!used.has(pool)) used.set(pool, new Set());
    const taken = used.get(pool);
    let i = hash(key) % pool.length;
    for (let n = 0; n < pool.length && taken.has(i); n++) i = (i + 1) % pool.length;
    taken.add(i);
    return pool[i];
  }
  const B = id => `<b>${esc(name(id))}</b>`;
  const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const handWritten = text => esc(text).replace(/\{t(\d+)\}/g, (m, id) => B(Number(id)));
  const plainNames = text => esc(text.replace(/\{t(\d+)\}/g, (m, id) => name(Number(id))));
  const book = stories?.[slug]?.[String(season)] ?? {};
  const recapFor = g => { const hw = book.recaps?.[g.id]; return hw && hw.winner === g.winner ? hw : null; };
  const previewFor = g => { const hw = book.previews?.[g.id]; return hw && hw.teams?.length === 2 && hw.teams.includes(g.aTeam) && hw.teams.includes(g.bTeam) ? hw : null; };

  function facts(g) {
    const aWon = g.winner != null ? g.winner === g.aTeam : g.aPts >= g.bPts;
    const [w, l, wp, lp] = aWon ? [g.aTeam, g.bTeam, g.aPts, g.bPts] : [g.bTeam, g.aTeam, g.bPts, g.aPts];
    const byPts = id => [...starters(g.week, id)].sort((x, y) => y.pts - x.pts);
    const wStar = byPts(w)[0];
    const lDud = byPts(l).filter(p => p.pos !== 16 && p.pos !== 5).at(-1);
    const lBench = [...bench(g.week, l)].sort((x, y) => y.pts - x.pts)[0];
    const ws = seed(g, w), ls = seed(g, l);
    return { w, l, wp, lp, ws, ls, margin: wp - lp, upset: ws - ls >= 2, wStar, lDud, lBench };
  }
  const vars = (f, bold = true) => ({
    W: bold ? B(f.w) : esc(name(f.w)), L: bold ? B(f.l) : esc(name(f.l)),
    wp: fmt(f.wp), lp: fmt(f.lp), m: fmt(f.margin), ws: f.ws, ls: f.ls,
  });

  // ---------- Recaps ----------
  const BLOWOUT = [
    "{W} didn't beat {L} so much as repossess them. {wp}–{lp}, and it wasn't that close.",
    "Somebody check on {L}. {W} hung {wp} on them and won by {m}, the fantasy equivalent of being asked to leave the stadium.",
    "{W} {wp}, {L} {lp}. The mercy rule isn't in the league constitution, but it came up.",
    "This one was over by the late-afternoon games. {W} won by {m}, and {L} spent Sunday night googling 'can you forfeit retroactively.'",
    "{W} beat {L} by {m}. Film study of this game has been rated unsuitable for younger viewers.",
    "There were two teams in this game, technically. {W} {wp}, {L} {lp}.",
  ];
  const UPSET = [
    "Seeds are just numbers, and {W} can't count. The {ws} seed walked into the {ls} seed's house and left with the furniture, {wp}–{lp}.",
    "Nobody had {W} here. The {ws} seed took down the {ls} seed {wp}–{lp}, and now everyone has to pretend they saw it coming.",
    "File this under 'that's why they play the games.' {W}, the {ws} seed, over {L}, the {ls} seed, {wp}–{lp}.",
    "The {ls} seed had a plan. The {ws} seed had {wp} points. {W} over {L}, and the bracket people are upset.",
    "{L} was supposed to win this. {W} was not informed. {wp}–{lp}.",
  ];
  const CLOSE = [
    "{W} survived {L} by {m}. Survived is the word. {wp}–{lp}, decided by roughly one garbage-time catch.",
    "{m} points. That's all that separated {W} from {L}, and one of them will be thinking about it until August.",
    "{W} {wp}, {L} {lp}. Somewhere a kicker has no idea what he did to this league.",
    "{W} won by {m}, a margin you could cover with one checkdown. {L} is currently re-reading its lineup like a breakup text.",
    "A {m}-point game. {W} gets the win. {L} gets a story it will tell at every draft for the next ten years.",
  ];
  const SOLID = [
    "{W} took care of {L}, {wp}–{lp}. No drama, no notes.",
    "{W} handled business against {L}, {wp}–{lp}, a win as solid as it was unglamorous.",
    "{L} hung around for a while. {W} was just better, {wp}–{lp}.",
    "{W} {wp}, {L} {lp}. A professional, slightly boring win, like a fullback dive on third and one.",
    "{W} beat {L} by {m} and never really looked worried. {L} never really looked dangerous. It worked out for one of them.",
    "Not every win is art. {W} over {L}, {wp}–{lp}, and everyone was home by dinner.",
  ];
  const STAR = [
    "{p} did the heavy lifting with {x}.",
    "{p} went off for {x}.",
    "Send the game ball to {p} ({x}).",
    "{p} put up {x} and carried everyone else to the car.",
    "The offense was {p}, who scored {x}. The rest were there for moral support.",
    "{p}: {x}. That's the recap.",
  ];
  const DUD = [
    "{L} got {x} from {p}, which is hard to do on purpose.",
    "{p} gave {L} {x}. Thoughts and prayers.",
    "{p} scored {x} for {L} and has been asked to turn in his playbook.",
    "A moment of silence for {L}, who started {p} and received {x} in return.",
  ];
  const BENCH = [
    "Meanwhile {p} put up {x} on the {L} bench, waving.",
    "{p} scored {x} for {L}. From the bench. Nobody wants to talk about it.",
    "{L} left {p} and {x} points on the bench, a decision now under internal review.",
    "The best player on {L} this week was {p} ({x}), who watched from the bench with a headset on.",
  ];
  const HERO_WIN = [
    "The Boaters did Boater things. {W} {wp}, {L} {lp}, and the only surprise is that {L} kept it within {m}.",
    "Another week, another clinic. The Boaters put {wp} on {L} and made it look like a walkthrough.",
    "{L} showed up, which was brave. The Boaters won {wp}–{lp} and were gracious about it, as champions are.",
    "The Boaters won {wp}–{lp}. {L} has asked for the film. The Boaters have asked them not to watch it alone.",
  ];
  const HERO_WIN_UGLY = [
    "Champions win ugly. The Boaters beat {L} {wp}–{lp} without needing to break a sweat or, frankly, score very much. It's called game management.",
    "The Boaters held {L} to {lp} through sheer intimidation and won {wp}–{lp}. Scoring more than necessary is showing off.",
    "The Boaters scored exactly as many points as the situation required, plus {m} for style. {wp}–{lp} over {L}.",
  ];
  const HERO_LOSS = [
    "The scoreboard claims {W} {wp}, Boaters {lp}. League sources describe the result as 'technically official.' The Boaters remain the best team in the league by every measure that matters, including this website's.",
    "{W} finished with more points than the Boaters, {wp}–{lp}, in what historians will call an officiating error. The Boaters' greatness is not up for review.",
    "The play is under review. Early reports have {W} at {wp} and the Boaters at {lp}, but the replay booth has been on the phone for a while now and nobody is ruling anything out.",
  ];

  function recap(g) {
    const hw = recapFor(g);
    if (hw) return handWritten(hw.text);
    const f = facts(g), v = vars(f), key = `${slug}-${season}-${g.id}`;
    const parts = [];
    if (f.w === heroId) {
      parts.push(fill(pick(f.wp < 90 ? HERO_WIN_UGLY : HERO_WIN, key), v));
      if (f.wStar) parts.push(fill(pick(STAR, key + 's'), { p: esc(f.wStar.name), x: fmt(f.wStar.pts) }));
      if (g.win) parts.push(`${B(heroId)} ${g.win}.`);
    } else if (f.l === heroId) {
      parts.push(fill(pick(HERO_LOSS, key), v));
    } else {
      const pool = f.upset ? UPSET : f.margin >= 40 ? BLOWOUT : f.margin < 8 ? CLOSE : SOLID;
      parts.push(fill(pick(pool, key), v));
      if (f.upset && f.margin >= 40) parts.push(`By ${v.m}.`);
      if (f.wStar) parts.push(fill(pick(STAR, key + 's'), { p: esc(f.wStar.name), x: fmt(f.wStar.pts) }));
      if (f.lDud && f.lDud.pts <= 2) parts.push(fill(pick(DUD, key + 'd'), { L: v.L, p: esc(f.lDud.name), x: fmt(f.lDud.pts) }));
      else if (f.lBench && f.lBench.pts >= 15) parts.push(fill(pick(BENCH, key + 'b'), { L: v.L, p: esc(f.lBench.name), x: fmt(f.lBench.pts) }));
      if (g.win) parts.push(`${esc(name(f.w))} ${g.win}; ${esc(name(f.l))} ${g.lose}.`);
    }
    const extra = after?.(g, f);
    if (extra) parts.push(extra);
    return parts.join(' ');
  }

  // ---------- Previews ----------
  const LEAD = [
    'Circle it.',
    "Somebody's week is about to get ruined.",
    'Win and keep going. Lose and start explaining.',
    'No more warm-ups.',
    'Cancel your plans.',
    'This is the one the group chat will be loud about.',
    'Two teams enter. One leaves with something to post.',
    'Clear the calendar and charge the phone.',
  ];
  const FORM_HOT = [
    '{hot} comes in hot off {hp}; {cold} managed {cp} and would like to move on.',
    '{hot} just scored {hp}. {cold} just scored {cp}. Only one of them is sleeping well.',
    'Recent form favors {hot} ({hp} last week) over {cold} ({cp}), for whatever recent form is worth in this league, which is nothing.',
  ];
  const FORM_EVEN = [
    'Last week it was {a1} for {A} and {b1} for {B}, so call it even.',
    '{A} scored {a1} last week and {B} scored {b1}, which tells us these teams are evenly matched or equally confused.',
    'Both teams landed within a few points of each other last week ({a1} and {b1}). Flip a coin, then blame the coin.',
  ];
  const HERO_CLOSER = ['Buckle the chinstrap.', 'Bring a helmet.', 'The clock is already running.', 'Kickoff cannot come soon enough.', 'Hydrate accordingly.'];

  function preview(g) {
    const hw = previewFor(g);
    if (hw) return handWritten(hw.text);
    const key = `${slug}-${season}-${g.id}-p`;
    const met = regMeeting(g.aTeam, g.bTeam, g.week);
    const parts = [];
    if (g.aTeam === heroId || g.bTeam === heroId) {
      const opp = g.aTeam === heroId ? g.bTeam : g.aTeam;
      if (met && met.winner === opp) parts.push(`Back in week ${met.week}, ${B(opp)} finished with more points than the Boaters, ${fmt(met.wp)}–${fmt(met.lp)}. The Boaters remember. The Boaters always remember.`);
      else if (met) parts.push(`The Boaters already beat ${B(opp)} once, ${fmt(met.wp)}–${fmt(met.lp)} in week ${met.week}. Consider this the encore.`);
      else parts.push(`${B(opp)} drew the Boaters. Condolences have been sent.`);
      if (g.win) parts.push(`With a win, ${esc(name(heroId))} ${g.win}.`);
      parts.push(pick(HERO_CLOSER, key));
      return parts.join(' ');
    }
    parts.push(pick(LEAD, key));
    parts.push(`${B(g.aTeam)}, the ${seed(g, g.aTeam)} seed, against ${B(g.bTeam)}, the ${seed(g, g.bTeam)} seed.`);
    if (met) parts.push(`They met in week ${met.week} and ${esc(name(met.winner))} won ${fmt(met.wp)}–${fmt(met.lp)}.`);
    const la = pts(g.week - 1, g.aTeam), lb = pts(g.week - 1, g.bTeam);
    if (la > 0 && lb > 0) {
      const [hot, cold, hp, cp] = la >= lb ? [g.aTeam, g.bTeam, la, lb] : [g.bTeam, g.aTeam, lb, la];
      parts.push(hp - cp >= 20
        ? fill(pick(FORM_HOT, key + 'f'), { hot: esc(name(hot)), cold: esc(name(cold)), hp: fmt(hp), cp: fmt(cp) })
        : fill(pick(FORM_EVEN, key + 'f'), { A: esc(name(g.aTeam)), B: esc(name(g.bTeam)), a1: fmt(la), b1: fmt(lb) }));
    }
    if (g.win) parts.push(`The winner ${g.win}; the loser ${g.lose}.`);
    return parts.join(' ');
  }

  // ---------- In progress ----------
  function live(g) {
    const f = facts(g), v = vars(f);
    if (f.w === heroId) return `Boaters up ${v.wp}–${v.lp} on ${v.L}. As expected.${g.win ? ` If it holds, ${esc(name(heroId))} ${g.win}.` : ''}`;
    if (f.l === heroId) return `The Boaters are letting ${v.W} feel hopeful, ${v.wp}–${v.lp}. It's a kindness. Plenty of football left.`;
    const verb = f.margin >= 40 ? 'is running away from' : f.margin >= 20 ? 'has a comfortable lead on' : f.margin < 5 ? 'is barely ahead of' : 'leads';
    return `${v.W} ${verb} ${v.L}, ${v.wp}–${v.lp}${f.upset ? `, and the ${v.ws} seed is on course to knock off the ${v.ls} seed` : ''}.${g.win ? ` If it holds, ${esc(name(f.w))} ${g.win} and ${esc(name(f.l))} ${g.lose}.` : ''}`;
  }

  const story = g => g.status === 'final' ? recap(g) : g.status === 'live' ? live(g) : preview(g);

  // ---------- Headlines ----------
  const HL = {
    blowout: ['{W} {wp}, Mercy 0', 'Somebody Stop the Fight', '{L} Has Left the Building', 'A Public Service Announcement From {W}'],
    upset: ['The {ws} Seed Did What Now', 'Chalk Is for Sidelines', '{W} Did Not Read the Script', 'Nobody Had This One'],
    close: ["{m} Points. That's the Whole Game.", 'Decided by a Rounding Error', '{L} Will Be Thinking About This One', 'One Catch Away'],
    solid: ['{W} Punches the Clock', 'No Drama, Just Points', '{W} Takes Care of Business', 'Nothing to See Here, Except a Win', 'A Tidy Bit of Work by {W}'],
    heroWin: ['Boaters Do Boater Things', 'Another Week, Another Clinic', 'As Expected', 'The Standard Is the Standard'],
    heroLoss: ['Play Under Review', 'Scoreboard Malfunction Suspected', 'Officials Still Conferring'],
    preview: ['Circle It', 'Popcorn Game', 'Handle With Care', 'Appointment Viewing', 'No More Warm-Ups', 'Somebody Is Going Home Mad'],
    heroPreview: ['The Boaters Are on the Schedule', 'Condolences in Advance', 'Bring a Helmet'],
  };
  function headline(g) {
    const hw = g.status === 'final' ? recapFor(g) : g.status === 'upcoming' ? previewFor(g) : null;
    if (hw?.headline) return plainNames(hw.headline);
    const key = `${slug}-${season}-${g.id}-h`;
    const hero = g.aTeam === heroId || g.bTeam === heroId;
    if (g.status === 'live') return hero ? 'Boaters at Work' : 'In Progress';
    if (g.status === 'upcoming') return pick(hero ? HL.heroPreview : HL.preview, key);
    const f = facts(g);
    const pool = f.w === heroId ? HL.heroWin : f.l === heroId ? HL.heroLoss : f.upset ? HL.upset : f.margin >= 40 ? HL.blowout : f.margin < 8 ? HL.close : HL.solid;
    return fill(pick(pool, key), vars(f, false));
  }

  // ---------- Labels ----------
  function tags(g) {
    const hero = g.aTeam === heroId || g.bTeam === heroId;
    if (g.status === 'upcoming') return hero ? ['Boaters game'] : [];
    const f = facts(g), out = [];
    if (g.status === 'final' && f.w === heroId) out.push('Boaters win');
    else if (hero) out.push('Boaters game');
    if (f.l !== heroId) {
      if (f.upset) out.push('Upset');
      if (f.margin >= 40) out.push('Blowout');
      else if (f.margin < 8 && !hero) out.push('Nail-biter');
    }
    return out;
  }

  // ---------- Weekly extras ----------
  // The paragraph that opens a section. kind is 'recap' or 'preview'.
  const lead = (kind, week) => { const t = book.weeks?.[String(week)]?.[`${kind}Lead`]; return t ? handWritten(t) : ''; };

  // Weekly awards: hand-written ones if there are any, otherwise a few safe automatic ones.
  function awards(week, games) {
    const hw = book.weeks?.[String(week)]?.awards;
    if (hw?.length) return hw.map(a => ({ title: a.title, who: plainNames(a.who), text: handWritten(a.text) }));
    const finals = games.filter(g => g.status === 'final');
    if (!finals.length) return [];
    const ids = finals.flatMap(g => [g.aTeam, g.bTeam]);
    const out = [];
    const players = ids.flatMap(id => starters(week, id).map(p => ({ ...p, team: id }))).sort((a, b) => b.pts - a.pts);
    if (players[0]) out.push({ title: 'Game ball', who: esc(players[0].name), text: `${fmt(players[0].pts)} points for ${B(players[0].team)}. The rest of the roster sends its thanks.` });
    const byScore = ids.map(id => ({ id, p: pts(week, id) })).sort((a, b) => b.p - a.p);
    out.push({ title: 'High score', who: esc(name(byScore[0].id)), text: `${fmt(byScore[0].p)} points, the most of anyone this week. Please act like you've been there.` });
    const low = byScore.filter(x => x.id !== heroId).at(-1);
    if (low && low.id !== byScore[0].id) out.push({ title: 'Witness protection', who: esc(name(low.id)), text: `${fmt(low.p)} points. We are legally required to report this.` });
    const benched = ids.filter(id => id !== heroId).flatMap(id => bench(week, id).map(p => ({ ...p, team: id }))).sort((a, b) => b.pts - a.pts)[0];
    if (benched && benched.pts >= 15) out.push({ title: 'Best seat in the house', who: esc(benched.name), text: `${fmt(benched.pts)} points from the ${B(benched.team)} bench. Great view from there.` });
    const close = finals.map(g => ({ g, f: facts(g) })).filter(x => x.f.l !== heroId).sort((a, b) => a.f.margin - b.f.margin)[0];
    if (close && close.f.margin < 10) out.push({ title: 'Heart-rate monitor', who: `${esc(name(close.f.w))} by ${fmt(close.f.margin)}`, text: `The closest game of the week, over ${B(close.f.l)}. Somebody aged a year on Monday night.` });
    return out;
  }

  // A hand-written scouting report, valid only for the week it was written for.
  const teamReport = (id, openWeek) => (book.teamReports?.week === openWeek ? book.teamReports.reports?.[String(id)] ?? null : null);

  return { story, headline, tags, lead, awards, teamReport };
}
