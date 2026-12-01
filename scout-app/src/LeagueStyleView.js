// LeagueStyleView.js — Team Index's League Styles view (league-style-v1).
// Reads scout-app/public/league_styles.json (built by Pipeline\
// build_league_styles.py). Reworked 2026-12-01 (second pass): the fixed
// Style/Physicality 2-score map is gone, replaced by two views —
// "Next Move" (a bespoke chart: X = style distance from a chosen league,
// Y = level or physical-score difference from it, banded) and
// "League Scatter" (leagues as a normal ScatterView dataset, any X/Y, same
// controls teams/players get — this is the "replace the one-off map"
// request; ScatterView's own axis pickers are exactly what last round's
// bespoke map deliberately avoided, now wanted back).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScatterView } from './ScatterChart';
import { ensureMontserratEmbedded, MONTSERRAT_EMBED_CSS } from './CoachCard';
import { deliverPng } from './utils';
import { teamPhysicalKey } from './teamPhysical';

const levelColor = (level) => {
  if (level == null) return '#64748b';
  if (level >= 85) return '#22c55e';
  if (level >= 70) return '#4ade80';
  if (level >= 55) return '#facc15';
  if (level >= 40) return '#fb923c';
  return '#f87171';
};
const levelBucket = (level) => {
  if (level == null) return 'none';
  if (level >= 85) return 'elite';
  if (level >= 70) return 'strong';
  if (level >= 55) return 'mid';
  if (level >= 40) return 'weak';
  return 'verylow';
};
const LEVEL_LEGEND = [
  { key: 'elite', label: 'Elite (85+)', color: '#22c55e' },
  { key: 'strong', label: 'Strong (70-84)', color: '#4ade80' },
  { key: 'mid', label: 'Mid (55-69)', color: '#facc15' },
  { key: 'weak', label: 'Weak (40-54)', color: '#fb923c' },
  { key: 'verylow', label: 'Below 40', color: '#f87171' },
];

// Next Move chart's 5 bands — cutoffs come from league_styles.json's own
// meta (0.5/1.5 SD of the relevant spread, computed in the pipeline so the
// frontend never has to recompute statistics to match what was reported).
const BAND_INFO = {
  muchHigher: { label: 'Much higher', color: '#16a34a' },
  higher: { label: 'Higher', color: '#4ade80' },
  similar: { label: 'Similar', color: '#facc15' },
  lower: { label: 'Lower', color: '#fb923c' },
  muchLower: { label: 'Much lower', color: '#ef4444' },
};
function bandOf(diff, cutoffs) {
  if (diff == null || !cutoffs) return null;
  const a = Math.abs(diff);
  if (a <= cutoffs.similar) return 'similar';
  if (a <= cutoffs.higher) return diff > 0 ? 'higher' : 'lower';
  return diff > 0 ? 'muchHigher' : 'muchLower';
}

const NM_W = 1000, NM_H = 620, NM_PAD_L = 60, NM_PAD_R = 130, NM_PAD_T = 20, NM_PAD_B = 50;

