// LeagueStyleView.js — Team Index's League Styles view (league-style-v1).
// Reads scout-app/public/league_styles.json (built by Pipeline\
// build_league_styles.py). Reworked 2026-12-01: the 3-axis PCA scatter
// (pc1/pc2/pc3, picked via axis dropdowns) is replaced by two fixed 0-100
// scores — Style (X) and Physicality (Y) — so there is nothing left to pick
// an axis for. That also means this view no longer reuses ScatterView (which
// has no way to hide its axis pickers without changing the shared engine
// every other scatter page depends on) — it's a small bespoke SVG scatter
// instead, same visual language (dark bg, dots + names, click-to-select,
// level-coloured legend) and its own PNG export (direct snapshot of the
// visible chart, Montserrat-embedded like every other exported card).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ensureMontserratEmbedded, MONTSERRAT_EMBED_CSS } from './CoachCard';
import { deliverPng } from './utils';
import { PHYSICAL_METRICS } from './physicalConfig';
import { teamPhysicalKey } from './teamPhysical';

const levelColor = (level) => {
  if (level == null) return '#64748b';
  if (level >= 85) return '#22c55e';
  if (level >= 70) return '#4ade80';
  if (level >= 55) return '#facc15';
  if (level >= 40) return '#fb923c';
  return '#f87171';
};
const LEVEL_LEGEND = [
  { key: 'elite', label: 'Elite (85+)', min: 85, color: '#22c55e' },
  { key: 'strong', label: 'Strong (70-84)', min: 70, color: '#4ade80' },
  { key: 'mid', label: 'Mid (55-69)', min: 55, color: '#facc15' },
  { key: 'weak', label: 'Weak (40-54)', min: 40, color: '#fb923c' },
  { key: 'verylow', label: 'Below 40', min: 0, color: '#f87171' },
];

// "Leagues by physical level" sortable raw columns — a named subset of
// PHYSICAL_METRICS (item 2: "Distance, Running, HSR, Sprints, Top speed"),
// not all 8 the player side tracks.
const LEAGUE_PHYS_COLS = ['Distance_km_p90', 'Running_m_p90', 'HSR_m_p90', 'Sprints_p90', 'Top_speed_kmh'];

const CHART_W = 1000, CHART_H = 620, PAD_L = 56, PAD_R = 24, PAD_T = 20, PAD_B = 50;
const plotX = s => PAD_L + (s / 100) * (CHART_W - PAD_L - PAD_R);
const plotY = s => CHART_H - PAD_B - (s / 100) * (CHART_H - PAD_T - PAD_B);

