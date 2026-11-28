/* presets.js - named presets in localStorage. Global: Presets */
(function () {
  const KEY = 'laserbox.presets.v1';
  const P = {};
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function write(d) { localStorage.setItem(KEY, JSON.stringify(d)); }
  P.list = () => Object.keys(read()).sort();
  P.save = (name, data) => { const d = read(); d[name] = { data, at: Date.now() }; write(d); };
  P.load = (name) => { const d = read(); return d[name] ? d[name].data : null; };
  P.remove = (name) => { const d = read(); delete d[name]; write(d); };
  window.Presets = P;
})();
