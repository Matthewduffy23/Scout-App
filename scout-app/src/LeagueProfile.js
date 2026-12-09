// LeagueProfile.js (item 5, release-dec-2; tidied up release-dec-3) — a league
// profile modal, same visual language and structure as TeamCard.js/
// PlayerCard.js: header (badge/flag, strength+band+stars, region, teams, avg
// age, avg squad MV), Style (17 dims grouped into Attacking/Possession/
// Defending & Pressing/Competitive balance, as percentile bars vs all
// leagues, PPDA inverted and tagged), Physical (a radar, same design as the
// player/team one — league badge in the circle, no archetype line, its own
// Top 5/Top 9 Europe/All/Custom compare presets and PNG export), Similar
// leagues (+physical toggle) and a compact Next Move summary with a button
// to the full chart, a sortable Teams table, and Top players by position
// group plus Top 5 by xValue/Potential. PNG export of the whole card
// rasterizes it via html-to-image, the same path every other export in this
// app uses; the Physical section also gets its own focused export via the
// shared exportPhysicalCard primitive (same one players/teams use).
import React, { useMemo, useRef, useState } from 'react';
import { scoreBandColor, scoreToStars, leagueToBand, leagueToRegion } from './constants';
import { teamCrest, teamFotmobId, leagueLogo, leagueFlag } from './cardAssets';
import { PctBar, PHYSICAL_METRIC_LABEL, exportPhysicalCard } from './CustomScatter';
import { TOP5_LEAGUES, TOP9_EUROPE_LEAGUES, buildBenchmarkOverlays } from './physicalConfig';
import { radarRowsSvg } from './TeamReport';
import { teamPhysicalKey } from './teamPhysical';
import PlayerCard from './PlayerCard';
import { Photo, useIsMobile, deliverPng, preloadCardImages, withExportTimeout, showExportError } from './utils';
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
// Same 5-band colour scale as LeagueStyleView.js's league table (duplicated
// rather than imported — that file renders LeagueProfile, so importing back
// would be circular; same reasoning as every other normLg-style helper in
// this app). Keeps "strength coloured like the league table" literal.
const levelColor = (level) => {
  if (level == null) return '#64748b';
  if (level >= 85) return '#22c55e';
  if (level >= 70) return '#4ade80';
  if (level >= 55) return '#facc15';
  if (level >= 40) return '#fb923c';
  return '#f87171';
};

// Percentile of `val` within `arr` via count(<=val)/n*100 (count(>=val) when
// lowerBetter) — same convention every client-computed percentile in this
// app already uses. PPDA is the one dim passed lowerBetter=true: a league
// that presses a lot has a LOW raw PPDA, so counting how many leagues have a
// value >= it is what makes a big bar mean "presses more" instead of "allows
// more passes per challenge", the literal raw-value direction.
function pctOfRaw(arr, val, lowerBetter = false) {
  if (!arr || !arr.length || val == null) return null;
  const n = lowerBetter ? arr.filter(v => v >= val).length : arr.filter(v => v <= val).length;
  return Math.round(n / arr.length * 100);
}

// Small pill marking a bar whose raw value runs the opposite way to its
// percentile — instead of squeezing "(lower = more pressing)" into the label
// itself (that's still the literal truth, just not the text any more).
function InvertedTag() {
  return (
    <span title="Lower raw value = more pressing. The bar and percentile already read the right way round — a bigger bar always means more of what the label says." style={{
      fontSize: 7, fontWeight: 800, color: '#94a3b8', background: '#1e2d45', borderRadius: 3, padding: '1px 4px',
      marginLeft: 5, letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'help', verticalAlign: 1,
    }}>inv</span>
  );
}

// Reusable team crest <img> — falls back from the self-hosted mirror
// (cardAssets.js's TEAM_FOTMOB_MAP, ~3,444 entries but not every club has a
// mirrored PNG, e.g. Hull City) to Fotmob's own public CDN under the same
// team id, instead of just hiding on a 404. Same "never just hide" fix
// already applied to league badges.
function TeamCrestImg({ team, size = 16 }) {
  const primary = teamCrest(team);
  const fid = teamFotmobId(team);
  const fallback = fid ? `https://images.fotmob.com/image_resources/logo/teamlogo/${fid}.png` : '';
  const src = primary || fallback;
  if (!src) return null;
  return <img src={src} alt="" style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0 }}
    onError={e => { if (fallback && e.target.src !== fallback) e.target.src = fallback; else e.target.style.display = 'none'; }} />;
}

