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

export default function LeagueStyleView({ onClose, teamPhysicalAverages = null }) {
  const [data, setData] = useState(null);
  const [blendPhysical, setBlendPhysical] = useState(false);
  const [selected, setSelected] = useState(null);
  const [showLeaguePhysical, setShowLeaguePhysical] = useState(false);

  useEffect(() => {
    fetch('/league_styles.json').then(r => r.ok ? r.json() : null).then(setData).catch(() => setData(null));
  }, []);

  // data.leagues keys are proper-case ('Albania 1'); teamPhysicalAverages'
  // league field comes through teamPhysicalKey's normLeague (lowercased) —
  // build the lowercase->proper-case map once so both sides join correctly.
  const properCaseByLower = useMemo(() => {
    const m = new Map();
    if (data) for (const l of Object.keys(data.leagues)) m.set(l.toLowerCase(), l);
    return m;
  }, [data]);

  // Leagues ranked vs each other by average team physical grade (item 4's
  // third sub-requirement) — averaged across every team-season on file for
  // that league, min 3 teams to avoid single-team noise.
  const leaguePhysicalRank = useMemo(() => {
    if (!teamPhysicalAverages) return [];
    const byLeague = new Map();
    for (const rec of teamPhysicalAverages.values()) {
      if (rec.athleticGrade == null) continue;
      if (!byLeague.has(rec.league)) byLeague.set(rec.league, { sum: 0, n: 0 });
      const b = byLeague.get(rec.league);
      b.sum += rec.athleticGrade; b.n += 1;
    }
    const titleCase = s => s.replace(/\b\w/g, c => c.toUpperCase());
    const rows = [];
    for (const [lkey, b] of byLeague) {
      if (b.n < 3) continue;
      // Leagues outside league_styles.json's quality-passed set (continental
      // competitions, leagues below its 8-team/20-effective-match bar) have
      // no proper-case entry to borrow — title-case the raw key instead of
      // showing it lowercase.
      rows.push({ league: properCaseByLower.get(lkey) || titleCase(lkey), avgGrade: Math.round(b.sum / b.n * 10) / 10, teams: b.n });
    }
    rows.sort((a, b) => b.avgGrade - a.avgGrade);
    rows.forEach((r, i) => { r.rank = i + 1; });
    return rows;
  }, [teamPhysicalAverages, properCaseByLower]);

  // Teams ranked within the selected league by physical grade (same
  // sub-requirement's other half), latest season on file for that league.
  const selectedTeamsPhysical = useMemo(() => {
    if (!selected || !teamPhysicalAverages) return [];
    const lower = selected.league.toLowerCase();
    const recs = [...teamPhysicalAverages.values()].filter(r => r.league === lower && r.athleticGrade != null);
    if (!recs.length) return [];
    const latestSeason = recs.map(r => r.season).sort().reverse()[0];
    return recs.filter(r => r.season === latestSeason).sort((a, b) => b.athleticGrade - a.athleticGrade);
  }, [selected, teamPhysicalAverages]);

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
          {teamPhysicalAverages && (
            <button onClick={() => setShowLeaguePhysical(v => !v)} style={{
              marginLeft: 'auto', fontSize: 10.5, padding: '3px 9px', borderRadius: 5, cursor: 'pointer',
              border: `1px solid ${showLeaguePhysical ? '#3b7de8' : '#1e2d45'}`,
              background: showLeaguePhysical ? '#0e2040' : 'none', color: showLeaguePhysical ? '#93c5fd' : '#94a3b8' }}>
              {showLeaguePhysical ? '☰ Map view' : 'Leagues by physical level'}
            </button>
          )}
        </div>
        {showLeaguePhysical ? (
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '10px 16px' }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
              Leagues ranked by average team physical grade ({leaguePhysicalRank.length} leagues, 3+ teams with coverage)
            </div>
            {leaguePhysicalRank.map(r => (
              <div key={r.league} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid #131c2e', fontSize: 12 }}>
                <span style={{ color: '#64748b', width: 30 }}>#{r.rank}</span>
                <span style={{ color: '#e2e8f4', flex: 1 }}>{r.league}</span>
                <span style={{ color: '#64748b', marginRight: 14, fontSize: 10.5 }}>{r.teams} teams</span>
                <span style={{ color: '#60a5fa', fontWeight: 700 }}>{r.avgGrade}</span>
              </div>
            ))}
          </div>
        ) : (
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
        )}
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
          {selectedTeamsPhysical.length > 0 && (
            <>
              <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '16px 0 6px' }}>
                Teams by physical grade ({selectedTeamsPhysical[0].season})
              </div>
              {selectedTeamsPhysical.map((t, i) => (
                <div key={t.team} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #131c2e', fontSize: 11 }}>
                  <span style={{ color: '#e2e8f4' }}>{i + 1}. {t.team}</span>
                  <span style={{ color: '#facc15', fontWeight: 700 }}>{Math.round(t.athleticGrade)}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
