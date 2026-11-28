/* importer.js - read SVG / DXF into polylines (mm). Global: Importer.parse(text, filename)
   -> {loops:[{pts,open}], w, h, warnings:[string], unitNote}
   Security: SVG is parsed with DOMParser into a detached inert document, never mounted in the page.
   Only geometry elements and numeric attributes are read; everything else is ignored. */
(function () {
  const I = {};
  const num = s => parseFloat(s);
  const MAXPTS = 400000;
  function unitScale(v) {
    if (v == null) return null;
    const m = /^\s*([\d.eE+-]+)\s*([a-z%]*)\s*$/.exec(v); if (!m) return null;
    const k = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 1 }[m[2]];
    return k == null ? null : num(m[1]) * k;
  }
  // ---- affine matrices [a,b,c,d,e,f]
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  function parseTransform(s) {
    let M = [1, 0, 0, 1, 0, 0];
    if (!s || s.length > 2000) return M;
    const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g; let m;
    while ((m = re.exec(s))) {
      const a = (m[2].match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(num);
      let T = null; const r = Math.PI / 180;
      if (m[1] === 'matrix' && a.length === 6) T = a;
      else if (m[1] === 'translate') T = [1, 0, 0, 1, a[0] || 0, a[1] || 0];
      else if (m[1] === 'scale') T = [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0];
      else if (m[1] === 'rotate') { const c = Math.cos((a[0] || 0) * r), s2 = Math.sin((a[0] || 0) * r); T = [c, s2, -s2, c, 0, 0]; if (a.length >= 3) T = mul(mul([1, 0, 0, 1, a[1], a[2]], T), [1, 0, 0, 1, -a[1], -a[2]]); }
      else if (m[1] === 'skewX') T = [1, 0, Math.tan((a[0] || 0) * r), 1, 0, 0];
      else if (m[1] === 'skewY') T = [1, Math.tan((a[0] || 0) * r), 0, 1, 0, 0];
      if (T && T.every(isFinite)) M = mul(M, T);
    }
    return M;
  }
  function bez(p0, p1, p2, p3, out) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
    const n = Math.max(6, Math.min(100, Math.ceil(L / 1.0)));
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
    }
  }
  function arc(x1, y1, rx, ry, phi, fa, fs, x2, y2, out) {
    if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) { out.push([x2, y2]); return; }
    rx = Math.abs(rx); ry = Math.abs(ry);
    const p = phi * Math.PI / 180, c = Math.cos(p), s = Math.sin(p);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
    const lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry);
    if (lam > 1) { const q = Math.sqrt(lam); rx *= q; ry *= q; }
    const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let co = Math.sqrt(Math.max(0, num2 / den)); if (fa === fs) co = -co;
    const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx;
    const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
    const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!fs && dth > 0) dth -= 2 * Math.PI; else if (fs && dth < 0) dth += 2 * Math.PI;
    const n = Math.max(6, Math.min(120, Math.ceil(Math.abs(dth) * Math.max(rx, ry) / 1.0)));
    for (let i = 1; i <= n; i++) { const t = th1 + dth * i / n, X = rx * Math.cos(t), Y = ry * Math.sin(t); out.push([c * X - s * Y + cx, s * X + c * Y + cy]); }
    out[out.length - 1] = [x2, y2];
  }
  function pathLoops(d) {
    if (!d || d.length > 2000000) return [];
    const toks = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
    let i = 0, cmd = '', cx = 0, cy = 0, sx = 0, sy = 0, lx = 0, ly = 0, last = '';
    let cur = null; const loops = [];
    const isCmd = t => /^[a-zA-Z]$/.test(t);
    const nx = () => { const v = num(toks[i++]); return isFinite(v) ? v : 0; };
    const isNum = () => i < toks.length && !isCmd(toks[i]);
    const flush = closed => { if (cur && cur.length > 1) loops.push({ pts: cur, open: !closed }); cur = null; };
    let guard = 0;
    while (i < toks.length && guard++ < 500000) {
      if (isCmd(toks[i])) cmd = toks[i++]; else if (!cmd) { i++; continue; }
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
      if (C === 'Z') { flush(true); cx = sx; cy = sy; last = 'Z'; continue; }
      if (!isNum() && C !== 'Z') { cmd = ''; continue; }
      if (C === 'M') {
        flush(false); let x = nx(), y = nx(); if (rel) { x += cx; y += cy; }
        cx = sx = x; cy = sy = y; cur = [[cx, cy]]; cmd = rel ? 'l' : 'L'; last = 'M';
      } else if (C === 'L' || C === 'H' || C === 'V') {
        if (!cur) cur = [[cx, cy]];
        if (C === 'L') { let x = nx(), y = nx(); if (rel) { x += cx; y += cy; } cx = x; cy = y; }
        else if (C === 'H') { let x = nx(); if (rel) x += cx; cx = x; }
        else { let y = nx(); if (rel) y += cy; cy = y; }
        cur.push([cx, cy]); last = 'L';
      } else if (C === 'C' || C === 'S') {
        if (!cur) cur = [[cx, cy]];
        let a = []; const n = C === 'C' ? 6 : 4; for (let j = 0; j < n; j++) a.push(nx());
        if (rel) for (let j = 0; j < n; j += 2) { a[j] += cx; a[j + 1] += cy; }
        let c1;
        if (C === 'S') { c1 = last === 'C' ? [2 * cx - lx, 2 * cy - ly] : [cx, cy]; a = c1.concat(a); }
        bez([cx, cy], [a[0], a[1]], [a[2], a[3]], [a[4], a[5]], cur);
        lx = a[2]; ly = a[3]; cx = a[4]; cy = a[5]; last = 'C';
      } else if (C === 'Q' || C === 'T') {
        if (!cur) cur = [[cx, cy]];
        let a = []; const n = C === 'Q' ? 4 : 2; for (let j = 0; j < n; j++) a.push(nx());
        if (rel) for (let j = 0; j < n; j += 2) { a[j] += cx; a[j + 1] += cy; }
        if (C === 'T') { const q = last === 'Q' ? [2 * cx - lx, 2 * cy - ly] : [cx, cy]; a = q.concat(a); }
        const p0 = [cx, cy], q = [a[0], a[1]], p3 = [a[2], a[3]];
        bez(p0, [p0[0] + 2 / 3 * (q[0] - p0[0]), p0[1] + 2 / 3 * (q[1] - p0[1])], [p3[0] + 2 / 3 * (q[0] - p3[0]), p3[1] + 2 / 3 * (q[1] - p3[1])], p3, cur);
        lx = q[0]; ly = q[1]; cx = p3[0]; cy = p3[1]; last = 'Q';
      } else if (C === 'A') {
        if (!cur) cur = [[cx, cy]];
        const rx = nx(), ry = nx(), ph = nx(), fa = nx() ? 1 : 0, fs = nx() ? 1 : 0; let x = nx(), y = nx();
        if (rel) { x += cx; y += cy; }
        arc(cx, cy, rx, ry, ph, fa, fs, x, y, cur); cx = x; cy = y; last = 'A';
      } else { cmd = ''; i++; }
    }
    flush(false);
    return loops;
  }
  const SKIP = ['defs', 'clippath', 'mask', 'symbol', 'script', 'foreignobject', 'style', 'pattern', 'marker', 'metadata', 'title', 'desc'];
  const IGN = { text: 'نص', image: 'صورة', use: 'نسخ (use)', tspan: 'نص' };
  function parseSVG(text) {
    if (/<!ENTITY/i.test(text)) throw new Error('الملف فيه تعريفات خارجية مرفوضة');
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('الملف مش SVG سليم');
    const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(num);
    const wmm = unitScale(root.getAttribute('width')), hmm = unitScale(root.getAttribute('height'));
    let k = 1, base = [1, 0, 0, 1, 0, 0], unitNote = 'وحدة SVG من غير مقاس = مم';
    if (vb.length === 4 && vb.every(isFinite) && vb[2] > 0) {
      if (wmm) { k = wmm / vb[2]; unitNote = 'المقاس من width/viewBox'; }
      else if (hmm && vb[3] > 0) { k = hmm / vb[3]; unitNote = 'المقاس من height/viewBox'; }
      base = [1, 0, 0, 1, -vb[0], -vb[1]];
    }
    const out = [], ignored = {}; let total = 0;
    const attr = (el, n, dflt) => { const v = num(el.getAttribute(n)); return isFinite(v) ? v : (dflt || 0); };
    function add(M, pts, open) {
      if (pts.length < 2) return;
      total += pts.length; if (total > MAXPTS) throw new Error('الملف تقيل أوى');
      out.push({ pts: pts.map(p => [(M[0] * p[0] + M[2] * p[1] + M[4]) * k, (M[1] * p[0] + M[3] * p[1] + M[5]) * k]), open: !!open });
    }
    function walk(el, M, depth) {
      if (depth > 40) return;
      for (const ch of el.children) {
        const t = ch.localName.toLowerCase();
        if (SKIP.indexOf(t) >= 0) continue;
        if (IGN[t]) { ignored[IGN[t]] = (ignored[IGN[t]] || 0) + 1; continue; }
        const m2 = mul(M, parseTransform(ch.getAttribute('transform')));
        if (t === 'g' || t === 'svg' || t === 'a' || t === 'switch') { walk(ch, m2, depth + 1); continue; }
        if (t === 'path') pathLoops(ch.getAttribute('d')).forEach(l => add(m2, l.pts, l.open));
        else if (t === 'rect') {
          const x = attr(ch, 'x'), y = attr(ch, 'y'), w = attr(ch, 'width'), h = attr(ch, 'height');
          if (w > 0 && h > 0) add(m2, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], false);
        } else if (t === 'circle' || t === 'ellipse') {
          const cx = attr(ch, 'cx'), cy = attr(ch, 'cy'), rx = attr(ch, t === 'circle' ? 'r' : 'rx'), ry = t === 'circle' ? rx : attr(ch, 'ry');
          if (rx > 0 && ry > 0) { const n = Math.max(24, Math.min(180, Math.ceil(2 * Math.PI * Math.max(rx, ry)))); const pts = []; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); } add(m2, pts, false); }
        } else if (t === 'line') add(m2, [[attr(ch, 'x1'), attr(ch, 'y1')], [attr(ch, 'x2'), attr(ch, 'y2')]], true);
        else if (t === 'polyline' || t === 'polygon') {
          const v = (ch.getAttribute('points') || '').trim().split(/[\s,]+/).map(num), pts = [];
          for (let i = 0; i + 1 < v.length; i += 2) if (isFinite(v[i]) && isFinite(v[i + 1])) pts.push([v[i], v[i + 1]]);
          add(m2, pts, t === 'polyline');
        }
      }
    }
    walk(root, mul(base, parseTransform(root.getAttribute('transform'))), 0);
    const warnings = Object.keys(ignored).map(n => 'اتجاهلت ' + n + ' ×' + ignored[n]);
    return { loops: out, warnings, unitNote };
  }

  function bulgeArc(p, q, b, out) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!b || d === 0) { out.push(q); return; }
    const th = 4 * Math.atan(b), r = d / (2 * Math.sin(Math.abs(th) / 2));
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    const nxv = -(q[1] - p[1]) / d, nyv = (q[0] - p[0]) / d;
    const off = (b > 0 ? 1 : -1) * r * Math.cos(Math.abs(th) / 2);
    const cx = mx + nxv * off, cy = my + nyv * off;
    const a0 = Math.atan2(p[1] - cy, p[0] - cx), n = Math.max(4, Math.ceil(Math.abs(th) * r / 1.0));
    for (let i = 1; i <= n; i++) { const a = a0 + th * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    out[out.length - 1] = q;
  }

  const INS = { 1: 25.4, 2: 304.8, 3: 1609344, 4: 1, 5: 10, 6: 1000, 7: 1e6, 8: 0.0000254, 9: 0.0254, 10: 914.4, 13: 0.001 };
  function parseDXF(text) {
    const L = text.split(/\r?\n/), pairs = [];
    for (let i = 0; i + 1 < L.length; i += 2) pairs.push([parseInt(L[i].trim()), L[i + 1].trim()]);
    const warnings = []; let unitNote = 'مفيش وحدات فى الملف، افترضت مم', k = 1;
    for (let i = 0; i < pairs.length - 1; i++) {
      if (pairs[i][0] === 9 && pairs[i][1] === '$INSUNITS') {
        const u = parseInt(pairs[i + 1][1]);
        if (INS[u]) { k = INS[u]; unitNote = u === 4 ? 'الوحدة فى الملف: مم' : 'حولت من وحدات الملف ($INSUNITS=' + u + ') إلى مم (×' + k + ')'; }
        else if (u === 0) unitNote = 'الملف من غير وحدة، افترضت مم';
        else { unitNote = 'وحدة غير معروفة ($INSUNITS=' + u + ')، افترضت مم'; warnings.push('راجع المقاس'); }
        break;
      }
    }
    const out = [], ignored = {}; let i = 0, inEnt = false;
    function ent() { const type = pairs[i][1]; i++; const d = []; while (i < pairs.length && pairs[i][0] !== 0) { d.push(pairs[i]); i++; } return { type, d }; }
    const g = (d, c) => { const r = d.find(p => p[0] === c); return r ? num(r[1]) : 0; };
    while (i < pairs.length) {
      const [c, v] = pairs[i];
      if (c === 2 && v === 'ENTITIES') { inEnt = true; i++; continue; }
      if (c === 0 && v === 'ENDSEC') { inEnt = false; i++; continue; }
      if (!(c === 0 && inEnt)) { i++; continue; }
      const e = ent();
      if (e.type === 'LINE') out.push({ pts: [[g(e.d, 10), g(e.d, 20)], [g(e.d, 11), g(e.d, 21)]], open: true });
      else if (e.type === 'CIRCLE') {
        const cx = g(e.d, 10), cy = g(e.d, 20), r = g(e.d, 40), n = Math.max(24, Math.min(180, Math.ceil(2 * Math.PI * r * k))), pts = [];
        for (let q = 0; q < n; q++) { const a = q / n * 2 * Math.PI; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        out.push({ pts, open: false });
      } else if (e.type === 'ARC') {
        const cx = g(e.d, 10), cy = g(e.d, 20), r = g(e.d, 40); let a0 = g(e.d, 50), a1 = g(e.d, 51); if (a1 <= a0) a1 += 360;
        const n = Math.max(4, Math.ceil((a1 - a0) / 3)), pts = [];
        for (let q = 0; q <= n; q++) { const a = (a0 + (a1 - a0) * q / n) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        out.push({ pts, open: true });
      } else if (e.type === 'LWPOLYLINE') {
        const vs = []; let cur = null;
        for (const p of e.d) {
          if (p[0] === 10) { cur = { x: num(p[1]), y: 0, b: 0 }; vs.push(cur); }
          else if (p[0] === 20 && cur) cur.y = num(p[1]);
          else if (p[0] === 42 && cur) cur.b = num(p[1]);
        }
        out.push(polyFromVerts(vs, g(e.d, 70) & 1));
      } else if (e.type === 'POLYLINE') {
        const closed = g(e.d, 70) & 1, vs = [];
        while (i < pairs.length && pairs[i][1] !== 'SEQEND') { if (pairs[i][0] === 0 && pairs[i][1] === 'VERTEX') { const v = ent(); vs.push({ x: g(v.d, 10), y: g(v.d, 20), b: g(v.d, 42) }); } else i++; }
        out.push(polyFromVerts(vs, closed));
      } else ignored[e.type] = (ignored[e.type] || 0) + 1;
    }
    function polyFromVerts(vs, closed) {
      const pts = vs.length ? [[vs[0].x, vs[0].y]] : [];
      for (let q = 0; q < vs.length; q++) {
        const nxt = q + 1 < vs.length ? vs[q + 1] : (closed ? vs[0] : null);
        if (!nxt) break;
        bulgeArc([vs[q].x, vs[q].y], [nxt.x, nxt.y], vs[q].b, pts);
      }
      if (closed && pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9) pts.pop(); }
      return { pts, open: !closed };
    }
    Object.keys(ignored).forEach(n => warnings.push('اتجاهلت ' + n + ' ×' + ignored[n] + ' (مش مدعوم)'));
    return { loops: out.filter(l => l.pts.length > 1).map(l => ({ open: l.open, pts: l.pts.map(p => [p[0] * k, p[1] * k]) })), warnings, unitNote };
  }

  I.parse = function (text, name) {
    const r = /\.dxf$/i.test(name || '') ? parseDXF(text) : parseSVG(text);
    if (!r.loops.length) throw new Error('ملقيتش خطوط فى الملف' + (r.warnings.length ? ' (' + r.warnings.join('، ') + ')' : ''));
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const l of r.loops) for (const p of l.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    if (![x0, y0, x1, y1].every(isFinite)) throw new Error('إحداثيات غير سليمة');
    return { loops: r.loops.map(l => ({ open: l.open, pts: l.pts.map(p => [p[0] - x0, p[1] - y0]) })), w: x1 - x0, h: y1 - y0, warnings: r.warnings, unitNote: r.unitNote };
  };
  window.Importer = I;
})();
