// LeagueProfile.js (item 5, release-dec-2) — a league profile modal, same
// visual language and structure as TeamCard.js/PlayerCard.js: header (badge/
// flag, strength+band+stars, region, teams, avg age, avg squad MV), Style
// (17 dims as percentile bars vs all leagues, PPDA inverted), Physical (a
// radar, same design as the player/team one — league badge in the circle,
// no archetype line), Similar leagues (+physical toggle) and a small Next
// Move chart pivoted on this league, a Teams table, and Top players by
// position group. PNG export rasterizes the whole card, the same
// html-to-image path every other export in this app uses.
import React, { useMemo, useRef, useState } from 'react';
import { scoreBandColor, scoreToStars, leagueToBand, leagueToRegion } from './constants';
import { teamCrest, leagueLogo, leagueFlag } from './cardAssets';
import { PctBar, PHYSICAL_METRIC_LABEL } from './CustomScatter';
import { buildBenchmarkOverlays } from './physicalConfig';
import { radarRowsSvg, radarColor } from './TeamReport';
import { teamPhysicalKey } from './teamPhysical';
import { ScatterView } from './ScatterChart';
import PlayerCard from './PlayerCard';
import { useIsMobile, deliverPng } from './utils';
import { ensureMontserratEmbedded, MONTSERRAT_EMBED_CSS } from './CoachCard';

function Stars({ score, size = 13 }) {
  const stars = scoreToStars(score);
  const full = Math.floor(stars), frac = stars - full, empty = 5 - Math.ceil(stars);
  const star = (fill, key) => (
    <svg key={key} width={size} height={size} viewBox="0 0 24 24">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill={fill} stroke="none" />
    </svg>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      {[...Array(full)].map((_, i) => star('#f59e0b', 'f' + i))}
      {frac > 0.1 && star('#f59e0b', 'half')}
      {[...Array(empty)].map((_, i) => star('#334155', 'e' + i))}
      <span style={{ fontSize: size * 0.75, color: '#64748b', marginLeft: 3 }}>{stars.toFixed(1)}</span>
    </div>
  );
}

const normLg = l => String(l || '').trim().replace(/\.$/, '').toLowerCase();
// league_styles.json's bare key -> the rest of the app's trailing-period
// convention (same alias LeagueStyleView.js's table uses).
const toDotName = lg => lg.replace(/^Saudi(?=\s\d)/, 'Saudi Arabia') + '.';
const round1 = v => (v == null ? null : Math.round(v * 10) / 10);

// Percentile of `val` within `arr` via count(<=val)/n*100 (count(>=val) when
// lowerBetter) — same convention every client-computed percentile in this
// app already uses, and the one place PPDA's direction gets corrected for
// the Style section (its own ScatterView-based display elsewhere uses the
// neg/lowerNote field trick; a plain percentile bar just flips the count).
function pctOfRaw(arr, val, lowerBetter = false) {
  if (!arr || !arr.length || val == null) return null;
  const n = lowerBetter ? arr.filter(v => v >= val).length : arr.filter(v => v <= val).length;
  return Math.round(n / arr.length * 100);
}

