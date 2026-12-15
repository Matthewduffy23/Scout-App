// App.js v17 - Pass players={all} into TeamIndex so it can compute Avg xValue per squad.
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import PlayerCard from './PlayerCard';
import ClubTool from './ClubTool';
import TeamIndex from './TeamIndex';
import CustomScatter from './CustomScatter';
import ScatterChart from './ScatterChart';
import { buildLeagueRanks, leagueRankFor, rankTag, RANK_TIERS, seasonBucket } from './leagueRank';
import { TEAM_CTX_CATS, buildTeamContextPools, teamContextPcts, passesTeamContext } from './teamContextFilter';

// Team context filter: one dual-thumb percentile slider (0-100) per category.
const TC_CSS = `.tc-dual{position:relative;height:18px}
.tc-dual input{position:absolute;left:0;top:0;width:100%;height:18px;margin:0;pointer-events:none;background:none;-webkit-appearance:none;appearance:none}
.tc-dual input::-webkit-slider-runnable-track{background:transparent;height:18px}
.tc-dual input::-moz-range-track{background:transparent}
.tc-dual input::-webkit-slider-thumb{pointer-events:auto;-webkit-appearance:none;width:13px;height:13px;margin-top:2.5px;border-radius:50%;background:#3b7de8;border:2px solid #07090f;cursor:pointer}
.tc-dual input::-moz-range-thumb{pointer-events:auto;width:10px;height:10px;border-radius:50%;background:#3b7de8;border:2px solid #07090f;cursor:pointer}
.tc-dual.off input::-webkit-slider-thumb{background:#475569}
.tc-dual.off input::-moz-range-thumb{background:#475569}`;
function TcRange({cat,min,max,on,onChange}){
  return (
    <div className={`tc-dual${on?'':' off'}`}>
      <div style={{position:'absolute',left:0,right:0,top:7,height:4,borderRadius:2,background:'#1e2d45'}}/>
      <div style={{position:'absolute',left:`${min}%`,width:`${Math.max(0,max-min)}%`,top:7,height:4,borderRadius:2,background:on?'#3b7de8':'#334155'}}/>
      <input type="range" aria-label={`${cat} percentile min`} min={0} max={100} step={5} value={min} onChange={e=>onChange(Math.min(Number(e.target.value),max),max)}/>
      <input type="range" aria-label={`${cat} percentile max`} min={0} max={100} step={5} value={max} onChange={e=>onChange(min,Math.max(Number(e.target.value),min))}/>
    </div>
  );
}
const tcRangeText=(min,max)=>min<=0&&max>=100?'any':min<=0?`bottom ${max}%`:max>=100?`top ${100-min}%`:`${min}–${max} pct`;
import { Photo, Crest, photoUrl, useIsMobile, deliverJson } from './utils';
import { useLeagueNameMode, leagueLabel } from './cardAssets';
import { scoreBandColor, formatMV, valueGapPct, formatFoot, ROLE_KEY_LABELS, ROLES_BY_KEY, POSITION_ATTRIBUTES, playerHasAttribute, ALL_LEAGUES, DEFAULT_LEAGUES, HIDDEN_LEAGUES, YOUTH_LEAGUES, PRESET_LEAGUES, COUNTRY_TO_REGION, GBE_LEAGUE_BANDS, leagueToRegion, leagueToBand, scoreLabel, scoreToStars, promotionBadge, ALL_SEASONS, CURRENT_SEASON, PREV_SEASON, seasonRoleKeyFor, seasonBucketMatch, seasonDetailFor, seasonRowFor, seasonEntryFor, seasonClubFor, leagueSeasonMatch, seasonLeagueFor, metricFromDetail, METRIC_OPTIONS, LEAGUE_STRENGTHS, CAREER_POSITION_GROUPS, styleRolesFor, styleScoreDisplay } from './constants';
import { PHYSICAL_METRICS, PHYSICAL_VALUE_MODES, physicalFor, physicalValue, physicalGrade, physicalArchetype, gradeWord,
  buildLivePool, liveGradeAndArchetype, benchmarkLabel, THIN_BENCHMARK_POOL, BENCHMARK_MODES, TOP5_LEAGUES, TOP9_EUROPE_LEAGUES, seasonBracket, pctOfSorted,
  isLivePoolMember, liveZGrade, zPctOfStats } from './physicalConfig';

// Physical mode: 90% normal score + 10% Athletic Grade (see getDisplayScore).
// Picked after comparing 5/10/15% blends' effect on top-20 ordering for a few
// position groups (CB/CM/ATT) — 10% moved rankings noticeably without letting
// a single physical outlier swamp the technical score; 5% barely moved
// anything, 15% started reordering players who differ by several points on
// the normal score. Not read from physicalConfig.js — that file is the
// pipeline's own scoring config (grade/archetype), not the app's blend.
const PHYSICAL_SCORE_WEIGHT = 0.10;
// Sort-button / column-header label for a physical sort key ('athleticGrade'
// or 'phys:<PHYSICAL_METRICS key>').
const physColLabel = col => col==='athleticGrade' ? 'Grade' :
  (PHYSICAL_METRICS.find(m=>'phys:'+m.key===col)?.short || col);

// Re-exported so anything that already imports these from App.js keeps working —
// but there is now ONE implementation, in utils.js, rather than a second copy here.
export { Photo, Crest, photoUrl };

// Height filter: data is stored in cm, but displayed as feet'inches (matches player card
// convention). Options generated in whole inches (58"-83" ≈ 4'10"-6'11"), each mapped to
// its cm equivalent (rounded, same rounding as the player card's own cm->feet display) so
// the filter boundary always lines up with what's actually shown for a given player.
const HEIGHT_OPTIONS = Array.from({length: 83-58+1}, (_, i) => {
  const totalInches = 58 + i;
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return { cm: Math.round(totalInches * 2.54), label: `${feet}'${inches}"` };
});

const COUNTRY_TO_ISO2 = {
  // Home nations / GB
  'England':'gb-eng','Scotland':'gb-sct','Wales':'gb-wls','Northern Ireland':'gb-nir',
  'Republic of Ireland':'ie','Ireland':'ie','Great Britain':'gb',
  // Western/Southern Europe
  'Spain':'es','Germany':'de','Italy':'it','France':'fr','Belgium':'be','Portugal':'pt','Greece':'gr',
  'Netherlands':'nl','Switzerland':'ch','Austria':'at','Luxembourg':'lu','Andorra':'ad',
  'Monaco':'mc','San Marino':'sm','Liechtenstein':'li','Malta':'mt','Cyprus':'cy','Gibraltar':'gi',
  // Nordics
  'Norway':'no','Sweden':'se','Denmark':'dk','Finland':'fi','Iceland':'is','Faroe Islands':'fo',
  // Central/Eastern Europe
  'Poland':'pl','Czech Republic':'cz','Czech':'cz','Slovakia':'sk','Hungary':'hu','Romania':'ro',
  'Bulgaria':'bg','Croatia':'hr','Serbia':'rs','Slovenia':'si','Bosnia and Herzegovina':'ba','Bosnia':'ba',
  'North Macedonia':'mk','Montenegro':'me','Albania':'al','Kosovo':'xk','Moldova':'md',
  'Ukraine':'ua','Belarus':'by','Russia':'ru','Latvia':'lv','Lithuania':'lt','Estonia':'ee',
  // Caucasus / Central Asia
  'Armenia':'am','Georgia':'ge','Azerbaijan':'az','Kazakhstan':'kz','Uzbekistan':'uz',
  'Kyrgyzstan':'kg','Tajikistan':'tj','Turkmenistan':'tm',
  // Turkey
  'Turkey':'tr','Türkiye':'tr','TÃ¼rkiye':'tr',
  // North America
  'United States':'us','USA':'us','Canada':'ca','Mexico':'mx',
  // Central America / Caribbean
  'Costa Rica':'cr','Panama':'pa','Honduras':'hn','Guatemala':'gt','El Salvador':'sv','Nicaragua':'ni',
  'Belize':'bz','Cuba':'cu','Haiti':'ht','Dominican Republic':'do','Jamaica':'jm','Bahamas':'bs',
  'Barbados':'bb','Trinidad and Tobago':'tt','Dominica':'dm','Grenada':'gd','St. Lucia':'lc',
  'St. Vincent and the Grenadines':'vc','St. Kitts and Nevis':'kn','Antigua and Barbuda':'ag',
  'Puerto Rico':'pr','Aruba':'aw','Curaçao':'cw','CuraÃ§ao':'cw','Sint Maarten':'sx','Saint Martin':'mf',
  'Bonaire':'bq','Guadeloupe':'gp','Martinique':'mq','Cayman Islands':'ky','Turks and Caicos Islands':'tc',
  'British Virgin Islands':'vg','US Virgin Islands':'vi','Montserrat':'ms',
  // South America
  'Brazil':'br','Argentina':'ar','Colombia':'co','Ecuador':'ec','Paraguay':'py','Uruguay':'uy',
  'Chile':'cl','Bolivia':'bo','Peru':'pe','Venezuela':'ve','Guyana':'gy','Suriname':'sr',
  'French Guiana':'gf',
  // North Africa / Middle East
  'Morocco':'ma','Algeria':'dz','Egypt':'eg','Tunisia':'tn','Libya':'ly','Sudan':'sd','South Sudan':'ss',
  'Israel':'il','Palestine':'ps','Jordan':'jo','Lebanon':'lb','Syria':'sy','Iraq':'iq','Iran':'ir',
  'Saudi Arabia':'sa','United Arab Emirates':'ae','UAE':'ae','Qatar':'qa','Bahrain':'bh','Kuwait':'kw',
  'Oman':'om','Yemen':'ye',
  // Sub-Saharan Africa
  'Nigeria':'ng','Cameroon':'cm','Senegal':'sn','Mali':'ml','Ghana':'gh',"Côte d'Ivoire":'ci',
  "CÃ´te d'Ivoire":'ci','Ivory Coast':'ci','Guinea-Bissau':'gw','Equatorial Guinea':'gq',
  'Congo':'cg','Congo DR':'cd','DR Congo':'cd','Gambia':'gm','Togo':'tg','Gabon':'ga',
  'Mauritania':'mr','Guinea':'gn','South Africa':'za','Zambia':'zm','Angola':'ao','Ethiopia':'et',
  'Comoros':'km','Kenya':'ke','Benin':'bj','Rwanda':'rw','Burundi':'bi','Botswana':'bw',
  'Central African Republic':'cf','Chad':'td','Uganda':'ug','Madagascar':'mg','Zimbabwe':'zw',
  'Lesotho':'ls','Eritrea':'er','Malawi':'mw','Sierra Leone':'sl','Liberia':'lr','Somalia':'so',
  'Djibouti':'dj','Mozambique':'mz','Namibia':'na','Tanzania':'tz','Zanzibar':'tz','Niger':'ne',
  'Burkina Faso':'bf','Seychelles':'sc','Mauritius':'mu','Cape Verde Islands':'cv','Cape Verde':'cv',
  'Eswatini':'sz',
  'São Tomé e Príncipe':'st','SÃ£o TomÃ© e PrÃ­ncipe':'st',
  // South/Central/East Asia
  'India':'in','Pakistan':'pk','Bangladesh':'bd','Sri Lanka':'lk','Nepal':'np','Bhutan':'bt',
  'Maldives':'mv','Afghanistan':'af','Myanmar':'mm','Cambodia':'kh','Laos':'la','Thailand':'th',
  'Vietnam':'vn','Philippines':'ph','Malaysia':'my','Singapore':'sg','Indonesia':'id','Mongolia':'mn',
  'Timor-Leste':'tl','Brunei Darussalam':'bn',
  // East Asia
  'Japan':'jp','Korea Republic':'kr','Korea':'kr','South Korea':'kr','Korea DPR':'kp','North Korea':'kp',
  'China':'cn','China PR':'cn','Chinese Taipei':'tw','Hong Kong':'hk','Macao':'mo',
  // Oceania / Pacific
  'Australia':'au','New Zealand':'nz','Fiji':'fj','Vanuatu':'vu','Papua New Guinea':'pg',
  'New Caledonia':'nc','Solomon Islands':'sb','Samoa':'ws','Tahiti':'pf','Guam':'gu',
  // Europe channel islands / small states
  'Isle of Man':'im','Jersey':'je','Guernsey':'gg','Réunion':'re','RÃ©union':'re','Bermuda':'bm',
  // Generic regions — intentionally no flag
  'Africa':'','Europe':'','Asia':'','World':'','N/C America':'','South America':'',
};
function countryToIso2(name) {
  if (!name) return '';
  return COUNTRY_TO_ISO2[String(name).trim()] || '';
}


// Color scale for Outlier Search (z-mode). 50 = league median, 65 = +1SD,
// 80 = +2SD. Deliberately separate from scoreBandColor, which is tuned for
// the 40-95 careerScore scale — reusing it here would paint the entire
// average-ish 35-65 band as misleadingly "low", defeating the point of a
// scale built to make outliers pop.
export function zScoreColor(v){
  if(v==null) return '#64748b';
  if(v>=80) return '#22c55e';
  if(v>=65) return '#4ade80';
  if(v>=35) return '#94a3b8';
  if(v>=20) return '#f87171';
  return '#ef4444';
}



const PAGE = 50;

// Versatile: 5+ distinct position tokens ever recorded across a player's full
// season history. Uses seasonsDetailAll (not just seasonsDetail) so hidden/
// youth seasons count too — a player who bounced around positions in lower
// leagues before settling is still evidence of versatility. Wyscout's
// Position field is comma-separated per season (e.g. "LCB, RCB, LB"), so a
// single busy season can already contribute multiple tokens toward the count.
const posSetCache=new WeakMap(); // career position sets are immutable per player; recomputing 84k of them on every filter keystroke is wasted work
function getPositionSet(player){
  const hit=posSetCache.get(player);
  if(hit) return hit;
  // Mobile lite tier (scripts/build-mobile-lite.js) carries no seasonsDetailAll/
  // seasonsDetail at all — _litePosSet is the same token set precomputed at build
  // time, so this still answers correctly without a full-tier fetch.
  if(!player.seasonsDetailAll&&!player.seasonsDetail&&player._litePosSet){
    const set=new Set(player._litePosSet);
    posSetCache.set(player,set);
    return set;
  }
  const seasons=player.seasonsDetailAll||Object.values(player.seasonsDetail||{});
  const set=new Set();
  for(const s of seasons){
    const raw=s?.position;
    if(!raw) continue;
    // 'NAN' is a pandas null that survived the export (~680 season rows, all GKs)
    // — it's a missing position, not a position played, so it must not count.
    raw.split(/[,/]/).map(t=>t.trim().toUpperCase()).filter(t=>t&&t!=='NAN').forEach(t=>set.add(t));
  }
  posSetCache.set(player,set);
  return set;
}
function isVersatile(player){
  return getPositionSet(player).size>=5;
}

// Career minutes: every minute a player has on record, summed across every season+club
// row the dataset holds for them — deliberately NOT p.minutesLatest, which is the latest
// season only. Reads the same per-player rows the other career-wide features (position
// set, career history) already aggregate, so it needs nothing beyond the player object:
// on mobile, where only one position group is loaded, a player's own career total is
// still complete and no cross-group fetch is triggered.
// allSeasonsSummary is preferred over seasonsDetailAll because it also carries continental
// rows (Champions League etc.); the fallbacks cover data built before it existed.
const careerMinsCache=new WeakMap(); // career totals are immutable per player; don't re-sum 84k of them on every filter keystroke
function getCareerMinutes(player){
  const hit=careerMinsCache.get(player);
  if(hit!==undefined) return hit;
  // Lite tier: no allSeasonsSummary/seasonsDetailAll to sum, but the same total
  // was precomputed at build time (same dedupe rule) — see getPositionSet above.
  if(!player.allSeasonsSummary&&!player.seasonsDetailAll&&!player.seasonsDetail&&player._liteCareerMins!=null){
    careerMinsCache.set(player,player._liteCareerMins);
    return player._liteCareerMins;
  }
  let total=0;
  const summary=player.allSeasonsSummary;
  if(Array.isArray(summary)&&summary.length){
    const seen=new Set(); // same season+league+team+mins dedupe key PlayerCard uses to list career history
    for(const r of summary){
      const k=`${r.s}|${r.l}|${r.team}|${r.mins}`;
      if(seen.has(k)) continue;
      seen.add(k);
      total+=r.mins||0;
    }
  } else {
    for(const r of (player.seasonsDetailAll||Object.values(player.seasonsDetail||{}))) total+=r?.minutes||0;
  }
  careerMinsCache.set(player,total);
  return total;
}

export function StarDisplay({score,size=11}){
  const stars=scoreToStars(score);
  const full=Math.floor(stars);
  const half=(stars-full)>=0.5?1:0;
  const empty=5-full-half;
  const S=({fill})=>(<svg width={size} height={size} viewBox="0 0 24 24" style={{flexShrink:0}}><defs><linearGradient id="hg"><stop offset="50%" stopColor="#f59e0b"/><stop offset="50%" stopColor="#334155"/></linearGradient></defs><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill={fill==='full'?'#f59e0b':fill==='half'?'url(#hg)':'#334155'} stroke="none"/></svg>);
  return <div style={{display:'flex',alignItems:'center',gap:1.5}}>{[...Array(full)].map((_,i)=><S key={i} fill="full"/>)}{half===1&&<S fill="half"/>}{[...Array(empty)].map((_,i)=><S key={i} fill="empty"/>)}</div>;
}

// Metric filters follow the sidebar season filter ('all' -> latest season with
// metrics), same season the score column uses. See seasonDetailFor in constants.js.
function getMetricPct(player,metricKey,season,leagues){
  return metricFromDetail(seasonDetailFor(player,season,leagues),metricKey);
}

// Get score for a specific season from sh array
function getSeasonScore(player, season){
  if(season==='all') return null;
  const h=player.sh?.find(x=>x.s===season);
  return h?h.sc:null;
}

function DualSlider({min,max,onChange}){
  // Simple two-input approach - unambiguous, no overlap confusion
  return(
    <div style={{display:'flex',alignItems:'center',gap:6,marginTop:6}}>
      <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
        <span style={{fontSize:8,color:'#64748b',textTransform:'uppercase',letterSpacing:'0.08em'}}>Min</span>
        <input type="number" min={0} max={max-1} value={min}
          onChange={e=>onChange(Math.min(Number(e.target.value),max-1),max)}
          style={{width:46,background:'#07090f',border:'1px solid #3b7de8',borderRadius:5,color:'#60a5fa',padding:'4px 6px',fontSize:12,fontWeight:700,textAlign:'center',outline:'none'}}/>
      </div>
      <div style={{flex:1,height:2,background:'#3b7de8',borderRadius:2,marginTop:10}}/>
      <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
        <span style={{fontSize:8,color:'#64748b',textTransform:'uppercase',letterSpacing:'0.08em'}}>Max</span>
        <input type="number" min={min+1} max={100} value={max}
          onChange={e=>onChange(min,Math.max(Number(e.target.value),min+1))}
          style={{width:46,background:'#07090f',border:'1px solid #3b7de8',borderRadius:5,color:'#60a5fa',padding:'4px 6px',fontSize:12,fontWeight:700,textAlign:'center',outline:'none'}}/>
      </div>
    </div>
  );
}

function MetricFilterRow({filter,onChange,onRemove}){
  return(
    <div style={{background:'#0d1220',border:'1px solid #1e2d45',borderRadius:6,padding:'8px',marginBottom:6}}>
      <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:6}}>
        <select style={{flex:1,background:'#0d1220',border:'1px solid #1e2d45',borderRadius:5,color:'#e2e8f4',padding:'5px 6px',fontSize:10.5,outline:'none'}} value={filter.key} onChange={e=>onChange({...filter,key:e.target.value,label:METRIC_OPTIONS.find(m=>m.key===e.target.value)?.label||e.target.value})}>
          <option value="">Select metric…</option>
          {METRIC_OPTIONS.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <button onClick={onRemove} style={{background:'none',border:'1px solid #1e2d45',color:'#94a3b8',borderRadius:4,width:22,height:22,cursor:'pointer',fontSize:14,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,lineHeight:1}}>×</button>
      </div>
      {filter.key&&(<>
        <div style={{fontSize:9,color:'#94a3b8',marginBottom:2}}>Percentile: <strong style={{color:'#60a5fa'}}>{filter.min}</strong>–<strong style={{color:'#60a5fa'}}>{filter.max}</strong></div>
        <DualSlider min={filter.min} max={filter.max} onChange={(mn,mx)=>onChange({...filter,min:mn,max:mx})}/>
      </>)}
    </div>
  );
}