export default function LeagueStyleView({ onClose, teamPhysicalAverages = null, teamPhysicalRanks = null }) {
  const [data, setData] = useState(null);
  const [view, setView] = useState('nextmove'); // 'nextmove' | 'scatter'
  const [pivot, setPivot] = useState('');
  const [includePhysical, setIncludePhysical] = useState(false);
  const [yMode, setYMode] = useState('level'); // 'level' | 'physical'
  const [labelAll, setLabelAll] = useState(false);
  const [showWeights, setShowWeights] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [selected, setSelected] = useState(null); // League Scatter's side panel
  const [includePhysicalInSimilar, setIncludePhysicalInSimilar] = useState(false); // side panel's own toggle
  const chartRef = useRef(null);

  useEffect(() => {
    fetch('/league_styles.json').then(r => r.ok ? r.json() : null).then(setData).catch(() => setData(null));
  }, []);

  const leagueNames = useMemo(() => data ? Object.keys(data.leagues).sort() : [], [data]);
  useEffect(() => { if (!pivot && leagueNames.includes('England 1')) setPivot('England 1'); }, [leagueNames, pivot]);

  const styleWeights = useMemo(() => {
    if (!data?.meta?.styleWeights) return [];
    return Object.entries(data.meta.styleWeights).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  }, [data]);

  // ---- Next Move chart data ----
  const nextMove = useMemo(() => {
    if (!data || !pivot || !data.leagues[pivot]) return null;
    const hasBlend = includePhysical && data.distanceMeta.blendOrder.includes(pivot);
    const order = hasBlend ? data.distanceMeta.blendOrder : data.distanceMeta.styleOrder;
    const matrix = hasBlend ? data.blendedDistance : data.styleDistance;
    const pi = order.indexOf(pivot);
    const pivotRec = data.leagues[pivot];
    const rows = order.map((lg, j) => {
      const rec = data.leagues[lg];
      if (!rec) return null;
      const dist = lg === pivot ? 0 : matrix[pi][j];
      const levelDiff = (rec.level != null && pivotRec.level != null) ? round1(rec.level - pivotRec.level) : null;
      const physDiff = (rec.physicalScore != null && pivotRec.physicalScore != null) ? round1(rec.physicalScore - pivotRec.physicalScore) : null;
      return { league: lg, dist, levelDiff, physDiff, level: rec.level };
    }).filter(Boolean);
    const ranked = [...rows].filter(r => r.league !== pivot).sort((a, b) => a.dist - b.dist);
    const topSet = new Set(ranked.slice(0, 10).map(r => r.league));
    return { rows, topSet, hasBlend, requestedBlend: includePhysical, pivotHasBlend: data.distanceMeta.blendOrder.includes(pivot) };
  }, [data, pivot, includePhysical]);

  const yVal = r => yMode === 'level' ? r.levelDiff : r.physDiff;
  const cutoffs = data?.meta ? (yMode === 'level' ? data.meta.levelBandCutoffs : data.meta.physicalBandCutoffs) : null;

  const exportPng = async () => {
    if (!chartRef.current) return;
    setExportBusy(true);
    try {
      await ensureMontserratEmbedded();
      const { toPng } = await import('html-to-image');
      const opts = { pixelRatio: 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, backgroundColor: '#0a0f1a' };
      await toPng(chartRef.current, opts);
      const dataUrl = await toPng(chartRef.current, opts);
      if (dataUrl) await deliverPng(dataUrl, `next_move_${pivot.replace(/\W+/g, '_')}.png`);
    } finally { setExportBusy(false); }
  };

  // ---- League Scatter (item 2) ----
  const scatterItems = useMemo(() => data ? Object.entries(data.leagues).map(([league, rec]) => ({ league, ...rec })) : [], [data]);
  const styleIdxOf = useMemo(() => data ? new Map(data.distanceMeta.styleOrder.map((lg, i) => [lg, i])) : new Map(), [data]);
  const blendIdxOf = useMemo(() => data ? new Map(data.distanceMeta.blendOrder.map((lg, i) => [lg, i])) : new Map(), [data]);
  const scatterPivotHasBlend = blendIdxOf.has(pivot);

  const buildFields = useMemo(() => () => {
    if (!data) return [];
    const pivotRec = data.leagues[pivot];
    const fields = [
      { key: 'level', group: 'Overview', label: 'League strength', short: 'Strength', neutral: true, get: l => l.level ?? null },
      { key: 'styleScore', group: 'Overview', label: 'Style score', short: 'Style', neutral: true, get: l => l.styleScore ?? null },
      { key: 'physicalScore', group: 'Overview', label: 'League Physical Score', short: 'Physical', neutral: true, get: l => l.physicalScore ?? null },
    ];
    if (pivot && pivotRec) {
      fields.push(
        { key: 'styleDist', group: `From ${pivot}`, label: `Style distance from ${pivot}`, short: 'Style dist.', neutral: true, get: l => {
          if (l.league === pivot) return 0;
          const i = styleIdxOf.get(pivot), j = styleIdxOf.get(l.league);
          return (i == null || j == null) ? null : data.styleDistance[i][j];
        } },
        { key: 'levelDiff', group: `From ${pivot}`, label: `Level diff from ${pivot}`, short: 'Level diff', neutral: true, get: l => (l.level != null && pivotRec.level != null) ? round1(l.level - pivotRec.level) : null },
        { key: 'physDiff', group: `From ${pivot}`, label: `Physical diff from ${pivot}`, short: 'Phys diff', neutral: true, get: l => (l.physicalScore != null && pivotRec.physicalScore != null) ? round1(l.physicalScore - pivotRec.physicalScore) : null },
      );
    }
    for (const dim of data.meta.dims) {
      fields.push({ key: 'dim:' + dim, group: 'Style dimensions (raw)', label: dim, short: dim, neutral: true, get: l => l.dims?.[dim] ?? null });
    }
    for (const m of data.meta.physicalDims) {
      const key = m.replace(/ /g, '_');
      fields.push({ key: 'phys:' + key, group: 'Physical averages (raw)', label: m, short: m, neutral: true, get: l => l.physicalRaw?.[key] ?? null });
    }
    return fields;
  }, [data, pivot, styleIdxOf]);

  const colorModes = useMemo(() => [['level', 'League level']], []);
  const colorOf = (l) => ({ g: levelBucket(l.level), color: levelColor(l.level) });
  const legendBase = () => LEVEL_LEGEND;

  const selectedTeamsPhysical = useMemo(() => {
    if (!selected || !teamPhysicalAverages || !teamPhysicalRanks) return [];
    const lower = selected.league.toLowerCase();
    const recs = [...teamPhysicalAverages.values()].filter(r => r.league === lower);
    if (!recs.length) return [];
    const latestSeason = recs.map(r => r.season).sort().reverse()[0];
    return recs.filter(r => r.season === latestSeason)
      .map(r => ({ ...r, grade: teamPhysicalRanks.get(teamPhysicalKey(r.team, r.league, r.season))?.athleticGrade?.pct ?? null }))
      .filter(r => r.grade != null)
      .sort((a, b) => b.grade - a.grade);
  }, [selected, teamPhysicalAverages, teamPhysicalRanks]);
  const similarList = includePhysicalInSimilar && selected?.similarPhysical ? selected.similarPhysical : (selected?.similar || []);

  if (!data) {
    return <div style={{ padding: 24, color: '#94a3b8', fontSize: 12 }}>Loading league styles…</div>;
  }

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #1e2d45', flexWrap: 'wrap' }}>
          <button onClick={() => setView('nextmove')} style={navBtn(view === 'nextmove')}>Next Move</button>
          <button onClick={() => setView('scatter')} style={navBtn(view === 'scatter')}>League Scatter</button>
          <span style={{ fontSize: 9.5, color: '#475569' }}>
            Style similarity, for scouting pools. Not a predictor of how a player adapts.
          </span>
          <button onClick={() => setShowWeights(v => !v)} style={{ ...navBtn(showWeights), marginLeft: 'auto' }}>What's in the Style score?</button>
        </div>

        {showWeights && (
          <div style={{ padding: '10px 16px', borderBottom: '1px solid #1e2d45', background: '#0a0f1a' }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              What's in the Style score — PC1 of all 17 dimensions, explains {(data.meta.styleScoreVariance * 100).toFixed(1)}% of the variance across leagues
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '2px 16px' }}>
              {styleWeights.map(([dim, w]) => (
                <div key={dim} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, padding: '2px 0' }}>
                  <span style={{ color: '#94a3b8', flex: 1 }}>{dim}</span>
                  <div style={{ width: 80, height: 6, background: '#131c2e', borderRadius: 3, position: 'relative' }}>
                    <div style={{ position: 'absolute', top: 0, bottom: 0, [w >= 0 ? 'left' : 'right']: '50%', width: `${Math.min(50, Math.abs(w) * 100)}%`, background: w >= 0 ? '#60a5fa' : '#fb923c', borderRadius: 3 }} />
                  </div>
                  <span style={{ color: w >= 0 ? '#60a5fa' : '#fb923c', fontWeight: 700, width: 48, textAlign: 'right' }}>{w >= 0 ? 'Poss.' : 'Direct'}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'nextmove' ? (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #1e2d45', flexWrap: 'wrap' }}>
              <label style={{ fontSize: 10.5, color: '#94a3b8' }}>Measured from:</label>
              <select value={pivot} onChange={e => setPivot(e.target.value)} style={selStyle}>
                <option value="">Pick a league…</option>
                {leagueNames.map(lg => <option key={lg} value={lg}>{lg}</option>)}
              </select>
              <label style={chk(includePhysical)} onClick={() => setIncludePhysical(v => !v)}>
                <input type="checkbox" checked={includePhysical} onChange={() => {}} /> Include physical in similarity
              </label>
              <label style={chk(yMode === 'physical')} onClick={() => setYMode(m => m === 'level' ? 'physical' : 'level')}>
                <input type="checkbox" checked={yMode === 'physical'} onChange={() => {}} /> Y = Physical score diff
              </label>
              <label style={chk(labelAll)} onClick={() => setLabelAll(v => !v)}>
                <input type="checkbox" checked={labelAll} onChange={() => {}} /> Label all
              </label>
              <button onClick={exportPng} disabled={exportBusy || !nextMove} style={{ ...navBtn(false), marginLeft: 'auto' }}>
                {exportBusy ? 'Exporting…' : '↓ Download PNG'}
              </button>
            </div>
            {!nextMove ? (
              <div style={{ padding: 24, color: '#64748b', fontSize: 12 }}>Pick a league above to measure every other league's style distance and level from it.</div>
            ) : (
              <NextMoveChart nextMove={nextMove} pivot={pivot} yMode={yMode} cutoffs={cutoffs} labelAll={labelAll}
                onPickLeague={setPivot} chartRef={chartRef} />
            )}
          </div>
        ) : (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #1e2d45', flexWrap: 'wrap' }}>
              <label style={{ fontSize: 10.5, color: '#94a3b8' }}>Distance/diff from:</label>
              <select value={pivot} onChange={e => setPivot(e.target.value)} style={selStyle}>
                <option value="">(none)</option>
                {leagueNames.map(lg => <option key={lg} value={lg}>{lg}</option>)}
              </select>
              {pivot && !scatterPivotHasBlend && <span style={{ fontSize: 9.5, color: '#475569' }}>({pivot} has no physical coverage for the blend)</span>}
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              <ScatterView
                items={scatterItems} idOf={l => l.league} nameOf={l => l.league} subOf={l => `Level ${l.level ?? '—'}`}
                tooltipLines={l => [`Level ${l.level ?? '—'} · Style ${l.styleScore ?? '—'} · Physical ${l.physicalScore ?? '—'}`]}
                buildFields={buildFields} defaultX="styleScore" defaultY="physicalScore" metricLabel="League metric"
                colorModes={colorModes} colorOf={colorOf} legendBase={legendBase} scoreQuad={null} targetTiers={null}
                groups={[]} noun="league" openLabel="View similar leagues" onSelect={setSelected} selectOnClick
                onClose={onClose} contextLabel={`${scatterItems.length} leagues`}
                defaultMedianOn={false} defaultSample={scatterItems.length}
              />
            </div>
          </div>
        )}
      </div>
      {view === 'scatter' && selected && (
        <div style={{ width: 320, flexShrink: 0, borderLeft: '1px solid #1e2d45', padding: '14px 16px', background: '#0a0f1a', overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc' }}>{selected.league}</div>
            <button onClick={() => setSelected(null)} style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#94a3b8', fontSize: 11, padding: '2px 7px', cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ fontSize: 10.5, color: '#64748b', marginBottom: 6 }}>Level {selected.level ?? '—'} · {selected.teams ?? '—'} teams</div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Style <b style={{ color: '#60a5fa', fontSize: 15 }}>{selected.styleScore ?? '—'}</b></div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Physical <b style={{ color: '#facc15', fontSize: 15 }}>{selected.physicalScore ?? '—'}</b></div>
          </div>
          {selected.styleTopDims && (
            <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 12 }}>
              Driven by: {selected.styleTopDims.map(d => d.label).join(', ')}
            </div>
          )}
          <button onClick={() => setPivot(selected.league)} style={{ ...navBtn(false), marginBottom: 10 }}>Measure Next Move from here</button>
          {selected.similarPhysical && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: '#94a3b8', cursor: 'pointer', marginBottom: 8 }} onClick={() => setIncludePhysicalInSimilar(v => !v)}>
              <input type="checkbox" checked={includePhysicalInSimilar} onChange={() => {}} /> Include physical in similarity
            </label>
          )}
          {selected.similar && (
            <>
              <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                Top 10 most similar leagues (full model{includePhysicalInSimilar && selected.similarPhysical ? ' + physical' : ''})
              </div>
              {similarList.map((s, i) => (
                <div key={s.league} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #131c2e', fontSize: 11 }}>
                  <span style={{ color: '#e2e8f4' }}>{i + 1}. {s.league}</span>
                  <span style={{ color: '#60a5fa', fontWeight: 700 }}>{s.similarity}%</span>
                </div>
              ))}
            </>
          )}
          {selectedTeamsPhysical.length > 0 && (
            <>
              <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '16px 0 6px' }}>
                Teams by physical grade ({selectedTeamsPhysical[0].season})
              </div>
              {selectedTeamsPhysical.map((t, i) => (
                <div key={t.team} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #131c2e', fontSize: 11 }}>
                  <span style={{ color: '#e2e8f4' }}>{i + 1}. {t.team}</span>
                  <span style={{ color: '#facc15', fontWeight: 700 }}>{t.grade}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function round1(v) { return v == null ? null : Math.round(v * 10) / 10; }
const navBtn = (active) => ({ fontSize: 10.5, padding: '3px 9px', borderRadius: 5, cursor: 'pointer', border: `1px solid ${active ? '#3b7de8' : '#1e2d45'}`, background: active ? '#0e2040' : 'none', color: active ? '#93c5fd' : '#94a3b8' });
const chk = (active) => ({ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: active ? '#93c5fd' : '#94a3b8', cursor: 'pointer' });
const selStyle = { background: '#0d1220', border: '1px solid #1e2d45', borderRadius: 5, color: '#e2e8f4', padding: '3px 7px', fontSize: 11 };

// ---- Next Move chart (item 1) — bespoke SVG, same visual language as the
// rest of this page. Dynamic axis domains (not a fixed 0-100) so outlier
// leagues (e.g. a very distant USA/Canada-type league) never clip at the
// edge — padding is proportional to the real data range, plus generous
// right-margin for labels, with per-dot label-side flipping near the edge. ----
function NextMoveChart({ nextMove, pivot, yMode, cutoffs, labelAll, onPickLeague, chartRef }) {
  const [hoverLg, setHoverLg] = useState(null);
  const { rows, topSet, hasBlend, requestedBlend, pivotHasBlend } = nextMove;
  const yv = r => yMode === 'level' ? r.levelDiff : r.physDiff;
  const plottable = rows.filter(r => yv(r) != null);

  const xs = plottable.map(r => r.dist);
  const ys = plottable.map(r => yv(r));
  const xMax = Math.max(1, ...xs);
  const xPad = xMax * 0.08;
  const xMin = -xPad, xDomainMax = xMax + xPad;
  const yMin0 = Math.min(0, ...ys), yMax0 = Math.max(0, ...ys);
  const yPad = Math.max(2, (yMax0 - yMin0) * 0.12);
  const yMin = yMin0 - yPad, yMax = yMax0 + yPad;

  const plotX = v => NM_PAD_L + ((v - xMin) / (xDomainMax - xMin)) * (NM_W - NM_PAD_L - NM_PAD_R);
  const plotY = v => NM_H - NM_PAD_B - ((v - yMin) / (yMax - yMin)) * (NM_H - NM_PAD_T - NM_PAD_B);

  const bandEdges = cutoffs ? [-Infinity, -cutoffs.higher, -cutoffs.similar, cutoffs.similar, cutoffs.higher, Infinity] : null;
  const bandKeys = ['muchLower', 'lower', 'similar', 'higher', 'muchHigher'];

  const titleY = yMode === 'level' ? 'Level = difference in league strength.' : 'Physical = difference in League Physical Score.';

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div ref={chartRef} style={{ background: '#0a0f1a', padding: '10px 10px 6px' }}>
        <div style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, color: '#e2e8f4', marginBottom: 2 }}>
          Measured from {pivot}. {titleY}
        </div>
        {requestedBlend && !pivotHasBlend && (
          <div style={{ textAlign: 'center', fontSize: 10, color: '#64748b', marginBottom: 4 }}>{pivot} has no physical.json coverage — showing style-only distance.</div>
        )}
        <svg width={NM_W} height={NM_H} style={{ display: 'block', margin: '0 auto', maxWidth: '100%', height: 'auto' }} viewBox={`0 0 ${NM_W} ${NM_H}`}>
          {bandEdges && bandKeys.map((key, i) => {
            const lo = Math.max(bandEdges[i], yMin), hi = Math.min(bandEdges[i + 1], yMax);
            if (hi <= lo) return null;
            const y1 = plotY(hi), y2 = plotY(lo);
            return (
              <g key={key}>
                <rect x={NM_PAD_L} y={y1} width={NM_W - NM_PAD_L - NM_PAD_R} height={y2 - y1} fill={BAND_INFO[key].color} opacity={0.07} />
                <text x={NM_W - NM_PAD_R + 6} y={(y1 + y2) / 2 + 3} fontSize="10" fill={BAND_INFO[key].color} fontWeight="700">{BAND_INFO[key].label}</text>
              </g>
            );
          })}
          <line x1={NM_PAD_L} y1={plotY(0)} x2={NM_W - NM_PAD_R} y2={plotY(0)} stroke="#334155" strokeWidth={1} strokeDasharray="3,3" />
          <line x1={plotX(0)} y1={NM_PAD_T} x2={plotX(0)} y2={NM_H - NM_PAD_B} stroke="#334155" strokeWidth={1} strokeDasharray="3,3" />
          <text x={(NM_PAD_L + NM_W - NM_PAD_R) / 2} y={NM_H - 14} textAnchor="middle" fill="#64748b" fontSize="12" fontWeight="600">Style distance from {pivot} (0 = identical)</text>
          <text x={18} y={(NM_PAD_T + NM_H - NM_PAD_B) / 2} textAnchor="middle" fill="#64748b" fontSize="12" fontWeight="600" transform={`rotate(-90, 18, ${(NM_PAD_T + NM_H - NM_PAD_B) / 2})`}>{yMode === 'level' ? 'Level difference' : 'Physical score difference'}</text>
          {plottable.map(r => {
            const x = plotX(r.dist), y = plotY(yv(r));
            const band = bandOf(yv(r), cutoffs);
            const isPivot = r.league === pivot;
            const big = isPivot || (topSet.has(r.league) && ['similar', 'higher', 'muchHigher'].includes(band));
            const isHover = hoverLg === r.league;
            const showLabel = labelAll || big || isHover;
            const flipLabel = x > NM_W - NM_PAD_R - 90;
            const color = isPivot ? '#fff' : (band ? BAND_INFO[band].color : '#64748b');
            return (
              <g key={r.league} onClick={() => onPickLeague(r.league)} onMouseEnter={() => setHoverLg(r.league)} onMouseLeave={() => setHoverLg(h => h === r.league ? null : h)} style={{ cursor: 'pointer' }}>
                <circle cx={x} cy={y} r={isPivot ? 7 : big ? 5.5 : 2.8} fill={color} opacity={big || isPivot ? 1 : 0.45} stroke={isHover ? '#fff' : 'none'} strokeWidth={1.2} />
                {showLabel && (
                  <text x={flipLabel ? x - 7 : x + 7} y={y + 3} textAnchor={flipLabel ? 'end' : 'start'} fontSize={big || isPivot ? 11 : 9.5} fill={isHover ? '#f8fafc' : '#cbd5e1'} fontWeight={big || isPivot ? 700 : 400}>{r.league}</text>
                )}
              </g>
            );
          })}
        </svg>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap', marginTop: 4, paddingBottom: 6 }}>
          <span style={{ fontSize: 10.5, color: '#94a3b8' }}>Big dots = most similar &amp; similar-or-higher level</span>
          <span style={{ fontSize: 9.5, color: '#334155' }}>Data: Wyscout, Sofascore · {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </div>
      </div>
    </div>
  );
}
