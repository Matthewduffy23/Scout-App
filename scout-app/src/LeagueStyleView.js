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
// Reworked AGAIN 2026-12-01 (third pass, release-dec item 1): Next Move's own
// bespoke SVG is gone too — it's now a ScatterView instance, same as League
// Scatter, so it gets every ScatterView feature for free (label collision +
// label lines, PNG export with Dark/Light, Names/Single-highlight, search,
// highlight chips, …). The banded shading/labels it relied on moved into
// ScatterChart.js itself as a generic `field.customBands` mechanism (see
// drawScatter's `shade === 'yCustom'` branch) so it isn't a one-off hack
// bolted onto a shared file — any future field can carry its own bands the
// same way. Pivot + "most similar, similar-or-higher" highlighting now rides
// ScatterView's own highlight mechanism via the new `autoHighlightIds` prop
// (a caller-computed recommended set that re-applies whenever its identity
// changes, but never fights a highlight the user picks by hand in between).
// A "Table" toggle alongside the chart shows the same pivot-relative rows as
// a sortable table, per item 1's own ask.
import React, { useEffect, useMemo, useState } from 'react';
import { ScatterView, HL_MAX } from './ScatterChart';
import { teamPhysicalKey } from './teamPhysical';
import { leagueToBand, leagueToRegion } from './constants';
import { leagueLogo, leagueFlag } from './cardAssets';

// Same bare/lowercase league-name normalization every other cross-reference
// on this page already uses (teamPhysical.js's normLeague) — matches a team
// roster row's `.league` (any casing/period convention) to league_styles.
// json's own bare keys.
const normLeagueName = l => String(l || '').trim().replace(/\.$/, '').toLowerCase();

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

// Next Move's 5 bands — cutoffs come from league_styles.json's own meta
// (0.5/1.5 SD of the relevant spread, computed in the pipeline so the
// frontend never has to recompute statistics to match what was reported).
const BAND_INFO = {
  muchHigher: { label: 'Much higher', color: '#16a34a' },
  higher: { label: 'Higher', color: '#4ade80' },
  similar: { label: 'Similar', color: '#facc15' },
  lower: { label: 'Lower', color: '#fb923c' },
  muchLower: { label: 'Much lower', color: '#ef4444' },
};
const BAND_ORDER = ['muchLower', 'lower', 'similar', 'higher', 'muchHigher'];
function bandOf(diff, cutoffs) {
  if (diff == null || !cutoffs) return null;
  const a = Math.abs(diff);
  if (a <= cutoffs.similar) return 'similar';
  if (a <= cutoffs.higher) return diff > 0 ? 'higher' : 'lower';
  return diff > 0 ? 'muchHigher' : 'muchLower';
}
// cutoffs {similar, higher} -> a field.customBands def (edges/colors/labels),
// symmetric around 0 — see ScatterChart.js's drawScatter 'yCustom' shading.
function bandsFromCutoffs(cutoffs) {
  if (!cutoffs) return null;
  return {
    edges: [-Infinity, -cutoffs.higher, -cutoffs.similar, cutoffs.similar, cutoffs.higher, Infinity],
    colors: BAND_ORDER.map(k => BAND_INFO[k].color),
    labels: BAND_ORDER.map(k => BAND_INFO[k].label),
  };
}

