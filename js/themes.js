/** themes.js - the three looks. The colours themselves live in css/style.css; this lists them and applies one. */
(function (root) {
  'use strict';
  var list = [
    { id: 'midnight', name: 'Midnight', note: 'Dark indigo, calm at night', swatch: ['#12152b', '#4a8ff0', '#e8772e', '#1fb589'], meta: '#12152b' },
    { id: 'daylight', name: 'Daylight', note: 'Light and crisp', swatch: ['#f1f5fb', '#1f5fd1', '#cf5a12', '#0b7a5a'], meta: '#f1f5fb' },
    { id: 'forest', name: 'Forest', note: 'Deep green with gold', swatch: ['#0f1f1a', '#e3b341', '#5ec2a0', '#e0795a'], meta: '#0f1f1a' }
  ];
  function apply(id) {
    var t = list.find(function (x) { return x.id === id; }) || list[0];
    document.documentElement.setAttribute('data-theme', t.id);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t.meta);
    try { localStorage.setItem('pd_theme', t.id); } catch (e) { /* private mode */ }
  }
  function saved() { try { return localStorage.getItem('pd_theme') || 'midnight'; } catch (e) { return 'midnight'; } }
  root.PDThemes = { list: list, apply: apply, saved: saved };
})(typeof window !== 'undefined' ? window : globalThis);
