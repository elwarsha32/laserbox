/* text.js - Arabic/Latin text -> vector loops (mm, y-down). Global: TextKit
   Uses HarfBuzz (vendor/hb.js + hb.wasm + hbjs.js) for shaping and glyph outlines. */
(function () {
  const T = {};
  let hbPromise = null;
  const fontCache = {}; // name -> {font, face, blob, upem}

  function b64ToBuf(b64) {
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return buf.buffer;
  }
  function embedded(name) {
    return (window.EMBEDDED_ASSETS && window.EMBEDDED_ASSETS[name]) ? b64ToBuf(window.EMBEDDED_ASSETS[name]) : null;
  }
  T.ready = function (moduleArg) {
    if (!hbPromise) {
      const arg = moduleArg || {};
      const emb = embedded('vendor/hb.wasm');
      if (emb) arg.wasmBinary = emb;
      hbPromise = createHarfBuzz(arg).then(inst => hbjs(inst));
    }
    return hbPromise;
  };

  T.FONTS = {
    amiri: { label: 'أميري (كلاسيكي)', url: 'fonts/Amiri.ttf' },
    cairo: { label: 'القاهرة (حديث)', url: 'fonts/Cairo.ttf' },
  };

  T.getFont = async function (name) {
    const hb = await T.ready();
    if (!fontCache[name]) {
      const def = T.FONTS[name];
      const buf = embedded(def.url) || await fetch(def.url).then(r => r.arrayBuffer());
      const blob = hb.createBlob(buf);
      const face = hb.createFace(blob, 0);
      const font = hb.createFont(face);
      const upem = face.upem;
      font.setScale(upem, upem);
      fontCache[name] = { font, face, blob, upem };
    }
    return fontCache[name];
  };

  // Parse path string (M,L,Q,C,Z) into flattened loops. Font units, y-up.
  function flatten(d, tol) {
    const loops = [];
    let cur = null, x = 0, y = 0, sx = 0, sy = 0;
    const tok = d.match(/[MLQCZmlqcz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
    let i = 0, cmd = '';
    const num = () => parseFloat(tok[i++]);
    const addPt = (px, py) => { if (cur) cur.push([px, py]); };
    while (i < tok.length) {
      if (/[MLQCZ]/.test(tok[i])) { cmd = tok[i++]; }
      if (cmd === 'M') { if (cur && cur.length > 1) loops.push(cur); cur = []; x = sx = num(); y = sy = num(); addPt(x, y); cmd = 'L'; }
      else if (cmd === 'L') { x = num(); y = num(); addPt(x, y); }
      else if (cmd === 'Q') {
        const cx = num(), cy = num(), ex = num(), ey = num();
        const dist = Math.hypot(ex - x, ey - y) + Math.hypot(cx - x, cy - y);
        const n = Math.max(2, Math.ceil(dist / tol));
        for (let s = 1; s <= n; s++) {
          const u = s / n, v = 1 - u;
          addPt(v * v * x + 2 * v * u * cx + u * u * ex, v * v * y + 2 * v * u * cy + u * u * ey);
        }
        x = ex; y = ey;
      }
      else if (cmd === 'C') {
        const c1x = num(), c1y = num(), c2x = num(), c2y = num(), ex = num(), ey = num();
        const dist = Math.hypot(ex - x, ey - y) + Math.hypot(c1x - x, c1y - y) + Math.hypot(c2x - x, c2y - y);
        const n = Math.max(2, Math.ceil(dist / tol));
        for (let s = 1; s <= n; s++) {
          const u = s / n, v = 1 - u;
          addPt(v * v * v * x + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * ex,
                v * v * v * y + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * ey);
        }
        x = ex; y = ey;
      }
      else if (cmd === 'Z') { if (cur && cur.length > 1) { loops.push(cur); } cur = null; x = sx; y = sy; }
      else { i++; }
    }
    if (cur && cur.length > 1) loops.push(cur);
    return loops;
  }
  T.flatten = flatten;

  // Shape text -> {loops:[[[x,y]..]..], w, h} in mm, y-down, top-left origin.
  T.shape = async function (text, fontName, sizeMm) {
    const hb = await T.ready();
    const F = await T.getFont(fontName);
    const buffer = hb.createBuffer();
    buffer.addText(text);
    buffer.guessSegmentProperties();
    hb.shape(F.font, buffer);
    const shaped = buffer.json(F.font);
    buffer.destroy();
    const scale = sizeMm / F.upem;
    const tol = 0.08 / scale; // ~0.08mm flatten tolerance
    const loops = [];
    let cx = 0, cy = 0;
    for (const g of shaped) {
      const d = F.font.glyphToPath(g.g);
      const gl = flatten(d, tol);
      for (const loop of gl) {
        loops.push(loop.map(p => [(p[0] + cx + g.dx) * scale, -(p[1] + cy + g.dy) * scale]));
      }
      cx += g.ax; cy += g.ay;
    }
    // normalize to top-left
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const l of loops) for (const p of l) {
      if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1];
    }
    if (!loops.length) { x0 = y0 = x1 = y1 = 0; }
    const out = loops.map(l => l.map(p => [p[0] - x0, p[1] - y0]));
    return { loops: out, w: x1 - x0, h: y1 - y0 };
  };

  window.TextKit = T;
})();
