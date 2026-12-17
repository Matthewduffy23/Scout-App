// TeamPerformancePage.js — "Team Performance" plan page (mock_team_performance.png).
// Lives in the team profile next to Summary/Review/etc. Snapshot row (Position/
// xPosition/W-D-L/Goals), typed Playing style + up to 5 Strengths/5 Weaknesses
// in a two-column card, and the Streamlit team-performance pizza radar (RADAR
// RULE — TeamReport.js's radarRowsSvg/radarColor, extended to the full
// 12-metric list), with optional dashed reference lines for the league's
// automatic-promotion/play-off/relegation bands. Same sidebar-editor +
// PNG-only-preview convention as ExecutiveSummary.js/PositionReview.js.
import React, { useState, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueLogo, leagueFlag, leagueDisplayName } from '../cardAssets';
import { useIsMobile, deliverPng } from '../utils';
import { esc, UI, radarRowsSvg, radarColor, rawMetric, preloadImages, setSharedImageMap } from '../TeamReport';
import { CANVA_W, CANVA_H } from '../Pitch';
import { PAGE_MARGIN_X } from '../recruitmentShared';
import { teamPerformanceStore, emptyPerformanceOverlay, performanceRadarRows, performanceBenchmarkRows, leagueHasPromoPlayoff } from './planStore';

const W = CANVA_W, H = CANVA_H;
const BG = '#0a0f1c', PINK = '#ff66c4';
const BENCH_COLORS = { auto: '#fbbf24', playoff: '#38bdf8', releg: '#ef4444' };

function wordsOf(text) { return String(text || '').trim().split(/\s+/).filter(Boolean); }
function capWords(text, n) { return wordsOf(text).slice(0, n).join(' '); }

function perfHeaderHtml(team) {
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league);
  const flagUrl = leagueFlag(team.league);
  const leagueName = esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league);
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:20px;height:20px;object-fit:contain;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:20px;height:14px;object-fit:cover;border-radius:2px;" />` : '');
  const crestHtml = crestUrl ? `<img src="${esc(crestUrl)}" style="width:52px;height:52px;object-fit:contain;" />` : '';
  const games = team.matches != null ? `${team.matches} games` : null;
  const sub = [leagueName, games, 'percentile vs league clubs'].filter(Boolean).join(' &middot; ');
  return `<div style="position:absolute;left:0;top:0;width:${W}px;height:150px;">
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;top:24px;font-size:58px;font-weight:800;color:${PINK};
                  text-transform:uppercase;letter-spacing:-.5px;line-height:1;">${esc(team.season || '')} Performance</div>
      <div style="position:absolute;right:${PAGE_MARGIN_X}px;top:16px;display:flex;align-items:center;gap:14px;">
        <div>
          <div style="font-size:28px;font-weight:800;color:#fff;text-align:right;">${esc(team.team)}</div>
          <div style="margin-top:4px;display:flex;align-items:center;justify-content:flex-end;gap:7px;">
            <span style="font-size:18px;color:#9aa3b8;font-weight:600;">${sub}</span>${badgeHtml}
          </div>
        </div>
        ${crestHtml}
      </div>
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;right:${PAGE_MARGIN_X}px;bottom:0;height:1px;background:rgba(255,255,255,0.13);"></div>
    </div>`;
}

function snapshotTileHtml(value, valueColor, label) {
  return `<div style="box-sizing:border-box;width:210px;border:1px solid rgba(255,255,255,0.13);border-radius:12px;
              padding:16px 18px;background:#121621;">
      <div style="font-size:34px;font-weight:800;line-height:1;color:${valueColor};">${esc(value)}</div>
      <div style="margin-top:8px;font-size:18px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8b96ad;">${label}</div>
    </div>`;
}
function rankColor(rank, size) {
  if (!rank || !size) return '#fff';
  const frac = (rank - 1) / size;
  if (frac < 0.25) return '#22c55e';
  if (frac < 0.5) return '#eab308';
  if (frac < 0.75) return '#f97316';
  return '#ef4444';
}
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

// League rank for one raw metric — "better" counts strictly-better readings
// in the same league+season pool so a tie never under- or over-states rank.
function leagueRank(team, allTeams, group, name, invert) {
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  const v = rawMetric(team, group, name);
  if (v == null) return { value: null, rank: null, size: pool.length };
  const vals = pool.map(t => rawMetric(t, group, name)).filter(x => x != null);
  if (!vals.length) return { value: v, rank: null, size: pool.length };
  const better = invert ? vals.filter(x => x < v).length : vals.filter(x => x > v).length;
  return { value: v, rank: better + 1, size: vals.length };
}

