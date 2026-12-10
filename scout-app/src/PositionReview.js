// PositionReview.js — "Position Review" plan page (Item 2): one page per
// position group (GK/CB/FB/CM/AM-W/ST). Same export convention as every
// other tool here (sidebar editor, PNG-only preview).
//
// Reachable from Team Index (a club already selected) and from Custom
// Scatter (a sibling full-screen mode) exactly like ExecutiveSummary.js —
// `initialTeam` set in the former, null in the latter where ClubPickerInput
// picks one.
//
// 2026-12-10 tidy-up pass (on top of the full redesign from earlier the same
// day): no strikethrough anywhere, 2-line notes, score hidden by default
// with a league-rank alternative, a 7-status vocab with editable labels,
// per-player tag chips (+ an auto "Covers" tag for cross-position adds),
// an editable right-panel heading (Summer/January/6-12 Month View), richer
// target-profile bullets (name + age/fee + importance chip), and "Next
// season" renamed to "<season> DEPTH (PLANNED)" with a role tag per entry
// and a visibility toggle. Shares its header with ExecutiveSummary.js and
// KeyTargetsBoard.js now (recruitmentShared.js's pageHeaderHtml).
import React, { useState, useMemo, useEffect } from 'react';
import { leagueFlag, leagueLogo, MONTSERRAT_EMBED_CSS, teamCrest } from './cardAssets';
import { photoUrl } from './photoName';
import { useIsMobile, deliverPng, extractClubColors } from './utils';
import {
  preloadImages, setSharedImageMap, UI, esc, playerKey, foldIncludes,
  bestRole, seasonEndYear,
} from './TeamReport';
import { CANVA_W, CANVA_H, HEADER_COLOR_PRESETS, faceImage, FACE_BG, SILHOUETTE } from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { currentSquadFor } from './SquadDepth';
import {
  GROUP_ORDER, GROUP_LABELS, GROUP_TITLES, groupFor,
  STATUS_CHIPS, statusColor, resolveStatusLabel, autoStatus, positionReviewStore, mdBold,
  PRIORITY, priorityColor, TAG_CATALOG, COVERS_TAG, DEPTH_ROLES,
  pageHeaderHtml, PAGE_HEADER_H, ordinal,
} from './recruitmentShared';

const W = CANVA_W, H = CANVA_H;
const MARGIN_X = 48, MARGIN_TOP = 6, MARGIN_BOTTOM = 48;
const DISPLAY_CAP = 6;

function emptyBullet() { return { name: '', ageRange: '', budget: '', importance: null }; }
function emptyGroupState() {
  return {
    verdictHeadline: '', paragraph: '',
    targetBullets: [emptyBullet(), emptyBullet(), emptyBullet()],
    viewHeading: 'Summer View', showDepthPlan: true,
    plannedDepth: [], playerOverrides: {}, order: null,
  };
}
function emptyOverlay() {
  return {
    theme: 'dark', headerColor: null, activeGroup: 'GK',
    scoreMode: 'hidden', statusLabels: {},
    groups: Object.fromEntries(GROUP_ORDER.map(g => [g, emptyGroupState()])),
  };
}
// Migrates an older saved overlay (plain-string target bullets, plannedDepth
// entries with no role) onto the current shape without crashing — this
// tool's localStorage data predates this tidy-up pass.
function normalizeGroupState(saved) {
  const base = emptyGroupState();
  const sg = saved || {};
  const bullets = Array.isArray(sg.targetBullets) && sg.targetBullets.length
    ? sg.targetBullets.map(b => (typeof b === 'string' ? { ...emptyBullet(), name: b } : { ...emptyBullet(), ...b }))
    : base.targetBullets;
  return {
    ...base, ...sg,
    targetBullets: bullets,
    plannedDepth: Array.isArray(sg.plannedDepth) ? sg.plannedDepth.map(e => ({ role: null, ...e })) : [],
  };
}

// See ExecutiveSummary.js's identical helper for why: a club picked via
// ClubPickerInput (the Custom Scatter entry point) carries no `season`,
// which the season-aware auto-fill/contract math here needs.
function resolveTeamRow(pick, allTeams) {
  if (!pick) return null;
  if (pick.season) return pick;
  if (!allTeams || !allTeams.length) return pick;
  const rows = allTeams.filter(t => String(t.team).toLowerCase() === String(pick.team).toLowerCase() && String(t.league) === String(pick.league));
  if (!rows.length) return pick;
  const latest = rows.slice().sort((a, b) => (a.season < b.season ? -1 : 1)).pop();
  return { ...latest, crest: pick.crest };
}

