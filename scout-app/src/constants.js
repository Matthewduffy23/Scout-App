// One league-strength table, same values as build_players.py/train_xvalue.py/server.py
// (Version R, approved via Pipeline\reviews\scoring_value_review.md Part 4 + §6.7 audit).
// This used to be a different base scale from Pipeline's own table (England 1.=100 here
// vs 99 there, Spain 1.=87.84 here vs 90/95 there, etc.) — not just missing deltas, a
// genuinely different number on every shared league. Now identical everywhere.
export const LEAGUE_STRENGTHS = {
  'England 1.':99.00,'Spain 1.':95.00,'Germany 1.':95.00,'Italy 1.':95.00,'France 1.':92.00,
  'Portugal 1.':78.00,'Brazil 1.':79.00,'England 2.':78.00,'Belgium 1.':78.00,'Spain 2.':77.00,
  'Argentina 1.':74.00,'Denmark 1.':72.78,'USA 1.':72.00,'Turkey 1.':75.00,'Netherlands 1.':75.00,
  'Poland 1.':70.00,'Croatia 1.':65.00,'Germany 2.':74.00,'Japan 1.':70.00,'Switzerland 1.':69.45,
  'Norway 1.':68.67,'Mexico 1.':71.00,'Sweden 1.':68.00,'Colombia 1.':69.00,'Czech 1.':69.00,
  'Ecuador 1.':67.29,'Saudi 1.':67.00,'Greece 1.':68.00,'Argentina 2.':66.12,'France 2.':70.00,
  'Italy 2.':70.00,'Hungary 1.':65.00,'Austria 1.':68.00,'Morocco 1.':65.14,'Korea 1.':64.75,
  'Paraguay 1.':64.55,'Russia 1.':68.00,'England 3.':63.00,'Romania 1.':63.76,'Scotland 1.':64.00,
  'Algeria 1.':63.57,'Uruguay 1.':62.39,'Cyprus 1.':62.00,'Chile 1.':61.80,'Egypt 1.':61.22,
  'Israel 1.':62.00,'Brazil 2.':61.00,'Slovenia 1.':59.00,'Bolivia 1.':59.25,'Slovakia 1.':58.00,
  'Azerbaijan 1.':57.00,'South Africa 1.':58.27,'UAE 1.':57.49,'Costa Rica 1.':56.90,'Peru 1.':56.90,
  'Germany 3.':63.00,'Spain 3.':58.00,'Portugal 2.':58.00,'Bulgaria 1.':57.00,'Australia 1.':57.00,
  'Serbia 1.':55.00,'Poland 2.':54.00,'Norway 2.':54.00,'Sweden 2.':54.00,'Albania 1.':56.00,
  'Bosnia 1.':56.00,'Kosovo 1.':56.00,'Japan 2.':56.00,'England 4.':53.00,'Ireland 1.':53.00,
  'Kazakhstan 1.':52.39,'Nigeria 1.':52.00,'Denmark 2.':52.00,'Scotland 2.':55.00,'France 3.':61.00,
  'Ecuador 2.':51.61,'Romania 2.':51.61,'Tunisia 1.':55.00,'Venezuela 1.':50.63,'Belgium 2.':50.43,
  'Finland 1.':50.43,'Colombia 2.':50.43,'Czech 2.':52.00,'Northern Ireland 1.':50.00,'Armenia 1.':49.84,
  'Montenegro 1.':49.84,'Georgia 1.':49.65,'Switzerland 2.':52.00,'Zambia 1.':48.47,'Uzbekistan 1.':48.27,
  'Cyprus 2.':48.27,'Iceland 1.':48.08,'Italy 3.':54.00,'North Macedonia 1.':46.71,'China 1.':46.70,
  'Turkey 2.':52.00,'Panama 1.':46.10,'Korea 2.':45.53,'Brazil 3.':45.14,'Lithuania 1.':44.35,'Luxembourg 1.':42.61,
  'Netherlands 2.':48.00,'Malta 1.':43.96,'Moldova 1.':42.39,'Estonia 1.':42.00,'USA 2.':42.00,
  'Latvia 1.':42.00,'Wales 1.':42.00,'Hungary 2.':42.00,'Norway 3.':42.00,'Montenegro 2.':41.80,
  'Canada 1.':40.24,'Austria 2.':40.24,'Israel 2.':42.00,'England 7.':39.25,'Germany 4.':42.00,
  'Portugal 3.':42.00,'Faroe Islands 1.':37.02,'Saudi 2.':37.02,'Qatar 1.':47.00,'England 5.':35.33,
  'Andorra 1.':35.33,'England 9.':33.37,'Serbia 2.':37.00,'Brazil 4.':32.00,'Denmark 3.':31.41,
  'Sweden 3.':31.41,'Slovenia 2.':32.00,'Slovakia 2.':32.00,'Italy 4.':32.00,'Ukraine 2.':32.00,
  'Greece 2.':32.00,'Netherlands 3.':29.06,'Germany 5.':27.00,'Italy 5.':27.00,'Portugal 4.':27.00,
  'USA 3.':24.55,'Scotland 3.':22.00,'Sweden 4.':22.00,'Switzerland 4.':22.00,'Czech 3.':22.00,
  'Switzerland 3.':35.00,
  'Denmark 4.':22.00,'Germany 6.':22.00,'England 6.':18.08,'Kazakhstan 2.':18.08,'Kyrgyzstan 1.':18.08,
  'Malta 2.':18.08,'England 8.':17.69,'Ukraine 3.':17.00,'Serbia 3.':17.00,'Ireland 2.':12.00,
  'England 10.':5.92,'Estonia 2.':5.00,'Ukraine 1.':62.00,
};

export const HIDDEN_LEAGUES = new Set([
  'Bolivia 1.','UAE 1.','Costa Rica 1.','Nigeria 1.','Qatar 1.','Uzbekistan 1.',
  'Poland 2.','Panama 1.','Lithuania 1.','USA 2.','Faroe Islands 1.','Germany 4.',
  'Portugal 3.','Slovenia 2.','Slovakia 2.','USA 3.','Scotland 3.','England 6.',
  'Ireland 2.','Estonia 2.','Andorra 1.','Argentina 2.','Colombia 2.','Cyprus 2.',
  'Ecuador 2.','Hungary 2.','Kazakhstan 2.','Kyrgyzstan 1.','Malta 2.','Montenegro 2.',
  'Netherlands 3.','Norway 3.','Romania 2.','Saudi 2.','Ukraine 2.','Zambia 1.','Italy 4.',
]);

