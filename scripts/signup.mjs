// The sign-up page at /a/, where someone with their own ESPN league asks for a page on
// this site, and the page shown at /a/<league id>/ when an approved league can't be built.
// The form itself runs in the visitor's browser (lib/signup.client.js). It only produces a
// request for the site's owner to approve: see scripts/guests.mjs.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell, esc } from './lib/core.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const clientJs = readFileSync(join(here, 'lib', 'signup.client.js'), 'utf8');

// Where the owner approves a request: the "Approve a guest league" workflow in this site's repository.
function repo() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try { return /github\.com[:/]([^/]+\/[^/.\s]+)/.exec(execFileSync('git', ['-C', here, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))?.[1] ?? null; } catch { return null; }
}

const css = `
.su{max-width:760px}
.su-card{background:var(--panel);border:1px solid var(--line);border-top:4px solid var(--flag);border-radius:8px;padding:18px 20px;margin-bottom:16px}
.su-card h3{margin:0 0 10px;font-size:22px}
.su-card p{margin:0 0 10px;color:var(--soft)}
.su label.f{display:block;font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:12px 0 4px}
.su input[type=text]{width:100%;background:var(--bg2);border:1px solid var(--line);border-radius:6px;color:var(--text);font:500 16px Inter,sans-serif;padding:10px 12px}
.su input[type=text]:focus{outline:2px solid var(--flag);outline-offset:1px}
.su button{background:var(--flag);color:#161200;border:0;border-radius:5px;font:700 16px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;padding:9px 18px;cursor:pointer;margin:12px 8px 0 0}
.su button.alt{background:var(--panel2);color:var(--text);border:1px solid var(--line)}
.su-msg{margin:10px 0 0;font-size:14px;color:var(--soft)}
.su-msg.bad{color:var(--bad)}
#su-teams{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px;margin-top:6px}
#su-teams label{display:flex;gap:8px;align-items:center;background:var(--bg2);border:1px solid var(--line);border-radius:6px;padding:8px 10px;cursor:pointer;font-weight:600}
#su-teams label:has(input:checked){border-color:var(--boat);background:#2f6fe026;color:var(--boat2)}
#su-teams span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.su dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0 0 12px;font-size:15px}
.su dt{color:var(--muted);font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;padding-top:2px}
.su dd{margin:0;color:var(--text);overflow-wrap:anywhere}
.su ol,.su ul{margin:0 0 10px;padding-left:20px;color:var(--soft)}
.su li{margin-bottom:6px}
.su li::marker{color:var(--flag)}
.su b{color:var(--text)}
`;