// "This season, for this club" minutes — matches the one domestic/standard
// row for this season AT this club, with a lite-tier fallback (mobile data
// without allSeasonsSummary). Also returns maxMins — the data's own
// precomputed "this club's top player's minutes this season" figure, so the
// share bar is scaled against the real squad-wide top.
function minutesForClub(p, team) {
  const rows = Array.isArray(p.allSeasonsSummary) ? p.allSeasonsSummary : null;
  if (!rows) {
    const mins = p._liteCurrMins != null ? Number(p._liteCurrMins) || 0 : 0;
    return { mins, maxMins: null };
  }
  if (!team || !team.season) return { mins: 0, maxMins: null };
  const want = String(team.season);
  const alt = want.includes('-') ? String(Number(want.slice(0, 4)) + 1) : want;
  const teamLc = String(team.team || '').trim().toLowerCase();
  const hit = rows.find(r => r && (String(r.s) === want || String(r.s) === alt)
    && (!r.type || r.type === 'standard')
    && String(r.team || '').trim().toLowerCase() === teamLc);
  return hit ? { mins: Number(hit.mins) || 0, maxMins: Number(hit.maxMins) || null } : { mins: 0, maxMins: null };
}

function autoListFor(squad, team, group) {
  return squad.filter(p => groupFor(p) === group)
    .sort((a, b) => (minutesForClub(b, team).mins || 0) - (minutesForClub(a, team).mins || 0) || (b.careerScore || 0) - (a.careerScore || 0));
}
function listFor(squad, players, team, group, order) {
  if (!order) return autoListFor(squad, team, group);
  return order.map(k => players.find(p => playerKey(p) === k)).filter(Boolean);
}

// Rank of a player's careerScore among every player sharing his league +
// position group (a league-wide comparison, not just this club's squad) —
// the alternative to showing the raw score, e.g. "4th of 24 CBs". League
// strings need the same trim/period/case normalisation TeamReport.js's own
// squad-match helper uses — raw string equality misses real matches (e.g.
// "Spain 1." vs "Spain 1").
const normLeague = (l) => String(l || '').trim().replace(/\.$/, '').toLowerCase();
function leagueRankFor(p, group, team, players) {
  if (!team || !team.league) return null;
  const want = normLeague(team.league);
  const peers = (players || []).filter(x => x && normLeague(x.league) === want && groupFor(x) === group && typeof x.careerScore === 'number');
  if (!peers.length) return null;
  const sorted = peers.slice().sort((a, b) => b.careerScore - a.careerScore);
  const idx = sorted.findIndex(x => playerKey(x) === playerKey(p));
  if (idx < 0) return null;
  return { rank: idx + 1, total: sorted.length, group };
}

// Next season's label off the subject club's current season, e.g.
// "2026-27" -> "2027-28" — drives the renamed "<season> DEPTH (PLANNED)"
// section heading.
function nextSeasonLabel(team) {
  const season = team && team.season;
  if (!season) return 'NEXT SEASON';
  const s = String(season);
  const m = s.match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const startY = Number(m[1]) + 1;
    return `${startY}-${String((startY + 1) % 100).padStart(2, '0')}`;
  }
  const y = Number(s);
  return isNaN(y) ? s : String(y + 1);
}