export const YOUTH_LEAGUES = new Set([
  'Sweden 4.','Switzerland 4.','Ukraine 3.','Brazil 4.','Czech 3.','Denmark 4.',
  'Germany 5.','Germany 6.','Italy 5.','Portugal 4.','Serbia 3.',
  'England 7.','England 8.','England 9.','England 10.',
]);

export const INTERNATIONAL_LEAGUES = new Set([
  'UEFA WC Qualifiers.','UEFA U21 Euros.','UEFA U19 Euros.','Asia WC Qualifiers.',
  'AFCON.','AFCON U20.','AFCON U17.','AFCON Qualifiers.','S.America Qualifiers.',
  'U20 World Cup.','U17 World Cup.',
]);

export const CONTINENTAL_LEAGUES = new Set([
  'Conference League.','Conference League Qualifiers.','Europa League.',
  'Europa League Qualifiers.','Champions League.','Champions League Qualifiers.',
  'Asia Champions League.','Africa Champions League.','Copa Libertadores.',
  'U20 Copa.','Club World Cup.','UEFA Youth League.',
]);

export const GBE_LEAGUE_BANDS = {
  'England 1.':1,'England 2.':1,'England 3.':1,'England 4.':1,'England 5.':1,
  'England 6.':1,'England 7.':1,'England 8.':1,'England 9.':1,'England 10.':1,
  'Scotland 1.':1,'Scotland 2.':1,'Scotland 3.':1,'Wales 1.':1,'Ireland 1.':1,'Northern Ireland 1.':1,
  'Spain 1.':1,'Germany 1.':1,'Italy 1.':1,'France 1.':1,
  'Portugal 1.':2,'Netherlands 1.':2,'Belgium 1.':2,'Turkey 1.':3,'Brazil 1.':2,
  'USA 1.':3,'Argentina 1.':3,'Mexico 1.':3,
  'Czech 1.':4,'Croatia 1.':4,'Switzerland 1.':4,'Spain 2.':4,'Germany 2.':4,
  'Ukraine 1.':4,'Greece 1.':4,'Colombia 1.':4,'Austria 1.':4,'Denmark 1.':4,'France 2.':4,'Russia 1.':4,'Japan 1.':4,
  'Serbia 1.':5,'Poland 1.':5,'Chile 1.':5,'Uruguay 1.':5,
  'Sweden 1.':5,'Norway 1.':5,'Italy 2.':5,'Hungary 1.':5,'Korea 1.':5,'Australia 1.':5,'Slovenia 1.':6,
};

export const COUNTRY_TO_REGION = {
  'England':'Europe','Spain':'Europe','Germany':'Europe','Italy':'Europe','France':'Europe',
  'Belgium':'Europe','Portugal':'Europe','Netherlands':'Europe','Croatia':'Europe',
  'Switzerland':'Europe','Norway':'Europe','Sweden':'Europe','Cyprus':'Europe','Czech':'Europe','Turkey':'Europe',
  'Greece':'Europe','Austria':'Europe','Hungary':'Europe','Romania':'Europe','Scotland':'Europe',
  'Slovenia':'Europe','Slovakia':'Europe','Ukraine':'Europe','Bulgaria':'Europe','Serbia':'Europe',
  'Albania':'Europe','Bosnia':'Europe','Kosovo':'Europe','Ireland':'Europe','Finland':'Europe',
  'Armenia':'Europe','Georgia':'Europe','Poland':'Europe','Iceland':'Europe',
  'North Macedonia':'Europe','Latvia':'Europe','Montenegro':'Europe','Denmark':'Europe',
  'Estonia':'Europe','Northern Ireland':'Europe','Wales':'Europe','Russia':'Europe',
  'Kazakhstan':'Europe','Lithuania':'Europe','Malta':'Europe','Moldova':'Europe',
  'Israel':'Europe','Andorra':'Europe','Faroe Islands':'Europe','Luxembourg':'Europe',
  'Brazil':'South America','Argentina':'South America','Colombia':'South America',
  'Ecuador':'South America','Paraguay':'South America','Uruguay':'South America',
  'Chile':'South America','Bolivia':'South America','Peru':'South America',
  'Venezuela':'South America','Panama':'South America',
  'USA':'North America','Mexico':'North America','Costa Rica':'North America','Canada':'North America',
  'Morocco':'Africa','Algeria':'Africa','Egypt':'Africa','Nigeria':'Africa',
  'Tunisia':'Africa','South Africa':'Africa','Zambia':'Africa',
  'Japan':'Asia','Korea':'Asia','Saudi':'Asia','UAE':'Asia','Qatar':'Asia',
  'Uzbekistan':'Asia','China':'Asia','Azerbaijan':'Asia','Kyrgyzstan':'Asia',
  'Australia':'Asia',
};

export const PRESET_LEAGUES = {
  'Top 5 Europe': new Set(['England 1.','France 1.','Germany 1.','Italy 1.','Spain 1.']),
  'Top 20 Europe': new Set([
    'England 1.','Italy 1.','Spain 1.','Germany 1.','France 1.',
    'England 2.','Portugal 1.','Belgium 1.','Turkey 1.','Germany 2.',
    'Spain 2.','France 2.','Netherlands 1.','Austria 1.','Switzerland 1.',
    'Denmark 1.','Croatia 1.','Italy 2.','Czech 1.','Norway 1.','Sweden 1.',
  ]),
  'EFL (England 2–4)': new Set(['England 2.','England 3.','England 4.']),
  'UK': new Set([
    'England 1.','England 2.','England 3.','England 4.','England 5.','England 6.',
    'Scotland 1.','Scotland 2.','Wales 1.','Ireland 1.','Northern Ireland 1.','Ireland 2.',
  ]),
};

// Derive ALL_LEAGUES from LEAGUE_STRENGTHS (excludes international/continental)
export const ALL_LEAGUES = Object.keys(LEAGUE_STRENGTHS);

// Standard leagues shown by default (exclude hidden + youth)
export const DEFAULT_LEAGUES = new Set(
  ALL_LEAGUES.filter(l => !HIDDEN_LEAGUES.has(l) && !YOUTH_LEAGUES.has(l))
);

