// Everything a league gets beyond its main page: win probability, power rankings, the
// weekly Boaters press conference, shareable result pages, and the sub-pages (trophy room,
// report cards, draft and keepers, rivalries, scenario machine).
//
// A league module creates this once its games are worked out, then asks for the pieces.
import { ui, shell, esc, fmt, ordinal, SITE } from './lib/core.mjs';
import { reportCards, powerRankings, winProbability, draftReport } from './lib/analysis.mjs';
import { trophyPage } from './pages/trophies.mjs';
import { reportPage } from './pages/report.mjs';
import { draftPage } from './pages/draft.mjs';
import { rivalryPage } from './pages/rivalries.mjs';
import { scenarioPage } from './pages/scenarios.mjs';
import { oddsPage } from './pages/odds.mjs';
import { createBook, ODDS_CSS } from './lib/odds.mjs';

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// Picks n different items from a pool, the same ones every time for the same key.
export function pickN(pool, n, key) {
  const left = [...pool], out = [];
  for (let i = 0; i < n && left.length; i++) out.push(left.splice(hash(`${key}-${i}`) % left.length, 1)[0]);
  return out;
}
const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? vars[k] : all));

export const SUBS = [
  ['trophies', 'Trophy room', 'Champions, season awards and the Hall of Shame.'],
  ['report-cards', 'Report cards', 'Every lineup graded against the best one that team could have set.'],
  ['draft', 'Draft and keepers', 'Who drafted best, the steals, the busts, and who is worth keeping.'],
  ['rivalries', 'Rivalries', 'All-time head-to-head records between every pair of teams.'],
  ['scenarios', 'Scenario machine', 'Pick the winners yourself and watch the seeds move.'],
  ['odds', 'Sportsbook', 'A spread, moneyline and total for every game, at kickoff and live.'],
  ['matchups', 'Full matchups', 'Every player in every game: projections, injuries and profiles.'],
];

const EXTRA_CSS = ODDS_CSS + `
.wp{padding:9px 14px 10px;border-top:1px solid var(--line);background:var(--bg2)}
.wp-cap{display:flex;justify-content:space-between;gap:10px;font:700 11px "Barlow Condensed",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:5px}
.wp-row{display:flex;align-items:center;gap:8px;font:400 17px Anton,sans-serif;font-variant-numeric:tabular-nums}
.wp-bar{flex:1;display:flex;height:10px;border-radius:3px;overflow:hidden;background:var(--line)}
.wp-bar i{display:block;background:var(--flag)}
.wp-bar i+i{background:var(--wire);flex:1}
.wp-bar i.me{background:var(--boat)}
.wp-foot{font-size:12px;color:var(--muted);margin-top:5px}
.gr{display:inline-block;min-width:46px;text-align:center;font:400 22px/1.3 Anton,sans-serif;padding:0 8px;border-radius:5px;background:#ffffff14;color:var(--text)}
.gr-a{background:#5fd68b2b;color:var(--good)}.gr-b{background:#3fbf6322;color:var(--turf2)}.gr-c{background:#ffd21f24;color:var(--flag)}.gr-d{background:#ff9a4a2b;color:var(--orange)}.gr-f{background:#ff5a4d2e;color:var(--red)}
.gr-me{background:var(--boat);color:#fff}
.pr{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:8px;background:var(--panel);overflow:hidden}
.pr li{display:grid;grid-template-columns:38px 46px 26px minmax(0,1fr);gap:4px 10px;align-items:center;padding:10px 14px;border-top:1px solid var(--line)}
.pr li:first-child{border-top:0}
.pr li.me{background:#2f6fe026}
.pr .rk{font:400 26px Anton,sans-serif;color:var(--flag);text-align:center}
.pr .mv{font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.04em;text-align:center;color:var(--muted)}
.pr .mv.up{color:var(--good)}.pr .mv.dn{color:var(--bad)}
.pr .nm{font-weight:700;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pr li.me .nm{color:var(--boat2)}
.pr .nm small{font-weight:500;font-size:12px;color:var(--muted);margin-left:8px}
.pr .vd{grid-column:4;font-size:14px;color:var(--soft)}
.presser{background:var(--panel);border:1px solid var(--line);border-top:4px solid var(--boat);border-radius:8px;padding:18px 20px;max-width:900px}
.presser .open{font-size:16px;color:var(--text);margin:0 0 14px;padding-left:14px;border-left:4px solid var(--boat)}
.presser dl{margin:0}
.presser dt{margin-top:14px;font-size:14px;color:var(--muted)}
.presser dt b{color:var(--flag);font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;margin-right:6px}
.presser dd{margin:4px 0 0;font-size:15px;color:var(--soft)}
.presser dd b{color:var(--boat2);font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;margin-right:6px}
.hub{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.hub a{display:block;background:var(--panel);border:1px solid var(--line);border-left:5px solid var(--flag);border-radius:8px;padding:14px 16px;text-decoration:none;transition:transform .15s,border-color .15s}
.hub a:hover{transform:translateY(-2px);border-color:var(--flag)}
.hub b{display:block;font:400 22px Anton,sans-serif;text-transform:uppercase;letter-spacing:.02em;color:#fff}
.hub span{font-size:14px;color:var(--soft)}
.standings td .gr{font-size:18px;min-width:40px}
.note-box{background:var(--panel);border:1px dashed var(--line);border-radius:8px;padding:12px 16px;color:var(--soft);font-size:14px;max-width:86ch}
.note-box b{color:var(--text)}
`;