export default function LeagueStyleView({ onClose, teamPhysicalAverages = null, teamPhysicalRanks = null }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [hoverLg, setHoverLg] = useState(null);
  const [includePhysicalInSimilar, setIncludePhysicalInSimilar] = useState(false);
  const [showWeights, setShowWeights] = useState(false);
  const [showLeaguePhysical, setShowLeaguePhysical] = useState(false);
  const [physSort, setPhysSort] = useState({ col: 'score', asc: false });
  const [exportBusy, setExportBusy] = useState(false);
  const chartRef = useRef(null);

  useEffect(() => {
    fetch('/league_styles.json').then(r => r.ok ? r.json() : null).then(setData).catch(() => setData(null));
  }, []);

  const leagueRows = useMemo(() => data ? Object.entries(data.leagues).map(([league, rec]) => ({ league, ...rec })) : [], [data]);
  const plotted = useMemo(() => leagueRows.filter(l => l.physicalityScore != null), [leagueRows]);
  const styleOnly = useMemo(() => leagueRows.filter(l => l.physicalityScore == null).sort((a, b) => b.styleScore - a.styleScore), [leagueRows]);

  // Leagues ranked by Physicality score (item 2) — physical.json's own
  // domestic coverage (already clean of continental/cup competitions,
  // checked at build time), independent of the style model's quality rule,
  // so this can include leagues that never made the map above.
  const physLeagueRows = useMemo(() => {
    if (!data || !data.leaguePhysicality) return [];
    return Object.entries(data.leaguePhysicality).map(([league, rec]) => ({ league, ...rec }));
  }, [data]);
  const physLeagueSorted = useMemo(() => {
    const rows = [...physLeagueRows];
    rows.sort((a, b) => {
      const av = physSort.col === 'score' ? a.score : a.raw?.[physSort.col];
      const bv = physSort.col === 'score' ? b.score : b.raw?.[physSort.col];
      if (av == null) return 1;
      if (bv == null) return -1;
      return physSort.asc ? av - bv : bv - av;
    });
    return rows;
  }, [physLeagueRows, physSort]);
  const onPhysSort = (col) => setPhysSort(p => p.col === col ? { col, asc: !p.asc } : { col, asc: false });

  // Teams ranked within the selected league by physical grade — the FIXED
  // grade (teamPhysicalRanks' own composite-of-percentiles re-rank, item 3),
  // never the removed player-grade average. Own-league pool, latest season
  // on file for that league.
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

  const styleWeights = useMemo(() => {
    if (!data?.meta?.styleWeights) return [];
    return Object.entries(data.meta.styleWeights).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  }, [data]);

  const exportPng = async () => {
    if (!chartRef.current) return;
    setExportBusy(true);
    try {
      await ensureMontserratEmbedded();
      const { toPng } = await import('html-to-image');
      const opts = { pixelRatio: 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, backgroundColor: '#0a0f1a' };
      await toPng(chartRef.current, opts);
      const dataUrl = await toPng(chartRef.current, opts);
      if (dataUrl) await deliverPng(dataUrl, 'league_styles_map.png');
    } finally { setExportBusy(false); }
  };

  if (!data) {
    return <div style={{ padding: 24, color: '#94a3b8', fontSize: 12 }}>Loading league styles…</div>;
  }

  const similarList = includePhysicalInSimilar && selected?.similarPhysical ? selected.similarPhysical : (selected?.similar || []);

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #1e2d45', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 9.5, color: '#475569' }}>
            Style similarity, for scouting pools. Not a predictor of how a player adapts.
          </span>
          <button onClick={() => setShowWeights(v => !v)} style={{ fontSize: 10.5, padding: '3px 9px', borderRadius: 5, cursor: 'pointer', border: `1px solid ${showWeights ? '#3b7de8' : '#1e2d45'}`, background: showWeights ? '#0e2040' : 'none', color: showWeights ? '#93c5fd' : '#94a3b8' }}>
            What's in the Style score?
          </button>
          <button onClick={() => setShowLeaguePhysical(v => !v)} style={{ marginLeft: showLeaguePhysical ? 0 : 'auto', fontSize: 10.5, padding: '3px 9px', borderRadius: 5, cursor: 'pointer', border: `1px solid ${showLeaguePhysical ? '#3b7de8' : '#1e2d45'}`, background: showLeaguePhysical ? '#0e2040' : 'none', color: showLeaguePhysical ? '#93c5fd' : '#94a3b8' }}>
            {showLeaguePhysical ? '☰ Map view' : 'Leagues by physical level'}
          </button>
          {!showLeaguePhysical && (
            <button onClick={exportPng} disabled={exportBusy} style={{ fontSize: 10.5, padding: '3px 9px', borderRadius: 5, cursor: exportBusy ? 'default' : 'pointer', border: '1px solid #1e2d45', background: 'none', color: exportBusy ? '#475569' : '#94a3b8' }}>
              {exportBusy ? 'Exporting…' : '↓ Download PNG'}
            </button>
          )}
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

        {showLeaguePhysical ? (
          <div style={{ flex: 1, minHeight: 0, padding: '10px 16px' }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
              Leagues ranked by Physicality score ({physLeagueRows.length} domestic leagues in physical.json)
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e2d45' }}>
                  <th style={{ textAlign: 'left', padding: '4px 6px', color: '#64748b', fontWeight: 600 }}>#</th>
                  <th style={{ textAlign: 'left', padding: '4px 6px', color: '#64748b', fontWeight: 600 }}>League</th>
                  <th onClick={() => onPhysSort('score')} style={{ textAlign: 'right', padding: '4px 6px', color: physSort.col === 'score' ? '#93c5fd' : '#64748b', fontWeight: 600, cursor: 'pointer' }}>Physicality{physSort.col === 'score' ? (physSort.asc ? ' ↑' : ' ↓') : ''}</th>
                  {LEAGUE_PHYS_COLS.map(key => {
                    const m = PHYSICAL_METRICS.find(x => x.key === key);
                    return <th key={key} onClick={() => onPhysSort(key)} style={{ textAlign: 'right', padding: '4px 6px', color: physSort.col === key ? '#93c5fd' : '#64748b', fontWeight: 600, cursor: 'pointer' }}>{m.short}{physSort.col === key ? (physSort.asc ? ' ↑' : ' ↓') : ''}</th>;
                  })}
                  <th style={{ textAlign: 'right', padding: '4px 6px', color: '#64748b', fontWeight: 600 }}>Season</th>
                </tr>
              </thead>
              <tbody>
                {physLeagueSorted.map((r, i) => (
                  <tr key={r.league} style={{ borderBottom: '1px solid #131c2e' }}>
                    <td style={{ padding: '4px 6px', color: '#475569' }}>{i + 1}</td>
                    <td style={{ padding: '4px 6px', color: '#e2e8f4' }}>{r.league}</td>
                    <td style={{ padding: '4px 6px', textAlign: 'right', color: '#60a5fa', fontWeight: 700 }}>{r.score}</td>
                    {LEAGUE_PHYS_COLS.map(key => <td key={key} style={{ padding: '4px 6px', textAlign: 'right', color: '#94a3b8' }}>{r.raw?.[key] ?? '—'}</td>)}
                    <td style={{ padding: '4px 6px', textAlign: 'right', color: '#475569', fontSize: 10 }}>{r.season}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div ref={chartRef} style={{ background: '#0a0f1a', padding: '14px 10px 6px' }}>
              <svg width={CHART_W} height={CHART_H} style={{ display: 'block', margin: '0 auto', maxWidth: '100%', height: 'auto' }} viewBox={`0 0 ${CHART_W} ${CHART_H}`}>
                {[0, 25, 50, 75, 100].map(g => (
                  <g key={g}>
                    <line x1={plotX(g)} y1={PAD_T} x2={plotX(g)} y2={CHART_H - PAD_B} stroke="#131c2e" strokeWidth={g === 50 ? 1.2 : 0.6} />
                    <line x1={PAD_L} y1={plotY(g)} x2={CHART_W - PAD_R} y2={plotY(g)} stroke="#131c2e" strokeWidth={g === 50 ? 1.2 : 0.6} />
                  </g>
                ))}
                <text x={(PAD_L + CHART_W - PAD_R) / 2} y={CHART_H - 14} textAnchor="middle" fill="#64748b" fontSize="12" fontWeight="600">Direct & duelling ← Style →  Patient possession</text>
                <text x={16} y={(PAD_T + CHART_H - PAD_B) / 2} textAnchor="middle" fill="#64748b" fontSize="12" fontWeight="600" transform={`rotate(-90, 16, ${(PAD_T + CHART_H - PAD_B) / 2})`}>Low ← Physicality → High</text>
                {plotted.map(l => {
                  const x = plotX(l.styleScore), y = plotY(l.physicalityScore);
                  const isHover = hoverLg === l.league;
                  return (
                    <g key={l.league} onClick={() => setSelected(l)} onMouseEnter={() => setHoverLg(l.league)} onMouseLeave={() => setHoverLg(h => h === l.league ? null : h)} style={{ cursor: 'pointer' }}>
                      <circle cx={x} cy={y} r={isHover || selected?.league === l.league ? 6.5 : 4.5} fill={levelColor(l.level)} stroke={selected?.league === l.league ? '#fff' : 'none'} strokeWidth={1.5} />
                      <text x={x + 7} y={y + 3} fontSize="10" fill={isHover ? '#f8fafc' : '#cbd5e1'} fontWeight={isHover ? 700 : 400}>{l.league}</text>
                    </g>
                  );
                })}
              </svg>
              {hoverLg && (() => {
                const l = plotted.find(p => p.league === hoverLg);
                if (!l) return null;
                return (
                  <div style={{ textAlign: 'center', fontSize: 11, color: '#94a3b8', marginTop: -4 }}>
                    <b style={{ color: '#e2e8f4' }}>{l.league}</b> — Style {l.styleScore}, Physicality {l.physicalityScore} · {l.styleTopDims?.slice(0, 3).map(d => d.label).join(', ')}
                  </div>
                );
              })()}
              <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap', marginTop: 8, paddingBottom: 6 }}>
                {LEVEL_LEGEND.map(lv => (
                  <div key={lv.key} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#94a3b8' }}>
                    <div style={{ width: 9, height: 9, borderRadius: '50%', background: lv.color }} />{lv.label}
                  </div>
                ))}
                <span style={{ fontSize: 9.5, color: '#334155' }}>Data: Wyscout, Sofascore · {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </div>
            </div>
            {styleOnly.length > 0 && (
              <div style={{ padding: '10px 16px', borderTop: '1px solid #1e2d45' }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                  No physical.json coverage — Style score only ({styleOnly.length} leagues)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
                  {styleOnly.map(l => (
                    <span key={l.league} onClick={() => setSelected(l)} style={{ fontSize: 11, color: '#94a3b8', cursor: 'pointer' }}>
                      {l.league} <b style={{ color: '#60a5fa' }}>{l.styleScore}</b>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {selected && (
        <div style={{ width: 320, flexShrink: 0, borderLeft: '1px solid #1e2d45', padding: '14px 16px', background: '#0a0f1a', overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc' }}>{selected.league}</div>
            <button onClick={() => setSelected(null)} style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#94a3b8', fontSize: 11, padding: '2px 7px', cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ fontSize: 10.5, color: '#64748b', marginBottom: 6 }}>Level {selected.level} · {selected.teams} teams</div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Style <b style={{ color: '#60a5fa', fontSize: 15 }}>{selected.styleScore}</b></div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Physicality <b style={{ color: '#facc15', fontSize: 15 }}>{selected.physicalityScore ?? '—'}</b></div>
          </div>
          {selected.styleTopDims && (
            <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 12 }}>
              Driven by: {selected.styleTopDims.map(d => d.label).join(', ')}
            </div>
          )}
          {selected.similarPhysical && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: '#94a3b8', cursor: 'pointer', marginBottom: 8 }} onClick={() => setIncludePhysicalInSimilar(v => !v)}>
              <input type="checkbox" checked={includePhysicalInSimilar} onChange={() => {}} /> Include physical in similarity
            </label>
          )}
          <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
            Top 10 most similar leagues (full model{includePhysicalInSimilar && selected.similarPhysical ? ' + physical' : ''})
          </div>
          {similarList.map((s, i) => (
            <div key={s.league} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #131c2e', fontSize: 11 }}>
              <span style={{ color: '#e2e8f4' }}>{i + 1}. {s.league}</span>
              <span style={{ color: '#60a5fa', fontWeight: 700 }}>{s.similarity}%</span>
            </div>
          ))}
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
