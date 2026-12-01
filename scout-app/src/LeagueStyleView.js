// LeagueStyleView.js — Team Index's League Styles view (league-style-v1,
// Part B item 2/3). Reads scout-app/public/league_styles.json (built by
// Pipeline\build_league_styles.py) and plots PC1/PC2/PC3 via the shared
// ScatterView engine, same pattern TeamScatter.js uses for team-level data.
//
// STATUS: minimal working version — scatter + axis picker + colour-by-level
// + click-to-select is wired through ScatterView (which also gives PNG
// export and the axis dropdowns for free, same as every other ScatterView
// page). The "Blend physical" toggle, the similar-leagues detail panel's
// fuller styling, and the plain-English axis-end labels on the axis picker
// itself still need finishing — see the TODOs below. Left in a safe,
// non-crashing state: this file exists and renders something real rather
// than leaving TeamIndex.js's import pointing at nothing.
import React, { useEffect, useMemo, useState } from 'react';
import { ScatterView } from './ScatterChart';

const noColorOf = () => ({ g: 'all', color: '#64748b' });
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

const leagueId = l => l.league;
const leagueName = l => l.league;
const leagueSub = l => `Level ${l.level}`;
const leagueTip = l => [`Level ${l.level} · ${l.teams} teams`, `${l.effectiveMatches} effective matches`];

export default function LeagueStyleView({ onClose }) {
  const [data, setData] = useState(null);
  const [blendPhysical, setBlendPhysical] = useState(false);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    fetch('/league_styles.json').then(r => r.ok ? r.json() : null).then(setData).catch(() => setData(null));
  }, []);

  const items = useMemo(() => {
    if (!data) return [];
    const all = Object.entries(data.leagues).map(([league, rec]) => ({ league, ...rec }));
    // TODO: when blendPhysical is on, this should also filter to leagues with
    // similarPhysical coverage and use that list in the detail panel instead
    // of `similar` — not yet wired.
    return blendPhysical ? all.filter(l => l.similarPhysical) : all;
  }, [data, blendPhysical]);

  const buildFields = useMemo(() => () => [
    { key: 'pc1', group: 'Style axes', label: data?.meta?.pcaAxisLabels?.pc1 || 'PC1', short: 'Direct <-> Possession', neutral: true, get: l => l.pc1 },
    { key: 'pc2', group: 'Style axes', label: data?.meta?.pcaAxisLabels?.pc2 || 'PC2', short: 'Low <-> High tempo', neutral: true, get: l => l.pc2 },
    { key: 'pc3', group: 'Style axes', label: data?.meta?.pcaAxisLabels?.pc3 || 'PC3', short: 'Balanced <-> Lopsided', neutral: true, get: l => l.pc3 },
  ], [data]);

  const colorModes = useMemo(() => [['level', 'League level']], []);
  const colorOf = (l) => ({ g: levelBucket(l.level), color: levelColor(l.level) });
  const legendBase = () => LEVEL_LEGEND;

  if (!data) {
    return <div style={{ padding: 24, color: '#94a3b8', fontSize: 12 }}>Loading league styles…</div>;
  }

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #1e2d45' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#94a3b8', cursor: 'pointer' }} onClick={() => setBlendPhysical(v => !v)}>
            <input type="checkbox" checked={blendPhysical} onChange={() => {}} /> Blend physical ({data.meta.physicalCoverage} leagues)
          </label>
          <span style={{ fontSize: 9.5, color: '#475569' }}>
            Style similarity, for scouting pools. Not a predictor of how a player adapts.
          </span>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <ScatterView
            items={items} idOf={leagueId} nameOf={leagueName} subOf={leagueSub} tooltipLines={leagueTip}
            buildFields={buildFields} defaultX="pc1" defaultY="pc2" metricLabel="Style axis score"
            colorModes={colorModes} colorOf={colorOf} legendBase={legendBase} scoreQuad={null} targetTiers={null}
            groups={[]} noun="league" openLabel="View similar leagues" onSelect={setSelected} selectOnClick
            onClose={onClose} contextLabel={`${items.length} leagues${blendPhysical ? ' · physical-blended' : ''}`}
            defaultMedianOn={false} defaultSample={items.length}
          />
        </div>
      </div>
      {selected && (
        <div style={{ width: 320, flexShrink: 0, borderLeft: '1px solid #1e2d45', padding: '14px 16px', background: '#0a0f1a', overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc' }}>{selected.league}</div>
            <button onClick={() => setSelected(null)} style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#94a3b8', fontSize: 11, padding: '2px 7px', cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ fontSize: 10.5, color: '#64748b', marginBottom: 12 }}>Level {selected.level} · {selected.teams} teams</div>
          <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
            Top 10 most similar leagues{blendPhysical ? ' (physical-blended)' : ''}
          </div>
          {blendPhysical && !selected.similarPhysical ? (
            <div style={{ fontSize: 10.5, color: '#64748b' }}>{selected.league} has no physical.json coverage for this season — no physical-blended comparison available.</div>
          ) : (blendPhysical ? selected.similarPhysical : (selected.similar || [])).map((s, i) => (
            <div key={s.league} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #131c2e', fontSize: 11 }}>
              <span style={{ color: '#e2e8f4' }}>{i + 1}. {s.league}</span>
              <span style={{ color: '#60a5fa', fontWeight: 700 }}>{s.similarity}%</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
