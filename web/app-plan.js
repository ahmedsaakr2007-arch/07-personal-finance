/* Envelope web app, part 5: Scheduled payments, Debt and loans, Investments, Rules and payees, Settings. */
(function () {
  'use strict';
  var h = K.h, A = K.api, EV = window.EV;

  /* ------------------------------------------------------------ scheduled */
  var FREQ = [['weekly', 'Weekly'], ['biweekly', 'Every two weeks'], ['monthly', 'Monthly'], ['quarterly', 'Every three months'], ['yearly', 'Yearly']];
  function recModal() {
    Promise.all([EV.accounts(), EV.categories()]).then(function (r) {
      var accts = r[0], cats = r[1];
      var acct = EV.acctSelect(accts, '', function (a) { return a.kind !== 'loan' && a.kind !== 'asset' && a.kind !== 'investment'; }), payee = K.input({placeholder: 'For example Netflix'}), amt = K.input({type: 'number', step: '0.01', min: '0'}), dir = 'out';
      var seg = EV.segmented([['out', 'Outflow'], ['in', 'Inflow']], dir, function (v) { dir = v; });
      var freq = K.select(FREQ, 'monthly'), next = K.input({type: 'date', value: K.addDays(K.today(), 7)}), cat = EV.catSelect(cats, '', 'No category'), memo = K.input({placeholder: 'Memo'});
      var auto = h('input', {type: 'checkbox'}); auto.checked = true;
      var m = K.modal('Schedule a transaction', h('div', {class: 'stack'}, K.field('Account', acct), K.field('Payee', payee), h('div', {class: 'form-grid'}, K.field('Direction', seg), K.field('Amount', amt)),
        h('div', {class: 'form-grid'}, K.field('Repeats', freq), K.field('Next date', next)), K.field('Category', cat), K.field('Memo', memo), h('label', {class: 'row'}, auto, h('span', null, 'Add it automatically when it is due'))), [
        h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
        h('button', {class: 'btn primary', onclick: function () { A('recurring/add', {account_id: +acct.value, payee: payee.value, amount: Math.abs(EV.num(amt.value)) * (dir === 'out' ? -1 : 1), frequency: freq.value, next_date: next.value, category_id: cat.value ? +cat.value : null, memo: memo.value, auto: auto.checked}).then(function () { m.close(); EV.done('Scheduled'); }, K.fail); }}, 'Schedule')]);
    }, K.fail);
  }
  EV.PAGES.recurring = function (mount) {
    mount.className = 'main'; K.loading(mount);
    A('recurring').then(function (list) {
      K.clear(mount);
      mount.appendChild(EV.title('Scheduled', 'Bills, salary and subscriptions that repeat', K.btn('Schedule', 'primary', recModal, 'plus')));
      var out = list.filter(function (r) { return r.active && r.amount < 0; }).reduce(function (t, r) { return t + (r.frequency === 'weekly' ? r.amount * 4.33 : r.frequency === 'biweekly' ? r.amount * 2.17 : r.frequency === 'quarterly' ? r.amount / 3 : r.frequency === 'yearly' ? r.amount / 12 : r.amount); }, 0);
      var inc = list.filter(function (r) { return r.active && r.amount > 0; }).reduce(function (t, r) { return t + (r.frequency === 'weekly' ? r.amount * 4.33 : r.frequency === 'biweekly' ? r.amount * 2.17 : r.amount); }, 0);
      mount.appendChild(h('div', {class: 'kpis'}, K.stat('repeat', 'Scheduled items', String(list.filter(function (r) { return r.active; }).length), '', 'var(--accent)'), K.stat('cart', 'Monthly bills', EV.money(-out), 'Estimated', 'var(--bad)'), K.stat('dollar', 'Monthly income', EV.money(inc), 'Estimated', 'var(--ok)')));
      var tl = h('div', {class: 'cal-tl'});
      list.forEach(function (r) {
        tl.appendChild(h('div', {class: 'tl ' + (!r.active ? '' : r.state === 'late' ? 'late' : r.state === 'soon' ? 'soon' : ''), style: r.active ? null : {opacity: .6}},
          h('span', null, EV.dayShort(r.next_date), h('br'), h('small', {class: 'muted'}, r.days < 0 ? -r.days + ' days late' : r.days === 0 ? 'Today' : 'In ' + r.days + ' days')),
          h('span', null, h('b', null, r.payee), h('br'), h('small', {class: 'muted'}, (r.category || '') + ' \u00B7 ' + r.account + ' \u00B7 ' + EV.kindFreq(r.frequency))),
          h('span', {class: 'row'}, h('b', {class: 'n num'}, EV.money(r.amount)),
            h('button', {class: 'btn ghost sm', type: 'button', onclick: function () { A('recurring/post', {id: r.id}).then(function () { EV.done('Posted now'); }, K.fail); }}, 'Post now'),
            h('button', {class: 'icon-btn', type: 'button', title: r.active ? 'Pause' : 'Resume', 'aria-label': r.active ? 'Pause' : 'Resume', onclick: function () { A('recurring/toggle', {id: r.id}).then(function () { K.refresh(); }, K.fail); }}, K.icon(r.active ? 'clock' : 'check', 16)))));
      });
      mount.appendChild(K.card('Upcoming', list.length ? tl : EV.empty('Nothing is scheduled yet')));
    }, K.fail);
  };
  EV.kindFreq = function (f) { var r = FREQ.filter(function (x) { return x[0] === f; })[0]; return r ? r[1] : f; };

  /* --------------------------------------------------------- debt and loans */
  function scheduleModal(l) {
    A('loan?' + EV.qs({id: l.id})).then(function (d) {
      var rows = d.plain.rows.slice(0, 120);
      var t = h('table', null, h('thead', null, h('tr', null, ['Month', 'Interest', 'Principal', 'Balance'].map(function (x) { return h('th', {class: x === 'Month' ? '' : 'right'}, x); }))),
        h('tbody', null, rows.map(function (r) { return h('tr', null, h('td', null, r.n), h('td', {class: 'right'}, EV.money(r.interest)), h('td', {class: 'right'}, EV.money(r.principal)), h('td', {class: 'right'}, EV.money(r.balance))); })));
      K.modal(l.name + ': payment schedule', h('div', {class: 'stack'}, h('p', {class: 'muted'}, d.plain.months + ' payments left and ' + EV.money(d.plain.interest) + ' interest without extra payments.'), h('div', {class: 'sched tbl-scroll'}, t)), null, {wide: true});
    }, K.fail);
  }
  EV.PAGES.debt = function (mount) {
    mount.className = 'main'; K.loading(mount);
    var st = EV.debtState = EV.debtState || {method: 'avalanche', extra: 100};
    A('loans').then(function (loans) {
      K.clear(mount);
      mount.appendChild(EV.title('Debt and loans', 'Pay off what you owe, faster'));
      var owed = loans.reduce(function (t, l) { return t + l.balance; }, 0);
      mount.appendChild(h('div', {class: 'kpis'}, K.stat('loan', 'Loan balance', EV.money(-owed), loans.length + ' loans', 'var(--bad)'), K.stat('check', 'Interest saved with extras', EV.money(loans.reduce(function (t, l) { return t + l.interest_saved; }, 0)), '', 'var(--ok)')));
      var cards = h('div', {class: 'grid cols-2'});
      loans.forEach(function (l) {
        var extra = K.input({type: 'number', step: '10', min: '0', value: l.extra, style: {maxWidth: '110px'}});
        cards.appendChild(K.card(l.name, h('div', {class: 'stack'},
          h('div', {class: 'row between'}, h('b', {class: 'num'}, EV.money(-l.balance)), h('span', {class: 'badge info'}, l.rate + '% APR')),
          h('div', {class: 'progress-lg'}, h('i', {style: {width: l.pct + '%'}})), h('small', {class: 'muted'}, l.pct + '% paid, ' + EV.money(l.paid) + ' of ' + EV.money(l.original)),
          h('div', {class: 'row between'}, h('span', null, 'Payment'), h('b', {class: 'num'}, EV.money(l.payment))),
          h('div', {class: 'row between'}, h('span', null, 'Payoff date'), h('b', null, l.payoff)),
          h('div', {class: 'row between'}, h('span', null, 'Interest still to pay'), h('b', {class: 'num'}, EV.money(l.interest_left))),
          h('div', {class: 'note'}, 'Pay ' + EV.money(l.extra) + ' extra each month: ' + l.months_with_extra + ' payments instead of ' + l.months_left + ', and ' + EV.money(l.interest_saved) + ' less interest.'),
          h('div', {class: 'row'}, K.field('Extra per month', extra), K.btn('Save', 'soft sm', function () { A('loan/extra', {id: l.id, extra: EV.num(extra.value)}).then(function () { K.toast('Saved'); K.refresh(); }, K.fail); }), K.btn('Schedule', 'ghost sm', function () { scheduleModal(l); }, 'list')))));
      });
      mount.appendChild(cards);
      var box = h('div'); mount.appendChild(box);
      function plan() {
        A('debt?' + EV.qs({method: st.method, extra: st.extra})).then(function (d) {
          K.clear(box);
          var extra = K.input({type: 'number', min: '0', step: '10', value: st.extra, style: {maxWidth: '120px'}, onchange: function () { st.extra = EV.num(extra.value); plan(); }});
          var seg = EV.segmented([['snowball', 'Snowball (smallest first)'], ['avalanche', 'Avalanche (highest rate first)']], st.method, function (v) { st.method = v; plan(); });
          var order = h('div', {class: 'stack'});
          var maxm = Math.max.apply(null, d.order.map(function (o) { return o.paid_off_in; }).concat([1]));
          d.order.forEach(function (o, i) { order.appendChild(h('div', {class: 'row between'}, h('span', null, h('b', null, (i + 1) + '. ' + o.name), h('br'), h('small', {class: 'muted'}, EV.money(-o.balance) + ' at ' + o.rate + '%')), h('span', {class: 'badge ' + (i === 0 ? 'ok' : '')}, 'Free in ' + o.paid_off_in + ' months'))); order.appendChild(EV.bar('', o.paid_off_in, maxm, 'var(--accent)', '')); });
          box.appendChild(K.card('Debt payoff plan', h('div', {class: 'stack'},
            h('div', {class: 'row'}, seg, K.field('Extra per month', extra)),
            h('div', {class: 'kpis'}, K.stat('clock', 'Debt free', d.debt_free, d.months + ' months', 'var(--ok)'), K.stat('dollar', 'Interest to pay', EV.money(d.interest), '', 'var(--bad)')),
            h('div', {class: 'grid cols-2'}, order, K.line(d.timeline.filter(function (x, i) { return i % 3 === 0; }).map(function (x) { return {label: String(x.month), value: Math.round(x.total)}; }), {height: 200})))));
        }, K.fail);
      }
      plan();
    }, K.fail);
  };

  /* ---------------------------------------------------------------- invest */
  EV.PAGES.invest = function (mount) {
    mount.className = 'main'; K.loading(mount);
    A('portfolio').then(function (p) {
      K.clear(mount);
      mount.appendChild(EV.title('Investments', 'Tracking account. It counts in net worth, not in your budget.'));
      mount.appendChild(h('div', {class: 'kpis'}, K.stat('trend', 'Portfolio value', EV.money(p.value), '', 'var(--accent)'), K.stat('dollar', 'Cost', EV.money(p.cost), '', 'var(--muted)'),
        K.stat('star', 'Gain', EV.signed(p.gain), p.cost ? Math.round(p.gain / p.cost * 1000) / 10 + '%' : '', p.gain >= 0 ? 'var(--ok)' : 'var(--bad)')));
      var tbl = K.table({cols: [
        {key: 'symbol', label: 'Symbol', render: function (r) { return h('div', {class: 'cell'}, h('b', null, r.symbol), h('small', null, r.name)); }},
        {key: 'class', label: 'Class'}, {key: 'units', label: 'Units', align: 'right'},
        {key: 'price', label: 'Price', align: 'right', render: function (r) { return EV.money(r.price); }},
        {key: 'value', label: 'Value', align: 'right', render: function (r) { return EV.money(r.value); }},
        {key: 'gain', label: 'Gain', align: 'right', render: function (r) { return h('span', {class: r.gain >= 0 ? 'pos' : 'neg'}, EV.signed(r.gain) + ' (' + r.gain_pct + '%)'); }},
        {key: 'history', label: 'Trend', noSort: true, render: function (r) { return K.spark(r.history, r.gain >= 0 ? 'var(--ok)' : 'var(--bad)'); }}], rows: p.holdings, pageSize: 12,
        onRow: function (r) { var inp = K.input({type: 'number', step: '0.01', value: r.price}); var m = K.modal('Update price of ' + r.symbol, K.field('New price', inp), [h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'), h('button', {class: 'btn primary', onclick: function () { A('price', {symbol: r.symbol, price: EV.num(inp.value)}).then(function () { m.close(); EV.done('Price updated'); }, K.fail); }}, 'Save')]); }});
      var parts = p.classes.map(function (c, i) { return {label: c.name, value: c.value, color: EV.COLORS[(i + 1) % EV.COLORS.length]}; });
      mount.appendChild(h('div', {class: 'grid cols-main'}, K.card('Holdings', tbl), K.card('Allocation', h('div', {class: 'row'}, K.donut(parts, {center: EV.money(p.value)}), K.legend(parts.map(function (x) { return {label: x.label, value: EV.money(x.value), color: x.color}; }))))));
    }, K.fail);
  };

  /* ----------------------------------------------------------------- rules */
  EV.PAGES.rules = function (mount) {
    mount.className = 'main'; K.loading(mount);
    Promise.all([A('rules'), A('payees'), EV.categories()]).then(function (r) {
      var rules = r[0], payees = r[1].filter(function (p) { return !p.transfer_account_id; }), cats = r[2];
      K.clear(mount);
      var contains = K.input({placeholder: 'Payee contains, for example Netflix'}), cat = EV.catSelect(cats, '', 'Choose a category');
      mount.appendChild(EV.title('Rules and payees', 'Rules put new transactions in the right category by themselves'));
      var add = h('div', {class: 'row'}, h('div', {class: 'grow'}, contains), h('div', {class: 'grow'}, cat), K.btn('Add rule', 'primary', function () { if (!cat.value) { K.toast('Choose a category', 'error'); return; } A('rule/add', {contains: contains.value, category_id: +cat.value}).then(function () { EV.done('Rule added'); }, K.fail); }, 'plus'));
      var list = h('div', {class: 'stack'});
      rules.forEach(function (x) { list.appendChild(h('div', {class: 'row between'}, h('span', null, 'If the payee contains ', h('b', null, '"' + x.contains + '"'), ' use ', h('b', null, x.category), h('small', {class: 'muted'}, ' \u00B7 used ' + x.hits + ' times')),
        h('span', {class: 'row'}, h('button', {class: 'btn ghost sm', type: 'button', onclick: function () { A('rule/toggle', {id: x.id}).then(function () { K.refresh(); }, K.fail); }}, x.active ? 'On' : 'Off'), h('button', {class: 'icon-btn', type: 'button', 'aria-label': 'Delete rule', onclick: function () { A('rule/delete', {id: x.id}).then(function () { K.refresh(); }, K.fail); }}, K.icon('trash', 16))))); });
      if (!rules.length) list.appendChild(EV.empty('No rules yet'));
      var ptbl = K.table({cols: [{key: 'name', label: 'Payee'}, {key: 'uses', label: 'Transactions', align: 'right'}, {key: 'total', label: 'Total', align: 'right', render: function (p) { return EV.money(p.total); }}, {key: 'last_day', label: 'Last used', render: function (p) { return p.last_day ? EV.day(p.last_day) : ''; }}], rows: payees, pageSize: 10, search: true});
      mount.appendChild(h('div', {class: 'stack'}, K.card('New rule', add), K.card('Your rules', list), K.card('Payees', ptbl)));
    }, K.fail);
  };

  /* -------------------------------------------------------------- settings */
  EV.PAGES.settings = function (mount) {
    mount.className = 'main'; K.loading(mount);
    Promise.all([EV.accounts(true), A('budget')]).then(function (r) {
      var accts = r[0], v = r[1]; K.clear(mount);
      mount.appendChild(EV.title('Settings', 'Look, data and housekeeping'));
      var mode = localStorage.getItem('app_theme') || 'system';
      var theme = EV.segmented([['system', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']], mode, function (m) { K.theme(m); });
      var hidden = [];
      v.groups.forEach(function (g) { g.categories.forEach(function (c) { if (c.hidden) hidden.push(c); }); });
      var hid = h('div', {class: 'stack'}, hidden.length ? hidden.map(function (c) { return h('div', {class: 'row between'}, h('span', null, c.name), h('button', {class: 'btn ghost sm', type: 'button', onclick: function () { A('category/edit', {id: c.id, hidden: false}).then(function () { EV.done('Category is back'); }, K.fail); }}, 'Show again')); }) : EV.empty('No hidden categories'));
      var closed = accts.filter(function (a) { return a.closed; });
      var acc = h('div', {class: 'stack'}, accts.filter(function (a) { return !a.closed; }).map(function (a) { return h('div', {class: 'row between'}, h('span', null, h('b', null, a.name), h('small', {class: 'muted'}, ' \u00B7 ' + EV.kindName(a.kind) + (a.institution ? ' \u00B7 ' + a.institution : ''))), h('b', {class: 'num'}, EV.money(a.balance))); }));
      mount.appendChild(h('div', {class: 'grid cols-2'},
        K.card('Appearance', h('div', {class: 'stack'}, h('div', null, h('label', {class: 'field-label'}, 'Theme'), theme), h('div', null, h('label', {class: 'field-label'}, 'Language'), K.langPicker()), h('p', {class: 'muted'}, 'Twenty languages. Arabic, Persian, Urdu, Hebrew and Kurdish read right to left.'))),
        K.card('Export', h('div', {class: 'stack'}, h('p', {class: 'muted'}, 'Download every transaction as a spreadsheet file.'), K.btn('Export all transactions', 'primary', function () {
          A('register?limit=5000').then(function (d) { K.csv('envelope-transactions.csv', ['Date', 'Account', 'Payee', 'Category', 'Memo', 'Amount', 'Cleared'], d.rows.map(function (t) { return [t.day, t.account, t.payee || '', t.split ? 'Split' : t.category || '', t.memo, t.amount, t.cleared]; })); }, K.fail); }, 'download'))),
        K.card('Accounts', acc, K.btn('Add account', 'ghost sm', function () { EV.accountModal(); }, 'plus')),
        K.card('Hidden categories', hid),
        K.card('Keyboard', h('div', {class: 'stack'}, h('div', {class: 'row between'}, h('span', null, 'Search and jump anywhere'), h('span', {class: 'badge'}, 'Ctrl K')), h('div', {class: 'row between'}, h('span', null, 'Save an assigned amount'), h('span', {class: 'badge'}, 'Enter')), h('div', {class: 'row between'}, h('span', null, 'Cancel an edit'), h('span', {class: 'badge'}, 'Esc')))),
        K.card('About Envelope', h('div', {class: 'stack'}, h('p', null, 'Zero-based budgeting: give every dollar a job. Money you earn goes to Ready to Assign. You move it into categories. Spending takes it out of the category. Leftover money stays in the category for next month.'), closed.length ? h('p', {class: 'muted'}, closed.length + ' closed accounts are hidden from the sidebar.') : null))));
    }, K.fail);
  };

  /* ----------------------------------------------------------------- search */
  EV.search = function () {
    var inp = K.input({type: 'search', placeholder: 'Search categories, payees, accounts and transactions'}), list = h('ul', {class: 'pal-list'}), timer = null;
    function go(r) { m.close(); if (r.kind === 'category') { EV.budgetState.sel = r.id; EV.go('budget'); } else if (r.kind === 'account') EV.go('accounts', r.id); else { EV.regFilter = null; EV.go('accounts'); } }
    inp.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () {
      if (!inp.value.trim()) { K.clear(list); return; }
      A('search?' + EV.qs({q: inp.value})).then(function (rs) { K.clear(list); rs.slice(0, 12).forEach(function (r) { list.appendChild(h('li', {onclick: function () { go(r); }}, K.icon(r.kind === 'account' ? 'wallet2' : r.kind === 'category' ? 'envelope' : 'tag', 16), h('span', null, r.label), h('small', null, r.sub))); }); if (!rs.length) list.appendChild(h('li', {class: 'none'}, 'No results')); }); }, 200); });
    var m = K.modal('Search', h('div', null, inp, list)); m.el.classList.add('pal'); inp.focus();
  };
})();