export const ROLE_KEY_LABELS={GK:'Goalkeeper',CB:'Centre Back',FB:'Fullback',CM:'Central Mid',ATT:'Attacker',CF:'Striker'};
export const ROLES_BY_KEY={
  GK:['Shot Stopper GK','Ball Playing GK','Sweeper GK','Complete GK'],
  CB:['Ball Playing CB','Wide CB','Box Defender'],
  FB:['Build Up FB','Attacking FB','Defensive FB','Wide Creator FB','Wide Carrier FB'],
  CM:['Deep Playmaker CM','Advanced Playmaker CM','Defensive Midfielder DM','Goal Threat CM','Ball Carrying CM','Box-to-Box CM'],
  ATT:['Playmaker ATT','Goal Threat ATT','Ball Carrier ATT'],
  CF:['Target Man CF','Goal Threat CF','Link Up CF','False-9 Runner CF','False-9 Passer CF'],
};
export const ALL_SEASONS=['2026-27','2025-26','2024-25','2023-24','2022-23','2021-22','2020-21','2019-20','2018-19'];
// Newest split-year season — drives the sidebar "Played in <season> only" toggles.
export const CURRENT_SEASON=ALL_SEASONS[0];
// Previous split-year season — the sidebar "Played in" filter's second tickbox.
export const PREV_SEASON=ALL_SEASONS[1];
// Newest-first order over BOTH season formats: each split-year season, then the
// calendar year it starts in ('2026-27','2026','2025-26','2025',...). Derived from
// ALL_SEASONS so it moves forward on its own at a season transition.
export const SEASON_RECENCY_ORDER=ALL_SEASONS.flatMap(s=>[s,s.slice(0,4)]);
// Latest seasonsDetail entry that carries metrics (g). seasonsDetail keys are
// stored oldest-first, so Object.values(...)[0] is the OLDEST season, not the latest.
// Has per-90 metrics. Display-only seasons carry g:{} — truthy, but nothing in it.
export const hasMetrics = d => !!(d && d.g && Object.values(d.g).some(a => a && a.length));
// xG / xA season totals for the stats row a card shows (an allSeasonsSummary row) and
// that row's seasonsDetail entry. The pipeline's xgSeason/xaSeason are the totals of
// ONE row — the player's current club, league and season — so they're used only for
// that row. Any other row: per-90 x mins/90 from that row's own metrics; null when
// the season has none (display-only seasons) or the detail isn't for that row.
export function seasonXgXa(player, row, sd){
  const out = { xg: null, xa: null };
  if (!row) return out;
  const own = row.s === player.season && row.l === player.league && row.team === player.team;
  const match = sd && sd.season === row.s && sd.league === row.l;
  const mins = Number(row.mins != null ? row.mins : match ? sd.minutes : null);
  const per90 = (...keys) => {
    if (!match) return null;
    const hit = ((sd.g && sd.g.A) || []).find(r => keys.includes(String(r[0]).toLowerCase().trim()));
    const v = hit ? Number(hit[2]) : NaN;
    return Number.isFinite(v) && Number.isFinite(mins) && mins > 0 ? v * mins / 90 : null;
  };
  out.xg = own && Number.isFinite(player.xgSeason) ? player.xgSeason : per90('xg', 'xg per 90');
  out.xa = own && Number.isFinite(player.xaSeason) ? player.xaSeason : per90('xa', 'xa per 90', 'expected assists');
  return out;
}
export function latestSeasonDetail(player){
  const sd=player.seasonsDetail||{};
  for(const s of SEASON_RECENCY_ORDER){ if(hasMetrics(sd[s])) return sd[s]; }
  return Object.values(sd).reverse().find(hasMetrics)||null;
}

// A split-year season "bucket" (e.g. "2025-26") also matches the literal
// calendar-year season that's concurrent with it (e.g. "2025"). Calendar
// leagues (Brazil, Argentina, etc.) store their own literal Wyscout season
// label in p.sh — "2025", "2026" — never rewritten to split-year format,
// unlike the season-sliced CSVs the other apps read (that relabeling
// happens in split_seasons.py, not here — Scout Index deliberately keeps
// every season's literal label distinct for accurate career history).
// Year Y is concurrent with split-year bucket "Y-(Y+1)": calendar 2026
// belongs in the "2026-27" bucket, NOT "2025-26" (already finished by the
// time 2026 started) — added 2026-08-11, matches the same direction fixed
// in the pipeline's split_seasons.py the same day.
export function seasonBucketMatch(literalSeason, bucketLabel){
  if(literalSeason===bucketLabel) return true;
  const m=bucketLabel.match(/^(\d{4})-\d{2}$/);
  return !!(m && literalSeason===m[1]);
}