function PlayerMiniCard({ p, scoreVal, scoreColor, onClick }) {
  return (
    <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px', borderRadius: 7, cursor: 'pointer', background: '#07090f', border: '1px solid #131c2e' }}>
      <Photo name={p.name} team={p.team} size={28} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#e2e8f4', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 9.5, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden' }}>
          <TeamCrestImg team={p.team} size={11} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.team}</span>
          {p.age != null && <span style={{ flexShrink: 0 }}>· {p.age}y</span>}
        </div>
      </div>
      <div style={{ fontSize: 12, fontWeight: 800, color: scoreColor || '#93c5fd', flexShrink: 0 }}>{scoreVal}</div>
    </div>
  );
}

const SEC = { background: '#0d1624', border: '1px solid #1e2d45', borderRadius: 9, padding: '12px 14px' };
const SEC_TITLE = { fontSize: 9, fontWeight: 700, color: '#c8d4e8', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 10 };
const LBL = { fontSize: 8, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b' };
const VAL = { fontSize: 14, fontWeight: 800, color: '#e2e8f4', marginTop: 2 };
const GROUP_LBL = { fontSize: 9, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 };

const physBtn = (active, borderColor = '#3b7de8', textColor = '#93c5fd') => ({
  background: 'transparent', border: `1px solid ${active ? borderColor : '#1e2d45'}`, color: active ? textColor : '#64748b',
  borderRadius: 6, padding: '3px 8px', fontSize: 9.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
});
const physDropdown = { position: 'absolute', right: 0, top: 26, background: '#0d1220', border: '1px solid #1e2d45', borderRadius: 8, padding: 8, zIndex: 30, minWidth: 180, maxHeight: 240, overflowY: 'auto', boxShadow: '0 4px 20px rgba(0,0,0,.5)' };
const physDropdownTitle = { fontSize: 9, color: '#94a3b8', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 };
const physCheckRow = active => ({ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginBottom: 3, fontSize: 11, color: active ? '#93c5fd' : '#94a3b8' });
const physCheckbox = active => ({ width: 11, height: 11, borderRadius: 2, border: `1px solid ${active ? '#3b7de8' : '#475569'}`, background: active ? '#3b7de8' : 'transparent', flexShrink: 0 });

// The 17 style dims, grouped the same way player/team cards group their own
// metric percentiles. "(spread)" dims measure how much teams WITHIN a league
// differ from each other on that stat (competitive balance / parity), not a
// value judgement on the league itself — so they get a plain-English label
// but no inverted tag.
const STYLE_GROUPS = [
  ['Attacking', ['Shots p90', 'Crosses p90', 'Dribbles p90', 'Progressive Runs p90', 'Through Passes p90']],
  ['Possession', ['Passes p90', 'Pass Accuracy %', 'Long Pass Share', 'Progressive Passes p90', 'Passes to Final Third p90']],
  ['Defending & Pressing', ['PPDA', 'Defensive Duels p90', 'Aerial Duels p90']],
  ['Competitive balance', ['Possession % (spread)', 'PPDA (spread)', 'Passes p90 (spread)', 'Long Pass Share (spread)']],
];
const SPREAD_PLAIN_LABEL = {
  'Possession % (spread)': 'Possession gap between teams',
  'PPDA (spread)': 'Pressing gap between teams',
  'Passes p90 (spread)': 'Passing volume gap between teams',
  'Long Pass Share (spread)': 'Long-ball gap between teams',
};

// data.leagues keys are bare ("England 1"); TOP5_LEAGUES/TOP9_EUROPE_LEAGUES
// use the rest of the app's trailing-period convention ("England 1.") —
// stripped here once so the compare/benchmark presets below actually match
// instead of silently finding zero leagues and falling back to "all".
const BARE_TOP5 = TOP5_LEAGUES.map(l => l.replace(/\.$/, ''));
const BARE_TOP9_EUROPE = TOP9_EUROPE_LEAGUES.map(l => l.replace(/\.$/, ''));

const TEAM_COLS = [
  ['team', 'Team', t => t.team, true],
  ['score', 'Score', t => t.score],
  ['attack', 'Attack', t => t.attack],
  ['defence', 'Defence', t => t.defence],
  ['possession', 'Possession', t => t.possession],
  ['pressing', 'Pressing', t => t.pressing],
  ['style', 'Style', t => t.style, true],
];

export default function LeagueProfile({ leagueName, data, teams = [], players = [], physicalData = null, teamPhysicalRanks = null, onOpenTeam, onOpenNextMove, onClose, onPickLeague }) {
  const isMobile = useIsMobile();
  const rec = data.leagues[leagueName];
  const [includePhysicalSimilar, setIncludePhysicalSimilar] = useState(false);
  const [benchmarkLeagues, setBenchmarkLeagues] = useState(() => new Set());
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [physComparePreset, setPhysComparePreset] = useState('all');
  const [physCompareLeagues, setPhysCompareLeagues] = useState(() => new Set());
  const [physCompareOpen, setPhysCompareOpen] = useState(false);
  const [physExportBusy, setPhysExportBusy] = useState(false);
  const [teamSort, setTeamSort] = useState({ col: 'score', asc: false });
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

  // Every league, carrying its own (bare) name — Object.values alone (the
  // original shape here) can't be filtered/matched back to a league name.
  const allLeagueEntries = useMemo(() => Object.entries(data.leagues).map(([league, r]) => ({ league, ...r })), [data]);

  const styleGroups = useMemo(() => {
    if (!rec) return [];
    const dims = new Set(data.meta.dims || []);
    return STYLE_GROUPS.map(([group, keys]) => {
      const rows = keys.filter(k => dims.has(k)).map(dim => {
        const val = rec.dims?.[dim];
        if (val == null) return null;
        const vals = allLeagueEntries.map(l => l.dims?.[dim]).filter(v => v != null);
        const pct = pctOfRaw(vals, val, dim === 'PPDA');
        if (pct == null) return null;
        return { dim, label: SPREAD_PLAIN_LABEL[dim] || dim, pct, val: round1(val), inverted: dim === 'PPDA' };
      }).filter(Boolean);
      return [group, rows];
    }).filter(([, rows]) => rows.length);
  }, [data, rec, allLeagueEntries]);

  const physKeys = (data.meta.physicalDims || []).map(m => m.replace(/ /g, '_'));
  // Compare presets choose the PERCENTILE POOL (same idea as the player/team
  // physical section's Own league/Top 5/Top 9 Europe/All/Custom toggle — a
  // league has no "own league" equivalent, so this starts at All).
  const physCompareOptions = useMemo(() => Object.keys(data.leagues).filter(lg => lg !== leagueName && data.leagues[lg].physicalRaw).sort(), [data, leagueName]);
  const physPoolEntries = useMemo(() => physCompareLeagues.size ? allLeagueEntries.filter(l => physCompareLeagues.has(l.league)) : allLeagueEntries, [allLeagueEntries, physCompareLeagues]);
  const physRows = useMemo(() => {
    if (!rec?.physicalRaw) return [];
    return (data.meta.physicalDims || []).map(m => {
      const key = m.replace(/ /g, '_');
      const val = rec.physicalRaw?.[key];
      if (val == null) return null;
      const vals = physPoolEntries.map(l => l.physicalRaw?.[key]).filter(v => v != null);
      const norm = m.replace(/_/g, ' ').toLowerCase();
      const pct = pctOfRaw(vals, val);
      return pct == null ? null : [PHYSICAL_METRIC_LABEL[norm] || m, pct];
    }).filter(Boolean);
  }, [data, rec, physPoolEntries, physKeys]);
  const physCohortLine = useMemo(() => {
    const n = physPoolEntries.filter(l => l.physicalRaw).length;
    const word = physComparePreset === 'top5' ? 'Top 5 Leagues' : physComparePreset === 'top9' ? 'Top 9 Europe'
      : physComparePreset === 'all' ? 'All leagues' : [...physCompareLeagues].sort().join(', ');
    return `vs ${n} ${word}`;
  }, [physPoolEntries, physComparePreset, physCompareLeagues]);

  const benchPool = useMemo(() => {
    const raw = {};
    for (const key of physKeys) raw[key] = allLeagueEntries.map(l => l.physicalRaw?.[key]).filter(v => v != null);
    return raw;
  }, [allLeagueEntries, physKeys]);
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
  const topByXValue = useMemo(() => {
    const want = normLg(leagueName);
    return players.filter(p => normLg(p.league) === want && p.xValue).sort((a, b) => b.xValue - a.xValue).slice(0, 5);
  }, [players, leagueName]);
  const topByPotential = useMemo(() => {
    const want = normLg(leagueName);
    return players.filter(p => normLg(p.league) === want && p.potentialScore != null && p.age != null && p.age <= 23)
      .sort((a, b) => b.potentialScore - a.potentialScore).slice(0, 5);
  }, [players, leagueName]);

  const sortedTeams = useMemo(() => {
    const col = TEAM_COLS.find(c => c[0] === teamSort.col);
    const arr = [...leagueTeams];
    if (!col) return arr;
    arr.sort((a, b) => {
      const av = col[2](a), bv = col[2](b);
      if (av == null) return bv == null ? 0 : 1;
      if (bv == null) return -1;
      if (col[3]) return teamSort.asc ? String(av).localeCompare(bv) : String(bv).localeCompare(av);
      return teamSort.asc ? av - bv : bv - av;
    });
    return arr;
  }, [leagueTeams, teamSort]);
  const onTeamSort = key => setTeamSort(s => s.col === key ? { col: key, asc: !s.asc } : { col: key, asc: false });
  const gradeOf = t => teamPhysicalRanks ? teamPhysicalRanks.get(teamPhysicalKey(t.team, t.league, t.season))?.athleticGrade?.pct ?? null : null;

  const exportLeaguePng = async () => {
    if (!cardRef.current) return;
    setExportBusy(true);
    try {
      await withExportTimeout((async () => {
        await ensureMontserratEmbedded();
        const { toPng } = await import('html-to-image');
        // Every remote crest/flag this card references resolved or swapped for a
        // local fallback within a timeout first, so a stalled mobile connection
        // can't hang the export forever the way it used to.
        await preloadCardImages(cardRef.current, { timeoutMs: isMobile ? 8000 : 15000 });
        // pixelRatio 2 on a league-wide table (every team's crest/flag) could
        // multiply well past a comfortable mobile canvas size; capped at 1 there,
        // same 1920-ish output either way since this card isn't a fixed px size.
        const opts = { pixelRatio: isMobile ? 1 : 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, backgroundColor: '#09111e' };
        const dataUrl = await toPng(cardRef.current, opts);
        if (dataUrl) await deliverPng(dataUrl, `${leagueName.replace(/\W+/g, '_')}_profile.png`);
      })(), 20000);
    } catch (e) {
      console.error(e);
      showExportError(e && e.message === 'timeout'
        ? "This is taking too long — check your connection and try again."
        : "Couldn't generate the image. Check your connection and try again.");
    } finally { setExportBusy(false); }
  };

  // Dedicated Physical-section export, same shared primitive the player/team
  // physical cards use: league badge (or flag) in the big circle, country
  // flag next to the name line, league logo next to the league+season line,
  // no archetype, a "vs <comparison>" line, benchmark legend.
  // Download size (item 5): 'portrait' (1080×1350, unchanged) or 'wide'
  // (1920×1080, same canvas as Quick Card/Next Move Sheet, for a Canva slide).
  const [physExportSize, setPhysExportSize] = useState('portrait');
  const exportLeaguePhysicalPng = async () => {
    if (!physRows.length) return;
    setPhysExportBusy(true);
    try {
      await exportPhysicalCard({
        label: leagueName, team: country, league: leagueName, season: rec.seasonsUsed?.[0] || null,
        athleticGrade: rec.physicalScore != null ? Math.round(rec.physicalScore) : null,
        gradeLabel: 'Physical index',
        radarRows: physRows, cohortLine: physCohortLine, hasPer90Note: true, benchmarks,
        headerPhotoUrl: logo || flag, headerCrestUrl: flag, headerLeagueLogoUrl: logo || flag,
        filenamePrefix: 'league_physical',
        size: physExportSize,
      });
    } finally { setPhysExportBusy(false); }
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {styleGroups.map(([group, rows]) => (
                  <div key={group}>
                    <div style={GROUP_LBL}>{group}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {rows.map(r => (
                        <PctBar key={r.dim} label={<>{r.label}{r.inverted && <InvertedTag />}</>} pct={r.pct} val={r.val} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 8, fontSize: 9, color: '#334155' }}>Percentile vs all {allLeagueEntries.length} leagues · right value = raw. PPDA is tagged <InvertedTag /> — a bigger bar always means more pressing, even though its raw value runs the other way.</div>
            </div>

            {/* Physical */}
            <div style={SEC}>
              <div style={{ ...SEC_TITLE, display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', flexWrap: 'wrap', gap: 6 }}>
                <span>Physical — {rec.physicalScore ?? '—'}</span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button onClick={() => { setPhysCompareLeagues(new Set()); setPhysComparePreset('all'); }} style={physBtn(physComparePreset === 'all')}>All leagues</button>
                  <button onClick={() => { setPhysCompareLeagues(new Set(BARE_TOP5.filter(l => physCompareOptions.includes(l)))); setPhysComparePreset('top5'); }} style={physBtn(physComparePreset === 'top5')}>Top 5 Leagues</button>
                  <button onClick={() => { setPhysCompareLeagues(new Set(BARE_TOP9_EUROPE.filter(l => physCompareOptions.includes(l)))); setPhysComparePreset('top9'); }} style={physBtn(physComparePreset === 'top9')}>Top 9 Europe</button>
                  <button onClick={() => setPhysCompareOpen(v => !v)} style={physBtn(physComparePreset === 'custom')}>Custom ▾</button>
                  <button onClick={() => setBenchmarkOpen(v => !v)} style={physBtn(benchmarkLeagues.size > 0, '#f472b6', '#f9a8d4')}>Benchmark ▾</button>
                  <div style={{ display: 'flex', border: '1px solid #1e2d45', borderRadius: 6, overflow: 'hidden' }}>
                    <button onClick={() => setPhysExportSize('portrait')} style={{ background: physExportSize === 'portrait' ? '#0e2040' : 'transparent', color: physExportSize === 'portrait' ? '#60a5fa' : '#64748b', border: 'none', padding: '3px 7px', fontSize: 9.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>Portrait</button>
                    <button onClick={() => setPhysExportSize('wide')} style={{ background: physExportSize === 'wide' ? '#0e2040' : 'transparent', color: physExportSize === 'wide' ? '#60a5fa' : '#64748b', border: 'none', padding: '3px 7px', fontSize: 9.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>16:9</button>
                  </div>
                  <button onClick={exportLeaguePhysicalPng} disabled={physExportBusy} style={{ background: '#0e2040', border: '1px solid #3b7de8', color: '#93c5fd', borderRadius: 6, padding: '3px 9px', fontSize: 10, fontWeight: 700, cursor: 'pointer', opacity: physExportBusy ? 0.6 : 1, whiteSpace: 'nowrap' }}>{physExportBusy ? 'Exporting…' : '⬇ PNG'}</button>
                  {physCompareOpen && (
                    <div style={physDropdown}>
                      <div style={physDropdownTitle}>Compare vs league(s)</div>
                      {physCompareOptions.map(lg => (
                        <label key={lg} style={physCheckRow(physCompareLeagues.has(lg))}
                          onClick={() => { setPhysCompareLeagues(s => { const n = new Set(s); n.has(lg) ? n.delete(lg) : n.add(lg); return n; }); setPhysComparePreset('custom'); }}>
                          <div style={physCheckbox(physCompareLeagues.has(lg))} /><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lg}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {benchmarkOpen && (
                    <div style={physDropdown}>
                      <div style={physDropdownTitle}>Benchmark league average(s)</div>
                      <div style={{ display: 'flex', gap: 4, marginBottom: 6, flexWrap: 'wrap' }}>
                        {[['None', () => new Set()], ['Top 5', () => new Set(BARE_TOP5.filter(l => physCompareOptions.includes(l)))], ['Top 9 Europe', () => new Set(BARE_TOP9_EUROPE.filter(l => physCompareOptions.includes(l)))], ['All', () => new Set(physCompareOptions)]].map(([lbl, fn]) => (
                          <button key={lbl} onClick={() => setBenchmarkLeagues(fn())} style={{ background: 'transparent', border: '1px solid #1e2d45', color: '#94a3b8', borderRadius: 5, padding: '2px 7px', fontSize: 9.5, fontWeight: 600, cursor: 'pointer' }}>{lbl}</button>
                        ))}
                      </div>
                      {physCompareOptions.map(lg => (
                        <label key={lg} style={{ ...physCheckRow(benchmarkLeagues.has(lg)), color: benchmarkLeagues.has(lg) ? '#f9a8d4' : '#94a3b8' }}
                          onClick={() => setBenchmarkLeagues(s => { const n = new Set(s); n.has(lg) ? n.delete(lg) : n.add(lg); return n; })}>
                          <div style={{ ...physCheckbox(benchmarkLeagues.has(lg)), border: `1px solid ${benchmarkLeagues.has(lg) ? '#f472b6' : '#475569'}`, background: benchmarkLeagues.has(lg) ? '#f472b6' : 'transparent' }} /><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lg}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {physRows.length ? (
                <div style={{ position: 'relative', width: '100%', maxWidth: 420, height: 380, margin: '0 auto' }}>
                  <svg viewBox="0 0 420 380" width="100%" height="100%"
                    dangerouslySetInnerHTML={{ __html: radarRowsSvg(420, 380, physRows, { wrapLabels: true, radius: 130, labelGap: 11, fontSize: 10, benchmarks }) }} />
                </div>
              ) : <div style={{ fontSize: 11, color: '#64748b' }}>No physical coverage for this league.</div>}
              {physRows.length > 0 && <div style={{ textAlign: 'center', fontSize: 10.5, color: '#94a3b8', marginTop: 2 }}>{physCohortLine}</div>}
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

            {/* Similar leagues + Next Move summary */}
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <div style={{ ...SEC, flex: 1, minWidth: 280 }}>
                <div style={{ ...SEC_TITLE, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Similar leagues</span>
                  {rec.similarPhysical && (
                    <button onClick={() => setIncludePhysicalSimilar(v => !v)} style={physBtn(includePhysicalSimilar, '#60a5fa', '#93c5fd')}>+physical</button>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {similarList.slice(0, 10).map((s, i) => {
                    const sRec = data.leagues[s.league];
                    const sDotName = toDotName(s.league);
                    const sLogo = leagueLogo(sDotName), sFlag = leagueFlag(sDotName);
                    const simColor = s.similarity >= 70 ? '#22c55e' : s.similarity >= 50 ? '#f59e0b' : '#64748b';
                    return (
                      <div key={s.league} onClick={() => onPickLeague && onPickLeague(s.league)}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', borderBottom: '1px solid #131c2e', cursor: onPickLeague ? 'pointer' : 'default' }}>
                        <div style={{ width: 14, fontSize: 9.5, color: '#475569', flexShrink: 0 }}>{i + 1}</div>
                        {(sLogo || sFlag) && <img src={sLogo || sFlag} alt="" style={{ width: 16, height: 16, objectFit: 'contain', flexShrink: 0 }}
                          onError={e => { if (sFlag && e.target.src !== sFlag) e.target.src = sFlag; else e.target.style.display = 'none'; }} />}
                        <div style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#e2e8f4', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.league}</div>
                        <div style={{ width: 24, fontSize: 10.5, fontWeight: 700, color: sRec?.level != null ? levelColor(sRec.level) : '#64748b', textAlign: 'right', flexShrink: 0 }}>{sRec?.level ?? '—'}</div>
                        <div style={{ width: 56, flexShrink: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: 11, fontWeight: 800, color: simColor }}>{s.similarity}%</div>
                          <div style={{ height: 3, background: '#0c1120', borderRadius: 2, marginTop: 2 }}>
                            <div style={{ width: `${Math.max(0, Math.min(100, s.similarity))}%`, height: '100%', borderRadius: 2, background: simColor }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div style={{ ...SEC, flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column' }}>
                <div style={SEC_TITLE}>Next Move from {leagueName}</div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 10 }}>Closest leagues by style distance. Open the full chart to plot it, switch to Level diff or Blend, or measure from a different league.</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
                  {(rec.similar || []).slice(0, 4).map(s => (
                    <div key={s.league} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span style={{ color: '#e2e8f4' }}>{s.league}</span><span style={{ color: '#60a5fa', fontWeight: 700 }}>{s.similarity}% similar</span>
                    </div>
                  ))}
                </div>
                {onOpenNextMove && <button onClick={() => onOpenNextMove(leagueName)} style={{ marginTop: 'auto', background: '#0e2040', border: '1px solid #3b7de8', color: '#93c5fd', borderRadius: 6, padding: '7px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>Open Next Move from this league →</button>}
              </div>
            </div>

            {/* Teams */}
            <div style={SEC}>
              <div style={SEC_TITLE}>Teams ({leagueTeams.length})</div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '4px 8px', borderBottom: '1px solid #1e2d45' }} />
                      {TEAM_COLS.map(([key, label, , isStr]) => (
                        <th key={key} onClick={() => onTeamSort(key)} style={{ textAlign: isStr ? 'left' : 'right', padding: '4px 8px', color: teamSort.col === key ? '#93c5fd' : '#94a3b8', fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', borderBottom: '1px solid #1e2d45', whiteSpace: 'nowrap', cursor: 'pointer' }}>
                          {label}{teamSort.col === key ? (teamSort.asc ? ' ↑' : ' ↓') : ''}
                        </th>
                      ))}
                      <th onClick={() => onTeamSort('grade')} style={{ textAlign: 'right', padding: '4px 8px', color: teamSort.col === 'grade' ? '#93c5fd' : '#94a3b8', fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', borderBottom: '1px solid #1e2d45', whiteSpace: 'nowrap', cursor: 'pointer' }}>
                        Phys. grade{teamSort.col === 'grade' ? (teamSort.asc ? ' ↑' : ' ↓') : ''}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTeams.map(t => {
                      const grade = gradeOf(t);
                      return (
                        <tr key={t.team + t.season} style={{ cursor: onOpenTeam ? 'pointer' : 'default' }} onClick={() => onOpenTeam && onOpenTeam({ team: t.team, league: t.league, season: t.season })}>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e' }}><TeamCrestImg team={t.team} size={16} /></td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', color: '#e2e8f4', fontWeight: 600, whiteSpace: 'nowrap' }}>{t.team}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#93c5fd', fontWeight: 700 }}>{t.score != null ? t.score.toFixed(1) : '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.attack ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.defence ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.possession ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'right', color: '#cbd5e1' }}>{t.pressing ?? '—'}</td>
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid #131c2e', textAlign: 'left', color: '#94a3b8', whiteSpace: 'nowrap' }}>{t.style || '—'}</td>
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
              {topPlayersByGroup.length === 0 && topByXValue.length === 0 && <div style={{ fontSize: 11, color: '#64748b' }}>No player data for this league.</div>}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
                {topPlayersByGroup.map(([g, list]) => (
                  <div key={g}>
                    <div style={GROUP_LBL}>{g}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {list.map(p => (
                        <PlayerMiniCard key={p.id} p={p} onClick={() => setSelPlayer(p)}
                          scoreVal={p.careerScore != null ? p.careerScore.toFixed(1) : '—'}
                          scoreColor={p.careerScore != null ? scoreBandColor(p.careerScore) : null} />
                      ))}
                    </div>
                  </div>
                ))}
                {topByXValue.length > 0 && (
                  <div>
                    <div style={GROUP_LBL}>Top 5 by xValue</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {topByXValue.map(p => (
                        <PlayerMiniCard key={p.id} p={p} onClick={() => setSelPlayer(p)} scoreVal={`£${(p.xValue / 1e6).toFixed(1)}m`} />
                      ))}
                    </div>
                  </div>
                )}
                {topByPotential.length > 0 && (
                  <div>
                    <div style={GROUP_LBL}>Top 5 by Potential (≤23)</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {topByPotential.map(p => (
                        <PlayerMiniCard key={p.id} p={p} onClick={() => setSelPlayer(p)}
                          scoreVal={p.potentialScore.toFixed(1)} scoreColor={scoreBandColor(p.potentialScore)} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {selPlayer && <PlayerCard player={selPlayer} players={players} onClose={() => setSelPlayer(null)} onOpenPlayer={setSelPlayer} physicalData={physicalData} />}
    </div>
  );
}
