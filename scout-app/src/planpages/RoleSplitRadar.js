// RoleSplitRadar.js — 1:1 port of CLUB-ALL-IN/app.py's `_rr_split_polar_fig`
// (Role Requirements & Team Style section): a left half-circle of wedges and
// a right half-circle of wedges sharing one centre, dotted percentile rings,
// a bold vertical divider, grey "track" wedges behind the coloured value
// wedges. Returns a plain SVG string, same convention as TeamReport.js's
// `radarRowsSvg`, so callers embed it the same way every other export page
// here embeds its charts (one big innerHTML string).
//
// Matches the Streamlit source exactly: team style on the left half, role
// demand on the right half, and every wedge coloured by the same red->green
// percentile ramp as every other radar in this app (TeamReport.js's
// radarColor) — not a per-side hue. The two halves are told apart by their
// position (left/right) and the "TEAM STYLE"/"ROLE DEMAND" headings the
// caller places above them (see splitRadarLegendHtml for the colour key).
import { radarColor } from '../TeamReport';

const TEAM_TRACK = '#2b3646';
const ROLE_TRACK = '#362b46';

// teamRows/roleRows: [label, pct][] — teamRows laid left half TOP->BOTTOM,
// roleRows laid right half TOP->BOTTOM (the source's own layout).
// labelFontSize floors at 18 per this app's slide-size minimum (nothing on
// a 1920x1080 export reads smaller) — callers must budget enough margin
// around the radar for labels at this size to clear the canvas edge (see
// TargetRolePage.js's rightW/radarSize math). No numbers are drawn on the
// chart itself — percentile reads purely from wedge length/colour, same as
// every other "clean" radar in this app.
export function splitRoleRadarSvg(w, h, teamRows, roleRows, opts = {}) {
  // sizeScale grows just the dial (R and innerR with it) without touching
  // w/h — the outer box a caller positions on the page (and so the
  // legend/caption placed under it) stays exactly where it was; only the
  // dial itself reads bigger. w/h already carry generous slack beyond
  // R+18 (the label radius) for the wrapped label text, so this has room
  // to grow into.
  const { labelFontSize = 18, sizeScale = 1 } = opts;
  const cx = w / 2, cy = h / 2;
  const R = Math.min(w, h) * 0.30 * sizeScale;
  const innerR = R * 0.05;

  const pt = (deg, r) => {
    const rad = (deg * Math.PI) / 180;
    return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
  };
  const sectorPath = (startDeg, endDeg, rOuter) => {
    const [x1, y1] = pt(startDeg, rOuter), [x2, y2] = pt(endDeg, rOuter);
    const [x3, y3] = pt(endDeg, innerR), [x4, y4] = pt(startDeg, innerR);
    const large = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rOuter.toFixed(1)} ${rOuter.toFixed(1)} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}
            L ${x3.toFixed(1)} ${y3.toFixed(1)} A ${innerR.toFixed(1)} ${innerR.toFixed(1)} 0 ${large} 0 ${x4.toFixed(1)} ${y4.toFixed(1)} Z`;
  };

  const nTeam = teamRows.length, nRole = roleRows.length;
  // Left half (180°-360°, i.e. the sweep from bottom back up to top going
  // left) is TEAM style; right half (0°-180°, top down to bottom going
  // right) is ROLE demand — the source's own left/right assignment.
  const stepTeam = 180 / Math.max(nTeam, 1), stepRole = 180 / Math.max(nRole, 1);
  // The first and last wedge of each half sit right against the vertical
  // divider at the top and bottom — those 4 (nearDivider below) get a small
  // extra push outward (see the label loop) since the plain centre-angle
  // point otherwise crosses over the dial and the divider line.
  const teamWedges = teamRows.map(([label, pct], i) => {
    const centre = 180 + stepTeam / 2 + i * stepTeam;
    return { label, pct, centre, start: centre - stepTeam / 2, end: centre + stepTeam / 2, track: TEAM_TRACK, side: 'team', nearDivider: i === 0 || i === nTeam - 1 };
  });
  const roleWedges = roleRows.map(([label, pct], i) => {
    const centre = stepRole / 2 + i * stepRole;
    return { label, pct, centre, start: centre - stepRole / 2, end: centre + stepRole / 2, track: ROLE_TRACK, side: 'role', nearDivider: i === 0 || i === nRole - 1 };
  });
  const wedges = [...teamWedges, ...roleWedges];

  let svg = '';
  // dotted percentile rings (25/75 faint, 50 emphasised)
  [25, 50, 75].forEach(rp => {
    const r = innerR + ((R - innerR) * rp) / 100;
    svg += `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="#ffffff"
             stroke-opacity="${rp === 50 ? 0.22 : 0.09}" stroke-width="${rp === 50 ? 1.6 : 1}"
             ${rp === 50 ? '' : 'stroke-dasharray="2 4"'}/>`;
  });
  // track wedges (grey background slices)
  wedges.forEach(wd => { svg += `<path d="${sectorPath(wd.start, wd.end, R)}" fill="${wd.track}" opacity="0.78"/>`; });
  // value wedges
  wedges.forEach(wd => {
    const val = Math.max(0, Math.min(100, wd.pct));
    const r = innerR + ((R - innerR) * val) / 100;
    svg += `<path d="${sectorPath(wd.start, wd.end, r)}" fill="${radarColor(val)}" stroke="#ffffff" stroke-width="1.2"/>`;
  });
  // Per-slice divider lines — every wedge boundary, drawn innerR->R so it
  // continues through the empty/track part of the slice too, not just the
  // filled value wedge. Separates each slice cleanly instead of relying on
  // adjacent track wedges (which can share the same background colour) to
  // read as distinct. ~2px dark, matching the visible gap between slices on
  // the Team Performance radar (TeamReport.js's radarRowsSvg).
  const boundaries = new Set();
  wedges.forEach(wd => { boundaries.add(((wd.start % 360) + 360) % 360); boundaries.add(((wd.end % 360) + 360) % 360); });
  boundaries.forEach(deg => {
    const [x1, y1] = pt(deg, innerR), [x2, y2] = pt(deg, R);
    svg += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#000000" stroke-opacity="0.6" stroke-width="2"/>`;
  });
  // central divider (top/bottom axis) — deliberately bold/solid, drawn after
  // the per-slice dividers so it stays the dominant line between the two
  // halves (TEAM STYLE left, ROLE DEMAND right), not just another spoke.
  const [dx1, dy1] = pt(0, R * 1.08), [dx2, dy2] = pt(180, R * 1.08);
  svg += `<line x1="${dx1.toFixed(1)}" y1="${dy1.toFixed(1)}" x2="${dx2.toFixed(1)}" y2="${dy2.toFixed(1)}" stroke="#ffffff" stroke-opacity="0.9" stroke-width="4"/>`;
  // label ring — long labels (full metric names) wrap onto a 2nd line near
  // a word boundary so dense wedge counts don't overlap their neighbours
  // despite each sitting right on its own slice's centre angle.
  const wrapLabel = (s, maxChars = 14) => {
    if (s.length <= maxChars) return [s];
    const mid = Math.floor(s.length / 2);
    let idx = -1, best = Infinity;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === ' ') { const d = Math.abs(i - mid); if (d < best) { best = d; idx = i; } }
    }
    return idx === -1 ? [s] : [s.slice(0, idx), s.slice(idx + 1)];
  };
  // One placement rule for every label: point = slice centre angle, radius
  // = outerR (R) + 18px; horizontal anchor and vertical alignment both fall
  // purely out of that point's position (sin/cos of the centre angle). The
  // one explicit exception is the 4 labels nearest the vertical divider
  // (the first/last wedge of each half, flagged nearDivider above) — at the
  // plain radius their text crosses over the dial and the divider line, so
  // those 4 ONLY get pushed +12px further out along the same angle, then
  // +10px more horizontally away from the divider (team labels left, role
  // labels right). Nothing else about their placement, and no other
  // label's placement at all, changes.
  wedges.forEach(wd => {
    const rad = (wd.centre * Math.PI) / 180;
    const sinT = Math.sin(rad), cosT = Math.cos(rad);
    let [x, y] = pt(wd.centre, R + 18 + (wd.nearDivider ? 12 : 0));
    if (wd.nearDivider) x += wd.side === 'team' ? -10 : 10;
    const anchor = Math.abs(sinT) < 0.35 ? 'middle' : (sinT > 0 ? 'start' : 'end');
    const vAlign = cosT > 0.35 ? 'above' : (cosT < -0.35 ? 'below' : 'middle');
    const lines = wrapLabel(String(wd.label));
    const lineH = labelFontSize * 1.05;
    let startY;
    if (vAlign === 'above') {
      // Baseline sits at the point — text reads upward from it.
      startY = y - (lines.length - 1) * lineH;
    } else if (vAlign === 'below') {
      // Hanging from the point — text reads downward from it.
      startY = y + labelFontSize * 0.8;
    } else {
      // Vertically centred on the point.
      startY = y + labelFontSize * 0.35 - ((lines.length - 1) * lineH) / 2;
    }
    const tspans = lines.map((ln, li) => `<tspan x="${x.toFixed(1)}" dy="${li === 0 ? 0 : lineH}">${ln}</tspan>`).join('');
    svg += `<text x="${x.toFixed(1)}" y="${startY.toFixed(1)}" text-anchor="${anchor}" font-family="Montserrat,sans-serif"
             font-size="${labelFontSize}" font-weight="700" letter-spacing="0.3" fill="#c3cadd">${tspans}</text>`;
  });
  svg += `<circle cx="${cx}" cy="${cy}" r="${innerR.toFixed(1)}" fill="#000000"/>`;

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"
           style="position:absolute;left:0;top:0;overflow:visible;">${svg}</svg>`;
}

// Compact percentile colour key (Top 25% / Average / Bottom 25%) — the
// "TEAM STYLE"/"ROLE DEMAND" headings themselves are plain HTML the caller
// places directly above each half (so their size/position can share the
// page's own type scale), not part of this legend.
export function splitRadarLegendHtml() {
  const chip = (label, pct) => `<div style="display:flex;align-items:center;gap:8px;">
      <span style="width:14px;height:14px;border-radius:4px;background:${radarColor(pct)};display:inline-block;"></span>
      <span style="color:#aab2c8;font-size:16px;font-weight:600;">${label}</span></div>`;
  return `<div style="display:flex;gap:26px;align-items:center;justify-content:center;font-family:'Montserrat',sans-serif;">
      ${chip('Top 25%', 87.5)}${chip('Average', 50)}${chip('Bottom 25%', 12.5)}
    </div>`;
}