function keyNumberTileHtml(label, decimals, r) {
  const valText = r.value != null ? r.value.toFixed(decimals) : '—';
  const rankText = r.rank != null ? `${ordinal(r.rank)} / ${r.size}` : '—';
  return `<div style="flex:1;min-width:0;box-sizing:border-box;border:1px solid rgba(255,255,255,0.13);border-radius:10px;
      padding:13px 18px;background:#121621;">
      <div style="font-size:18px;font-weight:700;color:#8b96ad;text-transform:uppercase;letter-spacing:.04em;margin-bottom:7px;">${label}</div>
      <div style="display:flex;align-items:baseline;gap:10px;">
        <span style="font-size:25px;font-weight:800;color:#fff;">${esc(valText)}</span>
        <span style="font-size:18px;font-weight:700;color:${rankColor(r.rank, r.size)};">${esc(rankText)}</span>
      </div>
    </div>`;
}

function swItemsHtml(items, positive) {
  const color = positive ? '#4ade80' : '#f87171';
  const bg = positive ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)';
  const sym = positive ? '+' : '&minus;';
  return items.map(s => `<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
      <span style="width:30px;height:30px;border-radius:50%;background:${bg};color:${color};display:flex;align-items:center;
          justify-content:center;font-size:16px;font-weight:800;flex-shrink:0;">${sym}</span>
      <span style="font-size:22px;font-weight:700;color:#e4e9f4;line-height:1.2;">${esc(capWords(s, 4))}</span>
    </div>`).join('');
}

function percentileLegendHtml() {
  const chip = (label, pct) => `<div style="display:flex;align-items:center;gap:7px;">
      <span style="width:12px;height:12px;border-radius:3px;background:${radarColor(pct)};display:inline-block;"></span>
      <span style="color:#9aa4bf;font-size:18px;">${label}</span></div>`;
  return `<div style="display:flex;gap:22px;align-items:center;">
      ${chip('Top 25%', 87.5)}${chip('Average', 50)}${chip('Bottom 25%', 12.5)}
    </div>`;
}
function benchLegendHtml(overlay, hasPromoPlayoff) {
  const items = [];
  if (overlay.showBenchAuto && hasPromoPlayoff) items.push([BENCH_COLORS.auto, 'Auto-promotion avg (top 2)']);
  if (overlay.showBenchPlayoff && hasPromoPlayoff) items.push([BENCH_COLORS.playoff, `Play-off avg (top ${overlay.playoffSize === 8 ? 8 : 6})`]);
  if (overlay.showBenchReleg) items.push([BENCH_COLORS.releg, 'Relegation avg (bottom 3)']);
  if (!items.length) return '';
  return `<div style="display:flex;gap:20px;flex-wrap:wrap;margin-top:10px;">
      ${items.map(([c, l]) => `<div style="display:flex;align-items:center;gap:7px;">
          <span style="width:16px;height:0;border-top:3px dashed ${c};display:inline-block;"></span>
          <span style="color:#9aa4bf;font-size:18px;">${l}</span></div>`).join('')}
    </div>`;
}