// seasonsDetail entry for the sidebar season filter: 'all' -> latest season with
// metrics; a specific season -> that season's entry, matched through p.sh in the
// same order getDisplayScore uses (skipping display-only rows), so per-90 metrics
// and the score describe the same season. null when that season has no metrics
// (the pipeline builds none under ~400 minutes).
export function seasonDetailFor(player,season,leagues){
  if(!season||season==='all') return latestSeasonDetail(player);
  for(const h of seasonRowsFor(player,season,leagues)){
    const d=seasonEntryFor(player,h);
    if(hasMetrics(d)) return d;
  }
  return null;
}
// Style (QC_ROLES hexagon) scores — single source of truth for the sidebar Style
// filter, shared with the QuickCard hexagon and the Profile tab's Style Scores panel
// (those two already resolve their own "selected season" sd via quickCardSeason /
// PlayerCard's own season tabs and read sd.qcRoles directly in 'season' mode — same
// rule, applied to the season each surface already has in hand). mode 'season' reads
// that season's own seasonsDetail[season].qcRoles (incl. Anchor/Destroyer — the
// pipeline only ever writes one of the two per player, never both, so no renaming is
// needed); mode 'career' (default) reads the career-blended qcRoleCareerScores.
// Returns null when 'season' has no qc data for that player — the caller shows "—"
// and excludes them from the filter, rather than silently falling back to career.
export function styleRolesFor(player,mode,season,leagues){
  if(mode==='season'){
    const sd=seasonDetailFor(player,season,leagues);
    return (sd&&sd.qcRoles&&Object.keys(sd.qcRoles).length)?sd.qcRoles:null;
  }
  return player.qcRoleCareerScores||player.qcLatestRoles||null;
}
// Rounds a raw 0-100 QC_ROLES score to the /10 integer the hexagon's fill count (and
// the Profile bar's rounded value) visually show — Math.round(raw/10) — so a sidebar
// "min N" filter keeps exactly the players who SHOW as N or higher, not just the ones
// whose raw score is >= N*10.
export function styleScoreDisplay(raw){
  return Math.round(raw/10);
}
// A player's real rows (p.sh) in a season, best first. A player can have several:
// a calendar-year row counts toward the split-year season (2026 -> 2026-27), and a
// mid-season move gives two leagues. Display-only rows carry no score and are
// skipped. Preference: a league in the sidebar filter, the player's current league
// first, so filtering to England 3 shows the England 3 row — not whichever row
// happens to be stored first.
export function seasonRowsFor(player,season,leagues){
  const inF=h=>!leagues||leagues.has(h.l);
  const rank=h=>(inF(h)?0:2)+(h.l===player.league?0:1);
  return (player.sh||[]).map((h,i)=>[h,i]).filter(([h])=>!h.displayOnly&&seasonBucketMatch(h.s,season))
    .sort((a,b)=>rank(a[0])-rank(b[0])||a[1]-b[1]).map(([h])=>h);
}
// League filter + season filter together. With a season selected, the league filter
// means "was in a filtered league DURING that season": the player needs a real row
// in the season whose league is in the filter (that row is also the one shown).
// With All seasons it keeps meaning the player's current league.
export function leagueSeasonMatch(player,season,leagues){
  if(!season||season==='all') return leagues.has(player.league);
  return seasonRowsFor(player,season,leagues).some(h=>leagues.has(h.l));
}
// The league a player is judged and shown in: the selected season's row's league,
// or the current league with All seasons.
export function seasonLeagueFor(player,season,leagues){
  if(!season||season==='all') return player.league;
  return seasonRowFor(player,season,leagues)?.l||player.league;
}
export function seasonRowFor(player,season,leagues){ return seasonRowsFor(player,season,leagues)[0]||null; }
// The full season entry (club, per-90s, roles) for one p.sh row. seasonsDetail keeps
// one entry per season label; seasonsDetailAll keeps one per season AND league.
// Club and league to SHOW for a player: the selected season's row (see seasonRowsFor),
// or the current club when all seasons are shown. Same answer in the table and chart.
export function seasonClubFor(player,season,leagues){
  if(!season||season==='all') return {team:player.team,league:player.league,current:true};
  const h=seasonRowFor(player,season,leagues);
  if(!h) return {team:player.team,league:player.league,current:true};
  const e=seasonEntryFor(player,h);
  const team=e?.team||player.team;
  return {team,league:h.l,current:team===player.team&&h.l===player.league};
}
// Default club (league) for a season when none was picked — the app-wide row rule
// (seasonRowsFor: the player's current league first, then stored order), restricted to
// leagues the season actually has a summary row for. A season with no scored row
// (display-only) applies the same preference to its summary rows. Used by the Scouting
// Card, Quick Card and Pager so all cards — and the table, scatter and Trend — agree.
export function defaultSeasonLeague(player,season){
  const S=(player.allSeasonsSummary||[]).filter(r=>r.s===season);
  const h=seasonRowsFor(player,season).find(x=>x.s===season&&S.some(r=>r.l===x.l));
  if(h) return h.l;
  return (S.find(r=>r.l===player.league)||S[0]||{}).l||null;
}
// seasonsDetail entry for exactly this season + league, or null. Never another season's
// or club's entry: a season that only has cup / international rows has no detail, and
// a card then shows that season's stats with no bars rather than borrowing older ones.
export function seasonDetailExact(player,season,league){
  const e=(player.seasonsDetailAll||[]).find(x=>x.season===season&&x.league===league);
  if(e) return e;
  const d=player.seasonsDetail?.[season];
  return d&&(!league||d.league===league)?d:null;
}
// Team Context card scores (Quality, Attack, Possession, Pressing, ...) for one season row:
// the row's stored teamContext, else the player's own. The one rule the Quick Card,
// Player Pager and the sidebar Team context filter all use.
export function seasonTeamContext(player,sd){
  return (sd&&sd.teamContext&&Object.keys(sd.teamContext).length)?sd.teamContext:(player.teamContext||{});
}
export function seasonEntryFor(player,row){
  if(!row) return null;
  const e=(player.seasonsDetailAll||[]).find(x=>x.season===row.s&&x.league===row.l);
  if(e) return e;
  const d=player.seasonsDetail?.[row.s];
  return d&&d.league===row.l?d:null;
}
// GK/CB/FB/CM/ATT/CF from a raw position token string (first/primary token
// only) — mirrors the pipeline's own pos_to_rk() in build_players.py exactly,
// so a season's own position classifies into the same pool the pipeline
// would assign if that were the player's current season. Scatter-only,
// frontend-only, added 2026-10-20 for season-based pool membership.
export function posToRk(pos){
  const tok=String(pos||'').trim().toUpperCase().split(',')[0].trim();
  if(tok==='GK') return 'GK';
  if(tok==='CB'||tok==='LCB'||tok==='RCB') return 'CB';
  if(tok==='RB'||tok==='LB'||tok==='RWB'||tok==='LWB') return 'FB';
  if(tok==='DMF'||tok==='CMF'||tok==='LCMF'||tok==='RCMF'||tok==='LDMF'||tok==='RDMF') return 'CM';
  if(tok==='RW'||tok==='RWF'||tok==='LW'||tok==='LWF'||tok==='AMF'||tok==='RAMF'||tok==='LAMF') return 'ATT';
  if(tok==='CF') return 'CF';
  return '';
}
// This season's own position string (seasonsDetail/seasonsDetailAll), or the
// player's current position with 'all'/no season. Falls back to the current
// position if the season has no position on record (e.g. a display-only row).
export function seasonPositionFor(player,season,leagues){
  if(!season||season==='all') return player.position;
  const e=seasonEntryFor(player,seasonRowFor(player,season,leagues));
  return e?.position||player.position;
}
// Season-aware position-group membership (Scatter only): with a season
// selected, a player's pool is driven by THAT season's own position, not
// today's pipeline-baked roleKey — a 2022-23 CF shows in the CF pool for
// 2022-23 even if he's a winger now. 'all' keeps using the current roleKey,
// unchanged (identical to p.roleKey).
export function seasonRoleKeyFor(player,season,leagues){
  if(!season||season==='all') return player.roleKey;
  return posToRk(seasonPositionFor(player,season,leagues))||player.roleKey;
}
// [percentile, per-90 value] for one metric in a seasonsDetail entry, or null.
export function metricFromDetail(sd,key){
  for(const grp of ['A','D','P']){
    const found=(sd?.g?.[grp]||[]).find(x=>x[0]===key);
    if(found) return {pct:found[1],val:parseFloat(found[2])};
  }
  return null;
}