const SEC = { background: '#0d1624', border: '1px solid #1e2d45', borderRadius: 9, padding: '12px 14px' };
const SEC_TITLE = { fontSize: 9, fontWeight: 700, color: '#c8d4e8', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 10 };
const LBL = { fontSize: 8, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b' };
const VAL = { fontSize: 14, fontWeight: 800, color: '#e2e8f4', marginTop: 2 };

export default function LeagueProfile({ leagueName, data, teams = [], players = [], physicalData = null, teamPhysicalRanks = null, onOpenTeam, onClose, onPickLeague }) {
  const isMobile = useIsMobile();
  const rec = data.leagues[leagueName];
  const [includePhysicalSimilar, setIncludePhysicalSimilar] = useState(false);
  const [benchmarkLeagues, setBenchmarkLeagues] = useState(() => new Set());
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [selPlayer, setSelPlayer] = useState(null);
  const [exportBusy, setExportBusy] = useState(false);
  const cardRef = useRef(null);

  const dotName = toDotName(leagueName);
  const logo = leagueLogo(dotName);
  const flag = leagueFlag(dotName);
  const country = dotName.replace(/\s\d+\.$/, '');
  const band = leagueToBand(dotName);
  const region = leagueToRegion(dotName);

  const leagueTeams = useMemo(() => teams.filter(t => normLg(t.league) === normLg(leagueName)), [teams, leagueName]);
  const avgAge = useMemo(() => { const vs = leagueTeams.map(t => t.avgAge).filter(v => v != null); return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null; }, [leagueTeams]);
  const avgMV = useMemo(() => { const vs = leagueTeams.map(t => t.totalMV).filter(v => v != null); return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null; }, [leagueTeams]);

  const allLeagueRecs = useMemo(() => Object.values(data.leagues), [data]);

  const styleRows = useMemo(() => {
    if (!rec) return [];
    return (data.meta.dims || []).map(dim => {
      const val = rec.dims?.[dim];
      if (val == null) return null;
      const vals = allLeagueRecs.map(l => l.dims?.[dim]).filter(v => v != null);
      const pct = pctOfRaw(vals, val, dim === 'PPDA');
      return pct == null ? null : [dim === 'PPDA' ? 'PPDA (lower = more pressing)' : dim, pct];
    }).filter(Boolean);
  }, [data, rec, allLeagueRecs]);

  const physKeys = (data.meta.physicalDims || []).map(m => m.replace(/ /g, '_'));
  const physRows = useMemo(() => {
    if (!rec?.physicalRaw) return [];
    return (data.meta.physicalDims || []).map(m => {
      const key = m.replace(/ /g, '_');
      const val = rec.physicalRaw?.[key];
      if (val == null) return null;
      const vals = allLeagueRecs.map(l => l.physicalRaw?.[key]).filter(v => v != null);
      const norm = m.replace(/_/g, ' ').toLowerCase();
      const pct = pctOfRaw(vals, val);
      return pct == null ? null : [PHYSICAL_METRIC_LABEL[norm] || m, pct];
    }).filter(Boolean);
  }, [data, rec, allLeagueRecs, physKeys]);

  const benchPool = useMemo(() => {
    const raw = {};
    for (const key of physKeys) raw[key] = allLeagueRecs.map(l => l.physicalRaw?.[key]).filter(v => v != null);
    return raw;
  }, [allLeagueRecs, physKeys]);
  const benchGetAvg = (league, key) => data.leagues[league]?.physicalRaw?.[key] ?? null;
  const benchmarks = useMemo(() => buildBenchmarkOverlays(benchmarkLeagues, physKeys, benchPool, benchGetAvg),
    [benchmarkLeagues, benchPool, physKeys, data]);

  const similarList = includePhysicalSimilar && rec?.similarPhysical ? rec.similarPhysical : (rec?.similar || []);

  const topPlayersByGroup = useMemo(() => {
    const want = normLg(leagueName);
    const groups = {};
    for (const p of players) {
      if (normLg(p.league) !== want || !p.roleKey) continue;
      (groups[p.roleKey] = groups[p.roleKey] || []).push(p);
    }
    const order = ['CB', 'FB', 'CM', 'ATT', 'CF', 'GK'];
    const out = [];
    for (const g of order) {
      if (!groups[g]) continue;
      out.push([g, groups[g].sort((a, b) => (b.careerScore ?? -1) - (a.careerScore ?? -1)).slice(0, 5)]);
    }
    return out;
  }, [players, leagueName]);

  // Mini Next Move chart, pivoted on this league — style-only distance (no
  // blend toggle, this is a small embedded summary, not the full Next Move
  // tool). Auto-highlights this league + its top similar ones.
  const styleIdx = useMemo(() => new Map(data.distanceMeta.styleOrder.map((lg, i) => [lg, i])), [data]);
  const miniItems = useMemo(() => Object.entries(data.leagues).map(([league, r]) => ({ league, ...r })), [data]);
  const miniBuildFields = useMemo(() => () => {
    const pi = styleIdx.get(leagueName);
    return [
      { key: 'level', group: 'Overview', label: 'League strength', get: l => l.level ?? null },
      { key: 'styleDist', group: 'From here', label: `Style distance from ${leagueName}`, get: l => {
        if (l.league === leagueName) return 0;
        const j = styleIdx.get(l.league);
        return (pi == null || j == null) ? null : data.styleDistance[pi][j];
      } },
      { key: 'levelDiff', group: 'From here', label: `Level diff from ${leagueName}`, get: l => (l.level != null && rec?.level != null) ? round1(l.level - rec.level) : null },
    ];
  }, [data, leagueName, styleIdx, rec]);
  const miniAutoHighlight = useMemo(() => [leagueName, ...((rec?.similar || []).slice(0, 4).map(s => s.league))], [leagueName, rec]);
  const miniColorOf = () => ({ g: 'all', color: '#60a5fa' });

  const exportLeaguePng = async () => {
    if (!cardRef.current) return;
    setExportBusy(true);
    try {
      await ensureMontserratEmbedded();
      const { toPng } = await import('html-to-image');
      const opts = { pixelRatio: 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, backgroundColor: '#09111e' };
      await toPng(cardRef.current, opts);
      const dataUrl = await toPng(cardRef.current, opts);
      if (dataUrl) await deliverPng(dataUrl, `${leagueName.replace(/\W+/g, '_')}_profile.png`);
    } finally { setExportBusy(false); }
  };

  if (!rec) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(2,4,10,0.94)', zIndex: 210, display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'center', padding: isMobile ? 6 : 16, backdropFilter: 'blur(8px)' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: '#09111e', border: '1px solid #1e2d45', borderRadius: isMobile ? 12 : 16, width: '100%', maxWidth: 960, maxHeight: isMobile ? '97vh' : '94vh', overflowY: 'auto' }}>
        <div ref={cardRef} style={{ background: '#09111e' }}>
          {/* Header */}
          <div style={{ background: '#0c1424', borderBottom: '1px solid #1e2d45', padding: isMobile ? '12px 12px' : '18px 22px', display: 'flex', alignItems: 'flex-start', gap: isMobile ? 10 : 16 }}>
            <div style={{ position: 'relative', flexShrink: 0, width: isMobile ? 50 : 72, height: isMobile ? 50 : 72, background: '#0d1624', border: '1px solid #1e2d45', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {(logo || flag) ? <img src={logo || flag} alt="" style={{ width: isMobile ? 34 : 48, height: isMobile ? 34 : 48, objectFit: 'contain' }}
                onError={e => { if (flag && e.target.src !== flag) e.target.src = flag; else e.target.style.display = 'none'; }} /> : <span style={{ fontSize: 26 }}>🏆</span>}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
                <div style={{ fontSize: isMobile ? 16 : 21, fontWeight: 800, color: '#f1f5f9', letterSpacing: '-0.02em' }}>{leagueName}</div>
                <div style={{ padding: '3px 10px', borderRadius: 6, background: scoreBandColor(rec.level), color: '#fff', fontSize: 14, fontWeight: 900 }}>{rec.level ?? '—'}</div>
                {rec.level != null && <Stars score={rec.level} />}
              </div>
              <div style={{ fontSize: 11, color: '#64748b', marginBottom: 10 }}>{country} · Band {band} · {region} · {rec.teams ?? leagueTeams.length} teams</div>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                <div><div style={LBL}>Avg age</div><div style={VAL}>{avgAge != null ? avgAge.toFixed(1) : '—'}</div></div>
                <div><div style={LBL}>Avg squad MV</div><div style={VAL}>{avgMV != null ? `£${(avgMV / 1e6).toFixed(1)}m` : '—'}</div></div>
                <div><div style={LBL}>Style score</div><div style={VAL}>{rec.styleScore ?? '—'}</div></div>
                <div><div style={LBL}>Physical index</div><div style={VAL}>{rec.physicalScore ?? '—'}</div></div>
              </div>
            </div>
            {!isMobile && <button onClick={exportLeaguePng} disabled={exportBusy} style={{ background: '#0e2040', border: '1px solid #3b7de8', color: '#93c5fd', borderRadius: 6, padding: '5px 10px', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', opacity: exportBusy ? 0.6 : 1, whiteSpace: 'nowrap' }}>{exportBusy ? 'Exporting…' : '⬇ PNG'}</button>}
            <button onClick={onClose} style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#94a3b8', fontSize: 12, padding: '3px 9px', cursor: 'pointer' }}>✕</button>
          </div>

          <div style={{ padding: isMobile ? 12 : '16px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Style */}
            <div style={SEC}>
              <div style={SEC_TITLE}>Style — {rec.styleScore ?? '—'}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {styleRows.map(([label, pct]) => <PctBar key={label} label={label} pct={pct} />)}
              </div>
              <div style={{ marginTop: 6, fontSize: 9, color: '#334155' }}>Percentile vs all {allLeagueRecs.length} leagues.</div>
            </div>

            {/* Physical */}
            <div style={SEC}>
              <div style={{ ...SEC_TITLE, display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative' }}>
                <span>Physical — {rec.physicalScore ?? '—'}</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => setBenchmarkOpen(v => !v)} style={{ background: 'transparent', border: `1px solid ${benchmarkLeagues.size ? '#f472b6' : '#1e2d45'}`, color: benchmarkLeagues.size ? '#f9a8d4' : '#64748b', borderRadius: 6, padding: '3px 8px', fontSize: 9.5, fontWeight: 700, cursor: 'pointer' }}>Benchmark ▾</button>
                </div>
                {benchmarkOpen && (
                  <div style={{ position: 'absolute', right: 0, top: 26, background: '#0d1220', border: '1px solid #1e2d45', borderRadius: 8, padding: 8, zIndex: 30, minWidth: 170, maxHeight: 220, overflowY: 'auto', boxShadow: '0 4px 20px rgba(0,0,0,.5)' }}>
                    {Object.keys(data.leagues).filter(lg => lg !== leagueName && data.leagues[lg].physicalRaw).sort().map(lg => (
                      <label key={lg} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginBottom: 3, fontSize: 11, color: benchmarkLeagues.has(lg) ? '#f9a8d4' : '#94a3b8' }}
                        onClick={() => setBenchmarkLeagues(s => { const n = new Set(s); n.has(lg) ? n.delete(lg) : n.add(lg); return n; })}>
                        <div style={{ width: 11, height: 11, borderRadius: 2, border: `1px solid ${benchmarkLeagues.has(lg) ? '#f472b6' : '#475569'}`, background: benchmarkLeagues.has(lg) ? '#f472b6' : 'transparent', flexShrink: 0 }} />
                        <span>{lg}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {physRows.length ? (
                <div style={{ position: 'relative', width: 260, height: 260, margin: '0 auto' }}>
                  <svg viewBox="0 0 260 260" width="100%" height="100%"
                    dangerouslySetInnerHTML={{ __html: radarRowsSvg(260, 260, physRows, { wrapLabels: true, radius: 85, labelGap: 10, fontSize: 9, benchmarks }) }} />
                </div>
              ) : <div style={{ fontSize: 11, color: '#64748b' }}>No physical coverage for this league.</div>}
              {benchmarks.length > 0 && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
                  {benchmarks.map(bm => (
                    <div key={bm.league} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 9, color: '#94a3b8' }}>
                      <div style={{ width: 14, height: 2, background: bm.color }} />{bm.league} avg
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Similar leagues + mini Next Move */}
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <div style={{ ...SEC, flex: 1, minWidth: 260 }}>
                <div style={{ ...SEC_TITLE, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Similar leagues</span>
                  {rec.similarPhysical && (
                    <label style={{ fontSize: 9.5, color: includePhysicalSimilar ? '#93c5fd' : '#94a3b8', cursor: 'pointer', textTransform: 'none', fontWeight: 600, letterSpacing: 0 }} onClick={() => setIncludePhysicalSimilar(v => !v)}>
                      <input type="checkbox" checked={includePhysicalSimilar} onChange={() => {}} /> +physical
                    </label>
                  )}
                </div>
                {similarList.slice(0, 10).map((s, i) => (
                  <div key={s.league} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #131c2e', fontSize: 11, cursor: onPickLeague ? 'pointer' : 'default' }}
                    onClick={() => onPickLeague && onPickLeague(s.league)}>
                    <span style={{ color: '#e2e8f4' }}>{i + 1}. {s.league}</span>
                    <span style={{ color: '#60a5fa', fontWeight: 700 }}>{s.similarity}%</span>
                  </div>
                ))}
              </div>
              <div style={{ ...SEC, flex: 1.3, minWidth: 320 }}>
                <div style={SEC_TITLE}>Next Move from {leagueName}</div>
                <div style={{ height: 280 }}>
                  <ScatterView
                    items={miniItems} idOf={l => l.league} nameOf={l => l.league} subOf={l => `Level ${l.level ?? '—'}`}
                    tooltipLines={l => [`Level ${l.level ?? '—'}`]} buildFields={miniBuildFields}
                    defaultX="styleDist" defaultY="levelDiff" metricLabel="League metric"
                    colorModes={[]} colorOf={miniColorOf} legendBase={() => []} scoreQuad={null} targetTiers={null}
                    groups={[]} noun="league" openLabel="Open league" onSelect={l => onPickLeague && onPickLeague(l.league)} selectOnClick
                    autoHighlightIds={miniAutoHighlight} contextLabel={`${miniItems.length} leagues`}
                    defaultMedianOn={false} defaultSample={miniItems.length}
                  />
                </div>
              </div>
            </div>

            {/* Teams */}
            <div style={SEC}>
              <div style={SEC_TITLE}>Teams ({leagueTeams.length})</div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead>
                    <tr>
                      {['', 'Team', 'Score', 'Attack', 'Defence', 'Possession', 'Pressing', 'Style', 'Phys. grade'].map(h => (
                        <th key={h} style={{ textAlign: h === 'Team' || h === '' ? 'left' : 'right', padding: '4px 8px', color: '#94a3b8', fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', borderBottom: '1px solid #1e2d45', whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {leagueTeams.map(t => {
                      const grade = teamPhysicalRanks
                        ? teamPhysicalRanks.get(teamPhysicalKey(t.team, t.league, t.season))?.athleticGrade?.pct ?? null
                        : null;
                      return (
                        <tr key={t.team + t.season} style={{ cursor: onOpenTeam ? 'pointer' : 'default' }} onClick={() => onOpenTeam && onOpenTeam({ team: t.team, league: t.league, season: t.season })}>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e' }}>
                            {teamCrest(t.team) && <img src={teamCrest(t.team)} alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} onError={e => { e.target.style.display = 'none'; }} />}
                          </td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', color: '#e2e8f4', fontWeight: 600, whiteSpace: 'nowrap' }}>{t.team}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#93c5fd', fontWeight: 700 }}>{t.score != null ? t.score.toFixed(1) : '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.attack ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.defence ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.possession ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.pressing ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#94a3b8', whiteSpace: 'nowrap' }}>{t.style || '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#93c5fd', fontWeight: 700 }}>{grade ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top players */}
            <div style={SEC}>
              <div style={SEC_TITLE}>Top players</div>
              {topPlayersByGroup.length === 0 && <div style={{ fontSize: 11, color: '#64748b' }}>No player data for this league.</div>}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
                {topPlayersByGroup.map(([g, list]) => (
                  <div key={g}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>{g}</div>
                    {list.map(p => (
                      <div key={p.id} onClick={() => setSelPlayer(p)} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid #131c2e', fontSize: 11, cursor: 'pointer' }}>
                        <span style={{ color: '#e2e8f4' }}>{p.name}</span>
                        <span style={{ color: '#93c5fd', fontWeight: 700 }}>{p.careerScore != null ? p.careerScore.toFixed(1) : '—'}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      {selPlayer && <PlayerCard player={selPlayer} players={players} onClose={() => setSelPlayer(null)} onOpenPlayer={setSelPlayer} physicalData={physicalData} />}
    </div>
  );
}