export function buildTeamPerformanceElement({ team, allTeams, overlay }, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const bodyTop = 150 + 28;
  const hasPromoPlayoff = leagueHasPromoPlayoff(team.league);

  const posRank = team.pointsRank, leagueSize = team.leagueSize;
  const xposRank = team.xPointsRank;
  const snapshotHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${bodyTop}px;display:flex;gap:16px;">
      ${snapshotTileHtml(posRank != null ? ordinal(posRank) : '—', rankColor(posRank, leagueSize), `Position / ${leagueSize || '—'}`)}
      ${snapshotTileHtml(xposRank != null ? ordinal(xposRank) : '—', rankColor(xposRank, leagueSize), `xPosition / ${leagueSize || '—'}`)}
      ${snapshotTileHtml(`${team.wins ?? '—'}-${team.draws ?? '—'}-${team.losses ?? '—'}`, '#fff', 'W-D-L')}
      ${snapshotTileHtml(`${team.goalsFor ?? '—'} : ${team.goalsAgainst ?? '—'}`, '#fff', 'Goals for : against')}
    </div>`;

  // Key numbers strip — sits under the snapshot tiles so the left side reads
  // as full and useful even before any Playing Style / S&W text is typed in.
  const keyNumbersY = bodyTop + 110;
  const cardW = 900;
  const xg = leagueRank(team, allTeams, 'Attack', 'xG', false);
  const xga = leagueRank(team, allTeams, 'Defence', 'xG Against', true);
  const poss = leagueRank(team, allTeams, 'Possession', 'Possession', false);
  const ppda = leagueRank(team, allTeams, 'Pressing', 'PPDA', true);
  const keyNumbersHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${keyNumbersY}px;width:${cardW}px;display:flex;gap:14px;">
      ${keyNumberTileHtml('xG / 90', 2, xg)}
      ${keyNumberTileHtml('xGA / 90', 2, xga)}
      ${keyNumberTileHtml('Possession %', 1, poss)}
      ${keyNumberTileHtml('PPDA', 1, ppda)}
    </div>`;

  // Left side: one tall card (Playing style + two-column Strengths/
  // Weaknesses) so the space reads as one designed block at any content
  // length, instead of three separately-floated sections leaving gaps.
  const cardY = keyNumbersY + 82 + 24;
  const cardH = H - cardY - 24;
  const styleText = overlay.playingStyle.trim();
  const styleInnerHtml = `<div style="position:absolute;left:36px;top:30px;right:36px;">
      <div style="font-size:18px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.05em;margin-bottom:12px;">Playing style</div>
      <div style="font-size:26px;font-weight:700;color:#e4e9f4;line-height:1.4;">${styleText ? esc(capWords(styleText, 15)) : '<span style="color:#4b5468;font-size:20px;font-weight:600;">No playing style written yet.</span>'}</div>
    </div>`;

  const strengths = overlay.strengths.filter(s => s.trim());
  const weaknesses = overlay.weaknesses.filter(s => s.trim());
  const swInnerHtml = `<div style="position:absolute;left:36px;top:190px;right:36px;bottom:30px;display:flex;gap:40px;">
      <div style="flex:1;min-width:0;">
        <div style="font-size:18px;font-weight:800;color:#4ade80;text-transform:uppercase;letter-spacing:.06em;margin-bottom:18px;">Strengths</div>
        ${strengths.length ? swItemsHtml(strengths, true) : '<span style="color:#4b5468;font-size:18px;">None added.</span>'}
      </div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:18px;font-weight:800;color:#f87171;text-transform:uppercase;letter-spacing:.06em;margin-bottom:18px;">Weaknesses</div>
        ${weaknesses.length ? swItemsHtml(weaknesses, false) : '<span style="color:#4b5468;font-size:18px;">None added.</span>'}
      </div>
    </div>`;
  const leftCardHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${cardY}px;width:${cardW}px;height:${cardH}px;
      box-sizing:border-box;border:1px solid rgba(255,255,255,0.13);border-radius:14px;background:#121621;overflow:hidden;">
      ${styleInnerHtml}
      <div style="position:absolute;left:36px;top:168px;right:36px;height:1px;background:rgba(255,255,255,0.1);"></div>
      ${swInnerHtml}
    </div>`;

  // Radar — bigger, labels laid out via the shared collision-avoidance
  // engine (layoutRadarLabels) so nothing overlaps at a readable size, plus
  // optional dashed benchmark rings for the league's promotion/play-off/
  // relegation bands (each independently toggled in the editor).
  const radarSize = 850;
  const radarX = W - PAGE_MARGIN_X - radarSize;
  const radarY = 158;
  const radarRows = performanceRadarRows(team, allTeams);
  const benchmarks = [];
  if (overlay.showBenchAuto && hasPromoPlayoff) {
    const vals = performanceBenchmarkRows(team, allTeams, 'auto2');
    if (vals) benchmarks.push({ values: vals, color: BENCH_COLORS.auto });
  }
  if (overlay.showBenchPlayoff && hasPromoPlayoff) {
    const vals = performanceBenchmarkRows(team, allTeams, overlay.playoffSize === 8 ? 'playoff8' : 'playoff6');
    if (vals) benchmarks.push({ values: vals, color: BENCH_COLORS.playoff });
  }
  if (overlay.showBenchReleg) {
    const vals = performanceBenchmarkRows(team, allTeams, 'releg3');
    if (vals) benchmarks.push({ values: vals, color: BENCH_COLORS.releg });
  }
  const radarSvg = radarRowsSvg(radarSize, radarSize, radarRows, {
    // labelGap clears the value chip's own box (bigger than the old plain
    // number) so a near-100 wedge's chip never fuses into the next label.
    showValues: true, valueChip: true, valueFontSize: 20, wrapLabels: true, fontSize: 18, fontWeight: 800, wrapChars: 14, labelGap: 48, benchmarks,
  });
  const radarHtml = `<div style="position:absolute;left:${radarX}px;top:${radarY}px;width:${radarSize}px;height:${radarSize}px;">${radarSvg}</div>
      <div style="position:absolute;left:${radarX}px;top:${radarY + radarSize + 14}px;width:${radarSize}px;">
        ${percentileLegendHtml()}${benchLegendHtml(overlay, hasPromoPlayoff)}
      </div>`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="tp-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${perfHeaderHtml(team)}
      ${snapshotHtml}
      ${keyNumbersHtml}
      ${leftCardHtml}
      ${radarHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

function WordCounter({ count, max }) {
  const over = count > max;
  return <span style={{ fontSize: 10, fontWeight: 700, color: over ? '#f87171' : '#5b6478', marginLeft: 6 }}>{count}/{max} words{over ? ' — over limit, will be trimmed' : ''}</span>;
}

export default function TeamPerformancePage({ players, allTeams, initialTeam, onClose, onBack }) {
  const isMobile = useIsMobile();
  const team = initialTeam;
  const [overlay, setOverlay] = useState(emptyPerformanceOverlay());
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!team) return;
    const saved = teamPerformanceStore.load(team);
    setOverlay(saved ? { ...emptyPerformanceOverlay(), ...saved } : emptyPerformanceOverlay());
  }, [team && team.team, team && team.league, team && team.season]);

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => { if (team) teamPerformanceStore.save(team, overlay); };
  const setListItem = (key, i, value) => {
    const next = overlay[key].slice();
    next[i] = value;
    patch({ [key]: next });
  };

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
      const images = await preloadImages(urls.filter(Boolean));
      el = buildTeamPerformanceElement({ team, allTeams, overlay }, { images });
      const cardNode = el.querySelector('#tp-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: BG,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_team_performance.png`);
    } catch (e) {
      console.error('[TeamPerformancePage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  const back = onBack || onClose;
  const hasPromoPlayoff = team ? leagueHasPromoPlayoff(team.league) : false;
  const styleWordCount = wordsOf(overlay.playingStyle).length;

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 400, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Team Performance</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        {!team && <div style={UI.note}>No club selected.</div>}

        {team && (
          <>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Playing style (max 15 words)</label>
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit' }}
                value={overlay.playingStyle} onChange={e => patch({ playingStyle: e.target.value })}
                placeholder="e.g. Direct, vertical build-up in a medium-high defensive block." />
              <WordCounter count={styleWordCount} max={15} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Strengths (up to 5, max 4 words each)</label>
              {overlay.strengths.map((s, i) => (
                <div key={i} style={{ marginBottom: 5 }}>
                  <input style={{ ...UI.input }} value={s}
                    onChange={e => setListItem('strengths', i, e.target.value)} placeholder={`Strength ${i + 1}`} />
                  {s.trim() && <WordCounter count={wordsOf(s).length} max={4} />}
                </div>
              ))}
            </div>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Weaknesses (up to 5, max 4 words each)</label>
              {overlay.weaknesses.map((s, i) => (
                <div key={i} style={{ marginBottom: 5 }}>
                  <input style={{ ...UI.input }} value={s}
                    onChange={e => setListItem('weaknesses', i, e.target.value)} placeholder={`Weakness ${i + 1}`} />
                  {s.trim() && <WordCounter count={wordsOf(s).length} max={4} />}
                </div>
              ))}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Radar reference lines</label>
              {hasPromoPlayoff ? (
                <>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', color: '#c8d2e0', fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={overlay.showBenchAuto} onChange={e => patch({ showBenchAuto: e.target.checked })} />
                    Automatic promotion avg (top 2)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', color: '#c8d2e0', fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={overlay.showBenchPlayoff} onChange={e => patch({ showBenchPlayoff: e.target.checked })} />
                    Play-off avg
                  </label>
                  {overlay.showBenchPlayoff && (
                    <div style={{ display: 'flex', gap: 6, margin: '2px 0 4px 26px' }}>
                      {[6, 8].map(n => (
                        <button key={n} onClick={() => patch({ playoffSize: n })}
                          style={{ padding: '3px 10px', borderRadius: 5, cursor: 'pointer', fontSize: 10.5, fontWeight: 700,
                                   border: `1px solid ${overlay.playoffSize === n ? '#3b7de8' : '#1e2d45'}`,
                                   background: overlay.playoffSize === n ? '#0e2040' : 'transparent',
                                   color: overlay.playoffSize === n ? '#93c5fd' : '#8b98ad' }}>Top {n}</button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div style={UI.note}>Automatic promotion / play-off lines are only available for England 2–5.</div>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', color: '#c8d2e0', fontSize: 12, cursor: 'pointer' }}>
                <input type="checkbox" checked={overlay.showBenchReleg} onChange={e => patch({ showBenchReleg: e.target.checked })} />
                Relegation avg (bottom 3)
              </label>
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? 'Working…' : 'Download Team Performance (1920×1080)'}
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