// Per-90 metrics offered by the sidebar metric filters (keys must match the
// pipeline's seasonsDetail g-group names exactly).
// Display wording for per-90 metric keys, matching the Streamlit apps. Keys are the
// data's lookup keys and never change; only what's shown does.
export const METRIC_DISPLAY = {
  'xA':'Expected Assists','Touches in Box':'Touches in Opposition Box',
  'Pass %':'Passing %','Forward Pass %':'Forward Passing %','Long Pass %':'Long Passing %',
  'Prog Pass %':'Progressive Passing %','Shot %':'Shooting Accuracy %','Cross %':'Crossing Accuracy %',
  'Dribble %':'Dribbling Success %','Conversion %':'Conversion Rate %',
  'Aerial Duel %':'Aerial Duel Success %','Defensive Duel %':'Defensive Duel Success %',
  'Offensive Duel %':'Offensive Duel Success %',
  'Passes to F3rd':'Passes to Final 3rd','Passes to F3rd %':'Passes to Final 3rd %',
  'Passes to Box':'Passes to Penalty Area','Passes to Box %':'Passes to Penalty Area %',
};
export const metricLabel = k => METRIC_DISPLAY[k] || k;
export const METRIC_OPTIONS=[
  {label:'xG',key:'xG'},{label:'Expected Assists',key:'xA'},
  {label:'Goals: Non-Penalty',key:'Goals: Non-Penalty'},{label:'Shots',key:'Shots'},
  {label:'Touches in Opposition Box',key:'Touches in Box'},{label:'Progressive Runs',key:'Progressive Runs'},
  {label:'Crosses',key:'Crosses'},{label:'Passing %',key:'Pass %'},
  {label:'Passes',key:'Passes'},{label:'Progressive Passes',key:'Progressive Passes'},
  {label:'Dribbles',key:'Dribbles'},{label:'Dribbling Success %',key:'Dribble %'},
  {label:'Key Passes',key:'Key Passes'},{label:'Deep Completions',key:'Deep Completions'},
  {label:'Defensive Duel Success %',key:'Defensive Duel %'},{label:'Aerial Duel Success %',key:'Aerial Duel %'},
  {label:'Interceptions',key:'PAdj Interceptions'},{label:'Defensive Duels',key:'Defensive Duels'},
];
export const METRIC_OPTIONS_EXTRA=[
  {label:'Conversion Rate %',key:'Conversion %'},{label:'Shooting Accuracy %',key:'Shot %'},
  {label:'Header Goals',key:'Header Goals'},{label:'Crossing Accuracy %',key:'Cross %'},
  {label:'Accelerations',key:'Accelerations'},{label:'Offensive Duels',key:'Offensive Duels'},
  {label:'Offensive Duel Success %',key:'Offensive Duel %'},{label:'Aerial Duels',key:'Aerial Duels'},
  {label:'Shots Blocked',key:'Shots Blocked'},{label:'Forward Passes',key:'Forward Passes'},
  {label:'Forward Passing %',key:'Forward Pass %'},{label:'Long Passes',key:'Long Passes'},
  {label:'Long Passing %',key:'Long Pass %'},{label:'Passes to Final 3rd',key:'Passes to F3rd'},
  {label:'Passes to Final 3rd %',key:'Passes to F3rd %'},{label:'Passes to Penalty Area',key:'Passes to Box'},
  {label:'Passes to Penalty Area %',key:'Passes to Box %'},{label:'Progressive Passing %',key:'Prog Pass %'},
  {label:'Smart Passes',key:'Smart Passes'},
  {label:'GK: Save Rate',key:'Save Rate'},{label:'GK: Goals Prevented',key:'Goals Prevented'},
  {label:'GK: Goals Conceded',key:'Goals Conceded'},{label:'GK: xG Against',key:'xG Against'},
  {label:'GK: Shots Against',key:'Shots Against'},{label:'GK: Exits',key:'Exits'},
];

// Position-group colours (roleKey), shared by PlayerCard's squad views and the scatter chart.
export const POS_COLORS = { GK:'#f59e0b', CB:'#3b7de8', FB:'#22c55e', CM:'#a78bfa', ATT:'#f97316', CF:'#ec4899' };

export function scoreBandColor(s){
  if(s>=81) return '#22c55e';
  if(s>=70) return '#3b82f6';
  if(s>=60) return '#f59e0b';
  return '#6b7280';
}

// Level bands on the 0-100 score scale — the ONE single source for cutoffs, labels,
// stars AND colour. Recalibrated against Version R (Pipeline\reviews\scoring_value_review.md
// Part 6) — every other copy found in the §6.7 audit (ScatterChart's CHART_TIERS,
// QuickCard's CAREER_LEAGUE_BANDS/scoreLeagueTier/scatterBands override, PlayerPager's
// TIER_LEAGUE + its score-wheel colour, PlayerCard's two TIER_LINES arrays + inline dot
// colour, App.js's Shortlist filter) now derives from this array instead of keeping its
// own copy. scoreLabel()/scoreToStars()/starLabel()/scoreDotColor()/scoreLabelShort()/
// tierLineColor() all read it below — don't add a second ladder anywhere else.
// Stars deliberately do NOT shift for World Class — it ties Elite PL at 5.0
// (same stars, different label/colour) rather than extending the scale, so
// every other tier keeps its original star value unchanged. That means stars
// alone can't distinguish World Class from Elite PL — see starLabel() below.
export const SCORE_TIERS=[
  {min:88,label:'World Class',short:'World Class',stars:5.0,color:'#15803d'},
  {min:81,label:'Elite Premier League',short:'Elite PL',stars:5.0,color:'#22c55e'},
  {min:77,label:'Excellent Premier League',short:'Excellent PL',stars:4.5,color:'#4ade80'},
  {min:72,label:'Premier League Level',short:'PL Level',stars:4.0,color:'#86efac'},
  {min:68,label:'Very Good Championship',short:'V.Good Champ',stars:3.5,color:'#fde047'},
  {min:64,label:'Championship Level',short:'Championship',stars:3.0,color:'#fb923c'},
  {min:59,label:'League One Level',short:'League One',stars:2.5,color:'#f87171'},
  {min:55,label:'League Two Level',short:'League Two',stars:2.0,color:'#ef4444'},
  {min:50,label:'National League Level',short:'National League',stars:1.5,color:'#94a3b8'},
  {min:44,label:'Non-League',short:'Non-League',stars:1.0,color:'#6b7280'},
];
const DEVELOPMENT_TIER={min:-Infinity,label:'Development',short:'Dev',stars:0.5,color:'#4b5563'};
function tierFor(score){
  return SCORE_TIERS.find(t=>score>=t.min)||DEVELOPMENT_TIER;
}
export function scoreLabel(score){
  return tierFor(score).label;
}
// Dot/line colour on the same SCORE_TIERS cutoffs — single source now (this and
// PlayerCard's squad chart used to keep two independently hand-synced copies).
export function scoreDotColor(v){
  return tierFor(v).color;
}
// Kept for any older import site expecting the old array shape.
export const SCORE_DOT_STEPS=SCORE_TIERS.map(t=>({min:t.min,color:t.color}));
export const SCORE_DOT_LOW=DEVELOPMENT_TIER.color;
// Generic score-tier colour for graph lines/badges/dots that don't have their own
// deliberate palette (PlayerCard's two TIER_LINES charts keep their own distinct
// palettes passed at the call site instead of using this).
export function tierLineColor(score){
  return tierFor(score).color;
}

