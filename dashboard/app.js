// Token Radar dashboard: board, detail, filters, live view, set-aside view,
// and a model sandbox that recomputes the ranking from the same formula
// main.ts runs. No network, no fetch: all data comes from window.RADAR in
// ../data.js. Hash state, so each view has a link: #detail=<slug> opens a
// protocol, #cat=<Category> filters the board, #watchlist=1 keeps the
// watchlist, #tab=live|setaside|model switches the view.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D || !D.rows) { document.getElementById('main').textContent = 'No radar data.'; return; }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var fmtUsd = function (n) {
    if (n == null) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  };
  var fmtPct = function (n) {
    if (n == null) return '—';
    var v = Math.round(n * 100) / 100;
    return (v > 0 ? '+' : '') + v + '%';
  };
  var pctClass = function (n) { return n == null ? 'flat' : n > 0 ? 'up' : n < 0 ? 'down' : 'flat'; };
  var fmtAge = function (n) {
    if (n == null) return 'unknown';
    if (n < 30) return n + 'd';
    if (n < 365) return Math.round(n / 30) + 'mo';
    return (n / 365).toFixed(1) + 'y';
  };

  // ---- header meta -------------------------------------------------------
  $('meta').innerHTML =
    '<div><dt>Ranked</dt><dd>' + D.board_size + '</dd></div>' +
    '<div><dt>Watchlist</dt><dd>' + D.watchlist_size + '</dd></div>' +
    '<div><dt>Early finds</dt><dd>' + D.early_size + '</dd></div>' +
    '<div><dt>Live tokens</dt><dd>' + D.live_size + '</dd></div>' +
    '<div><dt>As of</dt><dd><small>' + esc(D.as_of) + '</small></dd></div>';
  $('src').textContent = 'Data: ' + D.source + '. Snapshot floor ' + fmtUsd(D.floor_usd) +
    ' TVL. Model ' + esc(D.model_version) + ': implied = TVL x ' + D.model.base_multiple +
    ' x momentum x maturity x category x breadth.';

  // ---- filter controls ---------------------------------------------------
  var cats = {}, chains = {};
  D.rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  Object.keys(cats).sort().forEach(function (c) {
    $('cat').appendChild(new Option(c, c));
  });
  Object.keys(chains).sort().forEach(function (c) {
    $('chain').appendChild(new Option(c, c));
  });

  var state = { tab: 'board', q: '', cat: '', chain: '', watch: false, sort: 'rank', dir: 1, detail: null };

  // The model, as code: the same five factors main.ts runs, so the sandbox
  // recomputes a ranking instead of re-sorting a hardcoded list.
  function scoreRow(r, m) {
    var g = r.change_7d == null ? 0 : Math.min(m.growth_cap, Math.max(m.growth_floor, r.change_7d));
    var momentum = 1 + (g / 100) * m.growth_weight;
    var age = r.age_days == null ? D.fallback_age_days : r.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var breadth = 1 + m.breadth_step * Math.min(Math.max(r.chains.length - 1, 0), m.breadth_max);
    return Math.max(1, Math.round(r.tvl_usd * m.base_multiple * momentum * maturity * r.category_factor * breadth));
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort, dir = state.dir;
    var val = function (r) {
      return key === 'name' ? r.name.toLowerCase() : key === 'category' ? (r.category || '') :
        key === 'tvl' ? r.tvl_usd : key === 'chg' ? (r.change_7d == null ? -1e9 : r.change_7d) :
        key === 'age' ? (r.age_days == null ? -1 : r.age_days) :
        key === 'implied' ? r.implied_value_usd : r.rank;
    };
    rows.sort(function (a, b) {
      var x = val(a), y = val(b);
      return (x < y ? -1 : x > y ? 1 : a.slug < b.slug ? -1 : 1) * dir;
    });
    return rows;
  }

  function rowHtml(r) {
    return '<tr data-slug="' + esc(r.slug) + '"' + (state.detail === r.slug ? ' class="sel"' : '') + '>' +
      '<td class="num">' + r.rank + '</td>' +
      '<td><span class="name">' + esc(r.name) + '</span>' +
      (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') +
      '<br><span class="slug">' + esc(r.slug) + '</span></td>' +
      '<td>' + esc(r.category || '—') + '</td>' +
      '<td>' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
      '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
      '<td class="num ' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</td>' +
      '<td class="num opt">' + fmtAge(r.age_days) + '</td>' +
      '<td class="num"><strong>' + fmtUsd(r.implied_value_usd) + '</strong></td></tr>';
  }

  function renderBoard() {
    var rows = filteredRows();
    $('count').textContent = rows.length + ' of ' + D.board_size + ' protocols';
    var arrow = function (k) { return state.sort === k ? (state.dir === 1 ? ' ▲' : ' ▼') : ''; };
    var th = function (k, label, cls) {
      return '<th class="sortable' + (cls ? ' ' + cls : '') + '" data-sort="' + k + '">' + label + arrow(k) + '</th>';
    };
    $('main').innerHTML = '<table><thead><tr>' + th('rank', '#', 'num') + th('name', 'Protocol') +
      th('category', 'Category') + '<th>Chains</th>' + th('tvl', 'TVL', 'num') +
      th('chg', '7d', 'num') + th('age', 'Age', 'num opt') + th('implied', 'Implied value', 'num') +
      '</tr></thead><tbody>' + rows.map(rowHtml).join('') + '</tbody></table>' +
      '<p class="note">Click a row for its model breakdown and farm plan. Rank is the model\u2019s claim, ' +
      'not the table order: sort any column and the ranks stay with their protocols.</p>';
    $('main').querySelectorAll('th.sortable').forEach(function (el) {
      el.addEventListener('click', function () {
        var k = el.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir;
        else { state.sort = k; state.dir = k === 'name' || k === 'category' ? 1 : -1; }
        renderBoard();
      });
    });
    $('main').querySelectorAll('tbody tr').forEach(function (el) {
      el.addEventListener('click', function () { openDetail(el.getAttribute('data-slug')); });
    });
  }

  function renderLive() {
    $('toolbar').style.display = 'none';
    $('count').textContent = '';
    var rows = D.live.map(function (p) {
      return '<tr><td><span class="name">' + esc(p.name) + '</span><br><span class="slug">' + esc(p.slug) + '</span></td>' +
        '<td>' + esc(p.category || '—') + '</td><td>' + esc(p.chains.slice(0, 2).join(', ')) + '</td>' +
        '<td class="num">' + fmtUsd(p.tvl_usd) + '</td>' +
        '<td class="num"><strong>' + fmtUsd(p.mcap_usd) + '</strong></td>' +
        '<td class="num ' + pctClass(p.change_7d) + '">' + fmtPct(p.change_7d) + '</td></tr>';
    }).join('');
    $('main').innerHTML = '<div class="card"><h2>Live tokens</h2><p>These protocols already have a token that trades, so the board shows the ' +
      'market\u2019s own value — the market cap — and never mixes them into the ranking. A launch radar that ' +
      'cannot tell a traded token from a token still to come is not a radar.</p></div>' +
      '<table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">Market cap</th><th class="num">7d</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>';
  }

  function renderSetAside() {
    $('toolbar').style.display = 'none';
    $('count').textContent = '';
    var rows = D.set_aside.map(function (p) {
      return '<tr><td><span class="name">' + esc(p.name) + '</span><br><span class="slug">' + esc(p.slug) + '</span></td>' +
        '<td>' + esc(p.category || '—') + '</td><td class="num">' + fmtUsd(p.tvl_usd) + '</td>' +
        '<td>' + esc(p.reason) + '</td></tr>';
    }).join('');
    $('main').innerHTML = '<div class="card"><h2>Set aside</h2><p>' + D.set_aside_size + ' pre-token protocols are ' +
      'not ranked, because each is a wrapped, staked or bridged product of a token that already trades, ' +
      'a versioned pool of another protocol, or an exchange\u2019s own product. Their token is not a launch ' +
      'still to come, so ranking them would flatter the board and mislead the reader. They stay visible ' +
      'here, with the rule that set each one aside.</p></div>' +
      '<table><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th>Why set aside</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>';
  }

  function renderModel() {
    $('toolbar').style.display = 'none';
    $('count').textContent = '';
    var m = D.model;
    $('main').innerHTML = '<div class="card"><h2>How the radar scores</h2>' +
      '<p>One formula scores every protocol. No name is ever special-cased: the same function runs ' +
      'over the whole snapshot, and the sandbox below recomputes the ranking live from it.</p>' +
      '<div class="formula">implied = TVL x base_multiple\n' +
      '        x (1 + clamp(change_7d, floor, cap) / 100 x growth_weight)\n' +
      '        x (maturity_floor + min(age, maturity_days) / maturity_days x maturity_range)\n' +
      '        x category_factor x (1 + breadth_step x min(chains - 1, breadth_max))</div>' +
      '<h3>Why each factor</h3><p><strong>Scale (TVL x ' + m.base_multiple + '):</strong> how much value the protocol ' +
      'already guards. <strong>Momentum:</strong> seven-day TVL change, clamped to ' + m.growth_floor + '%..+' + m.growth_cap +
      '%, so one week of +4000% — a data spike, not a trend — cannot decide the board. ' +
      '<strong>Maturity:</strong> ' + m.maturity_floor + ' plus up to ' + m.maturity_range + ' over ' + m.maturity_days +
      ' days with no token: a protocol that ran for years without issuing one has more pent-up value, and a ' +
      'protocol with no listing date takes the ranked set\u2019s median age. <strong>Category (0.95–1.10):</strong> ' +
      'fee-earning categories convert TVL into revenue a token can capture; infrastructure converts it less ' +
      'directly. <strong>Breadth:</strong> +' + (m.breadth_step * 100) + '% per extra chain, up to ' + m.breadth_max + '.</p>' +
      '<h3>Sandbox: change the model, watch the board move</h3>' +
      '<div class="sandbox"><label>Base multiple <output id="o-base">' + m.base_multiple + '</output>' +
      '<input id="s-base" type="range" min="0.1" max="0.5" step="0.05" value="' + m.base_multiple + '"></label>' +
      '<label>Growth weight <output id="o-growth">' + m.growth_weight + '</output>' +
      '<input id="s-growth" type="range" min="0" max="1.5" step="0.25" value="' + m.growth_weight + '"></label>' +
      '<label>Maturity floor <output id="o-mat">' + m.maturity_floor + '</output>' +
      '<input id="s-mat" type="range" min="0.3" max="0.8" step="0.05" value="' + m.maturity_floor + '"></label>' +
      '<p class="note">The submitted board uses the defaults above. Move a slider and the top 10 recompute ' +
      'from the same formula — proof the ranking is a function of the snapshot, not a list typed in by hand.</p>' +
      '<div id="sandbox-top"></div></div></div>';
    var update = function () {
      var mm = {
        base_multiple: parseFloat($('s-base').value), growth_weight: parseFloat($('s-growth').value),
        growth_floor: m.growth_floor, growth_cap: m.growth_cap,
        maturity_floor: parseFloat($('s-mat').value), maturity_range: m.maturity_range,
        maturity_days: m.maturity_days, breadth_step: m.breadth_step, breadth_max: m.breadth_max
      };
      $('o-base').textContent = mm.base_multiple.toFixed(2);
      $('o-growth').textContent = mm.growth_weight.toFixed(2);
      $('o-mat').textContent = mm.maturity_floor.toFixed(2);
      var top = D.rows.map(function (r) { return { r: r, v: scoreRow(r, mm) }; })
        .sort(function (a, b) { return b.v - a.v || (a.r.slug < b.r.slug ? -1 : 1); }).slice(0, 10);
      $('sandbox-top').innerHTML = '<table><thead><tr><th class="num">#</th><th>Protocol</th>' +
        '<th class="num">Implied value</th><th class="num">Was rank</th></tr></thead><tbody>' +
        top.map(function (t, i) {
          return '<tr><td class="num">' + (i + 1) + '</td><td><span class="name">' + esc(t.r.name) + '</span></td>' +
            '<td class="num"><strong>' + fmtUsd(t.v) + '</strong></td><td class="num">' + t.r.rank + '</td></tr>';
        }).join('') + '</tbody></table>';
    };
    ['s-base', 's-growth', 's-mat'].forEach(function (id) {
      $(id).addEventListener('input', update);
    });
    update();
  }

  // ---- detail view -------------------------------------------------------
  function openDetail(slug) {
    var r = null;
    D.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    state.detail = slug;
    var base = Math.round(r.tvl_usd * D.model.base_multiple);
    var age = r.age_days == null ? D.fallback_age_days : r.age_days;
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detail').hidden = false;
    $('detail').innerHTML = '<button class="close" type="button" id="d-close">Close</button>' +
      '<h2>' + esc(r.name) + '</h2><p class="sub">Rank #' + r.rank + ' · ' + esc(r.category || 'No category') +
      ' · ' + esc(r.chains.join(', ')) + (r.watchlist ? ' · <span class="badge">WATCHLIST</span>' : '') + '</p>' +
      '<div class="big">' + fmtUsd(r.implied_value_usd) + '</div>' +
      '<p class="note">implied value if its record stayed as it is — the radar\u2019s claim, not a prediction of a launch.</p>' +
      '<h3>How the value is built</h3><table class="breakdown"><tbody>' +
      '<tr><td>Scale — TVL ' + fmtUsd(r.tvl_usd) + ' x ' + D.model.base_multiple + '</td><td>' + fmtUsd(base) + '</td></tr>' +
      '<tr><td>Momentum — 7d ' + fmtPct(r.change_7d) + '</td><td>x ' + r.growth_multiplier + '</td></tr>' +
      '<tr><td>Maturity — ' + fmtAge(r.age_days) + ' with no token</td><td>x ' + r.maturity_multiplier + '</td></tr>' +
      '<tr><td>Category — ' + esc(r.category || 'unlisted') + '</td><td>x ' + r.category_factor + '</td></tr>' +
      '<tr><td>Reach — ' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '</td><td>x ' + r.breadth_multiplier + '</td></tr>' +
      '<tr><td>Age used for maturity</td><td>' + (r.age_days == null ? 'median ' + age + 'd' : age + 'd') + '</td></tr>' +
      '</tbody></table>' +
      '<h3>Farm plan</h3><ol class="steps">' + steps + '</ol>' +
      '<p class="note">Each step states what it costs and how long it takes. Never pay to claim: a link that ' +
      'asks for a fee to claim is not the protocol\u2019s.</p>';
    $('d-close').addEventListener('click', closeDetail);
    if (state.tab === 'board') renderBoard();
    $('detail').scrollTop = 0;
  }
  function closeDetail() {
    state.detail = null;
    $('detail').hidden = true;
    if (state.tab === 'board') renderBoard();
  }

  // ---- tabs, toolbar, hash ----------------------------------------------
  function setTab(tab) {
    state.tab = tab;
    $('tabs').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
    $('toolbar').style.display = tab === 'board' ? '' : 'none';
    if (tab === 'board') renderBoard();
    else if (tab === 'live') renderLive();
    else if (tab === 'setaside') renderSetAside();
    else renderModel();
  }
  $('tabs').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); });
  });
  $('q').addEventListener('input', function () { state.q = $('q').value; renderBoard(); });
  $('cat').addEventListener('change', function () { state.cat = $('cat').value; renderBoard(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; renderBoard(); });
  $('watch').addEventListener('change', function () { state.watch = $('watch').checked; renderBoard(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });

  var hash = (location.hash || '').replace(/^#/, '');
  var params = {};
  hash.split('&').forEach(function (part) {
    var kv = part.split('=');
    if (kv[0]) params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
  });
  if (params.tab) state.tab = params.tab;
  if (params.cat) { state.cat = params.cat; $('cat').value = params.cat; }
  if (params.chain) { state.chain = params.chain; $('chain').value = params.chain; }
  if (params.watchlist === '1') { state.watch = true; $('watch').checked = true; }
  if (params.q) { state.q = params.q; $('q').value = params.q; }
  setTab(state.tab);
  if (params.detail) openDetail(params.detail);
})();