export function buildSignup({ season, hosted }) {
  const repository = repo();
  const approveUrl = repository ? `https://github.com/${repository}/actions/workflows/guests.yml` : null;
  const data = JSON.stringify({ season, hosted: Object.fromEntries(hosted.map(h => [h.id, 1])) }).replace(/</g, '\\u003c');
  const body = `
<section class="su">
  <div id="su-review" hidden>
    <h2>A league wants <em>in</em></h2>
    <p class="sub">Someone has asked for their league to be added. This part of the page is for the site's owner.</p>
    <div class="su-card">
      <dl>
        <dt>League</dt><dd id="rv-league">Looking it up on ESPN…</dd>
        <dt>Starring</dt><dd id="rv-team"></dd>
        <dt>Called</dt><dd id="rv-nick"></dd>
        <dt>Page</dt><dd id="rv-page"></dd>
      </dl>
      <p id="rv-msg" class="su-msg" hidden></p>
      <label class="f" for="rv-code">Request code</label>
      <input type="text" id="rv-code" readonly>
      <button type="button" id="rv-copy">Copy the code</button>
      ${approveUrl ? `<a class="more" href="${approveUrl}" rel="noopener" style="margin-left:6px">Open the approval page →</a>` : ''}
      <p style="margin-top:16px"><b>To approve:</b> copy the code, open the approval page (it needs the site owner's GitHub login), press "Run workflow", paste the code and run it. The league's page appears a few minutes later. To say no, do nothing.</p>
    </div>
    <p class="fine"><a class="more" href="./">Sign up a different league →</a></p>
  </div>

  <div id="su-form">
    <h2>Get a page for <em>your league</em></h2>
    <p class="sub">Your team gets the full Showboaters treatment: recaps, brackets, power rankings, report cards, a sportsbook and a press conference, all shamelessly biased in your favor.</p>
    <div class="su-card">
      <h3>Before you start</h3>
      <ul>
        <li>It has to be an <b>ESPN fantasy football</b> league that scores <b>head-to-head points</b>, one week per matchup.</li>
        <li>The league has to be <b>viewable to the public</b>. Your commissioner sets that under League Settings, Basic Settings, "Make League Viewable to Public".</li>
        <li>Your league's team names, scores and rosters will be shown publicly here. Owner names are not.</li>
      </ul>
    </div>
    <form class="su-card" id="su-find">
      <h3>1. Find your league</h3>
      <label class="f" for="su-id">ESPN league number, or your league's web address</label>
      <input type="text" id="su-id" inputmode="url" autocomplete="off" placeholder="e.g. 123456 or https://fantasy.espn.com/football/league?leagueId=123456">
      <button type="submit">Find my league</button>
      <p id="su-findmsg" class="su-msg" hidden></p>
    </form>
    <form class="su-card" id="su-pick" hidden>
      <h3>2. Pick your team</h3>
      <p id="su-league" style="color:var(--text);font-weight:700"></p>
      <p>Which team should the page be about? Everyone else in the league is fair game.</p>
      <div id="su-teams"></div>
      <label class="f" for="su-nick">What do you call them? The page will say "the ___"</label>
      <input type="text" id="su-nick" maxlength="24" autocomplete="off" placeholder="e.g. Boaters">
      <button type="submit">Make my request</button>
      <p id="su-makemsg" class="su-msg" hidden></p>
    </form>
    <div class="su-card" id="su-done" hidden>
      <h3>3. Send it</h3>
      <p>Send this link to whoever showed you this site. Once they approve it, your league will be at <b id="su-where"></b>, usually within the hour.</p>
      <input type="text" id="su-link" readonly>
      <button type="button" id="su-share" hidden>Send it</button><button type="button" class="alt" id="su-copy">Copy the link</button>
    </div>
    ${hosted.length ? `<div class="su-card" style="border-top-color:var(--turf2)"><h3>Leagues already here</h3><ul>${hosted.map(h => `<li><a class="more" href="${h.id}/">${esc(h.name)}</a> · starring ${esc(h.hero)}</li>`).join('')}</ul></div>` : ''}
  </div>
</section>`;
  return shell({
    base: '../', path: 'a/', title: 'Get a page for your league · Showboaters',
    description: 'Run an ESPN fantasy football league? Sign it up and your team gets the Showboaters treatment on a page of its own.',
    ogImage: 'og-home.png', kicker: 'The Showboaters Site of Excellence', h1: 'Your league here', flag: 'ESPN fantasy football · free · approval required',
    lede: 'Recaps, brackets and biased coverage for your league, starring your team.',
    nav: [{ href: '../', label: '← Showboaters home', home: true }],
    body,
    extraCss: css,
    extraBody: `<script type="application/json" id="sudata">${data}</script>
<script>${clientJs}</script>`,
  });
}

// Shown in place of a guest league that is approved but could not be built.
export function guestProblemPage({ id, message }) {
  return shell({
    base: '../../', path: `a/${id}/`, title: 'League unavailable · Showboaters',
    description: 'This guest league cannot be shown right now.', ogImage: 'og-home.png',
    kicker: 'Guest league', h1: 'Timeout on the field', flag: 'This league cannot be shown right now',
    nav: [{ href: '../../', label: '← Showboaters home', home: true }, { href: '../', label: 'Sign up a league', home: true }],
    body: `<section><h2>Under <em>review</em></h2>
  <p class="sub">This league is signed up, but ESPN would not hand over its numbers on the last update.</p>
  <div class="note-box" style="background:var(--panel);border:1px dashed var(--line);border-radius:8px;padding:12px 16px;color:var(--soft);max-width:80ch"><b style="color:var(--text)">Why:</b> ${esc(message)}.<br><br>If the league was made private, its commissioner can turn "Make League Viewable to Public" back on under League Settings, Basic Settings, and this page will return at the next update.</div>
</section>`,
  });
}
