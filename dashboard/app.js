// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  // The multiple is per category (row.base_multiple, from the model's category_multiples or its
  // fallback) times the row's size factor (row.size_factor, or recomputed from the model when the
  // row does not carry one), not one flat number. A protocol younger than the model's young_age_days
  // scores the young growth cap, not the full cap.
  function impliedOf(row, model) {
    var age0 = row.age_days === null || row.age_days === undefined ? null : row.age_days;
    var cap = (age0 !== null && age0 < model.young_age_days) ? model.young_growth_cap : model.growth_cap;
    var growth = Math.min(cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = age0 === null ? model.unknown_age_days : age0;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var multiple = row.base_multiple === null || row.base_multiple === undefined ? multipleFor(row.category, model) : row.base_multiple;
    var sizeFactor = row.size_factor === null || row.size_factor === undefined ? sizeFactorFor(row, model) : row.size_factor;
    return Math.max(1, Math.round(row.tvl_usd * multiple * sizeFactor * growthMult * maturity));
  }
  function multipleFor(category, model) {
    if (category !== null && category !== undefined && Object.prototype.hasOwnProperty.call(model.category_multiples || {}, category)) return model.category_multiples[category];
    return model.fallback_multiple;
  }
  // The size factor, recomputed from the model when a row does not carry one: the category's median
  // live TVL (or the global median for a category without enough comparators) is the reference.
  function sizeFactorFor(row, model) {
    var reference = (row.category !== null && row.category !== undefined && Object.prototype.hasOwnProperty.call(model.category_median_tvl_live || {}, row.category))
      ? model.category_median_tvl_live[row.category]
      : model.median_tvl_live_global;
    var raw = Math.pow(row.tvl_usd / reference, model.size_exponent);
    return Math.min(model.size_factor_cap_high, Math.max(model.size_factor_cap_low, raw));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function isCurator(p) {
    var c = (p.category || '').toLowerCase();
    return c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('collateral market') >= 0) return 'Supply $' + capital + " of collateral to a " + name + " market on " + chain + ", check that market's collateral factor and liquidation threshold first, and keep the position open.";
    if (c.indexOf('restak') >= 0) return 'Restake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ', note which operator or AVS it restakes to, and keep the receipt.';
    if (c.indexOf('stablecoin wrapper') >= 0 || c.indexOf('wrapper') >= 0) return 'Wrap $' + capital + ' of the underlying stablecoin into ' + name + ' on ' + chain + ', check the peg and the unwrap fee first, and hold the wrapped token.';
    if (c.indexOf('staking pool') >= 0) return 'Deposit $' + capital + ' into the ' + name + ' staking pool on ' + chain + ', check the pool fee and the unbonding period first, and keep the receipt.';
    if (c === 'chain') return 'Use $' + capital + ' on ' + name + "'s own app on " + chain + ': stake the native token or pay gas from the same wallet, and keep the position open.';
    if (c.indexOf('cedefi') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ', check its custody and proof-of-reserves page first, and keep the position open.';
    if (c.indexOf('payment') >= 0) return 'Fund $' + capital + ' into ' + name + ' on ' + chain + ', check its supported payment rails and settlement time first, and use it for one payment.';
    if (c.indexOf('governance') >= 0) return 'Lock $' + capital + ' of the governance token through ' + name + ' on ' + chain + ' for the active incentive gauge or vote epoch, and keep the lock open.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function detailFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('collateral market') >= 0) return "Open " + name + "'s market list on " + chain + " and write down each market's collateral factor, borrow rate and liquidation threshold before you supply anything.";
    if (c.indexOf('restak') >= 0) return 'Check which operator or AVS ' + name + ' restakes to on ' + chain + ', and read its slashing terms, before you restake.';
    if (c.indexOf('stablecoin wrapper') >= 0 || c.indexOf('wrapper') >= 0) return "Check the wrapper's peg, the exact stablecoin it wraps, and the unwrap fee on " + chain + ' before you wrap anything.';
    if (c.indexOf('staking pool') >= 0) return 'Check the ' + name + " pool's fee, the validator set behind it and the unbonding period on " + chain + ' before you deposit.';
    if (c === 'chain') return "Read " + name + "'s own docs for the native token's staking yield and the chain's gas cost on " + chain + ' before you move funds.';
    if (c.indexOf('cedefi') >= 0) return "Read " + name + "'s custody arrangement and latest proof-of-reserves statement before you deposit, because CeDeFi yield depends on its custodian.";
    if (c.indexOf('payment') >= 0) return "Check " + name + "'s supported payment rails, fees and settlement time on " + chain + ' before you fund a payment.';
    if (c.indexOf('governance') >= 0) return "Check " + name + "'s governance forum for the active incentive gauge, the vote epoch and the lock length on " + chain + ' before you lock anything.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return "Check " + name + "'s supply rate, borrow rate and collateral factor on " + chain + ' before you supply, and note the liquidation threshold.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return "Check the pool's fee tier, the reward token and its vesting, and the pool's depth on " + chain + ' before you provide liquidity.';
    if (c.indexOf('bridge') >= 0) return 'Confirm the destination chain, the bridge fee and the expected arrival time on ' + name + "'s own page before you bridge.";
    if (c.indexOf('staking') >= 0) return 'Check the staking yield, the validator or operator set, and the unbonding period on ' + chain + ' before you stake.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Check the funding rate, the liquidation price and the maintenance margin on ' + name + ' before you open a position.';
    if (c.indexOf('prediction') >= 0) return "Read the market's resolution rules and the expiry on " + name + ' before you place a position.';
    if (c.indexOf('stable') >= 0) return "Check the stable asset's peg, its backing and the redemption path on " + chain + ' before you mint or deposit.';
    if (c.indexOf('rwa') >= 0) return 'Check the underlying real-world asset, its custodian and the redemption terms on ' + chain + ' before you mint.';
    if (c.indexOf('insurance') >= 0) return 'Read the cover terms, the exclusions and the claim window on ' + chain + ' before you buy cover from ' + name + '.';
    return "Open " + name + "'s own docs page and check the current yield, fees and lock-up on " + chain + ' before you deposit.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var name = p.name;
    var change = p.change_7d;
    var wallet = { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' };
    var holdStep = { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' };
    var logStep = { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' };
    var momentum;
    if (isCurator(p)) {
      momentum = (change !== null && change !== undefined && change < -10)
        ? { text: name + "'s TVL fell " + change.toFixed(2) + '% in the last 7 days, so do not add funds yet: open the vault page and check whether the curator reallocated or the withdrawal queue lengthened.', cost: 'no fee to check', time: '10 minutes' }
        : { text: 'If the 7-day TVL change drops below -10%, do not add funds yet: open the vault page and check whether the curator reallocated or the withdrawal queue lengthened.', cost: 'no fee to check', time: '10 minutes' };
      return [
        wallet,
        { text: 'Compare the ' + name + ' vaults on ' + chain + " on the protocol's own vault page: pick by APY, the curator fee, and the underlying markets the vault allocates to, not by which vault is listed first.", cost: 'no fee to compare', time: '20 minutes' },
        { text: 'Deposit $' + capital + ' into the ' + name + ' vault you chose on ' + chain + ' and keep the shares or receipt.', cost: '$' + capital + ' of capital and gas', time: '15 minutes' },
        { text: "Write down the vault's underlying markets and allocation from the vault page: if the allocation changes, the curator reallocated.", cost: 'no fee to check', time: '10 minutes' },
        { text: 'Once a week, check the vault page: APY, fee and allocation still the same or changed. Top up only a small amount, and only while the allocation still fits. Do not borrow, swap or vote: a curator vault does not work that way.', cost: 'gas for a top-up only', time: '10 minutes a week' },
        holdStep,
        momentum,
        { text: "Before you exit, check the vault's withdrawal queue and the protocol's own points or rewards page, claim only from the link it publishes, then write the wallet, the dates and every transaction in a farm log.", cost: 'gas for the withdrawal', time: '15 minutes' }
      ].map(stepText);
    }
    momentum = (change !== null && change !== undefined && change < -10)
      ? { text: name + "'s TVL fell " + change.toFixed(2) + '% in the last 7 days, so do not add funds yet: check the protocol\'s own page for what changed before you top up.', cost: 'no fee to check', time: '10 minutes' }
      : { text: 'If the 7-day TVL change drops below -10%, pause top-ups and check the protocol\'s own page for what changed before you add more funds.', cost: 'no fee to check', time: '10 minutes' };
    return [
      wallet,
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: detailFor(p, chain), cost: 'no fee to check', time: '10 minutes' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      holdStep,
      momentum,
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      logStep
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x category_multiple x size_factor x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )'
      ),
      el('p', { class: 'sub', text: 'category_multiple is the median market-cap/TVL of live-token protocols in the row\u2019s category (at least 3 comparators), or ' + m.fallback_multiple + ' for a category without enough comparators. Multiples: Cross Chain Bridge 1.2205, Privacy 0.9691, Canonical Bridge 0.7464, Basis Trading 0.6544, Bridge 0.5567, Dexs 0.3424, RWA 0.2748, Yield 0.1802, CDP 0.1687, Yield Aggregator 0.151, Indexes 0.1477, Lending 0.1324, CEX 0.0748, Liquid Staking 0.0406.' }),
      el('p', { class: 'sub', text: 'size_factor adjusts that multiple for the protocol\u2019s own size: (tvl_usd / median live TVL of the category) ^ ' + m.size_exponent + ', clamped to [' + m.size_factor_cap_low + ', ' + m.size_factor_cap_high + ']. Big protocols score a lower multiple, small ones a higher one, because the snapshot\u2019s live multiples fall as TVL grows. A category without enough comparators uses the global median live TVL of $32.6M as its size reference. Growth is clamped to +' + m.young_growth_cap + '% (not +' + m.growth_cap + '%) for a protocol younger than ' + m.young_age_days + ' days, because a new listing\u2019s first-week spike is noise, not signal.' }),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { class: 'num', text: String(row.base_multiple === null || row.base_multiple === undefined ? multipleFor(row.category, DATA.model) : row.base_multiple) })),
        el('div', null, el('span', { text: 'Size factor' }), el('b', { class: 'num', text: (row.size_factor === null || row.size_factor === undefined ? sizeFactorFor(row, DATA.model) : row.size_factor).toFixed(4) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': TVL x category multiple x size factor x growth multiplier x maturity multiplier = implied value. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
