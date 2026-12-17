import React, { useRef, useEffect, useState } from 'react';
import { YOUTH_LEAGUES, scoreBandColor, formatMV, valueGapPct, formatFoot, ROLE_KEY_LABELS, divColor, LEAGUE_STRENGTHS, scoreLabel, scoreToStars, POSITION_ATTRIBUTES, playerHasAttribute, GBE_LEAGUE_BANDS, CURRENT_SEASON, latestSeasonDetail, POS_COLORS, metricLabel, SCORE_TIERS, tierLineColor } from './constants';
import { inp as simInp } from './TeamSimilarCalc';

const APP_ROLES = {
  GK:  ['Shot Stopper GK','Ball Playing GK','Sweeper GK'],
  CB:  ['Ball Playing CB','Wide CB','Box Defender'],
  FB:  ['Build Up FB','Attacking FB','Defensive FB','Wide Creator FB','Wide Carrier FB'],
  CM:  ['Deep Playmaker CM','Advanced Playmaker CM','Defensive Midfielder DM','Goal Threat CM','Ball Carrying CM','Box-to-Box CM'],
  ATT: ['Playmaker ATT','Goal Threat ATT','Ball Carrier ATT'],
  CF:  ['Target Man CF','Goal Threat CF','Link Up CF','False-9 Runner CF','False-9 Passer CF'],
};
const TOKEN_TO_POS_KEY = {
  GK:'GK', CB:'CB', LCB:'CB', RCB:'CB',
  LB:'FB', RB:'FB', LWB:'FB', RWB:'FB',
  DMF:'CM', LDMF:'CM', RDMF:'CM', LCMF:'CM', RCMF:'CM',
  AMF:'ATT', LAMF:'ATT', LW:'ATT', LWF:'ATT', RAMF:'ATT', RW:'ATT', RWF:'ATT',
  CF:'CF',
};

const COUNTRY_CODES = {'England':'gb-eng','Scotland':'gb-sct','Wales':'gb-wls','Northern Ireland':'gb-nir','Ireland':'ie','Republic of Ireland':'ie','France':'fr','Germany':'de','Spain':'es','Italy':'it','Portugal':'pt','Netherlands':'nl','Belgium':'be','Brazil':'br','Argentina':'ar','USA':'us','Mexico':'mx','Colombia':'co','Uruguay':'uy','Chile':'cl','Paraguay':'py','Ecuador':'ec','Peru':'pe','Venezuela':'ve','Morocco':'ma','Algeria':'dz','Egypt':'eg','Nigeria':'ng','Tunisia':'tn','South Africa':'za','Senegal':'sn','Ghana':'gh','Ivory Coast':'ci','Cameroon':'cm','Mali':'ml','Guinea':'gn','Japan':'jp','Korea':'kr','Saudi Arabia':'sa','Australia':'au','China':'cn','Turkey':'tr','Ukraine':'ua','Russia':'ru','Poland':'pl','Czech Republic':'cz','Hungary':'hu','Romania':'ro','Serbia':'rs','Croatia':'hr','Slovakia':'sk','Slovenia':'si','Bulgaria':'bg','Greece':'gr','Austria':'at','Switzerland':'ch','Denmark':'dk','Sweden':'se','Norway':'no','Finland':'fi','Iceland':'is','Albania':'al','Bosnia':'ba','Kosovo':'xk','North Macedonia':'mk','Montenegro':'me','Armenia':'am','Georgia':'ge','Azerbaijan':'az','Kazakhstan':'kz','Latvia':'lv','Lithuania':'lt','Estonia':'ee','Moldova':'md','Belarus':'by','Canada':'ca','Panama':'pa','Costa Rica':'cr','Jamaica':'jm','Trinidad and Tobago':'tt','Martinique':'mq','Guadeloupe':'gp','Curacao':'cw','Honduras':'hn','Guatemala':'gt','El Salvador':'sv','Nicaragua':'ni','Haiti':'ht','Dominican Republic':'do','Cuba':'cu','Angola':'ao','Zambia':'zm','Zimbabwe':'zw','Mozambique':'mz','Tanzania':'tz','Kenya':'ke','Uganda':'ug','Ethiopia':'et','Sudan':'sd','Libya':'ly','Mauritania':'mr','Sierra Leone':'sl','Liberia':'lr','Guinea-Bissau':'gw','Gambia':'gm','Burkina Faso':'bf','Niger':'ne','Chad':'td','Benin':'bj','Togo':'tg','Rwanda':'rw','Burundi':'bi','DR Congo':'cd','Congo':'cg','Gabon':'ga','Equatorial Guinea':'gq','Comoros':'km','Cape Verde':'cv','Sao Tome':'st','Israel':'il','Lebanon':'lb','Jordan':'jo','Syria':'sy','Iraq':'iq','Iran':'ir','Kuwait':'kw','Qatar':'qa','UAE':'ae','Bahrain':'bh','Oman':'om','Yemen':'ye','Afghanistan':'af','Pakistan':'pk','India':'in','Sri Lanka':'lk','Bangladesh':'bd','Nepal':'np','Thailand':'th','Vietnam':'vn','Indonesia':'id','Malaysia':'my','Philippines':'ph','Myanmar':'mm','Cambodia':'kh','Laos':'la','Mongolia':'mn','New Zealand':'nz','Papua New Guinea':'pg','Fiji':'fj','Palestine':'ps','Taiwan':'tw','Hong Kong':'hk','Bolivia':'bo'};
function flagUrl(country) {
  if(!country) return '';
  const parts = country.split(',');
  for(const p of parts) {
    const c = p.trim();
    const code = COUNTRY_CODES[c];
    if(code) return `https://flagcdn.com/w20/${code}.png`;
  }
  return '';
}
import { openOnePager } from './PlayerOnePager';
import { SIM_FEATURES, SIM_WEIGHTS, METRIC_TO_LABEL } from './playerSimilarity';
import PlayerSimilarCalc from './PlayerSimilarCalc';
import { Photo, Crest, useIsMobile, deliverPng, photoUrl } from './utils';
import ScoutingCardModal from './ScoutingCardModal';
import QuickCardModal from './QuickCard';
import ScoutingViewModal from './planpages/ScoutingViewPage';
import FollowUpModal from './planpages/FollowUpPage';
import NextMoveSheetModal from './NextMoveSheet';
import PlayerPagerModal from './PlayerPager';
import { PHYSICAL_METRICS, physicalFor, physicalValue, physicalGrade, physicalArchetype, gradeWord, TOP5_LEAGUES, TOP9_EUROPE_LEAGUES, buildBenchmarkOverlays, physicalLeagueAvgFn, seasonBracket, buildLivePool, liveGradeAndArchetype, livePercentileRows, benchmarkLabel, THIN_BENCHMARK_POOL, formatPhysicalRaw } from './physicalConfig';
import { radarColor } from './TeamReport';
import { teamCrest, leagueLogo, leagueLabel } from './cardAssets';
// Same physical-card layout/labels/export Custom Scatter uses — one
// implementation, not a second hand-synced copy (see that file's
// exportPhysicalCard/PHYSICAL_METRIC_LABEL/NO_PER90_NOTE/PctBar).
import { exportPhysicalCard, PHYSICAL_METRIC_LABEL, NO_PER90_NOTE, PctBar, buildTop5PhysicalScatterColumns } from './CustomScatter';

const INTERNATIONAL_LEAGUES = new Set(['UEFA WC Qualifiers.','UEFA U21 Euros.','UEFA U19 Euros.','Asia WC Qualifiers.','AFCON.','AFCON U20.','AFCON U17.','AFCON Qualifiers.','S.America Qualifiers.','U20 World Cup.','U17 World Cup.','FIFA World Cup.']);
const CONTINENTAL_LEAGUES = new Set(['Conference League.','Conference League Qualifiers.','Europa League.','Europa League Qualifiers.','Champions League.','Champions League Qualifiers.','Asia Champions League.','Africa Champions League.','Copa Libertadores.','U20 Copa.','Club World Cup.','UEFA Youth League.']);

const CREST_BASE = 'https://images.fotmob.com/image_resources/logo/teamlogo/';
function cmToFeet(cm){const t=Math.round(Number(cm)/2.54);const f=Math.floor(t/12);const i=t%12;return`${f}'${i}"`}

const SEC = { fontSize:9, fontWeight:700, color:'#c8d4e8', letterSpacing:'0.12em', textTransform:'uppercase', marginBottom:10 };
const GRP_LABELS = { D:'Defensive', P:'Possession', A:'Attacking' };

function Stars({ score, size=14 }) {
  const stars = scoreToStars(score);
  const full = Math.floor(stars);
  const frac = stars - full;
  const empty = 5 - Math.ceil(stars);
  return (
    <div style={{ display:'flex', alignItems:'center', gap:1.5 }}>
      {[...Array(full)].map((_,i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24">
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="#f59e0b" stroke="none"/>
        </svg>
      ))}
      {frac > 0.1 && (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <defs>
            <linearGradient id={`sg${score}`}>
              <stop offset={`${Math.round(frac*100)}%`} stopColor="#f59e0b"/>
              <stop offset={`${Math.round(frac*100)}%`} stopColor="#334155"/>
            </linearGradient>
          </defs>
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill={`url(#sg${score})`} stroke="none"/>
        </svg>
      )}
      {[...Array(empty)].map((_,i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24">
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="#334155" stroke="none"/>
        </svg>
      ))}
      <span style={{ fontSize:size*0.75, color:'#64748b', marginLeft:3 }}>{stars.toFixed(1)}</span>
    </div>
  );
}

function Bar({ label, pct, val }) {
  const v = Math.round(pct||0);
  return (
    <div style={{display:'flex',alignItems:'center',gap:8,minHeight:20}}>
      <div style={{width:138,fontSize:11,color:v>=70?'#e2e8f4':v<=30?'#f87171':'#94a3b8',textAlign:'right',flexShrink:0,fontWeight:v>=70?600:400}}>{label}</div>
      <div style={{flex:1,background:'#0c1120',borderRadius:3,height:7,position:'relative'}}>
        <div style={{width:`${v}%`,height:'100%',borderRadius:3,background:divColor(v),transition:'width 0.4s'}}/>
        <div style={{position:'absolute',left:'50%',top:-1,width:1,height:9,background:'#1e2d45'}}/>
      </div>
      <div style={{width:26,fontSize:11,fontWeight:800,color:divColor(v),textAlign:'right',flexShrink:0}}>{v}</div>
      {val!=null&&<div style={{width:42,fontSize:8,color:'#475569',textAlign:'right',flexShrink:0}}>{typeof val==='number'?val.toFixed(2):val}</div>}
    </div>
  );
}

function Tag({label,bg='#0e1e38',color='#7eb3f8'}) {
  return <span style={{padding:'2px 8px',borderRadius:8,background:bg,color,fontSize:10.5,fontWeight:600,display:'inline-block'}}>{label}</span>;
}

function TabBtn({label,active,onClick}) {
  return <button onClick={onClick} style={{padding:'10px 16px',background:'none',border:'none',borderBottom:`2px solid ${active?'#3b7de8':'transparent'}`,color:active?'#93c5fd':'#64748b',fontSize:11,fontWeight:700,cursor:'pointer',letterSpacing:'0.04em',whiteSpace:'nowrap'}}>{label}</button>;
}

function Trajectory({history:historyProp,showForecast,estPeakScore,rawMode=false}) {
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current;
    if(!canvas) return;
    const history=(historyProp||[]).filter(h=>h.sc!=null);
    if(history.length<2) return;
    const W=canvas.offsetWidth||700,H=150;
    const dpr=window.devicePixelRatio||1;
    canvas.width=W*dpr;canvas.height=H*dpr;
    canvas.style.width=W+'px';canvas.style.height=H+'px';
    const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,W,H);
    const pad={t:12,r:20,b:28,l:34};
    const pw=W-pad.l-pad.r,ph=H-pad.t-pad.b;
    const scores=history.map(h=>rawMode?(h.r??h.sc):h.sc);
    const allScores=showForecast&&estPeakScore?[...scores,estPeakScore]:scores;
    const minS=Math.max(40,Math.min(...allScores)-8),maxS=Math.min(100,Math.max(...allScores)+10);
    const n=history.length;
    const xS=i=>pad.l+(i/Math.max(n-1,1))*pw;
    const yS=v=>pad.t+ph-((v-minS)/(maxS-minS||1))*ph;
    [0.25,0.5,0.75,1].forEach(f=>{
      const y=pad.t+ph*(1-f);
      ctx.strokeStyle='#131c2e';ctx.lineWidth=0.7;
      ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(pad.l+pw,y);ctx.stroke();
      ctx.fillStyle='#94a3b8';ctx.font='9px Inter,sans-serif';ctx.textAlign='right';
      ctx.fillText(Math.round(minS+f*(maxS-minS)),pad.l-4,y+3);
    });
    const pts=history.map((h,i)=>({x:xS(i),y:yS(h.sc),...h}));
    ctx.beginPath();ctx.moveTo(pts[0].x,ph+pad.t);
    pts.forEach(p=>ctx.lineTo(p.x,p.y));
    ctx.lineTo(pts[pts.length-1].x,ph+pad.t);ctx.closePath();
    ctx.fillStyle='rgba(59,125,232,0.08)';ctx.fill();
    ctx.beginPath();pts.forEach((p,i)=>i===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y));
    ctx.strokeStyle='#3b7de8';ctx.lineWidth=2;ctx.lineJoin='round';ctx.stroke();
    if(showForecast&&estPeakScore&&estPeakScore>scores[scores.length-1]){
      const lx=pts[pts.length-1].x,ly=pts[pts.length-1].y;
      const py2=yS(Math.min(estPeakScore,maxS-1));
      ctx.beginPath();ctx.setLineDash([4,4]);
      ctx.moveTo(lx,ly);ctx.lineTo(lx+pw*0.25,py2);
      ctx.strokeStyle='#22c55e';ctx.lineWidth=1.5;ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#22c55e';ctx.font='9px Inter,sans-serif';ctx.textAlign='left';
      ctx.fillText(`Proj: ${estPeakScore.toFixed(0)}`,lx+pw*0.25+4,py2+3);
    }
    pts.forEach(p=>{
      ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);
      ctx.fillStyle='#3b7de8';ctx.fill();ctx.strokeStyle='#07090f';ctx.lineWidth=1.5;ctx.stroke();
      ctx.fillStyle='#94a3b8';ctx.font='8px Inter,sans-serif';ctx.textAlign='center';
      ctx.fillText(p.s.replace('20','').replace('-','/'),p.x,H-4);
      ctx.fillStyle='#e2e8f4';ctx.font='bold 9px Inter,sans-serif';ctx.textAlign='center';
      ctx.fillText(p.sc.toFixed(0),p.x,p.y-7);
    });
  },[historyProp,showForecast,estPeakScore,rawMode]);
  return <canvas ref={ref} style={{display:'block',width:'100%',height:150,borderRadius:6,background:'#07090f'}}/>;
}

function ScoreCard({label,score,league,sub,showStars=true}) {
  const color = scoreBandColor(score);
  const lbl = scoreLabel(score);
  return (
    <div style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:9,padding:'12px',textAlign:'center'}}>
      <div style={{fontSize:8,fontWeight:700,color:'#94a3b8',letterSpacing:'0.1em',textTransform:'uppercase',marginBottom:5}}>{label}</div>
      <div style={{fontSize:24,fontWeight:800,color,lineHeight:1}}>{typeof score==='number'?score.toFixed(1):score}</div>
      <div style={{fontSize:10,color,marginTop:3,fontWeight:600,lineHeight:1.2}}>{lbl}</div>

      {showStars&&typeof score==='number'&&(
        <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2,marginTop:5}}>
          <Stars score={score} size={12}/>
          <div style={{fontSize:8,color:'#64748b',textAlign:'center'}}>{lbl}</div>
        </div>
      )}
      {sub&&<div style={{fontSize:9,color:'#475569',marginTop:3}}>{sub}</div>}
    </div>
  );
}

