// PositionReview.js — "Position Review" plan page (Item 2): replaces Matty's
// plain-text "Current Options / 6-12 Month View" slides, one page per
// position group (GK/CB/FB/CM/AM-W/ST). Same export convention as every
// other tool here (sidebar editor, PNG-only preview) and the same identity
// header language as ExecutiveSummary.js/KeyTargetsBoard.js/SquadDepth.js.
//
// Reachable from Team Index (a club already selected) and from Custom
// Scatter (a sibling full-screen mode) exactly like ExecutiveSummary.js —
// `initialTeam` set in the former, null in the latter where ClubPickerInput
// picks one.
import React, { useState, useMemo, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueFlag, leagueLogo, leagueDisplayName } from './cardAssets';
import { photoUrl } from './photoName';
import { useIsMobile, deliverPng, extractClubColors } from './utils';
import {
  preloadImages, setSharedImageMap, UI, esc, gradeColor, playerKey, foldIncludes,
  bestRole, seasonMinutes, seasonEndYear,
} from './TeamReport';
import { CANVA_W, CANVA_H, HEADER_COLOR_PRESETS, headerInkFor, faceImage, FACE_BG, SILHOUETTE } from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { currentSquadFor } from './SquadDepth';
import {
  GROUP_ORDER, GROUP_LABELS, groupFor, PRIORITY, priorityColor,
  STATUS_CHIPS, statusColor, statusLabel, VERDICTS, verdictColor, verdictLabel,
  autoStatus, positionReviewStore,
} from './recruitmentShared';

const W = CANVA_W, H = CANVA_H;
const HDR_H = 150, FOOT_H = 64, GAP = 16, MARGIN_X = 48;
const DISPLAY_CAP = 5;
const LEVEL_COLOR = { A: '#22c55e', B: '#f97316', C: '#eab308' };

function emptyGroupState() {
  return { verdict: 'none', priority: null, targetBullets: ['', '', ''], ageFeeGuidance: '', plannedDepth: [], playerOverrides: {}, order: null };
}
function emptyOverlay() {
  return { theme: 'dark', headerColor: null, activeGroup: 'GK', groups: Object.fromEntries(GROUP_ORDER.map(g => [g, emptyGroupState()])) };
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

function autoListFor(squad, team, group) {
  return squad.filter(p => groupFor(p) === group)
    .sort((a, b) => (seasonMinutes(b, team.season) || 0) - (seasonMinutes(a, team.season) || 0) || (b.careerScore || 0) - (a.careerScore || 0));
}
function listFor(squad, players, team, group, order) {
  if (!order) return autoListFor(squad, team, group);
  return order.map(k => players.find(p => playerKey(p) === k)).filter(Boolean);
}

// ─── Header / footer ────────────────────────────────────────────────────────
function reviewHeaderHtml(team, th, headerColor, groupLabel, groupCode) {
  const ink = headerInkFor(headerColor) || { bg: th.headerBg, border: th.headerBorder, text: th.text, textFaint: th.textFaint, accent: th.accent };
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league);
  const flagUrl = leagueFlag(team.league);
  const leagueName = esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league);
  const crestSize = 98, crestTop = Math.round((HDR_H - crestSize) / 2);
  const crestHtml = crestUrl ? `<img src="${esc(crestUrl)}" style="position:absolute;left:44px;top:${crestTop}px;width:${crestSize}px;height:${crestSize}px;object-fit:contain;" />` : '';
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:22px;height:22px;object-fit:contain;flex-shrink:0;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:22px;height:15px;object-fit:cover;border-radius:2px;flex-shrink:0;" />` : '');
  const textLeft = crestUrl ? 44 + crestSize + 24 : 44;
  const nameMaxW = Math.max(160, Math.min(900, W - textLeft - 420));
  return `<div style="position:absolute;top:0;left:0;width:${W}px;height:${HDR_H}px;
              background:${ink.bg};border-bottom:1px solid ${ink.border};box-sizing:border-box;z-index:30;">
      ${crestHtml}
      <div style="position:absolute;left:${textLeft}px;top:26px;font-size:38px;font-weight:800;color:${ink.text};
                  white-space:nowrap;max-width:${nameMaxW}px;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.3px;">${esc(team.team)}</div>
      <div style="position:absolute;left:${textLeft}px;top:82px;display:flex;align-items:center;gap:9px;">
        ${badgeHtml}<span style="font-size:19px;color:${ink.text};font-weight:600;">${leagueName}</span>
        ${team.season ? `<span style="font-size:15px;color:${ink.textFaint};">· ${esc(team.season)}</span>` : ''}
      </div>
      <div style="position:absolute;right:48px;top:0;height:${HDR_H}px;display:flex;flex-direction:column;align-items:flex-end;justify-content:center;">
        <div style="font-size:30px;font-weight:800;color:${ink.accent};letter-spacing:.01em;white-space:nowrap;">Position Review</div>
        <div style="margin-top:4px;display:flex;align-items:center;gap:8px;">
          <span style="font-size:15px;color:${ink.textFaint};">${esc(groupLabel)}</span>
          <span style="display:inline-block;padding:3px 10px;border-radius:7px;background:#b8bfc9;color:#1f2937;font-size:13px;font-weight:900;letter-spacing:.05em;">${esc(groupCode)}</span>
        </div>
      </div>
    </div>`;
}
function reviewFooterHtml(th) {
  const words = PRIORITY.map(p => `<span style="color:${p.color};font-weight:700;">${esc(p.label)}</span>`).join('&ensp;&ensp;');
  return `<div style="position:absolute;left:${MARGIN_X}px;width:${W - 2 * MARGIN_X}px;bottom:18px;height:28px;
              display:flex;justify-content:space-between;align-items:center;z-index:30;
              font-size:18px;color:${th.textFaint};letter-spacing:.02em;
              border-top:1px solid ${th.headerBorder};padding-top:14px;box-sizing:content-box;">
      <span>${words}</span>
      <span>Verdict = 6–12 month plan</span>
    </div>`;
}