export default function LeagueStyleView({ onClose, teamPhysicalAverages = null, teamPhysicalRanks = null, includedLeagues = null, teams = [] }) {
  const [data, setData] = useState(null);
  const [view, setView] = useState('nextmove'); // 'nextmove' | 'scatter'
  const [nmView, setNmView] = useState('chart'); // 'chart' | 'table' — Next Move only
  const [pivot, setPivot] = useState('');
  const [includePhysical, setIncludePhysical] = useState(false);
  const [yMode, setYMode] = useState('level'); // 'level' | 'physical'
  const [showWeights, setShowWeights] = useState(false);
  const [selected, setSelected] = useState(null); // League Scatter's side panel
  const [includePhysicalInSimilar, setIncludePhysicalInSimilar] = useState(false); // side panel's own toggle
  const [tableSort, setTableSort] = useState({ col: 'dist', asc: true });
  // Auto-highlight (item 3b, 2026-12-02): off by default — the pivot alone is
  // always highlighted once picked (item 3a), the "most similar" extras only
  // join in when this is switched on.
  const [autoHL, setAutoHL] = useState(false);
  const [autoHLCount, setAutoHLCount] = useState(5); // 3 | 5 | 10

  useEffect(() => {
    fetch('/league_styles.json').then(r => r.ok ? r.json() : null).then(setData).catch(() => setData(null));
  }, []);

  // Sidebar filters (item 1): Team Index's Leagues/Bands/Regions/presets —
  // `includedLeagues` is a Set of bare league names (league_styles.json's own
  // key format, no trailing period) TeamIndex computes from those three
  // filters. Omitted (null): every league in league_styles.json, unchanged
  // from before this prop existed.
  const inScope = lg => !includedLeagues || includedLeagues.has(lg);
  const leagueNames = useMemo(() => data ? Object.keys(data.leagues).filter(inScope).sort() : [], [data, includedLeagues]);
  // "Measured from" defaults to None (item 3a) — no auto-pick. A pivot the
  // sidebar filters just excluded can't stay selected.
  useEffect(() => { if (pivot && !leagueNames.includes(pivot)) setPivot(''); }, [pivot, leagueNames]);

  const styleWeights = useMemo(() => {
    if (!data?.meta?.styleWeights) return [];
    return Object.entries(data.meta.styleWeights).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  }, [data]);

  const levelBands = useMemo(() => bandsFromCutoffs(data?.meta?.levelBandCutoffs), [data]);
  const physBands = useMemo(() => bandsFromCutoffs(data?.meta?.physicalBandCutoffs), [data]);
  const cutoffsNow = data?.meta ? (yMode === 'level' ? data.meta.levelBandCutoffs : data.meta.physicalBandCutoffs) : null;

  // ---- Shared leagues-as-points dataset (both views; filtered to the sidebar's scope) ----
  const scatterItems = useMemo(() => data ? Object.entries(data.leagues).filter(([lg]) => inScope(lg)).map(([league, rec]) => ({ league, ...rec })) : [],
    [data, includedLeagues]);
  const styleIdxOf = useMemo(() => data ? new Map(data.distanceMeta.styleOrder.map((lg, i) => [lg, i])) : new Map(), [data]);
  const blendIdxOf = useMemo(() => data ? new Map(data.distanceMeta.blendOrder.map((lg, i) => [lg, i])) : new Map(), [data]);
  const scatterPivotHasBlend = blendIdxOf.has(pivot);

  // Fields both ScatterView instances share. "Include physical in similarity"
  // switches styleDist's own matrix (style-only vs blended) for either view —
  // the Next Move toolbar's own checkbox is just the one visible control for it.
  const buildFields = useMemo(() => () => {
    if (!data) return [];
    const pivotRec = data.leagues[pivot];
    const hasBlend = includePhysical && pivot && data.distanceMeta.blendOrder.includes(pivot);
    const order = hasBlend ? data.distanceMeta.blendOrder : data.distanceMeta.styleOrder;
    const idxOf = hasBlend ? blendIdxOf : styleIdxOf;
    const matrix = hasBlend ? data.blendedDistance : data.styleDistance;
    const fields = [
      { key: 'level', group: 'Overview', label: 'League strength', short: 'Strength', neutral: true, get: l => l.level ?? null },
      { key: 'styleScore', group: 'Overview', label: 'Style score', short: 'Style', neutral: true, get: l => l.styleScore ?? null },
      { key: 'physicalScore', group: 'Overview', label: 'League Physical Score', short: 'Physical', neutral: true, get: l => l.physicalScore ?? null },
    ];
    if (pivot && pivotRec) {
      fields.push(
        { key: 'styleDist', group: `From ${pivot}`, label: `Style distance from ${pivot}`, short: 'Style dist.', neutral: true, get: l => {
          if (l.league === pivot) return 0;
          const i = idxOf.get(pivot), j = idxOf.get(l.league);
          return (i == null || j == null) ? null : matrix[i][j];
        } },
        { key: 'levelDiff', group: `From ${pivot}`, label: `Level diff from ${pivot}`, short: 'Level diff', neutral: true,
          customBands: levelBands, get: l => (l.level != null && pivotRec.level != null) ? round1(l.level - pivotRec.level) : null },
        { key: 'physDiff', group: `From ${pivot}`, label: `Physical diff from ${pivot}`, short: 'Phys diff', neutral: true,
          customBands: physBands, get: l => (l.physicalScore != null && pivotRec.physicalScore != null) ? round1(l.physicalScore - pivotRec.physicalScore) : null },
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
  }, [data, pivot, styleIdxOf, blendIdxOf, includePhysical, levelBands, physBands]);

  const colorModes = useMemo(() => [['level', 'League level']], []);
  const colorOf = (l) => ({ g: levelBucket(l.level), color: levelColor(l.level) });
  const legendBase = () => LEVEL_LEGEND;

  // ---- Next Move: pivot-relative rows, used for the auto-highlight set and the Table view ----
  const nmRows = useMemo(() => {
    if (!data || !pivot || !data.leagues[pivot]) return [];
    const hasBlend = includePhysical && data.distanceMeta.blendOrder.includes(pivot);
    const order = hasBlend ? data.distanceMeta.blendOrder : data.distanceMeta.styleOrder;
    const idxOf = hasBlend ? blendIdxOf : styleIdxOf;
    const matrix = hasBlend ? data.blendedDistance : data.styleDistance;
    const pivotRec = data.leagues[pivot];
    return scatterItems.map(l => {
      const i = idxOf.get(pivot), j = idxOf.get(l.league);
      const dist = l.league === pivot ? 0 : (i == null || j == null ? null : matrix[i][j]);
      const levelDiff = (l.level != null && pivotRec.level != null) ? round1(l.level - pivotRec.level) : null;
      const physDiff = (l.physicalScore != null && pivotRec.physicalScore != null) ? round1(l.physicalScore - pivotRec.physicalScore) : null;
      return { ...l, dist, levelDiff, physDiff };
    });
  }, [data, pivot, includePhysical, scatterItems, styleIdxOf, blendIdxOf]);
  const requestedBlend = includePhysical, pivotHasBlend = blendIdxOf.has(pivot);

  // Pivot alone is always highlighted once picked (item 3a); "most similar,
  // similar-or-higher" extras (old bespoke chart's "big dots") only join in
  // when Auto-highlight is on (item 3b) — fed to ScatterView's
  // autoHighlightIds, which re-applies whenever this array's identity
  // changes, never fighting a highlight picked by hand in between.
  const nmAutoHighlight = useMemo(() => {
    if (!pivot) return [];
    if (!autoHL || !nmRows.length) return [pivot];
    const yv = r => yMode === 'level' ? r.levelDiff : r.physDiff;
    const ranked = nmRows.filter(r => r.league !== pivot && yv(r) != null).sort((a, b) => a.dist - b.dist);
    const topSet = new Set(ranked.slice(0, autoHLCount).map(r => r.league));
    const okBands = new Set(['similar', 'higher', 'muchHigher']);
    const extra = ranked.filter(r => topSet.has(r.league) && okBands.has(bandOf(yv(r), cutoffsNow))).map(r => r.league);
    return [pivot, ...extra].slice(0, HL_MAX);
  }, [nmRows, yMode, pivot, cutoffsNow, autoHL, autoHLCount]);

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
              <label style={chk(autoHL)} onClick={() => setAutoHL(v => !v)}>
                <input type="checkbox" checked={autoHL} onChange={() => {}} /> Auto-highlight similar
              </label>
              {autoHL && (
                <div style={{ display: 'flex', gap: 0 }}>
                  {[3, 5, 10].map((n, i) => (
                    <button key={n} onClick={() => setAutoHLCount(n)} style={{ ...navBtn(autoHLCount === n), borderRadius: i === 0 ? '5px 0 0 5px' : i === 2 ? '0 5px 5px 0' : 0 }}>{n}</button>
                  ))}
                </div>
              )}
              {requestedBlend && pivot && !pivotHasBlend && (
                <span style={{ fontSize: 9.5, color: '#475569' }}>({pivot} has no physical.json coverage — showing style-only distance)</span>
              )}
              <div style={{ display: 'flex', gap: 0, marginLeft: 'auto' }}>
                {[['chart', 'Chart'], ['table', 'Table']].map(([k, l], i) => (
                  <button key={k} onClick={() => setNmView(k)} style={{ ...navBtn(nmView === k), borderRadius: i ? '0 5px 5px 0' : '5px 0 0 5px' }}>{l}</button>
                ))}
              </div>
            </div>
            {nmView === 'table' ? (
              <NextMoveTable rows={pivot ? nmRows : scatterItems} pivot={pivot} data={data} sort={tableSort} setSort={setTableSort} teams={teams} />
            ) : (
              <div style={{ flex: 1, minHeight: 0 }}>
                <ScatterView
                  key={pivot ? 'pivot' : 'none'}
                  items={scatterItems} idOf={l => l.league} nameOf={l => l.league} subOf={l => `Level ${l.level ?? '—'}`}
                  tooltipLines={l => [`Level ${l.level ?? '—'} · Style ${l.styleScore ?? '—'} · Physical ${l.physicalScore ?? '—'}`]}
                  buildFields={buildFields}
                  defaultX={pivot ? 'styleDist' : 'styleScore'}
                  defaultY={pivot ? (yMode === 'level' ? 'levelDiff' : 'physDiff') : 'physicalScore'}
                  metricLabel="League metric" colorModes={colorModes} colorOf={colorOf} legendBase={legendBase} strengthOf={l => l.level} labelStorageKey="leaguestyles-nextmove"
                  scoreQuad={null} targetTiers={null} groups={[]} noun="league" openLabel="Measure Next Move from here"
                  onSelect={l => setPivot(l.league)} selectOnClick autoHighlightIds={nmAutoHighlight}
                  contextLabel={`${scatterItems.length} leagues`}
                  defaultMedianOn={false} defaultSample={scatterItems.length}
                />
              </div>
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
                colorModes={colorModes} colorOf={colorOf} legendBase={legendBase} strengthOf={l => l.level} scoreQuad={null} targetTiers={null}
                groups={[]} noun="league" openLabel="View similar leagues" onSelect={setSelected} selectOnClick labelStorageKey="leaguestyles-scatter"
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
          <button onClick={() => { setPivot(selected.league); setView('nextmove'); setNmView('chart'); }} style={{ ...navBtn(false), marginBottom: 10 }}>Measure Next Move from here</button>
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

// ---- Next Move's Table view (item 1): same pivot-relative rows the chart
// plots, as a sortable table — League/Strength/Level diff/Style distance/
// Style score/Physical index, plus every raw style + physical dimension. ----
// League table (item 3c) — same look as Team Index/Scout Index's own tables:
// badge/logo (country flag fallback), a coloured Overall-quality badge (same
// convention levelColor/LEVEL_LEGEND already use everywhere else on this
// page), Band/Region, team count, Style/Physical index, Level diff + Style
// distance (only meaningful once a pivot is picked), and per-league team
// averages (score/age/squad MV) built from the sidebar-filtered roster
// Team Index passes down. Sortable, with its own Columns chooser, and
// already filtered to the sidebar's scope (the same `rows` the chart plots).
const LEAGUE_TABLE_DEFAULT_COLS = ['level', 'band', 'region', 'teams', 'styleScore', 'physicalScore', 'avgScore', 'avgAge', 'avgMV'];
function NextMoveTable({ rows, pivot, data, sort, setSort, teams = [] }) {
  const teamAgg = useMemo(() => {
    const m = new Map();
    for (const t of teams) {
      const key = normLeagueName(t.league);
      let a = m.get(key);
      if (!a) { a = { n: 0, score: 0, scoreN: 0, age: 0, ageN: 0, mv: 0, mvN: 0 }; m.set(key, a); }
      a.n++;
      if (t.score != null) { a.score += t.score; a.scoreN++; }
      if (t.avgAge != null) { a.age += t.avgAge; a.ageN++; }
      if (t.totalMV != null) { a.mv += t.totalMV; a.mvN++; }
    }
    return m;
  }, [teams]);
  const aggFor = lg => teamAgg.get(normLeagueName(lg));

  const [hiddenCols, setHiddenCols] = useState(() => new Set());
  const [showColPicker, setShowColPicker] = useState(false);

  const cols = useMemo(() => {
    const base = [
      { key: 'level', label: 'Overall', get: r => r.level },
      { key: 'band', label: 'Band', get: r => leagueToBand(r.league + '.'), str: true },
      { key: 'region', label: 'Region', get: r => leagueToRegion(r.league + '.'), str: true },
      { key: 'teams', label: 'Teams', get: r => r.teams },
      { key: 'styleScore', label: 'Style score', get: r => r.styleScore },
      { key: 'physicalScore', label: 'Physical index', get: r => r.physicalScore },
      ...(pivot ? [
        { key: 'levelDiff', label: 'Level diff', get: r => r.levelDiff },
        { key: 'dist', label: 'Style distance', get: r => r.dist },
      ] : []),
      { key: 'avgScore', label: 'Avg team score', get: r => aggFor(r.league)?.scoreN ? aggFor(r.league).score / aggFor(r.league).scoreN : null },
      { key: 'avgAge', label: 'Avg age', get: r => aggFor(r.league)?.ageN ? aggFor(r.league).age / aggFor(r.league).ageN : null },
      { key: 'avgMV', label: 'Avg squad MV', get: r => aggFor(r.league)?.mvN ? aggFor(r.league).mv / aggFor(r.league).mvN : null, fmt: v => `£${(v / 1e6).toFixed(1)}m` },
    ];
    const dims = (data.meta.dims || []).map(d => ({ key: 'dim:' + d, label: d, get: r => r.dims?.[d], extra: true }));
    const phys = (data.meta.physicalDims || []).map(m => { const k = m.replace(/ /g, '_'); return { key: 'phys:' + k, label: m, get: r => r.physicalRaw?.[k], extra: true }; });
    return [...base, ...dims, ...phys];
  }, [data, pivot, teamAgg]);
  const visibleCols = cols.filter(c => !hiddenCols.has(c.key));
  const sorted = useMemo(() => {
    const col = cols.find(c => c.key === sort.col) || cols[0];
    const arr = [...rows];
    arr.sort((a, b) => {
      const av = col.get(a), bv = col.get(b);
      if (av == null) return bv == null ? 0 : 1;
      if (bv == null) return -1;
      if (col.str) return sort.asc ? String(av).localeCompare(bv) : String(bv).localeCompare(av);
      return sort.asc ? av - bv : bv - av;
    });
    return arr;
  }, [rows, cols, sort]);
  const onSort = key => setSort(s => s.col === key ? { col: key, asc: !s.asc } : { col: key, asc: key === 'league' });
  const fmt = (v, col) => v == null ? '—' : col.str ? v : col.fmt ? col.fmt(v) : Math.round(v * 10) / 10;
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '6px 14px', position: 'relative' }}>
        <button onClick={() => setShowColPicker(v => !v)} style={{ padding: '4px 9px', borderRadius: 4, border: '1px solid #1e2d45', background: showColPicker ? '#0e2040' : 'transparent', color: '#94a3b8', fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>⊞ Columns</button>
        {showColPicker && (
          <div style={{ position: 'absolute', right: 14, top: 30, background: '#0d1220', border: '1px solid #1e2d45', borderRadius: 8, padding: 10, zIndex: 50, minWidth: 180, maxHeight: 280, overflowY: 'auto', boxShadow: '0 4px 20px rgba(0,0,0,.5)' }}>
            {cols.filter(c => c.key !== 'league').map(c => (
              <label key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginBottom: 5 }} onClick={() => setHiddenCols(p => { const n = new Set(p); n.has(c.key) ? n.delete(c.key) : n.add(c.key); return n; })}>
                <div style={{ width: 12, height: 12, borderRadius: 2, border: `1px solid ${!hiddenCols.has(c.key) ? '#3b7de8' : '#475569'}`, background: !hiddenCols.has(c.key) ? '#3b7de8' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {!hiddenCols.has(c.key) && <span style={{ color: '#fff', fontSize: 8, lineHeight: 1 }}>✓</span>}
                </div>
                <span style={{ fontSize: 11, color: !hiddenCols.has(c.key) ? '#e2e8f4' : '#94a3b8' }}>{c.label}</span>
              </label>
            ))}
          </div>
        )}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 14px 14px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr>
              <th style={{ position: 'sticky', top: 0, background: '#0a0f1a', width: 24, borderBottom: '1px solid #1e2d45' }} />
              <th onClick={() => onSort('league')} style={{ position: 'sticky', top: 0, background: '#0a0f1a', textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid #1e2d45', color: sort.col === 'league' ? '#93c5fd' : '#94a3b8', fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                League{sort.col === 'league' ? (sort.asc ? ' ↑' : ' ↓') : ''}
              </th>
              {visibleCols.map(c => (
                <th key={c.key} onClick={() => onSort(c.key)} style={{ position: 'sticky', top: 0, background: '#0a0f1a', textAlign: c.str ? 'left' : 'right', padding: '6px 8px', borderBottom: '1px solid #1e2d45', color: sort.col === c.key ? '#93c5fd' : '#94a3b8', fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  {c.label}{sort.col === c.key ? (sort.asc ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map(r => {
              const logo = leagueLogo(r.league + '.') || leagueFlag(r.league + '.');
              return (
                <tr key={r.league} style={{ background: r.league === pivot ? '#0e2040' : 'none' }}>
                  <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e' }}>
                    {logo && <img src={logo} alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} onError={e => { e.target.style.display = 'none'; }} />}
                  </td>
                  <td style={{ padding: '5px 8px', borderBottom: '1px solid #131c2e', textAlign: 'left', color: '#e2e8f4', fontWeight: r.league === pivot ? 700 : 400, whiteSpace: 'nowrap' }}>{r.league}</td>
                  {visibleCols.map(c => (
                    <td key={c.key} style={{ padding: '5px 8px', borderBottom: '1px solid #131c2e', textAlign: c.str ? 'left' : 'right', color: c.key === 'level' && r.level != null ? levelColor(r.level) : c.str ? '#e2e8f4' : '#cbd5e1', fontWeight: (r.league === pivot || c.key === 'level') ? 700 : 400, whiteSpace: 'nowrap' }}>
                      {fmt(c.get(r), c)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
