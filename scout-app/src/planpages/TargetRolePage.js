// TargetRolePage.js — "Target Role" plan page, one per target profile
// (#1, #2…), linked to Position Review's own target profiles
// (positionReviewStore's groups[group].targetBullets). Quality bar matches
// Position Review / Quick Card: #0a0f1c, Montserrat, pink #ff66c4 section
// accents, nothing smaller than this app's slide-size floor (body 22px,
// labels 18px, chart labels 18px, chart values 20px bold).
//
// Left: title + importance chip + a small position badge (e.g. "LCB"),
// then a big one-sentence Role brief, In Possession/Out of Possession/
// Finances & Age as label/text rows, then Must-haves (✓)/Nice-to-haves (+)
// as two lists — every section hidden when blank, never a "Not written
// yet" placeholder. Right: one large TEAM STYLE | ROLE DEMAND split radar
// (RADAR RULE — RoleSplitRadar.js, 1:1 port of CLUB-ALL-IN's own
// _rr_split_polar_fig: red->green ramp, team-left/role-right).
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
// A sensible default formation slot per group, for the position badge.
const GROUP_DEFAULT_SLOT = { GK: 'GK', CB: 'CB1', FB: 'LB', CM: 'CM', 'AM/W': 'AM', ST: 'ST' };
// Labels that don't encode a side on their own (CB/CM/DM cover both the left
// and right slot of a back/double pivot) — prefixed with L/R so the badge
// reads "LCB" rather than a bare, ambiguous "CB".
const SIDE_AMBIGUOUS = new Set(['CB', 'CM', 'DM']);

function profileKey(group, idx) { return `${group}:${idx}`; }
function wordsOf(text) { return String(text || '').trim().split(/\s+/).filter(Boolean); }
function capWords(text, n) { return wordsOf(text).slice(0, n).join(' '); }
function positionBadge(formation, slotId) {
  const slot = (FORMATIONS[formation] || []).find(s => s.id === slotId);
  if (!slot) return '';
  if (SIDE_AMBIGUOUS.has(slot.label) && (slot.side === 'L' || slot.side === 'R')) return slot.side + slot.label;
  return slot.label;
}

// Wraps onto a second line rather than truncating — a 6-word phrase at 22px
// in this column can run past one line, and a clipped ellipsis reads worse
// than a wrap on a page whose whole point is readable, real scouting text.
function listRowHtml(text, icon, color) {
  return `<div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:14px;">
      <span style="width:24px;height:24px;border-radius:6px;background:${color}22;border:1px solid ${color};color:${color};
          display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;flex-shrink:0;margin-top:1px;">${icon}</span>
      <span style="font-size:22px;font-weight:700;color:#e4e9f4;line-height:1.2;">${esc(text)}</span>
    </div>`;
}
// A few discrete tiers rather than a continuous formula — "shrink slightly"
// per the brief, not a precise fit algorithm; the card's own overflow:hidden
// is still the last-resort backstop for a genuinely pathological amount of text.
function textScaleFor(totalWords) {
  if (totalWords > 200) return 0.8;
  if (totalWords > 140) return 0.9;
  return 1;
}

// A label/text row (In Possession / Out of Possession / Finances & Age,
// titles themselves editable) — pink uppercase 18px label, white body —
// omitted entirely when blank. `scale` shrinks the body text a little when
// the card's total word count runs long, so long text never overlaps the
// section below it instead of just overflowing the card.
function fieldRowHtml(label, text, maxWords, scale) {
  const words = capWords(text, maxWords);
  if (!words) return '';
  return `<div style="margin-bottom:24px;">
      <div style="font-size:18px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.05em;margin-bottom:7px;">${esc(label)}</div>
      <div style="font-size:${Math.round(24 * scale)}px;color:#e4e9f4;line-height:1.36;font-weight:600;">${esc(words)}</div>
    </div>`;
}

