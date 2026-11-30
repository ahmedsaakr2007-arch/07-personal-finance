/* Envelope web app, part 4: Reports (spending, income vs expense, trends, net worth, age of money). */
(function () {
  'use strict';
  var h = K.h, A = K.api, EV = window.EV;
  var TABS = [['spending', 'Spending'], ['income', 'Income vs expense'], ['trends', 'Trends'], ['networth', 'Net worth'], ['age', 'Age of money']];
  var RS = {range: 'month'};

  function range(kind) {
    var now = new Date(), y = now.getFullYear(), m = now.getMonth();
    function iso(d) { return K.iso(d); }
    if (kind === 'month') return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
    if (kind === 'last') return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    if (kind === '3m') return [iso(new Date(y, m - 2, 1)), iso(new Date(y, m + 1, 0))];
    if (kind === 'year') return [iso(new Date(y, 0, 1)), iso(new Date(y, 11, 31))];
    return ['2000-01-01', '2100-01-01'];
  }

  function spending(box) {
    var r = range(RS.range);
    var seg = EV.segmented([['month', 'This month'], ['last', 'Last month'], ['3m', 'Last 3 months'], ['year', 'This year'], ['all', 'All time']], RS.range, function (v) { RS.range = v; spending(box); });
    A('report/spending?' + EV.qs({start: r[0], end: r[1]})).then(function (d) {
      K.clear(box); box.appendChild(h('div', {class: 'filters'}, seg));
      var parts = d.groups.map(function (g) { return {label: g.name, value: g.spent, color: g.color}; });
      var max = d.categories.length ? d.categories[0].spent : 1;
      var cats = h('div');
      d.categories.slice(0, 14).forEach(function (c) { cats.appendChild(EV.bar(c.name, c.spent, max, c.color, EV.money(c.spent) + ' \u00B7 ' + c.pct + '%')); });
      var pay = h('div');
      var pmax = d.payees && d.payees.length ? d.payees[0].spent : 1;
      (d.payees || []).slice(0, 10).forEach(function (p) { pay.appendChild(EV.bar(p.name, p.spent, pmax, 'var(--accent)', EV.money(p.spent))); });
      box.appendChild(h('div', {class: 'grid cols-2'},
        K.card('By group', h('div', {class: 'row'}, K.donut(parts, {center: EV.money(d.total)}), K.legend(parts.map(function (p) { return {label: p.label, value: EV.money(p.value), color: p.color}; })))),
        K.card('Top payees', d.payees && d.payees.length ? pay : EV.empty('No spending in this period')),
        K.card('By category', d.categories.length ? cats : EV.empty('No spending in this period'), K.btn('CSV', 'ghost sm', function () { K.csv('spending.csv', ['Category', 'Group', 'Spent'], d.categories.map(function (c) { return [c.name, c.grp, c.spent]; })); }, 'download'), 'span2')));
    }, K.fail);
  }

  function income(box) {
    A('report/income?months=12').then(function (d) {
      K.clear(box);
      var ms = d.months.filter(function (m) { return m.income || m.expense; });
      var maxv = Math.max.apply(null, ms.map(function (m) { return Math.max(m.income, m.expense); }).concat([1]));
      var tot = ms.reduce(function (t, m) { return {i: t.i + m.income, e: t.e + m.expense}; }, {i: 0, e: 0});
      box.appendChild(h('div', {class: 'kpis'}, K.stat('dollar', 'Income', EV.money(tot.i), '', 'var(--ok)'), K.stat('cart', 'Spending', EV.money(tot.e), '', 'var(--accent)'), K.stat('trend', 'Saved', EV.money(tot.i - tot.e), tot.i ? Math.round((tot.i - tot.e) / tot.i * 100) + '% of income' : '', 'var(--ok)')));
      var rows = h('div', {class: 'stack'});
      ms.forEach(function (m) { rows.appendChild(h('div', null, h('div', {class: 'row between'}, h('b', null, EV.monthName(m.month)), h('b', {class: 'num ' + (m.net >= 0 ? 'pos' : 'neg')}, EV.signed(m.net))), EV.bar('Income', m.income, maxv, 'var(--mint)'), EV.bar('Spending', m.expense, maxv, 'var(--accent)'))); });
      box.appendChild(K.card('Month by month', rows, K.btn('CSV', 'ghost sm', function () { K.csv('income-expense.csv', ['Month', 'Income', 'Expense', 'Net'], ms.map(function (m) { return [m.month, m.income, m.expense, m.net]; })); }, 'download')));
    }, K.fail);
  }

  function trends(box) {
    A('report/trends?months=6').then(function (d) {
      K.clear(box);
      var n = d.months.length, maxv = 1;
      d.series.forEach(function (s) { s.values.forEach(function (v) { if (v > maxv) maxv = v; }); });
      var w = 640, ht = 260, pb = 28, pt = 12;
      var svg = K.svg('svg', {viewBox: '0 0 ' + w + ' ' + ht, class: 'chart', role: 'img'});
      for (var g = 0; g <= 4; g++) { var y = pt + (ht - pt - pb) * g / 4; svg.appendChild(K.svg('line', {x1: 0, x2: w, y1: y, y2: y, stroke: 'var(--line)', 'stroke-dasharray': '3 4'})); }
      d.series.forEach(function (s) {
        var pts = s.values.map(function (v, i) { return [n > 1 ? 20 + i * (w - 40) / (n - 1) : w / 2, ht - pb - (ht - pt - pb) * v / maxv]; });
        svg.appendChild(K.svg('polyline', {points: pts.map(function (p) { return p.join(','); }).join(' '), fill: 'none', stroke: s.color, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'}));
        pts.forEach(function (p, i) { var c = K.svg('circle', {cx: p[0], cy: p[1], r: 4, fill: 'var(--card)', stroke: s.color, 'stroke-width': 2.5}); c.appendChild(K.svg('title', {})).textContent = s.name + ': ' + s.values[i]; svg.appendChild(c); });
      });
      d.months.forEach(function (m, i) { var t = K.svg('text', {x: n > 1 ? 20 + i * (w - 40) / (n - 1) : w / 2, y: ht - 8, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)'}); t.textContent = EV.monthName(m, true); svg.appendChild(t); });
      var tbl = K.table({cols: [{key: 'name', label: 'Group', render: function (r) { return h('span', null, h('i', {class: 'flag', style: {background: r.color, marginInlineEnd: '8px'}}), r.name); }}].concat(d.months.map(function (m, i) { return {key: 'm' + i, label: EV.monthName(m, true), align: 'right', render: function (r) { return EV.money(r.values[i]); }}; })),
        rows: d.series.map(function (s) { var o = {name: s.name, color: s.color, values: s.values}; return o; }), pageSize: 12});
      box.appendChild(h('div', {class: 'stack'}, K.card('Spending by group over six months', h('div', null, svg, K.legend(d.series.map(function (s) { return {label: s.name, value: EV.money(s.values[n - 1]), color: s.color}; })))), K.card('Table', tbl)));
    }, K.fail);
  }

  function networth(box) {
    A('networth').then(function (d) {
      K.clear(box);
      var min = Math.min.apply(null, d.series.map(function (s) { return s.net; }).concat([0]));
      box.appendChild(h('div', {class: 'kpis'}, K.stat('trend', 'Net worth', EV.money(d.now.net), '', d.now.net >= 0 ? 'var(--ok)' : 'var(--bad)'), K.stat('bank', 'Assets', EV.money(d.now.assets), '', 'var(--accent)'), K.stat('loan', 'Debts', EV.money(d.now.debts), '', 'var(--bad)')));
      box.appendChild(K.card('Over time', K.line(d.series.map(function (s) { return {label: EV.monthName(s.day.slice(0, 7), true), value: Math.round(s.net - min) + 1}; }), {height: 240})));
      var accts = EV.cache.accounts || [];
      EV.accounts().then(function (as) {
        var assets = as.filter(function (a) { return !a.closed && a.balance > 0; }), debts = as.filter(function (a) { return !a.closed && a.balance < 0; });
        var am = Math.max.apply(null, assets.map(function (a) { return a.balance; }).concat([1])), dm = Math.max.apply(null, debts.map(function (a) { return -a.balance; }).concat([1]));
        box.appendChild(h('div', {class: 'grid cols-2'}, K.card('Assets', h('div', null, assets.map(function (a) { return EV.bar(a.name, a.balance, am, a.color); }))), K.card('Debts', debts.length ? h('div', null, debts.map(function (a) { return EV.bar(a.name, -a.balance, dm, 'var(--bad)', EV.money(-a.balance)); })) : EV.empty('No debts'))));
      });
      void accts;
    }, K.fail);
  }

  function age(box) {
    A('age').then(function (d) {
      K.clear(box);
      var hist = d.history.filter(function (x, i, arr) { return i === arr.length - 1 || arr[i + 1].day !== x.day; });
      box.appendChild(h('div', {class: 'grid cols-2'},
        K.card('Age of money', h('div', {class: 'stack'}, h('div', {class: 'hero-nw', style: {margin: 0}}, h('div', null, h('small', null, 'Today'), h('div', {class: 'big'}, d.days + ' days')), h('p', null, d.days >= 30 ? 'You spend money that is more than a month old. That is the goal.' : 'Try to spend money that has waited longer than 30 days.')))),
        K.card('Last 60 days', K.line(hist.slice(-40).map(function (x) { return {label: EV.dayShort(x.day), value: x.age}; }), {height: 200}))));
      box.appendChild(h('div', {class: 'note'}, 'Age of money shows how long money sits in your accounts before you spend it. It looks at the last ten outflows and counts from the day each dollar came in.'));
    }, K.fail);
  }

  EV.PAGES.reports = function (mount) {
    mount.className = 'main';
    var tab = EV.arg() || 'spending';
    var seg = h('div', {class: 'seg'}, TABS.map(function (t) { return h('button', {type: 'button', class: t[0] === tab ? 'on' : '', onclick: function () { EV.go('reports', t[0]); }}, t[1]); }));
    mount.appendChild(EV.title('Reports', 'See where the money goes', h('button', {class: 'btn ghost sm no-print', type: 'button', onclick: function () { window.print(); }}, K.icon('printer', 16), 'Print')));
    mount.appendChild(h('div', {class: 'filters'}, seg));
    var box = h('div'); mount.appendChild(box); K.loading(box);
    ({spending: spending, income: income, trends: trends, networth: networth, age: age}[tab] || spending)(box);
  };
})();
