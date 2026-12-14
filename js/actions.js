/** actions.js - what the buttons do. Every change goes through PDStore.update so it is saved. */
(function (root) {
  'use strict';
  var L = root.PDLogic, U = root.PDUI, St = root.PDStore, SC = root.PDScreens, esc = U.esc;
  var hooks = { rerender: function () {}, go: function () {}, signOut: function () {}, afterReset: function () {} };
  function S() { return St.state; }
  function today() { return L.iso(L.todayUTC()); }

  var ROLE_OPTS = [{ v: 'bills', l: 'Pays my bills' }, { v: 'spending', l: 'Everyday spending' }, { v: 'savings', l: 'Savings' }, { v: 'other', l: 'Something else' }];
  function acctOptions(none) { var o = none ? [{ v: '', l: none }] : []; return o.concat(S().accounts.map(function (a) { return { v: a.id, l: a.name }; })); }
  function mainOptions(excl) { return S().accounts.filter(function (a) { return a.kind === 'main' && a.id !== excl; }).map(function (a) { return { v: a.id, l: a.name }; }); }
  function pushHistory(s, a, date) { var h = s.history[a.id] = s.history[a.id] || []; var last = h[h.length - 1]; if (last && last.d === date) last.b = L.r2(a.balance); else h.push({ d: date, b: L.r2(a.balance) }); }

  /* ---------- accounts ---------- */
  async function accountForm(a) {
    var s = S(), editing = !!a, mains = mainOptions(a && a.id);
    a = a || { name: '', kind: 'main', role: 'other', parent: '', balance: 0, include: true, invest: false, paidIn: 0 };
    var f = [
      { k: 'name', label: 'Name', type: 'text', value: a.name, required: true, hint: 'For example Halifax, Monzo or Savings pot.' },
      { k: 'kind', label: 'Type', type: 'select', value: a.kind, options: [{ v: 'main', l: 'Main account' }, { v: 'sub', l: 'Sub account (sits under another)' }] },
      { k: 'parent', label: 'Sits under', type: 'select', value: a.parent || (mains[0] || {}).v, options: mains.length ? mains : [{ v: '', l: 'Add a main account first' }], showIf: { k: 'kind', v: 'sub' } },
      { k: 'role', label: 'What is it for?', type: 'select', value: a.role, options: ROLE_OPTS }
    ];
    if (!editing) f.push({ k: 'balance', label: 'Balance right now', type: 'number', value: '', placeholder: '0.00', required: true });
    f.push({ k: 'include', label: 'Count this in my total held', type: 'checkbox', value: a.include !== false });
    f.push({ k: 'invest', label: 'Track growth (money paid in compared with balance)', type: 'checkbox', value: !!a.invest });
    f.push({ k: 'paidIn', label: 'Total paid in so far', type: 'number', value: a.paidIn || '', showIf: { k: 'invest', v: true }, hint: 'Growth is the balance minus what you have paid in.' });
    if (editing) f.push({ k: 'remove', label: 'Remove this account', type: 'checkbox', value: false });
    var v = await U.ask({ title: editing ? 'Edit account' : 'Add an account', fields: f, validate: function (o) { if (o.kind === 'sub' && !o.parent) return 'Choose which main account this sits under.'; return ''; } });
    return v;
  }
  async function addAccount() {
    var v = await accountForm(null); if (!v) return;
    var id = L.uid('a');
    St.update(function (s) {
      var a = { id: id, name: v.name, kind: v.kind, role: v.role, parent: v.kind === 'sub' ? v.parent : null, balance: v.balance, asAt: today(), ci: L.nextColor(s), include: v.include, invest: v.invest, paidIn: v.invest ? v.paidIn : 0 };
      s.accounts.push(a); s.history[id] = [{ d: today(), b: a.balance }];
      Object.keys(s.plans).forEach(function (k) { if (!s.plans[k].closed) { s.plans[k].alloc[id] = 0; s.plans[k].opening[id] = a.balance; } });
    });
    U.toast('Account added'); hooks.rerender();
  }
  async function editAccount(id) {
    var a = L.acct(S(), id); if (!a) return;
    var v = await accountForm(a); if (!v) return;
    if (v.remove) {
      var ok = await U.confirmBox('Remove ' + a.name + '?', 'Its balance history goes too. Goals that followed it will keep their last amount and you update them yourself. This cannot be undone.', 'Remove it', true);
      if (!ok) return;
      St.update(function (s) {
        s.goals.forEach(function (g) { if (g.account === id) { g.current = L.num(a.balance); g.account = null; } });
        s.accounts.forEach(function (x) { if (x.parent === id) { x.kind = 'main'; x.parent = null; } });
        var firstMain = s.accounts.filter(function (x) { return x.kind === 'main' && x.id !== id; })[0];
        s.bills.forEach(function (b) { if (b.account === id) b.account = firstMain ? firstMain.id : ''; });
        s.accounts = s.accounts.filter(function (x) { return x.id !== id; }); delete s.history[id];
        Object.keys(s.plans).forEach(function (k) { delete s.plans[k].alloc[id]; delete s.plans[k].opening[id]; });
      });
      U.toast('Account removed'); hooks.go('accounts'); return;
    }
    St.update(function (s) { var x = L.acct(s, id); x.name = v.name; x.kind = v.kind; x.parent = v.kind === 'sub' ? v.parent : null; x.role = v.role; x.include = v.include; x.invest = v.invest; x.paidIn = v.invest ? v.paidIn : 0; });
    U.toast('Saved'); hooks.rerender();
  }
  async function updateBalance(id) {
    var a = L.acct(S(), id); if (!a) return;
    var v = await U.ask({ title: 'Update ' + a.name, intro: 'Type what the account holds now.', fields: [
      { k: 'balance', label: 'Balance now', type: 'number', value: a.balance, required: true },
      { k: 'date', label: 'As at', type: 'date', value: today(), required: true },
      { k: 'paid', label: 'Paid in (+) or taken out (−) since last time', type: 'number', value: '', placeholder: '0.00', showIf: { k: 'dummy', v: 'x' } }
    ].slice(0, a.invest ? 3 : 2).map(function (f) { if (f.k === 'paid') delete f.showIf; return f; }) });
    if (!v) return;
    St.update(function (s) {
      var x = L.acct(s, id); x.balance = v.balance; x.asAt = v.date || today();
      if (x.invest && v.paid) x.paidIn = L.r2(L.num(x.paidIn) + v.paid);
      pushHistory(s, x, x.asAt);
    });
    U.toast('Balance updated'); hooks.rerender();
  }

  /* ---------- bills ---------- */
  async function billForm(b) {
    var editing = !!b; b = b || { name: '', amount: '', account: (mainOptions()[0] || {}).v, active: true };
    var f = [{ k: 'name', label: 'What is it?', type: 'text', value: b.name, required: true }, { k: 'amount', label: 'Amount each pay period', type: 'number', value: b.amount, required: true, min: 0.01 },
      { k: 'account', label: 'Paid from', type: 'select', value: b.account, options: mainOptions() }, { k: 'active', label: 'This bill is active', type: 'checkbox', value: b.active !== false }];
    if (editing) f.push({ k: 'remove', label: 'Remove this bill', type: 'checkbox', value: false });
    return U.ask({ title: editing ? 'Edit bill' : 'Add a bill', fields: f });
  }
  async function addBill() { if (!mainOptions().length) return U.toast('Add a main account first'); var v = await billForm(null); if (!v) return; St.update(function (s) { s.bills.push({ id: L.uid('b'), name: v.name, amount: v.amount, account: v.account, active: v.active }); }); hooks.rerender(); }
  async function editBill(id) {
    var b = S().bills.find(function (x) { return x.id === id; }); if (!b) return; var v = await billForm(b); if (!v) return;
    St.update(function (s) { if (v.remove) s.bills = s.bills.filter(function (x) { return x.id !== id; }); else { var x = s.bills.find(function (q) { return q.id === id; }); x.name = v.name; x.amount = v.amount; x.account = v.account; x.active = v.active; } }); hooks.rerender();
  }

  /* ---------- goals ---------- */
  async function goalForm(g) {
    var editing = !!g; g = g || { name: '', target: '', account: '', current: '', monthly: '' };
    var f = [{ k: 'name', label: 'What are you saving for?', type: 'text', value: g.name, required: true }, { k: 'target', label: 'Target', type: 'number', value: g.target, required: true, min: 0.01 },
      { k: 'account', label: 'Link to an account (optional)', type: 'select', value: g.account || '', options: acctOptions('No link, I update it myself'), hint: 'If linked, progress follows that account\'s balance.' },
      { k: 'current', label: 'Saved so far', type: 'number', value: g.current || '', showIf: { k: 'account', v: '' } },
      { k: 'monthly', label: 'You plan to add each pay period', type: 'number', value: g.monthly || '', showIf: { k: 'account', v: '' }, hint: 'Used for the forecast.' }];
    if (editing) f.push({ k: 'remove', label: 'Remove this goal', type: 'checkbox', value: false });
    return U.ask({ title: editing ? 'Edit goal' : 'Add a goal', fields: f });
  }
  async function addGoal() { var v = await goalForm(null); if (!v) return; St.update(function (s) { s.goals.push({ id: L.uid('g'), name: v.name, target: v.target, account: v.account || null, current: v.account ? 0 : v.current, monthly: v.account ? 0 : v.monthly, ci: L.nextColor(s, s.goals) }); }); U.toast('Goal added'); hooks.rerender(); }
  async function editGoal(id) {
    var g = L.goalById(S(), id); if (!g) return; var v = await goalForm(g); if (!v) return;
    if (v.remove) { var ok = await U.confirmBox('Remove ' + g.name + '?', 'The goal is deleted. Your accounts are not touched.', 'Remove it', true); if (!ok) return; St.update(function (s) { s.goals = s.goals.filter(function (x) { return x.id !== id; }); }); hooks.go('goals'); return; }
    St.update(function (s) { var x = L.goalById(s, id); x.name = v.name; x.target = v.target; x.account = v.account || null; x.current = v.account ? 0 : v.current; x.monthly = v.account ? 0 : v.monthly; }); U.toast('Saved'); hooks.rerender();
  }

  /* ---------- extra costs ---------- */
  async function addExtra() {
    var v = await U.ask({ title: 'Add an extra cost', intro: 'A note for your records, like a trip paid from savings. It does not change any balance, so update the balance too.', fields: [
      { k: 'amount', label: 'Amount', type: 'number', value: '', required: true, min: 0.01 }, { k: 'reason', label: 'Reason', type: 'text', value: '', required: true, placeholder: 'Weekend trip, car repair' },
      { k: 'from', label: 'Paid for using money from', type: 'select', value: '', options: acctOptions('Just overspent') }, { k: 'note', label: 'Note (optional)', type: 'text', value: '' }] });
    if (!v) return;
    var per = L.periodFor(L.todayUTC(), S().profile.payday);
    St.update(function (s) { s.extras.push({ id: L.uid('x'), period: per.key, date: today(), amount: v.amount, reason: v.reason, from: v.from || null, note: v.note }); });
    U.toast('Logged'); hooks.rerender();
  }

  /* ---------- budget plan ---------- */
  function validNum(x) { return x === '' || /^[£$€]?-?[\d,]*\.?\d*$/.test(String(x).replace(/\s/g, '')); }
  function savePlan() {
    var d = SC.draft, er = document.getElementById('bErr');
    if (!validNum(d.take) || S().accounts.some(function (a) { return !validNum(d.alloc[a.id]); })) { er.textContent = 'Amounts must be numbers.'; er.hidden = false; return; }
    var p = SC.draftPlan(); if (p.alloc && Object.keys(p.alloc).some(function (k) { return p.alloc[k] < 0; }) || p.takeHome < 0) { er.textContent = 'Amounts cannot be negative.'; er.hidden = false; return; }
    var per = L.periodFor(L.todayUTC(), S().profile.payday);
    St.update(function (s) { var pl = L.ensurePlan(s, per.key); pl.takeHome = p.takeHome; pl.alloc = p.alloc; });
    var un = L.unallocated(p); U.toast(Math.abs(un) < 0.005 ? 'Plan saved' : 'Plan saved. It is not fully planned yet.'); SC.resetDraft(); hooks.rerender();
  }
  function suggestPlan() {
    var d = SC.draft, s = S(), a = L.suggestAlloc(s, L.num(d.take) + (SC.draftPlan().carry || 0));
    s.accounts.forEach(function (x) { d.alloc[x.id] = String(a[x.id] || ''); }); hooks.rerender();
  }

  /* ---------- close a period ---------- */
  function doClose() {
    var cd = SC.closeDraft, s = S(), er = document.getElementById('clErr');
    for (var i = 0; i < s.accounts.length; i++) if (!validNum(cd.closing[s.accounts[i].id]) || String(cd.closing[s.accounts[i].id]).trim() === '') { er.textContent = 'Enter a balance for ' + s.accounts[i].name + '.'; er.hidden = false; return; }
    var closing = {}; s.accounts.forEach(function (a) { closing[a.id] = L.num(cd.closing[a.id]); });
    var sum = L.closeSummary(s, L.ensurePlan(s, cd.key), closing), extras = [];
    sum.rows.forEach(function (r) { if (r.diff > 0.005) { var e = cd.extra[r.id] || {}; var amt = L.num(e.amount != null ? e.amount : r.diff); if (amt > 0) extras.push({ amount: amt, reason: (e.reason || '').trim() || 'Extra spending on ' + r.name, from: e.from || null }); } });
    var mode = s.settings.leftover, choice = sum.under > 0.005 ? (mode === 'ask' ? cd.leftover : mode) : null;
    St.update(function (st) { L.closePeriod(st, cd.key, { closing: closing, extras: extras, leftover: choice }); if (sum.under > 0.005 && mode === 'ask' && cd.dont) st.settings.leftover = cd.leftover; });
    SC.resetClose(); SC.resetDraft(); U.toast('Period closed. Your next one has started.'); hooks.go('overview');
  }

  /* ---------- settings, lock, data ---------- */
  async function lockOn() {
    try { await root.FMLock.enableBiometric(); U.toast('Lock turned on'); hooks.rerender(); } catch (e) { U.toast('Could not set that up on this device'); }
  }
  async function lockPin() {
    var v = await U.ask({ title: 'Set a PIN', intro: 'A PIN works as a back-up when Face ID or fingerprint is not available.', fields: [{ k: 'pin', label: 'PIN (4 to 12 digits)', type: 'text', value: '', required: true }], validate: function (o) { return /^\d{4,12}$/.test(o.pin) ? '' : 'Use 4 to 12 digits.'; } });
    if (!v) return; await root.FMLock.setPin(v.pin); U.toast('PIN saved'); hooks.rerender();
  }
  function lockOff() { root.FMLock.disable(); U.toast('Lock turned off'); hooks.rerender(); }

  function download(name, text, type) { var b = new Blob([text], { type: type }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function exportJson() { var s = JSON.parse(JSON.stringify(S())); delete s._rev; download('Payday backup ' + today() + '.json', JSON.stringify(s, null, 2), 'application/json'); U.toast('Backup downloaded'); }
  function csvCell(x) { x = String(x == null ? '' : x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }
  function exportCsv() {
    var s = S(), rows = [['Date', 'Account', 'Balance']];
    s.accounts.forEach(function (a) { (s.history[a.id] || []).forEach(function (h) { rows.push([h.d, a.name, h.b]); }); });
    rows.push([], ['Period start', 'Planned', 'Spent', 'Over', 'Under']);
    L.trend(s).forEach(function (t) { var r = s.plans[t.key].result; rows.push([t.key, r.planned, r.spent, r.over, r.under]); });
    download('Payday data ' + today() + '.csv', rows.map(function (r) { return r.map(csvCell).join(','); }).join('\n'), 'text/csv');
  }
  async function importJson(file) {
    var txt = await file.text(), o; try { o = JSON.parse(txt); } catch (e) { return U.toast('That file is not a Payday backup'); }
    if (!L.sane(o)) return U.toast('That file is not a Payday backup');
    var ok = await U.confirmBox('Restore this backup?', 'It replaces everything currently in Payday. Download a backup first if you are unsure.', 'Restore', true); if (!ok) return;
    delete o._rev; await St.replace(o); U.toast('Backup restored'); hooks.afterReset(true);
  }
  async function resetAll() {
    var ok = await U.confirmBox('Erase everything?', 'This deletes your accounts, plans and history' + (St.adapter.kind === 'cloud' ? ' from your online account' : '') + ' and starts the setup again. It cannot be undone.', 'Erase everything', true); if (!ok) return;
    if (St.adapter.remove) await St.adapter.remove(); await St.adapter.clear();
    St.state.accounts = []; hooks.afterReset(false);
  }

  /* ---------- the dispatcher ---------- */
  var map = {
    addAccount: addAccount, editAccount: editAccount, updateBalance: updateBalance, addBill: addBill, editBill: editBill, addGoal: addGoal, editGoal: editGoal, addExtra: addExtra,
    savePlan: savePlan, suggestPlan: suggestPlan, resetPlan: function () { SC.resetDraft(); hooks.rerender(); }, doClose: doClose,
    lockOn: lockOn, lockPin: lockPin, lockOff: lockOff, exportJson: exportJson, exportCsv: exportCsv, resetAll: resetAll, signOut: function () { hooks.signOut(); },
    hideTips: function () { St.update(function (s) { s.settings.hideTips = true; }); U.toast('Tips hidden. Turn them back on in More.'); hooks.rerender(); },
    setTheme: function (id) { root.PDThemes.apply(id); St.update(function (s) { s.settings.theme = id; }); hooks.rerender(); }
  };
  function run(name, el) { var f = map[name]; if (f) return f(el && el.dataset ? el.dataset.id : undefined); }
  function onChange(el) {
    var a = el.dataset.act;
    if (a === 'setLeftover') St.update(function (s) { s.settings.leftover = el.value; });
    if (a === 'toggleTips') St.update(function (s) { s.settings.hideTips = !el.checked; });
    if (a === 'setPayday') { St.update(function (s) { s.profile.payday = +el.value; }); U.toast('Saved. Applies from your next pay period.'); }
  }
  root.PDActions = { hooks: hooks, run: run, onChange: onChange, importJson: importJson, has: function (n) { return !!map[n]; } };
})(typeof window !== 'undefined' ? window : globalThis);
