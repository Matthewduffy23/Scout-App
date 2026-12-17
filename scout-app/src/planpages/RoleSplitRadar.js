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
// labelFontSize/valueFontSize floor at 18/20 per this app's slide-size
// minimums (nothing on a 1920x1080 export reads smaller) — callers must
// budget enough margin around the radar for labels at this size to clear
// the canvas edge (see TargetRolePage.js's rightW/radarSize math).
export function splitRoleRadarSvg(w, h, teamRows, roleRows, opts = {}) {
  const { labelFontSize = 18, valueFontSize = 20 } = opts;
  const cx = w / 2, cy = h / 2;
  const R = Math.min(w, h) * 0.30;
  const innerR = R * 0.05;
  const labelR = R * 1.2;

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
  const anchorFor = (deg) => {
    const norm = ((deg % 360) + 360) % 360;
    const s = Math.sin((norm * Math.PI) / 180);
    if (Math.abs(s) < 0.12) return 'middle';
    return s > 0 ? 'start' : 'end';
  };

  const nTeam = teamRows.length, nRole = roleRows.length;
  // Left half (180°-360°, i.e. the sweep from bottom back up to top going
  // left) is TEAM style; right half (0°-180°, top down to bottom going
  // right) is ROLE demand — the source's own left/right assignment.
  const stepTeam = 180 / Math.max(nTeam, 1), stepRole = 180 / Math.max(nRole, 1);
  const teamWedges = teamRows.map(([label, pct], i) => {
    const centre = 180 + stepTeam / 2 + i * stepTeam;
    return { label, pct, centre, start: centre - stepTeam / 2, end: centre + stepTeam / 2, track: TEAM_TRACK };
  });
  const roleWedges = roleRows.map(([label, pct], i) => {
    const centre = stepRole / 2 + i * stepRole;
    return { label, pct, centre, start: centre - stepRole / 2, end: centre + stepRole / 2, track: ROLE_TRACK };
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
  // central divider (top/bottom axis) — deliberately bold/solid so the two
  // halves (TEAM STYLE left, ROLE DEMAND right) read as clearly split, not
  // just another percentile ring.
  const [dx1, dy1] = pt(0, R * 1.08), [dx2, dy2] = pt(180, R * 1.08);
  svg += `<line x1="${dx1.toFixed(1)}" y1="${dy1.toFixed(1)}" x2="${dx2.toFixed(1)}" y2="${dy2.toFixed(1)}" stroke="#ffffff" stroke-opacity="0.9" stroke-width="4"/>`;
  // value labels — bold, in a small rounded "chip" at the slice tip, same
  // idea as the Streamlit pizza chart's own value callouts (TeamPerformance
  // uses the same device for its own radar).
  wedges.forEach(wd => {
    const val = Math.max(0, Math.min(100, wd.pct));
    if (val <= 8) return;
    const r = innerR + ((R - innerR) * Math.max(val - 10, val * 0.55)) / 100;
    const [x, y] = pt(wd.centre, r);
    const txt = String(Math.round(val));
    const chipW = Math.max(24, 11 * txt.length + 12);
    svg += `<rect x="${(x - chipW / 2).toFixed(1)}" y="${(y - 14).toFixed(1)}" width="${chipW}" height="26" rx="6"
             fill="#07090f" fill-opacity="0.55"/>
             <text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" font-family="Montserrat,sans-serif"
             font-size="${valueFontSize}" font-weight="800" fill="#ffffff">${txt}</text>`;
  });
  // label ring
  wedges.forEach(wd => {
    const [x, y] = pt(wd.centre, labelR);
    svg += `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="${anchorFor(wd.centre)}" font-family="Montserrat,sans-serif"
             font-size="${labelFontSize}" font-weight="700" letter-spacing="0.3" fill="#c3cadd">${wd.label}</text>`;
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
