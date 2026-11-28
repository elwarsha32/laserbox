/* importer.js - read SVG / DXF into polylines (mm). Global: Importer.parse(text, filename) -> [{pts:[[x,y]], open}] */
(function () {
  const I = {};
  const num = s => parseFloat(s);
  function unitScale(v) {
    if (v == null) return null;
    const m = /^\s*([\d.eE+-]+)\s*([a-z%]*)/.exec(v); if (!m) return null;
    const k = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 1 }[m[2]];
    return k == null ? null : num(m[1]) * k;
  }
  function parseSVG(text) {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-9999px;top:0;width:0;height:0;visibility:hidden';
    host.innerHTML = text;
    document.body.appendChild(host);
    try {
      const root = host.querySelector('svg');
      if (!root) throw new Error('الملف مش SVG');
      let k = 1;
      const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(num);
      const wmm = unitScale(root.getAttribute('width'));
      if (vb.length === 4 && vb[2] > 0 && wmm) k = wmm / vb[2];
      else if (!vb.length || vb.length < 4) k = 1;
      const out = [];
      const NS = 'http://www.w3.org/2000/svg';
      function addPts(el, pts, open) {
        if (pts.length < 2) return;
        const m = el.getCTM ? el.getCTM() : null;
        const rm = root.getCTM ? root.getCTM() : null;
        // el.getCTM maps to the screen-ish viewport; undo root's own mapping
        let M = m;
        const res = pts.map(p => {
          if (!M) return [p[0] * k, p[1] * k];
          let x = M.a * p[0] + M.c * p[1] + M.e, y = M.b * p[0] + M.d * p[1] + M.f;
          if (rm) { const inv = rm.inverse(); const x2 = inv.a * x + inv.c * y + inv.e, y2 = inv.b * x + inv.d * y + inv.f; x = x2; y = y2; }
          return [x * k, y * k];
        });
        out.push({ pts: res, open: !!open });
      }
      function sample(d, cx, cy) {
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', 'M' + cx + ' ' + cy + ' ' + d);
        root.appendChild(p);
        const L = p.getTotalLength(), n = Math.max(8, Math.min(200, Math.ceil(L / 1.0)));
        const r = [];
        for (let i = 1; i <= n; i++) { const q = p.getPointAtLength(L * i / n); r.push([q.x, q.y]); }
        root.removeChild(p);
        return r;
      }
      function pathLoops(d) {
        const toks = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
        let i = 0, cmd = '', cx = 0, cy = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lastC = '';
        let cur = null; const loops = [];
        const nx = () => num(toks[i++]);
        const isNum = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]);
        const flush = (closed) => { if (cur && cur.length > 1) loops.push({ pts: cur, open: !closed }); cur = null; };
        while (i < toks.length) {
          if (/^[a-zA-Z]$/.test(toks[i])) cmd = toks[i++];
          const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
          if (C === 'Z') { flush(true); cx = sx; cy = sy; lastC = 'Z'; if (!isNum()) continue; }
          else if (C === 'M') {
            flush(false);
            let x = nx(), y = nx(); if (rel) { x += cx; y += cy; }
            cx = sx = x; cy = sy = y; cur = [[cx, cy]]; cmd = rel ? 'l' : 'L'; lastC = 'M';
          } else if (C === 'L' || C === 'H' || C === 'V') {
            if (!cur) cur = [[cx, cy]];
            let x = cx, y = cy;
            if (C === 'L') { x = nx(); y = nx(); if (rel) { x += cx; y += cy; } }
            else if (C === 'H') { x = nx(); if (rel) x += cx; }
            else { y = nx(); if (rel) y += cy; }
            cx = x; cy = y; cur.push([cx, cy]); lastC = 'L';
          } else {
            if (!cur) cur = [[cx, cy]];
            let seg, ex, ey;
            const n = { C: 6, S: 4, Q: 4, T: 2, A: 7 }[C]; if (!n) { i++; continue; }
            const a = []; for (let j = 0; j < n; j++) a.push(nx());
            let abs = a.slice();
            if (rel) {
              if (C === 'A') { abs[5] += cx; abs[6] += cy; }
              else for (let j = 0; j < n; j += 2) { abs[j] += cx; abs[j + 1] += cy; }
            }
            let cmdA = C, args = abs;
            if (C === 'S') { const r1x = lastC === 'C' ? 2 * cx - lcx : cx, r1y = lastC === 'C' ? 2 * cy - lcy : cy; cmdA = 'C'; args = [r1x, r1y, ...abs]; }
            if (C === 'T') { const r1x = lastC === 'Q' ? 2 * cx - lcx : cx, r1y = lastC === 'Q' ? 2 * cy - lcy : cy; cmdA = 'Q'; args = [r1x, r1y, ...abs]; }
            const pts = sample(cmdA + args.join(' '), cx, cy);
            for (const p of pts) cur.push(p);
            if (cmdA === 'C') { lcx = args[2]; lcy = args[3]; lastC = 'C'; }
            else if (cmdA === 'Q') { lcx = args[0]; lcy = args[1]; lastC = 'Q'; }
            else lastC = 'A';
            cx = args[args.length - 2]; cy = args[args.length - 1];
          }
        }
        flush(false);
        return loops;
      }
      root.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon').forEach(el => {
        const t = el.tagName.toLowerCase();
        if (el.closest('defs,clipPath,mask,symbol')) return;
        if (t === 'path') pathLoops(el.getAttribute('d') || '').forEach(l => addPts(el, l.pts, l.open));
        else if (t === 'rect') {
          const x = num(el.getAttribute('x') || 0), y = num(el.getAttribute('y') || 0), w = num(el.getAttribute('width')), h = num(el.getAttribute('height'));
          if (w > 0 && h > 0) addPts(el, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], false);
        } else if (t === 'circle' || t === 'ellipse') {
          const cx = num(el.getAttribute('cx') || 0), cy = num(el.getAttribute('cy') || 0);
          const rx = num(el.getAttribute(t === 'circle' ? 'r' : 'rx')), ry = t === 'circle' ? rx : num(el.getAttribute('ry'));
          const pts = []; for (let i = 0; i < 72; i++) { const a = i / 72 * 2 * Math.PI; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
          if (rx > 0 && ry > 0) addPts(el, pts, false);
        } else if (t === 'line') {
          addPts(el, [[num(el.getAttribute('x1') || 0), num(el.getAttribute('y1') || 0)], [num(el.getAttribute('x2') || 0), num(el.getAttribute('y2') || 0)]], true);
        } else {
          const v = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(num), pts = [];
          for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
          addPts(el, pts, t === 'polyline');
        }
      });
      return out;
    } finally { document.body.removeChild(host); }
  }

  function parseDXF(text) {
    const L = text.split(/\r?\n/), pairs = [];
    for (let i = 0; i + 1 < L.length; i += 2) pairs.push([parseInt(L[i].trim()), L[i + 1].trim()]);
    const out = [];
    let i = 0, inEnt = false;
    function ent() {
      const type = pairs[i][1]; i++;
      const d = []; while (i < pairs.length && pairs[i][0] !== 0) { d.push(pairs[i]); i++; }
      return { type, d };
    }
    const g = (d, c) => { const r = d.find(p => p[0] === c); return r ? num(r[1]) : 0; };
    while (i < pairs.length) {
      const [c, v] = pairs[i];
      if (c === 2 && v === 'ENTITIES') { inEnt = true; i++; continue; }
      if (c === 0 && v === 'ENDSEC') { inEnt = false; i++; continue; }
      if (!(c === 0 && inEnt)) { i++; continue; }
      const e = ent();
      if (e.type === 'LINE') out.push({ pts: [[g(e.d, 10), g(e.d, 20)], [g(e.d, 11), g(e.d, 21)]], open: true });
      else if (e.type === 'CIRCLE') {
        const cx = g(e.d, 10), cy = g(e.d, 20), r = g(e.d, 40), pts = [];
        for (let k = 0; k < 72; k++) { const a = k / 72 * 2 * Math.PI; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        out.push({ pts, open: false });
      } else if (e.type === 'ARC') {
        const cx = g(e.d, 10), cy = g(e.d, 20), r = g(e.d, 40);
        let a0 = g(e.d, 50), a1 = g(e.d, 51); if (a1 <= a0) a1 += 360;
        const n = Math.max(4, Math.ceil((a1 - a0) / 5)), pts = [];
        for (let k = 0; k <= n; k++) { const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        out.push({ pts, open: true });
      } else if (e.type === 'LWPOLYLINE') {
        const pts = []; let cx = null;
        for (const p of e.d) { if (p[0] === 10) cx = num(p[1]); else if (p[0] === 20 && cx != null) { pts.push([cx, num(p[1])]); cx = null; } }
        out.push({ pts, open: !(g(e.d, 70) & 1) });
      } else if (e.type === 'POLYLINE') {
        const closed = g(e.d, 70) & 1, pts = [];
        while (i < pairs.length && pairs[i][1] !== 'SEQEND') { if (pairs[i][0] === 0 && pairs[i][1] === 'VERTEX') { const v = ent(); pts.push([g(v.d, 10), g(v.d, 20)]); } else i++; }
        out.push({ pts, open: !closed });
      }
    }
    return out.filter(l => l.pts.length > 1);
  }

  I.parse = function (text, name) {
    const loops = /\.dxf$/i.test(name || '') ? parseDXF(text) : parseSVG(text);
    if (!loops.length) throw new Error('ملقيتش خطوط في الملف');
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const l of loops) for (const p of l.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    return { loops: loops.map(l => ({ open: l.open, pts: l.pts.map(p => [p[0] - x0, p[1] - y0]) })), w: x1 - x0, h: y1 - y0 };
  };
  window.Importer = I;
})();
