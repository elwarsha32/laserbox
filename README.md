# مولّد البوكسات — Laser Box Generator

Static PWA (no backend). Open `index.html` via any static host (GitHub Pages etc.).

## Features
- 4 box types (closed / open / separate lid / sliding lid) with finger joints + kerf compensation
- Name engraving (Arabic shaping via HarfBuzz, fonts: Amiri + Cairo), size + face selection
- Living hinge generator
- Sheet nesting for rectangles + lettering (rotation, spacing, margin, multi-sheet)
- SVG + DXF (AC1015, layers CUT/ENGRAVE) export, mm units
- Presets in localStorage; offline via service worker

## Dev
All logic in js/*.js as browser globals; modules load via <script> tags (no bundler).
Node-testable: modules attach to `window`.
