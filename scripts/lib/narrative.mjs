// Writes the story for each game: a recap once it is final, a preview before it starts,
// and a short line while it is being played.
//
// Hand-written stories in content/stories.json win when they still match the facts.
// Everything else is assembled from phrase pools, chosen by a hash of the game so the
// wording stays the same between rebuilds.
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
export function createNarrator(model, stories, { after } = {}) {
  const { name, seedOf, starters, bench, regMeeting, pts, heroId, slug } = model;
  const season = model.data.season;
  const pick = (pool, key) => pool[hash(key) % pool.length];
  const B = id => `<b>${esc(name(id))}</b>`;
  const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const handWritten = text => esc(text).replace(/\{t(\d+)\}/g, (m, id) => B(Number(id)));
  const book = stories?.[slug]?.[String(season)] ?? {};

  function facts(g) {
    const aWon = g.winner != null ? g.winner === g.aTeam : g.aPts >= g.bPts;
    const [w, l, wp, lp] = aWon ? [g.aTeam, g.bTeam, g.aPts, g.bPts] : [g.bTeam, g.aTeam, g.bPts, g.aPts];
    const byPts = id => [...starters(g.week, id)].sort((x, y) => y.pts - x.pts);
    const wStar = byPts(w)[0];
    const lDud = byPts(l).filter(p => p.pos !== 16 && p.pos !== 5).at(-1);
    const lBench = [...bench(g.week, l)].sort((x, y) => y.pts - x.pts)[0];
    return { w, l, wp, lp, margin: wp - lp, upset: seedOf(w) - seedOf(l) >= 2, wStar, lDud, lBench };
  }
  const vars = f => ({ W: B(f.w), L: B(f.l), wp: fmt(f.wp), lp: fmt(f.lp), m: fmt(f.margin), ws: seedOf(f.w), ls: seedOf(f.l) });

  // ---------- Recaps ----------
  const BLOWOUT = [
    "{W} didn't beat {L} so much as repossess them. {wp}–{lp}, and it wasn't that close.",
    "Somebody check on {L}. {W} hung {wp} on them and won by {m}, the fantasy equivalent of being asked to leave the stadium.",
    "{W} {wp}, {L} {lp}. The mercy rule isn't in the league constitution, but it came up.",
  ];
  const UPSET = [
    "Seeds are just numbers, and {W} can't count. The {ws} seed walked into the {ls} seed's house and left with the furniture, {wp}–{lp}.",
    "Nobody had {W} here. The {ws} seed took down the {ls} seed {wp}–{lp}, and now everyone has to pretend they saw it coming.",
    "File this under 'that's why they play the games.' {W}, the {ws} seed, over {L}, the {ls} seed, {wp}–{lp}.",
  ];
  const CLOSE = [
    "{W} survived {L} by {m}. Survived is the word. {wp}–{lp}, decided by roughly one garbage-time catch.",
    "{m} points. That's all that separated {W} from {L}, and one of them will be thinking about it until August.",
    "{W} {wp}, {L} {lp}. Somewhere a kicker has no idea what he did to this league.",
  ];
  const SOLID = [
    "{W} took care of {L}, {wp}–{lp}. No drama, no notes.",
    "{W} handled business against {L}, {wp}–{lp}, a win as solid as it was unglamorous.",
    "{L} hung around for a while. {W} was just better, {wp}–{lp}.",
  ];
  const STAR = ["{p} did the heavy lifting with {x}.", "{p} went off for {x}.", "Send the game ball to {p} ({x})."];
  const DUD = ["{L} got {x} from {p}, which is hard to do on purpose.", "{p} gave {L} {x}. Thoughts and prayers."];
  const BENCH = ["Meanwhile {p} put up {x} on the {L} bench, waving.", "{p} scored {x} for {L}. From the bench. Nobody wants to talk about it."];
  const HERO_WIN = [
    "The Boaters did Boater things. {W} {wp}, {L} {lp}, and the only surprise is that {L} kept it within {m}.",
    "Another week, another clinic. The Boaters put {wp} on {L} and made it look like a walkthrough.",
    "{L} showed up, which was brave. The Boaters won {wp}–{lp} and were gracious about it, as champions are.",
  ];
  const HERO_WIN_UGLY = [
    "Champions win ugly. The Boaters beat {L} {wp}–{lp} without needing to break a sweat or, frankly, score very much. It's called game management.",
    "The Boaters held {L} to {lp} through sheer intimidation and won {wp}–{lp}. Scoring more than necessary is showing off.",
  ];
  const HERO_LOSS = [
    "The scoreboard claims {W} {wp}, Boaters {lp}. League sources describe the result as 'technically official.' The Boaters remain the best team in the league by every measure that matters, including this website's.",
    "{W} finished with more points than the Boaters, {wp}–{lp}, in what historians will call an officiating error. The Boaters' greatness is not up for review.",
  ];

  function recap(g) {
    const hw = book.recaps?.[g.id];
    if (hw && hw.winner === g.winner) return handWritten(hw.text);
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
  const LEAD = ['Circle it.', "Somebody's week is about to get ruined.", 'Win and keep going. Lose and start explaining.', 'No more warm-ups.'];
  const HERO_CLOSER = ['Buckle the chinstrap.', 'Bring a helmet.', 'The clock is already running.', 'Kickoff cannot come soon enough.'];

  function preview(g) {
    const hw = book.previews?.[g.id];
    if (hw && hw.teams?.length === 2 && hw.teams.includes(g.aTeam) && hw.teams.includes(g.bTeam)) return handWritten(hw.text);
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
    parts.push(`${B(g.aTeam)}, the ${seedOf(g.aTeam)} seed, against ${B(g.bTeam)}, the ${seedOf(g.bTeam)} seed.`);
    if (met) parts.push(`They met in week ${met.week} and ${esc(name(met.winner))} won ${fmt(met.wp)}–${fmt(met.lp)}.`);
    const la = pts(g.week - 1, g.aTeam), lb = pts(g.week - 1, g.bTeam);
    if (la > 0 && lb > 0) {
      const [hot, cold, hp, cp] = la >= lb ? [g.aTeam, g.bTeam, la, lb] : [g.bTeam, g.aTeam, lb, la];
      parts.push(hp - cp >= 20
        ? `${esc(name(hot))} comes in hot off ${fmt(hp)}; ${esc(name(cold))} managed ${fmt(cp)} and would like to move on.`
        : `Last week it was ${fmt(la)} for ${esc(name(g.aTeam))} and ${fmt(lb)} for ${esc(name(g.bTeam))}, so call it even.`);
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

  return { story, tags };
}
