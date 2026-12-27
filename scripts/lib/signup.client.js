// Runs in the browser on the sign-up page (/a/). It looks the league up on ESPN straight
// from the visitor's browser, lets them pick their team and a nickname, and makes a
// request code for them to send to this site's owner. Nothing is stored or sent anywhere
// by this page; a league only appears on the site once the owner approves the code.
//
// Opened with ?add=<code> (the link the visitor sends), the page shows the owner what is
// being asked for and where to approve it.
(function () {
  var cfg = JSON.parse(document.getElementById('sudata').textContent);
  var $ = function (id) { return document.getElementById(id); };
  var league = null, leagueId = null;
  function show(id, on) { $(id).hidden = !on; }
  function say(el, text, bad) { el.textContent = text; el.className = 'su-msg' + (bad ? ' bad' : ''); el.hidden = !text; }
  function cleanNick(s) { return String(s).replace(/[^A-Za-z0-9 '&-]/g, '').replace(/\s+/g, ' ').replace(/^ /, '').slice(0, 24); }
  function guessNick(name) { return cleanNick(String(name).replace(/^(the|team)\s+/i, '')).trim(); }
  function code(id, team, nick) { return 'SB1.' + id + '.' + team + '.' + nick.trim().replace(/ /g, '_'); }

  // Why a league can't be shown, or '' if it can.
  function problem(d) {
    var s = d.settings || {};
    if (!s.scoringSettings || s.scoringSettings.scoringType !== 'H2H_POINTS') return 'This league is not head-to-head points, which is the only format this site can show.';
    var periods = (s.scheduleSettings && s.scheduleSettings.matchupPeriods) || {};
    for (var k in periods) if (periods[k].length !== 1) return 'This league plays two-week matchups, which this site cannot show yet.';
    return '';
  }
  function lookup(id) {
    return fetch('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/' + cfg.season + '/segments/0/leagues/' + id + '?view=mSettings&view=mTeam', { headers: { Accept: 'application/json' } })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error('ESPN says this league is private. Its commissioner (League Manager) needs to open League Settings, then Basic Settings, and turn on "Make League Viewable to Public". Then try again.');
        if (!r.ok) throw new Error('ESPN has no ' + cfg.season + ' fantasy football league with that number. Check the number in your league\u2019s web address (leagueId=...).');
        return r.json();
      }, function () { throw new Error('ESPN could not be reached from your browser. Try again in a minute.'); });
  }

  // ---------- Signing up ----------
  $('su-find').addEventListener('submit', function (e) {
    e.preventDefault();
    var raw = $('su-id').value, m = /leagueId=(\d+)/i.exec(raw) || /(\d{3,10})/.exec(raw);
    show('su-pick', false); show('su-done', false);
    if (!m) return say($('su-findmsg'), 'Enter your league number, or paste your league\u2019s ESPN web address.', true);
    leagueId = m[1];
    if (cfg.hosted[leagueId]) return say($('su-findmsg'), 'That league already has a page here: ' + location.origin + '/a/' + leagueId + '/');
    say($('su-findmsg'), 'Looking it up on ESPN\u2026');
    lookup(leagueId).then(function (d) {
      var bad = problem(d);
      if (bad) return say($('su-findmsg'), bad, true);
      league = d;
      say($('su-findmsg'), '');
      $('su-league').textContent = d.settings.name + ' \u00b7 ' + d.teams.length + ' teams';
      var box = $('su-teams');
      box.textContent = '';
      d.teams.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); }).forEach(function (t) {
        var label = document.createElement('label'), input = document.createElement('input'), span = document.createElement('span');
        input.type = 'radio'; input.name = 'team'; input.value = t.id;
        span.textContent = (t.name || 'Team ' + t.id).trim();
        input.addEventListener('change', function () { $('su-nick').value = guessNick(span.textContent); });
        label.appendChild(input); label.appendChild(span); box.appendChild(label);
      });
      show('su-pick', true);
    }).catch(function (err) { say($('su-findmsg'), err.message, true); });
  });
  $('su-nick').addEventListener('input', function () { var v = cleanNick(this.value); if (v !== this.value) this.value = v; });
  $('su-pick').addEventListener('submit', function (e) {
    e.preventDefault();
    var picked = document.querySelector('#su-teams input:checked'), nick = cleanNick($('su-nick').value).trim();
    if (!picked) return say($('su-makemsg'), 'Pick your team.', true);
    if (nick.length < 2) return say($('su-makemsg'), 'Give your team a nickname of at least two letters.', true);
    say($('su-makemsg'), '');
    var link = location.origin + location.pathname + '?add=' + encodeURIComponent(code(leagueId, picked.value, nick));
    $('su-link').value = link;
    $('su-where').textContent = location.origin + '/a/' + leagueId + '/';
    show('su-done', true);
    $('su-done').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  function copy(input, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = t; }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, function () { input.select(); });
    else { input.select(); try { document.execCommand('copy'); done(); } catch (err) { /* left selected for a manual copy */ } }
  }
  $('su-copy').addEventListener('click', function () { copy($('su-link'), this); });
  if (navigator.share) {
    show('su-share', true);
    $('su-share').addEventListener('click', function () {
      navigator.share({ text: 'Can you add my league to showboaters.com? Here is the request:', url: $('su-link').value }).catch(function () {});
    });
  }

  // ---------- Reviewing a request (the site owner) ----------
  var add = new URLSearchParams(location.search).get('add');
  var m = add && /^SB1\.(\d{1,10})\.(\d{1,3})\.(.+)$/.exec(add);
  if (m) {
    var nick = cleanNick(m[3].replace(/_/g, ' ')).trim();
    show('su-review', true); show('su-form', false);
    $('rv-code').value = code(m[1], m[2], nick);
    $('rv-nick').textContent = 'the ' + nick;
    $('rv-page').textContent = location.origin + '/a/' + m[1] + '/';
    $('rv-copy').addEventListener('click', function () { copy($('rv-code'), this); });
    lookup(m[1]).then(function (d) {
      var team = d.teams.filter(function (t) { return String(t.id) === m[2]; })[0], bad = problem(d);
      $('rv-league').textContent = d.settings.name + ' (' + d.teams.length + ' teams, ESPN league ' + m[1] + ')';
      $('rv-team').textContent = team ? (team.name || '').trim() : 'Not found: this league has no team number ' + m[2];
      if (bad || !team) say($('rv-msg'), bad || 'This request names a team that is not in the league, so approving it will fail.', true);
      else if (cfg.hosted[m[1]]) say($('rv-msg'), 'This league is already on the site. Approving again will change its starring team and nickname to the ones above.');
    }).catch(function (err) { $('rv-league').textContent = 'ESPN league ' + m[1]; $('rv-team').textContent = 'Team number ' + m[2]; say($('rv-msg'), err.message, true); });
  }
})();
