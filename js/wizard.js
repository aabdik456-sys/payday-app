/** wizard.js - the guided first-run setup for someone brand new. Nothing is saved until the last step. */
(function (root) {
  'use strict';
  var L = root.PDLogic, U = root.PDUI, esc = U.esc, T = ['Welcome', 'Accounts', 'Your pay', 'Goals', 'Review'];
  var wz = null, host = null, onDone = null;

  var ROLES = [['bills', 'Pays my bills'], ['spending', 'Everyday spending'], ['savings', 'Savings'], ['other', 'Something else']];
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }

  function fresh(name, theme) {
    return {
      step: 0, name: name || '', payday: 28, currency: 'GBP', theme: theme || 'midnight', hideTips: false, takeHome: '',
      accounts: [
        { id: L.uid('a'), name: 'Bills account', kind: 'main', role: 'bills', parent: '', balance: '' },
        { id: L.uid('a'), name: 'Spending account', kind: 'main', role: 'spending', parent: '', balance: '' },
        { id: L.uid('a'), name: 'Savings account', kind: 'main', role: 'savings', parent: '', balance: '' }
      ],
      bills: [], goals: []
    };
  }

  function mains() { return wz.accounts.filter(function (a) { return a.kind === 'main'; }); }

  function head(n, title, intro) {
    return '<p class="sub" style="margin:0">Step ' + n + ' of 4 · ' + T[n] + '</p><div class="prog"><i style="width:' + (n * 25) + '%"></i></div><h1>' + esc(title) + '</h1><p class="muted">' + intro + '</p>';
  }
  function navBtns(back, next, nextLabel) {
    return '<div class="nav">' + (back ? '<button class="btn" data-go="-1" style="flex:0 0 110px">Back</button>' : '') + '<button class="btn primary" data-go="1">' + esc(nextLabel || 'Continue') + '</button></div><p class="err" id="wzErr" role="alert" hidden></p>';
  }

  function stepWelcome() {
    var themes = root.PDThemes.list.map(function (t) {
      return '<button class="theme" data-theme="' + t.id + '" aria-pressed="' + (wz.theme === t.id) + '"><span class="sw">' + t.swatch.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span><b>' + esc(t.name) + '</b><span>' + esc(t.note) + '</span></button>';
    }).join('');
    return '<p class="sub" style="margin:0">Welcome</p><div class="prog"><i style="width:0%"></i></div><h1>Let\'s set up your money</h1>' +
      '<p class="muted">Payday helps you plan each pay period, see where your money sits and track goals. You do not need to know anything about budgeting. It takes about three minutes, and you can change everything later.</p>' +
      '<label class="f" for="w_name">What should we call you?</label><input class="in" id="w_name" data-k="name" autocomplete="given-name" value="' + esc(wz.name) + '" placeholder="Your first name">' +
      '<label class="f" for="w_payday">Which day of the month do you get paid?</label><select class="in" id="w_payday" data-k="payday">' + Array.apply(null, Array(28)).map(function (_, i) { return '<option value="' + (i + 1) + '"' + (wz.payday === i + 1 ? ' selected' : '') + '>' + (i + 1) + '</option>'; }).join('') + '</select>' +
      '<p class="hint">Your "month" will run from payday to the day before the next payday. If you are paid on the 29th to 31st, pick 28.</p>' +
      '<label class="f" for="w_cur">Currency</label><select class="in" id="w_cur" data-k="currency"><option value="GBP"' + (wz.currency === 'GBP' ? ' selected' : '') + '>£ Pound sterling</option><option value="USD"' + (wz.currency === 'USD' ? ' selected' : '') + '>$ US dollar</option><option value="EUR"' + (wz.currency === 'EUR' ? ' selected' : '') + '>€ Euro</option></select>' +
      '<label class="f">Pick a look (you can change it any time)</label><div class="themes">' + themes + '</div>' + navBtns(false, true, 'Get started');
  }

  function accountCard(a, i) {
    return '<div class="acc-edit"><div class="row sb"><b>Account ' + (i + 1) + '</b><button class="linkbtn" data-rm="accounts" data-i="' + i + '" aria-label="Remove ' + esc(a.name || 'this account') + '">Remove</button></div>' +
      '<label class="f" for="a_n' + i + '">Name</label><input class="in" id="a_n' + i + '" data-list="accounts" data-i="' + i + '" data-k="name" value="' + esc(a.name) + '" placeholder="For example Halifax or Monzo">' +
      '<div class="grid2"><div><label class="f" for="a_r' + i + '">What is it for?</label><select class="in" id="a_r' + i + '" data-list="accounts" data-i="' + i + '" data-k="role">' + opts(ROLES, a.role) + '</select></div>' +
      '<div><label class="f" for="a_k' + i + '">Type</label><select class="in" id="a_k' + i + '" data-list="accounts" data-i="' + i + '" data-k="kind" data-re="1"><option value="main"' + (a.kind === 'main' ? ' selected' : '') + '>Main account</option><option value="sub"' + (a.kind === 'sub' ? ' selected' : '') + '>Sub account</option></select></div></div>' +
      (a.kind === 'sub' ? '<label class="f" for="a_p' + i + '">Sits under</label><select class="in" id="a_p' + i + '" data-list="accounts" data-i="' + i + '" data-k="parent">' + mains().filter(function (m) { return m.id !== a.id; }).map(function (m) { return '<option value="' + m.id + '"' + (a.parent === m.id ? ' selected' : '') + '>' + esc(m.name || 'Unnamed') + '</option>'; }).join('') + '</select>' : '') +
      '<label class="f" for="a_b' + i + '">Balance right now</label><input class="in" id="a_b' + i + '" inputmode="decimal" data-list="accounts" data-i="' + i + '" data-k="balance" value="' + esc(a.balance) + '" placeholder="0.00"></div>';
  }
  function stepAccounts() {
    return head(1, 'Add your accounts', 'Many people find three accounts work well: one for <b>bills</b>, one for <b>everyday spending</b> and one for <b>savings</b>. This is only a starting point. Rename, remove or add as many as you like.') +
      wz.accounts.map(accountCard).join('') +
      '<button class="btn ghost" data-add="accounts" style="margin-top:10px">Add another account</button>' +
      '<p class="hint" style="margin-top:10px"><b>Main</b> accounts take part in your monthly plan. A <b>sub</b> account sits under another one, like a savings pot or an investment account.</p>' +
      '<label class="check" style="margin-top:6px"><input type="checkbox" data-k="hideTips"' + (wz.hideTips ? ' checked' : '') + '> Don\'t show me tips and hints</label>' + navBtns(true, true);
  }

  function stepPay() {
    var bills = wz.bills.map(function (b, i) {
      return '<div class="acc-edit"><div class="row sb"><b>Bill ' + (i + 1) + '</b><button class="linkbtn" data-rm="bills" data-i="' + i + '">Remove</button></div>' +
        '<label class="f" for="b_n' + i + '">What is it?</label><input class="in" id="b_n' + i + '" data-list="bills" data-i="' + i + '" data-k="name" value="' + esc(b.name) + '" placeholder="Rent, phone, insurance">' +
        '<div class="grid2"><div><label class="f" for="b_a' + i + '">Amount each period</label><input class="in" id="b_a' + i + '" inputmode="decimal" data-list="bills" data-i="' + i + '" data-k="amount" value="' + esc(b.amount) + '" placeholder="0.00"></div>' +
        '<div><label class="f" for="b_c' + i + '">Paid from</label><select class="in" id="b_c' + i + '" data-list="bills" data-i="' + i + '" data-k="account">' + mains().map(function (m) { return '<option value="' + m.id + '"' + (b.account === m.id ? ' selected' : '') + '>' + esc(m.name || 'Unnamed') + '</option>'; }).join('') + '</select></div></div></div>';
    }).join('');
    return head(2, 'Your pay and bills', 'Take-home pay is what actually lands in your bank after tax. Bills are the regular costs you must cover. You can skip bills and add them later.') +
      '<label class="f" for="w_pay">Take-home pay each period</label><input class="in" id="w_pay" inputmode="decimal" data-k="takeHome" value="' + esc(wz.takeHome) + '" placeholder="0.00">' + bills +
      '<button class="btn ghost" data-add="bills" style="margin-top:10px">Add a bill</button>' + navBtns(true, true);
  }

  function stepGoals() {
    var goals = wz.goals.map(function (g, i) {
      return '<div class="acc-edit"><div class="row sb"><b>Goal ' + (i + 1) + '</b><button class="linkbtn" data-rm="goals" data-i="' + i + '">Remove</button></div>' +
        '<label class="f" for="g_n' + i + '">What are you saving for?</label><input class="in" id="g_n' + i + '" data-list="goals" data-i="' + i + '" data-k="name" value="' + esc(g.name) + '" placeholder="Emergency fund, holiday, car">' +
        '<div class="grid2"><div><label class="f" for="g_t' + i + '">Target</label><input class="in" id="g_t' + i + '" inputmode="decimal" data-list="goals" data-i="' + i + '" data-k="target" value="' + esc(g.target) + '" placeholder="0.00"></div>' +
        '<div><label class="f" for="g_a' + i + '">Link to an account (optional)</label><select class="in" id="g_a' + i + '" data-list="goals" data-i="' + i + '" data-k="account" data-re="1"><option value="">No link, I update it myself</option>' + wz.accounts.map(function (m) { return '<option value="' + m.id + '"' + (g.account === m.id ? ' selected' : '') + '>' + esc(m.name || 'Unnamed') + '</option>'; }).join('') + '</select></div></div>' +
        (g.account ? '<p class="hint">Progress will follow that account\'s balance automatically.</p>' : '<label class="f" for="g_c' + i + '">Saved so far</label><input class="in" id="g_c' + i + '" inputmode="decimal" data-list="goals" data-i="' + i + '" data-k="current" value="' + esc(g.current || '') + '" placeholder="0.00">') + '</div>';
    }).join('');
    return head(3, 'What are you saving for?', 'A goal is something you want to reach, like an emergency fund. Link it to an account and it fills as the balance grows. Goals are optional, so you can skip this.') + goals +
      '<button class="btn ghost" data-add="goals" style="margin-top:10px">Add a goal</button>' + navBtns(true, true);
  }

  function tempState() {
    var s = L.blank(), today = L.iso(L.todayUTC());
    s.profile.payday = wz.payday;
    wz.accounts.forEach(function (a, i) { s.accounts.push({ id: a.id, name: a.name, kind: a.kind, role: a.role, parent: a.kind === 'sub' ? (a.parent || null) : null, balance: L.num(a.balance), asAt: today, ci: i % 6, include: true, invest: false, paidIn: 0 }); });
    wz.bills.forEach(function (b) { s.bills.push({ id: L.uid('b'), name: b.name, amount: L.num(b.amount), account: b.account, active: true }); });
    return s;
  }
  function stepReview() {
    var s = tempState(), pay = L.num(wz.takeHome), alloc = L.suggestAlloc(s, pay);
    var rows = s.accounts.filter(function (a) { return a.kind === 'main'; }).map(function (a) { return '<div class="row sb"><span><span class="dot" style="background:' + root.PDCharts.col(a.ci) + '"></span> ' + esc(a.name) + '</span><b>' + U.money(alloc[a.id] || 0) + '</b></div>'; }).join('');
    return head(4, 'Here is your starting plan', 'This is a suggested split of ' + U.money(pay) + ' across your main accounts: bills first, then spending and savings. Nothing is final. You can change it any time on the Budget screen.') +
      '<div class="card stack">' + (rows || '<p class="muted">No main accounts yet.</p>') + '</div>' +
      '<p class="hint">You have ' + wz.accounts.length + ' account' + (wz.accounts.length === 1 ? '' : 's') + ', ' + wz.bills.length + ' bill' + (wz.bills.length === 1 ? '' : 's') + ' and ' + wz.goals.length + ' goal' + (wz.goals.length === 1 ? '' : 's') + '.</p>' + navBtns(true, true, 'Start using Payday');
  }

  function draw() {
    var h = [stepWelcome, stepAccounts, stepPay, stepGoals, stepReview][wz.step]();
    host.innerHTML = '<div id="wizard">' + h + '</div>'; window.scrollTo(0, 0);
    var f = host.querySelector('input.in'); if (f && wz.step === 0 && !wz.name) f.focus();
  }

  function validate() {
    if (wz.step === 0 && !wz.name.trim()) return 'Please tell us what to call you.';
    if (wz.step === 1) {
      if (!wz.accounts.length) return 'Add at least one account to continue.';
      if (wz.accounts.some(function (a) { return !a.name.trim(); })) return 'Give every account a name, or remove it.';
      if (!mains().length) return 'At least one account needs to be a main account.';
      for (var i = 0; i < wz.accounts.length; i++) if (wz.accounts[i].balance !== '' && !/^-?[£$€]?[\d,]*\.?\d*$/.test(String(wz.accounts[i].balance).replace(/\s/g, ''))) return 'Balances must be numbers.';
    }
    if (wz.step === 2) {
      if (wz.takeHome !== '' && !/^[£$€]?[\d,]*\.?\d*$/.test(String(wz.takeHome).replace(/\s/g, ''))) return 'Take-home pay must be a number.';
      if (wz.bills.some(function (b) { return !b.name.trim() || L.num(b.amount) <= 0; })) return 'Give each bill a name and an amount, or remove it.';
    }
    if (wz.step === 3 && wz.goals.some(function (g) { return !g.name.trim() || L.num(g.target) <= 0; })) return 'Give each goal a name and a target, or remove it.';
    return '';
  }

  function fixParents() {
    wz.accounts.forEach(function (a) { if (a.kind === 'sub') { var ok = wz.accounts.some(function (m) { return m.id === a.parent && m.kind === 'main'; }); if (!ok) { var m = mains()[0]; a.parent = m ? m.id : ''; } } });
    wz.bills.forEach(function (b) { if (!mains().some(function (m) { return m.id === b.account; })) b.account = (mains()[0] || {}).id || ''; });
    wz.goals.forEach(function (g) { if (g.account && !wz.accounts.some(function (a) { return a.id === g.account; })) g.account = ''; });
  }

  function onClick(e) {
    var t = e.target.closest('[data-go],[data-add],[data-rm],[data-theme]'); if (!t) return;
    if (t.dataset.theme) { wz.theme = t.dataset.theme; root.PDThemes.apply(wz.theme); draw(); return; }
    if (t.dataset.add) {
      fixParents();
      if (t.dataset.add === 'accounts') wz.accounts.push({ id: L.uid('a'), name: '', kind: 'main', role: 'other', parent: '', balance: '' });
      if (t.dataset.add === 'bills') wz.bills.push({ name: '', amount: '', account: (mains().find(function (m) { return m.role === 'bills'; }) || mains()[0] || {}).id || '' });
      if (t.dataset.add === 'goals') { var sv = wz.accounts.find(function (a) { return a.role === 'savings' && a.kind === 'main'; }); wz.goals.push({ id: L.uid('g'), name: wz.goals.length ? '' : 'Emergency fund', target: '', account: wz.goals.length || !sv ? '' : sv.id, current: '' }); }
      draw(); return;
    }
    if (t.dataset.rm) { wz[t.dataset.rm].splice(+t.dataset.i, 1); fixParents(); draw(); return; }
    if (t.dataset.go) {
      var d = +t.dataset.go; if (d > 0) { fixParents(); var m = validate(); if (m) { var er = host.querySelector('#wzErr'); er.textContent = m; er.hidden = false; return; } }
      if (wz.step === 4 && d > 0) { finish(); return; }
      wz.step = Math.max(0, Math.min(4, wz.step + d)); fixParents(); draw();
    }
  }
  function onInput(e) {
    var el = e.target; if (!el.dataset || !el.dataset.k) return;
    var v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.list) wz[el.dataset.list][+el.dataset.i][el.dataset.k] = v;
    else wz[el.dataset.k] = el.dataset.k === 'payday' ? +v : v;
    if (el.dataset.re && e.type === 'change') { fixParents(); draw(); }
  }

  function finish() {
    fixParents();
    var s = tempState(), per = L.periodFor(L.todayUTC(), wz.payday), pay = L.num(wz.takeHome);
    s.profile.name = wz.name.trim(); s.profile.currency = wz.currency; s.profile.setupDone = true;
    s.settings.theme = wz.theme; s.settings.hideTips = !!wz.hideTips;
    wz.goals.forEach(function (g, i) { s.goals.push({ id: g.id || L.uid('g'), name: g.name.trim(), target: L.num(g.target), account: g.account || null, current: g.account ? 0 : L.num(g.current), monthly: 0, ci: i % 6 }); });
    var plan = L.ensurePlan(s, per.key); plan.takeHome = pay; plan.alloc = L.suggestAlloc(s, pay);
    // Balances typed during setup are "today", so spending is counted from now.
    s.accounts.forEach(function (a) { plan.opening[a.id] = L.r2(L.num(a.balance)); s.history[a.id] = [{ d: L.iso(L.todayUTC()), b: L.num(a.balance) }]; });
    onDone(s);
  }

  function start(hostEl, name, theme, cb) {
    host = hostEl; onDone = cb; wz = fresh(name, theme);
    host.onclick = onClick; host.oninput = onInput; host.onchange = onInput; draw();
  }
  root.PDWizard = { start: start };
})(typeof window !== 'undefined' ? window : globalThis);