// Team score colours (Team Index table + team scatter chart). Team scores have no
// named level bands, only these colour cut-offs.
export const TEAM_SCORE_STEPS=[
  {min:80,color:'#00bf63'},{min:65,color:'#22c55e'},{min:50,color:'#fbc701'},{min:35,color:'#f18c31'},
];
export const TEAM_SCORE_LOW='#ef4444';
export function teamScoreColor(v){
  if(v==null) return '#475569';
  const s=TEAM_SCORE_STEPS.find(t=>v>=t.min);
  return s?s.color:TEAM_SCORE_LOW;
}

// Size of the Canva-bound PNG exports (1920x1080). Used by the scatter chart;
// the older exports still hardcode the same numbers.
export const EXPORT_W=1920, EXPORT_H=1080;
export function scoreLabelShort(score){
  // Was its own ladder with 3 strings already drifted from SCORE_TIERS.short
  // ('Top Champ', and 'Non-League'/'Semi-Pro' one tier off) — now the same source.
  return tierFor(score).short;
}

export function promotionBadge(score,league){
  const ls=(LEAGUE_STRENGTHS[league])||50;
  if(ls>=95) return null;
  if(ls>=70){ return score>=75?'Elite':null; }
  if(ls>=55){ return score>=72?'Elite':null; }
  if(ls>=43){ return score>=68?'Elite':null; }
  if(score>=65) return 'Elite';
  if(score>=53) return 'L1 Level';
  if(score>=50) return 'L2 Level';
  return null;
}

export function scoreToStars(score){
  return tierFor(score).stars;
}
export function starLabel(stars){
  // World Class and Elite PL share 5.0 stars by design (see SCORE_TIERS comment),
  // so a bare stars number can't tell them apart — on a tie this defaults to the
  // non-World-Class tier, since over-claiming "World Class" would be the more
  // visible mistake. Real call sites have a score on hand and should call
  // scoreLabel(score) directly instead of round-tripping through stars.
  const matches=SCORE_TIERS.filter(t=>stars>=t.stars);
  if(!matches.length) return DEVELOPMENT_TIER.label;
  const nonWorldClass=matches.find(t=>t.label!=='World Class');
  return (nonWorldClass||matches[0]).label;
}

// marketValue/xValue arrive from the pipeline in euros (Wyscout's native
// currency); formatMV is the one place that turns that into the £ figure
// shown everywhere (PlayerCard, QuickCard, PlayerScoutingCard, PlayerPager,
// PlayerOnePager, App.js/ClubTool.js chips+tables). One fixed rate so every
// surface converts the same way instead of just relabelling euros as pounds.
export const EUR_TO_GBP=0.86;
// Single source for the xValue-vs-market-value gap. Computed from the same
// xValue/marketValue fields every surface displays (both euros, so the %
// is currency-invariant), never from the pipeline's stored xValueGapPct —
// that field is computed in build_players.py before the model/CIES
// overrides applied just below it, so it can disagree with the xValue or
// marketValue actually shown. Positive = xValue > MV = undervalued;
// negative = MV > xValue = overvalued. Null (not 0) when there's no real MV,
// so callers render "—" instead of a misleading 0%.
export function valueGapPct(p){
  if(!p||!(p.marketValue>0)||p.xValue==null) return null;
  return (p.xValue-p.marketValue)/p.marketValue*100;
}
export function formatMV(v){
  if(!v||v<=0) return '—';
  const g=v*EUR_TO_GBP;
  if(g>=1000000) return `£${(g/1000000).toFixed(1)}m`;
  if(g>=1000) return `£${Math.round(g/1000)}k`;
  return `£${Math.round(g)}`;
}
export function formatFoot(f){
  if(!f||f==='unknown'||f==='nan') return '—';
  return f.charAt(0).toUpperCase()+f.slice(1);
}
// Football-trigram country codes (ENG, ESP, GER…), not ISO3 — covers every
// country that appears in LEAGUE_STRENGTHS' domestic "Country N." keys.
export const COUNTRY_CODE3 = {
  'Albania':'ALB','Algeria':'ALG','Andorra':'AND','Argentina':'ARG','Armenia':'ARM',
  'Australia':'AUS','Austria':'AUT','Azerbaijan':'AZE','Belgium':'BEL','Bolivia':'BOL',
  'Bosnia':'BIH','Brazil':'BRA','Bulgaria':'BUL','Canada':'CAN','Chile':'CHI',
  'China':'CHN','Colombia':'COL','Costa Rica':'CRC','Croatia':'CRO','Cyprus':'CYP',
  'Czech':'CZE','Denmark':'DEN','Ecuador':'ECU','Egypt':'EGY','England':'ENG',
  'Estonia':'EST','Faroe Islands':'FRO','Finland':'FIN','France':'FRA','Georgia':'GEO',
  'Germany':'GER','Greece':'GRE','Hungary':'HUN','Iceland':'ISL','Ireland':'IRL',
  'Israel':'ISR','Italy':'ITA','Japan':'JPN','Kazakhstan':'KAZ','Korea':'KOR',
  'Kosovo':'KVX','Kyrgyzstan':'KGZ','Latvia':'LVA','Lithuania':'LTU','Malta':'MLT',
  'Mexico':'MEX','Moldova':'MDA','Montenegro':'MNE','Morocco':'MAR','Netherlands':'NED',
  'Nigeria':'NGA','North Macedonia':'MKD','Northern Ireland':'NIR','Norway':'NOR',
  'Panama':'PAN','Paraguay':'PAR','Peru':'PER','Poland':'POL','Portugal':'POR',
  'Qatar':'QAT','Romania':'ROU','Russia':'RUS','Saudi':'KSA','Scotland':'SCO',
  'Serbia':'SRB','Slovakia':'SVK','Slovenia':'SVN','South Africa':'RSA','Spain':'ESP',
  'Sweden':'SWE','Switzerland':'SUI','Tunisia':'TUN','Turkey':'TUR','UAE':'UAE',
  'USA':'USA','Ukraine':'UKR','Uruguay':'URU','Uzbekistan':'UZB','Venezuela':'VEN',
  'Wales':'WAL','Zambia':'ZAM',
};
// Continental / international competitions never carry a tier number, so they
// can't go through the "Country N." parse below — named explicitly instead.
const COMP_CODE3 = {
  'Champions League.':'UCL','Champions League Qualifiers.':'UCLQ',
  'Europa League.':'UEL','Europa League Qualifiers.':'UELQ',
  'Conference League.':'UECL','Conference League Qualifiers.':'UECLQ',
  'Copa Libertadores.':'LIB','Club World Cup.':'CWC',
  'Asia Champions League.':'ACL','Africa Champions League.':'CAFCL','CAF Champions League.':'CAFCL',
  'UEFA Youth League.':'UEFAY','U20 Copa.':'U20C',
  'UEFA WC Qualifiers.':'UEFAQ','UEFA U21 Euros.':'U21E','UEFA U19 Euros.':'U19E',
  'Asia WC Qualifiers.':'ASIAQ','AFCON.':'AFCON','AFCON U20.':'AFCU20','AFCON U17.':'AFCU17',
  'AFCON Qualifiers.':'AFCONQ','S.America Qualifiers.':'CONMQ',
  'U20 World Cup.':'U20WC','U17 World Cup.':'U17WC','FIFA World Cup.':'FIFAWC',
};
// Short league code for the QuickCard season/context tag: "England 3." -> "ENG3".
// Falls back to a named continental/youth comp code, then to generic initials
// built from the competition's own words so an unmapped league still gets
// something readable rather than a blank tag.
export function leagueShortCode(league){
  if(!league) return '';
  const s = String(league).trim();
  const m = s.match(/^(.*?)\s+(\d+)\.?\s*$/);
  if(m){
    const code = COUNTRY_CODE3[m[1].trim()];
    if(code) return `${code}${m[2]}`;
  }
  if(COMP_CODE3[s]) return COMP_CODE3[s];
  const clean = s.replace(/\.+$/,'').trim();
  const initials = clean.split(/\s+/).map(w => w.replace(/[^A-Za-z0-9]/g,'').slice(0,3)).join('').toUpperCase();
  return initials.slice(0,6);
}
export function divColor(v){
  const n=Math.max(0,Math.min(100,v||0));
  if(n>=80) return '#22c55e';
  if(n>=60) return '#84cc16';
  if(n>=40) return '#eab308';
  if(n>=20) return '#f97316';
  return '#ef4444';
}

