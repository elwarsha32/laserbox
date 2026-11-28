/* boxes.js - box type builders. Global: BoxTypes
   Each build(opts) returns panels: [{key, name, w, h, loops:[[pts] cut outlines], slots:[[pts] inner cuts]}]
   opts: {L, W, H, t, kerf, lidDepth, gap} (mm). L=طول W=عرض H=ارتفاع, outer dims. */
(function () {
  const G = () => window.BoxGeo;

  // Standard 6-face scheme:
  // bottom/top: male all sides. front/back (LxH): top,bottom female; left,right male.
  // left/right sides (WxH): top,bottom female; left,right female.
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

  const types = {};

  types.closed = {
    label: 'صندوق مغلق (6 أوجه)',
    faces: ['top', 'bottom', 'front', 'back', 'left', 'right'],
    build(o) { return wallSet(o.L, o.W, o.H, o.t, o.kerf, true); }
  };

  types.open = {
    label: 'صندوق مفتوح من فوق (5 أوجه)',
    faces: ['bottom', 'front', 'back', 'left', 'right'],
    build(o) { return wallSet(o.L, o.W, o.H, o.t, o.kerf, false); }
  };

  types.lid = {
    label: 'صندوق بغطاء منفصل',
    faces: ['lidTop', 'front', 'back', 'left', 'right', 'bottom'],
    build(o) {
      const g = G();
      const c = 0.5; // lid clearance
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
    }
  };

  types.slide = {
    label: 'صندوق بغطاء منزلق',
    faces: ['lidSlide', 'front', 'back', 'left', 'right', 'bottom'],
    build(o) {
      const g = G();
      const gap = o.gap != null ? o.gap : 0.5;
      const s = o.t + gap; // ledge depth
      const panels = [];
      panels.push({ key: 'bottom', name: 'القاع', w: o.L, h: o.W, loops: [g.panel(o.L, o.W, ['male', 'male', 'male', 'male'], o.t, o.kerf)], slots: [] });
      panels.push({ key: 'front', name: 'أمامي', w: o.L, h: o.H, loops: [g.panel(o.L, o.H, ['flat', 'male', 'female', 'male'], o.t, o.kerf)], slots: [] });
      panels.push({ key: 'back', name: 'خلفي (منخفض)', w: o.L, h: o.H - s, loops: [g.panel(o.L, o.H - s, ['flat', 'male', 'female', 'male'], o.t, o.kerf)], slots: [] });
      // stepped side walls: x 0=front .. W=back ; full height for x<t, ledge H-s after
      for (const [key, name, mirror] of [['left', 'شمال', false], ['right', 'يمين', true]]) {
        const t = o.t, W = o.W, H = o.H, kerf = o.kerf;
        const bottom = g.edge(W, 'female', t, kerf);               // x 0->W along y=0 (outward=down)
        const backE = g.edge(H - s, 'female', t, kerf);            // at x=W, y 0->H-s (outward=+x)
        const frontE = g.edge(H, 'female', t, kerf);               // at x=0, y H->0 (outward=-x)
        const pts = [];
        for (const p of bottom) pts.push([p[0], -p[1]]);
        for (let i = 1; i < backE.length; i++) pts.push([W + backE[i][1], backE[i][0]]);
        pts.push([t, H - s], [t, H]);
        // top edge front part: flat from (t,H) to (0,H)
        pts.push([0, H]);
        for (let i = 1; i < frontE.length; i++) pts.push([-frontE[i][1], H - frontE[i][0]]);
        const fin = mirror ? pts.map(p => [o.L - (o.L - p[0]), p[1]]) : pts; // no-op; both sides identical shape
        panels.push({ key, name, w: W, h: H, loops: [fin], slots: [] });
      }
      // lid: rect (L-2t-play) x (W-t) with finger notch on back edge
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
    }
  };

  window.BoxTypes = types;
})();
