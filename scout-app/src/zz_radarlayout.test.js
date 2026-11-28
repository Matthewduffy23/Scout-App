/* Dev-only self-test for radarRowsSvg's wrapLabels label-placement algorithm —
   NOT shipped UI, just a geometry check. Asserts, for 6/7/8/9 metrics at the
   panel and export sizes this app actually uses:
     - no label rectangle intersects the radar's own circle (radius R)
     - no two label rectangles intersect each other
     - every label rectangle stays inside the canvas
   Run with: npx react-scripts test zz_radarlayout --watchAll=false */
import { layoutRadarLabels } from './TeamReport';

const LABEL_POOL = [
  'Distance covered', 'Running distance', 'High-speed running', 'Sprint distance',
  'High-intensity distance', 'High intensity %', 'Sprints', 'Top speed', 'Acceleration',
];

const SIZES = [
  { name: 'panel', w: 420, h: 290, radius: 100, labelGap: 10, fontSize: 13.5 },
  { name: 'export', w: 968, h: 840, radius: 330, labelGap: 18, fontSize: 22 },
];

function rectsOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}
function circleHitsRect(cx, cy, radius, rect) {
  const nx = Math.max(rect.left, Math.min(cx, rect.right));
  const ny = Math.max(rect.top, Math.min(cy, rect.bottom));
  const dx = cx - nx, dy = cy - ny;
  return (dx * dx + dy * dy) < radius * radius;
}

describe('radarRowsSvg wrapLabels placement', () => {
  for (const size of SIZES) {
    for (const N of [6, 7, 8, 9]) {
      test(`${size.name} size, N=${N}: no overlaps, nothing clipped`, () => {
        const labels = LABEL_POOL.slice(0, N);
        const cx = size.w / 2, cy = size.h / 2;
        const angles = Array.from({ length: N }, (_, i) => (2 * Math.PI * i) / N).reverse();
        const shift = (75 * Math.PI / 180) - angles[0];
        const rot = angles.map(a => ((a + shift) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI));

        const { R, blocks } = layoutRadarLabels({
          w: size.w, h: size.h, cx, cy, rot, labels,
          initialR: size.radius, labelGap: size.labelGap, fontSize: size.fontSize, wrapChars: 12,
        });

        expect(blocks).toHaveLength(N);

        // 1. No label rectangle intersects the radar's own circle (radius R).
        for (const b of blocks) {
          expect(circleHitsRect(cx, cy, R, b.rect)).toBe(false);
        }

        // 2. No two labels intersect.
        for (let i = 0; i < blocks.length; i++) {
          for (let j = i + 1; j < blocks.length; j++) {
            expect(rectsOverlap(blocks[i].rect, blocks[j].rect)).toBe(false);
          }
        }

        // 3. Every block stays inside the canvas.
        for (const b of blocks) {
          expect(b.rect.left).toBeGreaterThanOrEqual(0);
          expect(b.rect.top).toBeGreaterThanOrEqual(0);
          expect(b.rect.right).toBeLessThanOrEqual(size.w);
          expect(b.rect.bottom).toBeLessThanOrEqual(size.h);
        }
      });
    }
  }
});