// Helper: get region from league name
export function leagueToRegion(league) {
  const country = league.replace(/ \d+\.$/, '').trim();
  return COUNTRY_TO_REGION[country] || 'Other';
}

// Helper: get band from league name
export function leagueToBand(league) {
  return GBE_LEAGUE_BANDS[league] || 6;
}

export const POSITION_ATTRIBUTES = {
  GK: [
    { key:'shotStopper', label:'Shot Stopper', tests:[{m:'Prevented goals per 90',p:70}] },
    { key:'sweeper',     label:'Sweeper',      tests:[{m:'Exits per 90',p:70}] },
    { key:'ballPlayer',  label:'Ball Player',  tests:[{m:'Passes per 90',p:70},{m:'Accurate passes, %',p:70}] },
    { key:'secure',      label:'Secure',       tests:[{m:'Accurate passes, %',p:70}] },
    { key:'longPasser',  label:'Long Passer',  tests:[{m:'Accurate long passes, %',p:70}] },
  ],
  CB: [
    { key:'aerial',       label:'Aerial',         tests:[{m:'Aerial duels won, %',p:70}] },
    { key:'aggressive',   label:'Aggressive',      tests:[{m:'Defensive duels per 90',p:70}] },
    { key:'tackler',      label:'Tackler',         tests:[{m:'Defensive duels won, %',p:70}] },
    { key:'securePasser', label:'Secure Passer',   tests:[{m:'Accurate passes, %',p:70}] },
    { key:'progressive',  label:'Progressive',     tests:[{m:'Progressive passes per 90',p:70}] },
    { key:'verticalPass', label:'Vertical Passer', tests:[{m:'Progressive passes per 90',vs:'Passes per 90',gap:25}] },
    { key:'ballCarrier',  label:'Ball Carrier',    tests:[{m:'Dribbles per 90',p:70},{m:'Progressive runs per 90',p:70}] },
  ],
  FB: [
    { key:'creativeCross',label:'Creative Crosser',tests:[{m:'Crosses per 90',p:70},{m:'xA per 90',p:70}] },
    { key:'aggressive',   label:'Aggressive',      tests:[{m:'Defensive duels per 90',p:70}] },
    { key:'lockdown',     label:'Lockdown',        tests:[{m:'Defensive duels per 90',p:70},{m:'Defensive duels won, %',p:70}] },
    { key:'securePasser', label:'Secure Passer',   tests:[{m:'Accurate passes, %',p:70}] },
    { key:'progressive',  label:'Progressive',     tests:[{m:'Progressive passes per 90',p:70}] },
    { key:'verticalPass', label:'Vertical Passer', tests:[{m:'Progressive passes per 90',vs:'Passes per 90',gap:25}] },
    { key:'ballCarrier',  label:'Ball Carrier',    tests:[{m:'Dribbles per 90',p:70},{m:'Progressive runs per 90',p:70}] },
    { key:'veryAttacking',label:'Very Attacking',  tests:[{m:'Touches in box per 90',p:75}] },
  ],
  CM: [
    { key:'firstPhase',   label:'1st Phase Passer', tests:[{m:'Passes per 90',p:70}] },
    { key:'secondPhase',  label:'2nd Phase Passer', tests:[{m:'Passes to final third per 90',p:70}] },
    { key:'advPlaymaker', label:'Advanced Playmaker',tests:[{m:'Passes to penalty area per 90',p:70}] },
    { key:'chanceCreator',label:'Chance Creator',   tests:[{m:'xA per 90',p:70}] },
    { key:'securePasser', label:'Secure Passer',    tests:[{m:'Accurate passes, %',p:75}] },
    { key:'verticalPass', label:'Vertical Passer',  tests:[{m:'Progressive passes per 90',vs:'Passes per 90',gap:25}] },
    { key:'ballCarrier',  label:'Ball Carrier',     tests:[{m:'Dribbles per 90',p:70},{m:'Progressive runs per 90',p:70}] },
    { key:'boxCrasher',   label:'Box Crasher',      tests:[{m:'Touches in box per 90',p:80}] },
    { key:'aerial',       label:'Aerial',           tests:[{m:'Aerial duels won, %',p:70}] },
    { key:'ballWinner',   label:'Ball Winner',      tests:[{m:'Defensive duels per 90',p:55},{m:'Defensive duels won, %',p:55}] },
    { key:'readsGame',    label:'Reads Game',       tests:[{m:'PAdj Interceptions',p:70}] },
    { key:'goalThreat',   label:'Goal Threat',      tests:[{m:'Non-penalty goals per 90',p:80},{m:'xG per 90',p:80}] },
  ],
  ATT: [
    { key:'chancesCreated',label:'Creates Chances', tests:[{m:'xA per 90',p:70}] },
    { key:'playmaker',    label:'Playmaker',         tests:[{m:'Passes to penalty area per 90',p:70},{m:'Smart passes per 90',p:70}] },
    { key:'securePasser', label:'Secure Passer',     tests:[{m:'Accurate passes, %',p:70}] },
    { key:'deepPlaymaker',label:'Deep Playmaker',    tests:[{m:'Progressive passes per 90',p:65},{m:'Passes to final third per 90',p:70}] },
    { key:'crosser',      label:'Crosser',           tests:[{m:'Crosses per 90',p:70}] },
    { key:'ballCarrier',  label:'Ball Carrier',      tests:[{m:'Dribbles per 90',p:70},{m:'Progressive runs per 90',p:70}] },
    { key:'goalThreat',   label:'Goal Threat',       tests:[{m:'Non-penalty goals per 90',p:70},{m:'xG per 90',p:70}] },
    { key:'aerial',       label:'Aerial',            tests:[{m:'Aerial duels won, %',p:70}] },
  ],
  CF: [
    { key:'chancesCreated',label:'Creates Chances', tests:[{m:'xA per 90',p:70}] },
    { key:'targetMan',    label:'Target Man',        tests:[{m:'Aerial duels per 90',p:35},{m:'Aerial duels won, %',p:70}] },
    { key:'linksPlay',    label:'Links Play',        tests:[{m:'Accurate passes, %',p:70},{m:'Passes to penalty area per 90',p:60}] },
    { key:'securePasser', label:'Secure Passer',     tests:[{m:'Accurate passes, %',p:70}] },
    { key:'ballCarrier',  label:'Ball Carrier',      tests:[{m:'Dribbles per 90',p:70},{m:'Progressive runs per 90',p:70}] },
    { key:'goalThreat',   label:'Goal Threat',       tests:[{m:'xG per 90',p:70}] },
  ],
};

