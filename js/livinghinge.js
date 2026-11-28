/* livinghinge.js - living hinge (مفصلة حية) cut pattern. Global: LivingHinge
   Bend axis = vertical. Returns lines: [[[x1,y1],[x2,y2]]..] (open) */
(function () {
  const LH = {};
  // w,h: area. slot: slot length along axis. link: solid gap between slots in a column.
  // pitchX: column spacing. pitchY = slot+link implied. offset rows alternate.
  LH.generate = function (o) {
    const w = o.w, h = o.h;
    const slot = Math.max(5, o.slot || 30);
    const link = Math.max(1, o.link || 3);
    const pitchX = Math.max(2, o.pitchX || 6);
    const lines = [];
    const cols = Math.max(1, Math.floor(w / pitchX));
    const xStart = (w - (cols - 1) * pitchX) / 2;
    for (let c = 0; c < cols; c++) {
      const x = xStart + c * pitchX;
      const offset = c % 2 === 1 ? (slot + link) / 2 : 0;
      let y = offset;
      if (y > 0 && y + slot > h) y = 0; // keep inside
      while (y + slot <= h + 1e-9) {
        lines.push([[x, y], [x, Math.min(y + slot, h)]]);
        y += slot + link;
      }
    }
    return lines;
  };
  window.LivingHinge = LH;
})();
