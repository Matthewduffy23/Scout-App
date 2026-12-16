// TargetRolePage.js — "Target Role" plan page (mock_target_role.png), one per
// target profile (#1, #2…), linked to Position Review's own target profiles
// (positionReviewStore's groups[group].targetBullets). 2x2 Role/In possession/
// Out of possession/Finances&age grid, must-have/nice-to-have chips, a mini
// pitch (Pitch.js's landscape pitch, same primitives as Squad Depth/Best XI)
// with the position highlighted, and the Streamlit TEAM|ROLE split radar
// (RADAR RULE — RoleSplitRadar.js, 1:1 port of CLUB-ALL-IN's _rr_split_polar_fig).
import React, { useState, useEffect, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueLogo, leagueFlag, leagueDisplayName } from '../cardAssets';
import { useIsMobile, deliverPng } from '../utils';
import { esc, UI, preloadImages, setSharedImageMap } from '../TeamReport';
import { CANVA_W, CANVA_H, FORMATIONS } from '../Pitch';
import { PRIORITY, GROUP_ORDER, GROUP_LABELS, positionReviewStore, PAGE_MARGIN_X } from '../recruitmentShared';
import { splitRoleRadarSvg, splitRadarLegendHtml } from './RoleSplitRadar';
import { teamStyleRadarData, roleDemandRadarData, ROLE_GROUP_LABELS } from './roleRadarConfig';
import { targetRoleStore, emptyTargetRoleProfile } from './planStore';

const W = CANVA_W, H = CANVA_H;
const BG = '#0a0f1c', PINK = '#ff66c4';

// Position Review's 6 groups -> this app's role-radar groups (posToRk shape).
const GROUP_TO_ROLE = { GK: 'GK', CB: 'CB', FB: 'FB', CM: 'CM', 'AM/W': 'ATT', ST: 'CF' };
// A sensible default formation slot per group, for the mini pitch highlight.
const GROUP_DEFAULT_SLOT = { GK: 'GK', CB: 'CB1', FB: 'LB', CM: 'CM', 'AM/W': 'AM', ST: 'ST' };

function profileKey(group, idx) { return `${group}:${idx}`; }