// ─── Current Options rows (left column) ────────────────────────────────────
function minutesBarHtml(mins, maxMins, th) {
  const pct = maxMins > 0 ? Math.max(0, Math.min(100, Math.round((mins / maxMins) * 100))) : 0;
  return `<div style="display:flex;align-items:center;gap:8px;margin-top:5px;">
      <div style="flex:1;height:7px;border-radius:4px;background:${th.panelBorder};overflow:hidden;">
        <div style="width:${pct}%;height:100%;background:#38bdf8;"></div>
      </div>
      <span style="font-size:10.5px;color:${th.textFaint};flex-shrink:0;width:60px;text-align:right;">${mins} mins</span>
    </div>`;
}
function optionRowHtml(w, h, th, p, team, maxMins, override, photoOverrides) {
  const img = faceImage(p, photoOverrides);
  const mins = seasonMinutes(p, team.season) || 0;
  const role = bestRole(p) || '—';
  const cy = Number(p.contractYear);
  const yrs = cy && team.season ? cy - seasonEndYear(team.season) : null;
  const statusKey = (override && override.status) || null;
  const verdictLine = (override && override.verdict) || '';
  return `<div style="width:${w}px;height:${h}px;border:1px solid ${th.panelBorder};border-radius:10px;
              background:${th.panelBg};box-sizing:border-box;padding:12px 14px;display:flex;flex-direction:column;">
      <div style="display:flex;align-items:center;gap:12px;">
        <div style="width:50px;height:50px;border-radius:50%;flex-shrink:0;background-color:${FACE_BG};
                    background-image:url('${img || SILHOUETTE}');background-size:cover;background-position:center top;"></div>
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:baseline;gap:8px;">
            <span style="font-size:17px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</span>
            <span style="font-size:12px;color:${th.textFaint};flex-shrink:0;">${p.age != null ? `${p.age}y` : ''}${cy ? ` · to ${cy}` : ''}</span>
          </div>
          <div style="font-size:11.5px;color:${th.textDim};margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(role)}</div>
        </div>
        ${statusKey ? `<span style="flex-shrink:0;padding:3px 10px;border-radius:7px;background:${statusColor(statusKey)}22;
            color:${statusColor(statusKey)};border:1px solid ${statusColor(statusKey)};font-size:11px;font-weight:700;">${esc(statusLabel(statusKey))}</span>` : ''}
        <span style="flex-shrink:0;font-size:18px;font-weight:800;color:${gradeColor(p.careerScore)};">${p.careerScore != null ? Math.round(p.careerScore) : '—'}</span>
      </div>
      ${minutesBarHtml(mins, maxMins, th)}
      ${verdictLine ? `<div style="margin-top:5px;font-size:11.5px;font-style:italic;color:${th.textDim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(verdictLine)}</div>` : ''}
    </div>`;
}
function currentOptionsHtml(w, h, th, team, list, groupState, photoOverrides) {
  const shown = list.slice(0, DISPLAY_CAP);
  const maxMins = Math.max(1, ...shown.map(p => seasonMinutes(p, team.season) || 0));
  const rowH = 118, gap = 12;
  const rows = shown.map((p, i) => `<div style="position:absolute;left:0;top:${30 + i * (rowH + gap)}px;width:${w}px;">
      ${optionRowHtml(w, rowH, th, p, team, maxMins, groupState.playerOverrides[playerKey(p)], photoOverrides)}
    </div>`).join('');
  const empty = !shown.length ? `<div style="position:absolute;left:0;top:30px;width:${w}px;color:${th.textFaint};font-size:13px;">No players in this group.</div>` : '';
  return `<div style="position:relative;width:${w}px;height:${h}px;">
      <div style="font-size:14px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:${th.text};">Current options</div>
      ${rows}${empty}
    </div>`;
}

// ─── 6-12 Month View (right column) ────────────────────────────────────────
function verdictBlockHtml(w, th, groupState) {
  const vcol = verdictColor(groupState.verdict);
  const pdot = groupState.priority ? `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${priorityColor(groupState.priority)};margin-right:8px;"></span>` : '';
  return `<div style="display:flex;align-items:center;">
      ${pdot}
      <span style="display:inline-block;padding:7px 16px;border-radius:8px;background:${vcol}22;border:1px solid ${vcol};
                   color:${vcol};font-size:17px;font-weight:800;">${esc(verdictLabel(groupState.verdict))}</span>
    </div>`;
}
function bulletsHtml(th, bullets, title) {
  const rows = bullets.filter(b => (b || '').trim()).map(b => `<div style="display:flex;gap:9px;margin-top:8px;">
      <span style="color:#ff66c4;font-size:14px;line-height:1.3;">●</span>
      <span style="font-size:14.5px;color:${th.text};line-height:1.35;">${esc(b)}</span>
    </div>`).join('') || `<div style="font-size:12px;color:${th.textFaint};margin-top:8px;">None added.</div>`;
  return `<div><div style="font-size:12.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${th.textFaint};">${esc(title)}</div>${rows}</div>`;
}
function plannedDepthRowHtml(entry, th) {
  if (entry.type === 'out') return `<div style="margin-top:7px;font-size:14px;color:#ef4444;text-decoration:line-through;opacity:0.85;">${esc(entry.name)}</div>`;
  if (entry.type === 'signing') return `<div style="margin-top:7px;">
      <span style="font-size:14px;font-weight:800;text-transform:uppercase;color:${LEVEL_COLOR[entry.level] || '#22c55e'};">${esc(entry.name)}</span>
    </div>`;
  return `<div style="margin-top:7px;font-size:14px;color:${th.text};">${esc(entry.name)}</div>`;
}
function monthViewHtml(w, h, th, groupState) {
  return `<div style="width:${w}px;height:${h}px;">
      ${verdictBlockHtml(w, th, groupState)}
      <div style="margin-top:18px;">${bulletsHtml(th, groupState.targetBullets, 'Target profile')}</div>
      ${groupState.ageFeeGuidance ? `<div style="margin-top:16px;padding-top:12px;border-top:1px solid ${th.panelBorder};
          font-size:14px;font-weight:700;color:#ff66c4;">${esc(groupState.ageFeeGuidance)}</div>` : ''}
      <div style="margin-top:18px;">
        <div style="font-size:12.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${th.textFaint};">Planned depth after</div>
        ${groupState.plannedDepth.length
          ? groupState.plannedDepth.map(e => plannedDepthRowHtml(e, th)).join('')
          : `<div style="margin-top:8px;font-size:12px;color:${th.textFaint};">None added.</div>`}
      </div>
    </div>`;
}

export function buildPositionReviewElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, list, photoOverrides } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const groupState = overlay.groups[overlay.activeGroup];
  const noHeader = overlay.headerColor === 'none';
  const headerHtml = noHeader ? '' : reviewHeaderHtml(team, th, overlay.headerColor, GROUP_LABELS[overlay.activeGroup], overlay.activeGroup);
  const bodyTop = noHeader ? GAP : HDR_H + GAP;
  const bodyBottom = H - FOOT_H - GAP;
  const bodyH = bodyBottom - bodyTop;
  const innerW = W - 2 * MARGIN_X, colGap = 24;
  const leftW = 1050, rightW = innerW - leftW - colGap;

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
        ${currentOptionsHtml(leftW, bodyH, th, team, list, groupState, photoOverrides)}
      </div>
      <div style="position:absolute;left:${MARGIN_X + leftW + colGap}px;top:${bodyTop}px;width:${rightW}px;height:${bodyH}px;
                  border:1px solid ${th.panelBorder};border-radius:10px;background:${th.panelBg};box-sizing:border-box;padding:18px 22px;">
        ${monthViewHtml(rightW - 44, bodyH - 36, th, groupState)}
      </div>
      ${reviewFooterHtml(th)}
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function PositionReview({ players, allTeams: allTeamsProp, initialTeam = null, onClose, onBack }) {
  const isMobile = useIsMobile();
  const [team, setTeam] = useState(initialTeam);
  // Team Index already has teams_final.json loaded; from Custom Scatter a
  // club picked via ClubPickerInput carries no `season` at all, which this
  // tool needs for season-aware auto-fill/contract math — so fetch the same
  // file TeamIndex.js itself does, the one time it's actually needed.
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
    setOverlay(saved ? { ...emptyOverlay(), ...saved, groups: { ...emptyOverlay().groups, ...(saved.groups || {}) } } : emptyOverlay());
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
  const addToList = (p) => {
    const order = (groupState.order || list.map(playerKey));
    if (order.includes(playerKey(p))) return;
    patchGroup(activeGroup, { order: [...order, playerKey(p)] });
  };

  const addPlannedKeep = (p) => patchGroup(activeGroup, { plannedDepth: [...groupState.plannedDepth, { id: `pd:${Date.now()}`, type: 'keep', name: p.name }] });
  const addPlannedOut = (p) => patchGroup(activeGroup, { plannedDepth: [...groupState.plannedDepth, { id: `pd:${Date.now()}`, type: 'out', name: p.name }] });
  const [signingName, setSigningName] = useState(''); const [signingLevel, setSigningLevel] = useState('A');
  const addSigning = () => {
    const name = signingName.trim(); if (!name) return;
    patchGroup(activeGroup, { plannedDepth: [...groupState.plannedDepth, { id: `pd:${Date.now()}`, type: 'signing', name, level: signingLevel }] });
    setSigningName('');
  };
  const removePlanned = (id) => patchGroup(activeGroup, { plannedDepth: groupState.plannedDepth.filter(e => e.id !== id) });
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
      el = buildPositionReviewElement({ team, overlay, list, photoOverrides }, { images });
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
              <label style={UI.label}>Header colour</label>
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

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Current options — {GROUP_LABELS[activeGroup]} (auto-filled, editable; shown capped at {DISPLAY_CAP} on the export)</label>
              {effectiveOrder.map((key, i) => {
                const p = players.find(x => playerKey(x) === key);
                if (!p) return null;
                const override = groupState.playerOverrides[key] || {};
                const autoKey = autoStatus(p, i, (Number(p.contractYear) && team.season) ? Number(p.contractYear) - seasonEndYear(team.season) : null);
                const curStatus = override.status || autoKey;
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
                                   border: `1px solid ${s.color}`, background: curStatus === s.key ? s.color + '33' : 'transparent', color: s.color }}>{s.label}</button>
                      ))}
                    </div>
                    <input value={override.verdict || ''} onChange={e => setPlayerOverride(p, { verdict: e.target.value })}
                      placeholder="One-line verdict…" style={{ ...UI.input, marginTop: 4, padding: '3px 6px', fontSize: 10.5 }} />
                  </div>
                );
              })}
              <PlayerAdder players={players} excludeKeys={effectiveOrder} onAdd={addToList} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>6–12 month view</label>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 6 }}>
                {VERDICTS.map(v => (
                  <button key={v.key} onClick={() => patchGroup(activeGroup, { verdict: v.key })}
                    style={{ padding: '5px 9px', borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                             border: `1px solid ${v.color}`, background: groupState.verdict === v.key ? v.color + '33' : 'transparent', color: v.color }}>{v.label}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 5, marginBottom: 6 }}>
                <span style={{ fontSize: 10.5, color: '#8b98ad', alignSelf: 'center' }}>Priority:</span>
                {PRIORITY.map(p => (
                  <button key={p.key} onClick={() => patchGroup(activeGroup, { priority: groupState.priority === p.key ? null : p.key })}
                    title={p.label}
                    style={{ width: 20, height: 20, borderRadius: '50%', cursor: 'pointer', border: `1px solid ${p.color}`,
                             background: groupState.priority === p.key ? p.color : 'transparent' }} />
                ))}
              </div>
              {[0, 1, 2].map(i => (
                <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={groupState.targetBullets[i] || ''}
                  onChange={e => { const b = [...groupState.targetBullets]; b[i] = e.target.value; patchGroup(activeGroup, { targetBullets: b }); }}
                  placeholder={`Target profile bullet ${i + 1}`} />
              ))}
              <input style={UI.input} value={groupState.ageFeeGuidance} onChange={e => patchGroup(activeGroup, { ageFeeGuidance: e.target.value })}
                placeholder="Age / fee guidance, e.g. 23-27, up to £15m" />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Planned depth after</label>
              {groupState.plannedDepth.map((e, i) => (
                <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '3px 0' }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                 color: e.type === 'out' ? '#ef4444' : e.type === 'signing' ? (LEVEL_COLOR[e.level] || '#22c55e') : '#c8d2e0',
                                 textDecoration: e.type === 'out' ? 'line-through' : 'none' }}>{e.name}</span>
                  <button onClick={() => movePlanned(i, -1)} style={{ background: 'transparent', border: 'none', color: '#8b98ad', cursor: 'pointer', fontSize: 11 }}>↑</button>
                  <button onClick={() => movePlanned(i, 1)} style={{ background: 'transparent', border: 'none', color: '#8b98ad', cursor: 'pointer', fontSize: 11 }}>↓</button>
                  <button onClick={() => removePlanned(e.id)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: 13, cursor: 'pointer' }}>×</button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                {list.slice(0, 10).map(p => (
                  <span key={playerKey(p)} style={{ display: 'flex', gap: 2 }}>
                    <button onClick={() => addPlannedKeep(p)} title={`Keep ${p.name}`} style={{ padding: '2px 6px', borderRadius: 4, fontSize: 9, border: '1px solid #22c55e', background: 'transparent', color: '#22c55e', cursor: 'pointer' }}>✓ {p.name}</button>
                    <button onClick={() => addPlannedOut(p)} title={`Mark ${p.name} out`} style={{ padding: '2px 6px', borderRadius: 4, fontSize: 9, border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: 'pointer' }}>✕</button>
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                <input value={signingName} onChange={e => setSigningName(e.target.value)} placeholder="New signing (typed)" style={{ ...UI.input, flex: 1, fontSize: 10.5 }} />
                {['A', 'B', 'C'].map(l => (
                  <button key={l} onClick={() => setSigningLevel(l)} style={{ width: 20, height: 20, borderRadius: 4, fontSize: 9.5, fontWeight: 800, cursor: 'pointer',
                    border: `1px solid ${LEVEL_COLOR[l]}`, background: signingLevel === l ? LEVEL_COLOR[l] : 'transparent', color: signingLevel === l ? '#0b1220' : LEVEL_COLOR[l] }}>{l}</button>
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

// Search-to-add for "Current options" — lets a player outside the group's
// own auto-fill (e.g. picked in Custom Scatter, or simply misclassified by
// primary position) be added freely, per spec.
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
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="+ add any player…" style={{ ...UI.input, fontSize: 11 }} />
      {results.map(p => (
        <div key={playerKey(p)} onClick={() => { onAdd(p); setQ(''); }} style={{ padding: '4px 2px', cursor: 'pointer', fontSize: 11, color: '#c8d2e0', borderBottom: '1px solid #101a2c' }}>
          {p.name} <span style={{ color: '#55617a' }}>· {p.team}</span>
        </div>
      ))}
    </div>
  );
}
