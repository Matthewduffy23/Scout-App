// RoleSplitRadar.js — 1:1 port of CLUB-ALL-IN/app.py's `_rr_split_polar_fig`
// (Role Requirements & Team Style section): a left half-circle of wedges and
// a right half-circle of wedges sharing one centre, dotted percentile rings,
// a bold vertical divider, grey "track" wedges behind the coloured value
// wedges. Returns a plain SVG string, same convention as TeamReport.js's
// `radarRowsSvg`, so callers embed it the same way every other export page
// here embeds its charts (one big innerHTML string).
//
// The approved mock_target_role.png mockup mirrors the source's left/right
// assignment — role demand on the left in pink, team style on the right in
// blue, vs. team-left/role-right in the Streamlit source. Per the mockup,
// wedge colour is a constant per-side hue (blue for team, pink for role)
// whose intensity rises with percentile — NOT the Performance radar's
// red->green ramp, which would mix hues the split chart never shows.
const TEAM_TRACK = '#2b3646';
const ROLE_TRACK = '#362b46';
const TEAM_HUE = [59, 130, 246]; // #3b82f6
const ROLE_HUE = [255, 102, 196]; // #ff66c4
function intensity([r, g, b], pct) {
  const a = 0.32 + (Math.max(0, Math.min(100, pct)) / 100) * 0.68;
  return `rgba(${r},${g},${b},${a.toFixed(2)})`;
}

// teamRows/roleRows: [label, pct][] — teamRows laid left->right TOP->BOTTOM
// on the right half (team style), roleRows laid BOTTOM->TOP on the left half
// (role demand), matching the approved mockup exactly (see planpages notes).
export function splitRoleRadarSvg(w, h, teamRows, roleRows, opts = {}) {
  const { labelFontSize = 11 } = opts;
  const cx = w / 2, cy = h / 2;
  const R = Math.min(w, h) * 0.30;
  const innerR = R * 0.05;
  const labelR = R * 1.15;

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
  const stepTeam = 180 / Math.max(nTeam, 1), stepRole = 180 / Math.max(nRole, 1);
  const teamWedges = teamRows.map(([label, pct], i) => {
    const centre = stepTeam / 2 + i * stepTeam;
    return { label, pct, centre, start: centre - stepTeam / 2, end: centre + stepTeam / 2, track: TEAM_TRACK, hue: TEAM_HUE };
  });
  const roleWedges = roleRows.map(([label, pct], i) => {
    const centre = 180 + stepRole / 2 + i * stepRole;
    return { label, pct, centre, start: centre - stepRole / 2, end: centre + stepRole / 2, track: ROLE_TRACK, hue: ROLE_HUE };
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
    svg += `<path d="${sectorPath(wd.start, wd.end, r)}" fill="${intensity(wd.hue, val)}" stroke="#ffffff" stroke-width="1.2"/>`;
  });
  // central divider (top/bottom axis)
  const [dx1, dy1] = pt(0, R), [dx2, dy2] = pt(180, R);
  svg += `<line x1="${dx1.toFixed(1)}" y1="${dy1.toFixed(1)}" x2="${dx2.toFixed(1)}" y2="${dy2.toFixed(1)}" stroke="#ffffff" stroke-opacity="0.5" stroke-width="3"/>`;
  // value labels
  wedges.forEach(wd => {
    const val = Math.max(0, Math.min(100, wd.pct));
    if (val <= 8) return;
    const r = innerR + ((R - innerR) * Math.max(val - 10, val * 0.55)) / 100;
    const [x, y] = pt(wd.centre, r);
    svg += `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-family="Montserrat,sans-serif"
             font-size="13.5" font-weight="800" fill="#ffffff">${Math.round(val)}</text>`;
  });
  // label ring
  wedges.forEach(wd => {
    const [x, y] = pt(wd.centre, labelR);
    svg += `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${anchorFor(wd.centre)}" font-family="Montserrat,sans-serif"
             font-size="${labelFontSize}" font-weight="700" letter-spacing="0.3" fill="#aab2c8">${wd.label}</text>`;
  });
  svg += `<circle cx="${cx}" cy="${cy}" r="${innerR.toFixed(1)}" fill="#000000"/>`;

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"
           style="position:absolute;left:0;top:0;overflow:visible;">${svg}</svg>`;
}

export function splitRadarLegendHtml() {
  return `<div style="display:flex;justify-content:space-between;font-family:'Montserrat',sans-serif;font-weight:800;font-size:15px;letter-spacing:0.5px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="width:11px;height:11px;border-radius:50%;background:#3b82f6;display:inline-block;"></span>
        <span style="color:#3b82f6;">TEAM STYLE</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="color:#ff66c4;">ROLE DEMAND</span>
        <span style="width:11px;height:11px;border-radius:50%;background:#ff66c4;display:inline-block;"></span>
      </div>
    </div>`;
}