const T={
  app:{display:'flex',flexDirection:'column',minHeight:'100vh',background:'#07090f'},
  topbar:{background:'#0a0d18',borderBottom:'1px solid #1e2d45',padding:'0 20px',display:'flex',alignItems:'center',gap:12,height:48,flexShrink:0},
  logo:{fontSize:13,fontWeight:800,color:'#f1f5f9',letterSpacing:'-0.02em',display:'flex',alignItems:'center',gap:6},
  dot:{width:6,height:6,borderRadius:'50%',background:'#3b7de8'},
  layout:{display:'flex',flex:1,minHeight:0},
  sb:{width:260,flexShrink:0,background:'#07090f',borderRight:'1px solid #1e2d45',overflowY:'auto',padding:'12px 11px',scrollbarWidth:'thin',scrollbarColor:'#1e2d45 #07090f'},
  main:{flex:1,display:'flex',flexDirection:'column',minWidth:0},
  // --- mobile-only tokens. Nothing below is referenced unless isMobile is true, so the
  //     desktop layout above is byte-for-byte what it was. ---
  topbarMobile:{background:'#0a0d18',borderBottom:'1px solid #1e2d45',padding:'8px 10px',display:'flex',alignItems:'center',gap:8,flexShrink:0},
  sbMobile:{position:'fixed',top:0,left:0,bottom:0,width:'88vw',maxWidth:340,zIndex:300,background:'#07090f',borderRight:'1px solid #1e2d45',overflowY:'auto',WebkitOverflowScrolling:'touch',padding:'12px 11px',boxSizing:'border-box',boxShadow:'0 0 40px rgba(0,0,0,.7)'},
  scrim:{position:'fixed',inset:0,background:'rgba(0,0,0,.55)',zIndex:290},
  fab:{position:'fixed',left:12,bottom:16,zIndex:280,padding:'11px 16px',borderRadius:22,border:'1px solid #26456f',background:'#12203a',color:'#dbeafe',fontSize:13,fontWeight:700,cursor:'pointer',boxShadow:'0 6px 20px rgba(0,0,0,.5)'},
  statsBarMobile:{padding:'9px 10px',background:'#0a0d18',borderBottom:'1px solid #1e2d45',display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'},
  sortRowMobile:{display:'flex',gap:6,overflowX:'auto',padding:'8px 10px',borderBottom:'1px solid #1e2d45',WebkitOverflowScrolling:'touch'},
  listMobile:{flex:1,overflowY:'auto',WebkitOverflowScrolling:'touch',padding:'10px 10px 74px'},
  card:{background:'#0d1220',border:'1px solid #1a2740',borderRadius:10,padding:11,marginBottom:8},
  cardTop:{display:'flex',alignItems:'center',gap:9},
  cardStat:{display:'flex',flexDirection:'column',alignItems:'flex-end',minWidth:52,flexShrink:0},
  cardMetaRow:{display:'flex',flexWrap:'wrap',gap:5,marginTop:9},
  chip:{padding:'2px 7px',borderRadius:10,background:'#0b1424',border:'1px solid #16233a',color:'#94a3b8',fontSize:9.5,fontWeight:600,whiteSpace:'nowrap'},
  pgMobile:{padding:'8px 10px 78px',borderTop:'1px solid #1e2d45',display:'flex',alignItems:'center',justifyContent:'center',gap:8,background:'#07090f'},
  fg:{marginBottom:14},
  fl:{fontSize:9,fontWeight:700,color:'#94a3b8',letterSpacing:'0.12em',textTransform:'uppercase',marginBottom:4,display:'block'},
  sel:{width:'100%',background:'#0d1220',border:'1px solid #1e2d45',borderRadius:5,color:'#e2e8f4',padding:'6px 7px',appearance:'none',cursor:'pointer',outline:'none',fontSize:11.5},
  rr:{display:'flex',gap:4,alignItems:'center'},
  ri:{flex:1,background:'#0d1220',border:'1px solid #1e2d45',borderRadius:5,color:'#e2e8f4',padding:'5px 7px',width:0,outline:'none',fontSize:11.5},
  rs:{color:'#94a3b8',fontSize:10},
  cg:{display:'flex',flexDirection:'column',gap:3},
  cr:{display:'flex',alignItems:'center',gap:5,cursor:'pointer'},
  cb:(on)=>({width:13,height:13,borderRadius:2,flexShrink:0,border:`1px solid ${on?'#3b7de8':'#475569'}`,background:on?'#3b7de8':'transparent',display:'flex',alignItems:'center',justifyContent:'center'}),
  cl:(on)=>({fontSize:11,color:on?'#e2e8f4':'#94a3b8',userSelect:'none'}),
  sl:{width:'100%',accentColor:'#3b7de8',cursor:'pointer'},
  rb:{width:'100%',padding:'6px',background:'none',border:'1px solid #1e2d45',borderRadius:5,color:'#94a3b8',fontSize:10.5,marginTop:3,cursor:'pointer'},
  dv:{height:1,background:'#131c2e',margin:'2px 0 12px'},
  statsBar:{padding:'10px 16px',background:'#0a0d18',borderBottom:'1px solid #1e2d45',display:'flex',alignItems:'center',gap:14,flexWrap:'wrap'},
  si:{display:'flex',flexDirection:'column',gap:1},
  sv:{fontSize:16,fontWeight:800,color:'#f1f5f9',lineHeight:1},
  sl2:{fontSize:8,color:'#94a3b8',textTransform:'uppercase',letterSpacing:'0.1em'},
  sdv:{width:1,height:22,background:'#1e2d45'},
  tw:{flex:1,overflow:'auto',WebkitOverflowScrolling:'touch'},
  tbl:{width:'100%',borderCollapse:'collapse',minWidth:960},
  th_:{position:'sticky',top:0,zIndex:10,background:'#0a0d18'},
  th:{padding:'7px 10px',textAlign:'left',fontSize:9,fontWeight:700,color:'#94a3b8',letterSpacing:'0.08em',textTransform:'uppercase',borderBottom:'1px solid #1e2d45',whiteSpace:'nowrap',cursor:'pointer',userSelect:'none'},
  tha:{color:'#60a5fa'},
  td:{padding:'8px 10px',borderBottom:'1px solid #0d1525',fontSize:11.5,color:'#e2e8f4',whiteSpace:'nowrap',verticalAlign:'middle'},
  tdm:{color:'#94a3b8'},
  rp:{display:'inline-block',padding:'2px 6px',borderRadius:8,background:'#0e1e38',color:'#93c5fd',fontSize:10,fontWeight:600,whiteSpace:'nowrap'},
  fp:(f)=>({display:'inline-block',padding:'2px 6px',borderRadius:8,background:f==='left'?'#0a1e14':'#0d1624',color:f==='left'?'#4ade80':'#60a5fa',fontSize:10,fontWeight:600}),
  es:{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:'60px 20px',color:'#64748b',gap:8},
  sw:{position:'relative'},
  si2:{width:'100%',background:'#0d1220',border:'1px solid #1e2d45',borderRadius:5,color:'#e2e8f4',padding:'6px 7px 6px 28px',outline:'none',fontSize:11.5},
  si3:{position:'absolute',left:8,top:'50%',transform:'translateY(-50%)',color:'#64748b',fontSize:12},
  pg:{padding:'8px 14px',borderTop:'1px solid #1e2d45',display:'flex',alignItems:'center',gap:4,background:'#07090f'},
  pb:(a)=>({width:24,height:22,borderRadius:4,border:`1px solid ${a?'#3b7de8':'#1e2d45'}`,background:a?'#0e2040':'transparent',color:a?'#60a5fa':'#94a3b8',fontSize:10,fontWeight:600,cursor:'pointer'}),
  tog:(on)=>({padding:'4px 10px',borderRadius:5,border:`1px solid ${on?'#3b7de8':'#1e2d45'}`,background:on?'#0e2040':'transparent',color:on?'#93c5fd':'#94a3b8',fontSize:10,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}),
};

function Th({col,label,sort,onSort,title}){
  const a=sort.col===col;
  return <th style={{...T.th,...(a?T.tha:{})}} onClick={()=>onSort(col)} title={title}>{label}{a?(sort.asc?' ↑':' ↓'):''}</th>;
}

export default function App(){
  const isMobile=useIsMobile();
  const [leagueNameMode,setLeagueNameMode]=useLeagueNameMode();
  // Sidebar becomes an off-canvas drawer on mobile: a 260px fixed sidebar on a 390px
  // phone leaves ~130px for the table, which is unusable.
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [all,setAll]=useState([]);
  const [loading,setLoading]=useState(true);
  const [sel,setSel]=useState(null);
  const [page,setPage]=useState(0);

  const [search,setSearch]=useState('');
  const [pos,setPos]=useState(isMobile?'Striker':'All');
  const [roleFilters,setRoleFilters]=useState(new Set());
  const [roleFilter,setRoleFilter]=useState('');
  const [roleScoreMin,setRoleScoreMin]=useState(50);
  // "Style" filter — separate from the Role filter above (which reads
  // p.roleCareerScores, the coarse APP role set). This one reads the QC_ROLES set
  // the QuickCard hexagon and the Profile tab's Style Scores panel use — scored /10
  // here to match those. Any number of rows, all ANDed together.
  const [styleFilters,setStyleFilters]=useState([]); // [{role,min}]
  // Career blend (default) vs This season — single source of truth shared with the
  // QuickCard hexagon and the Profile tab's Style Scores panel (passed down as a
  // prop); see styleRolesFor in constants.js.
  const [styleScoreMode,setStyleScoreMode]=useState('career');
  const addStyleFilter=()=>setStyleFilters(f=>[...f,{role:'',min:7}]);
  const updateStyleFilter=(i,patch)=>setStyleFilters(f=>f.map((x,idx)=>idx===i?{...x,...patch}:x));
  const removeStyleFilter=i=>setStyleFilters(f=>f.filter((_,idx)=>idx!==i));
  const [scoreMode,setScoreMode]=useState('complete');
  const [activePreset,setActivePreset]=useState('');
  const [showHidden,setShowHidden]=useState(false);
  const [showYouth,setShowYouth]=useState(false);
  const [activeBands,setActiveBands]=useState(new Set());
  const [activeRegions,setActiveRegions]=useState(new Set());
  const [activePresetLeagues,setActivePresetLeagues]=useState(null); // null = use derived, Set = manual additions/removals on top
  const [lsMin,setLsMin]=useState(0);
  const [lsMax,setLsMax]=useState(101);

  // Derive the active leagues set from all filter states
  // Show Hidden / Show Youth only REVEAL those leagues as normal checkboxes; what's
  // active is exactly what's ticked. A category that isn't shown is never active, so
  // nothing invisible filters the table (e.g. "All" with Youth off has no youth leagues).
  const leagues=useMemo(()=>{
    const visible=l=>(showHidden||!HIDDEN_LEAGUES.has(l))&&(showYouth||!YOUTH_LEAGUES.has(l));
    let base;
    if(activePresetLeagues!==null) return new Set([...activePresetLeagues].filter(visible));
    if(activeBands.size>0||activeRegions.size>0){
      base=new Set(ALL_LEAGUES.filter(l=>{
        const bandOk = activeBands.size===0 || activeBands.has(leagueToBand(l));
        const regionOk = activeRegions.size===0 || activeRegions.has(leagueToRegion(l));
        return bandOk && regionOk;
      }));
    } else {
      base=new Set(DEFAULT_LEAGUES);
    }
    return new Set([...base].filter(visible));
  },[activePresetLeagues,activeBands,activeRegions,showHidden,showYouth]);
  // Youth searches keep their relaxed defaults (min minutes 100, no "recent data only")
  // whenever any youth league is ticked.
  const youthActive=useMemo(()=>[...leagues].some(l=>YOUTH_LEAGUES.has(l)),[leagues]);
  const [ageMin,setAgeMin]=useState(16);
  const [ageMax,setAgeMax]=useState(38);
  const [heightMin,setHeightMin]=useState(152); // 5'0"
  const [heightMax,setHeightMax]=useState(211); // 6'11"
  const [foot,setFoot]=useState('Any');
  const [minScore,setMinScore]=useState(40);
  const [minSeas,setMinSeas]=useState(1);
  const [mvMax,setMvMax]=useState(50);
  const [showMvFilter,setShowMvFilter]=useState(false);
  const [contractBefore,setContractBefore]=useState(2028);
  const [showContractFilter,setShowContractFilter]=useState(false);
  const [seasonFilter,setSeasonFilter]=useState('all');
  const [metricFilters,setMetricFilters]=useState([]);
  const [xValueFilter,setXValueFilter]=useState('');
  const [xValueMin,setXValueMin]=useState(0);
  const [xValueMax,setXValueMax]=useState(50);
  const [showXValueFilter,setShowXValueFilter]=useState(false);
  const [potentialMin,setPotentialMin]=useState(40);
  // Which of the two most recent seasons the "Played in" filter is ticked for, OR-combined.
  const [playedSeasons,setPlayedSeasons]=useState(()=>new Set());
  const [escOnly,setEscOnly]=useState(false);
  const [gbeMin,setGbeMin]=useState(0);
  const [natFilter,setNatFilter]=useState('');
  const [shortlist,setShortlist]=React.useState(()=>{try{return JSON.parse(localStorage.getItem('scout_shortlist')||'[]')}catch{return []}});
  const [showShortlist,setShowShortlist]=React.useState(false);
  const [notPlayingOnly,setNotPlayingOnly]=React.useState(false);
  const [domesticOnly,setDomesticOnly]=React.useState(false);
  const [sideFilter,setSideFilter]=React.useState('Any'); // 'Any'|'L'|'R'|'C' — only relevant for FB/ATT
  const [internationalOnly,setInternationalOnly]=React.useState(false);
  const [tierFilters,setTierFilters]=React.useState(new Set());
  const [softMode,setSoftMode]=React.useState(false);
  const shortlistFileInputRef=React.useRef(null);
  const toggleShortlist=(id)=>{
    setShortlist(prev=>{
      const next=prev.includes(id)?prev.filter(x=>x!==id):[...prev,id];
      try{localStorage.setItem('scout_shortlist',JSON.stringify(next))}catch{}
      return next;
    });
  };
  const exportShortlist=()=>{
    const payload={ids:shortlist,exportedAt:new Date().toISOString()};
    deliverJson(JSON.stringify(payload,null,2),`shortlist_backup_${new Date().toISOString().slice(0,10)}.json`);
  };
  const importShortlistFile=(file)=>{
    if(!file) return;
    const reader=new FileReader();
    reader.onload=(e)=>{
      try{
        const parsed=JSON.parse(e.target.result);
        const importedIds=Array.isArray(parsed)?parsed:(Array.isArray(parsed.ids)?parsed.ids:null);
        if(!importedIds) throw new Error('Invalid shortlist file');
        setShortlist(prev=>{
          const merged=[...new Set([...prev,...importedIds])];
          try{localStorage.setItem('scout_shortlist',JSON.stringify(merged))}catch{}
          return merged;
        });
      }catch(err){
        alert('Could not read that file — make sure it\'s a shortlist backup exported from this app.');
      }
    };
    reader.readAsText(file);
  };
  const [rawMode,setRawMode]=useState(false); // no league weight
  const [outlierMode,setOutlierMode]=useState(false); // z-score, within-league only
  const [minScoreBasis,setMinScoreBasis]=useState('z'); // 'z'|'career' — only consulted while outlierMode is on; which score Min Score filters against
  const [onlyElite,setOnlyElite]=useState(false); // only elite in their division
  // Team context filter (teamContextFilter.js): percentile ranges on the Team Context
  // card scores of the club the player played for in the season shown.
  const [tcOn,setTcOn]=useState(false);
  const [tcPool,setTcPool]=useState('league'); // 'league' = within own league-season, 'all' = all teams that season
  const [tcFilters,setTcFilters]=useState(()=>TEAM_CTX_CATS.map(cat=>({cat,on:false,min:0,max:100})));
  const setTcFilter=(i,patch)=>{setTcFilters(fs=>fs.map((f,j)=>j===i?{...f,...patch}:f));setPage(0);};
  const [rankTier,setRankTier]=useState('all'); // 'all'|'top20'|'top10' — League rank filter, see leagueRank.js
  const [versatileOnly,setVersatileOnly]=useState(false); // played 5+ distinct positions across career
  const [careerPosFilters,setCareerPosFilters]=useState(new Set()); // display-group labels from CAREER_POSITION_GROUPS; AND between selections, each matched against the player's whole career
  const [sort,setSort]=useState({col:'careerScore',asc:false});
  const [recentOnly,setRecentOnly]=useState(true);
  const [minMins,setMinMins]=useState(500);
  const [showCareerMinsFilter,setShowCareerMinsFilter]=useState(false); // off by default — while off, career minutes are never consulted and behaviour is exactly as before
  const [careerMinMins,setCareerMinMins]=useState(500);
  const [currentLeagueOnly,setCurrentLeagueOnly]=useState(false);
  const [activeTab,setActiveTab]=useState('scout'); // 'scout' | 'club' | 'team' | 'custom'
  const [mainView,setMainView]=useState('table'); // 'table' | 'scatter' — Scout Index results as table or scatter chart
  const [hiddenCols,setHiddenCols]=useState(new Set(['marketValue']));
  const [attrFilters,setAttrFilters]=useState(new Set()); // active attribute keys // hide MV by default, show xValue
  const [showColPicker,setShowColPicker]=useState(false); // default: only show players active 2022-23+

  const groupCacheRef=React.useRef({}); // mobile only: {gk:[...players], cf:[...players], ...}
  const manifestRef=React.useRef(null);
  const fullGroupCacheRef=React.useRef({}); // mobile only: {groupKey: Map<id,fullPlayer>}, populated by the lite->full upgrade effect below
  const withFullTier=React.useCallback((data,groupKey)=>{
    const fullMap=fullGroupCacheRef.current[groupKey];
    return fullMap?data.map(p=>fullMap.get(p.id)||p):data;
  },[]);
  const rk=useMemo(()=>Object.entries(ROLE_KEY_LABELS).find(([,v])=>v===pos)?.[0]||'',[pos]);
  // Physical data (Pipeline\build_physical.py), optional. Its own fetch, its
  // own state, never touches `all`/`loading` — if physical.json 404s or isn't
  // there yet, this just stays null forever and every physical field/filter
  // reads as absent, same as any other missing optional field. The Physical
  // toggle (physicalOn) below just never finds anyone to show in that case.
  const [physicalData,setPhysicalData]=useState(null);
  useEffect(()=>{
    // Desktop: unchanged, always eager. Mobile: physical.json is a 31MB fetch
    // nobody needs for the list/search view — deferred to ensurePhysicalData()
    // below, triggered only by the Physical toggle or opening a player's profile.
    if(isMobile) return;
    fetch('/physical.json').then(r=>r.ok?r.json():null).catch(()=>null).then(setPhysicalData);
  },[isMobile]);
  const physicalFetchedRef=React.useRef(false);
  const ensurePhysicalData=useCallback(()=>{
    if(physicalFetchedRef.current) return;
    physicalFetchedRef.current=true;
    fetch('/physical.json').then(r=>r.ok?r.json():null).catch(()=>null).then(setPhysicalData);
  },[]);
  // Physical mode toggle — default off, so the list/score/filters are exactly
  // as before unless the user turns it on. GK is hidden outright (physical.json
  // never has GK rows anyway); every other player needs its own physical
  // record for the resolved season (see physicalSeasonFor) to stay visible,
  // which also means a league with zero physical coverage empties out on its
  // own — no separate league-level check needed.
  const [physicalOn,setPhysicalOn]=useState(false);
  useEffect(()=>{ if(isMobile&&physicalOn) ensurePhysicalData(); },[isMobile,physicalOn,ensurePhysicalData]);
  const physicalSeasonFor=useCallback(p=>{
    if(seasonFilter!=='all') return seasonFilter;
    for(const s of ALL_SEASONS){ if(physicalFor(physicalData,p.id,s)) return s; }
    return null;
  },[physicalData,seasonFilter]);
  const physicalRecordFor=useCallback(p=>{
    const s=physicalSeasonFor(p);
    if(!s) return null;
    const rec=physicalFor(physicalData,p.id,s);
    // Raw physical.json records carry no `season` field of their own (keyed
    // by season in the outer map) — resolvePhysBenchmark's live-pool path
    // needs it (seasonBracket(rec.season)) to pick the right bracket, same
    // fix PlayerCard.js's own physRecord memo already applies.
    return rec?{...rec,season:s}:null;
  },[physicalData,physicalSeasonFor]);
  // Raw / Percentile / Z-score — ONE choice shared by every physical metric's
  // sort, table column and sidebar filter (not per-metric), same trio "normal"
  // data uses (raw score / league-relative / Outlier Search z). Athletic
  // Grade's own column switches with it too (item 4, league-style-v1): 'z'
  // shows a continuous z-weighted Grade instead of the usual re-ranked 0-99
  // figure — see physicalGrade()'s `mode` param — which is the whole point,
  // since the percentile-rank version ties a lot of players at 99.
  const [physMetricMode,setPhysMetricMode]=useState('pct');
  // Own league (pipeline's normal cohort: position+league+season) vs All
  // leagues (position+season only, like the ST pool build_players.py's
  // scoring already uses) — drives the Grade column/filter, every physical
  // metric's percentile/z-score, the 10% physical score blend, and the
  // profile's physical graph. Raw values are pool-independent (unaffected).
  const [physPoolMode,setPhysPoolMode]=useState('own');
  // Benchmark league scope (item 3): 'own'|'top5'|'top9'|'all'|'custom' —
  // supersedes physPoolMode's own/all binary for every read below; physPoolMode
  // itself is kept in sync (see the setters in the sidebar JSX) purely so
  // PlayerCard's older physPoolMode prop/callers that don't pass the new one
  // keep working. physBenchmarkLeagues only matters for 'custom'.
  const [physBenchmarkMode,setPhysBenchmarkMode]=useState('own');
  const [physBenchmarkLeagues,setPhysBenchmarkLeagues]=useState(()=>new Set());
  // "Same position / All outfield" (item 2) — orthogonal to the benchmark
  // league scope above; combines with any of the five.
  const [physAllOutfield,setPhysAllOutfield]=useState(false);
  // Live-pool cache (item 3): Top5/Top9/Custom/All-outfield have no
  // physical.json precomputed twin, so they're built once per (season
  // bracket, position scope, league scope) here and reused across every row
  // — cleared whenever the roster/physicalData itself reloads.
  const physLivePoolCacheRef=React.useRef(new Map());
  useEffect(()=>{ physLivePoolCacheRef.current=new Map(); },[all,physicalData]);
  const getPhysLivePool=useCallback((bracket,roleKey,allOutfield,leagueSet,leagueSetKey)=>{
    const key=`${bracket}|${allOutfield?'OF':roleKey}|${leagueSetKey}`;
    const cache=physLivePoolCacheRef.current;
    if(cache.has(key)) return cache.get(key);
    const pool=buildLivePool(all,physicalData,bracket,{roleKey,allOutfield,leagueSet});
    cache.set(key,pool);
    return pool;
  },[all,physicalData]);
  // Resolves the active sidebar benchmark for one player's physical record.
  // Own league/All leagues with Same position stay the fast precomputed path
  // (physical.json's own fields, unchanged); Top5/Top9/Custom, or All-outfield
  // in ANY league scope (no precomputed twin for it), go through a live pool
  // — the SAME buildLivePool/liveGradeAndArchetype physicalConfig.js exports
  // for PlayerCard's profile, so the table and the profile always agree for
  // the same player/benchmark. `pct(key, mode)` mirrors physicalValue's
  // signature. Round 2: 'z' now computes live too (zPctOfStats/liveZGrade),
  // same robust median/MAD convention as physical.json's own z fields —
  // the fast path (Own league/All leagues, Same position) is untouched and
  // still reads physical.json's precomputed _z/_zA fields exactly, so that
  // combination keeps matching the pipeline bit-for-bit.
  const resolvePhysBenchmark=useCallback((rec,p)=>{
    if(!rec) return {grade:null,archetype:null,n:null,thin:false,pct:()=>null};
    const fast=!physAllOutfield&&(physBenchmarkMode==='own'||physBenchmarkMode==='all');
    if(fast){
      return {
        grade:physicalGrade(rec,physBenchmarkMode,physMetricMode),
        archetype:physicalArchetype(rec,physBenchmarkMode),
        n:null,thin:false,
        pct:(key,mode=physMetricMode)=>physicalValue(rec,key,mode,physBenchmarkMode),
      };
    }
    const bracket=seasonBracket(rec.season);
    let leagueSet=null,leagueSetKey=physBenchmarkMode;
    if(physBenchmarkMode==='top5') leagueSet=new Set(TOP5_LEAGUES);
    else if(physBenchmarkMode==='top9') leagueSet=new Set(TOP9_EUROPE_LEAGUES);
    else if(physBenchmarkMode==='custom'){ leagueSet=physBenchmarkLeagues.size?physBenchmarkLeagues:null; leagueSetKey='custom:'+[...physBenchmarkLeagues].sort().join(','); }
    else if(physBenchmarkMode==='own'){ leagueSet=p.league?new Set([p.league]):null; leagueSetKey='own:'+(p.league||''); }
    const pool=getPhysLivePool(bracket,p.roleKey,physAllOutfield,leagueSet,leagueSetKey);
    // Is `p` actually inside this pool, or an outsider being measured
    // against it (e.g. an England 4 CF vs Custom = England 1)? Position
    // always matches by construction (the pool's own roleKey/allOutfield
    // came from `p` itself) — only the league restriction can exclude him.
    const isMember=isLivePoolMember(p,leagueSet);
    const {grade,archetype}=liveGradeAndArchetype(pool,rec,p.roleKey,isMember);
    const zGrade=liveZGrade(pool,rec,p.roleKey);
    return {
      grade:physMetricMode==='z'?zGrade:grade,archetype,n:pool.n,thin:pool.n<THIN_BENCHMARK_POOL,
      // Binary search (pctOfSorted/zPctOfStats), not a linear scan — this
      // runs once per visible table CELL across the whole filtered/sorted
      // player list, so an O(n) scan per cell against a 15,000-member
      // All-outfield pool was the other half of the freeze this fixes
      // (buildLivePool.sorted/.stats pair with this).
      pct:(key,mode=physMetricMode)=>{
        if(mode==='raw') return rec[key]??null;
        if(mode==='z'){
          const z=zPctOfStats(pool.stats[key],rec[key]);
          return z==null?null:Math.round(z);
        }
        const v=pctOfSorted(pool.sorted[key],rec[key],isMember);
        return v==null?null:Math.round(v);
      },
    };
  },[physBenchmarkMode,physBenchmarkLeagues,physAllOutfield,physMetricMode,getPhysLivePool]);
  // Column-header tooltip text (item 3) — same benchmarkLabel() every other
  // surface uses, roleKey omitted (a table column spans every position).
  const physBenchTooltip=useMemo(()=>benchmarkLabel({mode:physBenchmarkMode,customLeagues:physBenchmarkLeagues,allOutfield:physAllOutfield,roleKey:null,n:null,ownLeague:"player's own league"}),[physBenchmarkMode,physBenchmarkLeagues,physAllOutfield]);
  // Per-metric physical filters (sidebar, Physical mode only): each row is
  // {key, min, max} — key is a PHYSICAL_METRICS key, min/max judged on
  // physicalValue(rec,key,physMetricMode). An empty array = no physical filters.
  const [physicalFilters,setPhysicalFilters]=useState([]);
  // orTopSpeed/topSpeedPct (item 7, league-style-v1 round 2): a player below
  // the Grade min can still pass via raw speed — "or Top speed in top X%" —
  // rather than Grade being the only gate. Judged on Top speed's percentile
  // in the CURRENT pool (physPoolMode: Own league/All leagues), same pool
  // Grade itself already reads from, so the two halves of the OR always
  // agree on which cohort "top X%" means.
  const [gradeFilter,setGradeFilter]=useState({min:0,max:99,orTopSpeed:false,topSpeedPct:20});
  // Item 5: whichever physical column the user last sorted by, or picked in a
  // sidebar filter, gets pinned right after Club/League so it's visible
  // without scrolling right — 'athleticGrade' or 'phys:<key>', null = no pin
  // (every physical column stays at the table's tail, as before).
  const [pinnedPhysCol,setPinnedPhysCol]=useState(null);

  // Desktop: unchanged — load every position group upfront.
  useEffect(()=>{
    if(isMobile) return;
    fetch('/players_manifest.json').then(r=>r.ok?r.json():null).catch(()=>null)
      .then(manifest=>{
        const fileList = manifest
          ? Object.values(manifest).flat()                                    // chunked files, e.g. players_cm_1.json, players_cm_2.json...
          : ['gk','cb','fb','cm','att','cf'].map(f=>`players_${f}.json`);      // fallback: old un-chunked deploy, no manifest yet
        return Promise.all(fileList.map(fname=>fetch(`/${fname}`).then(r=>r.json()).catch(()=>[])));
      })
      .then(results=>{setAll(results.flat());setLoading(false);})
      .catch(()=>setLoading(false));
  },[isMobile]);

  // Mobile: load one position group's LITE tier at a time (see scripts/
  // build-mobile-lite.js — same records minus the three per-season breakdown
  // fields, ~75-85% smaller), cached per session, refetched only when switching
  // to an uncached group. Full tier is fetched separately, only when something
  // that actually needs it turns on (see the upgrade effect below).
  const liteFname=fname=>fname.replace(/\.json$/,'.lite.json');
  useEffect(()=>{
    if(!isMobile) return;
    const groupKey = rk || null; // 'GK'|'CB'|'FB'|'CM'|'ATT'|'CF' — matches manifest keys exactly (uppercase, = roleKey), or null for "All"
    let cancelled=false;
    setLoading(true);
    const loadGroup=(manifest)=>{
      if(!groupKey){
        // "All" selected on mobile — user explicitly chose this; still lite-tier first.
        const fileList = manifest ? Object.values(manifest).flat() : ['gk','cb','fb','cm','att','cf'].map(f=>`players_${f}.json`);
        return Promise.all(fileList.map(fname=>fetch(`/${liteFname(fname)}`).then(r=>r.json()).catch(()=>[]))).then(results=>results.flat());
      }
      if(groupCacheRef.current[groupKey]) return Promise.resolve(groupCacheRef.current[groupKey]);
      const fileList = manifest && manifest[groupKey] ? manifest[groupKey] : [`players_${groupKey.toLowerCase()}.json`];
      return Promise.all(fileList.map(fname=>fetch(`/${liteFname(fname)}`).then(r=>r.json()).catch(()=>[])))
        .then(results=>{const flat=results.flat();groupCacheRef.current[groupKey]=flat;return flat;});
    };
    const groupKeyForMerge = rk || null;
    (manifestRef.current?Promise.resolve(manifestRef.current):fetch('/players_manifest.json').then(r=>r.ok?r.json():null).catch(()=>null))
      .then(manifest=>{manifestRef.current=manifest;return loadGroup(manifest);})
      .then(data=>{if(!cancelled){
        setAll(withFullTier(data,groupKeyForMerge));
        setSel(prev=>{
          if(!prev) return prev;
          const fullMap=fullGroupCacheRef.current[groupKeyForMerge];
          return fullMap?(fullMap.get(prev.id)||prev):prev;
        });
        setLoading(false);
      }})
      .catch(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[isMobile,rk,withFullTier]);

  // Mobile: a profile's OWN season detail (Quick Card, Next Move's own chart,
  // Forecast, Career tab) comes from a small id-bucketed file (~1-2MB — see
  // scripts/build-detail-buckets.js), not the whole position group. Only
  // Similar Players / PlayerSimilarCalc (every OTHER player's season detail,
  // to compare against) still need the full group — see wantsCrossPlayerData
  // below, set by PlayerCard only once the user actually expands that section,
  // not merely by opening a profile. Reset whenever a different player opens:
  // an upgrade already granted to the previous player must not leak into the
  // next one's render before PlayerCard decides it wants it again.
  const [wantsCrossPlayerData,setWantsCrossPlayerData]=useState(false);
  useEffect(()=>{setWantsCrossPlayerData(false);},[sel?.id]);
  const detailBucketCacheRef=React.useRef(new Map()); // bucket index -> {id: {seasonsDetail,...}}
  useEffect(()=>{
    if(!isMobile||!sel||sel.seasonsDetailAll||sel.seasonsDetail) return;
    const id=sel.id;
    const NUM_BUCKETS=500;
    const bucket=((id%NUM_BUCKETS)+NUM_BUCKETS)%NUM_BUCKETS;
    let cancelled=false;
    const apply=entries=>{
      if(cancelled) return;
      const detail=entries[id];
      if(!detail) return;
      setSel(prev=>(prev&&prev.id===id)?{...prev,...detail}:prev);
      setAll(prev=>prev.map(p=>p.id===id?{...p,...detail}:p));
    };
    const cached=detailBucketCacheRef.current.get(bucket);
    if(cached){ apply(cached); return; }
    fetch(`/detail_buckets/bucket_${bucket}.json`).then(r=>r.ok?r.json():null).then(entries=>{
      if(!entries) return;
      detailBucketCacheRef.current.set(bucket,entries);
      apply(entries);
    }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[isMobile,sel]);

  // Mobile: upgrade the WHOLE current group from lite to full tier — fetches the
  // real (non-.lite) chunk files for just the group on screen and merges the
  // heavy seasonsDetail/seasonsDetailAll/allSeasonsSummary fields back in by id.
  // Only runs when something that actually compares many players at once turns
  // on: a metric filter, a "This season" style filter, the Custom Scatter tab
  // (per-season plotting), or the user expanding Similar Players on an open
  // profile (wantsCrossPlayerData) — NOT merely opening a profile, which used to
  // force this same ~140-230MB fetch on every single tap before a single bucket
  // existed to serve the subject's own data instead. Desktop never lite-loads in
  // the first place, so this is a no-op there.
  const needsFullTier = (metricFilters.length>0) || (styleFilters.length>0 && styleScoreMode==='season') || activeTab==='custom' || wantsCrossPlayerData;
  useEffect(()=>{
    if(!isMobile||!needsFullTier) return;
    ensurePhysicalData();
    const groupKey = rk || null;
    if(fullGroupCacheRef.current[groupKey]){
      const fullMap=fullGroupCacheRef.current[groupKey];
      setAll(prev=>prev.map(p=>fullMap.get(p.id)||p));
      setSel(prev=>prev?(fullMap.get(prev.id)||prev):prev);
      return;
    }
    let cancelled=false;
    (manifestRef.current?Promise.resolve(manifestRef.current):fetch('/players_manifest.json').then(r=>r.ok?r.json():null).catch(()=>null))
      .then(manifest=>{
        manifestRef.current=manifest;
        const fileList = groupKey
          ? (manifest&&manifest[groupKey] ? manifest[groupKey] : [`players_${groupKey.toLowerCase()}.json`])
          : (manifest ? Object.values(manifest).flat() : ['gk','cb','fb','cm','att','cf'].map(f=>`players_${f}.json`));
        return Promise.all(fileList.map(fname=>fetch(`/${fname}`).then(r=>r.json()).catch(()=>[])));
      })
      .then(results=>{
        if(cancelled) return;
        const flat=results.flat();
        const fullMap=new Map(flat.map(p=>[p.id,p]));
        fullGroupCacheRef.current[groupKey]=fullMap;
        setAll(prev=>prev.map(p=>fullMap.get(p.id)||p));
        // Without this, `sel` (the open profile) keeps pointing at the stale lite
        // object forever — PlayerCard/QuickCard/Next Move all read `player` from
        // `sel` directly, not from `all`, so they'd never see the upgrade at all,
        // not even after the fetch above completes. Confirmed live: QuickCard's
        // season resolution (quickCardSeason -> seasonBucketMatch) throws on a
        // lite player missing seasonsDetailAll — this is what was actually behind
        // "stuck on Generating" surfacing for any export opened from a mobile
        // profile, independent of the image-preload hardening in utils.js.
        setSel(prev=>prev?(fullMap.get(prev.id)||prev):prev);
      })
      .catch(()=>{});
    return ()=>{cancelled=true;};
  },[isMobile,needsFullTier,rk,ensurePhysicalData]);
  useEffect(()=>{setRoleFilter('');setRoleScoreMin(50);setScoreMode('complete');setStyleFilters([]);},[pos]);
  useEffect(()=>{if(activePreset&&PRESET_LEAGUES[activePreset]){setActivePresetLeagues([...PRESET_LEAGUES[activePreset]]);}  },[activePreset]);

  const onSort=useCallback(col=>{
    setSort(p=>p.col===col?{col,asc:!p.asc}:{col,asc:false});
    setPage(0);
    if(col==='athleticGrade'||col.startsWith('phys:')) setPinnedPhysCol(col);
  },[]);

  // Get display score based on all mode toggles
  const getBaseScore=useCallback((p)=>{
    if(outlierMode){
      // Complete z respects the season filter (per-season z stored on sh,
      // same as raw mode) — pick a season to see outliers within just that
      // year. Role-mode z stays career-blended for now; per-season role z
      // wasn't part of this build.
      if(scoreMode!=='complete') return (p.zRoles||{})[scoreMode]??null;
      if(seasonFilter!=='all'){
        const h=seasonRowFor(p,seasonFilter,leagues); // the season's row for the filtered league (see constants.js)
        return h?h.z:null;  // per-season z; null if that season's league pool was too small (<8) for a valid z
      }
      return p.zScore??null;
    }
    if(rawMode){
      if(seasonFilter!=='all'){
        const h=seasonRowFor(p,seasonFilter,leagues); // the season's row for the filtered league (see constants.js)
        return h?(h.r??h.sc):null;  // use raw score if available
      }
      // Raw career: use stored careerRaw (true unweighted league-relative score)
      return p.careerRaw??p.careerScore;
    }
    if(seasonFilter!=='all'){
      const h=seasonRowFor(p,seasonFilter,leagues); // the season's row for the filtered league (see constants.js)
      return h?h.sc:null;
    }
    if(scoreMode!=='complete') return (p.roleCareerScores||{})[scoreMode]||null;
    return p.careerScore;
  },[seasonFilter,scoreMode,rawMode,outlierMode,leagues]);
  // Physical mode blends in Athletic Grade on top of whatever base score is
  // already showing (normal/raw/outlier/role) — a transform of "the displayed
  // score", not a separate scoring system. Falls back to the base score alone
  // when there's no physical record (shouldn't happen for anyone actually
  // visible in physical mode, since the filter below requires one, but other
  // callers — league rank pools, 'all' players — call this on everyone).
  const getDisplayScore=useCallback((p)=>{
    const base=getBaseScore(p);
    if(!physicalOn||base==null) return base;
    const grade=resolvePhysBenchmark(physicalRecordFor(p),p).grade;
    return grade==null?base:base*(1-PHYSICAL_SCORE_WEIGHT)+grade*PHYSICAL_SCORE_WEIGHT;
  },[getBaseScore,physicalOn,physicalRecordFor,resolvePhysBenchmark]);

  // League rank pools (leagueRank.js): the same score getDisplayScore returns, built over
  // ALL players — never the filtered list — so other filters can't move the cut.
  // Mirrors getDisplayScore branch for branch (outlier role mode is career z even
  // with a season picked, exactly as the list does).
  const rankMinMins=minMins>0?(youthActive?100:minMins):0;
  // One season row's score for the League rank pools — the same branch getDisplayScore
  // takes with a season selected. Shared by the filter and the profile's per-season ranks.
  const rankRowScore=useCallback((p,h)=>{
    if(outlierMode) return scoreMode!=='complete'?(p.zRoles||{})[scoreMode]??null:h.z??null;
    if(rawMode) return h.r??h.sc;
    return h.sc;
  },[outlierMode,scoreMode,rawMode]);
  const leagueRanks=useMemo(()=>{
    if(rankTier==='all') return null;
    const careerScore=p=>{
      if(outlierMode) return scoreMode!=='complete'?(p.zRoles||{})[scoreMode]??null:p.zScore??null;
      if(rawMode) return p.careerRaw??p.careerScore;
      if(scoreMode!=='complete') return (p.roleCareerScores||{})[scoreMode]||null;
      return p.careerScore;
    };
    const rowScore=rankRowScore;
    // Pool minutes follow the Min Minutes slider — the same threshold the list applies
    // (0 = off; youth leagues use 100), so "Top 10%" means top 10% of players who
    // clear the slider in that league/position/season.
    return buildLeagueRanks(all,seasonFilter,{rowScore,careerScore,minMins:rankMinMins});
  },[all,seasonFilter,rankTier,rawMode,outlierMode,scoreMode,rankMinMins,rankRowScore]);
  const rankOf=useCallback(p=>leagueRanks?leagueRankFor(leagueRanks,p,seasonFilter,leagues):null,[leagueRanks,seasonFilter,leagues]);
  // Player profile: league rank for each season row ("7/82"). Same pools and score as the
  // League rank filter — same league + position group + season, at or above Min Minutes
  // (youth leagues 100; slider off = everyone) — built lazily per season and cached until
  // the data, a score mode or the slider changes.
  const seasonRankCache=useMemo(()=>new Map(),[all,rankRowScore,minMins]);
  const seasonRankFor=useCallback((p,season,league)=>{
    const b=seasonBucket(season);
    let ranks=seasonRankCache.get(b);
    if(!ranks){
      ranks=buildLeagueRanks(all,b,{rowScore:rankRowScore,careerScore:()=>null,minMins:lg=>minMins>0?(YOUTH_LEAGUES.has(lg)?100:minMins):0});
      seasonRankCache.set(b,ranks);
    }
    return ranks.get(`${p.id}|${league}`)||null;
  },[seasonRankCache,all,rankRowScore,minMins]);

  const addMetricFilter=()=>{if(metricFilters.length<10)setMetricFilters(f=>[...f,{key:'',label:'',min:0,max:100}]);};

  // Selected display chips -> the flat set of raw Wyscout tokens they cover.
  // Selected chips as separate token lists — kept per-group, not flattened, because
  // matching is AND across chips and OR within a chip's own tokens.
  const careerPosTokenGroups=useMemo(()=>CAREER_POSITION_GROUPS.filter(g=>careerPosFilters.has(g.label)).map(g=>g.tokens),[careerPosFilters]);
  // Style filter role options: the QC_ROLES (hexagon) keys that actually appear on
  // players in the selected position group — there's no separate constant listing
  // them (unlike ROLES_BY_KEY for the coarse app role set above), so derive the set
  // empirically from the loaded roster rather than hand-maintaining a duplicate list.
  const styleRoleOptions=useMemo(()=>{
    const set=new Set();
    for(const p of all){
      if(rk&&p.roleKey!==rk) continue;
      const qc=p.qcRoleCareerScores||p.qcLatestRoles;
      if(qc) for(const k of Object.keys(qc)) set.add(k);
    }
    return [...set].sort();
  },[all,rk]);

  // Min Score is checked LAST so an empty table can say how many players match
  // everything except it ("N players match but score below Min Score").
  const tcActive=tcOn&&tcFilters.some(f=>f.on);
  const tcPools=useMemo(()=>tcActive?buildTeamContextPools(all):null,[tcActive,all]);
  const filterRes=useMemo(()=>{
    const _norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const q=_norm(search.trim());
    let below=0,tcRemoved=0;
    const list=all.filter(p=>{
      if(q&&!_norm(p.name).includes(q)&&!_norm(p.team).includes(q)) return false;
      // Physical mode: GK hidden outright, everyone else needs their own
      // physical record for the resolved season — which also empties out any
      // league with zero physical coverage, with no separate league check.
      let physRec=null;
      if(physicalOn){
        if(p.roleKey==='GK') return false;
        physRec=physicalRecordFor(p);
        if(!physRec) return false;
      }
      const physBench=physicalOn?resolvePhysBenchmark(physRec,p):null;
      if(physicalOn&&physicalFilters.length){
        for(const pf of physicalFilters){
          if(!pf.key) continue;
          const v=physBench.pct(pf.key,physMetricMode);
          if(v==null||v<pf.min||v>pf.max) return false;
        }
      }
      if(physicalOn&&(gradeFilter.min>0||gradeFilter.max<99)){
        const grade=physBench.grade;
        const passesGrade=grade!=null&&grade>=gradeFilter.min&&grade<=gradeFilter.max;
        if(!passesGrade){
          // OR path (item 7): a player under the Grade min still passes if
          // their Top speed percentile clears the top X% in the CURRENT
          // pool — judged on 'pct' specifically (not whatever physMetricMode
          // happens to be), since "top X%" is inherently a percentile idea.
          const orOk=gradeFilter.orTopSpeed&&gradeFilter.min>0&&(()=>{
            const topSpeedPct=physBench.pct('Top_speed_kmh','pct');
            return topSpeedPct!=null&&topSpeedPct>=(100-gradeFilter.topSpeedPct);
          })();
          if(!orOk) return false;
        }
      }
      // RecentOnly: skip if no recent data, BUT allow all if a specific season is selected
      if(recentOnly&&!p.hasRecentData&&seasonFilter==='all'&&playedSeasons.size===0&&!youthActive) return false;
      // Min minutes: with a season selected, that season's row (the same row the score,
      // club and league come from — seasonEntryFor); with All seasons, latest minutes.
      if(minMins>0){
        const mins=seasonFilter==='all'?(p.minutesLatest||0):(seasonEntryFor(p,seasonRowFor(p,seasonFilter,leagues))?.minutes||0);
        if(mins<(youthActive?100:minMins)) return false;
      }
      // Career minimum minutes: total across every season on record, independent of how they're spread.
      // Applies on top of the per-season filter above, never instead of it.
      if(showCareerMinsFilter&&getCareerMinutes(p)<careerMinMins) return false;
      // Current league only: player must ALSO be in one of the selected leagues now.
      // With a season selected that makes it "in the league then AND now".
      if(currentLeagueOnly&&!leagues.has(p.league)) return false;
      // When specific season selected, player must have data for that season
      if(seasonFilter!=='all'&&!p.sh?.find(x=>seasonBucketMatch(x.s,seasonFilter))) return false;
      // Season-aware (2026-10-20): with a season selected, pool membership
      // follows THAT season's own position (seasonRoleKeyFor), not today's
      // roleKey — a 2022-23 CF shows in the CF pool for 2022-23 even if
      // he's a winger now. 'All seasons' is unchanged (= p.roleKey).
      if(pos!=='All'&&ROLE_KEY_LABELS[seasonRoleKeyFor(p,seasonFilter,leagues)]!==pos) return false;
      if(sideFilter!=='Any'){
        if(rk==='FB'){
          if(p.side&&p.side!=='C'&&p.side!==sideFilter) return false;
        } else if(rk==='ATT'){
          if(p.side!==sideFilter) return false;
        }
      }
      // League filter: with a season selected, "was in a filtered league that season"
      // (see leagueSeasonMatch); the strength range and "Elite in division only" judge
      // the same league — the selected season's row's league.
      if(!leagueSeasonMatch(p,seasonFilter,leagues)) return false;
      const sl=seasonLeagueFor(p,seasonFilter,leagues);
      const pls=LEAGUE_STRENGTHS[sl]||0;
      if(pls<lsMin||pls>lsMax) return false;
      if(p.age<ageMin||p.age>ageMax) return false;
      if(p.height&&(p.height<heightMin||p.height>heightMax)) return false;
      if(foot!=='Any'&&p.foot!==foot) return false;
      const ds=getDisplayScore(p);
      if(ds===null) return false; // no data for that season
      // Outlier mode ranks by z-score, but Min Score can filter on either scale:
      // the z-score itself, or the player's ordinary career score (so you can rank
      // by best outliers while still only seeing players above a career-score floor).
      const scoreLow=(outlierMode&&minScoreBasis==='career')?(p.careerScore??0)<minScore:ds<minScore;
      if(p.seasons<minSeas) return false;
      if(potentialMin>40&&(p.potentialScore||p.careerScore)<potentialMin) return false;
      // Played in: OR across ticked seasons, league-aware — needs a real row in that
      // season whose league is in the active league filter (same rule as the main
      // league filter above, leagueSeasonMatch), so a player who left the league no
      // longer qualifies on that season.
      if(playedSeasons.size>0&&![...playedSeasons].some(s=>leagueSeasonMatch(p,s,leagues))) return false;
      if(escOnly&&!p.escEligible) return false;
      if(gbeMin>0&&(p.gbeTotal||0)<gbeMin) return false;
      if(natFilter&&!(p.passportCountries||'').toLowerCase().includes(natFilter.toLowerCase())&&!(p.birthCountry||'').toLowerCase().includes(natFilter.toLowerCase())) return false;
      if(showShortlist&&!shortlist.includes(p.id)) return false;
      if(showShortlist&&(domesticOnly||internationalOnly)&&!(domesticOnly&&internationalOnly)){
        const isDomesticLeague=/^(England|Scotland|Wales|Ireland|Northern Ireland) /.test(p.league||'');
        const natStr=((p.passportCountries||'')+' '+(p.birthCountry||'')).toLowerCase();
        const isDomesticNat=['england','scotland','wales','northern ireland','republic of ireland'].some(c=>natStr.includes(c));
        const isDomestic=isDomesticLeague||isDomesticNat;
        if(domesticOnly&&!isDomestic) return false;
        if(internationalOnly&&isDomestic) return false;
      }
      if(showShortlist&&tierFilters.size>0){
        // Score cutoffs remapped to Version R's SCORE_TIERS boundaries (72/64/59 —
        // was 68/62/65/60, the old table's own ad hoc numbers). A real behavior
        // change, not just a relabel: which players match each bucket shifts.
        // xValue side-conditions on L1/L2 are unrelated to score bands, unchanged.
        const matchesTier=[...tierFilters].some(t=>{
          if(ds==null) return false;
          if(t==='PL') return ds>=72;
          if(t==='Champ') return ds>=64&&ds<72;
          if(t==='L1') return ds<64&&(p.xValue||0)<2000000&&(p.xValue||0)>0;
          if(t==='L2') return ds<59&&(p.xValue||0)<900000&&(p.xValue||0)>0;
          return false;
        });
        if(!matchesTier) return false;
      }
      if(notPlayingOnly){
        let currMins,prevMins;
        if(!p.allSeasonsSummary&&p._liteCurrMins!=null){
          // Lite tier: same two totals, precomputed at build time (see build-mobile-lite.js).
          currMins=p._liteCurrMins; prevMins=p._litePrevMins;
        } else {
          const allS=p.allSeasonsSummary||[];
          const curr=allS.filter(x=>seasonBucketMatch(x.s,'2026-27'));
          const prev=allS.filter(x=>seasonBucketMatch(x.s,'2025-26'));
          currMins=curr.reduce((a,x)=>a+(x.mins||0),0);
          prevMins=prev.reduce((a,x)=>a+(x.mins||0),0);
        }
        if(!(prevMins>400&&currMins<prevMins*0.4)) return false;
      }
      if(showMvFilter&&p.marketValue&&p.marketValue>mvMax*1000000) return false;
      if(showContractFilter&&p.contractYear&&p.contractYear>0&&p.contractYear>contractBefore) return false;
      if(roleFilters.size>0){
        const hasRole=[...roleFilters].some(rf=>{
          const rs=(p.roleCareerScores||{})[rf]||0;
          return roleScoreMin>0?rs>=roleScoreMin:rs>0;
        });
        if(!hasRole) return false;
      } else if(roleFilter){
        const rs=(p.roleCareerScores||{})[roleFilter]||0;
        if(roleScoreMin>0&&rs<roleScoreMin) return false;
        if(!roleScoreMin&&!rs) return false;
      }
      // Style filter: QC_ROLES (hexagon) scores, not the roleFilter(s) above — ANDed
      // across any number of rows. Compared against the ROUNDED /10 value the
      // hexagon/Profile bar actually show (styleScoreDisplay), not the raw score, so
      // "min 6" keeps every player who SHOWS as 6+ (5.5-6.49 raw), not just raw>=6.
      if(styleFilters.length>0){
        const qc=styleRolesFor(p,styleScoreMode,seasonFilter,leagues);
        for(const sf of styleFilters){
          if(!sf.role) continue;
          const raw=qc?qc[sf.role]:null;
          if(raw==null) return false; // no data for this role (or no qualifying season in 'This season' mode)
          if(styleScoreDisplay(raw)<sf.min) return false;
        }
      }
      if(onlyElite&&!promotionBadge(p.careerScore,sl)) return false;
      if(rankTier!=='all'){const r=rankOf(p);if(!r||r.frac>=RANK_TIERS[rankTier]) return false;}
      if(versatileOnly&&!isVersatile(p)) return false;
      if(careerPosFilters.size>0){
        const careerToks=getPositionSet(p);
        if(!careerPosTokenGroups.every(toks=>toks.some(t=>careerToks.has(t)))) return false;
      }
      // Attribute filters
      if(attrFilters.size>0&&rk){
        // Lite tier: no seasonsDetail, but the same resolved season's `g` object
        // was precomputed at build time (same fallback order, see build-mobile-lite.js).
        let g;
        if(!p.seasonsDetail&&p._liteAttrsG){
          g=p._liteAttrsG;
        } else {
          const sdEntries=p.seasonsDetail||{};
          const sd=sdEntries['2026-27']||sdEntries['2026']||sdEntries['2025-26']||Object.values(sdEntries)[0]||{};
          g=sd.g||{};
        }
        const posAttrs=POSITION_ATTRIBUTES[rk]||[];
        for(const key of attrFilters){
          const attr=posAttrs.find(a=>a.key===key);
          if(attr){
            const adj=softMode?{...attr,tests:attr.tests.map(t=>({...t,p:Math.max(0,t.p-10),...(t.gap!=null?{gap:Math.max(0,t.gap-10)}:{})}))}:attr;
            if(!playerHasAttribute(adj,g)) return false;
          }
        }
      }
      if(showXValueFilter&&p.xValue&&p.xValue<xValueMin*1000000) return false;
      if(showXValueFilter&&xValueMax<50&&p.xValue&&p.xValue>xValueMax*1000000) return false;
      if(xValueFilter==='undervalued'&&!(valueGapPct(p)>20)) return false;
      if(xValueFilter==='gems'&&!(valueGapPct(p)>50)) return false;
      if(xValueFilter==='overvalued'&&!(valueGapPct(p)<-20)) return false;
      for(const mf of metricFilters){
        if(!mf.key) continue;
        const m=getMetricPct(p,mf.key,seasonFilter,leagues);
        if(!m) return false; // no data for this metric in the selected season -> can't meet the filter
        if(m.pct<mf.min||m.pct>mf.max) return false;
      }
      // Team context: checked after every other filter, so tcRemoved = players who
      // would show (Min Score included) but fail one of the active ranges.
      if(tcActive&&!passesTeamContext(teamContextPcts(tcPools,p,seasonFilter,leagues,tcPool),tcFilters)){if(!scoreLow)tcRemoved++;return false;}
      if(scoreLow){below++;return false;}
      return true;
    });
    return {list,below,tcRemoved};
  },[tcActive,tcPools,tcPool,tcFilters,all,search,pos,leagues,ageMin,ageMax,heightMin,heightMax,foot,minScore,minScoreBasis,minSeas,showMvFilter,mvMax,showContractFilter,contractBefore,roleFilter,roleScoreMin,seasonFilter,metricFilters,xValueFilter,onlyElite,versatileOnly,getDisplayScore,recentOnly,showXValueFilter,xValueMin,xValueMax,attrFilters,minMins,showCareerMinsFilter,careerMinMins,currentLeagueOnly,playedSeasons,potentialMin,lsMin,lsMax,escOnly,gbeMin,natFilter,softMode,roleFilters,shortlist,showShortlist,notPlayingOnly,domesticOnly,internationalOnly,tierFilters,sideFilter,rk,careerPosFilters,careerPosTokenGroups,styleFilters,styleScoreMode,rankTier,rankOf,physicalOn,physicalRecordFor,physicalFilters,gradeFilter,physMetricMode,resolvePhysBenchmark]);
  const filtered=filterRes.list, belowMinScore=filterRes.below, tcRemoved=filterRes.tcRemoved;

  const sorted=useMemo(()=>{
    const a=[...filtered];
    const roleName=scoreMode!=='complete'?scoreMode:roleFilter;
    a.sort((x,y)=>{
      if(sort.col==='roleScore'&&roleName){
        const src=outlierMode?'zRoles':'roleCareerScores';
        const av=(x[src]||{})[roleName]||0;
        const bv=(y[src]||{})[roleName]||0;
        return sort.asc?av-bv:bv-av;
      }
      if(sort.col==='careerScore'){
        const av=getDisplayScore(x)??(sort.asc?Infinity:-Infinity);
        const bv=getDisplayScore(y)??(sort.asc?Infinity:-Infinity);
        return sort.asc?av-bv:bv-av;
      }
      if(sort.col==='xValueGapPct'){
        const av=valueGapPct(x)??(sort.asc?Infinity:-Infinity);
        const bv=valueGapPct(y)??(sort.asc?Infinity:-Infinity);
        return sort.asc?av-bv:bv-av;
      }
      if(sort.col==='athleticGrade'){
        const av=resolvePhysBenchmark(physicalRecordFor(x),x).grade??(sort.asc?Infinity:-Infinity);
        const bv=resolvePhysBenchmark(physicalRecordFor(y),y).grade??(sort.asc?Infinity:-Infinity);
        return sort.asc?av-bv:bv-av;
      }
      if(sort.col.startsWith('phys:')){
        const key=sort.col.slice(5);
        // Missing data sorts to the bottom regardless of direction (Infinity
        // on asc, -Infinity on desc) — works with the Physical toggle on OR
        // off, since physicalRecordFor just returns null either way.
        const av=resolvePhysBenchmark(physicalRecordFor(x),x).pct(key,physMetricMode)??(sort.asc?Infinity:-Infinity);
        const bv=resolvePhysBenchmark(physicalRecordFor(y),y).pct(key,physMetricMode)??(sort.asc?Infinity:-Infinity);
        return sort.asc?av-bv:bv-av;
      }
      const av=x[sort.col]??(sort.asc?Infinity:-Infinity);
      const bv=y[sort.col]??(sort.asc?Infinity:-Infinity);
      return sort.asc?av-bv:bv-av;
    });
    return a;
  },[filtered,sort,roleFilter,scoreMode,seasonFilter,getDisplayScore,outlierMode,physicalRecordFor,physMetricMode,resolvePhysBenchmark]);

  const pageData=sorted.slice(page*PAGE,(page+1)*PAGE);
  const totalPages=Math.ceil(sorted.length/PAGE);
  const stats=useMemo(()=>({
    count:filtered.length,
    avg:filtered.length?filtered.reduce((s,p)=>s+(getDisplayScore(p)??p.careerScore),0)/filtered.length:0,
    elite:filtered.filter(p=>p.careerScore>=80).length,
    avgAge:filtered.length?filtered.reduce((s,p)=>s+p.age,0)/filtered.length:0,
  }),[filtered,getDisplayScore]);

  const reset=()=>{setSearch('');setPos('All');setSideFilter('Any');setRoleFilter('');setRoleFilters(new Set());setSoftMode(false);setRoleFilters(new Set());setSoftMode(false);setRoleScoreMin(50);setActivePreset('');setActivePresetLeagues(null);setShowHidden(false);setShowYouth(false);setActiveBands(new Set());setActiveRegions(new Set());setLsMin(0);setLsMax(101);setAgeMin(16);setAgeMax(38);setHeightMin(152);setHeightMax(211);setFoot('Any');setMinScore(40);setMinSeas(1);setShowMvFilter(false);setMvMax(50);setShowContractFilter(false);setContractBefore(2028);setSeasonFilter('all');setScoreMode('complete');setMetricFilters([]);setXValueFilter('');setRawMode(false);setOutlierMode(false);setOnlyElite(false);setRankTier('all');setVersatileOnly(false);setRecentOnly(true);setShowXValueFilter(false);setXValueMin(0);setXValueMax(50);setAttrFilters(new Set());setMinMins(500);setShowCareerMinsFilter(false);setCareerMinMins(500);setCurrentLeagueOnly(false);setPotentialMin(40);setPlayedSeasons(new Set());setEscOnly(false);setGbeMin(0);setNatFilter('');setNotPlayingOnly(false);setDomesticOnly(false);setInternationalOnly(false);setTierFilters(new Set());setShowShortlist(false);setSoftMode(false);setRoleFilters(new Set());setPage(0);};

  if(loading) return <div style={{...T.app,alignItems:'center',justifyContent:'center'}}><style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style><div style={{width:24,height:24,border:'2px solid #1e2d45',borderTop:'2px solid #3b7de8',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/><div style={{color:'#94a3b8',fontSize:11,marginTop:8}}>Loading…</div></div>;

  const colLabel=outlierMode?'Outlier':rawMode?'Raw':scoreMode!=='complete'?scoreMode.split(' ')[0]+'…':seasonFilter!=='all'?seasonFilter.slice(2):'Career';

  return(
    <div style={T.app}>
      <style>{'@keyframes spin{to{transform:rotate(360deg)}}.rh:hover td{background:#0c1830!important;cursor:pointer}'}</style>
      <div style={isMobile?T.topbarMobile:T.topbar}>
        <div style={T.logo}><div style={T.dot}/>{isMobile?'Scout':'Scout Index'}</div>
        {!isMobile&&<div style={{width:1,height:14,background:'#1e2d45'}}/>}
        <div style={isMobile
          ?{display:'flex',gap:4,overflowX:'auto',flex:1,minWidth:0,WebkitOverflowScrolling:'touch'}
          :{display:'flex',gap:2}}>
          <button onClick={()=>setActiveTab('scout')} style={{padding:isMobile?'7px 12px':'4px 10px',borderRadius:5,...(isMobile?{flexShrink:0}:{}),border:`1px solid ${activeTab==='scout'?'#3b7de8':'transparent'}`,background:activeTab==='scout'?'#0e2040':'transparent',color:activeTab==='scout'?'#60a5fa':'#94a3b8',fontSize:isMobile?11:10,fontWeight:600,cursor:'pointer',...(isMobile?{whiteSpace:'nowrap'}:{})}}>Scout Index</button>
          <button onClick={()=>setActiveTab('club')} style={{padding:isMobile?'7px 12px':'4px 10px',borderRadius:5,...(isMobile?{flexShrink:0}:{}),border:`1px solid ${activeTab==='club'?'#3b7de8':'transparent'}`,background:activeTab==='club'?'#0e2040':'transparent',color:activeTab==='club'?'#60a5fa':'#94a3b8',fontSize:isMobile?11:10,fontWeight:600,cursor:'pointer',...(isMobile?{whiteSpace:'nowrap'}:{})}}>Club Tool</button>
          <button onClick={()=>setActiveTab('team')} style={{padding:isMobile?'7px 12px':'4px 10px',borderRadius:5,...(isMobile?{flexShrink:0}:{}),border:`1px solid ${activeTab==='team'?'#3b7de8':'transparent'}`,background:activeTab==='team'?'#0e2040':'transparent',color:activeTab==='team'?'#60a5fa':'#94a3b8',fontSize:isMobile?11:10,fontWeight:600,cursor:'pointer',...(isMobile?{whiteSpace:'nowrap'}:{})}}>Team Index</button>
          <button onClick={()=>setActiveTab('custom')} style={{padding:isMobile?'7px 12px':'4px 10px',borderRadius:5,...(isMobile?{flexShrink:0}:{}),border:`1px solid ${activeTab==='custom'?'#3b7de8':'transparent'}`,background:activeTab==='custom'?'#0e2040':'transparent',color:activeTab==='custom'?'#60a5fa':'#94a3b8',fontSize:isMobile?11:10,fontWeight:600,cursor:'pointer',...(isMobile?{whiteSpace:'nowrap'}:{})}}>Custom Scatter</button>
        </div>
        {rawMode&&<div style={{padding:'2px 8px',borderRadius:4,background:'#1e3a5f',color:'#60a5fa',fontSize:10,fontWeight:700,...(isMobile?{flexShrink:0,whiteSpace:'nowrap'}:{})}}>{isMobile?'RAW':'RAW MODE — no league weighting'}</div>}
        {outlierMode&&<div style={{padding:'2px 8px',borderRadius:4,background:'#3b1e5f',color:'#c084fc',fontSize:10,fontWeight:700,...(isMobile?{flexShrink:0,whiteSpace:'nowrap'}:{})}}>{isMobile?'OUTLIER':'OUTLIER SEARCH — z-score within league'}</div>}
        {!isMobile&&(
          <div style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:6}} title="Applies everywhere in the app, and on every export">
            <span style={{fontSize:9,color:'#64748b'}}>League names</span>
            <div style={{display:'flex',gap:2,background:'#0d1220',border:'1px solid #1e2d45',borderRadius:5,padding:2}}>
              <button onClick={()=>setLeagueNameMode(null)} title="Each sheet's own default (mostly Code, a few exports are always the full name)" style={{padding:'2px 7px',borderRadius:3,border:'none',background:!leagueNameMode?'#1e3a5f':'transparent',color:!leagueNameMode?'#60a5fa':'#94a3b8',fontSize:9,fontWeight:600,cursor:'pointer'}}>Default</button>
              <button onClick={()=>setLeagueNameMode('code')} title="England 2" style={{padding:'2px 7px',borderRadius:3,border:'none',background:leagueNameMode==='code'?'#1e3a5f':'transparent',color:leagueNameMode==='code'?'#60a5fa':'#94a3b8',fontSize:9,fontWeight:600,cursor:'pointer'}}>Code</button>
              <button onClick={()=>setLeagueNameMode('full')} title="Championship" style={{padding:'2px 7px',borderRadius:3,border:'none',background:leagueNameMode==='full'?'#1e3a5f':'transparent',color:leagueNameMode==='full'?'#60a5fa':'#94a3b8',fontSize:9,fontWeight:600,cursor:'pointer'}}>Full name</button>
            </div>
          </div>
        )}
        {!isMobile&&<div style={{fontSize:9,color:'#94a3b8',background:'#0d1220',border:'1px solid #1e2d45',borderRadius:4,padding:'2px 6px'}}>{all.length.toLocaleString()} players</div>}
      </div>

      {activeTab==='team'?<TeamIndex players={all} physicalData={physicalData}/>:activeTab==='club'?<ClubTool players={all}/>:activeTab==='custom'?<CustomScatter players={all} physicalData={physicalData}/>:(<div style={T.layout}>
        {/* Mobile: the drawer is only mounted while open, so its inputs can't steal
            focus or be tab-reachable behind the scrim. Desktop mounts as before. */}
        {isMobile&&filtersOpen&&<div style={T.scrim} onClick={()=>setFiltersOpen(false)}/>}
        {(!isMobile||filtersOpen)&&(
        <aside style={isMobile?T.sbMobile:T.sb}>
          {isMobile&&(
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
              <div style={{fontSize:13,fontWeight:800,color:'#e2e8f4'}}>Filters</div>
              <button onClick={()=>setFiltersOpen(false)} style={{padding:'6px 14px',borderRadius:6,border:'1px solid #26456f',background:'#12203a',color:'#dbeafe',fontSize:12,fontWeight:700,cursor:'pointer'}}>Done</button>
            </div>
          )}
          <div style={T.fg}>
            <div style={T.sw}><span style={T.si3}>⌕</span><input style={T.si2} placeholder="Player or team…" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></div>
          </div>
          <div style={T.dv}/>

          {/* Scoring modes */}
          <div style={T.fg}>
            <span style={T.fl}>Position Group</span>
            <select style={T.sel} value={pos} onChange={e=>{setPos(e.target.value);setAttrFilters(new Set());setMinMins(0);setCurrentLeagueOnly(false);setSideFilter('Any');setPage(0);}}>
              <option>All</option>
              {Object.values(ROLE_KEY_LABELS).map(v=><option key={v}>{v}</option>)}
            </select>
          </div>

          <div style={T.fg}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:5}}>
              <span style={T.fl}>Position Played (any season){careerPosFilters.size>0&&<span style={{color:'#60a5fa'}}> ({careerPosFilters.size})</span>}</span>
              {careerPosFilters.size>0&&<button onClick={()=>{setCareerPosFilters(new Set());setPage(0);}} style={{fontSize:8,padding:'1px 6px',borderRadius:3,border:'1px solid #1e2d45',background:'transparent',color:'#f87171',cursor:'pointer'}}>Clear</button>}
            </div>
            <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
              {CAREER_POSITION_GROUPS.map(g=>{
                const on=careerPosFilters.has(g.label);
                return(
                  <button key={g.label} title={g.tokens.length>1?`Any of: ${g.tokens.join(', ')}`:g.label}
                    onClick={()=>{setCareerPosFilters(p=>{const n=new Set(p);n.has(g.label)?n.delete(g.label):n.add(g.label);return n;});setPage(0);}}
                    style={{padding:'3px 8px',borderRadius:12,border:`1px solid ${on?'#3b7de8':'#1e2d45'}`,background:on?'#0e2040':'transparent',color:on?'#60a5fa':'#64748b',fontSize:9.5,fontWeight:on?700:400,cursor:'pointer'}}>
                    {g.label}
                  </button>
                );
              })}
            </div>
            {careerPosFilters.size>0&&<div style={{fontSize:9,color:'#64748b',marginTop:4}}>Matches players who played <strong style={{color:'#60a5fa'}}>all</strong> selected positions at some point in their career (any season), not just their current one.</div>}
          </div>

          {(rk==='FB'||rk==='ATT')&&(
            <div style={T.fg}>
              <span style={T.fl}>{rk==='FB'?'Side (LB/RB)':'Side (LW/AM/RW)'}</span>
              <div style={{display:'flex',gap:4}}>
                {(rk==='FB'?['Any','L','R']:['Any','L','C','R']).map(s=>(
                  <button key={s} onClick={()=>{setSideFilter(s);setPage(0);}} style={{flex:1,padding:'5px',borderRadius:5,border:`1px solid ${sideFilter===s?'#3b7de8':'#1e2d45'}`,background:sideFilter===s?'#0e2040':'transparent',color:sideFilter===s?'#60a5fa':'#94a3b8',fontSize:11,fontWeight:600,cursor:'pointer'}}>
                    {s==='Any'?'Any':rk==='FB'?(s==='L'?'Left Back':'Right Back'):(s==='L'?'Left Wing':s==='C'?'Attacking Mid':'Right Wing')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {pos!=='All'&&rk&&(POSITION_ATTRIBUTES[rk]||[]).length>0&&(
            <div style={T.fg}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:5}}>
                <span style={T.fl}>Attributes{attrFilters.size>0&&<span style={{color:'#60a5fa'}}> ({attrFilters.size} active)</span>}</span>
                {attrFilters.size>0&&<button onClick={()=>setAttrFilters(new Set())} style={{fontSize:8,padding:'1px 6px',borderRadius:3,border:'1px solid #1e2d45',background:'transparent',color:'#f87171',cursor:'pointer'}}>Clear</button>}
                <label style={{...T.cr,marginLeft:'auto'}} onClick={()=>setSoftMode(p=>!p)}>
                  <div style={T.cb(softMode)}>{softMode&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
                  <span style={T.cl(softMode)}>Soft (-10%)</span>
                </label>
              </div>
              <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
                {(POSITION_ATTRIBUTES[rk]||[]).map(attr=>{
                  const on=attrFilters.has(attr.key);
                  return(
                    <button key={attr.key} onClick={()=>{setAttrFilters(p=>{const n=new Set(p);n.has(attr.key)?n.delete(attr.key):n.add(attr.key);return n;});setPage(0);}}
                      style={{padding:'3px 8px',borderRadius:12,border:`1px solid ${on?'#3b7de8':'#1e2d45'}`,background:on?'#0e2040':'transparent',color:on?'#60a5fa':'#64748b',fontSize:9.5,fontWeight:on?700:400,cursor:'pointer'}}>
                      {attr.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {pos!=='All'&&rk&&(<>
            <div style={T.fg}>
              <span style={T.fl}>Scoring Mode</span>
              <select style={T.sel} value={scoreMode} onChange={e=>{const v=e.target.value;setScoreMode(v);setSort(v!=='complete'?{col:'roleScore',asc:false}:{col:'careerScore',asc:false});setPage(0);}}>
                <option value="complete">Complete Score</option>
                {(ROLES_BY_KEY[rk]||[]).map(r=><option key={r} value={r}>{r}</option>)}
              </select>
              {scoreMode!=='complete'&&<div style={{fontSize:9,color:'#60a5fa',marginTop:3}}>Sorted by {scoreMode} career avg</div>}
            </div>
            <div style={T.fg}>
              <span style={T.fl}>Filter by Role</span>
              <select style={T.sel} value={roleFilter} onChange={e=>{const v=e.target.value;setRoleFilter(v);if(v){setRoleFilters(s=>{const n=new Set(s);n.has(v)?n.delete(v):n.add(v);return n;});}else{setRoleFilters(new Set());}setPage(0);}}>
                <option value="">Any role</option>
                {(ROLES_BY_KEY[rk]||[]).map(r=><option key={r}>{r}</option>)}
              </select>
            </div>
            {roleFilter&&(
              <div style={T.fg}>
                <span style={T.fl}>Min {roleFilter}: <strong style={{color:'#60a5fa'}}>{roleScoreMin}</strong></span>
                <input type="range" style={T.sl} min={40} max={95} step={1} value={roleScoreMin} onChange={e=>{setRoleScoreMin(Number(e.target.value));setPage(0);}}/>
              </div>
            )}
            {/* Style filter: QuickCard hexagon (QC_ROLES) scores, /10 — separate
                from "Filter by Role" above. Any number of rows, all ANDed. */}
            <div style={T.fg}>
              <span style={T.fl}>Style</span>
              <div style={{display:'flex',gap:4,marginBottom:4}}>
                {['career','season'].map(m=>(
                  <button key={m} onClick={()=>{setStyleScoreMode(m);setPage(0);}}
                    style={{flex:1,background:styleScoreMode===m?'#3b7de8':'#0d1220',border:'1px solid '+(styleScoreMode===m?'#3b7de8':'#1e2d45'),color:styleScoreMode===m?'#fff':'#94a3b8',borderRadius:5,fontSize:10,fontWeight:600,padding:'4px 6px',cursor:'pointer'}}>
                    {m==='career'?'Career blend':'This season'}
                  </button>
                ))}
              </div>
              {styleFilters.map((sf,i)=>(
                <div key={i} style={{display:'flex',gap:4,alignItems:'center',marginTop:i>0?4:0}}>
                  <select style={{...T.sel,flex:1}} value={sf.role} onChange={e=>{updateStyleFilter(i,{role:e.target.value});setPage(0);}}>
                    <option value="">Pick a style…</option>
                    {styleRoleOptions.map(r=><option key={r} value={r}>{r}</option>)}
                  </select>
                  <input aria-label={`Min ${sf.role||'style'} score`} type="number" min={1} max={10} step={0.5} style={{...T.ri,width:44}}
                    value={sf.min} onChange={e=>{updateStyleFilter(i,{min:Number(e.target.value)});setPage(0);}}/>
                  <button onClick={()=>{removeStyleFilter(i);setPage(0);}} style={{background:'none',border:'none',color:'#64748b',cursor:'pointer',fontSize:13,padding:'0 4px'}}>✕</button>
                </div>
              ))}
              <button onClick={addStyleFilter} style={{marginTop:4,background:'none',border:'1px dashed #2a3950',color:'#60a5fa',borderRadius:5,fontSize:10,padding:'3px 8px',cursor:'pointer'}}>
                + {styleFilters.length?'Add another style (AND)':'Add style filter'}
              </button>
            </div>
          </>)}

          <div style={T.dv}/>

          {/* Season + mode toggles */}
          <div style={T.fg}>
            <span style={T.fl}>Season</span>
            <select style={T.sel} value={seasonFilter} onChange={e=>{setSeasonFilter(e.target.value);setPage(0);}}>
              <option value="all">All seasons (career avg)</option>
              {ALL_SEASONS.map(s=><option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div style={T.fg}>
            <span style={T.fl}>Scoring Options</span>
            <div style={{display:'flex',flexDirection:'column',gap:6}}>
              <label style={T.cr} onClick={()=>{setRawMode(p=>!p);setOutlierMode(false);setPage(0);}}>
                <div style={T.cb(rawMode)}>{rawMode&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
                <span style={T.cl(rawMode)}>Raw score (no league weight)</span>
              </label>
              <label style={T.cr} onClick={()=>{setOutlierMode(p=>!p);setRawMode(false);setPage(0);}}>
                <div style={T.cb(outlierMode)}>{outlierMode&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
                <span style={T.cl(outlierMode)}>Outlier Search (z-score, within league)</span>
              </label>
              <label style={T.cr} onClick={()=>{setOnlyElite(p=>!p);setPage(0);}}>
                <div style={T.cb(onlyElite)}>{onlyElite&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
                <span style={T.cl(onlyElite)}>Elite in division only</span>
              </label>
              <div title={`Main score vs every player in the same league, position group and season with ${rankMinMins.toLocaleString()}+ minutes (Min Minutes) — not just the filtered list`}>
                <div style={{fontSize:9.5,color:'#94a3b8',marginBottom:4}}>League rank</div>
                <div style={{display:'flex',gap:3}}>
                  {[['all','All'],['top20','Top 20%'],['top10','Top 10%']].map(([v,l])=>(
                    <button key={v} data-rank-btn={v} onClick={()=>{setRankTier(v);setPage(0);}} style={{flex:1,padding:'3px 4px',borderRadius:5,border:`1px solid ${rankTier===v?'#3b7de8':'#1e2d45'}`,background:rankTier===v?'#0e2040':'transparent',color:rankTier===v?'#60a5fa':'#64748b',fontSize:10,fontWeight:600,cursor:'pointer'}}>{l}</button>
                  ))}
                </div>
              </div>
              <label style={T.cr} onClick={()=>{setVersatileOnly(p=>!p);setPage(0);}}>
                <div style={T.cb(versatileOnly)}>{versatileOnly&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
                <span style={T.cl(versatileOnly)}>Versatile (5+ positions played)</span>
              </label>
              <label style={T.cr} title="Outfield players with physical (Sofascore) data only — GKs and uncovered leagues drop out. Score becomes 90% normal score + 10% Athletic Grade." onClick={()=>{setPhysicalOn(p=>!p);setPage(0);}}>
                <div style={T.cb(physicalOn)}>{physicalOn&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
                <span style={T.cl(physicalOn)}>Physical (outfield, has data)</span>
              </label>
            </div>
          </div>

          {physicalOn&&(
            <div style={T.fg}>
              <span style={T.fl}>Physical filters</span>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                <div>
                  <div style={{fontSize:9.5,color:'#94a3b8',marginBottom:4}} title={benchmarkLabel({mode:physBenchmarkMode,customLeagues:physBenchmarkLeagues,allOutfield:physAllOutfield,roleKey:null,n:null,ownLeague:'player’s own league'})}>
                    Benchmark pool (Grade, metrics, sort/filters, 10% blend &amp; profile graph default)
                  </div>
                  <div style={{display:'flex',gap:3,flexWrap:'wrap'}}>
                    {BENCHMARK_MODES.map(({key:k,label:lbl})=>(
                      <button key={k} onClick={()=>{setPhysBenchmarkMode(k);setPhysPoolMode(k==='all'?'all':'own');if(k!=='custom') setPage(0);}} style={{flex:'1 0 30%',padding:'3px 4px',borderRadius:5,border:`1px solid ${physBenchmarkMode===k?'#3b7de8':'#1e2d45'}`,background:physBenchmarkMode===k?'#0e2040':'transparent',color:physBenchmarkMode===k?'#60a5fa':'#64748b',fontSize:10,fontWeight:600,cursor:'pointer'}}>{lbl}</button>
                    ))}
                  </div>
                  {physBenchmarkMode==='custom'&&(
                    <div style={{marginTop:5,maxHeight:140,overflowY:'auto',border:'1px solid #1e2d45',borderRadius:6,padding:6}}>
                      {[...ALL_LEAGUES].filter(lg=>!HIDDEN_LEAGUES.has(lg)&&!YOUTH_LEAGUES.has(lg)).sort((a,b)=>a.localeCompare(b)).map(lg=>(
                        <label key={lg} style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',marginBottom:3,fontSize:10.5,color:physBenchmarkLeagues.has(lg)?'#93c5fd':'#94a3b8'}}
                          onClick={()=>{setPhysBenchmarkLeagues(s=>{const n=new Set(s);n.has(lg)?n.delete(lg):n.add(lg);return n;});setPage(0);}}>
                          <div style={{width:11,height:11,borderRadius:2,border:`1px solid ${physBenchmarkLeagues.has(lg)?'#3b7de8':'#475569'}`,background:physBenchmarkLeagues.has(lg)?'#3b7de8':'transparent',flexShrink:0}}/>
                          <span style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{lg}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <div style={{fontSize:9.5,color:'#94a3b8',marginTop:8,marginBottom:4}}>Position scope</div>
                  <div style={{display:'flex',gap:3}}>
                    {[['false','Same position'],['true','All outfield']].map(([k,lbl])=>{
                      const v=k==='true';
                      return <button key={k} onClick={()=>{setPhysAllOutfield(v);setPage(0);}} style={{flex:1,padding:'3px 4px',borderRadius:5,border:`1px solid ${physAllOutfield===v?'#3b7de8':'#1e2d45'}`,background:physAllOutfield===v?'#0e2040':'transparent',color:physAllOutfield===v?'#60a5fa':'#64748b',fontSize:10,fontWeight:600,cursor:'pointer'}}>{lbl}</button>;
                    })}
                  </div>
                </div>
                <div>
                  <div style={{fontSize:9.5,color:'#94a3b8',marginBottom:4}}>Metric basis (columns, sort &amp; filters below)</div>
                  <div style={{display:'flex',gap:3}}>
                    {PHYSICAL_VALUE_MODES.map(m=>(
                      <button key={m.key} onClick={()=>setPhysMetricMode(m.key)} style={{flex:1,padding:'3px 4px',borderRadius:5,border:`1px solid ${physMetricMode===m.key?'#3b7de8':'#1e2d45'}`,background:physMetricMode===m.key?'#0e2040':'transparent',color:physMetricMode===m.key?'#60a5fa':'#64748b',fontSize:10,fontWeight:600,cursor:'pointer'}}>{m.label}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <div style={{fontSize:9.5,color:'#94a3b8',marginBottom:4}}>Athletic Grade (0-99)</div>
                  <div style={{display:'flex',gap:6,alignItems:'center'}}>
                    <input type="number" min={0} max={99} value={gradeFilter.min} onChange={e=>{setGradeFilter(g=>({...g,min:Number(e.target.value)}));setPinnedPhysCol('athleticGrade');setPage(0);}} style={{...T.sel,width:54}}/>
                    <span style={{color:'#64748b',fontSize:10}}>to</span>
                    <input type="number" min={0} max={99} value={gradeFilter.max} onChange={e=>{setGradeFilter(g=>({...g,max:Number(e.target.value)}));setPinnedPhysCol('athleticGrade');setPage(0);}} style={{...T.sel,width:54}}/>
                  </div>
                  <label style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',marginTop:6}} onClick={()=>{setGradeFilter(g=>({...g,orTopSpeed:!g.orTopSpeed}));setPage(0);}}>
                    <div style={{width:12,height:12,borderRadius:2,border:`1px solid ${gradeFilter.orTopSpeed?'#3b7de8':'#475569'}`,background:gradeFilter.orTopSpeed?'#3b7de8':'transparent',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      {gradeFilter.orTopSpeed&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}
                    </div>
                    <span style={{fontSize:10.5,color:gradeFilter.orTopSpeed?'#93c5fd':'#94a3b8'}}>or Top speed in top</span>
                    <input type="number" min={1} max={100} value={gradeFilter.topSpeedPct} onClick={e=>e.stopPropagation()} onChange={e=>setGradeFilter(g=>({...g,topSpeedPct:Number(e.target.value)}))} style={{...T.sel,width:44,padding:'2px 4px'}}/>
                    <span style={{fontSize:10.5,color:gradeFilter.orTopSpeed?'#93c5fd':'#94a3b8'}}>%</span>
                  </label>
                  {gradeFilter.orTopSpeed&&gradeFilter.min>0&&(
                    <div style={{fontSize:9.5,color:'#60a5fa',marginTop:4,lineHeight:1.4}}>
                      Passes if Grade ≥ {gradeFilter.min} OR Top speed in the top {gradeFilter.topSpeedPct}% ({benchmarkLabel({mode:physBenchmarkMode,customLeagues:physBenchmarkLeagues,allOutfield:physAllOutfield,roleKey:null,n:null,ownLeague:'own league'}).replace(/^vs /,'')})
                    </div>
                  )}
                </div>
                {physicalFilters.map((pf,i)=>(
                  <div key={i} style={{border:'1px solid #1e2d45',borderRadius:6,padding:6}}>
                    <div style={{display:'flex',gap:4,marginBottom:5}}>
                      <select style={{...T.sel,flex:1,fontSize:10}} value={pf.key} onChange={e=>{setPhysicalFilters(fs=>fs.map((f,j)=>j===i?{...f,key:e.target.value}:f));if(e.target.value) setPinnedPhysCol('phys:'+e.target.value);}}>
                        <option value="">Pick a metric…</option>
                        {PHYSICAL_METRICS.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}
                      </select>
                      <button onClick={()=>setPhysicalFilters(fs=>fs.filter((_,j)=>j!==i))} style={{background:'none',border:'1px solid #1e2d45',borderRadius:5,color:'#f87171',fontSize:11,padding:'0 8px',cursor:'pointer'}}>✕</button>
                    </div>
                    <div style={{display:'flex',gap:4,alignItems:'center'}}>
                      <input type="number" value={pf.min} onChange={e=>{setPhysicalFilters(fs=>fs.map((f,j)=>j===i?{...f,min:Number(e.target.value)}:f));setPage(0);}} style={{...T.sel,width:60}}/>
                      <span style={{color:'#64748b',fontSize:10}}>to</span>
                      <input type="number" value={pf.max} onChange={e=>{setPhysicalFilters(fs=>fs.map((f,j)=>j===i?{...f,max:Number(e.target.value)}:f));setPage(0);}} style={{...T.sel,width:60}}/>
                    </div>
                  </div>
                ))}
                <button onClick={()=>setPhysicalFilters(fs=>[...fs,{key:'',min:0,max:100}])} style={{padding:'4px 8px',borderRadius:5,border:'1px solid #1e2d45',background:'transparent',color:'#60a5fa',fontSize:10.5,fontWeight:600,cursor:'pointer'}}>+ Add physical metric filter</button>
              </div>
            </div>
          )}

          {/* Team context: Team Context card scores of the season's club, as percentiles */}
          <div style={T.fg} data-tc-filter>
            <style>{TC_CSS}</style>
            <label style={T.cr} data-tc-toggle onClick={()=>{setTcOn(v=>!v);setPage(0);}}>
              <div style={T.cb(tcOn)}>{tcOn&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
              <span style={{...T.cl(tcOn),fontWeight:600}}>Team context</span>
              {tcActive&&<span data-tc-removed style={{marginLeft:'auto',fontSize:9.5,color:'#fbbf24'}}>−{tcRemoved.toLocaleString()} players</span>}
            </label>
            {tcOn&&(
              <div style={{marginTop:7,display:'flex',flexDirection:'column',gap:7}}>
                <div style={{display:'flex',gap:3}}>
                  {[['league','Within own league'],['all','All teams']].map(([v,l])=>(
                    <button key={v} data-tc-pool={v} onClick={()=>{setTcPool(v);setPage(0);}} style={{flex:1,padding:'3px 4px',borderRadius:5,border:`1px solid ${tcPool===v?'#3b7de8':'#1e2d45'}`,background:tcPool===v?'#0e2040':'transparent',color:tcPool===v?'#60a5fa':'#64748b',fontSize:10,fontWeight:600,cursor:'pointer'}}>{l}</button>
                  ))}
                </div>
                {tcFilters.map((f,i)=>(
                  <div key={f.cat} data-tc-cat={f.cat}>
                    <div style={{display:'flex',alignItems:'center',gap:5,marginBottom:1}}>
                      <label style={T.cr} aria-label={`Team context ${f.cat}`} onClick={()=>setTcFilter(i,{on:!f.on})}>
                        <div style={T.cb(f.on)}>{f.on&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
                        <span style={T.cl(f.on)}>{f.cat}</span>
                      </label>
                      <span style={{marginLeft:'auto',fontSize:9.5,color:f.on?'#60a5fa':'#475569',fontVariantNumeric:'tabular-nums'}}>{f.min}–{f.max} · {tcRangeText(f.min,f.max)}</span>
                    </div>
                    <TcRange cat={f.cat} min={f.min} max={f.max} on={f.on} onChange={(mn,mx)=>setTcFilter(i,{min:mn,max:mx,on:true})}/>
                  </div>
                ))}
                <div style={{fontSize:9,color:'#475569',lineHeight:1.45}}>
                  Percentile of the club's Team Context score ({tcPool==='league'?'vs teams in its league that season':'vs all teams that season'}). Club = the one he played for in the season shown{seasonFilter==='all'?' (current club with All seasons)':''}. Ticked rows must all hold.
                </div>
              </div>
            )}
          </div>

          <div style={T.dv}/>

          {/* LEAGUE PRESETS */}
          <div style={T.fg}>
            <span style={T.fl}>League Presets</span>
            <div style={{display:'flex',flexWrap:'wrap',gap:4,marginTop:4}}>
              {Object.keys(PRESET_LEAGUES).map(p=>(
                <button key={p} onClick={()=>{
                  const isActive=activePreset===p;
                  setActivePreset(isActive?'':'');
                  setActivePresetLeagues(isActive?null:[...PRESET_LEAGUES[p]]);
                  if(!isActive){setActiveBands(new Set());setActiveRegions(new Set());}
                  setPage(0);
                }} style={{padding:'3px 7px',borderRadius:5,border:`1px solid ${activePreset===p?'#3b7de8':'#1e2d45'}`,background:activePreset===p?'#0e2040':'transparent',color:activePreset===p?'#60a5fa':'#64748b',fontSize:9.5,fontWeight:activePreset===p?700:400,cursor:'pointer'}}>{p}</button>
              ))}
            </div>
          </div>

          {/* LEAGUE BANDS */}
          <div style={T.fg}>
            <span style={T.fl}>League Bands</span>
            <div style={{display:'flex',flexWrap:'wrap',gap:4,marginTop:4}}>
              {[1,2,3,4,5,6].map(b=>(
                <button key={b} onClick={()=>{
                  setActiveBands(prev=>{const n=new Set(prev);n.has(b)?n.delete(b):n.add(b);return n;});
                  setActivePresetLeagues(null);setActivePreset('');setPage(0);
                }} style={{padding:'3px 7px',borderRadius:5,border:`1px solid ${activeBands.has(b)?'#3b7de8':'#1e2d45'}`,background:activeBands.has(b)?'#0e2040':'transparent',color:activeBands.has(b)?'#60a5fa':'#64748b',fontSize:9.5,fontWeight:activeBands.has(b)?700:400,cursor:'pointer'}}>Band {b}</button>
              ))}
            </div>
          </div>

          {/* LEAGUE REGIONS */}
          <div style={T.fg}>
            <span style={T.fl}>Regions</span>
            <div style={{display:'flex',flexWrap:'wrap',gap:4,marginTop:4}}>
              {['Europe','South America','North America','Africa','Asia'].map(r=>(
                <button key={r} onClick={()=>{
                  setActiveRegions(prev=>{const n=new Set(prev);n.has(r)?n.delete(r):n.add(r);return n;});
                  setActivePresetLeagues(null);setActivePreset('');setPage(0);
                }} style={{padding:'3px 7px',borderRadius:5,border:`1px solid ${activeRegions.has(r)?'#3b7de8':'#1e2d45'}`,background:activeRegions.has(r)?'#0e2040':'transparent',color:activeRegions.has(r)?'#60a5fa':'#64748b',fontSize:9.5,fontWeight:activeRegions.has(r)?700:400,cursor:'pointer'}}>{r}</button>
              ))}
            </div>
          </div>

          {/* LEAGUE LIST */}
          <div style={T.fg}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:5}}>
              <span style={T.fl}>Leagues <span style={{color:'#4a5a78',fontSize:9}}>({leagues.size} active)</span></span>
              <div style={{display:'flex',gap:4}}>
                <button onClick={()=>{setActivePresetLeagues(null);setActivePreset('');setActiveBands(new Set());setActiveRegions(new Set());setShowHidden(false);setShowYouth(false);setPage(0);}} style={{fontSize:9,padding:'2px 6px',borderRadius:3,border:'1px solid #1e3d7a',background:'#0e2040',color:'#93c5fd',cursor:'pointer',fontWeight:700}}>Default</button>
                <button onClick={()=>{setActivePresetLeagues([...ALL_LEAGUES]);setActivePreset('');setActiveBands(new Set());setActiveRegions(new Set());setPage(0);}} style={{fontSize:9,padding:'2px 6px',borderRadius:3,border:'1px solid #1e3d7a',background:'#0e2040',color:'#93c5fd',cursor:'pointer',fontWeight:700}}>All</button>
                <button onClick={()=>{setActivePresetLeagues([]);setActivePreset('');setActiveBands(new Set());setActiveRegions(new Set());setPage(0);}} style={{fontSize:9,padding:'2px 6px',borderRadius:3,border:'1px solid #1e2d45',background:'#0d1220',color:'#94a3b8',cursor:'pointer',fontWeight:700}}>None</button>
              </div>
            </div>
            {/* Hidden / Youth toggles */}
            <div style={{display:'flex',gap:8,marginBottom:6}}>
              {[['Show Hidden',showHidden,setShowHidden,HIDDEN_LEAGUES],['Show Youth',showYouth,setShowYouth,YOUTH_LEAGUES]].map(([label,on,setOn,cat])=>(
                <label key={label} style={{display:'flex',alignItems:'center',gap:5,cursor:'pointer'}} onClick={()=>{
                  // reveal only: the category's leagues appear UNticked; switching it off unticks them
                  setOn(!on);
                  setActivePresetLeagues([...leagues].filter(l=>!cat.has(l)));
                  setActiveBands(new Set());setActiveRegions(new Set());setActivePreset('');setPage(0);
                }}>
                  <div style={T.cb(on)}>{on&&<span style={{color:'#fff',fontSize:8}}>✓</span>}</div>
                  <span style={{fontSize:9.5,color:on?'#e2e8f4':'#94a3b8'}}>{label}</span>
                </label>
              ))}
            </div>
            {/* League Strength Range */}
            <div style={{marginBottom:8}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:4}}>
                <span style={{fontSize:10,color:'#64748b'}}>League Strength: <strong style={{color:'#60a5fa'}}>{lsMin}–{lsMax}</strong></span>
                {(lsMin>0||lsMax<101)&&<button onClick={()=>{setLsMin(0);setLsMax(101);setPage(0);}} style={{fontSize:8,padding:'1px 5px',borderRadius:3,border:'1px solid #1e2d45',background:'transparent',color:'#64748b',cursor:'pointer'}}>Reset</button>}
              </div>
              <div style={{display:'flex',alignItems:'center',gap:6}}>
                <input type="number" min={0} max={lsMax-1} value={lsMin} onChange={e=>{setLsMin(Number(e.target.value));setPage(0);}}
                  style={{width:40,background:'#07090f',border:'1px solid #1e2d45',borderRadius:4,color:'#60a5fa',padding:'3px 5px',fontSize:11,fontWeight:700,textAlign:'center',outline:'none'}}/>
                <input type="range" min={0} max={101} step={1} value={lsMin} onChange={e=>{setLsMin(Number(e.target.value));setPage(0);}} style={{flex:1,accentColor:'#3b7de8'}}/>
                <input type="range" min={0} max={101} step={1} value={lsMax} onChange={e=>{setLsMax(Number(e.target.value));setPage(0);}} style={{flex:1,accentColor:'#3b7de8'}}/>
                <input type="number" min={lsMin+1} max={101} value={lsMax} onChange={e=>{setLsMax(Number(e.target.value));setPage(0);}}
                  style={{width:40,background:'#07090f',border:'1px solid #1e2d45',borderRadius:4,color:'#60a5fa',padding:'3px 5px',fontSize:11,fontWeight:700,textAlign:'center',outline:'none'}}/>
              </div>
            </div>
            <div style={{...T.cg,maxHeight:200,overflowY:'auto'}}>
              {(()=>{
                const toggle=lg=>{
                  const current=new Set(leagues);
                  current.has(lg)?current.delete(lg):current.add(lg);
                  setActivePresetLeagues([...current]);
                  setActiveBands(new Set());setActiveRegions(new Set());setActivePreset('');setPage(0);
                };
                const setGroup=(cat,on)=>{
                  const current=new Set(leagues);
                  [...cat].forEach(l=>on?current.add(l):current.delete(l));
                  setActivePresetLeagues([...current]);
                  setActiveBands(new Set());setActiveRegions(new Set());setActivePreset('');setPage(0);
                };
                const row=lg=>(
                  <label key={lg} style={T.cr} onClick={()=>toggle(lg)}>
                    <div style={T.cb(leagues.has(lg))}>{leagues.has(lg)&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
                    <span style={T.cl(leagues.has(lg))}>{lg}</span>
                  </label>
                );
                const group=(title,cat)=>(
                  <div key={title} data-league-group={title} style={{marginTop:6,paddingTop:5,borderTop:'1px solid #1e2d45'}}>
                    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:3}}>
                      <span style={{fontSize:9,fontWeight:700,color:'#64748b',textTransform:'uppercase',letterSpacing:'0.06em'}}>{title}</span>
                      <span style={{display:'flex',gap:4}}>
                        <button onClick={()=>setGroup(cat,true)} style={{fontSize:8.5,padding:'1px 5px',borderRadius:3,border:'1px solid #1e2d45',background:'transparent',color:'#94a3b8',cursor:'pointer'}}>All</button>
                        <button onClick={()=>setGroup(cat,false)} style={{fontSize:8.5,padding:'1px 5px',borderRadius:3,border:'1px solid #1e2d45',background:'transparent',color:'#94a3b8',cursor:'pointer'}}>None</button>
                      </span>
                    </div>
                    {[...cat].sort((a,b)=>a.localeCompare(b)).map(row)}
                  </div>
                );
                return <>
                  {[...ALL_LEAGUES].filter(lg=>!HIDDEN_LEAGUES.has(lg)&&!YOUTH_LEAGUES.has(lg)).sort((a,b)=>a.localeCompare(b)).map(row)}
                  {showHidden&&group('Hidden',HIDDEN_LEAGUES)}
                  {showYouth&&group('Youth',YOUTH_LEAGUES)}
                </>;
              })()}
            </div>
            {/* With a season selected the league filter means "in these leagues THAT
                season"; this adds "and still in one of them now". */}
            {seasonFilter!=='all'&&(
              <label style={{...T.cr,marginTop:6}} onClick={()=>{setCurrentLeagueOnly(p=>!p);setPage(0);}}>
                <div style={T.cb(currentLeagueOnly)}>{currentLeagueOnly&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
                <span style={T.cl(currentLeagueOnly)}>Current league only (in these leagues in {seasonFilter} and now)</span>
              </label>
            )}
          </div>

          <div style={T.dv}/>

          <div style={T.fg}>
            <span style={T.fl}>Age</span>
            <div style={T.rr}>
              <input style={T.ri} type="number" min={14} max={50} value={ageMin} onChange={e=>{setAgeMin(Number(e.target.value));setPage(0);}}/>
              <span style={T.rs}>–</span>
              <input style={T.ri} type="number" min={14} max={50} value={ageMax} onChange={e=>{setAgeMax(Number(e.target.value));setPage(0);}}/>
            </div>
          </div>
          <div style={T.fg}>
            <span style={T.fl}>Min Minutes Played</span>
            <div style={{display:'flex',flexWrap:'wrap',gap:4,marginTop:4}}>
              {[0,200,300,500,750,900,1000,1500].map(v=>(
                <button key={v} onClick={()=>{setMinMins(v);setPage(0);}}
                  style={{padding:'3px 8px',borderRadius:10,border:`1px solid ${minMins===v?'#3b7de8':'#1e2d45'}`,background:minMins===v?'#0e2040':'transparent',color:minMins===v?'#60a5fa':'#64748b',fontSize:9.5,fontWeight:minMins===v?700:400,cursor:'pointer'}}>
                  {v===0?'Any':`${v}+`}
                </button>
              ))}
            </div>
          </div>
          <div style={T.fg}>
            <label style={T.cr} onClick={()=>{setShowCareerMinsFilter(p=>!p);setPage(0);}}>
              <div style={T.cb(showCareerMinsFilter)}>{showCareerMinsFilter&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
              <span style={T.cl(showCareerMinsFilter)}>Career Minimum Minutes</span>
            </label>
            {showCareerMinsFilter&&<div style={{marginTop:6}}>
              <span style={{fontSize:9,color:'#94a3b8',display:'block',marginBottom:4}}>Career total: <strong style={{color:'#60a5fa'}}>{careerMinMins.toLocaleString()}+</strong> mins</span>
              <input type="range" style={T.sl} min={500} max={20000} step={500} value={careerMinMins} onChange={e=>{setCareerMinMins(Number(e.target.value));setPage(0);}}/>
              <span style={{fontSize:8.5,color:'#64748b',display:'block',marginTop:3}}>Summed across every season on record</span>
            </div>}
          </div>
          <div style={T.fg}>
            <span style={T.fl}>Preferred Foot</span>
            <select style={T.sel} value={foot} onChange={e=>{setFoot(e.target.value);setPage(0);}}>
              {['Any','left','right','both'].map(f=><option key={f}>{f}</option>)}
            </select>
          </div>
          <div style={T.fg}>
            <span style={T.fl}>Height</span>
            <div style={T.rr}>
              <select style={{...T.sel,flex:1,width:0}} value={heightMin} onChange={e=>{setHeightMin(Number(e.target.value));setPage(0);}}>
                {HEIGHT_OPTIONS.map(o=><option key={o.cm} value={o.cm}>{o.label}</option>)}
              </select>
              <span style={T.rs}>–</span>
              <select style={{...T.sel,flex:1,width:0}} value={heightMax} onChange={e=>{setHeightMax(Number(e.target.value));setPage(0);}}>
                {HEIGHT_OPTIONS.map(o=><option key={o.cm} value={o.cm}>{o.label}</option>)}
              </select>
            </div>
          </div>
          <div style={T.fg}>
            <span style={T.fl}>Min Score: <strong style={{color:'#60a5fa'}}>{minScore}</strong></span>
            <input type="range" style={T.sl} min={0} max={85} step={1} value={minScore} onChange={e=>{setMinScore(Number(e.target.value));setPage(0);}}/>
            {outlierMode&&(
              <div style={{marginTop:6}}>
                <div style={{fontSize:9,color:'#64748b',marginBottom:3}}>Min score uses</div>
                <div style={{display:'flex',gap:3}}>
                  {[['z','Z-score'],['career','Career score']].map(([v,l])=>(
                    <button key={v} data-min-score-basis={v} onClick={()=>{setMinScoreBasis(v);setPage(0);}} style={{flex:1,padding:'3px 4px',borderRadius:5,border:`1px solid ${minScoreBasis===v?'#3b7de8':'#1e2d45'}`,background:minScoreBasis===v?'#0e2040':'transparent',color:minScoreBasis===v?'#60a5fa':'#64748b',fontSize:10,fontWeight:600,cursor:'pointer'}}>{l}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div style={T.fg}>
            <span style={T.fl}>Min Potential: <strong style={{color:'#60a5fa'}}>{potentialMin<=40?'Any':potentialMin}</strong></span>
            <input type="range" style={T.sl} min={40} max={90} step={1} value={potentialMin} onChange={e=>{setPotentialMin(Number(e.target.value));setPage(0);}}/>
          </div>
          <div style={T.fg}>
            <span style={T.fl}>Played in</span>
            {[
              ['Any', new Set()],
              [CURRENT_SEASON, new Set([CURRENT_SEASON])],
              [PREV_SEASON, new Set([PREV_SEASON])],
              ['Either', new Set([CURRENT_SEASON,PREV_SEASON])],
            ].map(([label,set])=>{
              const on=playedSeasons.size===set.size&&[...set].every(s=>playedSeasons.has(s));
              return (
                <label key={label} style={T.cr} onClick={()=>{setPlayedSeasons(set);setPage(0);}}>
                  <div style={T.cb(on)}>{on&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
                  <span style={T.cl(on)}>{label}</span>
                </label>
              );
            })}
          </div>
          <div style={T.fg}>
            <label style={T.cr} onClick={()=>{setEscOnly(p=>!p);setPage(0);}}>
              <div style={T.cb(escOnly)}>{escOnly&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
              <span style={T.cl(escOnly)}>ESC eligible only</span>
            </label>
            <div style={{marginTop:6}}>
              <div style={{fontSize:10,color:'#94a3b8',marginBottom:3}}>MIN GBE POINTS</div>
              <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
                {[0,5,10,15,20,25].map(v=>(
                  <span key={v} onClick={()=>{setGbeMin(v);setPage(0);}} style={{padding:'2px 7px',borderRadius:4,fontSize:10,cursor:'pointer',background:gbeMin===v?'#3b82f6':'#1e293b',color:gbeMin===v?'#fff':'#94a3b8',border:`1px solid ${gbeMin===v?'#3b82f6':'#334155'}`}}>{v===0?'Any':v+'+'}</span>
                ))}
              </div>
            </div>
            <div style={{marginTop:6}}>
              <div style={{fontSize:10,color:'#94a3b8',marginBottom:3}}>NATIONALITY</div>
              <input value={natFilter} onChange={e=>{setNatFilter(e.target.value);setPage(0);}} placeholder="e.g. France, Brazil" style={{width:'100%',background:'#1e293b',border:'1px solid #334155',borderRadius:4,padding:'4px 7px',fontSize:10,color:'#e2e8f4',outline:'none'}}/>
            </div>
            <label style={T.cr} onClick={()=>{setNotPlayingOnly(p=>!p);setPage(0);}}>
              <div style={T.cb(notPlayingOnly)}>{notPlayingOnly&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
              <span style={T.cl(notPlayingOnly)}>Not Playing (mins ↓60%+)</span>
            </label>
            <label style={T.cr} onClick={()=>{setShowShortlist(p=>!p);setPage(0);}}>
              <div style={T.cb(showShortlist)}>{showShortlist&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
              <span style={T.cl(showShortlist)}>★ Shortlist ({shortlist.length})</span>
            </label>
            <div style={{display:'flex',gap:6,marginTop:6}}>
              <button onClick={exportShortlist} title="Download a backup of your shortlist" style={{padding:'3px 8px',borderRadius:6,border:'1px solid #1e2d45',background:'transparent',color:'#64748b',fontSize:9.5,cursor:'pointer'}}>📥 Export</button>
              <button onClick={()=>shortlistFileInputRef.current&&shortlistFileInputRef.current.click()} title="Restore shortlist from a backup file" style={{padding:'3px 8px',borderRadius:6,border:'1px solid #1e2d45',background:'transparent',color:'#64748b',fontSize:9.5,cursor:'pointer'}}>📤 Import</button>
              <input ref={shortlistFileInputRef} type="file" accept="application/json" style={{display:'none'}} onChange={e=>{importShortlistFile(e.target.files[0]);e.target.value='';}}/>
            </div>
            {showShortlist&&(
              <div style={{marginTop:8,paddingTop:8,borderTop:'1px solid #1e2d45'}}>
                <label style={T.cr} onClick={()=>{setDomesticOnly(p=>!p);setPage(0);}}>
                  <div style={T.cb(domesticOnly)}>{domesticOnly&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
                  <span style={T.cl(domesticOnly)}>Domestic</span>
                </label>
                <label style={T.cr} onClick={()=>{setInternationalOnly(p=>!p);setPage(0);}}>
                  <div style={T.cb(internationalOnly)}>{internationalOnly&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
                  <span style={T.cl(internationalOnly)}>International</span>
                </label>
                <div style={{fontSize:10,color:'#94a3b8',marginTop:6,marginBottom:3}}>TIER (by score & xValue — select multiple)</div>
                <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
                  {[['PL','72+ score'],['Champ','64–72 score'],['L1','u64 score, u£2m xValue'],['L2','u59 score, u£900k xValue']].map(([key,label])=>{
                    const active=tierFilters.has(key);
                    return (
                      <button key={key} title={label} onClick={()=>{
                        setTierFilters(prev=>{const next=new Set(prev);active?next.delete(key):next.add(key);return next;});
                        setPage(0);
                      }} style={{padding:'3px 8px',borderRadius:10,border:`1px solid ${active?'#3b7de8':'#1e2d45'}`,background:active?'#0e2040':'transparent',color:active?'#60a5fa':'#64748b',fontSize:9.5,fontWeight:active?700:400,cursor:'pointer'}}>
                        {key}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div style={{fontSize:9,color:'#475569',marginTop:2,lineHeight:1.4}}>Home nations · Continental/Intl history · Youth league · 5+ games Band 1-5 (24-25/25-26)</div>
          </div>
          <div style={T.fg}>
            <span style={T.fl}>Min Seasons: <strong style={{color:'#60a5fa'}}>{minSeas}</strong></span>
            <input type="range" style={T.sl} min={1} max={8} step={1} value={minSeas} onChange={e=>{setMinSeas(Number(e.target.value));setPage(0);}}/>
          </div>

          {/* xValue filters */}
          <div style={T.fg}>
            <span style={T.fl}>xValue Gap Filter</span>
            <select style={T.sel} value={xValueFilter} onChange={e=>{setXValueFilter(e.target.value);setPage(0);}}>
              <option value="">All players</option>
              <option value="undervalued">Undervalued (xVal &gt; MV 20%+)</option>
              <option value="gems">Hidden Gems (xVal &gt; MV 50%+)</option>
              <option value="overvalued">Overvalued (MV &gt; xVal 20%+)</option>
            </select>
          </div>
          <div style={T.fg}>
            <label style={T.cr} onClick={()=>{setShowXValueFilter(p=>!p);setPage(0);}}>
              <div style={T.cb(showXValueFilter)}>{showXValueFilter&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
              <span style={T.cl(showXValueFilter)}>Filter by xValue range</span>
            </label>
            {showXValueFilter&&(
              <div style={{marginTop:6}}>
                <div style={{display:'flex',alignItems:'center',gap:6,marginTop:4}}>
                  <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
                    <span style={{fontSize:8,color:'#64748b',textTransform:'uppercase',letterSpacing:'0.08em'}}>Min £m</span>
                    <input type="number" min={0} max={xValueMax-1} step={0.5} value={xValueMin}
                      onChange={e=>{setXValueMin(Number(e.target.value));setPage(0);}}
                      style={{width:52,background:'#07090f',border:'1px solid #3b7de8',borderRadius:5,color:'#60a5fa',padding:'4px 6px',fontSize:12,fontWeight:700,textAlign:'center',outline:'none'}}/>
                  </div>
                  <div style={{flex:1,height:2,background:'#3b7de8',borderRadius:2,marginTop:10}}/>
                  <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
                    <span style={{fontSize:8,color:'#64748b',textTransform:'uppercase',letterSpacing:'0.08em'}}>Max £m</span>
                    <input type="number" min={xValueMin+1} max={200} step={0.5} value={xValueMax}
                      onChange={e=>{setXValueMax(Number(e.target.value));setPage(0);}}
                      style={{width:52,background:'#07090f',border:'1px solid #3b7de8',borderRadius:5,color:'#60a5fa',padding:'4px 6px',fontSize:12,fontWeight:700,textAlign:'center',outline:'none'}}/>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Metric filters */}
          <div style={T.fg}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:6}}>
              <span style={T.fl}>Metric Filters ({metricFilters.length}/10)</span>
              {metricFilters.length<10&&<button onClick={addMetricFilter} style={{fontSize:9,padding:'2px 8px',borderRadius:3,border:'1px solid #1e3d7a',background:'#0e2040',color:'#93c5fd',cursor:'pointer',fontWeight:700}}>+ Add</button>}
            </div>
            {metricFilters.map((mf,i)=>(
              <MetricFilterRow key={i} filter={mf}
                onChange={v=>{setMetricFilters(f=>{const n=[...f];n[i]=v;return n;});setPage(0);}}
                onRemove={()=>{setMetricFilters(f=>f.filter((_,j)=>j!==i));setPage(0);}}/>
            ))}
          </div>

          <div style={T.fg}>
            <label style={T.cr} onClick={()=>{setShowMvFilter(p=>!p);setPage(0);}}>
              <div style={T.cb(showMvFilter)}>{showMvFilter&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
              <span style={T.cl(showMvFilter)}>Filter by Market Value</span>
            </label>
            {showMvFilter&&<div style={{marginTop:6}}><span style={{fontSize:9,color:'#94a3b8',display:'block',marginBottom:4}}>Max: <strong style={{color:'#60a5fa'}}>£{mvMax}m</strong></span><input type="range" style={T.sl} min={0} max={50} step={0.5} value={mvMax} onChange={e=>{setMvMax(Number(e.target.value));setPage(0);}}/></div>}
          </div>
          <div style={T.fg}>
            <label style={T.cr} onClick={()=>{setShowContractFilter(p=>!p);setPage(0);}}>
              <div style={T.cb(showContractFilter)}>{showContractFilter&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}</div>
              <span style={T.cl(showContractFilter)}>Filter by Contract</span>
            </label>
            {showContractFilter&&<div style={{marginTop:6}}><span style={{fontSize:9,color:'#94a3b8',display:'block',marginBottom:4}}>Expires before: <strong style={{color:'#60a5fa'}}>{contractBefore}</strong></span><input type="range" style={T.sl} min={2025} max={2030} step={1} value={contractBefore} onChange={e=>{setContractBefore(Number(e.target.value));setPage(0);}}/></div>}
          </div>

          <div style={{display:'flex',gap:6}}>
            <button style={T.rb} onClick={reset}>Reset all filters</button>
            <button style={{...T.rb,...(mainView==='scatter'?{border:'1px solid #3b7de8',background:'#0e2040',color:'#93c5fd'}:{})}}
              onClick={()=>{setMainView(v=>v==='scatter'?'table':'scatter');if(isMobile)setFiltersOpen(false);}}>
              {mainView==='scatter'?'☰ Table view':'Scatter chart'}
            </button>
          </div>
        </aside>
        )}
        {isMobile&&!filtersOpen&&(
          <button style={T.fab} onClick={()=>setFiltersOpen(true)}>&#9776; Filters</button>
        )}

        <main style={T.main}>
          <div style={isMobile?T.statsBarMobile:T.statsBar}>
            <div style={T.si}><div style={T.sv}>{stats.count.toLocaleString()}</div><div style={T.sl2}>Found</div></div>
            <div style={T.sdv}/>
            <div style={T.si}><div style={T.sv}>{stats.avg.toFixed(1)}</div><div style={T.sl2}>Avg Score</div></div>
            <div style={T.sdv}/>
            <div style={T.si}><div style={T.sv}>{stats.avgAge.toFixed(1)}</div><div style={T.sl2}>Avg Age</div></div>
            {!isMobile&&<div style={T.sdv}/>}
            {!isMobile&&<div style={T.si}><div style={T.sv}>{stats.elite}</div><div style={T.sl2}>Score 80+</div></div>}
            <div style={isMobile?{display:'none'}:{marginLeft:'auto',display:'flex',gap:3,flexWrap:'wrap',alignItems:'center'}}>
              <div style={{position:'relative'}}>
                <button onClick={()=>setShowColPicker(p=>!p)} style={{padding:'4px 9px',borderRadius:4,border:'1px solid #1e2d45',background:showColPicker?'#0e2040':'transparent',color:'#94a3b8',fontSize:10,fontWeight:600,cursor:'pointer'}}>⊞ Columns</button>
                {showColPicker&&(
                  <div style={{position:'absolute',right:0,top:30,background:'#0d1220',border:'1px solid #1e2d45',borderRadius:8,padding:'10px',zIndex:50,minWidth:160,boxShadow:'0 4px 20px rgba(0,0,0,.5)'}}>
                    <div style={{fontSize:9,color:'#94a3b8',fontWeight:700,letterSpacing:'0.1em',textTransform:'uppercase',marginBottom:8}}>Show / Hide Columns</div>
                    {[['marketValue','Mkt Val'],['xValue','xValue'],['xValueGapPct','Value Gap'],['peakScore','Peak'],['seasons','Seasons'],['potentialScore','Potential'],['contract','Contract'],...(physicalOn?[['athleticGrade','Grade'],...PHYSICAL_METRICS.map(m=>['phys:'+m.key,m.short])]:[])].map(([col,label])=>(
                      <label key={col} style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',marginBottom:5}} onClick={()=>setHiddenCols(p=>{const n=new Set(p);n.has(col)?n.delete(col):n.add(col);return n;})}>
                        <div style={{width:12,height:12,borderRadius:2,border:`1px solid ${!hiddenCols.has(col)?'#3b7de8':'#475569'}`,background:!hiddenCols.has(col)?'#3b7de8':'transparent',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                          {!hiddenCols.has(col)&&<span style={{color:'#fff',fontSize:8,lineHeight:1}}>✓</span>}
                        </div>
                        <span style={{fontSize:11,color:!hiddenCols.has(col)?'#e2e8f4':'#94a3b8'}}>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {['careerScore','potentialScore','peakScore','xValue','xValueGapPct','age',...(scoreMode!=='complete'||roleFilter?['roleScore']:[]),...(physicalOn?['athleticGrade',...PHYSICAL_METRICS.map(m=>'phys:'+m.key)]:[])].map(col=>(
                <button key={col} onClick={()=>onSort(col)} style={{padding:'4px 9px',borderRadius:4,border:`1px solid ${sort.col===col?'#3b7de8':'#1e2d45'}`,background:sort.col===col?'#0e2040':'transparent',color:sort.col===col?'#93c5fd':'#94a3b8',fontSize:10,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}}>
                  {col==='careerScore'?'Career':col==='potentialScore'?'Potential':col==='peakScore'?'Peak':col==='xValue'?'xValue':col==='xValueGapPct'?'Value Gap':col==='age'?'Age':col==='roleScore'?'Role':physColLabel(col)}{sort.col===col?(sort.asc?' ↑':' ↓'):''}
                </button>
              ))}
            </div>
          </div>

          {isMobile&&(
            <div style={T.sortRowMobile}>
              {['careerScore','potentialScore','peakScore','xValue','xValueGapPct','age',...(scoreMode!=='complete'||roleFilter?['roleScore']:[]),...(physicalOn?['athleticGrade',...PHYSICAL_METRICS.map(m=>'phys:'+m.key)]:[])].map(col=>(
                <button key={col} onClick={()=>onSort(col)} style={{flexShrink:0,padding:'7px 11px',borderRadius:5,border:`1px solid ${sort.col===col?'#3b7de8':'#1e2d45'}`,background:sort.col===col?'#0e2040':'transparent',color:sort.col===col?'#93c5fd':'#94a3b8',fontSize:10,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}}>
                  {col==='careerScore'?'Career':col==='potentialScore'?'Potential':col==='peakScore'?'Peak':col==='xValue'?'xValue':col==='xValueGapPct'?'Value Gap':col==='age'?'Age':col==='roleScore'?'Role':physColLabel(col)}{sort.col===col?(sort.asc?' \u2191':' \u2193'):''}
                </button>
              ))}
            </div>
          )}

          {mainView==='scatter'?(
            <ScatterChart players={sorted} allPlayers={all} getDisplayScore={getDisplayScore} seasonFilter={seasonFilter} scoreMode={scoreMode}
              rawMode={rawMode} outlierMode={outlierMode} roleKey={rk} leagues={leagues} onSelect={setSel} onClose={()=>setMainView('table')}
              contextLabel={`${pos==='All'?'All positions':pos}${seasonFilter!=='all'?' · '+seasonFilter:''}`} physicalData={physicalData}/>
          ):(<>
          <div style={isMobile?T.listMobile:T.tw}>
            {sorted.length===0
              ?<div style={T.es}><div style={{fontSize:26}}>⚽</div><div style={{fontSize:12,color:'#94a3b8'}}>{youthActive?'Youth league players not in current data — will appear after next pipeline rebuild'
                :belowMinScore>0?`${belowMinScore.toLocaleString()} player${belowMinScore===1?'':'s'} match but score below Min Score ${minScore} — lower Min Score to see them`
                :'No players match filters'}</div></div>
              :isMobile?(
                /* A 17-column table cannot be read on a phone and horizontal scrolling
                   hides exactly the columns that matter, so the rows become cards. Same
                   data, same click-through to PlayerCard, same shortlist toggle. */
                pageData.map((p,i)=>{
                  const rcs=(outlierMode?p.zRoles:p.roleCareerScores)||{};
                  const bestEntry=Object.entries(rcs).sort((a,b)=>b[1]-a[1])[0];
                  const bestRole=bestEntry?bestEntry[0]:'—';
                  const ds=getDisplayScore(p)??(outlierMode?null:p.careerScore);
                  const roleModeScore=scoreMode!=='complete'?(rcs[scoreMode]??null):null;
                  const promo=promotionBadge(p.careerScore,seasonLeagueFor(p,seasonFilter,leagues));
                  const starred=shortlist.includes(p.id);
                  return(
                    <div key={p.id} style={T.card} onClick={()=>setSel(p)}>
                      <div style={T.cardTop}>
                        <span style={{fontSize:9,color:'#475569',width:20,flexShrink:0}}>{page*PAGE+i+1}</span>
                        <Photo name={p.name} team={p.team} size={38}/>
                        <div style={{flex:1,minWidth:0}}>
                          <div style={{display:'flex',alignItems:'center',gap:5}}>
                            <span onClick={e=>{e.stopPropagation();toggleShortlist(p.id);}} style={{cursor:'pointer',fontSize:15,opacity:starred?1:0.3,flexShrink:0}}>{starred?'★':'☆'}</span>
                            {(()=>{const passRaw=p.passportCountries&&p.passportCountries!=='nan'?p.passportCountries:'';const birthRaw=p.birthCountry&&p.birthCountry!=='nan'?p.birthCountry:'';const p1=(passRaw||birthRaw).split(',')[0].trim();const code=countryToIso2(p1);return code?<img src={'https://flagcdn.com/w20/'+code+'.png'} alt="" style={{width:15,height:11,objectFit:'cover',borderRadius:1,flexShrink:0}}/>:null;})()}
                            <span style={{fontWeight:700,fontSize:13.5,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{p.name}</span>
                          </div>
                          <div style={{display:'flex',alignItems:'center',gap:5,marginTop:3}}>
                            {(()=>{const c=seasonClubFor(p,seasonFilter,leagues);return(<>
                            <Crest id={c.current?p.teamFotmobId:null} name={c.team} size={14}/>
                            <span style={{fontSize:10.5,color:'#64748b',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{c.team} · {leagueLabel(c.league)}</span></>);})()}
                          </div>
                        </div>
                        <div style={T.cardStat}>
                          <span style={{fontWeight:800,fontSize:18,color:outlierMode?zScoreColor(ds):scoreBandColor(ds),lineHeight:1}}>{ds!=null?ds.toFixed(1):'—'}</span>
                          {!outlierMode&&<StarDisplay score={ds}/>}
                        </div>
                      </div>
                      <div style={T.cardMetaRow}>
                        {(()=>{const tg=rankTag(rankOf(p));return tg&&<span data-rank-tag style={{...T.chip,color:tg==='Top 10%'?'#fbbf24':'#93c5fd'}}>{tg}</span>;})()}
                        <span style={{...T.chip,color:'#93c5fd',background:'#0e1e38',borderColor:'#16305a'}}>{bestRole}</span>
                        <span style={T.chip}>Age {p.age}</span>
                        {p.foot&&p.foot!=='unknown'&&p.foot!=='nan'&&<span style={T.chip}>{formatFoot(p.foot)}</span>}
                        {roleModeScore!=null&&<span style={{...T.chip,color:outlierMode?zScoreColor(roleModeScore):scoreBandColor(roleModeScore)}}>Role {roleModeScore.toFixed(1)}</span>}
                        <span style={T.chip}>Peak {p.peakScore?.toFixed(1) ?? '—'}</span>
                        <span style={{...T.chip,color:'#22c55e'}}>Pot {(p.potentialScore||p.careerScore).toFixed(1)}</span>
                        {p.xValue!=null?<span style={{...T.chip,color:'#93c5fd'}}>xV {formatMV(p.xValue)}</span>:null}
                        {p.marketValue>0&&<span style={T.chip}>MV {formatMV(p.marketValue)}</span>}
                        {(()=>{const gp=valueGapPct(p);return gp!=null&&<span style={{...T.chip,color:gp>20?'#22c55e':gp<-20?'#ef4444':'#94a3b8'}}>{gp>0?'+':''}{gp.toFixed(0)}% vs MV</span>;})()}
                        {p.contract&&p.contract!=='nan'&&<span style={{...T.chip,color:p.contractYear<=2026?'#fbbf24':'#94a3b8'}}>{p.contract}</span>}
                        {!outlierMode&&promo&&<span style={{...T.chip,color:'#22c55e'}}>{promo}</span>}
                      </div>
                    </div>
                  );
                })
              ):(
                <table style={T.tbl}>
                  <thead style={T.th_}><tr>
                    <th style={{...T.th,width:30,textAlign:'center'}}>#</th>
                    <th style={{...T.th,width:34}}/>
                    <Th col="name" label="Player" sort={sort} onSort={onSort}/>
                    <th style={T.th}>Club</th>
                    <th style={T.th}>League</th>
                    {/* Item 5: the last physical column sorted/filtered on is pinned
                        here, right after the player/club/league columns, instead of
                        making you scroll right to see it. */}
                    {physicalOn&&pinnedPhysCol&&!hiddenCols.has(pinnedPhysCol)&&<Th col={pinnedPhysCol} label={physColLabel(pinnedPhysCol)} sort={sort} onSort={onSort} title={physBenchTooltip}/>}
                    <Th col="age" label="Age" sort={sort} onSort={onSort}/>
                    <th style={T.th}>Foot</th>
                    <th style={T.th}>Best Role</th>
                    <Th col="careerScore" label={colLabel} sort={sort} onSort={onSort}/>
                    {scoreMode!=='complete'&&<th style={{...T.th,color:'#60a5fa'}}>Role Avg</th>}
                    {!hiddenCols.has('peakScore')&&<Th col="peakScore" label="Peak" sort={sort} onSort={onSort}/>}
                    {!hiddenCols.has('seasons')&&<th style={T.th}>Seasons</th>}
                    {!hiddenCols.has('potentialScore')&&<Th col="potentialScore" label="Potential" sort={sort} onSort={onSort}/>}
                    {!hiddenCols.has('xValue')&&<Th col="xValue" label="xValue" sort={sort} onSort={onSort}/>}
                    {!hiddenCols.has('xValueGapPct')&&<th style={T.th}>vs MV</th>}
                    {!hiddenCols.has('marketValue')&&<th style={T.th}>Mkt Val</th>}
                    {!hiddenCols.has('contract')&&<th style={T.th}>Contract</th>}
                    {physicalOn&&pinnedPhysCol!=='athleticGrade'&&!hiddenCols.has('athleticGrade')&&<Th col="athleticGrade" label="Grade" sort={sort} onSort={onSort} title={physBenchTooltip}/>}
                    {physicalOn&&PHYSICAL_METRICS.map(m=>('phys:'+m.key)!==pinnedPhysCol&&!hiddenCols.has('phys:'+m.key)&&<Th key={m.key} col={'phys:'+m.key} label={m.short} sort={sort} onSort={onSort} title={physBenchTooltip}/>)}
                  </tr></thead>
                  <tbody>
                    {pageData.map((p,i)=>{
                      const rcs=(outlierMode?p.zRoles:p.roleCareerScores)||{};
                      const bestEntry=Object.entries(rcs).sort((a,b)=>b[1]-a[1])[0];
                      const bestRole=bestEntry?bestEntry[0]:'—';
                      const ds=getDisplayScore(p)??(outlierMode?null:p.careerScore);
                      const roleModeScore=scoreMode!=='complete'?(rcs[scoreMode]??null):null;
                      const sLeague=seasonLeagueFor(p,seasonFilter,leagues);
                      const promo=promotionBadge(p.careerScore,sLeague);
                      const ls=LEAGUE_STRENGTHS[sLeague]||50;
                      return(
                        <tr key={p.id} className="rh" onClick={()=>setSel(p)}>
                          <td style={{...T.td,textAlign:'center',color:'#64748b',fontSize:10}}>{page*PAGE+i+1}</td>
                          <td style={T.td}><Photo name={p.name} team={p.team} size={30}/></td>
                          <td style={T.td}>
                            <span style={{display:'flex',alignItems:'center',gap:4}}>
                              <span onClick={e=>{e.stopPropagation();toggleShortlist(p.id);}} style={{cursor:'pointer',fontSize:14,opacity:shortlist.includes(p.id)?1:0.3}} title={shortlist.includes(p.id)?'Remove from shortlist':'Add to shortlist'}>{shortlist.includes(p.id)?'★':'☆'}</span>
                              {(()=>{const passRaw=p.passportCountries&&p.passportCountries!=='nan'?p.passportCountries:'';const birthRaw=p.birthCountry&&p.birthCountry!=='nan'?p.birthCountry:'';const p1=(passRaw||birthRaw).split(',')[0].trim();const code=countryToIso2(p1);return code?<img src={'https://flagcdn.com/w20/'+code+'.png'} alt="" style={{width:16,height:12,objectFit:'cover',borderRadius:1,flexShrink:0}}/>:null;})()}
                              <span style={{fontWeight:600}}>{p.name}</span>
                            </span>
                          </td>
                          {(()=>{const c=seasonClubFor(p,seasonFilter,leagues);return(<>
                          <td style={T.td}><div style={{display:'flex',alignItems:'center',gap:5}}><Crest id={c.current?p.teamFotmobId:null} name={c.team} size={16}/><span style={{...T.tdm,fontSize:11}}>{c.team}</span></div></td>
                          <td style={{...T.td,...T.tdm,fontSize:11}}>{leagueLabel(c.league)}</td></>);})()}
                          {physicalOn&&pinnedPhysCol&&!hiddenCols.has(pinnedPhysCol)&&(()=>{
                            if(pinnedPhysCol==='athleticGrade'){
                              const bench=resolvePhysBenchmark(physicalRecordFor(p),p);
                              return <td style={T.td} title={bench.thin?`Only ${bench.n} players in this benchmark — may be unstable`:undefined}>{bench.grade!=null?<span style={{fontWeight:700,color:'#93c5fd'}}>{bench.grade}{bench.thin?' ⚠':''}</span>:<span style={{color:'#475569'}}>—</span>}</td>;
                            }
                            const m=PHYSICAL_METRICS.find(x=>'phys:'+x.key===pinnedPhysCol);
                            if(!m) return null;
                            const v=resolvePhysBenchmark(physicalRecordFor(p),p).pct(m.key,physMetricMode);
                            return <td style={{...T.td,color:'#94a3b8'}}>{v!=null?v:<span style={{color:'#475569'}}>—</span>}</td>;
                          })()}
                          <td style={T.td}>{p.age}</td>
                          <td style={T.td}>{p.foot&&p.foot!=='unknown'&&p.foot!=='nan'?<span style={T.fp(p.foot)}>{formatFoot(p.foot)}</span>:<span style={{color:'#64748b'}}>—</span>}</td>
                          <td style={T.td}><span style={T.rp}>{bestRole}</span></td>
                          <td style={T.td}>
                            <div style={{display:'flex',flexDirection:'column',gap:2}}>
                              <div style={{display:'flex',alignItems:'center',gap:4}}>
                                <div style={{width:6,height:6,borderRadius:'50%',background:outlierMode?zScoreColor(ds):scoreBandColor(ds),flexShrink:0}}/>
                                <span style={{fontWeight:700,color:outlierMode?zScoreColor(ds):scoreBandColor(ds)}}>{ds!=null?ds.toFixed(1):'—'}</span>
                              </div>
                              {!outlierMode&&<StarDisplay score={ds}/>}
                              {!outlierMode&&promo&&<span style={{fontSize:8,color:'#22c55e',fontWeight:600}}>{promo}</span>}
                              {(()=>{const r=rankOf(p);const tg=rankTag(r);return tg&&<span data-rank-tag title={`#${r.rank} of ${r.n} in ${sLeague} ${ROLE_KEY_LABELS[seasonRoleKeyFor(p,seasonFilter,leagues)]||''}`} style={{fontSize:8,fontWeight:700,color:tg==='Top 10%'?'#fbbf24':'#93c5fd',background:tg==='Top 10%'?'#2a1f05':'#0e1e38',borderRadius:3,padding:'0 4px',alignSelf:'flex-start'}}>{tg}</span>;})()}
                            </div>
                          </td>
                          {scoreMode!=='complete'&&<td style={T.td}>{roleModeScore!=null?<span style={{fontWeight:700,color:outlierMode?zScoreColor(roleModeScore):scoreBandColor(roleModeScore)}}>{roleModeScore.toFixed(1)}</span>:<span style={{color:'#64748b'}}>—</span>}</td>}
                          {!hiddenCols.has('peakScore')&&<td style={{...T.td,color:'#94a3b8'}}>{p.peakScore?.toFixed(1) ?? '—'}</td>}
                          {!hiddenCols.has('seasons')&&<td style={{...T.td,color:'#94a3b8'}}>{p.seasons}</td>}
                          {!hiddenCols.has('potentialScore')&&<td style={T.td}><div style={{display:'flex',alignItems:'center',gap:4}}><div style={{width:6,height:6,borderRadius:'50%',background:'#22c55e',flexShrink:0}}/><span style={{fontWeight:600,color:'#22c55e',fontSize:11}}>{(p.potentialScore||p.careerScore)?.toFixed(1) ?? '—'}</span></div></td>}
                          {!hiddenCols.has('xValue')&&<td style={T.td}>{p.xValue!=null?<span style={{fontSize:11,fontWeight:700,color:'#93c5fd'}}>{formatMV(p.xValue)}</span>:<span style={{color:'#475569'}}>—</span>}</td>}
                          {!hiddenCols.has('xValueGapPct')&&<td style={T.td}>{(()=>{const gp=valueGapPct(p);return gp!=null?<span style={{fontSize:11,fontWeight:700,color:gp>20?'#22c55e':gp<-20?'#ef4444':'#94a3b8'}}>{gp>0?'+':''}{gp.toFixed(0)}%</span>:<span style={{color:'#475569'}}>—</span>;})()}</td>}
                          {!hiddenCols.has('marketValue')&&<td style={{...T.td,color:'#94a3b8'}}>{formatMV(p.marketValue)}</td>}
                          {!hiddenCols.has('contract')&&<td style={{...T.td,color:p.contractYear<=2026?'#fbbf24':'#94a3b8',fontSize:11}}>{p.contract&&p.contract!=='nan'?p.contract:'—'}</td>}
                          {physicalOn&&pinnedPhysCol!=='athleticGrade'&&!hiddenCols.has('athleticGrade')&&(()=>{const bench=resolvePhysBenchmark(physicalRecordFor(p),p);return <td style={T.td} title={bench.thin?`Only ${bench.n} players in this benchmark — may be unstable`:undefined}>{bench.grade!=null?<span style={{fontWeight:700,color:'#93c5fd'}}>{bench.grade}{bench.thin?' ⚠':''}</span>:<span style={{color:'#475569'}}>—</span>}</td>;})()}
                          {physicalOn&&PHYSICAL_METRICS.map(m=>{
                            if(('phys:'+m.key)===pinnedPhysCol) return null;
                            if(hiddenCols.has('phys:'+m.key)) return null;
                            const v=resolvePhysBenchmark(physicalRecordFor(p),p).pct(m.key,physMetricMode);
                            return <td key={m.key} style={{...T.td,color:'#94a3b8'}}>{v!=null?v:<span style={{color:'#475569'}}>—</span>}</td>;
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )
            }
          </div>

          {totalPages>1&&(isMobile?(
            <div style={T.pgMobile}>
              <button disabled={page===0} onClick={()=>{setPage(p=>Math.max(0,p-1));}}
                style={{padding:'8px 16px',borderRadius:6,border:'1px solid #1e2d45',background:page===0?'transparent':'#0e2040',color:page===0?'#334155':'#93c5fd',fontSize:12,fontWeight:700,cursor:page===0?'default':'pointer'}}>Prev</button>
              <span style={{fontSize:10.5,color:'#64748b'}}>{page+1} / {totalPages} · {sorted.length.toLocaleString()}</span>
              <button disabled={page>=totalPages-1} onClick={()=>{setPage(p=>Math.min(totalPages-1,p+1));}}
                style={{padding:'8px 16px',borderRadius:6,border:'1px solid #1e2d45',background:page>=totalPages-1?'transparent':'#0e2040',color:page>=totalPages-1?'#334155':'#93c5fd',fontSize:12,fontWeight:700,cursor:page>=totalPages-1?'default':'pointer'}}>Next</button>
            </div>
          ):(
            <div style={T.pg}>
              <span style={{fontSize:9,color:'#64748b',marginRight:4}}>{page*PAGE+1}–{Math.min((page+1)*PAGE,sorted.length)} of {sorted.length.toLocaleString()}</span>
              {[...Array(Math.min(totalPages,12))].map((_,i)=><button key={i} onClick={()=>setPage(i)} style={T.pb(page===i)}>{i+1}</button>)}
              {totalPages>12&&<span style={{color:'#64748b',fontSize:9}}>…{totalPages}</span>}
            </div>
          ))}
          </>)}
        </main>
      </div>)}

      {sel&&<PlayerCard key={sel.id} player={sel} players={all} onClose={()=>setSel(null)} onOpenPlayer={p=>setSel(p)} rawMode={rawMode} styleScoreMode={styleScoreMode} seasonRankFor={seasonRankFor} rankMinMins={minMins} physicalData={physicalData} physPoolMode={physPoolMode} physBenchmarkMode={physBenchmarkMode} physBenchmarkLeagues={physBenchmarkLeagues} physAllOutfield={physAllOutfield} onNeedFullGroup={()=>setWantsCrossPlayerData(true)}/>}
    </div>
  );
}