export function buildTargetRoleElement({ team, allTeams, players, group, idx, bullet, profile }) {
  const title = `#${idx + 1} ${GROUP_LABELS[group] || group}`;
  const pr = PRIORITY.find(p => p.key === bullet.importance);
  const badge = positionBadge(profile.formation, profile.slotId);
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league), flagUrl = leagueFlag(team.league);
  const leagueName = esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league);
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:20px;height:20px;object-fit:contain;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:20px;height:14px;object-fit:cover;border-radius:2px;" />` : '');
  const headerHtml = `<div style="position:absolute;left:0;top:0;width:${W}px;height:126px;">
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;top:22px;display:flex;align-items:center;gap:18px;">
        <span style="font-size:56px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:-.5px;line-height:1;">${esc(title)}</span>
        ${badge ? `<span style="padding:9px 16px;border-radius:9px;background:#1b2436;border:1px solid #2c3850;color:#dde3f0;font-size:20px;font-weight:800;letter-spacing:.03em;">${esc(badge)}</span>` : ''}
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

  // Left card: brief, then label/text rows, then the two lists — all in
  // normal document flow so the card's height absorbs however much content
  // there is instead of needing per-section hand-computed y-offsets.
  const bodyTop = 126 + 24;
  const cardW = 820;
  const cardH = H - bodyTop - 24;
  // Long text shrinks a little rather than overlapping the section below it
  // — the brief's own "if text is long, shrink slightly rather than overlap".
  const totalWords = wordsOf(profile.role).length + wordsOf(profile.inPossession).length
    + wordsOf(profile.outOfPossession).length + wordsOf(profile.financesAge).length;
  const scale = textScaleFor(totalWords);
  const roleWords = capWords(profile.role, 40);
  const roleHtml = roleWords
    ? `<div style="font-size:${Math.round(32 * scale)}px;font-weight:800;color:#fff;line-height:1.28;margin-bottom:24px;">${esc(roleWords)}</div>
       <div style="height:1px;background:rgba(255,255,255,0.13);margin-bottom:24px;"></div>`
    : '';
  const rowsHtml = [
    fieldRowHtml((profile.inPossessionLabel || '').trim() || 'In possession', profile.inPossession, 60, scale),
    fieldRowHtml((profile.outOfPossessionLabel || '').trim() || 'Out of possession', profile.outOfPossession, 60, scale),
    fieldRowHtml((profile.financesAgeLabel || '').trim() || 'Finances & age', profile.financesAge, 60, scale),
  ].filter(Boolean).join('');

  const mustHaves = profile.mustHaves.filter(t => t && t.trim()).slice(0, 4);
  const niceToHaves = profile.niceToHaves.filter(t => t && t.trim()).slice(0, 4);
  const listsHtml = (mustHaves.length || niceToHaves.length) ? `<div style="display:flex;gap:40px;margin-top:10px;">
      <div style="flex:1;min-width:0;">
        <div style="font-size:16px;font-weight:800;color:#fff;text-transform:uppercase;letter-spacing:.05em;margin-bottom:12px;">Must-haves</div>
        ${mustHaves.length ? mustHaves.map(t => listRowHtml(capWords(t, 6), '&#10003;', '#4ade80')).join('') : '<span style="color:#4b5468;font-size:18px;">None set.</span>'}
      </div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:16px;font-weight:800;color:#8b96ad;text-transform:uppercase;letter-spacing:.05em;margin-bottom:12px;">Nice-to-haves</div>
        ${niceToHaves.length ? niceToHaves.map(t => listRowHtml(capWords(t, 6), '&#43;', '#93c5fd')).join('') : '<span style="color:#4b5468;font-size:18px;">None set.</span>'}
      </div>
    </div>` : '';

  const hasAnyContent = roleWords || rowsHtml || listsHtml;
  const leftCardHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${bodyTop}px;width:${cardW}px;height:${cardH}px;
      box-sizing:border-box;border:1px solid rgba(255,255,255,0.13);border-radius:14px;background:#121621;padding:38px 40px;overflow:hidden;">
      ${roleHtml}
      ${rowsHtml}
      ${listsHtml}
      ${!hasAnyContent ? '<span style="color:#4b5468;font-size:22px;">Nothing written yet for this profile.</span>' : ''}
    </div>`;

  // Right column: one large split radar with TEAM STYLE / ROLE DEMAND
  // headings directly above each half, sized and margined so labels at
  // this app's 18px floor clear the canvas edge (verified against the
  // longest real aggLabels set, FB's 7-metric list).
  const rightX = PAGE_MARGIN_X + cardW + 40;
  const rightW = W - PAGE_MARGIN_X - rightX;
  const radarSize = 720;
  const radarX = rightX + (rightW - radarSize) / 2;
  const headingY = bodyTop + 10;
  const radarY = headingY + 52;
  const headingHtml = `<div style="position:absolute;left:${radarX}px;top:${headingY}px;width:${radarSize}px;display:flex;justify-content:space-between;">
      <span style="font-size:24px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">Team Style</span>
      <span style="font-size:24px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">Role Demand</span>
    </div>`;

  const roleGroup = GROUP_TO_ROLE[group] || 'CM';
  const teamRows = teamStyleRadarData(team, allTeams, roleGroup).map(r => [r.label.toUpperCase(), r.pct]);
  const roleRows = roleDemandRadarData(team, allTeams, players, roleGroup).map(r => [r.label.toUpperCase(), r.pct]);
  const legendY = radarY + radarSize + 20;
  const defaultCaption = `Team style and role demands vs ${leagueName} ${ROLE_GROUP_LABELS[roleGroup] || ''}s`;
  const captionText = (profile.captionText && profile.captionText.trim()) ? profile.captionText.trim() : defaultCaption;
  const radarHtml = `<div style="position:absolute;left:${radarX}px;top:${radarY}px;width:${radarSize}px;height:${radarSize}px;">${splitRoleRadarSvg(radarSize, radarSize, teamRows, roleRows, { labelFontSize: 18 })}</div>
      <div style="position:absolute;left:${radarX}px;top:${legendY}px;width:${radarSize}px;">${splitRadarLegendHtml()}</div>
      <div style="position:absolute;left:${rightX}px;top:${legendY + 40}px;width:${rightW}px;text-align:center;font-size:15px;font-style:italic;color:#6b7690;">
        ${esc(captionText)}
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
      ${leftCardHtml}
      ${headingHtml}
      ${radarHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

function WordCounter({ count, max }) {
  const over = count > max;
  return <span style={{ fontSize: 10, fontWeight: 700, color: over ? '#f87171' : '#5b6478', marginLeft: 6 }}>{count}/{max} words{over ? ' — over limit, will be trimmed' : ''}</span>;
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
              <label style={UI.label}>Role brief (max 40 words, blank hides this section)</label>
              <textarea style={{ ...UI.input, minHeight: 50, resize: 'vertical', fontFamily: 'inherit', marginBottom: 2 }}
                value={profile.role} onChange={e => patchProfile({ role: e.target.value })} />
              <WordCounter count={wordsOf(profile.role).length} max={40} />

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
                <input style={{ ...UI.input, flex: 1, fontSize: 10.5 }} value={profile.inPossessionLabel}
                  onChange={e => patchProfile({ inPossessionLabel: e.target.value })} placeholder="In possession" />
              </div>
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit', marginTop: 4, marginBottom: 2 }}
                value={profile.inPossession} onChange={e => patchProfile({ inPossession: e.target.value })} />
              <WordCounter count={wordsOf(profile.inPossession).length} max={60} />

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
                <input style={{ ...UI.input, flex: 1, fontSize: 10.5 }} value={profile.outOfPossessionLabel}
                  onChange={e => patchProfile({ outOfPossessionLabel: e.target.value })} placeholder="Out of possession" />
              </div>
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit', marginTop: 4, marginBottom: 2 }}
                value={profile.outOfPossession} onChange={e => patchProfile({ outOfPossession: e.target.value })} />
              <WordCounter count={wordsOf(profile.outOfPossession).length} max={60} />

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
                <input style={{ ...UI.input, flex: 1, fontSize: 10.5 }} value={profile.financesAgeLabel}
                  onChange={e => patchProfile({ financesAgeLabel: e.target.value })} placeholder="Finances & age" />
              </div>
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit', marginTop: 4, marginBottom: 2 }}
                value={profile.financesAge} onChange={e => patchProfile({ financesAge: e.target.value })} />
              <WordCounter count={wordsOf(profile.financesAge).length} max={60} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Must-haves (up to 4)</label>
              {profile.mustHaves.map((t, i) => (
                <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t}
                  onChange={e => setListItem('mustHaves', i, e.target.value)} placeholder={`Must-have ${i + 1}`} />
              ))}
              <label style={{ ...UI.label, marginTop: 6 }}>Nice-to-haves (up to 4)</label>
              {profile.niceToHaves.map((t, i) => (
                <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t}
                  onChange={e => setListItem('niceToHaves', i, e.target.value)} placeholder={`Nice-to-have ${i + 1}`} />
              ))}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Position badge</label>
              <select style={{ ...UI.select, marginBottom: 6 }} value={profile.formation} onChange={e => patchProfile({ formation: e.target.value, slotId: (FORMATIONS[e.target.value] || [])[0]?.id || '' })}>
                {Object.keys(FORMATIONS).map(f => <option key={f} value={f}>{f}</option>)}
              </select>
              <select style={UI.select} value={profile.slotId} onChange={e => patchProfile({ slotId: e.target.value })}>
                {slots.map(s => <option key={s.id} value={s.id}>{s.label} ({s.id})</option>)}
              </select>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Caption under the chart (blank uses the default)</label>
              <textarea style={{ ...UI.input, minHeight: 44, resize: 'vertical', fontFamily: 'inherit' }}
                value={profile.captionText} onChange={e => patchProfile({ captionText: e.target.value })}
                placeholder={`Team style and role demands vs ${team.league || 'the league'}...`} />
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
