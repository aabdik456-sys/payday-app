/**
 * store.js - holds the one state object and saves it.
 * Two places it can be saved: on this device (works with no account) or in your own online account (cloud.js).
 * The rest of the app only talks to PDStore, never to a specific place.
 */
(function (root) {
  'use strict';
  var L = root.PDLogic, KEY = 'pd_state_v1';

  function localAdapter() {
    return {
      kind: 'local',
      load: async function () { try { var s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } },
      save: async function (state) { localStorage.setItem(KEY, JSON.stringify(state)); },
      clear: async function () { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
    };
  }

  var S = { state: null, adapter: null, status: 'idle', error: '', busy: false, dirty: false, listeners: [] };
  function emit() { S.listeners.forEach(function (f) { try { f(S.status, S.error); } catch (e) { /* ignore */ } }); }
  function setStatus(s, err) { S.status = s; S.error = err || ''; emit(); }

  async function init(adapter) {
    S.adapter = adapter;
    var s = await adapter.load();
    S.state = s && L.sane(s) ? s : L.blank();
    S.fresh = !(s && L.sane(s));
    return S.state;
  }

  /** Change the state and save it. `fn` edits the state object directly. */
  function update(fn) { fn(S.state); S.dirty = true; return flush(); }
  async function flush() {
    if (S.busy) return;
    S.busy = true;
    try {
      while (S.dirty) {
        S.dirty = false; setStatus('saving');
        S.state._rev = (S.state._rev || 0) + 1;
        try { await S.adapter.save(S.state); setStatus('saved'); }
        catch (e) { S.state._rev -= 1; S.dirty = false; setStatus('error', e && e.message ? e.message : 'Could not save'); break; }
      }
    } finally { S.busy = false; }
  }
  function replace(state) { S.state = state; S.dirty = true; return flush(); }

  root.PDStore = {
    localAdapter: localAdapter, init: init, update: update, replace: replace, flush: flush,
    get state() { return S.state; }, get adapter() { return S.adapter; }, get fresh() { return S.fresh; }, get status() { return S.status; }, get error() { return S.error; },
    onStatus: function (f) { S.listeners.push(f); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