export function createExtras(m, ctx) {
  const { name, isHero, heroId: HERO, openWeek, data } = m;
  const { league, leaguePath, nfl, stories } = ctx;
  // up: the way from the league's page to the top of the site. subs: the sub-pages this league has.
  const up = ctx.up ?? '../';
  const subs = SUBS.filter(([p]) => !ctx.subs || ctx.subs.includes(p));
  const u = ui(m, up);
  const season = data.season;
  const key = `${m.slug}-${season}`;
  const cards = reportCards(m);
  const power = powerRankings(m);
  const draft = draftReport(m);
  const book = createBook(m, { nfl, store: ctx.lines });

  // ---------- Win probability ----------
  const probs = new Map();
  const prob = g => {
    if (!probs.has(g.id)) probs.set(g.id, g.status === 'final' ? null : winProbability(m, nfl ?? {}, g));
    return probs.get(g.id);
  };
  const pctText = p => (p >= 0.995 ? '99%' : p <= 0.005 ? '1%' : `${Math.round(p * 100)}%`);
  // The meter under a game. honest: show the model's number for the Boaters too (the full
  // matchup pages do); otherwise the Boaters get the number they deserve, with a footnote.
  function probRow(g, { honest = false } = {}) {
    const p = prob(g);
    if (!p) return '';
    const heroSide = isHero(g.aTeam) ? 'a' : isHero(g.bTeam) ? 'b' : null;
    const decided = p.aLeft + p.bLeft === 0;
    let a = p.a, foot = '';
    if (heroSide && !honest) {
      const real = heroSide === 'a' ? p.a : p.b;
      if (real < 0.9) {
        a = heroSide === 'a' ? 0.992 : 0.008;
        foot = `*The model says ${pctText(real)}. The model has never worn a helmet.`;
      } else foot = 'For once the model and the Boaters agree.';
    }
    const show = x => (decided ? `${Math.round(x * 100)}%` : heroSide && !honest && foot.startsWith('*') ? (x > 0.5 ? '99.2%*' : '0.8%') : pctText(x));
    const left = p.aLeft + p.bLeft;
    return `<div class="wp"><div class="wp-cap"><span>Win probability</span><span>${decided ? 'All players done' : `${left} ${left === 1 ? 'starter' : 'starters'} still to finish`}</span></div>
      <div class="wp-row"><span>${show(a)}</span><span class="wp-bar"><i class="${heroSide === 'a' ? 'me' : ''}" style="width:${Math.max(2, Math.min(98, a * 100))}%"></i><i class="${heroSide === 'b' ? 'me' : ''}"></i></span><span>${show(1 - a)}</span></div>
      ${foot ? `<div class="wp-foot">${esc(foot)}</div>` : ''}</div>`;
  }

  // ---------- Power rankings ----------
  const VERDICT = {
    top: ['The best team in the league that is not legally required to be ranked first.', 'Leading everyone the committee allows to be led.', 'First among mortals.'],
    rise: ['Up {n} and feeling dangerous.', 'Climbing {n} spots. Somebody found the waiver wire.', 'Up {n}. The group chat has been notified, repeatedly, by them.', 'A {n}-spot jump. Momentum is real and it is obnoxious.'],
    fall: ['Down {n}. The committee watched the tape so you do not have to.', 'Sliding {n} spots, like a quarterback who forgot which way to slide.', 'Down {n}. It was a week.', 'Dropped {n}. Thoughts and waiver claims.'],
    hot: ['Averaging {l3} over the last three weeks. Nobody wants this team right now.', 'Scoring {l3} a week lately, well above their season pace. Peaking, or showing off.', '{l3} a week over the last three. The arrow points up.'],
    cold: ['{l3} a week over the last three, down from {ppg} on the season. The check-engine light is on.', 'Scoring {l3} lately. The season average of {ppg} is starting to feel like a rumor.', 'Went from {ppg} a week to {l3} a week. Something fell off the truck.'],
    bottom: ['Somebody has to be last. They volunteered.', 'Anchoring the rankings, a vital structural role.', 'Last, but with great team chemistry, probably.'],
    up1: ['Up a spot. Baby steps count.', 'Up one, mostly because somebody else fell down.', 'One spot better than last week. Frame it.'],
    down1: ['Down a spot. Nothing dramatic, just gravity.', 'Slipped one. The committee noticed, and now so have you.', 'Down one. It happens to the best teams, and also to this one.'],
    steady: ['Same spot as last week. Consistency is a skill, in theory.', 'Holding steady at {ppg} a week. Neither threat nor victim.', 'Unmoved, in every sense.', 'Right where the numbers say they belong, which is the worst kind of ranking to argue with.', 'No movement. The committee shrugged.'],
    hero: ['Number one, again. The committee did not meet. The committee did not need to.', 'First. The ranking was completed before the games were played, to save time.', 'Number one for the {wk} week running. The streak is not in jeopardy.', 'Atop the rankings, where the furniture has been arranged to their liking.'],
  };
  function powerSection() {
    if (!power.ranks.length) return '';
    const others = power.ranks.filter(r => !isHero(r.id));
    const used = new Map();
    const take = (pool, k) => { const taken = used.get(pool) ?? used.set(pool, new Set()).get(pool); let i = hash(k) % pool.length; for (let n = 0; n < pool.length && taken.has(i); n++) i = (i + 1) % pool.length; taken.add(i); return pool[i]; };
    const rows = [`<li class="me"><span class="rk">1</span><span class="mv">–</span>${u.logo(HERO)}<span class="nm">${esc(name(HERO))}<small>${esc(m.recStr(HERO))}</small></span><span class="vd">${esc(fill(take(VERDICT.hero, key + power.week), { wk: ordinal(power.week) }))}</span></li>`];
    others.forEach((r, i) => {
      // Ranks among everyone else, then shifted down one to leave room at the top.
      const rank = i + 2;
      const prevOrder = others.filter(x => x.prev != null).sort((x, y) => x.prev - y.prev).findIndex(x => x.id === r.id);
      const prev = r.prev == null || prevOrder < 0 ? null : prevOrder + 2;
      const move = prev == null ? 0 : prev - rank;
      const v = { n: Math.abs(move), l3: fmt(r.last3), ppg: fmt(r.ppg) };
      const pool = i === 0 ? VERDICT.top : i === others.length - 1 ? VERDICT.bottom : move >= 2 ? VERDICT.rise : move <= -2 ? VERDICT.fall
        : r.last3 >= r.ppg * 1.12 ? VERDICT.hot : r.last3 <= r.ppg * 0.88 ? VERDICT.cold : move === 1 ? VERDICT.up1 : move === -1 ? VERDICT.down1 : VERDICT.steady;
      rows.push(`<li><span class="rk">${rank}</span><span class="mv ${move > 0 ? 'up' : move < 0 ? 'dn' : ''}">${move > 0 ? `▲ ${move}` : move < 0 ? `▼ ${-move}` : '–'}</span>${u.logo(r.id)}<span class="nm">${esc(name(r.id))}<small>${esc(m.recStr(r.id))} · ${fmt(r.ppg)} a week</small></span><span class="vd">${esc(fill(take(pool, `${key}-${power.week}-${r.id}`), v))}</span></li>`);
    });
    return `<section id="power">
  <h2>Power <em>rankings</em></h2>
  <p class="sub">After week ${power.week}. Arrows show movement since last week.</p>
  <ol class="pr">${rows.join('')}</ol>
  <p class="fine">The rating is half season-long scoring, three tenths the last three weeks and two tenths winning. First place is awarded separately, by a committee of one.</p>
</section>`;
  }

  // ---------- Boaters press conference ----------
  const OUTLETS = ['Waiver Wire Weekly', 'The Sideline Gazette', 'Bench Points Quarterly', 'The Flex Report', 'Garbage Time Radio', 'Monday Morning Regrets', 'The Bye Week Bugle', 'Injury Report Illustrated'];
  const PRESS = {
    win: {
      open: ['I thought our guys executed. {score} over {opp}. I have no notes, and I looked for notes.', 'First of all, credit to {opp}. They showed up, they competed, and they were very gracious about what happened next.', 'We scored {wp}. We needed fewer. I have spoken to the team about restraint.'],
      qa: [
        ['Coach, {star} scored {starPts}. Was that the game plan?', 'The game plan was to have better players than the other team. {star} was a key part of that plan.'],
        ['Was there any point where you were worried?', 'There was a moment in the second quarter when my coffee went cold. We adjusted.'],
        ['{opp} lost by {margin}. Any words for them?', 'I would tell them to keep their heads up. From down there, they will need to.'],
        ['You left {benchPts} points on the bench. Thoughts?', 'I do not leave points on the bench. I store them there. It is called depth, and it is frightening.'],
        ['How do you keep this team humble?', 'I do not. It has never come up.'],
        ['Is this the best team you have coached?', 'It is the best team anyone has coached. I am told I was involved.'],
        ['What did you say to the team afterward?', 'Nothing. We nodded at each other. That is the culture.'],
      ],
    },
    loss: {
      open: ['I have reviewed the film. The film shows a Boaters win. I cannot explain the scoreboard and I will not be taking the scoreboard\'s questions.', 'We scored {lp}. They scored {wp}. Those are two numbers. I see no reason to rank them.', 'First, I want to thank the league office for agreeing to look into it. They have not agreed yet, but I want to thank them.'],
      qa: [
        ['Coach, {opp} finished with more points. How do you explain that?', 'I do not explain it. I reject it. There is a difference, and the difference is dignity.'],
        ['Do you take any responsibility for the result?', 'I take full responsibility for our excellence. The result I am leaving with the officials.'],
        ['What went wrong out there?', 'Nothing went wrong. Several things went differently. We are looking at the calendar, the weather and the moon.'],
        ['Will you make lineup changes?', 'You do not repaint a masterpiece because the museum had a bad day.'],
        ['{opp} seemed to want it more.', 'They wanted it loudly. We wanted it correctly. History will sort that out.'],
        ['How is the mood in the locker room?', 'Calm. We are the best team in this league. One clerical error does not change the furniture.'],
        ['Is the play still under review?', 'It is. I have submitted forty pages. Several of them are diagrams.'],
      ],
    },
    bye: {
      open: ['We did not play this week. We still won the week. I do not make the rules.', 'I gave the team the week off. They used it to get better, out of habit.', 'No game, no problem. We watched everyone else and took notes. Short notes.'],
      qa: [
        ['Coach, how did you spend the week off?', 'Watching film of teams we might play. It was relaxing. Like a nature documentary.'],
        ['Are you worried about rust?', 'Rust is for things that sit outside. We are kept indoors, in a trophy case.'],
        ['Who would you rather face next?', 'I have no preference. I do feel for whoever it is.'],
        ['Did the bye come at a good time?', 'For us, any time is fine. For the rest of the league it was a week of peace, and I hope they enjoyed it.'],
        ['Is anyone banged up?', 'Emotionally, everyone we have played. Physically, we are fine.'],
      ],
    },
    offseason: {
      open: ['People keep telling me our season is over. I keep telling them I have a different calendar.', 'I have seen the bracket. I have notes on the bracket. The 2027 title run started the moment the paperwork was filed.', 'We are not playing this week, technically. Spiritually we are 1-0.'],
      qa: [
        ['Coach, why are you still holding press conferences?', 'Because the people deserve leadership. Also I had already booked the room.'],
        ['Who do you like to win it all?', 'Whoever wins will know, deep down, who they did not have to play.'],
        ['Any regrets about this season?', 'I regret that the format could not accommodate greatness. That is on the format.'],
        ['What is the plan for next year?', 'Same as every year. Draft the best team, be the best team, and let the standings catch up when they are ready.'],
        ['Will you be watching the final?', 'I will have it on. With the sound off. Out of respect for what it could have been.'],
        ['Is the review of your last game still open?', 'It is. The league stopped answering my emails, which I take as a sign that they are thinking hard.'],
        ['Do you consider this season a success?', 'We were the best team in the league by every measure I personally keep. So yes.'],
      ],
    },
    champion: {
      open: ['I would like to thank the trophy for its patience.', 'We said we would win it. We won it. I am not sure what else you need from me.', 'Champions. I have been practicing saying it casually. How did that sound?'],
      qa: [
        ['Coach, how does it feel?', 'Familiar. I have been picturing it since August. The real thing is slightly heavier.'],
        ['Did you ever doubt this team?', 'No. I doubted other things. Gravity, briefly. Never this team.'],
        ['What do you say to the rest of the league?', 'See you at the draft. Bring a pen. I will be signing things.'],
        ['Where does the trophy go?', 'Where it has always wanted to be. We have had the shelf ready for some time.'],
        ['Is this a dynasty?', 'I do not use that word. I let the website use it.'],
      ],
    },
  };
  function presserSection() {
    const week = Math.min(openWeek - 1, m.lastWeek);
    if (week < 1) return '';
    const hw = stories?.[m.slug]?.[String(season)]?.weeks?.[String(week)]?.presser;
    const g = ctx.games.find(x => x.week === week && x.status === 'final' && (isHero(x.aTeam) || isHero(x.bTeam)));
    const mode = ctx.champion === HERO ? 'champion' : g ? (g.winner === HERO ? 'win' : 'loss') : ctx.heroOut ? 'offseason' : 'bye';
    const opp = g ? name(isHero(g.aTeam) ? g.bTeam : g.aTeam) : '';
    const [hp, op] = g ? (isHero(g.aTeam) ? [g.aPts, g.bPts] : [g.bPts, g.aPts]) : [0, 0];
    const star = g ? [...m.starters(week, HERO)].sort((a, b) => b.pts - a.pts)[0] : null;
    const benchPts = g ? m.bench(week, HERO).reduce((s, p) => s + Math.max(0, p.pts), 0) : 0;
    const v = { opp, score: `${fmt(Math.max(hp, op))}–${fmt(Math.min(hp, op))}`, wp: fmt(Math.max(hp, op)), lp: fmt(Math.min(hp, op)), margin: fmt(Math.abs(hp - op)), star: star?.name ?? 'the offense', starPts: star ? fmt(star.pts) : '', benchPts: fmt(benchPts) };
    const k = `${key}-presser-${week}`;
    const set = PRESS[mode];
    const usable = set.qa.filter(([q]) => (q.includes('{star}') ? !!star : true) && (q.includes('{benchPts}') ? benchPts >= 10 : true));
    const qa = hw?.qa?.length ? hw.qa.map(x => [x.q, x.a]) : pickN(usable, 4, k);
    const open = hw?.opening ?? pickN(set.open, 1, k + 'o')[0];
    const outlets = pickN(OUTLETS, qa.length, k + 'r');
    return `<section id="presser">
  <h2>Boaters press <em>conference</em></h2>
  <p class="sub">Week ${week}. The head coach of the Showboaters took questions. Nobody asked him to.</p>
  <div class="presser">
    <p class="open">${esc(fill(open, v))}</p>
    <dl>${qa.map(([q, a], i) => `<dt><b>${esc(outlets[i])}</b>${esc(fill(q, v))}</dt><dd><b>Coach</b>${esc(fill(a, v))}</dd>`).join('')}</dl>
  </div>
  <p class="fine">Every quote on this page is made up, including the ones that sound right.</p>
</section>`;
  }

  // ---------- Links to the sub-pages ----------
  const hubSection = () => `<section id="more">
  <h2>More from the <em>press box</em></h2>
  <p class="sub">The deeper cuts.</p>
  <div class="hub">${subs.map(([path, label, blurb]) => `<a href="${path}/"><b>${esc(label)}</b><span>${esc(blurb)}</span></a>`).join('')}</div>
</section>`;

  // ---------- Home page scoreboard ----------
  const ticker = games => games.map(g => {
    const p = prob(g);
    return { a: name(g.aTeam), b: name(g.bTeam), aPts: g.aPts, bPts: g.bPts, status: g.status, heroA: isHero(g.aTeam), heroB: isHero(g.bTeam), week: g.week, label: g.label ?? '', aProb: p ? p.a : null, line: book.short(g), href: `${leaguePath}matchups/#g-${g.id}` };
  });

  // ---------- Sub-pages ----------
  function subShell(path, { title, h1, flag, lede, description, body, sections = [], extraCss = '', extraBody = '' }) {
    return shell({
      base: `${up}../`, rename: m.rename, path: `${leaguePath}${path}/`, title: `${title} · ${league} · Showboaters`, description, ogImage: ctx.ogImage,
      kicker: league, h1, flag, lede, updated: m.updated,
      nav: [
        { href: '../', label: `← ${league}`, home: true },
        ...sections.map(([id, label]) => ({ href: `#${id}`, label })),
        ...subs.filter(([p]) => p !== path).map(([p, label]) => ({ href: `../${p}/`, label, home: true })),
        { href: `${up}../`, label: 'Showboaters home', home: true },
      ],
      body, extraCss: EXTRA_CSS + extraCss, extraBody,
    });
  }
  const tools = { m, ctx, u: ui(m, `${up}../`), cards, power, draft, subShell, key, hash, book };
  const makers = { trophies: trophyPage, 'report-cards': reportPage, draft: draftPage, rivalries: rivalryPage, scenarios: scenarioPage, odds: oddsPage };
  const pages = () => Object.fromEntries(subs.filter(([p]) => makers[p]).map(([p]) => [p, makers[p](tools)]));

  const oddsBlock = g => book.block(g);
  return { prob, probRow, oddsBlock, book, powerSection, presserSection, hubSection, ticker, pages, css: EXTRA_CSS, cards, draft, power };
}