// ─── Current Options rows (left column) ────────────────────────────────────
function minutesBarHtml(mins, maxMins, th) {
  const pct = maxMins > 0 ? Math.max(0, Math.min(100, Math.round((mins / maxMins) * 100))) : 0;
  return `<div style="display:flex;align-items:center;gap:12px;margin-top:6px;">
      <div style="flex:1;height:10px;border-radius:5px;background:${th.panelBorder};overflow:hidden;">
        <div style="width:${pct}%;height:100%;background:#38bdf8;"></div>
      </div>
      <span style="font-size:22px;font-weight:700;color:${th.textDim};flex-shrink:0;white-space:nowrap;">${mins} mins</span>
    </div>`;
}
function optionRowHtml(w, th, p, team, maxMins, override, photoOverrides, scoreMode, statusLabels, rankInfo) {
  const img = faceImage(p, photoOverrides);
  const mins = minutesForClub(p, team).mins || 0;
  const role = bestRole(p) || '—';
  const cy = Number(p.contractYear);
  const yrs = cy && team.season ? cy - seasonEndYear(team.season) : null;
  const statusKey = (override && override.status) || autoStatus(p, yrs);
  const isOut = statusKey === 'out';
  const note = (override && override.note) || '';
  const tags = (override && override.tags) || [];
  const scoreText = scoreMode === 'score'
    ? (p.careerScore != null ? `Score ${Math.round(p.careerScore)}` : null)
    : (scoreMode === 'rank' && rankInfo ? `${ordinal(rankInfo.rank)} of ${rankInfo.total} ${rankInfo.group}s` : null);
  const metaLine = [p.age != null ? `${p.age}y` : null, cy ? `Contract ${cy}` : null, role, scoreText].filter(Boolean).join(' · ');
  const tagsHtml = tags.length ? `<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
      ${tags.map(t => `<span style="padding:3px 10px;border-radius:7px;background:${th.panelBorder};color:${th.textDim};font-size:20px;font-weight:700;">${esc(t)}</span>`).join('')}
    </div>` : '';
  return `<div style="width:${w}px;border:1px solid ${th.panelBorder};border-radius:12px;
              background:${th.panelBg};box-sizing:border-box;padding:14px 18px;">
      <div style="display:flex;align-items:center;gap:16px;">
        <div style="width:90px;height:90px;border-radius:50%;flex-shrink:0;background-color:${FACE_BG};
                    background-image:url('${img || SILHOUETTE}');background-size:cover;background-position:center top;${isOut ? 'opacity:0.55;' : ''}"></div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:36px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${isOut ? 'opacity:0.6;' : ''}">${esc(p.name)}</div>
          <div style="font-size:22px;color:${th.textDim};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(metaLine)}</div>
          ${minutesBarHtml(mins, maxMins, th)}
          ${tagsHtml}
        </div>
        <div style="flex-shrink:0;">
          <span style="padding:7px 16px;border-radius:9px;background:${statusColor(statusKey)}26;
              color:${statusColor(statusKey)};border:1.5px solid ${statusColor(statusKey)};font-size:22px;font-weight:800;white-space:nowrap;">${esc(resolveStatusLabel(statusKey, statusLabels))}</span>
        </div>
      </div>
      ${note ? `<div style="margin-top:10px;font-size:22px;font-style:italic;color:${th.textFaint};line-height:1.3;
          display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(note)}</div>` : ''}
    </div>`;
}
// Flexible per-row height — base photo/meta/bar block plus extra room for
// an (optional) tag-chip row and an (optional) up-to-2-line note, so stacked
// rows never overlap regardless of which optional bits a player has.
function rowHeightFor(override) {
  let h = 148;
  if (override && override.tags && override.tags.length) h += 38;
  if (override && override.note) h += 54;
  return h;
}
function currentOptionsHtml(w, h, th, team, list, groupState, photoOverrides, overlay, players) {
  const shown = list.slice(0, DISPLAY_CAP);
  const extra = list.length - shown.length;
  const maxMins = Math.max(1, ...shown.map(p => {
    const d = minutesForClub(p, team);
    return Math.max(d.maxMins || 0, d.mins || 0);
  }));
  const headingH = 56, gap = 14;
  let y = headingH;
  const rowsHtml = shown.map(p => {
    const override = groupState.playerOverrides[playerKey(p)];
    const rankInfo = overlay.scoreMode === 'rank' ? leagueRankFor(p, groupFor(p), team, players) : null;
    const rowHtml = optionRowHtml(w, th, p, team, maxMins, override, photoOverrides, overlay.scoreMode, overlay.statusLabels, rankInfo);
    const rowH = rowHeightFor(override);
    const html = `<div style="position:absolute;left:0;top:${y}px;width:${w}px;">${rowHtml}</div>`;
    y += rowH + gap;
    return html;
  }).join('');
  const extraHtml = extra > 0 ? `<div style="position:absolute;left:4px;top:${y}px;font-size:22px;font-weight:700;color:${th.textFaint};">+${extra} others in the squad</div>` : '';
  const empty = !shown.length ? `<div style="position:absolute;left:4px;top:${headingH}px;width:${w}px;color:${th.textFaint};font-size:24px;">No players in this group.</div>` : '';
  return `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;">
      <div style="font-size:38px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;color:${th.accent};">Current options</div>
      ${rowsHtml}${empty}${extraHtml}
    </div>`;
}

// ─── Right panel ────────────────────────────────────────────────────────────
function fieldLabelHtml(th, label) {
  return `<div style="font-size:20px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${th.textFaint};">${esc(label)}</div>`;
}
function targetBulletHtml(th, b) {
  if (!b || !(b.name || '').trim()) return '';
  const pr = PRIORITY.find(x => x.key === b.importance);
  const chip = pr ? `<span style="margin-left:10px;padding:3px 12px;border-radius:7px;background:${pr.color};
      color:#1f2937;font-size:20px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;">${esc(pr.label)}</span>` : '';
  const details = [b.ageRange, b.budget].filter(Boolean).join(' · ');
  return `<div style="margin-top:14px;">
      <div style="display:flex;align-items:center;flex-wrap:wrap;">
        <span style="font-size:26px;font-weight:800;color:${th.text};">${esc(b.name)}</span>${chip}
      </div>
      ${details ? `<div style="margin-top:4px;font-size:22px;color:${th.textDim};">${esc(details)}</div>` : ''}
    </div>`;
}
function targetProfileHtml(th, bullets) {
  const rows = (bullets || []).map(b => targetBulletHtml(th, b)).filter(Boolean).join('');
  return `<div>${fieldLabelHtml(th, 'Target profile')}${rows || `<div style="font-size:22px;color:${th.textFaint};margin-top:10px;">None added.</div>`}</div>`;
}
function plannedDepthRowHtml(entry, th) {
  const roleTag = entry.role ? DEPTH_ROLES.find(r => r.key === entry.role) : null;
  const color = entry.type === 'signing' ? (priorityColor(entry.importance) || statusColor('keep')) : statusColor('keep');
  const roleHtml = roleTag ? `<span style="margin-left:10px;padding:2px 10px;border-radius:6px;background:${th.panelBorder};
      color:${th.textDim};font-size:20px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;">${esc(roleTag.label)}</span>` : '';
  return `<div style="margin-top:9px;display:flex;align-items:center;flex-wrap:wrap;">
      <span style="font-size:24px;font-weight:800;text-transform:uppercase;color:${color};">${esc(entry.name)}</span>${roleHtml}
    </div>`;
}
function monthViewHtml(w, th, groupState, team) {
  const heading = groupState.viewHeading || 'Summer View';
  const depthLabel = `${nextSeasonLabel(team)} depth (planned)`;
  return `<div style="width:${w}px;box-sizing:border-box;">
      <div style="font-size:38px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;color:${th.accent};">${esc(heading)}</div>
      ${groupState.verdictHeadline ? `<div style="margin-top:18px;font-size:34px;font-weight:800;color:${th.text};line-height:1.25;">${mdBold(groupState.verdictHeadline)}</div>` : ''}
      ${groupState.paragraph ? `<div style="margin-top:14px;font-size:24px;color:${th.textDim};line-height:1.45;">${mdBold(groupState.paragraph)}</div>` : ''}
      <div style="margin-top:22px;">${targetProfileHtml(th, groupState.targetBullets)}</div>
      ${groupState.showDepthPlan !== false ? `<div style="margin-top:22px;">
        ${fieldLabelHtml(th, depthLabel)}
        ${groupState.plannedDepth.length
          ? groupState.plannedDepth.map(e => plannedDepthRowHtml(e, th)).join('')
          : `<div style="margin-top:10px;font-size:22px;color:${th.textFaint};">None added.</div>`}
      </div>` : ''}
    </div>`;
}

