/**
 * logic.js - the money maths. Pure functions: no DOM, no network, so it runs in the browser and in Node tests.
 *
 * Everything lives in one plain object ("state"):
 *   profile   { name, payday (1-28), currency, setupDone }
 *   settings  { theme, leftover: 'ask'|'rollover'|'plan', hideTips }
 *   accounts  [{ id, name, kind: 'main'|'sub', role: 'bills'|'spending'|'savings'|'other', parent, balance, asAt, ci, include, invest, paidIn }]
 *   bills     [{ id, name, amount, account, active }]
 *   goals     [{ id, name, target, account (id|null), current, monthly, ci }]
 *   plans     { 'YYYY-MM-DD' (period start): { takeHome, alloc:{accountId:amount}, opening:{accountId:balance at the start of the period, after payday money arrived}, carry, closed, closing, result } }
 *   extras    [{ id, period, date, amount, reason, from (accountId|null), note }]
 *   history   { accountId: [{ d, b }] }
 */
(function (root) {
  'use strict';
  var DAY = 86400000;

  /* ---------- dates ---------- */
  function iso(d) { return d.toISOString().slice(0, 10); }
  function utc(y, m, d) { return new Date(Date.UTC(y, m, d)); }
  function parse(s) { var p = String(s).split('-'); return utc(+p[0], +p[1] - 1, +p[2]); }
  function clampDay(y, m, day) { var last = utc(y, m + 1, 0).getUTCDate(); return utc(y, m, Math.min(day, last)); }
  function todayUTC(now) { now = now || new Date(); return utc(now.getFullYear(), now.getMonth(), now.getDate()); }
  /** The payday period that contains `date`. Periods run from one payday to the day before the next. */
  function periodFor(date, payday) {
    var y = date.getUTCFullYear(), m = date.getUTCMonth();
    var s = clampDay(y, m, payday);
    if (s > date) s = clampDay(m === 0 ? y - 1 : y, m === 0 ? 11 : m - 1, payday);
    var nm = s.getUTCMonth() + 1, ny = s.getUTCFullYear() + (nm > 11 ? 1 : 0);
    var next = clampDay(ny, nm % 12, payday);
    return { start: s, end: new Date(next.getTime() - DAY), next: next, key: iso(s) };
  }
  function nextPeriod(p, payday) { return periodFor(p.next, payday); }
  function prevPeriod(p, payday) { return periodFor(new Date(p.start.getTime() - DAY), payday); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dmy(d) { return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; }
  function periodLabel(p) { return dmy(p.start) + ' – ' + dmy(p.end); }

  /* ---------- numbers ---------- */
  function r2(n) { return Math.round((+n + Number.EPSILON) * 100) / 100; }
  function num(v) { if (typeof v === 'number') return isFinite(v) ? v : 0; var n = parseFloat(String(v == null ? '' : v).replace(/[£$€,\s]/g, '')); return isFinite(n) ? n : 0; }
  function uid(p) { return (p || 'id') + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3); }

  /* ---------- state ---------- */
  function blank() {
    return {
      v: 1, profile: { name: '', payday: 28, currency: 'GBP', setupDone: false },
      settings: { theme: 'midnight', leftover: 'ask', hideTips: false },
      accounts: [], bills: [], goals: [], plans: {}, extras: [], history: {}
    };
  }
  function acct(state, id) { return state.accounts.find(function (a) { return a.id === id; }) || null; }
  function goalById(state, id) { return state.goals.find(function (g) { return g.id === id; }) || null; }
  function nextColor(state, list) { var used = {}; (list || state.accounts).forEach(function (a) { used[a.ci] = 1; }); for (var i = 0; i < 6; i++) if (!used[i]) return i; return (list || state.accounts).length % 6; }

  function balances(state) { var o = {}; state.accounts.forEach(function (a) { o[a.id] = r2(a.balance); }); return o; }
  function totalHeld(state) { return r2(state.accounts.reduce(function (s, a) { return s + (a.include === false ? 0 : num(a.balance)); }, 0)); }

  function billsFor(state, accountId) { return r2(state.bills.filter(function (b) { return b.active !== false && (!accountId || b.account === accountId); }).reduce(function (s, b) { return s + num(b.amount); }, 0)); }

  /** Make sure a plan exists for the period `key`, copying the most recent earlier plan as a starting point. */
  function ensurePlan(state, key) {
    if (state.plans[key]) return state.plans[key];
    var keys = Object.keys(state.plans).sort(), prev = null;
    keys.forEach(function (k) { if (k < key) prev = state.plans[k]; });
    var alloc = {};
    state.accounts.forEach(function (a) { alloc[a.id] = prev && prev.alloc[a.id] != null ? prev.alloc[a.id] : 0; });
    state.plans[key] = { takeHome: prev ? prev.takeHome : 0, alloc: alloc, opening: balances(state), carry: 0, closed: false, closing: null, result: null };
    return state.plans[key];
  }
  function allocTotal(plan) { return r2(Object.keys(plan.alloc).reduce(function (s, k) { return s + num(plan.alloc[k]); }, 0)); }
  function unallocated(plan) { return r2(num(plan.takeHome) + num(plan.carry) - allocTotal(plan)); }

  /** A starting allocation for someone setting up: bills first, then split what is left. */
  function suggestAlloc(state, takeHome) {
    var alloc = {}, mains = state.accounts.filter(function (a) { return a.kind === 'main'; });
    mains.forEach(function (a) { alloc[a.id] = 0; });
    var left = num(takeHome);
    var bills = mains.filter(function (a) { return a.role === 'bills'; }), spend = mains.filter(function (a) { return a.role === 'spending'; }), save = mains.filter(function (a) { return a.role === 'savings'; });
    var b = Math.min(left, billsFor(state)); if (bills[0]) { alloc[bills[0].id] = r2(b); left = r2(left - b); } else left = r2(left - 0);
    var sShare = save.length ? 0.55 : 1;
    if (spend[0]) { var s = r2(left * sShare); alloc[spend[0].id] = s; left = r2(left - s); }
    if (save[0]) { alloc[save[0].id] = r2(left); left = 0; }
    else if (!spend[0] && mains[0]) alloc[mains[0].id] = r2(num(alloc[mains[0].id]) + left);
    return alloc;
  }

  /* ---------- the view for one period ---------- */
  function spentOn(plan, a) { return r2(Math.max(0, num(plan.opening[a.id]) - num(a.balance))); }   // opening = what the account held at the start of the period, after payday money arrived
  function paceVerdict(used, time) { if (used <= time + 0.05) return 'good'; if (used <= time + 0.2) return 'warn'; return 'bad'; }

  function goalView(state, g, plan) {
    var linked = g.account ? acct(state, g.account) : null;
    var current = linked ? num(linked.balance) : num(g.current);
    var target = num(g.target), pct = target > 0 ? Math.max(0, Math.min(1, current / target)) : 0;
    var monthly = linked ? num(plan && plan.alloc[linked.id]) : num(g.monthly);
    var months = null;
    if (current >= target && target > 0) months = 0; else if (monthly > 0) months = Math.ceil((target - current) / monthly);
    return { id: g.id, name: g.name, target: target, current: r2(current), pct: pct, linked: linked ? linked.name : null, monthly: r2(monthly), months: months, ci: g.ci, raw: g };
  }
  function projection(current, monthly, n) { var pts = []; for (var i = 0; i <= n; i++) pts.push(r2(current + monthly * i)); return pts; }

  function view(state, now) {
    var today = todayUTC(now), per = periodFor(today, state.profile.payday), plan = ensurePlan(state, per.key);
    var days = Math.round((per.next - per.start) / DAY), elapsed = Math.max(0, Math.min(days, Math.round((today - per.start) / DAY) + 1));
    var timePct = days ? elapsed / days : 0;
    var mains = state.accounts.filter(function (a) { return a.kind === 'main'; });
    var spend = state.accounts.filter(function (a) { return a.role === 'spending'; });
    var plannedSpend = r2(spend.reduce(function (s, a) { return s + num(plan.alloc[a.id]); }, 0));
    var spent = r2(spend.reduce(function (s, a) { return s + spentOn(plan, a); }, 0));
    var used = plannedSpend > 0 ? spent / plannedSpend : 0;
    var goals = state.goals.map(function (g) { return goalView(state, g, plan); });
    var un = unallocated(plan), alerts = [];
    if (!state.accounts.length) alerts.push({ level: 'info', text: 'Add your first account to get started.' });
    if (un < -0.005) alerts.push({ level: 'bad', text: 'Your plan is over by ' + Math.abs(un).toFixed(2) + '. Reduce an allocation.' });
    else if (un > 0.005 && plan.takeHome > 0) alerts.push({ level: 'warn', text: un.toFixed(2) + ' of your pay is not planned yet.' });
    mains.forEach(function (a) { var need = billsFor(state, a.id); if (need > 0 && num(plan.alloc[a.id]) + 0.005 < need) alerts.push({ level: 'warn', text: a.name + ' is planned at ' + num(plan.alloc[a.id]).toFixed(2) + ' but its bills come to ' + need.toFixed(2) + '.' }); });
    if (plannedSpend > 0 && paceVerdict(used, timePct) === 'bad') alerts.push({ level: 'bad', text: 'Spending is running well ahead of the calendar.' });
    else if (plannedSpend > 0 && paceVerdict(used, timePct) === 'warn') alerts.push({ level: 'warn', text: 'Spending is a little ahead of the calendar.' });
    if (!plan.closed && today > per.end) alerts.push({ level: 'info', text: 'This period has ended. Close it to start the next one.' });
    var older = Object.keys(state.plans).filter(function (k) { return k < per.key && !state.plans[k].closed; });
    if (older.length) alerts.push({ level: 'info', text: 'An earlier period was never closed. You can close it from More.' });
    if (!alerts.length) alerts.push({ level: 'ok', text: 'Nothing needs attention.' });
    return {
      today: today, period: per, plan: plan, days: days, elapsed: elapsed, timePct: timePct, total: totalHeld(state),
      alloc: mains.concat(state.accounts.filter(function (a) { return a.kind !== 'main'; })).map(function (a) { return { id: a.id, name: a.name, amount: num(plan.alloc[a.id]), ci: a.ci }; }).filter(function (x) { return x.amount > 0; }),
      unallocated: un, plannedSpend: plannedSpend, spent: spent, used: used, pace: paceVerdict(used, timePct), goals: goals, alerts: alerts, daysLeft: Math.max(0, days - elapsed)
    };
  }

  /* ---------- closing a period ---------- */
  /** For each main account that is not a savings account: how much was spent against what was planned. */
  function closeSummary(state, plan, closing) {
    var rows = [];
    state.accounts.forEach(function (a) {
      if (a.kind !== 'main' || a.role === 'savings' || a.role === 'other') return;
      var bal = closing && closing[a.id] != null ? num(closing[a.id]) : num(a.balance);
      var planned = num(plan.alloc[a.id]), spent = r2(Math.max(0, num(plan.opening[a.id]) - bal));
      rows.push({ id: a.id, name: a.name, role: a.role, planned: planned, spent: spent, diff: r2(spent - planned) });
    });
    var over = r2(rows.reduce(function (s, r) { return s + Math.max(0, r.diff); }, 0));
    var under = r2(rows.reduce(function (s, r) { return s + Math.max(0, -r.diff); }, 0));
    return { rows: rows, over: over, under: under };
  }

  /**
   * Close the period `key`. input: { closing:{id:balance}, extras:[{amount,reason,from,note}], leftover:'rollover'|'plan' }
   * Mutates `state`. Returns the next period's key.
   */
  function closePeriod(state, key, input, now) {
    var plan = ensurePlan(state, key), today = iso(todayUTC(now));
    var sum = closeSummary(state, plan, input.closing);
    state.accounts.forEach(function (a) {
      if (input.closing && input.closing[a.id] != null && num(input.closing[a.id]) !== num(a.balance)) { a.balance = r2(num(input.closing[a.id])); a.asAt = today; }
      var h = state.history[a.id] = state.history[a.id] || []; h.push({ d: today, b: r2(a.balance) });
    });
    (input.extras || []).forEach(function (x) { if (num(x.amount) > 0) state.extras.push({ id: uid('x'), period: key, date: today, amount: r2(num(x.amount)), reason: String(x.reason || 'Extra cost'), from: x.from || null, note: x.note || '' }); });
    plan.closed = true; plan.closing = balances(state);
    plan.result = { planned: r2(sum.rows.reduce(function (s, r) { return s + r.planned; }, 0)), spent: r2(sum.rows.reduce(function (s, r) { return s + r.spent; }, 0)), over: sum.over, under: sum.under, leftover: input.leftover || null, closedOn: today };
    var per = periodFor(parse(key), state.profile.payday), nxt = nextPeriod(per, state.profile.payday);
    delete state.plans[nxt.key];
    var np = ensurePlan(state, nxt.key);
    np.opening = balances(state); Object.keys(np.alloc).forEach(function (k) { np.opening[k] = r2(num(np.opening[k]) + num(np.alloc[k])); });   // payday money is assumed to arrive at the start
    np.carry = input.leftover === 'plan' ? sum.under : 0;
    return nxt.key;
  }

  /** Planned against actual for the closed periods, oldest first. */
  function trend(state) {
    return Object.keys(state.plans).sort().filter(function (k) { return state.plans[k].closed && state.plans[k].result; }).map(function (k) {
      var r = state.plans[k].result; return { key: k, label: dmy(parse(k)), planned: r.planned, spent: r.spent };
    });
  }

  /** Check that data from a file or the cloud looks like ours before using it. */
  function sane(o) {
    return !!o && typeof o === 'object' && o.profile && Array.isArray(o.accounts) && Array.isArray(o.goals) && Array.isArray(o.bills) && o.plans && typeof o.plans === 'object' && Array.isArray(o.extras) && o.history && o.settings;
  }

  var api = { iso: iso, parse: parse, periodFor: periodFor, nextPeriod: nextPeriod, prevPeriod: prevPeriod, periodLabel: periodLabel, dmy: dmy, todayUTC: todayUTC, r2: r2, num: num, uid: uid,
    blank: blank, acct: acct, goalById: goalById, nextColor: nextColor, balances: balances, totalHeld: totalHeld, billsFor: billsFor, ensurePlan: ensurePlan, allocTotal: allocTotal,
    unallocated: unallocated, suggestAlloc: suggestAlloc, spentOn: spentOn, view: view, goalView: goalView, projection: projection, closeSummary: closeSummary, closePeriod: closePeriod, trend: trend, sane: sane };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PDLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