export function playerHasAttribute(attr, gGroups) {
  if(!gGroups) return false;
  const allMetrics = [...(gGroups.A||[]),...(gGroups.D||[]),...(gGroups.P||[])];
  if(!allMetrics.length) return false;
  const G_LABEL = {
    'Aerial duels won, %':'Aerial Duel %','Aerial duels per 90':'Aerial Duels',
    'Defensive duels won, %':'Defensive Duel %','Defensive duels per 90':'Defensive Duels',
    'Accurate passes, %':'Pass %','Accurate forward passes, %':'Forward Pass %',
    'Progressive runs per 90':'Progressive Runs','Progressive passes per 90':'Progressive Passes',
    'PAdj Interceptions':'PAdj Interceptions','Dribbles per 90':'Dribbles',
    'Passes to final third per 90':'Passes to F3rd','xA per 90':'xA',
    'Passes to penalty area per 90':'Passes to Box','Non-penalty goals per 90':'Goals: Non-Penalty',
    'xG per 90':'xG','Key passes per 90':'Key Passes','Touches in box per 90':'Touches in Box',
    'Smart passes per 90':'Smart Passes','Crosses per 90':'Crosses',
    'Prevented goals per 90':'Goals Prevented','Exits per 90':'Exits',
    'Save rate, %':'Save Rate','Passes per 90':'Passes','Accurate long passes, %':'Long Pass %',
    'Defensive Duel %':'Defensive Duel %',
  };
  const find = (mName) => {
    const lbl = G_LABEL[mName]||mName;
    return allMetrics.find(x=>x[0]===lbl||x[0]===mName);
  };
  return attr.tests.every(t=>{
    // Ratio test: compares one metric's percentile against a multiple of another's,
    // e.g. { m:'Progressive passes per 90', vs:'Passes per 90', ratio:2 } means
    // progressive-passes percentile must be at least 2x the passes percentile.
    if(t.vs){
      const foundM = find(t.m);
      const foundVs = find(t.vs);
      if(!foundM||!foundVs) return false;
      const pctM = foundM[1], pctVs = foundVs[1];
      // Difference test: { m, vs, gap:25 } means m's percentile must beat vs's
      // by at least the gap. Replaces the 2x ratio for Vertical Passer, which
      // was mathematically unreachable above 50th-percentile volume (2x50=100).
      // A gap scales the same at every volume level, and soft mode lowers it
      // by 10 like any other threshold.
      if(t.gap!=null) return pctM >= pctVs + t.gap;
      if(pctVs<=0) return pctM>0; // avoid div-by-zero; any signal beats zero baseline
      return pctM >= pctVs * (t.ratio||2);
    }
    const found = find(t.m);
    if(!found) return false;
    const pct = found[1];
    return (t.op==='<') ? pct < t.p : pct >= t.p;
  });
}

// Career-wide position filter. Wyscout's per-season Position string is a
// comma-separated token list (e.g. "LCB, RCB, LB"); these are the 21 real
// tokens that appear anywhere in the data. Several are collapsed into one
// display chip because scouts think in terms of the role, not the sideism:
// the three DMF variants are one job, RCMF/LCMF are one job, and a right
// winger is recorded as RW, RWF or RAMF depending on the shape he played in.
// AMF stays separate — it's the central 10, not a wide role.
// A player matches a chip if ANY of its tokens appear in ANY season of his
// career, so this finds converted players their current position hides.
export const CAREER_POSITION_GROUPS=[
  {label:'GK',  tokens:['GK']},
  {label:'RB',  tokens:['RB']},
  {label:'RCB', tokens:['RCB']},
  {label:'CB',  tokens:['CB']},
  {label:'LCB', tokens:['LCB']},
  {label:'LB',  tokens:['LB']},
  {label:'RWB', tokens:['RWB']},
  {label:'LWB', tokens:['LWB']},
  {label:'DMF', tokens:['RDMF','DMF','LDMF']},
  {label:'CMF', tokens:['RCMF','LCMF']},
  {label:'AMF', tokens:['AMF']},
  {label:'RW',  tokens:['RW','RWF','RAMF']},
  {label:'LW',  tokens:['LW','LWF','LAMF']},
  {label:'CF',  tokens:['CF']},
];