// A page for one finished game, made to be texted: its link preview is the result card.
export function resultPage(m, ctx, g, { headline, text, image }) {
  const { name, isHero } = m;
  const top = `${ctx.up ?? '../'}../../`;
  const u = ui(m, top);
  const aWon = g.winner === g.aTeam;
  const [w, l, wp, lp] = aWon ? [g.aTeam, g.bTeam, g.aPts, g.bPts] : [g.bTeam, g.aTeam, g.bPts, g.aPts];
  const line = `${name(w)} ${fmt(wp)}, ${name(l)} ${fmt(lp)}`;
  const title = isHero(l) ? `Play under review: ${line}` : line;
  const plain = text.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const row = (id, score, won) => u.row({ id, score, cls: won ? 'won' : 'lost' });
  const url = `${SITE}/${ctx.leaguePath}results/${g.id}/`;
  const body = `
<section>
  <article class="story-card ${isHero(g.aTeam) || isHero(g.bTeam) ? 'hero-game' : ''}" style="max-width:720px;margin:0 auto">
    <div class="story-head"><span class="tag">${esc(`Week ${g.week} · ${g.label}`)}</span><span class="tags"><span class="chip chip-final">Final</span></span></div>
    ${row(g.aTeam, g.aPts, aWon)}${row(g.bTeam, g.bPts, !aWon)}
    <h3 class="hl">${headline}</h3><p class="story">${text}</p>
    ${g.hasBox ? `<a class="more more-row" href="../../matchups/#g-${esc(g.id)}">Full box score →</a>` : ''}
    <a class="more more-row" href="../../">Everything else in ${esc(ctx.league)} →</a>
    <button type="button" class="more more-row" id="share" style="width:100%;text-align:left;background:none;border:0;border-top:1px solid var(--line);cursor:pointer;font-family:inherit">Share this result</button>
  </article>
</section>`;
  return shell({
    base: top, rename: m.rename, path: `${ctx.leaguePath}results/${g.id}/`, title, description: `${headline.replace(/&amp;/g, '&').replace(/&#39;/g, "'")}. ${plain}`.slice(0, 190),
    ogImage: image, kicker: `${ctx.league} · week ${g.week}`, h1: 'Final score', flag: g.label,
    nav: [{ href: '../../', label: `← ${ctx.league}`, home: true }, { href: top, label: 'Showboaters home', home: true }],
    body,
    extraBody: `<script>document.getElementById('share').addEventListener('click',async function(){var d={title:${JSON.stringify(title).replace(/</g, '\\u003c')},url:${JSON.stringify(url)}};try{if(navigator.share){await navigator.share(d)}else{await navigator.clipboard.writeText(d.url);this.textContent='Link copied'}}catch(e){}});</script>`,
  });
}