function ForecastTab({player}) {
  const isMobile=useIsMobile();
  const fc=player.forecast||{};
  const history=(player.sh||[]).filter(h=>h.sc!=null);
  if(history.length<2) return <div style={{color:'#475569',fontSize:12,padding:16}}>Insufficient data.</div>;
  const scores=history.map(h=>h.sc);
  const n=scores.length;
  const xs=scores.map((_,i)=>i);
  const meanX=xs.reduce((a,b)=>a+b)/n;
  const meanY=scores.reduce((a,b)=>a+b)/n;
  const slope=xs.reduce((s,x,i)=>s+(x-meanX)*(scores[i]-meanY),0)/xs.reduce((s,x)=>s+(x-meanX)**2,0.001);
  const recentAvg=scores.slice(-2).reduce((a,b)=>a+b)/2;
  const proj1=Math.min(95,Math.max(40,recentAvg+slope));
  const trendPts=parseFloat(slope.toFixed(1));
  const trend=trendPts>0.5?'Rising':trendPts<-0.5?'Declining':'Stable';
  const trendColor=trendPts>0.5?'#22c55e':trendPts<-0.5?'#ef4444':'#f59e0b';
  const leagues=[...new Set(history.map(h=>h.l))];
  const latestSd=Object.values(player.seasonsDetail||{})[0]||{};
  const indicators=latestSd.indicators||[];
  const indScore=latestSd.indScore||50;

  return (
    <div style={{display:'flex',flexDirection:'column',gap:16}}>
      <div>
        <div style={SEC}>Career Trajectory + Projection</div>
        <div style={{background:'#07090f',borderRadius:7,padding:'8px 4px 2px',border:'1px solid #0d1220'}}>
          <Trajectory history={history} showForecast estPeakScore={player.potentialScore}/>
        </div>
      </div>

      {/* Potential + Ceiling with stars */}
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
        <ScoreCard label="Potential Score" score={player.potentialScore} league={player.league} showStars/>
        <ScoreCard label="Ceiling" score={player.potentialCeiling||player.potentialScore} league={player.league} showStars/>
      </div>

      <div style={{display:'grid',gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(3,1fr)',gap:10}}>
        {[
          {label:'Trajectory',val:trend,color:trendColor,sub:`${trendPts>0?'+':''}${trendPts} pts/season`},
          {label:'1-Season Proj',val:proj1.toFixed(1),color:scoreBandColor(proj1),sub:scoreLabel(proj1)},
          {label:'Peak Age',val:player.estPeakAge,color:'#93c5fd',sub:player.age<player.estPeakAge?`${player.estPeakAge-player.age}yr to peak`:player.age===player.estPeakAge?'At peak age':'Past peak age'},
        ].map(({label,val,color,sub})=>(
          <div key={label} style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:9,padding:'12px',textAlign:'center'}}>
            <div style={{fontSize:9,fontWeight:700,color:'#475569',letterSpacing:'0.1em',textTransform:'uppercase',marginBottom:4}}>{label}</div>
            <div style={{fontSize:22,fontWeight:800,color,lineHeight:1}}>{val}</div>
            <div style={{fontSize:9,color:'#475569',marginTop:3}}>{sub}</div>
          </div>
        ))}
      </div>

      {indicators.length>0&&(
        <div style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:10,padding:'14px'}}>
          <div style={{...SEC,marginBottom:8}}>Potential Indicators</div>
          <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:10}}>
            {indicators.map(ind=>(
              <div key={ind.label} style={{display:'flex',alignItems:'center',gap:8}}>
                <div style={{width:140,fontSize:11,color:ind.pct>=70?'#e2e8f4':'#94a3b8',textAlign:'right',flexShrink:0,fontWeight:ind.pct>=70?600:400}}>{ind.label}</div>
                <div style={{flex:1,background:'#0c1120',borderRadius:3,height:7,position:'relative'}}>
                  <div style={{width:`${Math.round(ind.pct)}%`,height:'100%',borderRadius:3,background:divColor(ind.pct)}}/>
                  <div style={{position:'absolute',left:'50%',top:-1,width:1,height:9,background:'#1e2d45'}}/>
                </div>
                <div style={{width:26,fontSize:11,fontWeight:800,color:divColor(ind.pct),textAlign:'right',flexShrink:0}}>{Math.round(ind.pct)}</div>
              </div>
            ))}
          </div>
          <div style={{fontSize:10,color:'#64748b'}}>Composite: <strong style={{color:divColor(indScore)}}>{Math.round(indScore)}</strong></div>
        </div>
      )}

      {fc.comparables&&fc.comparables.length>0&&(
        <div style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:10,padding:'14px'}}>
          <div style={{...SEC,marginBottom:8}}>Comparable Players</div>
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {fc.comparables.map((c,i)=>(
              <div key={i} style={{display:'flex',alignItems:'center',gap:10,padding:'6px 0',borderBottom:'1px solid #131c2e'}}>
                <div style={{width:20,fontSize:10,color:'#475569',flexShrink:0,textAlign:'right'}}>{i+1}</div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:2}}>
                    <div style={{fontSize:12,color:'#c8d4e8',fontWeight:600}}>{c.name}</div>
                    <span style={{padding:'1px 5px',borderRadius:4,background:c.matchType==='exact'?'#14532d':c.matchType==='tier'?'#1e3a5f':'#292524',color:c.matchType==='exact'?'#22c55e':c.matchType==='tier'?'#60a5fa':'#a8a29e',fontSize:9,fontWeight:700}}>
                      {c.matchType==='exact'?'Same League':c.matchType==='tier'?'Same Tier':'Similar'}
                    </span>
                  </div>
                  <div style={{fontSize:10,color:'#94a3b8'}}>{leagueLabel(c.league)} · age {c.age} · score {c.score}</div>
                </div>
                <div style={{textAlign:'right',flexShrink:0}}>
                  <div style={{fontSize:13,fontWeight:700,color:scoreBandColor(c.peak)}}>→ {c.peak}</div>
                  <div style={{fontSize:9,color:'#475569'}}>{scoreLabel(c.peak)}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{marginTop:8,fontSize:9.5,color:'#334155'}}>
            {fc.exactMatches>0?`${fc.exactMatches} exact same-league matches`:' No exact league matches'} + {fc.cohortSize-fc.exactMatches} broader · Weighted median: {fc.cohortMedian} · Top quartile: {fc.cohortTop}
          </div>
        </div>
      )}

      {leagues.length>1&&(
        <div style={{fontSize:11,color:'#94a3b8',lineHeight:1.6,padding:'10px 12px',background:'#0d1624',borderRadius:7,border:'1px solid #1e2d45'}}>
          <strong style={{color:'#e2e8f4'}}>League journey:</strong> {leagues.join(' → ')}
          {trendPts>0.5&&<span style={{color:'#22c55e'}}> · Improving as level rises ✓</span>}
        </div>
      )}

      <div>
        <div style={SEC}>Season by Season</div>
        <div style={{display:'flex',flexDirection:'column',gap:5}}>
          {history.map(h=>(
            <div key={h.s} style={{display:'flex',alignItems:'center',gap:10}}>
              <div style={{width:52,fontSize:10,color:'#94a3b8',flexShrink:0}}>{h.s.replace('20','').replace('-','/')}</div>
              <div style={{width:78,fontSize:10,color:'#94a3b8',flexShrink:0}}>{(h.l||'').replace('England','Eng').replace('Scotland','Sco').replace(' ','')}</div>
              <div style={{width:22,fontSize:10,color:'#94a3b8',flexShrink:0,textAlign:'right'}}>{h.a}</div>
              <div style={{flex:1,background:'#0c1120',borderRadius:3,height:6}}>
                <div style={{width:`${h.sc!=null?Math.min(((h.sc-40)/55)*100,100):0}%`,height:'100%',borderRadius:3,background:h.sc!=null?scoreBandColor(h.sc):'#1e2d45'}}/>
              </div>
              <div style={{width:30,fontSize:11,fontWeight:700,color:h.sc!=null?scoreBandColor(h.sc):'#475569',textAlign:'right'}}>{h.sc!=null?h.sc:'—'}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{fontSize:10,color:'#334155',lineHeight:1.6,padding:'8px 10px',background:'#070a12',borderRadius:6,border:'1px solid #0d1220'}}>
        <strong style={{color:'#475569'}}>Methodology:</strong> Cohort matching on 9,210 career arcs. Same-league matches weighted 4×, same tier 2×, broader 1×. Fixed peak ages: CB:28, FB:26, CM:28, ATT:27, CF:27. PL players receive +4pt career premium.
      </div>
    </div>
  );
}

// ─── Similar Players — ported from ScoutBoard Pro (server.py /api/similar) ───
// Same feature sets and weights per role, same percentile-distance + league-
// strength-ratio adjustment. Not ported: the 30% standardized-value blend —
// the player JSON only ships pre-computed percentiles (plus a raw value string
// per metric), no raw pool to standardize against client-side, and per Matty's
// instruction this stays percentile-only rather than approximating a z-score.
// Raw metric names below match server.py's *_SIM_FEATURES exactly; METRIC_TO_LABEL
// maps each to the friendly label build_players.py's G_GROUPS stores them under
// (needed to look them up in seasonsDetail[season].g.A/D/P).
// SIM_FEATURES / SIM_WEIGHTS / METRIC_TO_LABEL now live in playerSimilarity.js (shared
// with the Similar Players calculator).
const UK_LEAGUES = ['England 1.','England 2.','England 3.','Scotland 1.'];
const SIM_MIN_MATCHED = 6; // minimum overlapping metrics required before a candidate counts

// Deterministic latest-season pick, so target and candidate are compared on the
// same-vintage season. Shared with the Scout Index metric filters.
const getSimSeasonDetail = latestSeasonDetail;

function simVector(sd, feats, labelMap){
  const pool=[...(sd.g?.A||[]),...(sd.g?.D||[]),...(sd.g?.P||[])];
  return feats.map(f=>{
    const lbl=labelMap[f];
    const item=pool.find(x=>x[0]===lbl);
    return item?Number(item[1]):null;
  });
}

function getSimilar(player, allPlayers, ukOnly, footFilter='any'){
  if(!allPlayers?.length) return [];
  const rk=player.roleKey;
  const feats=SIM_FEATURES[rk];
  if(!feats) return [];
  const weights=SIM_WEIGHTS[rk]||{};
  const labelMap=METRIC_TO_LABEL[rk]||{};
  const pSd=getSimSeasonDetail(player);
  if(!pSd) return [];
  const pVec=simVector(pSd,feats,labelMap);
  const tgtLs=LEAGUE_STRENGTHS[player.league]||1e-6;

  let pool=allPlayers.filter(c=>c.id!==player.id&&c.roleKey===rk);
  if(ukOnly) pool=pool.filter(c=>UK_LEAGUES.includes(c.league));
  if(footFilter==='same'){
    if(player.foot&&player.foot!=='unknown'&&player.foot!=='nan') pool=pool.filter(c=>c.foot===player.foot);
  } else if(footFilter==='left'||footFilter==='right'||footFilter==='both'){
    pool=pool.filter(c=>c.foot===footFilter);
  }

  const scored=[];
  for(const c of pool){
    const cSd=getSimSeasonDetail(c);
    if(!cSd) continue;
    const cVec=simVector(cSd,feats,labelMap);
    let sumSq=0,matched=0;
    for(let i=0;i<feats.length;i++){
      if(pVec[i]==null||cVec[i]==null) continue;
      const w=weights[feats[i]]||1;
      sumSq+=((pVec[i]-cVec[i])**2)*w;
      matched++;
    }
    if(matched<SIM_MIN_MATCHED) continue;
    scored.push({c,dist:Math.sqrt(sumSq/matched)});
  }
  if(!scored.length) return [];

  // Min-max normalize distance across the whole candidate pool, same as
  // server.py — this is what makes the % spread meaningfully (best match in
  // the pool sits near 100, worst near 0), rather than an arbitrary fixed
  // formula that clusters everyone in a narrow band.
  const dists=scored.map(s=>s.dist);
  const dMin=Math.min(...dists),dMax=Math.max(...dists);
  const range=dMax-dMin;

  return scored.map(({c,dist})=>{
    const rawSim=(1-(range>0?(dist-dMin)/range:0))*100;
    const candLs=Math.max(LEAGUE_STRENGTHS[c.league]||1e-6,1e-6);
    const ratio=Math.min(candLs/tgtLs,tgtLs/candLs);
    const adjSim=Math.round(rawSim*(0.8+0.2*ratio));
    return {...c,_sim:adjSim};
  })
  .sort((a,b)=>b._sim-a._sim)
  .slice(0,5);
}


// ─── League colour palette for career chart ───────────────────────────────────
const LEAGUE_COLORS = [
  '#3b7de8','#f59e0b','#22c55e','#a78bfa','#f97316','#ec4899',
  '#06b6d4','#84cc16','#e11d48','#8b5cf6','#14b8a6','#fb923c',
];