export function buildPositionReviewElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, list, photoOverrides, players } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const groupState = overlay.groups[overlay.activeGroup];
  const noHeader = overlay.headerColor === 'none';
  const headerHtml = noHeader ? '' : pageHeaderHtml(team, th, overlay.headerColor, GROUP_TITLES[overlay.activeGroup]);
  const bodyTop = (noHeader ? MARGIN_TOP : PAGE_HEADER_H) + 28;
  const bodyBottom = H - MARGIN_BOTTOM;
  const bodyH = bodyBottom - bodyTop;
  const innerW = W - 2 * MARGIN_X, colGap = 32;
  const leftW = 1060, rightW = innerW - leftW - colGap;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="pr-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      <div style="position:absolute;left:${MARGIN_X}px;top:${bodyTop}px;width:${leftW}px;height:${bodyH}px;">
        ${currentOptionsHtml(leftW, bodyH, th, team, list, groupState, photoOverrides, overlay, players)}
      </div>
      <div style="position:absolute;left:${MARGIN_X + leftW + colGap}px;top:${bodyTop}px;width:${rightW}px;height:${bodyH}px;
                  border:1px solid ${th.panelBorder};border-radius:12px;background:${th.panelBg};box-sizing:border-box;padding:24px 28px;overflow:hidden;">
        ${monthViewHtml(rightW - 56, th, groupState, team)}
      </div>
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function PositionReview({ players, allTeams: allTeamsProp, initialTeam = null, onClose, onBack }) {
  const isMobile = useIsMobile();
  const [team, setTeam] = useState(initialTeam);
  const [allTeamsFetched, setAllTeamsFetched] = useState([]);
  useEffect(() => {
    if (allTeamsProp) return;
    let live = true;
    fetch('/teams_final.json').then(r => r.ok ? r.json() : []).catch(() => []).then(d => { if (live) setAllTeamsFetched(d || []); });
    return () => { live = false; };
  }, [allTeamsProp]);
  const allTeams = allTeamsProp || allTeamsFetched;
  const [overlay, setOverlay] = useState(() => emptyOverlay());
  const [photoOverrides] = useState({});
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);

  useEffect(() => {
    if (!team) return;
    const saved = positionReviewStore.load(team);
    if (!saved) { setOverlay(emptyOverlay()); return; }
    const groups = {};
    for (const g of GROUP_ORDER) groups[g] = normalizeGroupState(saved.groups && saved.groups[g]);
    setOverlay({ ...emptyOverlay(), ...saved, groups });
  }, [team && team.team, team && team.league, team && team.season]);

  useEffect(() => {
    let live = true;
    setClubColorAuto(null); setClubColorSecondary(null);
    if (team) extractClubColors(teamCrest(team.team)).then(({ primary, secondary }) => {
      if (live) { setClubColorAuto(primary); setClubColorSecondary(secondary); }
    });
    return () => { live = false; };
  }, [team && team.team]);

  const squad = useMemo(() => (team ? currentSquadFor(players, team) : []), [players, team]);
  const activeGroup = overlay.activeGroup;
  const groupState = overlay.groups[activeGroup] || emptyGroupState();
  const list = useMemo(() => (team ? listFor(squad, players, team, activeGroup, groupState.order) : []),
    [squad, players, team, activeGroup, groupState.order]);

  const patchGroup = (g, patch) => setOverlay(o => ({ ...o, groups: { ...o.groups, [g]: { ...o.groups[g], ...patch } } }));
  const setActiveGroup = (g) => setOverlay(o => ({ ...o, activeGroup: g }));
  const save = () => { if (team) positionReviewStore.save(team, overlay); };

  const setPlayerOverride = (p, patch) => {
    const key = playerKey(p);
    patchGroup(activeGroup, { playerOverrides: { ...groupState.playerOverrides, [key]: { ...groupState.playerOverrides[key], ...patch } } });
  };
  const reorder = (fromIdx, toIdx) => {
    const order = (groupState.order || list.map(playerKey)).slice();
    if (toIdx < 0 || toIdx >= order.length) return;
    const [m] = order.splice(fromIdx, 1);
    order.splice(toIdx, 0, m);
    patchGroup(activeGroup, { order });
  };
  const removeFromList = (p) => {
    const order = (groupState.order || list.map(playerKey)).filter(k => k !== playerKey(p));
    patchGroup(activeGroup, { order });
  };
  // Adding a player from another position group tags them "Covers"
  // automatically — a manual add, same mechanism as any other add, just
  // flagged so the export reads clearly as cross-position cover.
  const addToList = (p) => {
    const order = (groupState.order || list.map(playerKey));
    if (order.includes(playerKey(p))) return;
    const patch = { order: [...order, playerKey(p)] };
    if (groupFor(p) !== activeGroup) {
      const key = playerKey(p);
      const existing = groupState.playerOverrides[key] || {};
      const tags = existing.tags || [];
      if (!tags.includes(COVERS_TAG)) patch.playerOverrides = { ...groupState.playerOverrides, [key]: { ...existing, tags: [...tags, COVERS_TAG] } };
    }
    patchGroup(activeGroup, patch);
  };

  const addPlannedKeep = (p) => patchGroup(activeGroup, { plannedDepth: [...groupState.plannedDepth, { id: `pd:${Date.now()}`, type: 'keep', name: p.name, role: null }] });
  const [signingName, setSigningName] = useState(''); const [signingImportance, setSigningImportance] = useState(null);
  const addSigning = () => {
    const name = signingName.trim(); if (!name) return;
    patchGroup(activeGroup, { plannedDepth: [...groupState.plannedDepth, { id: `pd:${Date.now()}`, type: 'signing', name, importance: signingImportance, role: null }] });
    setSigningName('');
  };
  const removePlanned = (id) => patchGroup(activeGroup, { plannedDepth: groupState.plannedDepth.filter(e => e.id !== id) });
  const patchPlanned = (id, patch) => patchGroup(activeGroup, { plannedDepth: groupState.plannedDepth.map(e => e.id === id ? { ...e, ...patch } : e) });
  const movePlanned = (idx, dir) => {
    const arr = groupState.plannedDepth.slice();
    const j = idx + dir; if (j < 0 || j >= arr.length) return;
    [arr[idx], arr[j]] = [arr[j], arr[idx]];
    patchGroup(activeGroup, { plannedDepth: arr });
  };

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const shown = list.slice(0, DISPLAY_CAP);
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league), ...shown.map(p => photoUrl(p.name, p.team))];
      const images = await preloadImages(urls.filter(Boolean), (d, t) => setProgress(`Images ${d}/${t}`));
      setProgress('Rendering…');
      el = buildPositionReviewElement({ team, overlay, list, photoOverrides, players }, { images });
      const cardNode = el.querySelector('#pr-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: THEMES[overlay.theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_position_review_${activeGroup.replace('/', '-')}.png`);
    } catch (e) {
      console.error('[PositionReview] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false); setProgress('');
    }
  };

  const back = onBack || onClose;
  const effectiveOrder = groupState.order || list.map(playerKey);

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 420, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Position Review</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Club</label>
          <ClubPickerInput players={players} value={team} onChange={c => setTeam(resolveTeamRow(c, allTeams))} />
        </div>

        {!team && <div style={UI.note}>Pick a club to auto-fill the review.</div>}

        {team && (
          <>
            <div style={UI.block}>
              <label style={UI.label}>Position group</label>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {GROUP_ORDER.map(g => (
                  <button key={g} onClick={() => setActiveGroup(g)}
                    style={{ padding: '6px 10px', borderRadius: 6, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${activeGroup === g ? '#3b7de8' : '#1e2d45'}`,
                             background: activeGroup === g ? '#0e2040' : 'transparent',
                             color: activeGroup === g ? '#93c5fd' : '#8b98ad' }}>{g}</button>
                ))}
              </div>
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Theme</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {['dark', 'light'].map(t => (
                  <button key={t} onClick={() => setOverlay(o => ({ ...o, theme: t }))}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${overlay.theme === t ? '#3b7de8' : '#1e2d45'}`,
                             background: overlay.theme === t ? '#0e2040' : 'transparent',
                             color: overlay.theme === t ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>{t}</button>
                ))}
              </div>
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Header colour (slim accent bar only)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                {[['Theme default', null], ...HEADER_COLOR_PRESETS,
                  ...(clubColorAuto ? [['Club primary', clubColorAuto]] : []),
                  ...(clubColorSecondary ? [['Club secondary', clubColorSecondary]] : []),
                ].map(([name, hex]) => {
                  const on = (overlay.headerColor || null) === hex;
                  return (
                    <button key={name} title={name} onClick={() => setOverlay(o => ({ ...o, headerColor: hex }))}
                      style={{ width: 26, height: 26, borderRadius: 6, cursor: 'pointer', padding: 0,
                               border: on ? '2px solid #60a5fa' : '1px solid #1e2d45',
                               background: hex || 'linear-gradient(135deg,rgb(23,26,77),rgb(17,22,42))' }} />
                  );
                })}
                <input type="color" title="Custom colour" value={(overlay.headerColor && overlay.headerColor !== 'none') ? overlay.headerColor : '#1e3a8a'}
                  onChange={e => setOverlay(o => ({ ...o, headerColor: e.target.value }))}
                  style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
                <button title="No header" onClick={() => setOverlay(o => ({ ...o, headerColor: 'none' }))}
                  style={{ padding: '0 9px', height: 26, borderRadius: 6, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                           border: overlay.headerColor === 'none' ? '2px solid #60a5fa' : '1px solid #1e2d45',
                           background: 'transparent', color: overlay.headerColor === 'none' ? '#93c5fd' : '#8b98ad' }}>None</button>
              </div>
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Score display (default hidden)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {[['hidden', 'Hidden'], ['score', 'Score'], ['rank', 'League rank']].map(([v, label]) => (
                  <button key={v} onClick={() => setOverlay(o => ({ ...o, scoreMode: v }))}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 10.5, fontWeight: 700,
                             border: `1px solid ${(overlay.scoreMode || 'hidden') === v ? '#3b7de8' : '#1e2d45'}`,
                             background: (overlay.scoreMode || 'hidden') === v ? '#0e2040' : 'transparent',
                             color: (overlay.scoreMode || 'hidden') === v ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                ))}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Status labels (editable)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {STATUS_CHIPS.map(s => (
                  <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 13, height: 13, borderRadius: '50%', flexShrink: 0, background: s.color }} />
                    <input style={{ ...UI.input, flex: 1, padding: '4px 7px', fontSize: 11 }}
                      value={(overlay.statusLabels && overlay.statusLabels[s.key]) ?? ''} placeholder={s.label}
                      onChange={e => setOverlay(o => ({ ...o, statusLabels: { ...o.statusLabels, [s.key]: e.target.value } }))} />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Current options — {GROUP_LABELS[activeGroup]} (auto-filled, editable; shown capped at {DISPLAY_CAP} on the export)</label>
              {effectiveOrder.map((key, i) => {
                const p = players.find(x => playerKey(x) === key);
                if (!p) return null;
                const override = groupState.playerOverrides[key] || {};
                const cy = Number(p.contractYear);
                const yrs = cy && team.season ? cy - seasonEndYear(team.season) : null;
                const autoKey = autoStatus(p, yrs);
                const curStatus = override.status || autoKey;
                const covers = groupFor(p) !== activeGroup;
                const customTags = (override.tags || []).filter(t => !TAG_CATALOG.includes(t) && t !== COVERS_TAG);
                return (
                  <div key={key} style={{ padding: '6px 0', borderBottom: '1px solid #101a2c' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                      <button onClick={() => reorder(i, i - 1)} disabled={i === 0} style={{ background: 'transparent', border: 'none', color: i === 0 ? '#334155' : '#8b98ad', cursor: i === 0 ? 'default' : 'pointer', fontSize: 11 }}>↑</button>
                      <button onClick={() => reorder(i, i + 1)} disabled={i === effectiveOrder.length - 1} style={{ background: 'transparent', border: 'none', color: i === effectiveOrder.length - 1 ? '#334155' : '#8b98ad', cursor: i === effectiveOrder.length - 1 ? 'default' : 'pointer', fontSize: 11 }}>↓</button>
                      <button onClick={() => removeFromList(p)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: 13, cursor: 'pointer' }}>×</button>
                    </div>
                    <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                      {STATUS_CHIPS.map(s => (
                        <button key={s.key} onClick={() => setPlayerOverride(p, { status: s.key })}
                          style={{ padding: '2px 7px', borderRadius: 5, fontSize: 9, fontWeight: 700, cursor: 'pointer',
                                   border: `1px solid ${s.color}`, background: curStatus === s.key ? s.color + '33' : 'transparent', color: s.color }}>{resolveStatusLabel(s.key, overlay.statusLabels)}</button>
                      ))}
                    </div>
                    <textarea value={override.note || ''} onChange={e => setPlayerOverride(p, { note: e.target.value })} rows={2}
                      placeholder="Note (wraps to up to 2 lines)…" style={{ ...UI.input, marginTop: 4, padding: '3px 6px', fontSize: 10.5, resize: 'vertical', fontFamily: 'inherit' }} />
                    <div style={{ display: 'flex', gap: 3, marginTop: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                      {[...TAG_CATALOG, ...(covers ? [COVERS_TAG] : [])].map(tag => {
                        const on = (override.tags || []).includes(tag);
                        return (
                          <button key={tag} onClick={() => {
                            const cur = override.tags || [];
                            setPlayerOverride(p, { tags: on ? cur.filter(t => t !== tag) : [...cur, tag] });
                          }} style={{ padding: '2px 7px', borderRadius: 5, fontSize: 9, fontWeight: 700, cursor: 'pointer',
                                   border: `1px solid ${on ? '#3b7de8' : '#1e2d45'}`, background: on ? '#0e2040' : 'transparent',
                                   color: on ? '#93c5fd' : '#8b98ad' }}>{tag}</button>
                        );
                      })}
                      {customTags.map(t => (
                        <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 7px', borderRadius: 5, fontSize: 9, border: '1px solid #3b7de8', color: '#93c5fd' }}>
                          {t} <span onClick={() => setPlayerOverride(p, { tags: (override.tags || []).filter(x => x !== t) })} style={{ cursor: 'pointer', color: '#f87171' }}>×</span>
                        </span>
                      ))}
                    </div>
                    <TypedTagAdder onAdd={(tag) => setPlayerOverride(p, { tags: [...(override.tags || []), tag] })} />
                  </div>
                );
              })}
              <PlayerAdder players={players} excludeKeys={effectiveOrder} onAdd={addToList} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Right panel heading</label>
              <div style={{ display: 'flex', gap: 4, marginBottom: 5, flexWrap: 'wrap' }}>
                {['Summer View', 'January View', '6–12 Month View'].map(hd => (
                  <button key={hd} onClick={() => patchGroup(activeGroup, { viewHeading: hd })}
                    style={{ padding: '3px 8px', borderRadius: 5, fontSize: 9.5, cursor: 'pointer',
                             border: `1px solid ${groupState.viewHeading === hd ? '#3b7de8' : '#1e2d45'}`,
                             background: groupState.viewHeading === hd ? '#0e2040' : 'transparent',
                             color: groupState.viewHeading === hd ? '#93c5fd' : '#8b98ad' }}>{hd}</button>
                ))}
              </div>
              <input style={UI.input} value={groupState.viewHeading} onChange={e => patchGroup(activeGroup, { viewHeading: e.target.value })} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Verdict</label>
              <input style={{ ...UI.input, marginBottom: 6 }} value={groupState.verdictHeadline}
                onChange={e => patchGroup(activeGroup, { verdictHeadline: e.target.value })}
                placeholder="Verdict headline, e.g. Upgrade starter: progressive LCB" />
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit' }}
                value={groupState.paragraph} onChange={e => patchGroup(activeGroup, { paragraph: e.target.value })}
                placeholder="Paragraph — **bold** supported, e.g. **Smith** is ready to start now." />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Target profile — up to 3</label>
              {[0, 1, 2].map(i => {
                const b = groupState.targetBullets[i] || emptyBullet();
                const setBullet = (patch) => { const arr = groupState.targetBullets.map(x => ({ ...x })); arr[i] = { ...arr[i], ...patch }; patchGroup(activeGroup, { targetBullets: arr }); };
                return (
                  <div key={i} style={{ marginBottom: 8, paddingBottom: 8, borderBottom: i < 2 ? '1px solid #101a2c' : 'none' }}>
                    <input style={{ ...UI.input, marginBottom: 4 }} value={b.name} onChange={e => setBullet({ name: e.target.value })} placeholder={`Profile ${i + 1} name, e.g. Ball-playing LCB`} />
                    <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                      <input style={{ ...UI.input, flex: 1 }} value={b.ageRange} onChange={e => setBullet({ ageRange: e.target.value })} placeholder="Age range, e.g. 23-27" />
                      <input style={{ ...UI.input, flex: 1 }} value={b.budget} onChange={e => setBullet({ budget: e.target.value })} placeholder="Fee / budget, e.g. up to £15m" />
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {PRIORITY.map(pr => (
                        <button key={pr.key} onClick={() => setBullet({ importance: b.importance === pr.key ? null : pr.key })}
                          style={{ flex: 1, padding: '4px 0', borderRadius: 5, fontSize: 9.5, fontWeight: 700, cursor: 'pointer',
                                   border: `1px solid ${pr.color}`, background: b.importance === pr.key ? pr.color : 'transparent',
                                   color: b.importance === pr.key ? '#1f2937' : pr.color }}>{pr.label}</button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={{ ...UI.label, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={groupState.showDepthPlan !== false} onChange={e => patchGroup(activeGroup, { showDepthPlan: e.target.checked })} />
                {nextSeasonLabel(team)} depth (planned) — shown on export
              </label>
              {groupState.plannedDepth.map((e, i) => (
                <div key={e.id} style={{ padding: '5px 0', borderBottom: '1px solid #101a2c' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                   color: e.type === 'signing' ? (priorityColor(e.importance) || '#22c55e') : '#c8d2e0' }}>{e.name}</span>
                    <button onClick={() => movePlanned(i, -1)} style={{ background: 'transparent', border: 'none', color: '#8b98ad', cursor: 'pointer', fontSize: 11 }}>↑</button>
                    <button onClick={() => movePlanned(i, 1)} style={{ background: 'transparent', border: 'none', color: '#8b98ad', cursor: 'pointer', fontSize: 11 }}>↓</button>
                    <button onClick={() => removePlanned(e.id)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: 13, cursor: 'pointer' }}>×</button>
                  </div>
                  <div style={{ display: 'flex', gap: 4, marginTop: 3, flexWrap: 'wrap' }}>
                    {DEPTH_ROLES.map(r => (
                      <button key={r.key} onClick={() => patchPlanned(e.id, { role: e.role === r.key ? null : r.key })}
                        style={{ padding: '2px 7px', borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: 'pointer',
                                 border: `1px solid ${e.role === r.key ? '#3b7de8' : '#1e2d45'}`,
                                 background: e.role === r.key ? '#0e2040' : 'transparent',
                                 color: e.role === r.key ? '#93c5fd' : '#8b98ad' }}>{r.label}</button>
                    ))}
                    {e.type === 'signing' && PRIORITY.map(pr => (
                      <button key={pr.key} title={pr.label} onClick={() => patchPlanned(e.id, { importance: e.importance === pr.key ? null : pr.key })}
                        style={{ width: 20, height: 20, borderRadius: 4, fontSize: 9, fontWeight: 800, cursor: 'pointer',
                                 border: `1px solid ${pr.color}`, background: e.importance === pr.key ? pr.color : 'transparent',
                                 color: e.importance === pr.key ? '#1f2937' : pr.color }}>{pr.label[0]}</button>
                    ))}
                  </div>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                {list.slice(0, 10).map(p => (
                  <button key={playerKey(p)} onClick={() => addPlannedKeep(p)} title={`Add ${p.name}`}
                    style={{ padding: '2px 6px', borderRadius: 4, fontSize: 9, border: '1px solid #22c55e', background: 'transparent', color: '#22c55e', cursor: 'pointer' }}>+ {p.name}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 4, marginTop: 6, alignItems: 'center' }}>
                <input value={signingName} onChange={e => setSigningName(e.target.value)} placeholder="New signing (typed)" style={{ ...UI.input, flex: 1, fontSize: 10.5 }} />
                {PRIORITY.map(pr => (
                  <button key={pr.key} title={pr.label} onClick={() => setSigningImportance(signingImportance === pr.key ? null : pr.key)}
                    style={{ width: 20, height: 20, borderRadius: 4, fontSize: 9, fontWeight: 800, cursor: 'pointer',
                      border: `1px solid ${pr.color}`, background: signingImportance === pr.key ? pr.color : 'transparent', color: signingImportance === pr.key ? '#1f2937' : pr.color }}>{pr.label[0]}</button>
                ))}
                <button onClick={addSigning} style={{ padding: '0 9px', borderRadius: 5, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 10, cursor: 'pointer' }}>+ Add</button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? (progress || 'Working…') : `Download PNG (${activeGroup} — 1920×1080)`}
            </button>
          </>
        )}
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontSize: 12, padding: 20, textAlign: 'center' }}>
        Configure one position group at a time on the left, then download — a separate PNG per group, same as the rest of this app's export tools.
      </div>
    </div>
  );
}

// Tiny free-typed tag adder — one instance per player row (own local input
// state), feeding straight into that player's override.tags array.
function TypedTagAdder({ onAdd }) {
  const [v, setV] = useState('');
  return (
    <div style={{ display: 'flex', gap: 3, marginTop: 3 }}>
      <input value={v} onChange={e => setV(e.target.value)} placeholder="+ custom tag" style={{ ...UI.input, flex: 1, padding: '2px 5px', fontSize: 9.5 }} />
      <button onClick={() => { const t = v.trim(); if (!t) return; onAdd(t); setV(''); }}
        style={{ padding: '0 8px', borderRadius: 4, border: '1px solid #1e2d45', background: 'transparent', color: '#8b98ad', fontSize: 9, cursor: 'pointer' }}>+</button>
    </div>
  );
}

// Search-to-add for "Current options" — lets a player outside the group's
// own auto-fill (e.g. picked in Custom Scatter, or a different position who
// can cover here) be added freely, per spec.
function PlayerAdder({ players, excludeKeys, onAdd }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const t = q.trim();
    if (t.length < 2) return [];
    const used = new Set(excludeKeys);
    return (players || []).filter(p => p && foldIncludes(p.name, t) && !used.has(playerKey(p)))
      .sort((a, b) => (b.careerScore || 0) - (a.careerScore || 0)).slice(0, 8);
  }, [q, players, excludeKeys]);
  return (
    <div style={{ marginTop: 6 }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="+ add any player (other positions get a Covers tag)…" style={{ ...UI.input, fontSize: 11 }} />
      {results.map(p => (
        <div key={playerKey(p)} onClick={() => { onAdd(p); setQ(''); }} style={{ padding: '4px 2px', cursor: 'pointer', fontSize: 11, color: '#c8d2e0', borderBottom: '1px solid #101a2c' }}>
          {p.name} <span style={{ color: '#55617a' }}>· {p.team}</span>
        </div>
      ))}
    </div>
  );
}