// Self-contained small landscape pitch (not Pitch.js's full-1920-canvas
// landscapePitchHtml/canvaSlotPx, which are sized for a whole export page) —
// same GK-left/ST-right transform (slot.y -> horizontal, slot.x -> vertical,
// Pitch.js's own documented convention), just scaled to a compact bw x bh box.
function miniPitchSvg(bw, bh, formation, highlightSlotId) {
  const Y_MIN = 7, Y_MAX = 87, padX = bw * 0.03, padY = bh * 0.08;
  const toXY = (slot) => {
    const lxPct = Math.max(0, Math.min(1, 1 - (slot.y - Y_MIN) / (Y_MAX - Y_MIN)));
    const lyPct = slot.x / 100;
    return { x: padX + lxPct * (bw - 2 * padX), y: padY + lyPct * (bh - 2 * padY) };
  };
  const slots = FORMATIONS[formation] || FORMATIONS['4-2-3-1'];
  const dots = slots.map(slot => {
    const { x, y } = toXY(slot);
    const hi = slot.id === highlightSlotId;
    const glow = hi ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="22" fill="${PINK}" opacity="0.3"/>` : '';
    return `${glow}<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${hi ? 11 : 8}" fill="${hi ? PINK : '#3a4760'}"
        stroke="${hi ? '#fff' : 'none'}" stroke-width="2"/>`;
  }).join('');
  return `<svg width="${bw}" height="${bh}" viewBox="0 0 ${bw} ${bh}" style="position:absolute;left:0;top:0;">
      <rect x="1" y="1" width="${bw - 2}" height="${bh - 2}" rx="8" fill="#0f1625" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      <line x1="${(bw / 2).toFixed(1)}" y1="1" x2="${(bw / 2).toFixed(1)}" y2="${bh - 1}" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      <circle cx="${(bw / 2).toFixed(1)}" cy="${(bh / 2).toFixed(1)}" r="${(bh * 0.22).toFixed(1)}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      ${dots}
    </svg>`;
}

function chipHtml(text, muted) {
  return muted
    ? `<span style="display:inline-block;padding:9px 16px;margin:0 10px 10px 0;border:1px dashed rgba(255,255,255,0.22);
        border-radius:8px;color:#8b96ad;font-size:16px;font-weight:600;">Nice: ${esc(text)}</span>`
    : `<span style="display:inline-block;padding:9px 16px;margin:0 10px 10px 0;border:1px solid rgba(255,255,255,0.3);
        border-radius:8px;color:#fff;font-size:17px;font-weight:700;">${esc(text)}</span>`;
}

function fieldBlockHtml(label, text) {
  return `<div style="width:420px;">
      <div style="font-size:19px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.03em;margin-bottom:8px;">${label}</div>
      <div style="font-size:19px;color:#c7cedd;line-height:1.35;">${text && text.trim() ? esc(text) : '<span style="color:#5b6478;">Not written yet.</span>'}</div>
    </div>`;
}

export function buildTargetRoleElement({ team, allTeams, players, group, idx, bullet, profile }) {
  const title = `#${idx + 1} ${GROUP_LABELS[group] || group}`;
  const pr = PRIORITY.find(p => p.key === bullet.importance);
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league), flagUrl = leagueFlag(team.league);
  const leagueName = esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league);
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:20px;height:20px;object-fit:contain;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:20px;height:14px;object-fit:cover;border-radius:2px;" />` : '');
  const headerHtml = `<div style="position:absolute;left:0;top:0;width:${W}px;height:150px;">
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;top:28px;display:flex;align-items:center;gap:16px;">
        <span style="font-size:58px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:-.5px;line-height:1;">${esc(title)}</span>
        ${pr ? `<span style="padding:7px 18px;border-radius:8px;background:${pr.color};color:#1f2937;font-size:19px;font-weight:800;text-transform:uppercase;">${pr.label}</span>` : ''}
      </div>
      <div style="position:absolute;right:${PAGE_MARGIN_X}px;top:16px;display:flex;align-items:center;gap:14px;">
        <div>
          <div style="font-size:28px;font-weight:800;color:#fff;text-align:right;">${esc(team.team)}</div>
          <div style="margin-top:4px;display:flex;align-items:center;justify-content:flex-end;gap:7px;">
            <span style="font-size:18px;color:#9aa3b8;font-weight:600;">${leagueName}${team.season ? ` &middot; ${esc(team.season)}` : ''}</span>${badgeHtml}
          </div>
        </div>
        ${crestUrl ? `<img src="${esc(crestUrl)}" style="width:52px;height:52px;object-fit:contain;" />` : ''}
      </div>
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;right:${PAGE_MARGIN_X}px;bottom:0;height:1px;background:rgba(255,255,255,0.13);"></div>
    </div>`;

  const bodyTop = 150 + 36;
  const gridHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${bodyTop}px;display:grid;grid-template-columns:420px 420px;column-gap:56px;row-gap:34px;">
      ${fieldBlockHtml('Role', profile.role)}
      ${fieldBlockHtml('In possession', profile.inPossession)}
      ${fieldBlockHtml('Out of possession', profile.outOfPossession)}
      ${fieldBlockHtml('Finances &amp; age', profile.financesAge)}
    </div>`;

  const mustHaves = profile.mustHaves.filter(t => t && t.trim());
  const niceToHaves = profile.niceToHaves.filter(t => t && t.trim());
  const mustY = bodyTop + 340;
  const mustHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${mustY}px;width:900px;">
      <div style="font-size:26px;font-weight:800;color:${PINK};margin-bottom:14px;">Must-Haves</div>
      <div>${mustHaves.map(t => chipHtml(t, false)).join('')}${niceToHaves.map(t => chipHtml(t, true)).join('')}</div>
    </div>`;

  const pitchW = 700, pitchH = 260;
  const pitchX = W - PAGE_MARGIN_X - pitchW;
  const pitchHtml = `<div style="position:absolute;left:${pitchX}px;top:${bodyTop - 20}px;width:${pitchW}px;height:${pitchH}px;">
      ${miniPitchSvg(pitchW, pitchH, profile.formation, profile.slotId)}
    </div>`;

  const roleGroup = GROUP_TO_ROLE[group] || 'CM';
  const teamRows = teamStyleRadarData(team, allTeams, roleGroup).map(r => [r.label.toUpperCase(), r.pct]);
  const roleRows = roleDemandRadarData(team, allTeams, players, roleGroup).map(r => [r.label.toUpperCase(), r.pct]);
  const radarSize = 560;
  const radarX = W - PAGE_MARGIN_X - radarSize - 60;
  const radarY = bodyTop + 270;
  const radarHtml = `<div style="position:absolute;left:${radarX}px;top:${radarY - 48}px;width:${radarSize}px;">${splitRadarLegendHtml()}</div>
      <div style="position:absolute;left:${radarX}px;top:${radarY}px;width:${radarSize}px;height:${radarSize}px;">${splitRoleRadarSvg(radarSize, radarSize, teamRows, roleRows)}</div>
      <div style="position:absolute;left:${radarX}px;top:${radarY + radarSize + 6}px;width:${radarSize}px;text-align:center;font-size:15px;font-style:italic;color:#6b7690;">
        Team style and role demands vs ${leagueName} ${esc(ROLE_GROUP_LABELS[roleGroup] || '')}s
      </div>`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="tr-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${gridHtml}
      ${mustHtml}
      ${pitchHtml}
      ${radarHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

export default function TargetRolePage({ players, allTeams, initialTeam, onClose, onBack }) {
  const isMobile = useIsMobile();
  const team = initialTeam;
  const [group, setGroup] = useState('CB');
  const [idx, setIdx] = useState(0);
  const [store, setStore] = useState({});
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const reviewOverlay = useMemo(() => (team ? positionReviewStore.load(team) : null), [team && team.team, team && team.league]);
  const bullets = (reviewOverlay && reviewOverlay.groups && reviewOverlay.groups[group] && reviewOverlay.groups[group].targetBullets) || [];
  const bullet = bullets[idx] || { name: '', importance: null };

  useEffect(() => {
    if (!team) return;
    setStore(targetRoleStore.load(team) || {});
  }, [team && team.team, team && team.league, team && team.season]);

  const key = profileKey(group, idx);
  const profile = { ...emptyTargetRoleProfile(), formation: '4-2-3-1', slotId: GROUP_DEFAULT_SLOT[group], ...(store[key] || {}) };

  const patchProfile = (p) => setStore(s => ({ ...s, [key]: { ...profile, ...p } }));
  const setListItem = (field, i, value) => {
    const next = profile[field].slice();
    next[i] = value;
    patchProfile({ [field]: next });
  };
  const save = () => { if (team) targetRoleStore.save(team, store); };

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
      const images = await preloadImages(urls.filter(Boolean));
      setSharedImageMap(images);
      el = buildTargetRoleElement({ team, allTeams, players, group, idx, bullet, profile });
      const cardNode = el.querySelector('#tr-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: BG,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_target_role_${group}_${idx + 1}.png`);
    } catch (e) {
      console.error('[TargetRolePage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  const back = onBack || onClose;
  const slots = FORMATIONS[profile.formation] || FORMATIONS['4-2-3-1'];

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 420, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Target Role</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        {!team && <div style={UI.note}>No club selected.</div>}

        {team && (
          <>
            <div style={UI.block}>
              <label style={UI.label}>Position group (linked to Position Review's target profiles)</label>
              <select style={UI.select} value={group} onChange={e => { setGroup(e.target.value); setIdx(0); }}>
                {GROUP_ORDER.map(g => <option key={g} value={g}>{GROUP_LABELS[g]}</option>)}
              </select>
            </div>
            <div style={UI.block}>
              <label style={UI.label}>Target profile slot</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {[0, 1, 2].map(i => (
                  <button key={i} onClick={() => setIdx(i)}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${idx === i ? '#3b7de8' : '#1e2d45'}`,
                             background: idx === i ? '#0e2040' : 'transparent',
                             color: idx === i ? '#93c5fd' : '#8b98ad' }}>#{i + 1}{bullets[i] && bullets[i].name ? '' : ' (empty)'}</button>
                ))}
              </div>
              {bullet.name && <div style={UI.note}>From Position Review: "{bullet.name}"{bullet.importance ? ` · ${bullet.importance}` : ''}</div>}
              {!bullet.name && <div style={UI.note}>No matching Position Review target profile — set one there to seed the importance chip, or fill this in standalone.</div>}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Role</label>
              <textarea style={{ ...UI.input, minHeight: 50, resize: 'vertical', fontFamily: 'inherit', marginBottom: 8 }}
                value={profile.role} onChange={e => patchProfile({ role: e.target.value })} />
              <label style={UI.label}>In possession</label>
              <textarea style={{ ...UI.input, minHeight: 50, resize: 'vertical', fontFamily: 'inherit', marginBottom: 8 }}
                value={profile.inPossession} onChange={e => patchProfile({ inPossession: e.target.value })} />
              <label style={UI.label}>Out of possession</label>
              <textarea style={{ ...UI.input, minHeight: 50, resize: 'vertical', fontFamily: 'inherit', marginBottom: 8 }}
                value={profile.outOfPossession} onChange={e => patchProfile({ outOfPossession: e.target.value })} />
              <label style={UI.label}>Finances &amp; age</label>
              <textarea style={{ ...UI.input, minHeight: 50, resize: 'vertical', fontFamily: 'inherit' }}
                value={profile.financesAge} onChange={e => patchProfile({ financesAge: e.target.value })} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Must-haves (up to 4)</label>
              {profile.mustHaves.map((t, i) => (
                <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t}
                  onChange={e => setListItem('mustHaves', i, e.target.value)} placeholder={`Must-have ${i + 1}`} />
              ))}
              <label style={{ ...UI.label, marginTop: 6 }}>Nice-to-haves (up to 2)</label>
              {profile.niceToHaves.map((t, i) => (
                <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t}
                  onChange={e => setListItem('niceToHaves', i, e.target.value)} placeholder={`Nice-to-have ${i + 1}`} />
              ))}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Mini pitch</label>
              <select style={{ ...UI.select, marginBottom: 6 }} value={profile.formation} onChange={e => patchProfile({ formation: e.target.value, slotId: (FORMATIONS[e.target.value] || [])[0]?.id || '' })}>
                {Object.keys(FORMATIONS).map(f => <option key={f} value={f}>{f}</option>)}
              </select>
              <select style={UI.select} value={profile.slotId} onChange={e => patchProfile({ slotId: e.target.value })}>
                {slots.map(s => <option key={s.id} value={s.id}>{s.label} ({s.id})</option>)}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? 'Working…' : 'Download Target Role (1920×1080)'}
            </button>
          </>
        )}
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontSize: 12, padding: 20, textAlign: 'center' }}>
        Configure on the left, then download — no live on-canvas preview; the PNG is the preview.
      </div>
    </div>
  );
}