function CareerTab({ player, players }) {
  const isMobile=useIsMobile();
  const [view, setView] = React.useState('player');
  const [showForecast, setShowForecast] = React.useState(false);
  const [showScores, setShowScores] = React.useState(true);
  const [highlightPlayer, setHighlightPlayer] = React.useState(true);
  const [showTitle, setShowTitle] = React.useState(true);
  const [filterOutliers, setFilterOutliers] = React.useState(true);
  const [showCumul, setShowCumul] = React.useState(false);
  const [showCeiling, setShowCeiling] = React.useState(false);
  const [showCumulSquad, setShowCumulSquad] = React.useState(false);
  const [squadSection, setSquadSection] = React.useState('current');
  const canvasRef = useRef(null);
  const squadRef = useRef(null);

  const SEASON_ORDER = ['2018-19','2019-20','2020-21','2021-22','2022-23','2023-24','2024-25','2025-26'];
  const currentSeasonIdx = SEASON_ORDER.indexOf('2025-26');
  const currentAge = Number(player.age) || 25;

  const dedupHistory = React.useMemo(() => {
    const byS = {};
    (player.sh || []).forEach(h => {
      if (h.sc == null) return;
      if (!byS[h.s] || h.sc > byS[h.s].sc) byS[h.s] = h;
    });
    return Object.values(byS).sort((a, b) => {
      const ai = SEASON_ORDER.indexOf(a.s), bi = SEASON_ORDER.indexOf(b.s);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
  }, [player.sh]);

  const history = dedupHistory.filter(h => h.sc != null);
  const historyWithAge = history.map(h => {
    const idx = SEASON_ORDER.indexOf(h.s);
    const offset = idx === -1 ? 0 : idx - currentSeasonIdx;
    return { ...h, age: currentAge + offset };
  });

  const leagueList = [...new Set(historyWithAge.map(h => h.l).filter(Boolean))];
  const leagueColorMap = {};
  leagueList.forEach((l, i) => { leagueColorMap[l] = LEAGUE_COLORS[i % LEAGUE_COLORS.length]; });

  // ── Draw career chart ──────────────────────────────────────────────────────
  // ── Draw career chart ──────────────────────────────────────────────────────
  function drawCareer(canvas, W, H, dpr=1, forExport=false, showScores=true, showTitle=true, showCumul=false, showCeiling=false) {
    if (!canvas || history.length < 1) return;
    canvas.width = W * dpr; canvas.height = H * dpr;
    if (!forExport) { canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; }
    const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const fs = forExport ? 2.4 : 1;
    const titleH = (forExport && showTitle) ? 80*fs : 10;
    const pad = { t: forExport ? titleH+30 : 28, r: forExport?220:130, b: forExport?80:48, l: forExport?80:52 };
    const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;

    // Build cumulative score series using seasonsDetail for minutes weighting
    const sd = player.seasonsDetail || {};
    const rawPts = historyWithAge.filter(h => !h.displayOnly);

    // Compute cumulative score at each season point, anchored to player.careerScore at final point
    const cumulPts = rawPts.map((_, idx) => {
      const isLast = idx === rawPts.length - 1;
      if (isLast) return { ...rawPts[idx], sc: player.careerScore };
      const subset = rawPts.slice(0, idx + 1);
      let totalMins = 0, weightedSum = 0;
      subset.forEach(h => {
        const mins = (sd[h.s] && sd[h.s].minutes) ? sd[h.s].minutes : 500;
        weightedSum += h.sc * mins;
        totalMins += mins;
      });
      const cumScore = totalMins > 0 ? weightedSum / totalMins : rawPts[idx].sc;
      return { ...rawPts[idx], sc: Math.round(cumScore * 10) / 10 };
    });

    const pts = showCumul ? cumulPts : rawPts;
    const ceilingScore = showCeiling && player.potentialCeiling ? player.potentialCeiling : null;
    const allScores = [
      ...pts.map(p=>p.sc),
      ...(showForecast && player.potentialScore ? [player.potentialScore] : []),
      ...(ceilingScore ? [ceilingScore] : []),
    ];
    const scoreStep = 5;
    const minS = Math.floor((Math.min(...allScores) - 3) / scoreStep) * scoreStep;
    const maxS = Math.ceil((Math.max(...allScores) + 3) / scoreStep) * scoreStep;
    const ages = pts.map(p=>p.age);
    const minA = Math.min(...ages) - 0.5;
    const maxA = Math.max(...ages) + (showForecast ? 2.5 : 0.5);
    const xS = a => pad.l + ((a - minA) / (maxA - minA)) * pw;
    const yS = v => pad.t + ph - ((v - minS) / (maxS - minS || 1)) * ph;

    ctx.fillStyle = '#060b14'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#07101e'; ctx.fillRect(pad.l, pad.t, pw, ph);

    if (forExport && showTitle) {
      const nameParts = player.name.split(' ');
      const displayName = nameParts.length > 1 ? nameParts[0][0] + '. ' + nameParts.slice(1).join(' ') : player.name;
      let fontSize = 18*fs;
      ctx.font = `bold ${fontSize}px Inter,sans-serif`;
      while (ctx.measureText(displayName).width > pw * 0.7 && fontSize > 10*fs) { fontSize -= fs; ctx.font = `bold ${fontSize}px Inter,sans-serif`; }
      const titleY = 52*fs;
      const subtitleY = titleY + 26*fs;
      const separatorY = subtitleY + 16*fs;
      ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'left'; ctx.fillText(displayName, pad.l, titleY);
      ctx.fillStyle = '#64748b'; ctx.font = `${13*fs}px Inter,sans-serif`;
      const subtitle = showCumul ? displayName + ': Cumulative Career Score' : displayName + ': Career Trajectory';
      ctx.font = `${13*fs}px Inter,sans-serif`;
      ctx.fillStyle = '#64748b'; ctx.fillText(subtitle, pad.l, subtitleY);
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.l, separatorY); ctx.lineTo(pad.l + pw, separatorY); ctx.stroke();
    }

    // Tier lines — same blue->green->orange->grey palette as before, now sourced
    // from SCORE_TIERS (top 8 tiers, same scope as before: stops above National
    // League, same as the original always did) instead of a hand-typed copy.
    const TIER_PALETTE_CAREER = {88:'#1d4ed8',81:'#3b7de8',77:'#60a5fa',72:'#22c55e',68:'#a3e635',64:'#f59e0b',59:'#fb923c',55:'#94a3b8'};
    const TIER_LINES = SCORE_TIERS
      .filter(t => TIER_PALETTE_CAREER[t.min])
      .map(t => ({ score:t.min, label:t.short, color:TIER_PALETTE_CAREER[t.min] }));
    ctx.save(); ctx.beginPath(); ctx.rect(pad.l, pad.t, pw, ph); ctx.clip();
    TIER_LINES.forEach(t => {
      if (t.score <= minS || t.score >= maxS) return;
      ctx.setLineDash([7,5]); ctx.strokeStyle = t.color+'44'; ctx.lineWidth = forExport?2.5:1.2;
      ctx.beginPath(); ctx.moveTo(pad.l, yS(t.score)); ctx.lineTo(pad.l+pw, yS(t.score)); ctx.stroke(); ctx.setLineDash([]);
    });
    ctx.restore();
    TIER_LINES.forEach(t => {
      if (t.score <= minS || t.score >= maxS) return;
      ctx.fillStyle = t.color+'dd'; ctx.font=`${forExport?'bold ':''  }${9*fs}px Inter,sans-serif`; ctx.textAlign='left';
      ctx.fillText(t.label, pad.l+pw+12, yS(t.score)+4);
    });

    // Y grid + labels
    for (let v=minS; v<=maxS; v+=scoreStep) {
      const y=yS(v); if(y<pad.t-1||y>pad.t+ph+1) continue;
      ctx.strokeStyle='#0d1829'; ctx.lineWidth=forExport?1.5:0.7; ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(pad.l+pw,y); ctx.stroke();
      ctx.fillStyle='#6b7280'; ctx.font=`${10*fs}px Inter,sans-serif`; ctx.textAlign='right';
      ctx.fillText(v, pad.l-8, y+3.5);
    }

    // X grid + age labels
    const usedLabelX = [];
    for (let a=Math.ceil(minA); a<=Math.floor(maxA); a++) {
      const x=xS(a); if(x<pad.l||x>pad.l+pw) continue;
      ctx.strokeStyle='#0d1829'; ctx.lineWidth=forExport?1:0.5; ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(x,pad.t); ctx.lineTo(x,pad.t+ph); ctx.stroke();
      ctx.strokeStyle='#1e293b'; ctx.lineWidth=forExport?1.5:0.8;
      ctx.beginPath(); ctx.moveTo(x,pad.t+ph); ctx.lineTo(x,pad.t+ph+5); ctx.stroke();
      // Skip label if too close to another already drawn label
      const tooClose = usedLabelX.some(ux => Math.abs(ux - x) < 22*fs);
      if (!tooClose) {
        ctx.fillStyle='#6b7280'; ctx.font=`${11*fs}px Inter,sans-serif`; ctx.textAlign='center';
        ctx.fillText(String(a), x, pad.t+ph+18*fs);
        usedLabelX.push(x);
      }
    }

    // Axes border
    ctx.strokeStyle='#1e293b'; ctx.lineWidth=forExport?1.5:0.8; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(pad.l,pad.t); ctx.lineTo(pad.l,pad.t+ph); ctx.lineTo(pad.l+pw,pad.t+ph); ctx.stroke();

    // Fill
    if (pts.length>=2) {
      ctx.save(); ctx.beginPath(); ctx.rect(pad.l,pad.t,pw,ph); ctx.clip();
      ctx.beginPath(); ctx.moveTo(xS(pts[0].age),pad.t+ph);
      pts.forEach(p=>ctx.lineTo(xS(p.age),yS(p.sc)));
      ctx.lineTo(xS(pts[pts.length-1].age),pad.t+ph); ctx.closePath();
      const grad=ctx.createLinearGradient(0,pad.t,0,pad.t+ph);
      grad.addColorStop(0,'rgba(59,125,232,0.13)'); grad.addColorStop(1,'rgba(59,125,232,0.01)');
      ctx.fillStyle=grad; ctx.fill(); ctx.restore();
    }

    // Line
    if (pts.length>=2) {
      ctx.beginPath(); ctx.moveTo(xS(pts[0].age),yS(pts[0].sc));
      pts.forEach((p,i)=>{ if(i>0) ctx.lineTo(xS(p.age),yS(p.sc)); });
      ctx.strokeStyle='#3b7de8'; ctx.lineWidth=forExport?3.5:2.5;
      ctx.lineJoin='round'; ctx.lineCap='round'; ctx.setLineDash([]); ctx.stroke();
    }

    // Forecast
    if (showForecast&&player.potentialScore&&pts.length>=1) {
      const last=pts[pts.length-1];
      const peakAge=player.estPeakAge&&player.estPeakAge>last.age?player.estPeakAge:last.age+2;
      const fAge=peakAge, fScore=Math.min(player.potentialScore,maxS-1);
      const lx=xS(last.age),ly=yS(last.sc);
      // Clamp forecast x to plot right edge minus small margin
      const rawFx=xS(fAge), fx=Math.min(rawFx, pad.l+pw-20*fs), fy=yS(fScore);
      ctx.setLineDash([8,6]); ctx.beginPath(); ctx.moveTo(lx,ly); ctx.lineTo(fx,fy);
      ctx.strokeStyle='#22c55e'; ctx.lineWidth=forExport?3:2; ctx.lineCap='round'; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(fx,fy,forExport?10:7,0,Math.PI*2); ctx.fillStyle='#22c55e'; ctx.fill();
      ctx.strokeStyle='#060b14'; ctx.lineWidth=forExport?3:2; ctx.stroke();
      ctx.font=`bold ${10*fs}px Inter,sans-serif`; ctx.textAlign='center';
      ctx.strokeStyle='#060b14'; ctx.lineWidth=3.5*fs; ctx.lineJoin='round';
      ctx.strokeText('Pot '+fScore.toFixed(0),fx,fy-15*fs); ctx.fillStyle='#22c55e'; ctx.fillText('Pot '+fScore.toFixed(0),fx,fy-15*fs);
      // Only show forecast age label if not too close to an existing axis label
      const fAgeX = fx;
      const nearAxisLabel = usedLabelX.some(ux => Math.abs(ux - fAgeX) < 22*fs);
      if (!nearAxisLabel) {
        ctx.fillStyle='#22c55e'; ctx.font=`${10*fs}px Inter,sans-serif`; ctx.textAlign='center';
        ctx.fillText(String(fAge), fAgeX, pad.t+ph+18*fs);
      }
    }

    // Ceiling line + dot
    if (showCeiling && player.potentialCeiling && pts.length >= 1) {
      const last=pts[pts.length-1];
      const cAge=player.estPeakAge&&player.estPeakAge>last.age?player.estPeakAge:last.age+2;
      const cScore=Math.min(player.potentialCeiling, maxS-1);
      const lx2=xS(last.age), ly2=yS(last.sc);
      const rawCx=xS(cAge), cx=Math.min(rawCx, pad.l+pw-20*fs), cy=yS(cScore);
      ctx.setLineDash([4,4]); ctx.beginPath(); ctx.moveTo(lx2,ly2); ctx.lineTo(cx,cy);
      ctx.strokeStyle='#a78bfa'; ctx.lineWidth=forExport?2.5:1.8; ctx.lineCap='round'; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(cx,cy,forExport?9:6,0,Math.PI*2); ctx.fillStyle='#a78bfa'; ctx.fill();
      ctx.strokeStyle='#060b14'; ctx.lineWidth=forExport?2:1.5; ctx.stroke();
      ctx.font=`bold ${10*fs}px Inter,sans-serif`; ctx.textAlign='center';
      ctx.strokeStyle='#060b14'; ctx.lineWidth=3*fs; ctx.lineJoin='round';
      ctx.strokeText('Ceil '+cScore.toFixed(0),cx,cy-14*fs);
      ctx.fillStyle='#a78bfa'; ctx.fillText('Ceil '+cScore.toFixed(0),cx,cy-14*fs);
    }

    // Dots
    pts.forEach(p=>{
      const x=xS(p.age),y=yS(p.sc),col=leagueColorMap[p.l]||'#3b7de8';
      ctx.beginPath(); ctx.arc(x,y,forExport?10:7,0,Math.PI*2); ctx.fillStyle=col; ctx.fill();
      ctx.strokeStyle='#060b14'; ctx.lineWidth=forExport?2.5:1.8; ctx.stroke();
    });

    // Score labels
    if (showScores) {
      pts.forEach(p=>{
        const x=xS(p.age),y=yS(p.sc);
        ctx.font=`bold ${11*fs}px Inter,sans-serif`; ctx.textAlign='center';
        ctx.strokeStyle='#060b14'; ctx.lineWidth=4*fs; ctx.lineJoin='round';
        ctx.strokeText(p.sc.toFixed(0),x,y-14*fs); ctx.fillStyle='#f1f5f9'; ctx.fillText(p.sc.toFixed(0),x,y-14*fs);
      });
    }

    // Axis labels
    ctx.fillStyle='#374151'; ctx.font=`${9*fs}px Inter,sans-serif`; ctx.textAlign='center';
    ctx.fillText('Age', pad.l+pw/2, pad.t+ph+34*fs);
    ctx.save(); ctx.translate(pad.l-38*fs,pad.t+ph/2); ctx.rotate(-Math.PI/2);
    ctx.textAlign='center'; ctx.fillText('Score',0,0); ctx.restore();
  }

  function drawSquad(canvas, W, H, dpr=1, forExport=false, highlightMe=true, showTitle=true, filterOutliers=true, showCumulSquad=false) {
    if (!canvas) return;
    let teamPlayers=(players||[]).filter(p=>p.team===player.team&&p.careerScore!=null&&p.potentialScore!=null);
    if(teamPlayers.length===0) return;

    // Outlier filter — 2 SD below mean
    if (filterOutliers && teamPlayers.length > 4) {
      const isCV=squadSection==='current';
      const sc=teamPlayers.map(p=>isCV?p.careerScore:p.potentialScore);
      const mean=sc.reduce((a,b)=>a+b,0)/sc.length;
      const std=Math.sqrt(sc.map(v=>(v-mean)**2).reduce((a,b)=>a+b,0)/sc.length);
      teamPlayers=teamPlayers.filter(p=>(isCV?p.careerScore:p.potentialScore)>=mean-2*std);
    }

    // For cumulative score mode, compute cumul score per player using their sh + seasonsDetail
    const getScore = (p) => {
      if (!showCumulSquad) return squadSection==='current' ? p.careerScore : p.potentialScore;
      // Compute cumulative weighted score using all sh seasons
      const pSd = p.seasonsDetail || {};
      const pts = (p.sh||[]).filter(h=>h.sc!=null&&!h.displayOnly);
      if (!pts.length) return p.careerScore;
      let totalMins=0, weightedSum=0;
      pts.forEach(h=>{
        const mins=(pSd[h.s]&&pSd[h.s].minutes)?pSd[h.s].minutes:500;
        weightedSum+=h.sc*mins; totalMins+=mins;
      });
      return totalMins>0 ? Math.round((weightedSum/totalMins)*10)/10 : p.careerScore;
    };

    canvas.width=W*dpr; canvas.height=H*dpr;
    if(!forExport){canvas.style.width=W+'px'; canvas.style.height=H+'px';}
    const ctx=canvas.getContext('2d'); ctx.scale(dpr,dpr);
    ctx.clearRect(0,0,W,H);
    const fs=forExport?2.4:1;
    const isCurrentView=squadSection==='current';
    const titleH=(forExport&&showTitle)?80*fs:10;
    const pad={t:forExport?titleH+30:32, r:forExport?220:130, b:forExport?80:48, l:forExport?80:52};
    const pw=W-pad.l-pad.r, ph=H-pad.t-pad.b;

    const ages=teamPlayers.map(p=>Number(p.age));
    const scores=teamPlayers.map(p=>getScore(p));
    const minA=Math.min(...ages)-0.5, maxA=Math.max(...ages)+0.5;
    const scoreStep=5;
    const rawMinS=Math.min(...scores), rawMaxS=Math.max(...scores);
    const minS=Math.floor((rawMinS-2)/scoreStep)*scoreStep;
    const maxS=Math.ceil((rawMaxS+2)/scoreStep)*scoreStep;
    const xS=a=>pad.l+((a-minA)/(maxA-minA))*pw;
    const yS=v=>pad.t+ph-((v-minS)/(maxS-minS||1))*ph;

    // Used to be a literal unimported duplicate of constants.js's SCORE_DOT_STEPS —
    // exactly the hand-sync drift that file's own comment warned about. Single
    // source now.
    const scoreColor=v=>tierLineColor(v);

    ctx.fillStyle='#060b14'; ctx.fillRect(0,0,W,H);
    ctx.fillStyle='#07101e'; ctx.fillRect(pad.l,pad.t,pw,ph);

    if(forExport&&showTitle){
      let fontSize=18*fs;
      ctx.font=`bold ${fontSize}px Inter,sans-serif`;
      const abilityLabel = showCumulSquad ? 'Cumulative Score' : (isCurrentView?'Current Ability':'Potential Ability');
      const fullTitle = player.team + ': ' + abilityLabel;
      while(ctx.measureText(fullTitle).width>pw*0.8&&fontSize>10*fs){fontSize-=fs;ctx.font=`bold ${fontSize}px Inter,sans-serif`;}
      const titleY=48*fs, separatorY=titleY+20*fs;
      ctx.fillStyle='#f8fafc'; ctx.textAlign='left'; ctx.fillText(fullTitle,pad.l,titleY);
      ctx.strokeStyle='#1e293b'; ctx.lineWidth=1;
      ctx.beginPath(); ctx.moveTo(pad.l,separatorY); ctx.lineTo(pad.l+pw,separatorY); ctx.stroke();
    }

    // Tier lines — this palette happens to already equal SCORE_TIERS' own colour
    // per tier (both are the green->yellow->red SCORE_DOT_STEPS progression), so
    // this reads straight from the one table now instead of a hand-typed copy.
    const TIER_LINES=SCORE_TIERS
      .filter(t=>t.min>=55)
      .map(t=>({score:t.min,label:t.short,color:t.color}));
    ctx.save(); ctx.beginPath(); ctx.rect(pad.l,pad.t,pw,ph); ctx.clip();
    TIER_LINES.forEach(t=>{
      if(t.score<=minS||t.score>=maxS) return;
      ctx.setLineDash([7,5]); ctx.strokeStyle=t.color+'55'; ctx.lineWidth=forExport?2.5:1.4;
      ctx.beginPath(); ctx.moveTo(pad.l,yS(t.score)); ctx.lineTo(pad.l+pw,yS(t.score)); ctx.stroke(); ctx.setLineDash([]);
    });
    ctx.restore();
    TIER_LINES.forEach(t=>{
      if(t.score<=minS||t.score>=maxS) return;
      ctx.fillStyle=t.color+'dd'; ctx.font=`${forExport?'bold ':''  }${9*fs}px Inter,sans-serif`; ctx.textAlign='left';
      ctx.fillText(t.label,pad.l+pw+12,yS(t.score)+4);
    });

    // Y grid + labels
    for(let v=minS;v<=maxS;v+=scoreStep){
      const y=yS(v); if(y<pad.t-1||y>pad.t+ph+1) continue;
      ctx.strokeStyle='#0d1829'; ctx.lineWidth=forExport?1.5:0.7; ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(pad.l+pw,y); ctx.stroke();
      ctx.fillStyle='#6b7280'; ctx.font=`${10*fs}px Inter,sans-serif`; ctx.textAlign='right';
      ctx.fillText(v,pad.l-8,y+3.5);
    }

    // X grid + age labels
    for(let a=Math.ceil(minA);a<=Math.floor(maxA);a++){
      const x=xS(a); if(x<pad.l||x>pad.l+pw) continue;
      ctx.strokeStyle='#0d1829'; ctx.lineWidth=forExport?1:0.5; ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(x,pad.t); ctx.lineTo(x,pad.t+ph); ctx.stroke();
      ctx.strokeStyle='#1e293b'; ctx.lineWidth=forExport?1.5:0.8;
      ctx.beginPath(); ctx.moveTo(x,pad.t+ph); ctx.lineTo(x,pad.t+ph+5); ctx.stroke();
      ctx.fillStyle='#4b5563'; ctx.font=`${10*fs}px Inter,sans-serif`; ctx.textAlign='center';
      ctx.fillText(String(a),x,pad.t+ph+18*fs);
    }

    // Axes border
    ctx.strokeStyle='#1e293b'; ctx.lineWidth=forExport?1.5:0.8; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(pad.l,pad.t); ctx.lineTo(pad.l,pad.t+ph); ctx.lineTo(pad.l+pw,pad.t+ph); ctx.stroke();

    // Build label data — smart label placement
    const dotR=(forExport?9:6)*fs;
    const lblData=teamPlayers.map(p=>{
      const sc=getScore(p);
      const x=xS(Number(p.age)), y=yS(sc);
      const isThis=highlightMe&&p.name===player.name;
      const surname=p.name.split(' ').slice(-1)[0];
      // Place label right of dot by default, flip left if near right edge
      const labelW = surname.length * 7 * fs;
      const nearRight = (x + dotR + 5 + labelW) > (pad.l + pw - 10*fs);
      const initLx = nearRight ? x - dotR - 5 - labelW : x + dotR + 5;
      const initAlign = nearRight ? 'left' : 'left';
      return {x,y,sc,surname,isThis,lx:initLx,ly:y+4,dimmed:highlightMe&&p.name!==player.name,flipLeft:nearRight};
    });

    // Multi-pass nudge — push vertically AND horizontally if needed
    for(let pass=0;pass<10;pass++){
      for(let i=0;i<lblData.length;i++){
        for(let j=i+1;j<lblData.length;j++){
          const a=lblData[i],b=lblData[j];
          const dx=Math.abs(a.lx-b.lx), dy=Math.abs(a.ly-b.ly);
          const overlapX=dx<72*fs, overlapY=dy<13*fs;
          if(overlapX&&overlapY){
            const pushY=(13*fs-dy)/2+1;
            if(a.y>=b.y){a.ly+=pushY;b.ly-=pushY;}else{b.ly+=pushY;a.ly-=pushY;}
          }
        }
      }
    }

    // Draw connector lines for labels pushed far from dot
    lblData.forEach(({x,y,lx,ly,dimmed,flipLeft})=>{
      const anchorX = flipLeft ? x - dotR : x + dotR;
      const dist=Math.sqrt((lx-anchorX)**2+(ly-4-y)**2);
      if(dist>18*fs){
        ctx.globalAlpha=dimmed?0.15:0.25;
        ctx.strokeStyle='#94a3b8'; ctx.lineWidth=0.8*fs; ctx.setLineDash([3,3]);
        ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(lx,ly-4); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha=1;
      }
    });

    // Dots
    teamPlayers.forEach(p=>{
      const sc=getScore(p);
      const x=xS(Number(p.age)),y=yS(sc),col=scoreColor(sc);
      const isThis=highlightMe&&p.name===player.name;
      const dimmed=highlightMe&&p.name!==player.name;
      ctx.globalAlpha=dimmed?0.3:1;
      ctx.beginPath(); ctx.arc(x,y,isThis?dotR*1.15:dotR,0,Math.PI*2); ctx.fillStyle=col; ctx.fill();
      ctx.strokeStyle=isThis?'#ffffff':'#060b14'; ctx.lineWidth=isThis?2.5*fs:1.5*fs; ctx.stroke();
      ctx.globalAlpha=1;
    });

    // Labels
    lblData.forEach(({x,lx,ly,surname,isThis,dimmed,flipLeft})=>{
      ctx.font=`${isThis?'bold ':''}${(isThis?10:9)*fs}px Inter,sans-serif`;
      ctx.globalAlpha=dimmed?0.25:1;
      ctx.strokeStyle='#060b14'; ctx.lineWidth=3.5*fs; ctx.lineJoin='round';
      ctx.textAlign='left';
      // Clamp label so it stays within plot bounds
      const labelW2 = ctx.measureText(surname).width;
      const clampedLx = flipLeft
        ? Math.max(pad.l + 2, lx)
        : Math.min(lx, pad.l + pw - labelW2 - 8*fs);
      ctx.strokeText(surname,clampedLx,ly); ctx.fillStyle=isThis?'#ffffff':'#d1d5db'; ctx.fillText(surname,clampedLx,ly);
      ctx.globalAlpha=1;
    });

    // Axis titles
    ctx.fillStyle='#374151'; ctx.font=`${9*fs}px Inter,sans-serif`; ctx.textAlign='center';
    ctx.fillText('Age',pad.l+pw/2,pad.t+ph+34*fs);
    ctx.save(); ctx.translate(pad.l-38*fs,pad.t+ph/2); ctx.rotate(-Math.PI/2);
    ctx.textAlign='center'; ctx.fillText(showCumulSquad?'Cumulative Score':isCurrentView?'Current Score':'Potential Score',0,0); ctx.restore();
  }

  // ── useEffect: career ──────────────────────────────────────────────────────
  useEffect(()=>{
    if(view!=='player') return;
    const canvas=canvasRef.current;
    if(!canvas) return;
    const W=canvas.offsetWidth||500, H=260;
    drawCareer(canvas, W, H, window.devicePixelRatio||1, false, showScores, showTitle, showCumul, showCeiling);
  },[view,historyWithAge,showForecast,showScores,showTitle,showCumul,showCeiling,leagueColorMap]);

  // ── useEffect: squad ───────────────────────────────────────────────────────
  useEffect(()=>{
    if(view!=='squad') return;
    const canvas=squadRef.current;
    if(!canvas) return;
    const W=canvas.offsetWidth||500, H=340;
    drawSquad(canvas, W, H, window.devicePixelRatio||1, false, highlightPlayer, showTitle, filterOutliers, showCumulSquad);
  },[view,squadSection,players,player,highlightPlayer,showTitle,filterOutliers,showCumulSquad]);

  // ── Download 1920×1080 ─────────────────────────────────────────────────────
  function handleDownload() {
    const offscreen=document.createElement('canvas');
    if(view==='player') {
      drawCareer(offscreen, 1920, 1080, 1, true, showScores, showTitle, showCumul, showCeiling);
    } else {
      drawSquad(offscreen, 1920, 1080, 1, true, highlightPlayer, showTitle, filterOutliers, showCumulSquad);
    }
    const chartName=(view==='player'?player.name.replace(/\s+/g,'_')+'_career':player.team.replace(/\s+/g,'_')+'_squad')+'_chart.png';
    deliverPng(offscreen.toDataURL('image/png'), chartName);
  }

  const LeagueLegend=()=>(<div style={{display:'flex',flexWrap:'wrap',gap:'6px 12px',marginTop:8}}>
    {leagueList.map(l=>(<div key={l} style={{display:'flex',alignItems:'center',gap:5}}>
      <div style={{width:8,height:8,borderRadius:'50%',background:leagueColorMap[l],flexShrink:0}}/>
      <span style={{fontSize:10,color:'#64748b'}}>{l}</span>
    </div>))}
  </div>);

  const PosLegend=()=>(<div style={{display:'flex',flexWrap:'wrap',gap:'6px 12px',marginTop:8}}>
    {Object.entries(POS_COLORS).map(([k,c])=>(<div key={k} style={{display:'flex',alignItems:'center',gap:5}}>
      <div style={{width:8,height:8,borderRadius:'50%',background:c,flexShrink:0}}/>
      <span style={{fontSize:10,color:'#64748b'}}>{k}</span>
    </div>))}
  </div>);

  return (
    <div style={{display:'flex',flexDirection:'column',gap:16}}>

      {/* Top bar — view toggles + download */}
      <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
        {[['player','📈 Player Career'],['squad','👥 Squad View']].map(([v,label])=>(
          <button key={v} onClick={()=>setView(v)} style={{
            padding:'5px 14px',borderRadius:6,fontSize:11,fontWeight:700,cursor:'pointer',border:'none',
            background:view===v?'#3b7de8':'#0d1624',color:view===v?'#fff':'#64748b',
          }}>{label}</button>
        ))}
        <button onClick={handleDownload} style={{
          marginLeft:'auto',padding:'5px 14px',borderRadius:6,fontSize:11,fontWeight:700,
          cursor:'pointer',border:'1px solid #1e2d45',background:'#0d1624',color:'#94a3b8',
          display:'flex',alignItems:'center',gap:5,
        }}>⬇ Download 1920×1080</button>
      </div>

      {/* Player Career */}
      {view==='player'&&(<>
        <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <div style={{...SEC,marginBottom:0}}>Career Score by Age</div>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={showForecast} onChange={e=>setShowForecast(e.target.checked)} style={{accentColor:'#22c55e'}}/>
            Show Forecast
          </label>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer'}}>
            <input type="checkbox" checked={showScores} onChange={e=>setShowScores(e.target.checked)} style={{accentColor:'#3b7de8'}}/>
            Show Scores
          </label>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer'}}>
            <input type="checkbox" checked={showTitle} onChange={e=>setShowTitle(e.target.checked)} style={{accentColor:'#3b7de8'}}/>
            Show Title
          </label>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer'}}>
            <input type="checkbox" checked={showCumul} onChange={e=>setShowCumul(e.target.checked)} style={{accentColor:'#a78bfa'}}/>
            Cumulative
          </label>
          {player.potentialCeiling&&<label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer'}}>
            <input type="checkbox" checked={showCeiling} onChange={e=>setShowCeiling(e.target.checked)} style={{accentColor:'#a78bfa'}}/>
            Show Ceiling
          </label>}
        </div>
        {history.length<1
          ?<div style={{color:'#475569',fontSize:12}}>No career data available.</div>
          :<>
            <div style={{background:'#07090f',borderRadius:8,padding:'8px 4px 2px',border:'1px solid #0d1220'}}>
              <canvas ref={canvasRef} style={{display:'block',width:'100%',height:260,borderRadius:6}}/>
            </div>
            <div style={{display:'grid',gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(3,1fr)',gap:8}}>
              {[
                {label:'Career Score',val:player.careerScore,color:scoreBandColor(player.careerScore)},
                {label:'Peak Score',val:player.peakScore,color:scoreBandColor(player.peakScore)},
                {label:'Potential',val:player.potentialScore,color:scoreBandColor(player.potentialScore)},
              ].map(({label,val,color})=>(
                <div key={label} style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:8,padding:'10px',textAlign:'center'}}>
                  <div style={{fontSize:8,fontWeight:700,color:'#475569',letterSpacing:'0.1em',textTransform:'uppercase',marginBottom:4}}>{label}</div>
                  <div style={{fontSize:20,fontWeight:800,color,lineHeight:1}}>{typeof val==='number'?val.toFixed(1):'—'}</div>
                  <div style={{fontSize:9,color:'#475569',marginTop:2}}>{typeof val==='number'?scoreLabel(val):''}</div>
                </div>
              ))}
            </div>
          </>
        }
      </>)}

      {/* Squad View */}
      {view==='squad'&&(<>
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
          <div style={{display:'flex',gap:6}}>
            {[['current','Current Ability'],['potential','Potential Ability']].map(([s,label])=>(
              <button key={s} onClick={()=>setSquadSection(s)} style={{
                padding:'5px 12px',borderRadius:6,fontSize:11,fontWeight:700,cursor:'pointer',border:'none',
                background:squadSection===s?'#1e2d45':'#0d1624',color:squadSection===s?'#e2e8f4':'#64748b',
              }}>{label}</button>
            ))}
          </div>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={highlightPlayer} onChange={e=>setHighlightPlayer(e.target.checked)} style={{accentColor:'#3b7de8'}}/>
            Highlight Me
          </label>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer'}}>
            <input type="checkbox" checked={filterOutliers} onChange={e=>setFilterOutliers(e.target.checked)} style={{accentColor:'#f59e0b'}}/>
            Filter Outliers
          </label>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer'}}>
            <input type="checkbox" checked={showTitle} onChange={e=>setShowTitle(e.target.checked)} style={{accentColor:'#3b7de8'}}/>
            Show Title
          </label>
          <label style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',cursor:'pointer'}}>
            <input type="checkbox" checked={showCumulSquad} onChange={e=>setShowCumulSquad(e.target.checked)} style={{accentColor:'#a78bfa'}}/>
            Cumulative
          </label>
        </div>
        <div style={{background:'#07090f',borderRadius:8,padding:'8px 4px 2px',border:'1px solid #0d1220'}}>
          <canvas ref={squadRef} style={{display:'block',width:'100%',height:340,borderRadius:6}}/>
        </div>
        <div style={{display:'flex',flexDirection:'column',gap:4}}>
          {(players||[])
            .filter(p=>p.team===player.team&&p.careerScore!=null)
            .sort((a,b)=>squadSection==='current'?b.careerScore-a.careerScore:b.potentialScore-a.potentialScore)
            .slice(0,25)
            .map(p=>{
              const score=squadSection==='current'?p.careerScore:p.potentialScore;
              const isThis=p.name===player.name;
              return(
                <div key={p.name} style={{display:'flex',alignItems:'center',gap:8,padding:'5px 8px',borderRadius:6,background:isThis?'#0e2040':'#0a1220',border:isThis?'1px solid #3b7de8':'1px solid transparent'}}>
                  <div style={{width:8,height:8,borderRadius:'50%',background:POS_COLORS[p.roleKey]||'#94a3b8',flexShrink:0}}/>
                  <div style={{flex:1,fontSize:11,color:isThis?'#93c5fd':'#c8d4e8',fontWeight:isThis?700:400}}>{p.name}</div>
                  <div style={{fontSize:10,color:'#475569',width:30}}>{p.roleKey}</div>
                  <div style={{width:80,background:'#0c1120',borderRadius:3,height:5}}>
                    <div style={{width:`${Math.min(((score-40)/50)*100,100)}%`,height:'100%',borderRadius:3,background:scoreBandColor(score)}}/>
                  </div>
                  <div style={{fontSize:12,fontWeight:700,color:scoreBandColor(score),width:32,textAlign:'right'}}>{score!=null?score.toFixed(0):'—'}</div>
                </div>
              );
            })}
        </div>
      </>)}
    </div>
  );
}


export default function PlayerCard({player,players,onClose,onOpenPlayer=null,rawMode:rawModeProp=false,styleScoreMode='career',seasonRankFor=null,rankMinMins=500,physicalData=null,physPoolMode='own',physBenchmarkMode=null,physBenchmarkLeagues=null,physAllOutfield=false,onNeedFullGroup=null}) {
  const isMobile=useIsMobile();
  // Duplicates build_players.py's SEASON_ORDER (backend source of truth) — keep in sync
  // each season transition, same as the lists in PlayerScoutingCard.js/QuickCard.js.
  // (constants.js's SEASON_RECENCY_ORDER now covers calendar-year labels and could
  // replace these; not migrated yet.)
  const SEASON_ORDER_ARR=['2026-27','2026','2025-26','2025','2024-25','2024','2023-24','2023','2022-23','2022','2021-22','2021','2020-21','2020','2019-20','2018-19'];
  // Build selectable options from allSeasonsSummary standard rows, deduped by season+league
  const allStdRows=(()=>{
    const seen=new Set();
    // Hidden and youth leagues have full seasonsDetail entries (stats,
    // percentiles, roles) built by the pipeline exactly like standard
    // leagues — only international/continental rows lack them. Restricting
    // this to 'standard' left hidden/youth-only players with no selectable
    // season at all, so sd resolved to {} and the whole percentiles/stats
    // block rendered empty while top-level role scores (which don't depend
    // on sd) kept showing — that was the "role scores but no stats" bug.
    return (player.allSeasonsSummary||[])
      .filter(s=>(s.type==='standard'||s.type==='hidden'||s.type==='youth'||!s.type)&&SEASON_ORDER_ARR.includes(s.s))
      .filter(s=>{const k=`${s.s}||${s.l}`;if(seen.has(k))return false;seen.add(k);return true;})
      .sort((a,b)=>{const ai=SEASON_ORDER_ARR.indexOf(a.s),bi=SEASON_ORDER_ARR.indexOf(b.s);return (ai===-1?99:ai)-(bi===-1?99:bi);});
  })();
  // Default season: the newest row that actually has a score behind it, not just
  // the newest row that EXISTS — a brand-new season can ship a display-only
  // placeholder row (team/league known, no score yet) before a player's first
  // qualifying match, which used to win by sitting at allStdRows[0] regardless
  // and showed "Score: — · —" on open. Still fully pickable by hand via the
  // season tabs below — this only changes the automatic default.
  const firstScoredStdRow=allStdRows.find(r=>{
    const m=(player.seasonsDetailAll||[]).find(x=>x.season===r.s&&x.league===r.l);
    const d=m||(player.seasonsDetail||{})[r.s];
    return d&&d.score!=null;
  });
  // selS = "season||league" e.g. "2025-26||Czech1."
  const defaultSelS=firstScoredStdRow?`${firstScoredStdRow.s}||${firstScoredStdRow.l}`:(allStdRows.length>0?`${allStdRows[0].s}||${allStdRows[0].l}`:'');
  const [selS,setSelS]=useState(defaultSelS);
  const [simFootFilter,setSimFootFilter]=useState('any');
  // Similar Players / PlayerSimilarCalc both compare the subject against every
  // other player in the group, which on mobile forces a ~140-230MB full-tier
  // group fetch (see App.js's wantsCrossPlayerData) — unlike every other tab
  // here, which only ever needs the subject's own (now cheaply bucket-fetched)
  // data. Collapsed by default on mobile so a plain profile glance never pays
  // for it; desktop is unchanged (always expanded, matching prior behaviour).
  const [simExpanded,setSimExpanded]=useState(!isMobile);
  const expandSim=()=>{ setSimExpanded(true); onNeedFullGroup&&onNeedFullGroup(); };
  const selSParts=selS.split('||');
  const selSKey=selSParts[0]||'';
  const selSLeague=selSParts[1]||'';
  const [tab,setTab]=useState('profile');
  const [physCompareOpen,setPhysCompareOpen]=useState(false);
  const [physBenchmarkOpen,setPhysBenchmarkOpen]=useState(false);
  const [grpTab,setGrpTab]=useState('A');
  const [rawModeLocal,setRawModeLocal]=useState(false);
  const [showScoutingCard,setShowScoutingCard]=useState(false);
  const [showQuickCard,setShowQuickCard]=useState(false);
  const [showScoutingView,setShowScoutingView]=useState(false);
  const [showFollowUp,setShowFollowUp]=useState(false);
  const [showNextMoveSheet,setShowNextMoveSheet]=useState(false);
  const [showPlayerPager,setShowPlayerPager]=useState(false);
  const [showExportMenu,setShowExportMenu]=useState(false);
  const rawMode = rawModeProp || rawModeLocal; // external prop takes precedence
  // sd must resolve the SAME season+league entry the user actually selected via
  // the tabs — seasonsDetail[season] alone only ever holds one club per season
  // (breaks for players with two entries in the same season, e.g. a January
  // transfer). seasonsDetailAll holds every season+club row undeduped; match on
  // both season and league, same as selectedRow below. Falls back to the old
  // singular lookup for data built before seasonsDetailAll existed.
  const sdAllMatch=(player.seasonsDetailAll||[]).find(r=>r.season===selSKey&&r.league===selSLeague);
  const sd=sdAllMatch||(player.seasonsDetail||{})[selSKey]||{};
  // Find the matching allSeasonsSummary row for accurate team/league/score display
  const selectedRow=allStdRows.find(r=>r.s===selSKey&&r.l===selSLeague)||allStdRows.find(r=>r.s===selSKey)||{};
  // Raw scores: simple average of sh season scores (no ls weighting)
  // Raw scores: stored during data build as true league-relative (no ls weighting)
  const rawCareer = rawMode ? (player.careerRaw??player.careerScore) : player.careerScore;
  const rawPeak   = rawMode ? (player.peakRaw??player.peakScore) : player.peakScore;
  const rawPot    = rawMode ? Math.min((player.careerRaw??player.careerScore)*1.05+2,94) : (player.potentialScore||player.careerScore);
  // Which season the Peak Score card's number actually came from — same
  // highest-`.score` lookup PlayerPager.js's own peakSeasonRow() does.
  const peakSeasonEntry = (player.seasonsDetailAll||[]).filter(s=>s&&s.score!=null)
    .reduce((a,b)=>(!a||b.score>a.score?b:a), null);
  const peakSeasonLabel = peakSeasonEntry && peakSeasonEntry.season;
  // In raw mode, league strength for star calculation = 100 (don't apply league context to stars)
  // In normal mode, stars use absolute scale as always
  const seasonRoles=sd.roles||{};
  const roles=Object.keys(seasonRoles).length>0 ? seasonRoles : (player.latestRoles||player.roleCareerScores||{});
  // The hexagon's own role set (QC_ROLES), NOT `roles` above — `roles`/sd.roles is a
  // different, coarser 3-bucket app set. Career blend (default) reads
  // player.qcRoleCareerScores (falling back to qcLatestRoles), same source QuickCard's
  // hexagon uses, so these numbers can never disagree with the QuickCard's. "This
  // season" (styleScoreMode prop, one toggle shared with the sidebar Style filter and
  // the QuickCard hexagon) reads sd.qcRoles instead — the Profile's OWN currently
  // selected season tab's per-season hexagon scores — null when that season has none,
  // shown as "—" rather than silently falling back to career. Each key already carries
  // whichever of the two names a given CM actually has (Anchor vs Destroyer) straight
  // from the data — the pipeline only ever writes one of the two per player — so no
  // extra renaming is needed to match the hexagon either way.
  const qcRoles=styleScoreMode==='season' ? (sd.qcRoles||null) : (player.qcRoleCareerScores||player.qcLatestRoles||null);
  const qcSortedRoles=Object.entries(qcRoles||{}).filter(([,v])=>v!=null).sort((a,b)=>b[1]-a[1]);

  // ── Physical (Pipeline\build_physical.py / physical.json) ──────────────────
  // Always shown when the player has a record for any season — not gated by
  // the sidebar's Physical toggle, which only affects the main list. Season:
  // whichever the tabs above have selected (selSKey) when it has a physical
  // record, else the newest season that does, newest-first — same fallback
  // style seasonRowForCtx uses elsewhere, just against physical.json's own
  // id->season map instead of player.sh.
  const physRecord=React.useMemo(()=>{
    if(!physicalData) return null;
    const direct=physicalFor(physicalData,player.id,selSKey);
    if(direct) return {...direct,season:selSKey};
    for(const s of SEASON_ORDER_ARR){
      const r=physicalFor(physicalData,player.id,s);
      if(r) return {...r,season:s};
    }
    return null;
  },[physicalData,player.id,selSKey]);
  // Every league that has a same-position, same-season physical reading
  // somewhere in `players` — the choices offered for "compare against other
  // leagues" below. Resolved from each candidate's own season row (q.sh),
  // not their current league, so a player who's since moved still counts
  // for the season being compared. Checked against physicalData itself
  // (not just roster membership), or most leagues would offer an empty
  // (n=0) comparison — most clubs have a CF on the books with no Sofascore
  // physical reading at all.
  const physCompareOptions=React.useMemo(()=>{
    if(!physRecord||!player.roleKey) return [];
    // Bracket-matched (item 8): a candidate on a calendar-year season ('2026')
    // counts for a target on the split-year equivalent ('2026-27') and vice
    // versa — same bracket rule as constants.js's SEASON_RECENCY_ORDER
    // (seasonBracket = bare-year prefix). Each candidate's OWN matching sh
    // row (h.s) is what gets looked up in physical.json, not the target's
    // season string, since that candidate may file under a different exact
    // season label within the same bracket.
    const targetBracket=seasonBracket(physRecord.season);
    const set=new Set();
    for(const q of players||[]){
      if(q.roleKey!==player.roleKey) continue;
      const h=(q.sh||[]).find(x=>seasonBracket(x.s)===targetBracket);
      // athleticGrade==null means a thin league-season (< the own-league
      // player-pool floor, build_physical.py) — excluded from compare/
      // benchmark lists even though the player still has a physical record
      // for the all-leagues pool.
      const rec=h&&h.l?physicalFor(physicalData,q.id,h.s):null;
      if(rec&&rec.athleticGrade!=null) set.add(h.l);
    }
    return [...set].sort();
  },[players,player.roleKey,physRecord,physicalData]);
  // null/empty = default (own league, physical.json's own precomputed
  // percentiles) — otherwise a live pool built from `players`+physicalData
  // for the chosen league(s), same position+season. Grade/Archetype are
  // deliberately NOT recomputed against this pool (that's the pipeline's own
  // position-weighted re-rank, not something to approximate client-side) —
  // only the metric percentiles (the bars/radar) respond to the comparison,
  // and the section says so. `comparePreset` tracks which (if any) one-click
  // preset produced the current compareLeagues, purely for the label/PNG
  // text ("vs Top 5 Leagues" reads better than listing all 5) — the preset
  // buttons and the multi-select both just write compareLeagues; a custom
  // multi-select pick always sets this back to 'custom'.
  // Initial comparison preset/leagues/position-scope (item 1/3): the profile
  // OPENS matching the sidebar's current benchmark (physBenchmarkMode/
  // physAllOutfield, App.js) instead of a hardcoded Own-league default —
  // falls back to the older physPoolMode ('own'/'all') prop for callers that
  // don't pass the new ones (ClubTool.js/LeagueProfile.js/tests). After
  // mount this is purely local state, same override pattern every preset
  // button already had — clicking "Own league" always means the player's
  // own league, regardless of what the sidebar is set to.
  const initialBenchmarkMode=physBenchmarkMode||physPoolMode||'own';
  const [compareLeagues,setCompareLeagues]=useState(()=>{
    if(initialBenchmarkMode==='top5') return new Set(TOP5_LEAGUES.filter(l=>physCompareOptions.includes(l)));
    if(initialBenchmarkMode==='top9') return new Set(TOP9_EUROPE_LEAGUES.filter(l=>physCompareOptions.includes(l)));
    if(initialBenchmarkMode==='all') return new Set(physCompareOptions);
    if(initialBenchmarkMode==='custom') return physBenchmarkLeagues&&physBenchmarkLeagues.size?new Set([...physBenchmarkLeagues].filter(l=>physCompareOptions.includes(l))):new Set(physCompareOptions);
    return new Set();
  });
  const [comparePreset,setComparePreset]=useState(()=>initialBenchmarkMode==='own'?'own':initialBenchmarkMode);
  // "Same position / All outfield" (item 2) — local switch, same override
  // pattern: defaults from the sidebar's own switch, changeable per-profile.
  const [allOutfield,setAllOutfield]=useState(!!physAllOutfield);
  // Benchmark overlay leagues (item 4) — independent of compareLeagues: which
  // comparison pool the player is shown against vs which other leagues' own
  // averages get drawn as reference lines on top of it.
  const [benchmarkLeagues,setBenchmarkLeagues]=useState(()=>new Set());
  // Own-league, same-position radar rows — physical.json's own precomputed
  // percentiles (the ONLY precomputed twin left read directly here; All
  // leagues/Top5/Top9/Custom/All-outfield all go through the live pool below
  // now, so a single shared method computes every non-own-league-same-
  // position benchmark, instead of a second hand-written copy per preset).
  const physGrade=React.useMemo(()=>physicalGrade(physRecord,'own'),[physRecord]);
  const physArch=React.useMemo(()=>physicalArchetype(physRecord,'own'),[physRecord]);
  const physRadarRows=React.useMemo(()=>{
    if(!physRecord) return {rows:[],keys:[]};
    const rows=[],keys=[];
    for(const m of PHYSICAL_METRICS){
      const v=physicalValue(physRecord,m.key,'pct','own');
      if(v==null) continue;
      const norm=m.key.replace(/_/g,' ').toLowerCase();
      rows.push([PHYSICAL_METRIC_LABEL[norm]||m.key,v]); keys.push(m.key);
    }
    return {rows,keys};
  },[physRecord]);
  // Live raw-value pool for whatever's currently active (own league by
  // default, else compareLeagues; same-position unless `allOutfield`) —
  // always built (not just when comparing) so benchmark lines below have
  // something to rank a league average against even in the default view.
  // Shared builder (physicalConfig.js) — the same one App.js's sidebar/table
  // uses for Top5/Top9/Custom/All-outfield benchmarks, so a player's figures
  // here and in the table never drift apart from two copies of this math.
  const physPool=React.useMemo(()=>{
    if(!physRecord||!player.roleKey) return null;
    const targetBracket=seasonBracket(physRecord.season);
    const leagueSet=compareLeagues.size?compareLeagues:(player.league?new Set([player.league]):null);
    if(!leagueSet&&!allOutfield) return null;
    return buildLivePool(players,physicalData,targetBracket,{roleKey:player.roleKey,allOutfield,leagueSet});
  },[physRecord,compareLeagues,players,player.roleKey,player.league,physicalData,allOutfield]);
  // Is the player actually inside physPool, or an outsider being measured
  // against it (a Top 5/Top 9/Custom pick that doesn't include his own
  // league, e.g. an England 4 CF vs Custom = England 1)? Own league
  // (compareLeagues empty) always builds the pool AROUND his own league, so
  // he's trivially a member then — only a league-scope preset/multi-select
  // that excludes his own league can make him an outsider.
  const physIsMember=React.useMemo(()=>!compareLeagues.size||compareLeagues.has(player.league),[compareLeagues,player.league]);
  // isLive: anything other than the plain own-league/same-position default
  // needs the live pool above (All-outfield has no precomputed twin even for
  // "Own league", so it's live too) — the ONLY case that still reads
  // physical.json's own precomputed athleticGrade/archetype/_pct fields
  // directly is compareLeagues empty AND allOutfield off.
  const physComparison=React.useMemo(()=>{
    if(!physRecord) return null;
    const isLive=compareLeagues.size>0||allOutfield;
    if(!isLive){
      return {rows:physRadarRows.rows, keys:physRadarRows.keys,
        label:benchmarkLabel({mode:'own',allOutfield:false,roleKey:player.roleKey,n:null,ownLeague:leagueLabel(player.league)}), isLive:false};
    }
    const {keys,pcts}=livePercentileRows(physPool,physRecord,physIsMember);
    const rows=keys.map((k,i)=>{
      const norm=k.replace(/_/g,' ').toLowerCase();
      return [PHYSICAL_METRIC_LABEL[norm]||k,pcts[i]];
    });
    const label=benchmarkLabel({mode:comparePreset,customLeagues:compareLeagues,allOutfield,roleKey:player.roleKey,n:physPool?.n??0,ownLeague:leagueLabel(player.league)});
    return {rows,keys,label,isLive:true};
  },[physRecord,physRadarRows,compareLeagues,comparePreset,physPool,allOutfield,player.roleKey,player.league,physIsMember]);
  // Live Grade/Archetype recompute: when comparing against another league/
  // preset or All-outfield, Grade and archetype recalculate vs THAT pool —
  // same two-pass method (percentile each metric -> position-weighted
  // composite -> re-rank) as the own-league precomputed figures, now a
  // single shared function (physicalConfig.js's liveGradeAndArchetype) so
  // this always numerically agrees with build_physical.py's own cohort when
  // the pool is actually the same players (e.g. Own league vs Custom = the
  // player's own league) — see pctOfSorted's average-rank fix in physicalConfig.js.
  const liveGradeArchetype=React.useMemo(()=>{
    if(!physComparison?.isLive||!player.roleKey||!physRecord) return null;
    return liveGradeAndArchetype(physPool,physRecord,player.roleKey,physIsMember);
  },[physComparison,physPool,physRecord,player.roleKey,physIsMember]);
  const physPoolThin=physComparison?.isLive&&physPool&&physPool.n<THIN_BENCHMARK_POOL;
  // Label shown right next to the recalculated Grade when live — same text
  // physComparison.label uses (single source, item 1), so the badge and the
  // comparison line under the bars never say two different things.
  const gradeCohortLabel=physComparison?.isLive?physComparison.label:null;
  const displayGrade=liveGradeArchetype?liveGradeArchetype.grade:physGrade;
  const displayArch=liveGradeArchetype?liveGradeArchetype.archetype:physArch;
  // Benchmark overlay rows (item 4) — each selected benchmark league's own
  // average, ranked within physPool (the CURRENT comparison pool, own league
  // by default), in the exact row order physComparison.rows uses.
  const physBenchmarks=React.useMemo(()=>{
    if(!physRecord||!physPool||!physComparison) return [];
    return buildBenchmarkOverlays(benchmarkLeagues,physComparison.keys,physPool.raw,physicalLeagueAvgFn(physicalData,physRecord.season,physRecord.posGroup));
  },[physRecord,physPool,physComparison,benchmarkLeagues,physicalData]);
  const physHasPer90Note=React.useMemo(()=>
    PHYSICAL_METRICS.some(m=>!NO_PER90_NOTE.has(m.key.replace(/_/g,' ').toLowerCase())&&physRecord?.[m.key+'_pct']!=null),
  [physRecord]);
  // Wide export's compact metric list (Item 3): same metrics/order/pct as
  // physComparison.rows, plus each one's raw value — raw is pool-independent
  // (physicalValue's own comment: build_physical.py never computes a second
  // raw figure per pool), so it always reads off physRecord directly even
  // when the percentile column is a live recompute against another league.
  const physMetricShortByKey=React.useMemo(()=>new Map(PHYSICAL_METRICS.map(m=>[m.key,m.short])),[]);
  const physMetricRows=React.useMemo(()=>{
    if(!physComparison||!physRecord) return [];
    return physComparison.rows.map(([label,pct],i)=>{
      const key=physComparison.keys[i];
      const raw=physicalValue(physRecord,key,'raw');
      return {label,short:physMetricShortByKey.get(key)||label,pct,rawText:formatPhysicalRaw(key,raw)};
    });
  },[physComparison,physRecord,physMetricShortByKey]);
  const physHeaderPhotoUrl=React.useMemo(()=>photoUrl(player.name,player.team),[player.name,player.team]);
  const physHeaderCrestUrl=React.useMemo(()=>teamCrest(player.team)||'',[player.team]);
  const physHeaderLeagueLogoUrl=React.useMemo(()=>leagueLogo(player.league)||'',[player.league]);
  const [physExportBusy,setPhysExportBusy]=useState(false);
  // Download size (item 5): 'portrait' (1080×1350, unchanged) or 'wide'
  // (1920×1080, same canvas as Quick Card/Next Move Sheet, for a Canva slide).
  const [physExportSize,setPhysExportSize]=useState('portrait');
  // "vs Top 5 leagues" dot-scatter toggle (Phase A item 3) — 'wide' export
  // only. Swaps the radar for 5 age-vs-Grade scatter columns, one per
  // TOP5_LEAGUES league, using the same live-pool benchmark engine as Next
  // Move Sheet's Physical Translation section (buildTop5PhysicalScatterColumns,
  // re-exported via CustomScatter.js from NextMoveSheet.js's own functions).
  const [physTop5Scatter,setPhysTop5Scatter]=useState(false);
  const physTop5ScatterColumns=React.useMemo(()=>{
    if(!physTop5Scatter||physExportSize!=='wide'||!physRecord) return null;
    return buildTop5PhysicalScatterColumns(player,players,physicalData,physRecord.season);
  },[physTop5Scatter,physExportSize,physRecord,player,players,physicalData]);
  // Same card Custom Scatter's own Download button produces — one
  // implementation (exportPhysicalCard), not a second hand-synced copy. Only
  // the running archetype (never paired with anything else) goes on this card.
  const exportPhysicalPng=React.useCallback(async()=>{
    if(!physRecord||!physComparison||!physComparison.rows.length) return;
    setPhysExportBusy(true);
    try{
      await exportPhysicalCard({
        label:player.name,team:player.team,league:player.league,season:physRecord.season,
        position:player.position||ROLE_KEY_LABELS[player.roleKey]||null,age:player.age,minutes:physRecord.minutes,
        athleticGrade:displayGrade,archetypeName:displayArch,gradeCohortLabel,radarRows:physComparison.rows,
        cohortLine:physComparison.label,hasPer90Note:physHasPer90Note,benchmarks:physBenchmarks,
        headerPhotoUrl:physHeaderPhotoUrl,headerCrestUrl:physHeaderCrestUrl,headerLeagueLogoUrl:physHeaderLeagueLogoUrl,
        size:physExportSize,top5ScatterColumns:physTop5ScatterColumns,metricRows:physMetricRows,
      });
    }finally{ setPhysExportBusy(false); }
  },[physRecord,physComparison,physBenchmarks,displayGrade,displayArch,gradeCohortLabel,physHasPer90Note,physHeaderPhotoUrl,physHeaderCrestUrl,physHeaderLeagueLogoUrl,physExportSize,physTop5ScatterColumns,physMetricRows,player]);
  const strengths=sd.strengths||player.latestStrengths||[];
  const weaknesses=sd.weaknesses||player.latestWeaknesses||[];
  const styles=sd.styles||player.latestStyles||[];
  const groups=sd.g||{};
  const gap=player.peakScore-player.careerScore;
  const ls=LEAGUE_STRENGTHS[player.league]||40;
  const rawPosToken=(player.position||'').split(',')[0].trim();
  const posKey=TOKEN_TO_POS_KEY[rawPosToken]||player.roleKey;
  const validRoles=(posKey&&APP_ROLES[posKey])||[];
  const sortedRoles=Object.entries(roles)
    .filter(([role])=>validRoles.length===0||validRoles.includes(role))
    .sort((a,b)=>b[1]-a[1]);
  const topRole=sortedRoles[0]?.[0];
  const hasUpside=player.potentialScore>player.careerScore+3;

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(2,4,10,0.94)',zIndex:200,display:'flex',alignItems:isMobile?'flex-start':'center',justifyContent:'center',padding:isMobile?6:16,backdropFilter:'blur(8px)'}}
      onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div style={{background:'#09111e',border:'1px solid #1e2d45',borderRadius:isMobile?12:16,width:'100%',maxWidth:880,maxHeight:isMobile?'97vh':'94vh',overflowY:'auto',WebkitOverflowScrolling:'touch'}}>

        {/* Header */}
        <div style={{background:'#0c1424',borderBottom:'1px solid #1e2d45',padding:isMobile?'12px 12px':'18px 22px',display:'flex',alignItems:'flex-start',flexWrap:isMobile?'wrap':'nowrap',gap:isMobile?10:16}}>
          <div style={{position:'relative',flexShrink:0}}>
            <Photo name={player.name} team={player.team} size={isMobile?52:72}/>
            {player.teamFotmobId&&<img src={`${CREST_BASE}${player.teamFotmobId}.png`} onError={e=>e.target.style.display='none'} style={{position:'absolute',bottom:-4,right:-4,width:22,height:22,background:'#0c1424',borderRadius:5,padding:2,border:'1px solid #1e2d45'}} alt=""/>}
          </div>
          <div style={{flex:1,minWidth:isMobile?150:0}}>
            <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:3,flexWrap:'wrap'}}>
              <div style={{fontSize:isMobile?17:21,fontWeight:800,color:'#f1f5f9',letterSpacing:'-0.02em'}}>{player.name}</div>
              <div style={{padding:'3px 10px',borderRadius:6,background:scoreBandColor(player.careerScore),color:'#fff',fontSize:14,fontWeight:900}}>{player.careerScore?.toFixed(1) ?? '—'}</div>
              {hasUpside&&<div style={{padding:'3px 10px',borderRadius:6,background:'#14532d',color:'#22c55e',fontSize:12,fontWeight:700}}>↑ {player.potentialScore?.toFixed(1)} pot</div>}
            </div>
            <div style={{fontSize:11,color:'#64748b',marginBottom:8}}>{selectedRow.team||sd.team||player.team} · {leagueLabel(selectedRow.l||sd.league||player.league)}</div>
            <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
              <Tag label={ROLE_KEY_LABELS[player.roleKey]} bg='#0e1e38' color='#93c5fd'/>
              {(()=>{
                const allS=player.allSeasonsSummary||[];
                const freq={};
                allS.forEach(s=>{const tok=(s.pos||s.position||'').split(',')[0].trim();if(tok)freq[tok]=(freq[tok]||0)+1;});
                const sorted=Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,3);
                const colors=['#4ade80','#fbbf24','#fb923c'];
                const bgs=['#0a1e14','#1c1200','#1c0800'];
                return sorted.map(([pos],i)=><Tag key={pos} label={pos} bg={bgs[i]||'#0e1e38'} color={colors[i]||'#94a3b8'}/>);
              })()}
              {topRole&&<Tag label={topRole} bg='#0a1a30' color='#7eb3f8'/>}
              {player.foot&&player.foot!=='unknown'&&player.foot!=='nan'&&<Tag label={formatFoot(player.foot)+' foot'} bg={player.foot==='left'?'#0a1e14':'#0d1624'} color={player.foot==='left'?'#4ade80':'#60a5fa'}/>}
              {player.height&&player.height!=='nan'&&<Tag label={cmToFeet(player.height)} bg='#0d1220' color='#94a3b8'/>}
              <Tag label={`Age ${player.age}`} bg='#0d1220' color='#94a3b8'/>
              <Tag label={`${player.seasons} seasons`} bg='#0d1220' color='#94a3b8'/>
              {player.contract&&player.contract!=='nan'&&<Tag label={`📋 ${player.contract}`} bg='#0d1220' color={player.contractYear<=2026?'#fbbf24':'#94a3b8'}/>}
              {(player.birthCountry||player.passportCountries)&&<div style={{display:'flex',alignItems:'center',gap:5,marginTop:2}}>
                {(()=>{
                const passRaw=player.passportCountries&&player.passportCountries!=='nan'?player.passportCountries:'';
                const birth=player.birthCountry&&player.birthCountry!=='nan'?player.birthCountry:'';
                const passports=passRaw?passRaw.split(',').map(s=>s.trim()).filter(Boolean):[];
                const allFlags=[...passports];
                if(birth&&!allFlags.includes(birth)) allFlags.push(birth);
                return <>{allFlags.map((ctry,i)=>flagUrl(ctry)?<img key={i} src={flagUrl(ctry)} alt={ctry} title={ctry} style={{width:20,height:15,objectFit:'cover',borderRadius:1,opacity:i>=passports.length?0.7:1}}/>:null)}</>;
              })()}
              </div>}
              {player.marketValue>0&&<Tag label={`💰 ${formatMV(player.marketValue)}`} bg='#0d1220' color='#94a3b8'/>}
              {player.onLoan&&<Tag label='On Loan' bg='#160f30' color='#a78bfa'/>}
            </div>
          </div>
          <div style={{display:'flex',gap:6,flexShrink:0,alignItems:'center',width:isMobile?'100%':'auto',position:'relative'}}>
            <button onClick={()=>setShowExportMenu(v=>!v)} style={{background:'#0e2040',border:'1px solid #3b7de8',color:'#93c5fd',borderRadius:6,padding:'0 12px',height:isMobile?36:28,flex:isMobile?1:'0 0 auto',justifyContent:'center',display:'flex',alignItems:'center',gap:5,fontSize:11,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>
              Export <span style={{fontSize:9}}>▾</span>
            </button>
            <button onClick={onClose} style={{background:'none',border:'1px solid #1e2d45',color:'#94a3b8',borderRadius:6,width:isMobile?36:28,height:isMobile?36:28,flexShrink:0,display:'flex',alignItems:'center',justifyContent:'center',fontSize:16,cursor:'pointer'}}>×</button>
            {showExportMenu&&(<>
              <div onClick={()=>setShowExportMenu(false)} style={{position:'fixed',inset:0,zIndex:299}}/>
              <div style={{position:'absolute',top:isMobile?38:32,right:isMobile?36:28,zIndex:300,background:'#0c1424',border:'1px solid #1e2d45',borderRadius:8,padding:6,minWidth:170,boxShadow:'0 8px 28px rgba(0,0,0,.5)',display:'flex',flexDirection:'column',gap:2}}>
                {[
                  {icon:'⬇',label:'PDF Report',color:'#93c5fd',action:()=>openOnePager(player,physicalData)},
                  {icon:'🖼',label:'Scouting Card',color:'#ff8fd4',action:()=>setShowScoutingCard(true)},
                  {icon:'⚡',label:'Quick Card',color:'#86efac',action:()=>setShowQuickCard(true)},
                  {icon:'📈',label:'Next Move Sheet',color:'#c4b5fd',action:()=>setShowNextMoveSheet(true)},
                  {icon:'📄',label:'Pager',color:'#93c5fd',action:()=>setShowPlayerPager(true)},
                  {icon:'🔍',label:'Scouting View',color:'#60a5fa',action:()=>setShowScoutingView(true)},
                  {icon:'🔁',label:'Follow-up',color:'#fbbf24',action:()=>setShowFollowUp(true)},
                ].map(it=>(
                  <button key={it.label} onClick={()=>{it.action();setShowExportMenu(false);}} style={{background:'none',border:'none',color:it.color,borderRadius:5,padding:'7px 10px',display:'flex',alignItems:'center',gap:8,fontSize:12,fontWeight:700,cursor:'pointer',textAlign:'left',whiteSpace:'nowrap'}}
                    onMouseEnter={e=>e.currentTarget.style.background='#131c2e'} onMouseLeave={e=>e.currentTarget.style.background='none'}>
                    <span style={{fontSize:13,width:16,textAlign:'center'}}>{it.icon}</span> {it.label}
                  </button>
                ))}
              </div>
            </>)}
          </div>
        </div>

        {/* Tabs */}
        <div style={{display:'flex',borderBottom:'1px solid #1e2d45',background:'#09111e',overflowX:'auto'}}>
          <TabBtn label="Profile" active={tab==='profile'} onClick={()=>setTab('profile')}/>
          <TabBtn label="Forecast & Potential" active={tab==='forecast'} onClick={()=>setTab('forecast')}/>
          <TabBtn label="Career" active={tab==='career'} onClick={()=>setTab('career')}/>
        </div>

        <div style={{padding:isMobile?'14px 12px':'18px 22px',display:'flex',flexDirection:'column',gap:isMobile?16:18}}>

          {rawMode&&<div style={{padding:'6px 14px',background:'#2d1a00',borderBottom:'1px solid #92400e',fontSize:10,color:'#fbbf24',fontWeight:600}}>★ Raw mode — scores show unweighted league percentile (no league strength discount). Stars reflect performance vs league peers only.</div>}
      {tab==='career'&&<CareerTab player={player} players={players}/>}
      {tab==='profile'&&(<>
            {/* Score cards with stars */}
            <div style={{display:'grid',gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(4,1fr)',gap:8}}>
              <ScoreCard label={rawMode?'Career (Unweighted)':'Career Score'} score={rawMode?rawCareer:player.careerScore} league={rawMode?null:player.league} showStars/>
              <ScoreCard label={rawMode?'Peak (Unweighted)':'Peak Score'} score={rawMode?rawPeak:player.peakScore} league={rawMode?null:player.league} showStars sub={peakSeasonLabel?`Peak: ${peakSeasonLabel}`:undefined}/>
              <ScoreCard label="Potential" score={player.potentialScore} league={player.league} showStars sub={`ceil: ${(player.potentialCeiling||0).toFixed(1)}`}/>
              <div style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:9,padding:'12px',textAlign:'center'}}>
                <div style={{fontSize:8,fontWeight:700,color:'#475569',letterSpacing:'0.1em',textTransform:'uppercase',marginBottom:5}}>League Strength</div>
                <div style={{fontSize:24,fontWeight:800,color:'#94a3b8',lineHeight:1}}>{ls.toFixed(0)}</div>
                <div style={{fontSize:10,color:'#475569',marginTop:3}}>{leagueLabel(player.league)}</div>
              </div>
            </div>

            {player.xValue&&(()=>{
              const gapPct=valueGapPct(player);
              return (
              <div style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:9,padding:'14px'}}>
                <div style={{...SEC,marginBottom:8}}>xValue Analysis</div>
                <div style={{display:'grid',gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(3,1fr)',gap:10,marginBottom:10}}>
                  {[
                    // xValue comes from either a real Wyscout marketValue (xValueMvSource
                    // 'wyscout') or train_xvalue.py's league-anchor + performance model
                    // (xValueMvSource 'model', used whenever that model has an entry for
                    // this player at all — even across a transfer since it was last run).
                    // Only when NEITHER exists (no real MV, no model entry) is xValue null
                    // — "—" rather than the old flat £200k-per-league guess. Pipeline-side
                    // (Pipeline\build_players.py/train_xvalue.py), 2026-10-27.
                    {label:'xValue',val:player.xValue!=null?formatMV(player.xValue):'—',color:'#93c5fd',sub:player.xValueMvSource==='model'?'Model estimate':player.xValueMvSource==='wyscout'?'Wyscout':'no MV or model value'},
                    // marketValueSource is 'cies' when there's no real Wyscout MV and
                    // build_players.py fell back to train_xvalue.py's CIES-matched
                    // estimate (see the NOTE above xvalue_source in build_players.py) —
                    // that fallback figure is never shown here any more: this box is
                    // the real Wyscout/Transfermarkt-listed MV only, "—" when there
                    // isn't one, same as every player with no listed value at all.
                    {label:'Wyscout/TM MV',val:(player.marketValue>0&&player.marketValueSource!=='cies')?formatMV(player.marketValue):'—',color:'#94a3b8',sub:''},
                    {label:'Value Gap',val:gapPct!=null?(gapPct>0?'+':'')+gapPct.toFixed(0)+'%':'—',color:gapPct>20?'#22c55e':gapPct<-20?'#ef4444':'#94a3b8',sub:gapPct==null?'':gapPct>20?'Undervalued':gapPct<-20?'Overvalued':'Fair value'},
                  ].map(({label,val,color,sub})=>(
                    <div key={label} style={{background:'#07090f',border:'1px solid #131c2e',borderRadius:7,padding:'10px',textAlign:'center'}}>
                      <div style={{fontSize:8,fontWeight:700,color:'#475569',letterSpacing:'0.1em',textTransform:'uppercase',marginBottom:4}}>{label}</div>
                      <div style={{fontSize:18,fontWeight:800,color,lineHeight:1}}>{val}</div>
                      <div style={{fontSize:9,color:'#475569',marginTop:3}}>{sub}</div>
                    </div>
                  ))}
                </div>
                <div style={{display:'flex',gap:12,fontSize:10,color:'#64748b'}}>
                  <span>Performance: <strong style={{color:'#c8d4e8'}}>{player.rawPct?.toFixed(0) ?? player.perfPct?.toFixed(0)}th pct</strong> in league (raw)</span>
                  {player.xMultiplier!=null&&<span>Multiplier: <strong style={{color:'#c8d4e8'}}>{player.xMultiplier.toFixed(2)}x</strong></span>}
                  {/* xValueContractYrs is now actually computed by compute_xvalue() in
                      Pipeline\build_players.py (2026-10-27) — null only when the player's
                      own contract-expiry date couldn't be parsed at all, not a dead field
                      forwarded from build to build any more. Still shows "—" for that
                      genuine-unknown case rather than a bare "yrs". Needs the next full
                      rebuild to reach this app's live data. */}
                  <span>Contract: <strong style={{color:'#c8d4e8'}}>{player.xValueContractYrs ?? '—'}{player.xValueContractYrs!=null?' yrs':''}</strong>{player.isEnglish&&<span style={{marginLeft:6}}>🏴󠁧󠁢󠁥󠁮󠁧󠁿 English +20%</span>}</span>
                </div>
                <div style={{marginTop:6,fontSize:9,color:'#334155'}}>
                  xValue = base MV adjusted by raw league percentile, then × (performance +50%/+30%) × age × nationality × contract. Gap vs Transfermarkt listing.
                </div>
              </div>
              );
            })()}

            {/* Season selector */}
            {allStdRows.length>0&&(
              <div>
                <div style={SEC}>Season</div>
                <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
                  {allStdRows.map(r=>{
                    const key=`${r.s}||${r.l}`;
                    return <button key={key} onClick={()=>setSelS(key)} style={{padding:'4px 10px',borderRadius:6,border:`1px solid ${selS===key?'#3b7de8':'#1e2d45'}`,background:selS===key?'#0e2040':'transparent',color:selS===key?'#60a5fa':'#64748b',fontSize:11,fontWeight:600,cursor:'pointer'}}>
                      {r.s} <span style={{opacity:.5,fontSize:9}}>{(r.l||'').replace('England','Eng').replace('Scotland','Sco').replace(' ','')}</span>
                    </button>;
                  })}
                </div>
                {selectedRow.team&&<div style={{marginTop:6,fontSize:10.5,color:'#64748b'}}><strong style={{color:'#94a3b8'}}>{selectedRow.team}</strong> · {selectedRow.l} · Score: <strong style={{color:scoreBandColor(sd.score||0)}}>{sd.score?(sd.score).toFixed(1):'—'}</strong> · {sd.score?scoreLabel(sd.score):'—'}</div>}
              {/* Season stats */}
              {(player.allSeasonsSummary||[]).length>0&&(
              <div style={{marginTop:10,background:'#07090f',border:'1px solid #131c2e',borderRadius:7,overflowX:isMobile?'auto':'hidden',overflowY:'hidden',WebkitOverflowScrolling:'touch'}}>
                <table style={{width:'100%',borderCollapse:'collapse',minWidth:isMobile?560:undefined}}>
                  <thead><tr style={{background:'#0d1220'}}>
                    {['Season','Club','League','Apps','Mins','Goals','Assists'].map(h=>(
                      <th key={h} style={{padding:'5px 8px',textAlign:'left',fontSize:9,fontWeight:700,color:'#94a3b8',letterSpacing:'0.08em',textTransform:'uppercase',borderBottom:'1px solid #131c2e'}}>{h}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {(()=>{const seen=new Set();return (player.allSeasonsSummary||[]).filter(s=>{const k=`${s.s}-${s.l}-${s.team}-${s.mins}`;if(seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>{const ai=SEASON_ORDER_ARR.indexOf(a.s);const bi=SEASON_ORDER_ARR.indexOf(b.s);return (ai===-1?99:ai)-(bi===-1?99:bi);}).map((s,i)=>(
                      <tr key={`${s.s}-${s.l}-${s.team}`} style={{background:i%2===0?'transparent':'#07090f'}}>
                        <td style={{padding:'5px 8px',fontSize:11,color:'#e2e8f4',fontWeight:selSKey===s.s?700:400,borderBottom:'1px solid #0d1525',whiteSpace:'nowrap'}}>{s.s}{(()=>{const r=seasonRankFor&&(s.type==='standard'||!s.type)?seasonRankFor(player,s.s,s.l):null;return r?<span data-season-rank title={`League rank: ${r.rank} of ${r.n} in ${s.l} (same position group, ${s.s}, ${rankMinMins>0?`${YOUTH_LEAGUES.has(s.l)?100:rankMinMins}+ mins`:'any minutes'})`} style={{marginLeft:6,fontSize:9.5,fontWeight:400,color:'#64748b'}}>{r.rank}/{r.n}</span>:null;})()}</td>
                        <td style={{padding:'5px 8px',fontSize:11,color:'#94a3b8',borderBottom:'1px solid #0d1525'}}>{s.team}</td>
                        <td style={{padding:'5px 8px',fontSize:10,color:'#64748b',borderBottom:'1px solid #0d1525'}}>{(s.l||'').replace('England','Eng').replace('Scotland','Sco').replace(' ','')}</td>
                        <td style={{padding:'5px 8px',fontSize:11,color:'#e2e8f4',borderBottom:'1px solid #0d1525'}}>{s.m}</td>
                        <td style={{padding:'5px 8px',fontSize:11,color:'#94a3b8',borderBottom:'1px solid #0d1525'}}>{s.mins?.toLocaleString()}</td>
                        <td style={{padding:'5px 8px',fontSize:11,fontWeight:s.g>0?700:400,color:s.g>0?'#4ade80':'#94a3b8',borderBottom:'1px solid #0d1525'}}>{s.g}</td>
                        <td style={{padding:'5px 8px',fontSize:11,fontWeight:s.a>0?700:400,color:s.a>0?'#60a5fa':'#94a3b8',borderBottom:'1px solid #0d1525'}}>{s.a}</td>
                      </tr>
                    ))})()}
                  </tbody>
                </table>
              </div>
              )}
              </div>
            )}

            {/* Style / strengths / weaknesses */}
            {(styles.length>0||strengths.length>0||weaknesses.length>0)&&(
              <div style={{display:'grid',gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(3,1fr)',gap:10}}>
                {[
                  {label:'Playing Style',items:styles,bg:'#0e1830',color:'#60a5fa'},
                  {label:'Strengths',items:strengths,bg:'#0a1e14',color:'#4ade80'},
                  {label:'Weaknesses',items:weaknesses,bg:'#1a0e0e',color:'#f87171'},
                ].map(({label,items,bg,color})=>(
                  <div key={label} style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:8,padding:'12px'}}>
                    <div style={{fontSize:8,fontWeight:700,color:'#475569',letterSpacing:'0.1em',textTransform:'uppercase',marginBottom:8}}>{label}</div>
                    {items.length>0?<div style={{display:'flex',flexWrap:'wrap',gap:4}}>{items.map(s=><span key={s} style={{padding:'2px 7px',borderRadius:5,background:bg,color,fontSize:10,fontWeight:600}}>{s}</span>)}</div>:<div style={{fontSize:10,color:'#334155'}}>—</div>}
                  </div>
                ))}
              </div>
            )}

            {/* Style scores — same QC_ROLES values as the QuickCard hexagon, shown
                as bars so every role for this position is readable at once (the
                hexagon itself only has room for 6). Shown /10 (the hexagon's own
                raw score, divided by 10) per the sidebar Style filter's scale;
                the bar fill still reflects the real 0-100 value underneath. */}
            {qcSortedRoles.length>0?(
              <div>
                <div style={SEC}>Style Scores — all {ROLE_KEY_LABELS[player.roleKey]||''} roles, high to low{styleScoreMode==='season'?` (${selSKey})`:''}</div>
                <div style={{display:'flex',flexDirection:'column',gap:5}}>
                  {qcSortedRoles.map(([role,score])=>{
                    const v=Math.round(score);
                    return (
                      <div key={role} style={{display:'flex',alignItems:'center',gap:8,minHeight:20}}>
                        <div style={{width:138,fontSize:11,color:v>=70?'#e2e8f4':v<=30?'#f87171':'#94a3b8',textAlign:'right',flexShrink:0,fontWeight:v>=70?600:400}}>{role}</div>
                        <div style={{flex:1,background:'#0c1120',borderRadius:3,height:7,position:'relative'}}>
                          <div style={{width:`${v}%`,height:'100%',borderRadius:3,background:divColor(v),transition:'width 0.4s'}}/>
                        </div>
                        <div style={{width:30,fontSize:11,fontWeight:800,color:divColor(v),textAlign:'right',flexShrink:0}}>{(score/10).toFixed(1)}</div>
                      </div>
                    );
                  })}
                </div>
                <div style={{marginTop:6,fontSize:9.5,color:'#334155'}}>Same numbers as the QuickCard Style hexagon, shown /10{styleScoreMode==='season'?' (This season)':''}</div>
              </div>
            ):(styleScoreMode==='season'&&(
              <div>
                <div style={SEC}>Style Scores — all {ROLE_KEY_LABELS[player.roleKey]||''} roles, high to low ({selSKey})</div>
                <div style={{fontSize:12,color:'#64748b'}}>— no style data for this season</div>
              </div>
            ))}

            {/* Metric groups */}
            {Object.keys(groups).length>0&&(
              <div>
                <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}>
                  <div style={SEC}>Metric Percentiles — {selSKey} · vs <span style={{color:'#60a5fa'}}>{sd.position?.split(',')[0]||player.position?.split(',')[0]||ROLE_KEY_LABELS[player.roleKey]||'same position'}</span> in {leagueLabel(selectedRow.l||sd.league||player.league)}</div>
                  <div style={{display:'flex',gap:4}}>
                    {Object.keys(GRP_LABELS).filter(k=>groups[k]?.length>0).map(k=>(
                      <button key={k} onClick={()=>setGrpTab(k)} style={{padding:'3px 9px',borderRadius:5,border:`1px solid ${grpTab===k?'#3b7de8':'#1e2d45'}`,background:grpTab===k?'#0e2040':'transparent',color:grpTab===k?'#60a5fa':'#64748b',fontSize:10,fontWeight:700,cursor:'pointer'}}>
                        {GRP_LABELS[k]}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{display:'flex',flexDirection:'column',gap:5}}>
                  {(groups[grpTab]||[]).map(([label,pct,val])=>(<Bar key={label} label={metricLabel(label)} pct={pct} val={val}/>))}
                </div>
                <div style={{marginTop:6,fontSize:9.5,color:'#334155'}}>Midline = league average (50th pct) · Right value = raw per 90</div>
              </div>
            )}

            {/* Role scores */}
            {sortedRoles.length>0&&(
              <div>
                <div style={SEC}>Role Scores — {selSKey} · {leagueLabel(selectedRow.l||sd.league||'')} (unweighted vs league peers)</div>
                <div style={{display:'flex',flexDirection:'column',gap:5}}>
                  {sortedRoles.map(([role,score])=>(
                    <div key={role} style={{display:'flex',alignItems:'center',gap:8}}>
                      <div style={{width:180,fontSize:11,color:role===topRole?'#c8d4e8':'#64748b',textAlign:'right',flexShrink:0,fontWeight:role===topRole?600:400}}>{role}</div>
                      <div style={{flex:1,background:'#0c1120',borderRadius:3,height:7}}>
                        <div style={{width:`${Math.min(score,100)}%`,height:'100%',borderRadius:3,background:role===topRole?'#3b7de8':'#1e2d45',transition:'width 0.4s'}}/>
                      </div>
                      <div style={{width:26,fontSize:11,fontWeight:800,color:role===topRole?'#93c5fd':divColor(score),textAlign:'right'}}>{Math.round(score)}<span style={{fontSize:8,color:'#475569'}}>%</span></div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Physical (Pipeline\build_physical.py) — outfield only, whatever
                season has data (see physRecord above); absent entirely for a
                player with none, same as every other optional section here.
                Compact by design: no radar here (that's what the PNG is for) —
                just the grade, the running archetype alone, and thin bars in
                the same labels/colour scale (radarColor) as the graph. The
                "Compare" picker switches the bars (and the PNG) between the
                player's own league (physical.json's own precomputed
                percentiles) and a live pool built from any other league(s) at
                the same position+season — Grade/Archetype always stay the
                pipeline's own own-league figures, never re-approximated here. */}
            {physRecord&&physComparison&&(
              <div style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:9,padding:'12px 14px'}}>
                <div style={{...SEC,marginBottom:8,display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:6}}>
                  <span>Physical · {physRecord.season}</span>
                  <div style={{display:'flex',gap:6,alignItems:'center',position:'relative',flexWrap:'wrap'}}>
                    <button onClick={()=>{setCompareLeagues(new Set());setComparePreset('own');}} style={{background:'transparent',border:`1px solid ${comparePreset==='own'?'#3b7de8':'#1e2d45'}`,color:comparePreset==='own'?'#93c5fd':'#64748b',borderRadius:6,padding:'3px 8px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>Own league</button>
                    <button onClick={()=>{const s=new Set(TOP5_LEAGUES.filter(l=>physCompareOptions.includes(l)));setCompareLeagues(s);setComparePreset('top5');}} style={{background:'transparent',border:`1px solid ${comparePreset==='top5'?'#3b7de8':'#1e2d45'}`,color:comparePreset==='top5'?'#93c5fd':'#64748b',borderRadius:6,padding:'3px 8px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>Top 5 Leagues</button>
                    <button onClick={()=>{const s=new Set(TOP9_EUROPE_LEAGUES.filter(l=>physCompareOptions.includes(l)));setCompareLeagues(s);setComparePreset('top9');}} style={{background:'transparent',border:`1px solid ${comparePreset==='top9'?'#3b7de8':'#1e2d45'}`,color:comparePreset==='top9'?'#93c5fd':'#64748b',borderRadius:6,padding:'3px 8px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>Top 9 Europe</button>
                    <button onClick={()=>{setCompareLeagues(new Set(physCompareOptions));setComparePreset('all');}} style={{background:'transparent',border:`1px solid ${comparePreset==='all'?'#3b7de8':'#1e2d45'}`,color:comparePreset==='all'?'#93c5fd':'#64748b',borderRadius:6,padding:'3px 8px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>All leagues</button>
                    <button onClick={()=>setPhysCompareOpen(v=>!v)} style={{background:'transparent',border:`1px solid ${comparePreset==='custom'?'#3b7de8':'#1e2d45'}`,color:comparePreset==='custom'?'#93c5fd':'#64748b',borderRadius:6,padding:'3px 8px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>Custom ▾</button>
                    <button onClick={()=>setPhysBenchmarkOpen(v=>!v)} style={{background:'transparent',border:`1px solid ${benchmarkLeagues.size?'#f472b6':'#1e2d45'}`,color:benchmarkLeagues.size?'#f9a8d4':'#64748b',borderRadius:6,padding:'3px 8px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>Benchmark ▾</button>
                    {/* Same position / All outfield (item 2) — independent of the
                        league-scope presets above; combines with any of them. */}
                    <div style={{display:'flex',border:'1px solid #1e2d45',borderRadius:6,overflow:'hidden'}}>
                      <button onClick={()=>setAllOutfield(false)} style={{background:!allOutfield?'#0e2040':'transparent',color:!allOutfield?'#60a5fa':'#64748b',border:'none',padding:'3px 7px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>Same position</button>
                      <button onClick={()=>setAllOutfield(true)} style={{background:allOutfield?'#0e2040':'transparent',color:allOutfield?'#60a5fa':'#64748b',border:'none',padding:'3px 7px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>All outfield</button>
                    </div>
                    <div style={{display:'flex',border:'1px solid #1e2d45',borderRadius:6,overflow:'hidden'}}>
                      <button onClick={()=>setPhysExportSize('portrait')} style={{background:physExportSize==='portrait'?'#0e2040':'transparent',color:physExportSize==='portrait'?'#60a5fa':'#64748b',border:'none',padding:'3px 7px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>Portrait</button>
                      <button onClick={()=>setPhysExportSize('wide')} style={{background:physExportSize==='wide'?'#0e2040':'transparent',color:physExportSize==='wide'?'#60a5fa':'#64748b',border:'none',padding:'3px 7px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>16:9</button>
                    </div>
                    {physExportSize==='wide'&&(
                      <button onClick={()=>setPhysTop5Scatter(v=>!v)} title="16:9 export: replace the radar with age-vs-Grade dots across the Top 5 leagues (Next Move Sheet's own benchmark engine)" style={{background:'transparent',border:`1px solid ${physTop5Scatter?'#3b7de8':'#1e2d45'}`,color:physTop5Scatter?'#93c5fd':'#64748b',borderRadius:6,padding:'3px 8px',fontSize:9.5,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>vs Top 5 leagues</button>
                    )}
                    <button onClick={exportPhysicalPng} disabled={physExportBusy} style={{background:'#0e2040',border:'1px solid #3b7de8',color:'#93c5fd',borderRadius:6,padding:'3px 9px',fontSize:10,fontWeight:700,cursor:'pointer',opacity:physExportBusy?0.6:1,whiteSpace:'nowrap'}}>{physExportBusy?'Exporting…':'⬇ PNG'}</button>
                    {physCompareOpen&&(
                      <div style={{position:'absolute',right:0,top:26,background:'#0d1220',border:'1px solid #1e2d45',borderRadius:8,padding:8,zIndex:30,minWidth:170,maxHeight:220,overflowY:'auto',boxShadow:'0 4px 20px rgba(0,0,0,.5)'}}>
                        <div style={{fontSize:9,color:'#94a3b8',fontWeight:700,letterSpacing:'0.08em',textTransform:'uppercase',marginBottom:6}}>Compare vs league(s)</div>
                        {physCompareOptions.map(lg=>(
                          <label key={lg} style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',marginBottom:3,fontSize:11,color:compareLeagues.has(lg)?'#93c5fd':'#94a3b8'}}
                            onClick={()=>{setCompareLeagues(s=>{const n=new Set(s);n.has(lg)?n.delete(lg):n.add(lg);return n;});setComparePreset('custom');}}>
                            <div style={{width:11,height:11,borderRadius:2,border:`1px solid ${compareLeagues.has(lg)?'#3b7de8':'#475569'}`,background:compareLeagues.has(lg)?'#3b7de8':'transparent',flexShrink:0}}/>
                            <span style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{lg}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {physBenchmarkOpen&&(
                      <div style={{position:'absolute',right:0,top:26,background:'#0d1220',border:'1px solid #1e2d45',borderRadius:8,padding:8,zIndex:30,minWidth:170,maxHeight:220,overflowY:'auto',boxShadow:'0 4px 20px rgba(0,0,0,.5)'}}>
                        <div style={{fontSize:9,color:'#94a3b8',fontWeight:700,letterSpacing:'0.08em',textTransform:'uppercase',marginBottom:6}}>Benchmark league average(s)</div>
                        <div style={{display:'flex',gap:4,marginBottom:6,flexWrap:'wrap'}}>
                          {[['None',()=>new Set()],['Top 5',()=>new Set(TOP5_LEAGUES.filter(l=>physCompareOptions.includes(l)))],['Top 9 Europe',()=>new Set(TOP9_EUROPE_LEAGUES.filter(l=>physCompareOptions.includes(l)))],['All',()=>new Set(physCompareOptions)]].map(([lbl,fn])=>(
                            <button key={lbl} onClick={()=>setBenchmarkLeagues(fn())} style={{background:'transparent',border:'1px solid #1e2d45',color:'#94a3b8',borderRadius:5,padding:'2px 7px',fontSize:9.5,fontWeight:600,cursor:'pointer'}}>{lbl}</button>
                          ))}
                        </div>
                        {physCompareOptions.map(lg=>(
                          <label key={lg} style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',marginBottom:3,fontSize:11,color:benchmarkLeagues.has(lg)?'#f9a8d4':'#94a3b8'}}
                            onClick={()=>setBenchmarkLeagues(s=>{const n=new Set(s);n.has(lg)?n.delete(lg):n.add(lg);return n;})}>
                            <div style={{width:11,height:11,borderRadius:2,border:`1px solid ${benchmarkLeagues.has(lg)?'#f472b6':'#475569'}`,background:benchmarkLeagues.has(lg)?'#f472b6':'transparent',flexShrink:0}}/>
                            <span style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{lg}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {/* Item 4: the grade badge's comparison text no longer pushes its
                    own height around between modes — fixed height, text inside
                    capped to 2 short lines at a fixed size — so the archetype
                    block next to it (vertically centered on the badge) lines up
                    the same whether showing "Elite"/nothing (own-league default)
                    or a 2-line "vs Top 5 Leagues CMs (n=612)" (a live benchmark). */}
                <div style={{display:'flex',gap:12,alignItems:'center',marginBottom:6,flexWrap:'wrap'}}>
                  <div style={{width:76,height:72,flexShrink:0,boxSizing:'border-box',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:1,textAlign:'center',padding:'7px 4px',borderRadius:10,border:`1px solid ${displayGrade!=null?radarColor(displayGrade):'#1e2d45'}`,background:'rgba(255,255,255,0.03)'}}>
                    <div style={{fontSize:8,fontWeight:700,letterSpacing:'0.06em',textTransform:'uppercase',color:'#94a3b8'}}>Grade</div>
                    <div style={{fontSize:22,fontWeight:900,lineHeight:1,color:displayGrade!=null?radarColor(displayGrade):'#475569'}}>{displayGrade??'—'}</div>
                    <div style={{fontSize:7.5,fontWeight:700,color:radarColor(displayGrade),lineHeight:1.15,maxHeight:18,overflow:'hidden',display:'flex',alignItems:'center'}}>
                      {gradeCohortLabel?gradeCohortLabel:displayGrade!=null?gradeWord(displayGrade):''}
                    </div>
                  </div>
                  <div style={{flex:1,minWidth:120,alignSelf:'center'}}>
                    <div style={{fontSize:8,fontWeight:700,letterSpacing:'0.06em',textTransform:'uppercase',color:'#64748b',marginBottom:2}}>Running archetype</div>
                    <div style={{fontSize:14,fontWeight:800,color:'#e2e8f4',lineHeight:1.2}}>{displayArch}</div>
                    <div style={{fontSize:9,color:'#64748b',marginTop:1}}>{physRecord.minutes} minutes</div>
                  </div>
                </div>
                {physPoolThin&&<div style={{fontSize:9,color:'#fb923c',marginBottom:4}}>⚠ Only {physPool.n} players in this benchmark — Grade/percentiles may be unstable</div>}
                <div style={{fontSize:9,color:physComparison.isLive?'#60a5fa':'#475569',marginBottom:6}}>{physComparison.label}</div>
                <div style={{display:'flex',flexDirection:'column',gap:3}}>
                  {physComparison.rows.map(([label,pct],i)=><PctBar key={label} label={label} pct={pct} benchmarks={physBenchmarks.map(bm=>({color:bm.color,pct:bm.values[i]}))}/>)}
                </div>
                {physBenchmarks.length>0&&(
                  <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:6}}>
                    {physBenchmarks.map(bm=>(
                      <div key={bm.league} style={{display:'flex',alignItems:'center',gap:4,fontSize:9,color:'#94a3b8'}}>
                        <div style={{width:14,height:2,background:bm.color}}/>{leagueLabel(bm.league)} avg
                      </div>
                    ))}
                  </div>
                )}
                {physHasPer90Note&&<div style={{marginTop:4,fontSize:8.5,color:'#475569'}}>Per 90 minutes, except Top speed and High intensity %</div>}
                <div style={{marginTop:6,fontSize:9,color:'#334155'}}>Physical data: Sofascore. Grade/Archetype {physComparison.label}.</div>
              </div>
            )}

            {/* Similar Players */}
            {!simExpanded ? (
              <button onClick={expandSim} style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:9,padding:'12px 14px',color:'#93c5fd',fontSize:12,fontWeight:700,cursor:'pointer',textAlign:'left',width:'100%'}}>
                Show Similar Players ▸
              </button>
            ) : (()=>{
              const globalSim=getSimilar(player,players,false,simFootFilter);
              const ukSim=getSimilar(player,players,true,simFootFilter);
              const FOOT_OPTS=[['any','Any'],['same','Same as player'],['left','Left'],['right','Right'],['both','Both']];
              const FootControl=(
                <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:10}}>
                  <span style={{fontSize:9,fontWeight:700,color:'#64748b',letterSpacing:'0.08em',textTransform:'uppercase'}}>Foot</span>
                  <select aria-label="Similar players foot filter" value={simFootFilter} onChange={e=>setSimFootFilter(e.target.value)} style={{...simInp,width:'auto'}}>
                    {FOOT_OPTS.map(([v,l])=><option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
              );
              if(!globalSim.length&&!ukSim.length) return (
                <div>
                  {FootControl}
                  <div style={{fontSize:11,color:'#475569',padding:'8px 0'}}>No matches found</div>
                </div>
              );
              const Row=(p,i)=>(
                <div key={p.id||p.name} style={{display:'flex',alignItems:'center',gap:10,background:'#07090f',border:'1px solid #131c2e',borderRadius:8,padding:'8px 12px'}}>
                  <div style={{width:18,fontSize:10,fontWeight:700,color:'#475569',textAlign:'center',flexShrink:0}}>#{i+1}</div>
                  <Photo name={p.name} team={p.team} size={30}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:12,fontWeight:700,color:'#e2e8f4',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{p.name}</div>
                    <div style={{fontSize:10,color:'#64748b'}}>{p.team} · {leagueLabel(p.league)} · Age {p.age}</div>
                  </div>
                  <div style={{textAlign:'right',flexShrink:0}}>
                    <div style={{fontSize:13,fontWeight:800,color:scoreBandColor(p.careerScore)}}>{p.careerScore?.toFixed(1) ?? '—'}</div>
                    <div style={{fontSize:9,color:'#475569'}}>career</div>
                  </div>
                  <div style={{width:44,textAlign:'right',flexShrink:0}}>
                    <div style={{fontSize:13,fontWeight:800,color:p._sim>=70?'#22c55e':p._sim>=50?'#f59e0b':'#64748b'}}>{p._sim}%</div>
                    <div style={{fontSize:9,color:'#475569'}}>match</div>
                  </div>
                  <Crest id={p.teamFotmobId} name={p.team} size={20}/>
                </div>
              );
              return(
                <div>
                  {FootControl}
                  <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:14}}>
                  <div>
                    <div style={SEC}>Similar Players — Global</div>
                    {globalSim.length
                      ? <div style={{display:'flex',flexDirection:'column',gap:6}}>{globalSim.map(Row)}</div>
                      : <div style={{fontSize:11,color:'#475569',padding:'8px 0'}}>No matches found</div>}
                  </div>
                  <div>
                    <div style={SEC}>Similar Players — UK</div>
                    {ukSim.length
                      ? <div style={{display:'flex',flexDirection:'column',gap:6}}>{ukSim.map(Row)}</div>
                      : <div style={{fontSize:11,color:'#475569',padding:'8px 0'}}>No matches found</div>}
                  </div>
                  </div>
                </div>
              );
            })()}

            {/* Similar Players calculator — every player-season on file, filterable (PlayerSimilarCalc.js) */}
            {simExpanded&&<PlayerSimilarCalc player={player} players={players||[]} onOpenPlayer={onOpenPlayer}/>}

            {/* Trajectory */}
            {player.sh&&player.sh.length>=2&&(
              <div>
                <div style={SEC}>Career Trajectory</div>
                <div style={{background:'#07090f',borderRadius:7,padding:'8px 4px 2px',border:'1px solid #0d1220'}}>\
                  {(()=>{
                    // Deduplicate sh: one point per season, standard leagues only (type from allSeasonsSummary), highest sc
                    const standardLeagues=new Set((player.allSeasonsSummary||[]).filter(s=>s.type==='standard'||!s.type).map(s=>s.s));
                    const byS={};
                    (player.sh||[]).forEach(h=>{
                      if(h.sc==null) return;
                      if(!byS[h.s]||h.sc>byS[h.s].sc) byS[h.s]=h;
                    });
                    const dedupSh=Object.values(byS).sort((a,b)=>{
                      const ai=SEASON_ORDER_ARR.indexOf(a.s),bi=SEASON_ORDER_ARR.indexOf(b.s);
                      const an=ai===-1?999:ai, bn=bi===-1?999:bi;
                      return bn-an; // higher index = older season = drawn left
                    });
                    return <Trajectory history={dedupSh} rawMode={rawMode}/>;
                  })()}
                </div>
              </div>
            )}

            {/* GBE / Visa Points — uses pre-computed fields from pipeline */}
            {(()=>{
              // Must match build_players.py's POINTS_SEASONS / ESC_SEASONS (the source of truth for the gbe* fields).
              const POINTS_SEASONS = new Set(['2026-27','2025-26','2026','2025']);
              const ESC_SEASONS = new Set(['2026-27','2025-26','2026','2025','2024-25','2024']);
              const HOME_NATIONS = new Set(['england','scotland','wales','ireland','northern ireland','republic of ireland']);
              const YOUTH_LEAGUES_GBE = new Set(['Sweden 4.','Switzerland 4.','Ukraine 3.','Brazil 4.','Czech 3.','Denmark 4.','Germany 5.','Germany 6.','Italy 5.','Portugal 4.','Serbia 3.','England 7.','England 8.','England 9.','England 10.']);
              const INTL_LEAGUES_GBE = new Set(['UEFA WC Qualifiers.','UEFA U21 Euros.','UEFA U19 Euros.','Asia WC Qualifiers.','AFCON.','AFCON U20.','AFCON U17.','AFCON Qualifiers.','S.America Qualifiers.','U20 World Cup.','U17 World Cup.','FIFA World Cup.']);
              const CONT_BAND = {'Champions League.':1,'Europa League.':2,'Conference League.':2,'Copa Libertadores.':2,'Club World Cup.':2,'Asia Champions League.':3,'Africa Champions League.':3};
              const CONT_ESC_ONLY = new Set(['Champions League Qualifiers.','Europa League Qualifiers.','Conference League Qualifiers.','UEFA Youth League.','U20 Copa.']);

              // Use pre-computed if available, otherwise calculate live
              const allS = player.allSeasonsSummary||[];
              const band = player.gbeBand || GBE_LEAGUE_BANDS[player.league]||6;
              const domPts = player.gbeDomPts ?? 0;
              const contPts = player.gbeContPts ?? 0;
              const lqPts = player.gbeLqPts ?? [12,10,8,6,4,2][Math.max(0,Math.min(5,band-1))];
              const finishPts = player.gbeFinishPts ?? 0;
              const progPts = player.gbeProgPts ?? 0;
              const total = player.gbeTotal ?? (domPts+contPts+lqPts+finishPts+progPts);
              const minsPct = player.gbeMinsPct ?? 0;

              // ESC — use pre-computed if available, else calculate
              const birth = (player.birthCountry||'').toLowerCase();
              const passport = (player.passportCountries||'').toLowerCase();
              const isHomeNation = player.escEligible!==undefined ? false : [...HOME_NATIONS].some(n=>birth.includes(n)||passport.includes(n));
              const escEligible = player.escEligible ?? (
                [...HOME_NATIONS].some(n=>birth.includes(n)||passport.includes(n)) ||
                allS.some(s=>(CONT_BAND[s.l]||CONT_ESC_ONLY.has(s.l))&&(s.mins||0)>=1) ||
                allS.some(s=>INTL_LEAGUES_GBE.has(s.l)&&(s.mins||0)>=1) ||
                allS.some(s=>YOUTH_LEAGUES_GBE.has(s.l)&&(s.m||0)>=5) ||
                allS.filter(s=>ESC_SEASONS.has(s.s)&&(GBE_LEAGUE_BANDS[s.l]||6)<=5).reduce((sum,s)=>sum+(s.m||0),0)>=5
              );
              const homeNation = [...HOME_NATIONS].some(n=>birth.includes(n)||passport.includes(n));

              // Domestic season the pipeline scored T2 on — mirrors build_players.py's dom_best:
              // prefer CURRENT_SEASON once the club's top player has 450+ mins there, else most minutes.
              // Domestic maxMins only exists in builds after the 2026-09-23 GBE rule change; older
              // data was scored on plain most-minutes, so keep that until the rebuild lands.
              const domAll = allS.filter(s=>POINTS_SEASONS.has(s.s)&&!INTL_LEAGUES_GBE.has(s.l)&&!CONT_BAND[s.l]&&!CONT_ESC_ONLY.has(s.l)&&!YOUTH_LEAGUES_GBE.has(s.l));
              const domCur = domAll.some(s=>s.maxMins!=null) ? domAll.filter(s=>s.s===CURRENT_SEASON&&(s.maxMins||0)>=450) : [];
              const domSh = (domCur.length?domCur:domAll).sort((a,b)=>(b.mins||0)-(a.mins||0))[0];

              // Only show if player has some GBE-relevant data
              if(!domSh && !allS.some(s=>CONT_BAND[s.l]||INTL_LEAGUES_GBE.has(s.l))) return null;

              let status, statusColor;
              if(homeNation){status='Auto Pass – Home Nation';statusColor='#22c55e';}
              else if(total>=15){status='Pass';statusColor='#22c55e';}
              else if(total>=10){status='Exceptions Panel';statusColor='#f59e0b';}
              else if(escEligible){status='Fail / ESC Eligible';statusColor='#f97316';}
              else{status='Fail';statusColor='#ef4444';}

              // ESC reasons
              const escReasons = [
                homeNation&&'Home nation',
                allS.some(s=>(CONT_BAND[s.l]||CONT_ESC_ONLY.has(s.l))&&(s.mins||0)>=1)&&'Continental history',
                allS.some(s=>INTL_LEAGUES_GBE.has(s.l)&&(s.mins||0)>=1)&&'International history',
                allS.some(s=>YOUTH_LEAGUES_GBE.has(s.l)&&(s.m||0)>=5)&&'Youth league (5+ games)',
                allS.filter(s=>ESC_SEASONS.has(s.s)&&(GBE_LEAGUE_BANDS[s.l]||6)<=5).reduce((sum,s)=>sum+(s.m||0),0)>=5&&'5+ games Band 1-5',
              ].filter(Boolean);

              return(
                <div style={{background:'#0d1624',border:'1px solid #1e2d45',borderRadius:9,padding:'14px'}}>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}>
                    <div style={SEC}>GBE / Visa Points</div>
                    <div style={{padding:'4px 12px',borderRadius:20,background:statusColor+'22',border:`1px solid ${statusColor}`,color:statusColor,fontSize:11,fontWeight:700}}>{status}</div>
                  </div>
                  <div style={{display:'grid',gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(7,1fr)',gap:6,marginBottom:10}}>
                    {[
                      {label:'Band',val:`Band ${band}`,sub:leagueLabel(domSh?.l||player.league),color:'#94a3b8'},
                      {label:'Minutes',val:(domSh?.mins||0).toLocaleString(),sub:`${minsPct}% · ${domSh?.s||'—'}`,color:'#94a3b8'},
                      {label:'Dom. (T2)',val:domPts,sub:'of 12',color:'#60a5fa'},
                      {label:'Cont. (T3)',val:contPts,sub:'of 10',color:'#60a5fa'},
                      {label:'Band (T6)',val:lqPts,sub:'quality',color:'#60a5fa'},
                      {label:'Finish (T4)',val:finishPts,sub:'of 6',color:'#a78bfa'},
                      {label:'Prog. (T5)',val:progPts,sub:'of 10',color:'#a78bfa'},
                    ].map(({label,val,sub,color})=>(
                      <div key={label} style={{background:'#07090f',borderRadius:7,padding:'8px',textAlign:'center'}}>
                        <div style={{fontSize:8,fontWeight:700,color:'#475569',textTransform:'uppercase',letterSpacing:'.08em',marginBottom:3}}>{label}</div>
                        <div style={{fontSize:18,fontWeight:800,color}}>{val}</div>
                        <div style={{fontSize:8,color:'#475569',marginTop:2}}>{sub}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',background:'#07090f',borderRadius:7,padding:'8px 12px',marginBottom:8}}>
                    <span style={{fontSize:11,color:'#94a3b8'}}>Estimated Total</span>
                    <span style={{fontSize:20,fontWeight:800,color:statusColor}}>{total} pts</span>
                  </div>
                  {escEligible&&escReasons.length>0&&<div style={{fontSize:9,color:'#f97316',marginBottom:6}}>
                    ESC eligible: {escReasons.join(' · ')}
                  </div>}
                  <div style={{fontSize:9,color:'#475569',lineHeight:1.5}}>
                    T2 (domestic) + T3 (continental mins) + T4 (league finish) + T5 (continental progression) + T6 (league band) · 2026-27/2026/2025-26/2025 only · 0–9 = Fail · 10–14 = Exceptions Panel · 15+ = Pass
                  </div>
                </div>
              );
            })()}
          </>)}

          {tab==='forecast'&&<ForecastTab player={player}/>}
        </div>
      </div>
      {showScoutingCard&&<ScoutingCardModal player={player} players={players} onClose={()=>setShowScoutingCard(false)}/>}
      {showQuickCard&&<QuickCardModal player={player} players={players} onClose={()=>setShowQuickCard(false)} styleScoreMode={styleScoreMode} physicalData={physicalData}/>}
      {showScoutingView&&<ScoutingViewModal player={player} physicalData={physicalData} onClose={()=>setShowScoutingView(false)}/>}
      {showFollowUp&&<FollowUpModal player={player} players={players} physicalData={physicalData} onClose={()=>setShowFollowUp(false)}/>}
      {showNextMoveSheet&&<NextMoveSheetModal player={player} players={players} onClose={()=>setShowNextMoveSheet(false)} physicalData={physicalData} onNeedFullGroup={onNeedFullGroup}/>}
      {showPlayerPager&&<PlayerPagerModal player={player} players={players} onClose={()=>setShowPlayerPager(false)}/>}
    </div>
  );
}
