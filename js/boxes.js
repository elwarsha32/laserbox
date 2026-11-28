/* boxes.js - box type builders. Global: BoxTypes
   Each type:
     label    - Arabic name for the UI
     faces    - panel keys that can take engraving
     ui       - extra input rows to show: {lidDepth, gap, hinge, dividers, wall}
     build(o) - 2D cut panels: [{key, name, w, h, loops:[[pts]], slots:[[pts]], lines:[[pts]]}]
     assemble(o) - 3D parts: [{key, name, pts:[[x,y]], O, U, V, dir, thick}]
   opts o: {L, W, H, t, kerf, lidDepth, gap, hinge, dividers, wall} (mm).
   L=طول W=عرض H=ارتفاع (outer), t = thickness. */
(function () {
  const G = () => window.BoxGeo;

  // ---------- shared helpers ----------
  const rectPts = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
  function centroid(p) { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; }
  function scalePoly(p, k) { const c = centroid(p); return p.map(q => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]); }
  function maxRadius(p) { const c = centroid(p); let m = 0; for (const q of p) { const d = Math.hypot(q[0] - c[0], q[1] - c[1]); if (d > m) m = d; } return m || 1; }

  // ---------- rectangular body (finger joints) ----------
  // bottom/top: male all sides. front/back (LxH): top,bottom female; left,right male.
  // left/right (WxH): top,bottom female; left,right female.
  function wallSet(L, W, H, t, kerf, withTop) {
    const g = G();
    const panels = [];
    panels.push({ key: 'bottom', name: 'القاع', w: L, h: W, loops: [g.panel(L, W, ['male', 'male', 'male', 'male'], t, kerf)], slots: [] });
    if (withTop) panels.push({ key: 'top', name: 'الغطاء', w: L, h: W, loops: [g.panel(L, W, ['male', 'male', 'male', 'male'], t, kerf)], slots: [] });
    for (const [key, name] of [['front', 'أمامي'], ['back', 'خلفي']]) {
      panels.push({ key, name, w: L, h: H, loops: [g.panel(L, H, [withTop ? 'female' : 'flat', 'male', 'female', 'male'], t, kerf)], slots: [] });
    }
    for (const [key, name] of [['left', 'شمال'], ['right', 'يمين']]) {
      panels.push({ key, name, w: W, h: H, loops: [g.panel(W, H, [withTop ? 'female' : 'flat', 'female', 'female', 'female'], t, kerf)], slots: [] });
    }
    return panels;
  }

  // 3D plates of a rectangular body. O = outer face, dir = inward normal.
  function bodyParts(o, withTop) {
    const L = o.L, W = o.W, H = o.H, t = o.t, zT = t + H;
    const P = [];
    P.push({ key: 'bottom', name: 'القاع', pts: rectPts(L, W), O: [0, 0, 0], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, 1], thick: t });
    P.push({ key: 'front', name: 'أمامي', pts: rectPts(L, H), O: [0, 0, zT], U: [1, 0, 0], V: [0, 0, -1], dir: [0, 1, 0], thick: t });
    P.push({ key: 'back', name: 'خلفي', pts: rectPts(L, H), O: [L, W, zT], U: [-1, 0, 0], V: [0, 0, -1], dir: [0, -1, 0], thick: t });
    P.push({ key: 'left', name: 'شمال', pts: rectPts(W, H), O: [0, 0, zT], U: [0, 1, 0], V: [0, 0, -1], dir: [1, 0, 0], thick: t });
    P.push({ key: 'right', name: 'يمين', pts: rectPts(W, H), O: [L, W, zT], U: [0, -1, 0], V: [0, 0, -1], dir: [-1, 0, 0], thick: t });
    if (withTop) P.push({ key: 'top', name: 'الغطاء', pts: rectPts(L, W), O: [0, 0, zT + t], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, -1], thick: t });
    return P;
  }

  const types = {};

  types.closed = {
    label: 'صندوق مغلق (6 أوجه)',
    faces: ['top', 'bottom', 'front', 'back', 'left', 'right'],
    build(o) { return wallSet(o.L, o.W, o.H, o.t, o.kerf, true); },
    assemble(o) { return bodyParts(o, true); }
  };

  types.open = {
    label: 'صندوق مفتوح من فوق (5 أوجه)',
    faces: ['bottom', 'front', 'back', 'left', 'right'],
    build(o) { return wallSet(o.L, o.W, o.H, o.t, o.kerf, false); },
    assemble(o) { return bodyParts(o, false); }
  };

  types.lid = {
    label: 'صندوق بغطاء منفصل',
    faces: ['lidTop', 'front', 'back', 'left', 'right', 'bottom'],
    ui: { lidDepth: true },
    build(o) {
      const g = G();
      const c = 0.5;
      const dl = o.lidDepth || 20;
      const panels = wallSet(o.L, o.W, o.H, o.t, o.kerf, false);
      const LL = o.L + 2 * (o.t + c), LW = o.W + 2 * (o.t + c);
      panels.push({ key: 'lidTop', name: 'غطاء منفصل', w: LL, h: LW, loops: [g.panel(LL, LW, ['male', 'male', 'male', 'male'], o.t, o.kerf)], slots: [] });
      for (const [key, name] of [['lidFront', 'إطار الغطاء أمامي'], ['lidBack', 'إطار الغطاء خلفي']]) {
        panels.push({ key, name, w: LL, h: dl, loops: [g.panel(LL, dl, ['female', 'male', 'flat', 'male'], o.t, o.kerf)], slots: [] });
      }
      for (const [key, name] of [['lidLeft', 'إطار الغطاء شمال'], ['lidRight', 'إطار الغطاء يمين']]) {
        panels.push({ key, name, w: LW, h: dl, loops: [g.panel(LW, dl, ['female', 'female', 'flat', 'female'], o.t, o.kerf)], slots: [] });
      }
      return panels;
    },
    assemble(o) {
      const c = 0.5, dl = o.lidDepth || 20, t = o.t;
      const LL = o.L + 2 * (t + c), LW = o.W + 2 * (t + c);
      const ox = -(t + c), oy = -(t + c), zT = t + o.H;
      const P = bodyParts(o, false);
      P.push({ key: 'lidTop', name: 'غطاء منفصل', pts: rectPts(LL, LW), O: [ox, oy, zT + dl + t], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, -1], thick: t });
      P.push({ key: 'lidFront', name: 'إطار أمامي', pts: rectPts(LL, dl), O: [ox, oy, zT + dl], U: [1, 0, 0], V: [0, 0, -1], dir: [0, 1, 0], thick: t });
      P.push({ key: 'lidBack', name: 'إطار خلفي', pts: rectPts(LL, dl), O: [LL + ox, oy + LW, zT + dl], U: [-1, 0, 0], V: [0, 0, -1], dir: [0, -1, 0], thick: t });
      P.push({ key: 'lidLeft', name: 'إطار شمال', pts: rectPts(LW, dl), O: [ox, oy, zT + dl], U: [0, 1, 0], V: [0, 0, -1], dir: [1, 0, 0], thick: t });
      P.push({ key: 'lidRight', name: 'إطار يمين', pts: rectPts(LW, dl), O: [LL + ox, oy + LW, zT + dl], U: [0, -1, 0], V: [0, 0, -1], dir: [-1, 0, 0], thick: t });
      return P;
    }
  };

  types.slide = {
    label: 'صندوق بغطاء منزلق',
    faces: ['lidSlide', 'front', 'back', 'left', 'right', 'bottom'],
    ui: { gap: true },
    build(o) {
      const g = G();
      const gap = o.gap != null ? o.gap : 0.5;
      const s = o.t + gap; // ledge depth
      const panels = [];
      panels.push({ key: 'bottom', name: 'القاع', w: o.L, h: o.W, loops: [g.panel(o.L, o.W, ['male', 'male', 'male', 'male'], o.t, o.kerf)], slots: [] });
      panels.push({ key: 'front', name: 'أمامي', w: o.L, h: o.H, loops: [g.panel(o.L, o.H, ['flat', 'male', 'female', 'male'], o.t, o.kerf)], slots: [] });
      panels.push({ key: 'back', name: 'خلفي (منخفض)', w: o.L, h: o.H - s, loops: [g.panel(o.L, o.H - s, ['flat', 'male', 'female', 'male'], o.t, o.kerf)], slots: [] });
      // stepped side walls: x 0=front .. W=back ; full height for x<t, ledge H-s after
      for (const [key, name] of [['left', 'شمال'], ['right', 'يمين']]) {
        const t = o.t, W = o.W, H = o.H, kerf = o.kerf;
        const bottom = g.edge(W, 'female', t, kerf);
        const backE = g.edge(H - s, 'female', t, kerf);
        const frontE = g.edge(H, 'female', t, kerf);
        const pts = [];
        for (const p of bottom) pts.push([p[0], -p[1]]);
        for (let i = 1; i < backE.length; i++) pts.push([W + backE[i][1], backE[i][0]]);
        pts.push([t, H - s], [t, H]);
        pts.push([0, H]);
        for (let i = 1; i < frontE.length; i++) pts.push([-frontE[i][1], H - frontE[i][0]]);
        panels.push({ key, name, w: W, h: H, loops: [g.clean(pts)], slots: [] });
      }
      const play = 0.4;
      const lw = o.L - 2 * o.t - play, ll = o.W - o.t;
      const nw = Math.min(24, lw / 3), nd = 5;
      const lid = [
        [0, 0], [lw, 0], [lw, ll],
        [(lw + nw) / 2, ll], [(lw + nw) / 2, ll - nd], [(lw - nw) / 2, ll - nd], [(lw - nw) / 2, ll],
        [0, ll],
      ];
      panels.push({ key: 'lidSlide', name: 'الغطاء المنزلق', w: lw, h: ll, loops: [lid], slots: [] });
      return panels;
    },
    assemble(o) {
      const t = o.t, L = o.L, W = o.W, H = o.H;
      const gap = o.gap != null ? o.gap : 0.5;
      const s = t + gap;
      const P = [];
      P.push({ key: 'bottom', name: 'القاع', pts: rectPts(L, W), O: [0, 0, 0], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, 1], thick: t });
      P.push({ key: 'front', name: 'أمامي', pts: rectPts(L, H), O: [0, 0, t + H], U: [1, 0, 0], V: [0, 0, -1], dir: [0, 1, 0], thick: t });
      P.push({ key: 'back', name: 'خلفي', pts: rectPts(L, H - s), O: [L, W, t + H - s], U: [-1, 0, 0], V: [0, 0, -1], dir: [0, -1, 0], thick: t });
      const side = [[0, 0], [W, 0], [W, H - s], [t, H - s], [t, H], [0, H]];
      P.push({ key: 'left', name: 'شمال', pts: side, O: [0, 0, t], U: [0, 1, 0], V: [0, 0, 1], dir: [1, 0, 0], thick: t });
      P.push({ key: 'right', name: 'يمين', pts: side, O: [L, W, t], U: [0, -1, 0], V: [0, 0, 1], dir: [-1, 0, 0], thick: t });
      const lw = L - 2 * t - 0.4, ll = W - t;
      P.push({ key: 'lidSlide', name: 'الغطاء', pts: rectPts(lw, ll), O: [(L - lw) / 2, 0, t + H - s + t], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, -1], thick: t });
      return P;
    }
  };

  // ---------- drawer: sleeve + sliding tray ----------
  types.drawer = {
    label: 'صندوق بدرج',
    faces: ['tFront', 'front', 'back', 'left', 'right', 'top'],
    ui: { gap: true },
    build(o) {
      const g = G(), t = o.t, kerf = o.kerf, L = o.L, W = o.W, H = o.H;
      const gap = o.gap != null ? o.gap : 0.5;
      const Hs = Math.max(5, H - 2 * t);            // sleeve wall height
      const TL = Math.max(10, L - 2 * t - 2 * gap), TW = Math.max(10, W - 2 * t - 2 * gap);
      const TH = Math.max(8, Hs - 2 * t - 2 * gap);
      const p = [];
      p.push({ key: 'bottom', name: 'قاع الصندوق', w: L, h: W, loops: [g.panel(L, W, ['male', 'male', 'male', 'male'], t, kerf)], slots: [] });
      p.push({ key: 'top', name: 'أعلى الصندوق', w: L, h: W, loops: [g.panel(L, W, ['male', 'male', 'male', 'male'], t, kerf)], slots: [] });
      p.push({ key: 'back', name: 'ظهر الصندوق', w: L, h: Hs, loops: [g.panel(L, Hs, ['female', 'male', 'female', 'male'], t, kerf)], slots: [] });
      for (const [key, name] of [['left', 'شمال الصندوق'], ['right', 'يمين الصندوق']]) {
        p.push({ key, name, w: W, h: Hs, loops: [g.panel(W, Hs, ['female', 'female', 'female', 'flat'], t, kerf)], slots: [] });
      }
      // tray
      const tray = wallSet(TL, TW, TH, t, kerf, false);
      for (const q of tray) {
        q.key = 't' + q.key[0].toUpperCase() + q.key.slice(1);
        q.name = 'الدرج ' + q.name;
      }
      // pull slot in the tray front
      const front = tray.find(q => q.key === 'tFront');
      if (front) {
        const sw = Math.min(TL * 0.5, 60), sh = Math.min(14, TH * 0.3);
        front.slots.push(rectPts(sw, sh).map(q => [q[0] + (TL - sw) / 2, q[1] + TH * 0.28]));
      }
      return p.concat(tray);
    },
    assemble(o) {
      const t = o.t, L = o.L, W = o.W, H = o.H;
      const gap = o.gap != null ? o.gap : 0.5;
      const Hs = Math.max(5, H - 2 * t);
      const TL = Math.max(10, L - 2 * t - 2 * gap), TW = Math.max(10, W - 2 * t - 2 * gap);
      const TH = Math.max(8, Hs - 2 * t - 2 * gap);
      const P = [];
      P.push({ key: 'bottom', name: 'قاع', pts: rectPts(L, W), O: [0, 0, 0], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, 1], thick: t });
      P.push({ key: 'top', name: 'أعلى', pts: rectPts(L, W), O: [0, 0, H], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, -1], thick: t });
      P.push({ key: 'back', name: 'ظهر', pts: rectPts(L, Hs), O: [L, W, t + Hs], U: [-1, 0, 0], V: [0, 0, -1], dir: [0, -1, 0], thick: t });
      P.push({ key: 'left', name: 'شمال', pts: rectPts(W, Hs), O: [0, 0, t + Hs], U: [0, 1, 0], V: [0, 0, -1], dir: [1, 0, 0], thick: t });
      P.push({ key: 'right', name: 'يمين', pts: rectPts(W, Hs), O: [L, W, t + Hs], U: [0, -1, 0], V: [0, 0, -1], dir: [-1, 0, 0], thick: t });
      // tray pulled out 45% toward the front
      const out = TW * 0.45, tx = (L - TL) / 2, ty = -out;
      P.push({ key: 'tBottom', name: 'درج', pts: rectPts(TL, TW), O: [tx, ty, t], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, 1], thick: t });
      P.push({ key: 'tFront', name: 'درج', pts: rectPts(TL, TH), O: [tx, ty, t + TH], U: [1, 0, 0], V: [0, 0, -1], dir: [0, 1, 0], thick: t });
      P.push({ key: 'tBack', name: 'درج', pts: rectPts(TL, TH), O: [tx + TL, ty + TW, t + TH], U: [-1, 0, 0], V: [0, 0, -1], dir: [0, -1, 0], thick: t });
      P.push({ key: 'tLeft', name: 'درج', pts: rectPts(TW, TH), O: [tx, ty, t + TH], U: [0, 1, 0], V: [0, 0, -1], dir: [1, 0, 0], thick: t });
      P.push({ key: 'tRight', name: 'درج', pts: rectPts(TW, TH), O: [tx + TL, ty + TW, t + TH], U: [0, -1, 0], V: [0, 0, -1], dir: [-1, 0, 0], thick: t });
      return P;
    }
  };

  // ---------- hinged lid (back wall + living hinge + lid in one piece) ----------
  function hingePanel(o, withDividerSlots) {
    const g = G(), t = o.t, kerf = o.kerf || 0, L = o.L, W = o.W, H = o.H;
    const hh = Math.max(8, o.hinge || 12);
    const LD = W + 2 * t;
    const hTot = LD + hh + H;
    const bottom = g.edge(L, 'female', t, kerf);
    const rightWall = g.edge(H, 'male', t, kerf);
    const leftWall = g.edge(H, 'male', t, kerf);
    const pts = [[0, 0], [L, 0], [L, LD + hh]];
    for (const p of rightWall) pts.push([L + p[1], LD + hh + p[0]]);
    for (const p of bottom) pts.push([L - p[0], hTot + p[1]]);
    for (const p of leftWall) pts.push([-p[1], hTot - p[0]]);
    pts.push([0, LD + hh]);
    const clean = [];
    for (const p of pts) {
      const q = clean[clean.length - 1];
      if (!q || Math.abs(q[0] - p[0]) > 1e-9 || Math.abs(q[1] - p[1]) > 1e-9) clean.push(p);
    }
    // finger notch on the lid's free edge
    const nw = Math.min(30, L / 3), nd = 6;
    const slots = [rectPts(nw, nd).map(q => [q[0] + (L - nw) / 2, q[1] - 0.2])];
    // living hinge lines across the fold zone (horizontal cuts)
    const lines = [];
    if (window.LivingHinge) {
      const raw = window.LivingHinge.generate({ w: hh, h: L, slot: Math.min(L * 0.35, 22), link: 2.4, pitchX: 4 });
      for (const l of raw) lines.push(l.map(p => [p[1], p[0] + LD]));
    }
    return { pts: clean, slots, lines, LD, hh, hTot, textBox: { x: 0, y: 0, w: L, h: LD } };
  }

  function hingedBuild(o, dividers) {
    const g = G(), t = o.t, kerf = o.kerf, L = o.L, W = o.W, H = o.H;
    const panels = wallSet(L, W, H, t, kerf, false).filter(p => p.key !== 'back');
    const hp = hingePanel(o);
    panels.push({ key: 'lid', name: 'الظهر + الغطاء (مفصلة حية)', w: L, h: hp.hTot, loops: [hp.pts], slots: hp.slots, lines: hp.lines, textBox: hp.textBox });
    if (dividers) {
      const n = Math.max(1, Math.min(4, o.dividers || 2));
      const bottom = panels.find(p => p.key === 'bottom');
      const DW = W - 2 * t, DH = H - 0.5;
      for (let i = 1; i <= n; i++) {
        const x = L * i / (n + 1);
        bottom.slots.push(rectPts(t, DW + 1).map(q => [q[0] + x - t / 2, q[1] + t]));
        panels.push({ key: 'div' + i, name: 'فاصل ' + i, w: DW, h: DH, loops: [rectPts(DW, DH)], slots: [] });
      }
    }
    return panels;
  }

  function hingedAssemble(o, dividers) {
    const t = o.t, L = o.L, W = o.W, H = o.H;
    const hp = hingePanel(o);
    const P = bodyParts(o, false).filter(p => p.key !== 'back');
    P.push({ key: 'lid', name: 'ظهر', pts: rectPts(L, H), O: [L, W, t + H], U: [-1, 0, 0], V: [0, 0, -1], dir: [0, -1, 0], thick: t });
    // living hinge strip, standing up from the fold
    P.push({ key: 'lid', name: 'مفصلة', pts: rectPts(L, hp.hh), O: [L, W, t + H + hp.hh], U: [-1, 0, 0], V: [0, 0, -1], dir: [0, -1, 0], thick: t });
    // lid rotated open ~32 deg around the fold
    const a = 32 * Math.PI / 180;
    const V = [0, -Math.cos(a), Math.sin(a)];
    const O = [0, W - t, t + H + hp.hh];
    const dir = [0, -Math.sin(a), -Math.cos(a)];
    P.push({ key: 'lid', name: 'غطاء', pts: rectPts(L, hp.LD), O, U: [1, 0, 0], V, dir, thick: t, textHost: true });
    if (dividers) {
      const n = Math.max(1, Math.min(4, o.dividers || 2));
      const DW = W - 2 * t, DH = H - 0.5;
      for (let i = 1; i <= n; i++) {
        const x = L * i / (n + 1);
        P.push({ key: 'div' + i, name: 'فاصل', pts: rectPts(DW, DH), O: [x - t / 2, t, t + DH], U: [0, 1, 0], V: [0, 0, -1], dir: [1, 0, 0], thick: t });
      }
    }
    return P;
  }

  types.hinged = {
    label: 'صندوق بغطاء مفصلي (مفصلة حية)',
    faces: ['lid', 'front', 'left', 'right', 'bottom'],
    ui: { hinge: true },
    build(o) { return hingedBuild(o, false); },
    assemble(o) { return hingedAssemble(o, false); }
  };

  types.jewelry = {
    label: 'بوكس مجوهرات (مفصلي + فواصل)',
    faces: ['lid', 'front', 'left', 'right', 'bottom'],
    ui: { hinge: true, dividers: true },
    build(o) { return hingedBuild(o, true); },
    assemble(o) { return hingedAssemble(o, true); }
  };

  // ---------- layered (stacked ring) shapes ----------
  function layeredPanels(o, outer, wall) {
    const t = o.t, kerf = o.kerf || 0;
    const R = maxRadius(outer);
    const w = Math.min(Math.max(1.5, wall || 4), R * 0.4);
    const layers = Math.max(3, Math.round(o.H / t));
    const rings = Math.max(1, layers - 2);
    const outerK = scalePoly(outer, (R + kerf / 2) / R);
    const innerK = scalePoly(outer, (R - w - kerf / 2) / R);
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const p of outer) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const bw = x1 - x0, bh = y1 - y0;
    const panels = [
      { key: 'bottom', name: 'القاع', w: bw, h: bh, loops: [outerK], slots: [] },
      { key: 'top', name: 'الغطاء', w: bw, h: bh, loops: [outerK], slots: [] }
    ];
    for (let i = 0; i < rings; i++) panels.push({ key: 'wall' + i, name: 'حلقة ' + (i + 1), w: bw, h: bh, loops: [outerK, innerK], slots: [] });
    return panels;
  }

  function layeredAssemble(o, outer) {
    return [{ key: 'top', name: 'الشكل', pts: outer, O: [0, 0, o.H], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, -1], thick: o.H }];
  }

  function polygonPoints(n, R, cx, cy, startDeg) {
    const p = [], a0 = (startDeg == null ? -90 : startDeg) * Math.PI / 180;
    for (let i = 0; i < n; i++) { const a = a0 + i * 2 * Math.PI / n; p.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]); }
    return p;
  }

  function starPts(R, points, ratio) {
    const p = [], n = points * 2;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i * Math.PI / points;
      const r = i % 2 === 0 ? R : R * (ratio || 0.45);
      p.push([R + r * Math.cos(a), R + r * Math.sin(a)]);
    }
    return p;
  }

  function heartPts(w, h) {
    const p = [];
    const N = 72;
    for (let i = 0; i < N; i++) {
      const t = i / N * 2 * Math.PI;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      p.push([x, y]);
    }
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const q of p) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
    const sx = w / (x1 - x0), sy = h / (y1 - y0);
    // y is up in the formula: flip so the point faces down in cut layout
    return p.map(q => [(q[0] - x0) * sx, (y1 - q[1]) * sy]);
  }

  types.star = {
    label: 'بوكس نجمة (طبقات)',
    faces: ['top'],
    ui: { wall: true },
    build(o) { return layeredPanels(o, starPts(Math.min(o.L, o.W) / 2, 5, 0.45), o.wall); },
    assemble(o) { return layeredAssemble(o, starPts(Math.min(o.L, o.W) / 2, 5, 0.45)); }
  };

  types.hex = {
    label: 'بوكس مسدس (طبقات)',
    faces: ['top'],
    ui: { wall: true },
    build(o) { const R = Math.min(o.L, o.W) / 2; return layeredPanels(o, polygonPoints(6, R, R, R, -90), o.wall); },
    assemble(o) { const R = Math.min(o.L, o.W) / 2; return layeredAssemble(o, polygonPoints(6, R, R, R, -90)); }
  };

  types.heart = {
    label: 'بوكس قلب (طبقات)',
    faces: ['top'],
    ui: { wall: true },
    build(o) { return layeredPanels(o, heartPts(o.L, o.W), o.wall); },
    assemble(o) { return layeredAssemble(o, heartPts(o.L, o.W)); }
  };

  types.round = {
    label: 'بوكس دائري (طبقات)',
    faces: ['top'],
    ui: { wall: true },
    build(o) { const R = Math.min(o.L, o.W) / 2; return layeredPanels(o, polygonPoints(64, R, R, R, 0), o.wall); },
    assemble(o) { const R = Math.min(o.L, o.W) / 2; return layeredAssemble(o, polygonPoints(64, R, R, R, 0)); }
  };

  // ---------- pyramid ----------
  types.pyramid = {
    label: 'بوكس هرم',
    faces: ['p1', 'p2', 'p3', 'p4', 'base'],
    build(o) {
      const g = G(), t = o.t, kerf = o.kerf, L = o.L, W = o.W, Hp = o.H;
      const panels = [{ key: 'base', name: 'القاعدة', w: L, h: W, loops: [g.panel(L, W, ['female', 'female', 'female', 'female'], t, kerf)], slots: [] }];
      const hsF = Math.hypot(Hp, W / 2), hsS = Math.hypot(Hp, L / 2);
      const defs = [['p1', 'وجه أمامي', L, hsF], ['p2', 'وجه خلفي', L, hsF], ['p3', 'وجه شمال', W, hsS], ['p4', 'وجه يمين', W, hsS]];
      for (const [key, name, len, hs] of defs) {
        const base = g.edge(len, 'male', t, kerf);
        const pts = base.map(p => [p[0], p[1]]);
        pts.push([len / 2, -hs]);
        panels.push({ key, name, w: len, h: hs, loops: [g.clean(pts)], slots: [] });
      }
      return panels;
    },
    assemble(o) {
      const t = o.t, L = o.L, W = o.W, Hp = o.H;
      const C = [L / 2, W / 2, t + Hp / 2];
      const mk = (key, name, O, U, V, thick) => {
        let d = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
        const n = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map(v => v / n);
        const toC = [C[0] - O[0], C[1] - O[1], C[2] - O[2]];
        if (d[0] * toC[0] + d[1] * toC[1] + d[2] * toC[2] < 0) d = d.map(v => -v);
        const vl = Math.hypot(V[0], V[1], V[2]) || 1;
        return { key, name, O, U, V: V.map(v => v / vl), dir: d, thick };
      };
      const hsF = Math.hypot(Hp, W / 2), hsS = Math.hypot(Hp, L / 2);
      const P = [{ key: 'base', name: 'القاعدة', pts: rectPts(L, W), O: [0, 0, 0], U: [1, 0, 0], V: [0, 1, 0], dir: [0, 0, 1], thick: t }];
      const tri = (len, hs) => [[0, 0], [len, 0], [len / 2, hs]];
      P.push(Object.assign(mk('p1', 'أمامي', [0, 0, t], [1, 0, 0], [0, W / 2, Hp], t), { pts: tri(L, hsF), textSign: -1 }));
      P.push(Object.assign(mk('p2', 'خلفي', [L, W, t], [-1, 0, 0], [0, -W / 2, Hp], t), { pts: tri(L, hsF), textSign: -1 }));
      P.push(Object.assign(mk('p3', 'شمال', [0, W, t], [0, -1, 0], [L / 2, 0, Hp], t), { pts: tri(W, hsS), textSign: -1 }));
      P.push(Object.assign(mk('p4', 'يمين', [L, 0, t], [0, 1, 0], [-L / 2, 0, Hp], t), { pts: tri(W, hsS), textSign: -1 }));
      return P;
    }
  };

  // ---------- compartment tray: open box + half-lap dividers in both directions ----------
  function trayDividers(o) {
    const t = o.t, k = o.kerf || 0, L = o.L, W = o.W, H = o.H;
    const nA = Math.max(0, Math.min(8, Math.round(o.dividersW != null ? o.dividersW : 1)));   // run along L, spaced across W
    const nB = Math.max(0, Math.min(8, Math.round(o.dividers != null ? o.dividers : 2)));     // run along W, spaced across L
    const hi = Math.max(6, H - t), lenA = L - 2 * t, lenB = W - 2 * t, sw = Math.max(0.5, t - k);
    const xs = [], ys = [];
    for (let i = 1; i <= nB; i++) xs.push(L * i / (nB + 1) - t);        // centers in A's frame
    for (let j = 1; j <= nA; j++) ys.push(W * j / (nA + 1) - t);        // centers in B's frame
    const A = [], B = [];
    for (let j = 0; j < nA; j++) {
      const pts = [[0, 0], [lenA, 0], [lenA, hi]];
      for (const c of xs.slice().reverse()) pts.push([c + sw / 2, hi], [c + sw / 2, hi / 2], [c - sw / 2, hi / 2], [c - sw / 2, hi]);
      pts.push([0, hi]);
      A.push({ key: 'divA' + (j + 1), name: 'فاصل طولي ' + (j + 1), w: lenA, h: hi, loops: [pts], slots: [] });
    }
    for (let i = 0; i < nB; i++) {
      const pts = [[0, 0]];
      for (const c of ys) pts.push([c - sw / 2, 0], [c - sw / 2, hi / 2], [c + sw / 2, hi / 2], [c + sw / 2, 0]);
      pts.push([lenB, 0], [lenB, hi], [0, hi]);
      B.push({ key: 'divB' + (i + 1), name: 'فاصل عرضي ' + (i + 1), w: lenB, h: hi, loops: [pts], slots: [] });
    }
    return { A, B, xs, ys, hi, nA, nB };
  }
  types.tray = {
    label: 'صينية بفواصل (كومبارتمنت)',
    faces: ['front', 'back', 'left', 'right', 'bottom'],
    ui: { dividers: true, dividersW: true },
    build(o) { const d = trayDividers(o); return wallSet(o.L, o.W, o.H, o.t, o.kerf, false).concat(d.A, d.B); },
    assemble(o) {
      const d = trayDividers(o), t = o.t, P = bodyParts(o, false);
      for (let j = 0; j < d.nA; j++) P.push({ key: 'divA' + (j + 1), name: 'فاصل', pts: rectPts(o.L - 2 * t, d.hi), O: [t, o.W * (j + 1) / (d.nA + 1) - t / 2, t + d.hi], U: [1, 0, 0], V: [0, 0, -1], dir: [0, 1, 0], thick: t });
      for (let i = 0; i < d.nB; i++) P.push({ key: 'divB' + (i + 1), name: 'فاصل', pts: rectPts(o.W - 2 * t, d.hi), O: [o.L * (i + 1) / (d.nB + 1) - t / 2, t, t + d.hi], U: [0, 1, 0], V: [0, 0, -1], dir: [1, 0, 0], thick: t });
      return P;
    }
  };

  // apply manual tab settings before every build
  for (const k in types) {
    const orig = types[k].build;
    types[k].build = function (o) {
      const g = G();
      if (g.setTab) g.setTab(o.tabW, o.tabN);
      return orig.call(this, o);
    };
  }

  window.BoxTypes = types;
  window.BoxTypes._layered = layeredPanels;
})();
