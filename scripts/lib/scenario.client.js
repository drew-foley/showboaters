// Runs in the browser on the scenario machine page. The reader picks a winner for each
// regular-season game and the standings, seeds and first-round pairings redraw at once.
// Seeding follows the league: wins first, then points scored. Points always stay as they
// really are, since a picked winner has no score.
(function () {
  var d = JSON.parse(document.getElementById('scdata').textContent);
  var real = d.games.map(function (g) { return g[3]; });
  var picks = real.slice();
  var teams = {};
  d.teams.forEach(function (t) { teams[t.id] = t; });
  var gamesEl = document.getElementById('sc-games'), tableEl = document.getElementById('sc-table'), pairsEl = document.getElementById('sc-pairs'), noteEl = document.getElementById('sc-note');
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function standings() {
    var rec = {};
    d.teams.forEach(function (t) { rec[t.id] = { id: t.id, w: 0, l: 0 }; });
    d.games.forEach(function (g, i) {
      if (!picks[i]) return;
      var loser = picks[i] === g[1] ? g[2] : g[1];
      rec[picks[i]].w++; rec[loser].l++;
    });
    return d.teams.map(function (t) { return rec[t.id]; }).sort(function (a, b) { return b.w - a.w || a.l - b.l || teams[b.id].pf - teams[a.id].pf; });
  }
  function tagFor(seed) {
    for (var i = 0; i < d.tags.length; i++) if (seed <= d.tags[i][0]) return d.tags[i];
    return [0, '', ''];
  }
  function draw() {
    var st = standings(), changed = 0, open = 0;
    picks.forEach(function (p, i) { if (real[i] && p !== real[i]) changed++; if (!p) open++; });
    tableEl.innerHTML = st.map(function (r, i) {
      var t = teams[r.id], tag = tagFor(i + 1);
      return '<tr class="' + (d.cuts.indexOf(i + 1) >= 0 ? 'cut ' : '') + (t.hero ? 'me' : '') + '"><td>' + (i + 1) + '</td><td><span class="team">' + esc(t.name) + '</span></td><td>' + r.w + '-' + r.l + '</td><td class="num">' + t.pf.toFixed(1) + '</td><td><span class="st ' + tag[2] + '">' + esc(tag[1]) + '</span></td></tr>';
    }).join('');
    var seed = function (n) { return st[n - 1] ? teams[st[n - 1].id] : null; };
    pairsEl.innerHTML = d.pairs.map(function (p) {
      var a = seed(p[1]), b = p[2] ? seed(p[2]) : null;
      return '<li><span class="k">' + esc(p[0]) + '</span><span class="' + (a && a.hero ? 'me' : '') + '">' + p[1] + '. ' + esc(a ? a.name : '') + '</span>' + (b ? '<i>v</i><span class="' + (b.hero ? 'me' : '') + '">' + p[2] + '. ' + esc(b.name) + '</span>' : '') + '</li>';
    }).join('');
    var heroSeed = 0;
    st.forEach(function (r, i) { if (teams[r.id].hero) heroSeed = i + 1; });
    var msg = changed ? changed + (changed === 1 ? ' result' : ' results') + ' changed from real life. ' : open ? '' : 'These are the real results. ';
    if (open) msg += open + (open === 1 ? ' game' : ' games') + ' not picked yet. ';
    var nick = d.nick || 'Boaters';
    msg += heroSeed === 1 ? 'The ' + nick + ' are the 1 seed. The machine is working correctly.' : heroSeed <= d.tags[0][0] ? 'The ' + nick + ' are the ' + heroSeed + ' seed, which the machine considers a rounding error.' : 'The machine has the ' + nick + ' at ' + heroSeed + '. The machine has been reported to its manufacturer.';
    noteEl.textContent = msg;
    Array.prototype.forEach.call(gamesEl.querySelectorAll('button[data-g]'), function (b) {
      var i = Number(b.getAttribute('data-g')), id = Number(b.getAttribute('data-t'));
      b.classList.toggle('on', picks[i] === id);
      b.classList.toggle('flip', picks[i] === id && real[i] && real[i] !== id);
      b.setAttribute('aria-pressed', picks[i] === id ? 'true' : 'false');
    });
  }

  var weeks = {};
  d.games.forEach(function (g, i) { (weeks[g[0]] = weeks[g[0]] || []).push(i); });
  gamesEl.innerHTML = Object.keys(weeks).map(function (w) {
    return '<div class="sc-week"><h4>Week ' + w + (weeks[w].some(function (i) { return !real[i]; }) ? ' <span class="now">to be played</span>' : '') + '</h4>' + weeks[w].map(function (i) {
      var g = d.games[i];
      var btn = function (id) { return '<button type="button" data-g="' + i + '" data-t="' + id + '" class="' + (teams[id].hero ? 'hero' : '') + '">' + esc(teams[id].name) + '</button>'; };
      return '<div class="sc-game">' + btn(g[1]) + btn(g[2]) + '</div>';
    }).join('') + '</div>';
  }).join('');
  gamesEl.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-g]');
    if (!b) return;
    var i = Number(b.getAttribute('data-g')), id = Number(b.getAttribute('data-t'));
    picks[i] = picks[i] === id && !real[i] ? 0 : id;
    draw();
  });
  document.getElementById('sc-reset').addEventListener('click', function () { picks = real.slice(); draw(); });
  document.getElementById('sc-clear').addEventListener('click', function () { picks = real.map(function () { return 0; }); draw(); });
  document.getElementById('sc-chalk').addEventListener('click', function () {
    // Every game to the team that has scored more points this season.
    picks = d.games.map(function (g) { return teams[g[1]].pf >= teams[g[2]].pf ? g[1] : g[2]; });
    draw();
  });
  draw();
})();
