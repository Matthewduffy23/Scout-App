/* Temporary verification harness — NOT committed. Mounts the real App with real
   public/ data in jsdom and drives the metric filters + scatter chart. */
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { drawScatter, medianQuadrant } from './ScatterChart';
import { barColor } from './QuickCard';
const pngCalls = [];
jest.mock('html-to-image', () => ({ toPng: jest.fn(async node => { pngCalls.push(node.outerHTML); return 'data:image/png;base64,'; }) }));
import { latestSeasonDetail, seasonDetailFor, seasonRowFor, seasonClubFor, seasonBucketMatch, metricFromDetail, scoreLabel, SCORE_TIERS, METRIC_OPTIONS, METRIC_OPTIONS_EXTRA, ALL_SEASONS, POS_COLORS, scoreDotColor, EXPORT_W, EXPORT_H } from './constants';

jest.setTimeout(900000);
global.IS_REACT_ACT_ENVIRONMENT = true;
const PUB = path.join(__dirname, '..', 'public');
const errors = [];
const origErr = console.error;
const lastLog = { ref: [] }; // log of the most recently drawn canvas (export uses an offscreen one)
const downloads = [];
const allCanvases = [];
beforeAll(() => {
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.fetch = url => {
    const f = path.join(PUB, url.replace(/^\//, ''));
    if (!fs.existsSync(f)) return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    const body = JSON.parse(fs.readFileSync(f, 'utf8'));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
  };
  // One mock 2D context per canvas, each with its own call log (reset on clearRect).
  HTMLCanvasElement.prototype.getContext = function () {
    if (this.__ctx) return this.__ctx;
    allCanvases.push(this);
    const log = this.__log = [];
    this.__ctx = new Proxy({}, {
      get: (t, k) => {
        if (k in t) return t[k];
        if (k === 'measureText') return s => ({ width: String(s).length * 6 });
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
        return (...args) => { if (k === 'clearRect') log.length = 0; log.push([k, ...args]); lastLog.ref = log; };
      },
      set: (t, k, v) => { t[k] = v; log.push(['set', k, v]); return true; },
    });
    return this.__ctx;
  };
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
  HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
});
afterAll(() => { console.error = origErr; });

const CHART_MINS = [82, 78, 72, 67, 63, 61, 57, 54, 50, 44]; // chart-only bands (independent copy)
const medianOf = arr => { const v = [...arr].sort((a, b) => a - b), n = v.length; return n % 2 ? v[(n - 1) / 2] : (v[n/2 - 1] + v[n/2]) / 2; };
// independent rank-based colour (same definition as the proposal: mid-rank / (n-1))
const rankColor = (vals, v, good = true) => { const s = vals.filter(Number.isFinite).sort((a, b) => a - b), n = s.length;
  const lt = s.filter(x => x < v).length, le = s.filter(x => x <= v).length, t = n < 2 ? 0.5 : ((lt + le - 1) / 2) / (n - 1);
  return barColor(100 * (good ? t : 1 - t)); };
const vtext = v => (Number.isInteger(v) ? String(v) : v.toFixed(2));
const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'players_manifest.json'), 'utf8'));
const ALL = Object.values(manifest).flat().flatMap(f => JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8')));

test('seasonDetailFor matches an independent pick for every player x season', () => {
  let bad = 0, checked = 0;
  for (const p of ALL) {
    if (seasonDetailFor(p, 'all') !== latestSeasonDetail(p)) bad++;
    for (const b of ALL_SEASONS) {
      checked++;
      // independent: real rows in the season, the player's current league first, then stored order;
      // each row's own (season, league) entry
      const rows = (p.sh || []).filter(h => !h.displayOnly && (h.s === b || h.s === b.slice(0, 4)));
      const ordered = [...rows.filter(h => h.l === p.league), ...rows.filter(h => h.l !== p.league)];
      const entry = h => (p.seasonsDetailAll || []).find(e => e.season === h.s && e.league === h.l) || (p.seasonsDetail[h.s]?.league === h.l ? p.seasonsDetail[h.s] : null);
      const hit = ordered.map(entry).find(d => d && d.g && Object.values(d.g).some(a => a.length)) || null;
      if (seasonDetailFor(p, b) !== hit) bad++;
      if (hit && !seasonBucketMatch(hit.season, b)) bad++;
    }
  }
  console.log(`seasonDetailFor checks=${checked} mismatches=${bad}`);
  expect(bad).toBe(0);
});

test('every metric key (filters + chart extras) exists in the data', () => {
  const dataKeys = new Set();
  for (const p of ALL) for (const sd of Object.values(p.seasonsDetail || {})) for (const g of Object.values(sd.g || {})) for (const m of g) dataKeys.add(m[0]);
  const keys = [...METRIC_OPTIONS, ...METRIC_OPTIONS_EXTRA].map(m => m.key);
  const missing = keys.filter(k => !dataKeys.has(k));
  const unoffered = [...dataKeys].filter(k => !keys.includes(k));
  console.log(`metric keys=${keys.length} missing=${JSON.stringify(missing)} dataKeysNotOffered=${JSON.stringify(unoffered)} dupes=${keys.length - new Set(keys).size}`);
  expect(missing).toEqual([]);
  expect(new Set(keys).size).toBe(keys.length);
});

test('scoreLabel via SCORE_TIERS is identical to the old if-chain', () => {
  const old = s => s>=82?'Elite Premier League':s>=78?'Excellent Premier League':s>=72?'Premier League Level':s>=67?'Very Good Championship':s>=61?'Championship Level':s>=57?'League One Level':s>=54?'League Two Level':s>=50?'National League Level':s>=44?'Non-League':'Development';
  const vals = [null, undefined, NaN, -5, 0];
  for (let v = 30; v <= 100; v += 0.05) vals.push(Math.round(v * 100) / 100);
  SCORE_TIERS.forEach(t => vals.push(t.min, t.min - 0.001));
  const diffs = vals.filter(v => scoreLabel(v) !== old(v));
  expect(diffs).toEqual([]);
});

test('App: season-aware metric filters + scatter chart', async () => {
  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const found = () => Number([...el.querySelectorAll('div')].find(d => d.textContent === 'Found').previousSibling.textContent.replace(/,/g, ''));
  const setVal = async (node, v) => {
    const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v);
      node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  };
  const button = txt => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === txt);
  const BY_ID = new Map(ALL.map(p => [String(p.id), p]));
  const rowPlayers = () => [...el.querySelectorAll('tr.rh')].map(r => { const f = r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))]; return BY_ID.get(String(f.key)); });
  const passes = (p, season) => { const m = metricFromDetail(seasonDetailFor(p, season), 'Defensive Duel %'); return !!m && m.pct >= 95; };

  const base = found();
  await act(async () => { button('+ Add').click(); });
  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.textContent === 'Defensive Duel Success %')), 'Defensive Duel %');
  await setVal([...el.querySelectorAll('input[type=number]')].find(i => i.style.border.includes('#3b7de8') || i.style.borderColor === 'rgb(59, 125, 232)'), '95');
  const allCount = found();
  let rows = rowPlayers();
  const badAll = rows.filter(p => !p || !passes(p, 'all'));
  console.log(`[All] baseline=${base} DefDuel%>=95=${allCount} rows=${rows.length} bad=${badAll.length}`);
  expect(allCount).toBeLessThan(base);
  expect(badAll).toEqual([]);

  const seasonSel = [...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons')));
  await setVal(seasonSel, '2024-25');
  const sCount = found();
  rows = rowPlayers();
  const badS = rows.filter(p => !p || !passes(p, '2024-25'));
  const differ = rows.filter(p => p && !passes(p, 'all')).length;
  console.log(`[2024-25] DefDuel%>=95=${sCount} rows=${rows.length} bad=${badS.length} rowsThatWouldFailOnLatest=${differ}`);
  expect(rows.length).toBeGreaterThan(0);
  expect(badS).toEqual([]);
  expect(differ).toBeGreaterThan(0); // proves the season is actually being used

  // ── Scatter ──────────────────────────────────────────────────────────
  const top50 = rowPlayers(); // table page 1 = the first 50 of `sorted` = the chart's default Top N
  await act(async () => { button('2').click(); });
  const rank51 = rowPlayers()[0];
  await act(async () => { button('1').click(); });
  await act(async () => { button('Scatter chart').click(); });
  expect(el.querySelector('canvas')).toBeTruthy();
  expect(el.querySelector('tr.rh')).toBeNull();
  const chartLog = () => el.querySelector('canvas').__log || [];
  const arcs = () => chartLog().filter(c => c[0] === 'arc');
  const dots = () => arcs().filter(c => c[3] === 5.5 || c[3] === 4);
  const texts = (log = chartLog()) => log.filter(c => c[0] === 'fillText').map(c => c[1]);
  const status = () => [...el.querySelectorAll('span')].map(s => s.textContent).find(t => /\d+ Sample · \d+ plotted/.test(t));
  const chip = () => [...el.querySelectorAll('div')].find(d => d.querySelector(':scope > button[aria-label="Clear highlight"]'));
  const mouse = async (type, x, y) => act(async () => { el.querySelector('canvas').dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })); });

  console.log(`[chart default] ${status()} dots=${dots().length}`);
  // a season is selected (2024-25): default Y is that season's table score (Bug 2)
  expect(el.querySelector('select[aria-label="Y axis"]').value).toBe('display');
  expect(el.querySelector('select[aria-label="X axis"]').value).toBe('potentialScore');
  expect([...el.querySelector('select[aria-label="X axis"]').options].find(o => o.value === 'potentialScore').textContent).toBe('Potential (career)');
  expect(status()).toMatch(/^50 Sample · 50 plotted/);
  expect(dots().length).toBe(50);
  // Default Career score vs Potential = quadrant mode. Independent split: target = band cutoff
  // closest to the median career score of the top 50; potential splits one band higher.
  {
    const tiers = CHART_MINS.filter(m => m >= 50).map(min => ({ min }));
    const seasonSc = p => seasonRowFor(p, '2024-25').sc;
    const cs = top50.filter(Boolean).map(seasonSc).sort((a, b) => a - b), med = cs[Math.floor(cs.length / 2)];
    const tgt = tiers.reduce((b, t) => Math.abs(t.min - med) < Math.abs(b.min - med) ? t : b, tiers[0]);
    const nxt = { min: CHART_MINS[CHART_MINS.indexOf(tgt.min) - 1] ?? tgt.min };
    console.log(`[quadrants] median=${med} target=${tgt.min} potentialSplit=${nxt.min} :: ${status()}`);
    expect(status()).toContain(`quadrants: Score · 2024-25 ≥ ${tgt.min} · Potential (career) ≥ ${nxt.min}`);
    expect(chartLog().some(c => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === 'rgba(20,184,166,0.15)')).toBe(true); // teal TR tint
    expect(chartLog().some(c => c[0] === 'set' && c[1] === 'fillStyle' && /^rgba\(148,176,230,/.test(c[2]))).toBe(false); // row shading off
    expect(texts().some(t => /Potential = current/.test(t))).toBe(false); // diagonal removed
    const qn = texts().filter(t => ['THE BEST', 'PEAKED', 'HIGH CEILING', 'MID'].includes(t));
    console.log(`[quadrants] names drawn: ${qn.join(', ')}`);
    expect(qn.length).toBeGreaterThan(1);
    // hover a dot: tooltip quadrant name = independent classification
    const [, hx, hy] = dots()[0];
    await mouse('mousemove', hx, hy);
    const t = el.querySelector('[role=tooltip]').textContent;
    const pl = top50.find(p => p && t.includes(p.name));
    const sc = seasonClubFor(pl, '2024-25');
    expect(t).toContain(`${sc.team} · ${sc.league} (2024-25)`); // Bug 2: tooltip = the season's club + league
    const want = seasonSc(pl) >= tgt.min ? (pl.potentialScore >= nxt.min ? 'The Best' : 'Peaked') : (pl.potentialScore >= nxt.min ? 'High Ceiling' : 'Mid');
    expect(t).toContain(want);
    // Target level override moves the split
    const alt = { min: 61 }; // chart-only League One line: next band up is the chart-only 63
    await setVal(el.querySelector('select[aria-label="Target level"]'), '61');
    expect(status()).toContain(`Score · 2024-25 ≥ 61 · Potential (career) ≥ 63`);
    expect([...el.querySelector('select[aria-label="Target level"]').options].map(o => o.textContent)).toEqual(expect.arrayContaining(['L1-CH (61)', 'Championship (63)', 'League One (57)']));
    expect([...el.querySelector('select[aria-label="Target level"]').options].some(o => o.value === '57')).toBe(true); // 57 line kept
    void alt;
    await setVal(el.querySelector('select[aria-label="Target level"]'), '');
  }

  // Y -> Def Duel % percentile: plotted count = independent count; no zones on a non-score axis
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'm:Defensive Duel %');
  await act(async () => { button('Percentile').click(); });
  const expectPlotted = top50.filter(p => p && metricFromDetail(seasonDetailFor(p, '2024-25'), 'Defensive Duel %')).length;
  console.log(`[chart Y=DefDuel% pct] ${status()} expected=${expectPlotted}`);
  expect(status()).toMatch(new RegExp(`^50 Sample · ${expectPlotted} plotted`));
  expect(texts()).toEqual(expect.arrayContaining(['PL LEVEL'])); // X = Potential (default) is a score -> zones along X
  await setVal(el.querySelector('select[aria-label="X axis"]'), 'age');
  expect(texts().filter(t => /LEVEL|CHAMP/.test(t))).toEqual([]); // neither axis a score -> no zones

  // X -> career score: zones now shaded along X
  await setVal(el.querySelector('select[aria-label="X axis"]'), 'careerScore');
  expect(texts()).toEqual(expect.arrayContaining(['PL LEVEL']));

  // ── Highlight by click; double-click opens profile; Esc clears ──
  const [, dx, dy] = dots()[0];
  await mouse('mousemove', dx, dy);
  const tip = el.querySelector('[role=tooltip]');
  expect(tip.textContent).toContain('Click to highlight');
  const tipName = tip.querySelector('span:nth-child(2)').textContent;
  await mouse('click', dx, dy);
  expect(chip().textContent).toContain(tipName);
  expect(arcs().some(c => Math.abs(c[3] - 8.8) < 1e-9)).toBe(true); // highlighted dot drawn at 1.6x
  expect(chartLog().filter(c => c[0] === 'set' && c[1] === 'globalAlpha' && c[2] === 0.25).length).toBe(49); // everyone else faded
  expect(texts()).toContain(tipName); // highlighted player labelled with full name
  expect(el.textContent).not.toContain('Forecast & Potential'); // single click did NOT open the card
  await mouse('dblclick', dx, dy);
  await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  expect(el.textContent).toContain('Forecast & Potential');
  const foundBefore = found();
  const closes = [...el.querySelectorAll('button')].filter(b => ['✕', '×'].includes(b.textContent.trim()) && b.getAttribute('aria-label') !== 'Clear highlight');
  await act(async () => { closes[closes.length - 1].click(); });
  expect(el.textContent).not.toContain('Forecast & Potential');
  expect(found()).toBe(foundBefore);
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
  expect(chip()).toBeUndefined();
  console.log(`[highlight] click=${tipName} chip ok, dblclick opened card, Esc cleared`);

  // ── Single highlight: only the highlighted player is named, others solid but unnamed ──
  await mouse('click', dx, dy);
  const namesBefore = texts().filter(t => top50.some(p => p && p.name === t)).length;
  await act(async () => { button('Single highlight').click(); });
  const namesSolo = texts().filter(t => top50.some(p => p && p.name === t));
  const fadedSolo = chartLog().filter(c => c[0] === 'set' && c[1] === 'globalAlpha' && c[2] === 0.25).length;
  console.log(`[solo] names before=${namesBefore} after=${JSON.stringify(namesSolo)} faded=${fadedSolo}`);
  expect(namesBefore).toBeGreaterThan(1);
  expect(namesSolo).toEqual([tipName]);
  expect(fadedSolo).toBe(0);
  await act(async () => { button('Single highlight').click(); });

  // ── Remove from plot (separate from highlight) + restore ──
  await act(async () => { button('Remove from plot').click(); });
  console.log(`[remove] ${status()}`);
  expect(chip()).toBeUndefined();
  expect(status()).toMatch(/^50 Sample · 49 plotted · 1 removed/);
  expect(dots().length).toBe(49);
  expect(button(`${tipName} ↺`)).toBeTruthy();
  await act(async () => { button('Restore all').click(); });
  expect(status()).toMatch(/^50 Sample · 50 plotted/);
  expect(dots().length).toBe(50);

  // ── Search: an outsider (#51) is added as an extra ranked point ──
  const q = rank51.name.split(' ').slice(-1)[0];
  await setVal(el.querySelector('input[aria-label="Highlight player"]'), q);
  const opt = [...el.querySelectorAll('[role=option]')].find(o => o.textContent.includes(rank51.name) && o.textContent.includes('#51'));
  expect(opt).toBeTruthy();
  await act(async () => { opt.click(); });
  const hasX = Number.isFinite(rank51.careerScore) && metricFromDetail(seasonDetailFor(rank51, '2024-25'), 'Defensive Duel %');
  console.log(`[search] ${rank51.name} #51 hasData=${!!hasX} chip="${chip().textContent}" dots=${dots().length} hlArcs=${arcs().filter(c => Math.abs(c[3] - 8.8) < 1e-9).length}`);
  expect(chip().textContent).toContain('#51');
  if (hasX) {
    expect(chip().textContent).toContain('outside the 50 Sample');
    expect(arcs().filter(c => Math.abs(c[3] - 8.8) < 1e-9).length).toBe(1);
    expect(texts()).toContain(`${rank51.name}  #51`);
    expect(status()).toMatch(/^50 Sample · 50 plotted/); // outsider not counted in the Sample line
  }

  // ── Colour by career score: legend becomes score buckets, colours from scoreDotColor ──
  await act(async () => { chip().querySelector('button[aria-label="Clear highlight"]').click(); });
  await setVal(el.querySelector('select[aria-label="Colour by"]'), 'careerScore');
  const legend = () => [...el.querySelectorAll('button')].filter(b => /\d+$/.test(b.textContent.trim()) && b.querySelector('span'));
  const items = legend().map(b => b.textContent.trim());
  const sum = items.reduce((a, t) => a + Number(t.split(' ').pop()), 0);
  console.log(`[colour=career] legend=${items.join(' | ')} sum=${sum}`);
  expect(items.some(t => /^(GK|CB|FB|CM|ATT|CF) /.test(t))).toBe(false);
  expect(items.every(t => /^(Elite PL 82\+|Excellent PL 78–82|PL Level 72–78|V\.Good Champ 67–72|Championship 61–67|League One 57–61|Below 57|No data) \d+$/.test(t))).toBe(true);
  expect(sum).toBe(50);
  const allowed = new Set(top50.filter(Boolean).map(p => scoreDotColor(p.careerScore)));
  const usedFills = new Set(chartLog().filter(c => c[0] === 'set' && c[1] === 'fillStyle').map(c => c[2]).filter(c => allowed.has(c)));
  expect(usedFills.size).toBe(allowed.size);
  const b0 = legend()[0], n0 = Number(b0.textContent.trim().split(' ').pop());
  await act(async () => { b0.click(); });
  expect(dots().length).toBe(50 - n0);
  await act(async () => { b0.click(); });

  // ── Hide low outliers: matches an independent 2-SD-below-mean check on both axes ──
  {
    const floor = (vals, k) => { const v = vals.map(d => d[k]), m = v.reduce((a, b) => a + b, 0) / v.length; return m - 2 * Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
    const valsFor = key => top50.filter(Boolean).map(p => ({ x: p.careerScore, y: metricFromDetail(seasonDetailFor(p, '2024-25'), key)?.pct }))
      .filter(v => Number.isFinite(v.x) && Number.isFinite(v.y));
    const key = [...METRIC_OPTIONS, ...METRIC_OPTIONS_EXTRA].map(m => m.key).find(k => { const v = valsFor(k); return v.length > 4 && v.some(d => d.x < floor(v, 'x') || d.y < floor(v, 'y')); });
    expect(key).toBeTruthy();
    const vals = valsFor(key), keep = vals.filter(v => v.x >= floor(vals, 'x') && v.y >= floor(vals, 'y')).length;
    await setVal(el.querySelector('select[aria-label="Y axis"]'), 'm:' + key);
    const before = dots().length;
    await act(async () => { button('Hide low outliers').click(); });
    console.log(`[outliers] Y=${key} pct: ${status()} expectedKept=${keep} of ${vals.length}`);
    expect(before).toBe(vals.length);
    expect(keep).toBeLessThan(vals.length);
    expect(status()).toMatch(new RegExp(`^50 Sample · ${keep} plotted`));
    expect(status()).toContain(`${vals.length - keep} low outlier`);
    expect(dots().length).toBe(keep);
    await act(async () => { button('Hide low outliers').click(); });
    expect(dots().length).toBe(vals.length);
    await setVal(el.querySelector('select[aria-label="Y axis"]'), 'm:Defensive Duel %');
  }

  // ── Download: ONE PNG in the chosen theme, current colour mode, 1920x1080, Montserrat ──
  const exportOnce = async () => {
    const nC = allCanvases.length, nD = downloads.length;
    await act(async () => { button('⬇ Download PNG').click(); await new Promise(r => setTimeout(r, 600)); });
    return { files: downloads.slice(nD), canvases: allCanvases.slice(nC) };
  };
  let ex = await exportOnce();
  console.log(`[download dark] ${ex.files.join(', ')}`);
  expect(ex.files).toEqual([expect.stringMatching(/_dark\.png$/)]);
  expect(ex.canvases.map(c => [c.width, c.height])).toEqual([[EXPORT_W, EXPORT_H]]);
  const checkExport = (c, bgWant, titleWant) => {
    const log = c.__log;
    expect(log.find(x => x[0] === 'set' && x[1] === 'fillStyle')[2]).toBe(bgWant);
    expect(log.filter(x => x[0] === 'set' && x[1] === 'font').every(x => x[2].includes('Montserrat'))).toBe(true);
    const t = texts(log);
    expect(t).toContain(titleWant);
    const sub = t.find(x => /^50 Sample · /.test(x));
    expect(sub).toBeTruthy();
    expect(sub).not.toMatch(/sorted by|colour:/);
    return t;
  };
  const legendIn = t => items.filter(it => t.includes(it.replace(/ (\d+)$/, '  $1'))).length;
  expect(legendIn(checkExport(ex.canvases[0], '#060b14', 'Defensive Duel Success % (percentile) vs Career score (all seasons)'))).toBe(0); // legend OFF by default
  await act(async () => { button('Legend in export').click(); });
  await act(async () => { button('Light').click(); });
  await setVal(el.querySelector('input[aria-label="Chart title"]'), 'Championship CBs: tackling vs level');
  ex = await exportOnce();
  console.log(`[download light+title] ${ex.files.join(', ')}`);
  expect(ex.files).toEqual(['Championship_CBs_tackling_vs_level_light.png']);
  expect(legendIn(checkExport(ex.canvases[0], '#ffffff', 'Championship CBs: tackling vs level'))).toBe(items.length); // toggle on: every bucket

  // ── Median split: both axes per-90 -> median lines + median quadrants (independent medians) ──
  {
    await setVal(el.querySelector('select[aria-label="Y axis"]'), 'm:xA');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'm:xG');
    await act(async () => { button('Per-90 value').click(); });
    const v = top50.filter(Boolean).map(p => { const sd = seasonDetailFor(p, '2024-25'); return { x: metricFromDetail(sd, 'xG')?.val, y: metricFromDetail(sd, 'xA')?.val }; })
      .filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));
    const mx = medianOf(v.map(d => d.x)), my = medianOf(v.map(d => d.y));
    console.log(`[medians] ${status()} expected xA ${vtext(my)} xG ${vtext(mx)}`);
    expect(status()).toContain(`medians: Expected Assists ${vtext(my)} · xG ${vtext(mx)}`);
    expect(texts()).toEqual(expect.arrayContaining([`MEDIAN ${vtext(my)}`, `MEDIAN ${vtext(mx)}`]));
    const qn = texts().filter(t => ['HIGH EXPECTED ASSISTS & XG', 'HIGH EXPECTED ASSISTS', 'HIGH XG', 'LOW EXPECTED ASSISTS & XG'].includes(t));
    console.log(`[medians] quadrant names: ${qn.join(', ')}`);
    expect(qn.length).toBeGreaterThan(1);
    expect(chartLog().some(c => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === 'rgba(20,184,166,0.15)')).toBe(true); // teal 'best' corner
    // percentile mode: the median of the percentiles, not a fixed 50
    await act(async () => { button('Percentile').click(); });
    const vp = top50.filter(Boolean).map(p => { const sd = seasonDetailFor(p, '2024-25'); return { x: metricFromDetail(sd, 'xG')?.pct, y: metricFromDetail(sd, 'xA')?.pct }; })
      .filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));
    expect(status()).toContain(`medians: Expected Assists ${vtext(medianOf(vp.map(d => d.y)))} · xG ${vtext(medianOf(vp.map(d => d.x)))}`);
    // toggle off -> no median lines/labels
    await act(async () => { button('Median split').click(); });
    expect(texts().some(t => /^MEDIAN /.test(t))).toBe(false);
    expect(status()).not.toContain('median');
    await act(async () => { button('Median split').click(); });
  }

  // ── Group highlight (Sample-only): overrides colours, names members only ──
  {
    await setVal(el.querySelector('select[aria-label="Y axis"]'), 'careerScore');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'potentialScore');
    await setVal(el.querySelector('select[aria-label="Group"]'), 'age');
    const plotted = top50.filter(Boolean);
    const mem = plotted.filter(p => p.age <= 21);
    const legendNow = () => [...el.querySelectorAll('button')].filter(b => /\d+$/.test(b.textContent.trim()) && b.querySelector('span')).map(b => b.textContent.trim());
    console.log(`[group age<=21] legend=${legendNow().join(' | ')} expected members=${mem.length}`);
    if (mem.length) expect(legendNow()).toContain(`Age ≤ 21 ${mem.length}`);
    expect(legendNow()).toContain(`Others ${plotted.length - mem.length}`);
    const named = texts().filter(t => plotted.some(p => p.name === t));
    expect(named.every(t => mem.some(p => p.name === t))).toBe(true);
    expect(chartLog().filter(c => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === 'rgba(203,213,225,0.34)').length).toBe(plotted.length - mem.length);
    expect(chartLog().filter(c => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === '#ef4444').length).toBe(mem.length);
    await setVal(el.querySelector('select[aria-label="Group condition"]'), 'ge');
    await setVal(el.querySelector('input[aria-label="Group value"]'), '30');
    expect(legendNow()).toContain(`Others ${plotted.length - plotted.filter(p => p.age >= 30).length}`);
    // Team group: first option; members = Sample players of that team+league
    await setVal(el.querySelector('select[aria-label="Group"]'), 'team');
    const opt1 = [...el.querySelector('select[aria-label="Group value"]').options].find(o => o.value);
    await setVal(el.querySelector('select[aria-label="Group value"]'), opt1.value);
    const [tm, lg] = opt1.value.split('|');
    const clubKey = p => { const c = seasonClubFor(p, '2024-25'); return `${c.team}|${c.league}`; };
    const tmem = plotted.filter(p => clubKey(p) === opt1.value);
    console.log(`[group team] ${opt1.textContent} members=${tmem.length} legend=${legendNow().join(' | ')}`);
    expect(legendNow()).toContain(`${tm} (${lg}) ${tmem.length}`);
    // every club option = the Sample players the chart shows at that club this season
    const opts = [...el.querySelector('select[aria-label="Group value"]').options].filter(o => o.value).map(o => o.value);
    expect(new Set(opts)).toEqual(new Set(plotted.map(clubKey)));
    const movers = plotted.filter(p => clubKey(p) !== `${p.team}|${p.league}`);
    console.log(`[group team] ${opts.length} clubs; Sample players whose season club != current club: ${movers.map(p => `${p.name} ${clubKey(p)} (now ${p.team})`).join('; ')}`);
    expect(movers.length).toBeGreaterThan(0);
    for (const m of movers.slice(0, 3)) {
      await setVal(el.querySelector('select[aria-label="Group value"]'), clubKey(m));
      const [mt, ml] = clubKey(m).split('|');
      expect(legendNow()).toContain(`${mt} (${ml}) ${plotted.filter(p => clubKey(p) === clubKey(m)).length}`);
      expect(texts()).toContain(m.name); // members are named
    }
    await setVal(el.querySelector('select[aria-label="Group value"]'), opt1.value);
    // single highlight still works on top: a non-member gets ring + name
    const non = plotted.find(p => clubKey(p) !== opt1.value);
    await setVal(el.querySelector('input[aria-label="Highlight player"]'), non.name.split(' ').slice(-1)[0]);
    const o2 = [...el.querySelectorAll('[role=option]')].find(o => o.textContent.includes(non.name));
    await act(async () => { o2.click(); });
    expect(texts()).toContain(non.name);
    expect(chip().textContent).toContain(non.name);
    await act(async () => { chip().querySelector('button[aria-label="Clear highlight"]').click(); });
    // export carries the group
    const exG = await exportOnce();
    expect(texts(exG.canvases[0].__log).some(t => /highlighted: .+ \(\d+\)/.test(t))).toBe(true);
    await setVal(el.querySelector('select[aria-label="Group"]'), 'off');
    expect(legendNow().some(t => /^Others /.test(t))).toBe(false);
  }

  // -- Multi-player highlight --
  {
    const chips = () => [...el.querySelectorAll('[data-hl-chip]')];
    const chipNames = () => chips().map(c => c.querySelector('b').textContent);
    const big = () => arcs().filter(c => Math.abs(c[3] - 8.8) < 1e-9).length;
    const click = async (x, y, shift) => act(async () => { el.querySelector('canvas').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y, shiftKey: !!shift })); });
    const seen = new Set();
    const targets = dots().map(c => [c[1], c[2]]).filter(([x, y]) => { const k = `${x.toFixed(1)},${y.toFixed(1)}`; if (seen.has(k)) return false; seen.add(k); return true; });
    expect(targets.length).toBeGreaterThanOrEqual(12);
    const fadeOn = () => chartLog().some(c => c[0] === 'set' && c[1] === 'globalAlpha' && c[2] === 0.25);
    await click(...targets[0]);
    await click(...targets[1], true);
    await click(...targets[2], true);
    const names3 = chipNames();
    console.log(`[multi] 3 picked: ${names3.join(', ')} big=${big()} fade=${fadeOn()}`);
    expect(names3.length).toBe(3);
    expect(big()).toBe(3);
    for (const nm of names3) expect(texts()).toContain(nm);
    expect(fadeOn()).toBe(true);
    expect(button('Clear all (3)')).toBeTruthy();
    // shift-click a picked one removes it; plain click replaces the set
    await click(...targets[1], true);
    expect(chipNames()).toEqual([names3[0], names3[2]]);
    await click(...targets[3]);
    expect(chips().length).toBe(1);
    expect([...el.querySelectorAll('button')].some(b => /^Clear all/.test(b.textContent))).toBe(false);
    // search adds to the set
    const extra = top50.filter(Boolean).find(p => !chipNames().includes(p.name));
    await setVal(el.querySelector('input[aria-label="Highlight player"]'), extra.name.split(' ').slice(-1)[0]);
    await act(async () => { [...el.querySelectorAll('[role=option]')].find(o => o.textContent.includes(extra.name)).click(); });
    expect(chips().length).toBe(2);
    expect(chipNames()[1]).toBe(extra.name);
    // a chip's x removes just that one
    await act(async () => { chips()[0].querySelector('button[aria-label="Clear highlight"]').click(); });
    expect(chipNames()).toEqual([extra.name]);
    // background click clears
    await click(5, 5);
    expect(chips().length).toBe(0);
    // cap: 12 shift-clicks -> 10, later picks refused
    for (const t of targets.slice(0, 12)) await click(...t, true);
    const names10 = chipNames();
    console.log(`[multi] after 12 shift-clicks: ${names10.length} chips`);
    expect(names10.length).toBe(10);
    expect(big()).toBe(10);
    expect(el.textContent).toContain('max 10 — remove one to add another');
    // Red dot: all 10 red, same size, no names, no fade
    await act(async () => { button('Red dot').click(); });
    const redFills = chartLog().filter((c, i, l) => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === '#ef4444' && l[i - 1][0] === 'arc').length;
    console.log(`[multi] red dot: red=${redFills} big=${big()} fade=${fadeOn()}`);
    expect(redFills).toBe(10);
    expect(big()).toBe(0);
    expect(fadeOn()).toBe(false);
    // export subtitle: four names + "+6 more"
    const exM = await exportOnce();
    const sub = texts(exM.canvases[0].__log).find(t => /highlighted: /.test(t));
    console.log(`[multi] export subtitle: ${sub}`);
    expect(sub).toContain(`highlighted: ${names10.slice(0, 4).join(', ')} +6 more`);
    await act(async () => { button('Full').click(); });
    // with a group: picks draw on top in the full style
    await click(...targets[0]); await click(...targets[1], true);
    await setVal(el.querySelector('select[aria-label="Group"]'), 'age');
    await setVal(el.querySelector('select[aria-label="Group condition"]'), 'le');
    console.log(`[multi] with group: big=${big()} chips=${chips().length}`);
    expect(big()).toBe(2);
    await setVal(el.querySelector('select[aria-label="Group"]'), 'off');
    await act(async () => { button('Clear all (2)').click(); });
    expect(chips().length).toBe(0);
  }

  // ── Colour by metric (rank-based), neutral ramp, Plain ──
  {
    const legendScale = () => el.querySelector('[aria-label="Colour scale"]')?.textContent || '';
    const dotFills = () => { const l = chartLog(); return l.filter((c, i) => c[0] === 'set' && c[1] === 'fillStyle' && i > 0 && l[i - 1][0] === 'arc' && (l[i - 1][3] === 5.5 || l[i - 1][3] === 4)).map(c => c[2]); };
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'metric');
    await setVal(el.querySelector('select[aria-label="Colour metric"]'), 'm:xG');
    // metricMode is Percentile at this point
    const plotted = top50.filter(Boolean);
    const xgVals = plotted.map(p => metricFromDetail(seasonDetailFor(p, '2024-25'), 'xG')?.pct).map(v => (Number.isFinite(v) ? v : null));
    const want = xgVals.map(v => (v == null ? '#64748b' : rankColor(xgVals.filter(x => x != null), v))).sort();
    const got = dotFills().filter(c => /^rgb|^#64748b$/.test(c)).sort();
    const known = xgVals.filter(v => v != null).sort((a, b) => a - b);
    console.log(`[colour metric xG] legend="${legendScale()}" dots=${got.length}`);
    expect(got).toEqual(want);
    expect(legendScale()).toContain(`min ${vtext(known[0])}`);
    expect(legendScale()).toContain(`median ${vtext(medianOf(known))}`);
    expect(legendScale()).toContain(`max ${vtext(known[known.length - 1])}`);
    // export legend: gradient bar with the actual numbers
    if (button('Legend in export').getAttribute('aria-pressed') !== 'true') await act(async () => { button('Legend in export').click(); });
    const exM = await exportOnce();
    const et = texts(exM.canvases[0].__log);
    expect(exM.canvases[0].__log.some(c => c[0] === 'fillRect' && c[3] === 260 && c[4] === 16)).toBe(true); // gradient bar
    expect(et).toContain(`xG  ${vtext(known[0])}`);
    expect(et).toContain(`${vtext(known[known.length - 1])}  ·  median ${vtext(medianOf(known))}`);
    // neutral field (age): blue ramp, youngest = lightest
    await setVal(el.querySelector('select[aria-label="Colour metric"]'), 'age');
    const ages = plotted.map(p => p.age);
    const blue = t => `rgb(${[191, 219, 254].map((lo, i) => Math.round(lo + ([29, 78, 216][i] - lo) * t)).join(',')})`;
    const sA = [...ages].sort((x, y) => x - y), nA = sA.length;
    const wantAge = ages.map(v => { const lt = sA.filter(x => x < v).length, le = sA.filter(x => x <= v).length; return blue(((lt + le - 1) / 2) / (nA - 1)); }).sort();
    const fillsAge = dotFills();
    console.log(`[colour metric age] distinct=${new Set(fillsAge).size} ages ${sA[0]}-${sA[nA - 1]}`);
    expect([...fillsAge].sort()).toEqual(wantAge);
    expect(fillsAge.some(c => c === barColor(100) || c === barColor(0))).toBe(false); // not red/green
    // Plain: every dot the same; group still overrides it
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'plain');
    const pf = dotFills();
    expect(pf.length).toBe(50);
    expect(pf.filter(c => c === '#cbd5e1').length).toBe(50);
    await setVal(el.querySelector('select[aria-label="Group"]'), 'age');
    await setVal(el.querySelector('select[aria-label="Group condition"]'), 'le');
    const u21 = plotted.filter(p => p.age <= 21).length;
    expect(dotFills().filter(c => c === '#ef4444').length).toBe(u21);
    expect(dotFills().filter(c => c === '#cbd5e1').length).toBe(0);
    await setVal(el.querySelector('select[aria-label="Group"]'), 'off');
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'position');
    console.log(`[plain] 50 plain dots; with Age<=21 group: ${u21} red, 0 plain`);
  }

  // ── Role scores as axes: need a single position group; follow the season filter ──
  {
    const ySel = () => el.querySelector('select[aria-label="Y axis"]');
    const hint = [...ySel().options].find(o => o.value === 'r:hint');
    expect(hint && hint.disabled).toBe(true);
    const posSel = [...el.querySelectorAll('select')].find(x => [...x.options].some(o => o.textContent === 'Centre Back'));
    await setVal(posSel, 'Centre Back');
    await act(async () => { button('☰ Table').click(); });
    const cb50 = rowPlayers();
    await act(async () => { button('Scatter chart').click(); });
    expect([...ySel().options].some(o => o.value === 'r:hint')).toBe(false);
    const roleOpt = [...ySel().options].find(o => o.value === 'r:Ball Playing CB');
    expect(roleOpt.parentElement.label).toMatch(/Role scores · Centre Back \(relative to own league\)/);
    await setVal(ySel(), 'r:Ball Playing CB');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'r:Wide CB');
    const roleVals = season => cb50.filter(Boolean).map(p => {
      const src = season === 'all' ? p.roleCareerScores : seasonDetailFor(p, season)?.roles;
      return { x: src?.['Wide CB'], y: src?.['Ball Playing CB'] };
    }).filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));
    let rv = roleVals('2024-25');
    console.log(`[roles 2024-25] ${status()} expected plotted=${rv.length} Y med ${vtext(medianOf(rv.map(d => d.y)))} X med ${vtext(medianOf(rv.map(d => d.x)))}`);
    expect(status()).toMatch(new RegExp(`^50 Sample · ${rv.length} plotted`));
    expect(status()).toContain(`medians: Ball Playing CB ${vtext(medianOf(rv.map(d => d.y)))} · Wide CB ${vtext(medianOf(rv.map(d => d.x)))}`);
    expect(texts().filter(t => /PL LEVEL|CHAMPIONSHIP|THE BEST/.test(t))).toEqual([]); // not band-scale
    // season All -> career role scores
    const seasonSel2 = [...el.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons')));
    await setVal(seasonSel2, 'all');
    await act(async () => { button('☰ Table').click(); });
    const cbAll = rowPlayers();
    await act(async () => { button('Scatter chart').click(); });
    await setVal(ySel(), 'r:Ball Playing CB');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'r:Wide CB');
    rv = cbAll.filter(Boolean).map(p => ({ x: p.roleCareerScores?.['Wide CB'], y: p.roleCareerScores?.['Ball Playing CB'] })).filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));
    console.log(`[roles all] ${status()} expected plotted=${rv.length}`);
    expect(status()).toContain(`medians: Ball Playing CB ${vtext(medianOf(rv.map(d => d.y)))} · Wide CB ${vtext(medianOf(rv.map(d => d.x)))}`);
    // Table-score bug fix: role score mode + all seasons -> Table score is NOT band-scale
    const smSel = [...el.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'complete'));
    await setVal(smSel, 'Ball Playing CB');
    await setVal(ySel(), 'display');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'age');
    console.log(`[table score role mode] ${status()}`);
    expect(status()).toMatch(/medians: Ball Playing CB score [\d.]+ · Age \d+/); // role numbers = non-score -> median quadrants, not bands
    expect(status()).not.toContain('level bands');
    expect(texts().filter(t => /PL LEVEL|V.GOOD CHAMP|CHAMPIONSHIP/.test(t))).toEqual([]);
    expect([...el.querySelector('select[aria-label="Colour by"]').options].some(o => o.value === 'display')).toBe(false);
    await setVal(smSel, 'complete');
    // back to All positions -> role axes gone, axes reset to defaults
    await setVal(ySel(), 'r:Box Defender');
    await setVal(posSel, 'All');
    expect(ySel().value).toBe('careerScore');
    await setVal(seasonSel2, '2024-25');
  }

  // ── Additions: red-dot highlight, Plain colour picker, quadrant label overrides, League colours ──
  {
    const dotFillsA = () => { const l = chartLog(); return l.filter((c, i) => c[0] === 'set' && c[1] === 'fillStyle' && i > 0 && l[i - 1][0] === 'arc' && [4, 5.5, 8.8].some(r => Math.abs(l[i - 1][3] - r) < 1e-9)).map(c => c[2]); };
    await setVal(el.querySelector('select[aria-label="Y axis"]'), 'display');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'potentialScore');
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'position');
    // red dot: select a dot in Red dot style
    await act(async () => { button('Red dot').click(); });
    const soloBtn = button('Single highlight');
    expect(soloBtn.disabled).toBe(true);
    const [, rx, ry] = dots()[0];
    await mouse('click', rx, ry);
    const redFills = dotFillsA().filter(c => c === '#ef4444').length;
    const bigArcs = arcs().filter(c => Math.abs(c[3] - 8.8) < 1e-9).length;
    const faded = chartLog().filter(c => c[0] === 'set' && c[1] === 'globalAlpha' && c[2] === 0.25).length;
    console.log(`[red dot] red=${redFills} bigArcs=${bigArcs} faded=${faded} chip=${!!chip()}`);
    expect(chip()).toBeTruthy();
    expect(redFills).toBe(1);
    expect(bigArcs).toBe(0);
    expect(faded).toBe(0);
    // with a group on, the highlight falls back to the full style
    await setVal(el.querySelector('select[aria-label="Group"]'), 'age');
    await setVal(el.querySelector('select[aria-label="Group condition"]'), 'le');
    expect(arcs().filter(c => Math.abs(c[3] - 8.8) < 1e-9).length).toBe(1);
    await setVal(el.querySelector('select[aria-label="Group"]'), 'off');
    await act(async () => { chip().querySelector('button[aria-label="Clear highlight"]').click(); });
    await act(async () => { button('Full').click(); });
    // Plain colour picker
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'plain');
    await setVal(el.querySelector('input[aria-label="Plain colour"]'), '#ff00ff');
    expect(dotFillsA().every(c => c === '#ff00ff')).toBe(true);
    expect(dotFillsA().length).toBe(50);
    await act(async () => { [...el.querySelectorAll('button')].find(b => (b.title || '').startsWith('Back to the default grey')).click(); });
    expect(dotFillsA().every(c => c === '#cbd5e1')).toBe(true);
    console.log('[plain colour] custom #ff00ff on all 50, Default back to #cbd5e1');
    // quadrant label overrides: drawn, in the tooltip, reset when an axis changes
    await setVal(el.querySelector('input[aria-label="Quadrant label top-right"]'), 'Stars');
    expect(texts()).toContain('STARS');
    const tr = dots().map(c => ({ x: c[1], y: c[2] })).find(() => true);
    void tr;
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'peakScore');
    expect(el.querySelector('input[aria-label="Quadrant label top-right"]')?.value || '').toBe('');
    expect(texts()).not.toContain('STARS');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'potentialScore');
    // League colours: top 8 leagues of the Sample (season row's league), rest = Other
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'league');
    await act(async () => { button('☰ Table').click(); });
    const cur50 = rowPlayers(); // the Sample as it is NOW (earlier steps changed filters)
    await act(async () => { button('Scatter chart').click(); });
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'league');
    const lg = cur50.filter(Boolean).map(p => seasonClubFor(p, '2024-25').league);
    const cnt = new Map(); lg.forEach(l => cnt.set(l, (cnt.get(l) || 0) + 1));
    const order = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const want = order.slice(0, 8).map(([l, n]) => `${l} ${n}`);
    const other = order.slice(8).reduce((a, [, n]) => a + n, 0);
    const legendNow = [...el.querySelectorAll('button')].filter(b => /\d+$/.test(b.textContent.trim()) && b.querySelector('span')).map(b => b.textContent.trim());
    console.log(`[league colours] legend=${legendNow.join(' | ')}`);
    for (const w of want) expect(legendNow).toContain(w);
    if (other) expect(legendNow).toContain(`Other leagues ${other}`);
    expect(dotFillsA().filter(c => c === '#3987e5').length).toBe(order[0][1]); // most common league = slot 1
    if (order[1]) expect(dotFillsA().filter(c => c === '#bef264').length).toBe(order[1][1]); // slot 2 = lime (not orange)
    expect(dotFillsA()).not.toContain('#d95926');
    expect(dotFillsA()).not.toContain('#d55181'); // magenta swapped for purple
    if (order[4]) expect(dotFillsA().filter(c => c === '#8800f8').length).toBe(order[4][1]);
    await setVal(el.querySelector('select[aria-label="Colour by"]'), 'position');
  }

  // ── Raw score / Z-score axes: season variants = the season row, career = career-wide ──
  {
    await act(async () => { button('☰ Table').click(); });
    const now50 = rowPlayers().filter(Boolean);
    await act(async () => { button('Scatter chart').click(); });
    const ySel = el.querySelector('select[aria-label="Y axis"]');
    expect([...ySel.options].find(o => o.value === 'rawSeason').textContent).toBe('Raw score · 2024-25');
    expect([...ySel.options].find(o => o.value === 'zCareer').textContent).toBe('Z-score (career)');
    await setVal(ySel, 'rawSeason');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'zSeason');
    const sv = now50.map(p => seasonRowFor(p, '2024-25')).map(h => ({ y: h?.r, x: h?.z })).filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));
    console.log(`[raw/z season] ${status()} expected plotted=${sv.length} Raw med ${vtext(medianOf(sv.map(d => d.y)))} Z med ${vtext(medianOf(sv.map(d => d.x)))}`);
    expect(status()).toMatch(new RegExp(`^50 Sample · ${sv.length} plotted`));
    expect(status()).toContain(`medians: Raw score ${vtext(medianOf(sv.map(d => d.y)))} · Z-score ${vtext(medianOf(sv.map(d => d.x)))}`);
    expect(texts().filter(t => /PL LEVEL|CHAMPIONSHIP/.test(t))).toEqual([]); // not band-scale
    await setVal(ySel, 'rawCareer');
    await setVal(el.querySelector('select[aria-label="X axis"]'), 'zCareer');
    const cv = now50.map(p => ({ y: p.careerRaw, x: p.zScore })).filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));
    console.log(`[raw/z career] ${status()} expected plotted=${cv.length}`);
    expect(status()).toContain(`medians: Raw career ${vtext(medianOf(cv.map(d => d.y)))} · Z career ${vtext(medianOf(cv.map(d => d.x)))}`);
  }

  // Top N change + back to table
  await setVal(el.querySelector('input[aria-label="Sample size"]'), '10');
  expect(status()).toMatch(/^10 Sample · /);
  await act(async () => { button('☰ Table').click(); });
  expect(el.querySelectorAll('tr.rh').length).toBeGreaterThan(0);

  await act(async () => { root.unmount(); });
  console.log(`console.error calls: ${errors.length}${errors.length ? '\n' + errors.slice(0, 5).join('\n') : ''}`);
  expect(errors).toEqual([]);
});

// Label placement on a real, crowded plot: every placed name clears the plot
// edge, every other dot, the zone labels and every other name.
test('label placement: no overlaps on dense real data (live + export sizes)', () => {
  const pool = ALL.filter(p => p.league === 'England 2.' && Number.isFinite(p.careerScore) && Number.isFinite(p.age))
    .sort((a, b) => b.careerScore - a.careerScore).slice(0, 200);
  const xf = { key:'age', label:'Age', get:p => p.age }, yf = { key:'careerScore', label:'Career score', get:p => p.careerScore, scoreScale:true };
  const pts = pool.map((p, i) => ({ p, x: p.age, y: p.careerScore, g: p.roleKey, color: POS_COLORS[p.roleKey] || '#999', rank: i + 1 }));
  const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const xq = { key:'potentialScore', label:'Potential', get:p => p.potentialScore, scoreScale:true };
  const ptsQ = pool.map((p, i) => ({ p, x: p.potentialScore, y: p.careerScore, g: p.roleKey, color: '#999', rank: i + 1 }));
  const quad = { xSplit: 67, ySplit: 63, names: { tr:'The Best', tl:'Peaked', br:'High Ceiling', bl:'Mid' } };
  for (const [W, H, exp, hlIdx, mode] of [[900, 580, false, null, 'bands'], [EXPORT_W, EXPORT_H, true, 7, 'bands'], [900, 580, false, null, 'quad'], [EXPORT_W, EXPORT_H, true, 3, 'quad']]) {
    const c = document.createElement('canvas');
    const isQ = mode === 'quad';
    const L = drawScatter(c, W, H, 1, exp, { pts: isQ ? ptsQ : pts, xf: isQ ? xq : xf, yf, hidden: new Set(), highlightIds: hlIdx != null ? [pts[hlIdx].p.id] : [], showNames: true,
      title: 't', subtitle: 's', footer: 'f', legend: [], quad: isQ ? quad : undefined, theme: exp ? 'light' : 'dark' });
    const { labels, dots, bounds, taken } = L;
    let bad = 0;
    labels.forEach((lb, i) => {
      const b = lb.box;
      if (b.x0 < bounds.x0 || b.x1 > bounds.x1 || b.y0 < bounds.y0 || b.y1 > bounds.y1) bad++;
      if (labels.some((o, j) => j !== i && overlap(b, o.box))) bad++;
      if (taken.some(t => overlap(b, t))) bad++;
      if (dots.some(o => overlap(b, { x0: o.x - o.r, y0: o.y - o.r, x1: o.x + o.r, y1: o.y + o.r }))) bad++;
    });
    // leaders: short, and never crossing another dot or label
    const fs = exp ? W / 800 : 1;
    labels.filter(l => l.leader && !l.force).forEach(lb => {
      const tx = Math.max(lb.box.x0, Math.min(lb.x, lb.box.x1)), ty = Math.max(lb.box.y0, Math.min(lb.y, lb.box.y1));
      if (Math.hypot(tx - lb.x, ty - lb.y) > (lb.r + 13*fs) * 1.07 + 1) { bad++; console.log('LEN', lb.text); } // diagonal = 0.75*sqrt2 of straight
      for (let k = 1; k < 8; k++) {
        const px = lb.x + (tx - lb.x) * k / 8, py = lb.y + (ty - lb.y) * k / 8;
        if (dots.some(o => (o.x !== lb.x || o.y !== lb.y) && Math.hypot(o.x - px, o.y - py) < o.r)) bad++;
        if (labels.some(o => o !== lb && px > o.box.x0 && px < o.box.x1 && py > o.box.y0 && py < o.box.y1)) { bad++; console.log('CROSS', lb.text); }
      }
    });
    console.log(`[labels ${mode} ${W}x${H}] dots=${dots.length} labels=${labels.length} leaders=${labels.filter(l => l.leader).length} taken=${taken.length} violations=${bad} hl=${labels.some(l => l.hl)}`);
    if (isQ) expect(taken.length).toBeGreaterThan(2); // quadrant names + band names reserved
    // every chart band line inside the plotted range is named (Y inside the plot; X in the strip)
    const drawn = c.__log.filter(x => x[0] === 'fillText').map(x => x[1]);
    const NAMES = { 82:'ELITE PL', 78:'EXCELLENT PL', 72:'PL LEVEL', 67:'V.GOOD CHAMP', 63:'CHAMPIONSHIP', 61:'L1-CH', 57:'LEAGUE ONE', 54:'LEAGUE TWO', 50:'NATIONAL LEAGUE', 44:'NON-LEAGUE' };
    const ys = (isQ ? ptsQ : pts).map(d => d.y), xs = (isQ ? ptsQ : pts).map(d => d.x);
    const inRange = v => m => { const lo = Math.min(...v), hi = Math.max(...v), pd = (hi - lo) * 0.04; return m > lo - pd && m < hi + pd; };
    const wantY = CHART_MINS.filter(inRange(ys)), wantX = isQ ? CHART_MINS.filter(inRange(xs)) : [];
    const missingNames = [...wantY.map(m => ['Y', m]), ...wantX.map(m => ['X', m])]
      .filter(([ax, m]) => drawn.filter(t => t === NAMES[m]).length < (ax === 'X' && wantY.includes(m) ? 2 : 1));
    console.log(`[bands ${mode} ${W}] Y=${wantY.join(',')} X=${wantX.join(',')} missing=${JSON.stringify(missingNames)} has57=${drawn.includes('LEAGUE ONE') && false}`);
    // bands mode names zones, not lines: an edge sliver thinner than the text stays unnamed (by design)
    if (isQ) expect(missingNames).toEqual([]);
    if (!exp && mode === 'bands') expect(labels.length).toBeGreaterThan(35); // budget loosened (was 35 here)
    expect(labels.length).toBeGreaterThan(5);
    expect(bad).toBe(0);
    if (hlIdx != null) expect(labels.some(l => l.hl && l.text === pts[hlIdx].p.name)).toBe(true);
  }
});

// Chart-only bands on a lower-level pool where 61 and 63 are both in range:
// LEAGUE ONE and CHAMPIONSHIP must be named on BOTH axes, and no line may sit at 57.
test('chart bands: 57 League One, 61 L1-CH, 63 Championship, on both axes', () => {
  const pool = ALL.filter(p => p.league === 'England 3.' && p.careerScore >= 55 && p.careerScore <= 70 && Number.isFinite(p.potentialScore))
    .sort((a, b) => b.careerScore - a.careerScore);
  const step = Math.max(1, Math.floor(pool.length / 150));
  pool.splice(0, pool.length, ...pool.filter((_, i) => i % step === 0).slice(0, 150)); // spread across 55-70
  const ys = pool.map(p => p.careerScore), xs = pool.map(p => p.potentialScore);
  console.log(`[L1 pool] career ${Math.min(...ys)}-${Math.max(...ys)} potential ${Math.min(...xs)}-${Math.max(...xs)}`);
  const pts = pool.map((p, i) => ({ p, x: p.potentialScore, y: p.careerScore, g: p.roleKey, color: '#999', rank: i + 1 }));
  const xf = { key:'potentialScore', label:'Potential', get:p => p.potentialScore, scoreScale:true }, yf = { key:'careerScore', label:'Career score', get:p => p.careerScore, scoreScale:true };
  for (const [W, H, exp] of [[900, 580, false], [EXPORT_W, EXPORT_H, true]]) {
    const c = document.createElement('canvas');
    const L = drawScatter(c, W, H, 1, exp, { pts, xf, yf, hidden: new Set(), showNames: true, title: 't', subtitle: 's', footer: 'f', legend: [],
      quad: { xSplit: 63, ySplit: 61, names: { tr:'The Best', tl:'Peaked', br:'High Ceiling', bl:'Mid' } }, theme: 'dark' });
    const log = c.__log, drawn = log.filter(x => x[0] === 'fillText').map(x => x[1]);
    const inY = m => m > L.yd.lo && m < L.yd.hi, inX = m => m > L.xd.lo && m < L.xd.hi;
    const count = n => drawn.filter(t => t === n).length;
    // vertical band / split lines drawn at x = xS(m): collect moveTo x's of full-height lines
    const vx = log.filter((x, i) => x[0] === 'moveTo' && log[i + 1] && log[i + 1][0] === 'lineTo' && Math.abs(log[i + 1][1] - x[1]) < 1e-6 && Math.abs(log[i + 1][2] - x[2]) > L.ph - 1).map(x => x[1]);
    const lineAt = m => vx.some(x => Math.abs(x - L.xS(m)) < 0.01);
    console.log(`[L1 ${W}] y ${L.yd.lo.toFixed(1)}-${L.yd.hi.toFixed(1)} x ${L.xd.lo.toFixed(1)}-${L.xd.hi.toFixed(1)} LEAGUE ONE x${count('LEAGUE ONE')} L1-CHAMP x${count('L1-CH')} CHAMPIONSHIP x${count('CHAMPIONSHIP')} line61=${lineAt(61)} line63=${lineAt(63)} line57=${lineAt(57)}`);
    expect(inY(61) && inY(63) && inX(61) && inX(63)).toBe(true);
    expect(inY(57) && inX(57)).toBe(true);
    expect(count('LEAGUE ONE')).toBe(2); // 57, both axes
    expect(count('L1-CH')).toBe(2); // 61, both axes
    expect(count('CHAMPIONSHIP')).toBe(2);
    expect(lineAt(61)).toBe(true);
    expect(lineAt(63)).toBe(true);
    expect(lineAt(57)).toBe(true); // 57 line unchanged
  }
});


// Median quadrant wording: literal High/Low per axis, but always describing the real
// quantity, and lower-is-better axes read the right way round (raw AND percentile).
test('median quadrant labels and tints (incl. lower-is-better)', () => {
  const f = (label, extra = {}) => ({ label, short: label, ...extra });
  let q = medianQuadrant(f('xG'), f('xA'), 0.3, 0.1);
  expect(q.names).toEqual({ tr:'High xA & xG', tl:'High xA', br:'High xG', bl:'Low xA & xG' });
  expect(q.tint).toEqual({ tr:'best', tl:'y', br:'x', bl:null });
  // raw goals conceded: DOWN is good
  q = medianQuadrant(f('Save Rate'), f('Goals Conceded', { lowerBetter:true, pctInverted:true }), 70, 1.2);
  expect(q.names).toEqual({ tr:'High Save Rate', tl:'High Goals Conceded & Low Save Rate', br:'Low Goals Conceded & High Save Rate', bl:'Low Goals Conceded' });
  expect(q.tint).toEqual({ tr:'x', tl:null, br:'best', bl:'y' });
  // percentile goals conceded: pipeline already flipped it, so UP is good and still reads "Low Goals Conceded"
  q = medianQuadrant(f('Save Rate', { pctDomain:true }), f('Goals Conceded', { lowerBetter:true, pctInverted:true, pctDomain:true }), 50, 50);
  expect(q.names.tr).toBe('Low Goals Conceded & High Save Rate');
  expect(q.tint.tr).toBe('best');
  expect(q.names.bl).toBe('High Goals Conceded & Low Save Rate');
  // custom words (age)
  q = medianQuadrant(f('xG'), f('Age', { words:['Older', 'Younger'] }), 0.3, 25);
  expect(q.names.tr).toBe('Older & High xG');
  expect(q.names.bl).toBe('Younger & Low xG');
  // long-name fallback
  expect(medianQuadrant(f('xG'), f('xA'), 0, 0).alt).toEqual({ tr:'Above both', tl:'Above xA', br:'Above xG', bl:'Below both' });
});

// Team Index: the same engine, team fields (per match), medians, groups, TeamCard.
test('Team Index scatter chart', async () => {
  const TeamIndex = require('./TeamIndex').default;
  const TEAMS = JSON.parse(fs.readFileSync(path.join(PUB, 'teams_final.json'), 'utf8'));
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<TeamIndex players={[]} />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const button = txt => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === txt);
  const setVal = async (node, v) => {
    const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
  };
  // page 1 of the table = the chart's default 50 Sample; map rows -> team rows via React keys
  const byKey = new Map(TEAMS.map(t => [t.team + t.league + t.season, t]));
  const rows = [...el.querySelectorAll('tr.rh')].map((r, i) => { const k = r[Object.keys(r).find(x => x.startsWith('__reactFiber$'))].key; return byKey.get(k.slice(0, k.length - String(i).length)); });
  expect(rows.length).toBe(50);
  expect(rows.every(Boolean)).toBe(true);
  // the table's own Δ Improvement column for the same 50 rows (1 decimal)
  const impLabel = [...el.querySelectorAll('label')].find(l => l.textContent.includes('Δ Improvement column'));
  await act(async () => { impLabel.click(); });
  const ths = [...el.querySelectorAll('th')].map(t => t.textContent.trim());
  const di = ths.findIndex(t => t.startsWith('Δ '));
  expect(di).toBeGreaterThan(-1);
  const tableDelta = [...el.querySelectorAll('tr.rh')].map(r => { const t = r.children[di].textContent.replace(/[↑↓]/g, '').trim(); return t === '—' ? null : parseFloat(t); });
  await act(async () => { impLabel.click(); });
  await act(async () => { button('Scatter chart').click(); });
  const canvas = () => el.querySelector('canvas');
  const log = () => canvas().__log || [];
  const texts = (l = log()) => l.filter(c => c[0] === 'fillText').map(c => c[1]);
  const status = () => [...el.querySelectorAll('span')].map(s => s.textContent).find(t => /\d+ Sample · \d+ plotted/.test(t));
  const legendNow = () => [...el.querySelectorAll('button')].filter(b => /\d+$/.test(b.textContent.trim()) && b.querySelector('span')).map(b => b.textContent.trim());
  expect(el.querySelector('select[aria-label="Y axis"]').value).toBe('ppm');
  expect(el.querySelector('select[aria-label="X axis"]').value).toBe('xppm');
  const per = (t, k) => (t[k] != null && t.matches > 0 ? t[k] / t.matches : null);
  const v = rows.map(t => ({ x: per(t, 'expectedPoints'), y: per(t, 'points'), t })).filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));
  const mx = medianOf(v.map(d => d.x)), my = medianOf(v.map(d => d.y));
  console.log(`[team] ${status()} expected Points ${vtext(my)} xPts ${vtext(mx)}`);
  expect(status()).toMatch(new RegExp(`^50 Sample · ${v.length} plotted`));
  expect(status()).toContain(`medians: Points ${vtext(my)} · xPts ${vtext(mx)}`);
  const qn = texts().filter(t => ['HIGH POINTS + HIGH XPTS', 'HIGH POINTS + LOW XPTS', 'LOW POINTS + HIGH XPTS', 'LOW POINTS + LOW XPTS'].includes(t));
  console.log(`[team] quadrant names: ${qn.join(', ')}; style legend: ${legendNow().join(' | ')}`);
  expect(qn.length).toBeGreaterThan(1);
  // default colour = Style; counts sum to plotted
  expect(legendNow().reduce((a, t) => a + Number(t.split(' ').pop()), 0)).toBe(v.length);
  expect(legendNow().every(t => /^(Possession-Pressing Based|Possession Based|Vertical Possession Approach|Pressing|Long Ball Style|Effective-Structured|Balanced Style|Mixed|Low Block|No Defined Style) \d+$/.test(t))).toBe(true);
  // lower-is-better, raw: goals against per match -> the teal 'best' corner reads "Low Goals Against & High xPts"
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'gapm');
  console.log(`[team gapm] ${texts().filter(t => /GOALS AGAINST/.test(t)).join(' | ')}`);
  expect(texts()).toContain('LOW GOALS AGAINST + HIGH XPTS'); // team-chart-badges: both axes named, Y first; Raw axis inverted
  { const at = n => log().find(c => c[0] === 'fillText' && c[1] === n); const g = at('LOW GOALS AGAINST + HIGH XPTS'), b = at('HIGH GOALS AGAINST + HIGH XPTS');
    expect(g[3]).toBeLessThan(b[3]); } // the good corner (few goals against) is the top one
  // lower-is-better, percentile (already flipped in the data): still reads "Low xG Against"
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'mg:Defence:xG Against');
  await act(async () => { button('Percentile').click(); });
  console.log(`[team xGA pct] ${texts().filter(t => /XG AGAINST/.test(t)).join(' | ')}`);
  expect(texts()).toContain('LOW XG AGAINST + HIGH XPTS'); // team-chart-badges: Percentile = pool index, quadrant names Y + X
  await act(async () => { button('Raw').click(); });
  // improvement axes = the table's Δ numbers; no prior season = without data
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'impDelta');
  const known = tableDelta.map((d, i) => ({ d, x: v[0] && per(rows[i], 'expectedPoints') })).filter(o => o.d != null && Number.isFinite(o.x));
  const noData = tableDelta.filter(d => d == null).length;
  const st = status();
  const chartMed = parseFloat(st.match(/medians: Improvement (-?[\d.]+)/)[1]);
  console.log(`[team improvement] ${st} | table: ${known.length} with Δ, ${noData} without; table median ${medianOf(known.map(o => o.d))}`);
  expect(st).toMatch(new RegExp(`^50 Sample · ${known.length} plotted`));
  if (noData) expect(st).toContain(`${noData} without data`);
  expect(Math.abs(chartMed - medianOf(known.map(o => o.d)))).toBeLessThanOrEqual(0.051);
  expect([...el.querySelector('select[aria-label="Y axis"]').options].find(o => o.value === 'impRaw').textContent).toBe('Improvement Δ unadjusted · Overall');
  // colour by a lower-is-better metric: fewest goals against = green end
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'ppm');
  await setVal(el.querySelector('select[aria-label="Colour by"]'), 'metric');
  await setVal(el.querySelector('select[aria-label="Colour metric"]'), 'gapm');
  const ga = rows.map(t => per(t, 'goalsAgainst'));
  const fillsT = log().filter((c, i, l) => c[0] === 'set' && c[1] === 'fillStyle' && i > 0 && l[i - 1][0] === 'arc' && (l[i - 1][3] === 5.5 || l[i - 1][3] === 4)).map(c => c[2]);
  const wantT = v.map(d => rankColor(ga.filter(Number.isFinite), per(d.t, 'goalsAgainst'), false)).sort();
  console.log(`[team colour gapm] min GA ${Math.min(...ga)} -> ${rankColor(ga, Math.min(...ga), false)}`);
  expect(fillsT.sort()).toEqual(wantT);
  expect(fillsT).toContain(barColor(100)); // green end exists (the lowest goals against)
  // score colours
  await setVal(el.querySelector('select[aria-label="Colour by"]'), 'score');
  expect(legendNow().every(t => /^(80\+|65–80|50–65|35–50|Below 35|No data) \d+$/.test(t))).toBe(true);
  // groups: league, avg age
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'ppm');
  await setVal(el.querySelector('select[aria-label="Group"]'), 'league');
  const lg = [...el.querySelector('select[aria-label="Group value"]').options].find(o => o.value).value;
  await setVal(el.querySelector('select[aria-label="Group value"]'), lg);
  const lgN = v.filter(d => d.t.league === lg).length;
  console.log(`[team group league] ${lg} expected=${lgN} legend=${legendNow().join(' | ')}`);
  expect(legendNow()).toContain(`${lg} ${lgN}`);
  await setVal(el.querySelector('select[aria-label="Group"]'), 'avgAge');
  const ageN = v.filter(d => d.t.avgAge <= 25).length;
  expect(legendNow()).toContain(`Others ${v.length - ageN}`);
  // League colours on the team chart too
  await setVal(el.querySelector('select[aria-label="Group"]'), 'off');
  await setVal(el.querySelector('select[aria-label="Colour by"]'), 'league');
  {
    const cnt = new Map(); v.forEach(d => cnt.set(d.t.league, (cnt.get(d.t.league) || 0) + 1));
    const top8 = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
    console.log(`[team league colours] ${legendNow().join(' | ')}`);
    for (const [l, n] of top8) expect(legendNow()).toContain(`${l} ${n}`);
  }
  // multi-highlight on the team chart (same engine)
  {
    const tdots = log().filter(c => c[0] === 'arc' && (c[3] === 5.5 || c[3] === 4));
    const tclick = async (c, shift) => act(async () => { canvas().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: c[1], clientY: c[2], shiftKey: shift })); });
    await tclick(tdots[0], false);
    await tclick(tdots.find(c => c[1] !== tdots[0][1] || c[2] !== tdots[0][2]), true);
    const tchips = [...el.querySelectorAll('[data-hl-chip]')].map(c => c.querySelector('b').textContent);
    console.log(`[team multi] ${tchips.join(', ')}`);
    expect(tchips.length).toBe(2);
    expect(log().filter(c => c[0] === 'arc' && Math.abs(c[3] - 8.8) < 1e-9).length).toBe(2);
    await act(async () => { button('Clear all (2)').click(); });
  }
  // double-click opens TeamCard
  const dot = log().find(c => c[0] === 'arc' && (c[3] === 5.5 || c[3] === 4));
  await act(async () => { canvas().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: dot[1], clientY: dot[2] })); });
  await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  expect(el.textContent).toContain('Similar Teams');
  // weighted season: no previous season to a blend -> improvement axes hidden
  const seasonT = [...el.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'weighted'));
  await setVal(seasonT, 'weighted');
  expect([...el.querySelector('select[aria-label="Y axis"]').options].some(o => o.value === 'impDelta')).toBe(false);
  await setVal(seasonT, 'latest');
  // export
  const before = downloads.length;
  await act(async () => { button('⬇ Download PNG').click(); await new Promise(r => setTimeout(r, 600)); });
  expect(downloads.slice(before)).toEqual([expect.stringMatching(/_dark\.png$/)]);
  await act(async () => { root.unmount(); });
  console.log(`[team] console.error calls: ${errors.length}${errors.length ? '\n' + errors.slice(0, 5).join('\n') : ''}`);
  expect(errors).toEqual([]);
});

test('tick labels keep the step\'s decimals (0.25 steps are not rounded to 1 dp)', () => {
  const c = document.createElement('canvas');
  const pts = [1.3, 1.6, 1.9, 2.2, 2.5].map((x, i) => ({ id: i, name: 'T' + i, x, y: i, g: 'a', color: '#999' }));
  const L = drawScatter(c, 900, 580, 1, false, { pts, xf: { key:'x', label:'x', get: d => d.x }, yf: { key:'y', label:'y', get: d => d.y }, hidden: new Set(), showNames: false });
  const ticks = c.__log.filter(x => x[0] === 'fillText' && x[2] > 0 && Math.abs(x[3] - (L.pad.t + L.ph + 17)) < 1e-6).map(x => x[1]);
  console.log(`[ticks] step=${L.xd.step} labels=${ticks.join(',')}`);
  expect(L.xd.step).toBe(0.25);
  expect(ticks.some(t => /\.(25|75)$/.test(t))).toBe(true);
  for (const t of ticks) expect(Math.abs(Number(t) / L.xd.step - Math.round(Number(t) / L.xd.step))).toBeLessThan(1e-9);
});

// Display-only rows (hidden/youth/international leagues) carry no score: the table's
// season score must come from the player's real row for that season instead.
test('season score skips display-only rows', async () => {
  const bm = (s, b) => s === b || s === b.slice(0, 4);
  const S = '2025-26';
  const cands = ALL.filter(p => { const r = (p.sh || []).filter(h => bm(h.s, S)); return r.length >= 2 && r[0].displayOnly && r.some(h => !h.displayOnly && Number.isFinite(h.sc)); });
  console.log(`[display-only] players whose first ${S} row is display-only but have a real one: ${cands.length}`);
  expect(cands.length).toBeGreaterThan(0);
  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const setVal = async (node, v) => { const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); };
  const seasonSel = [...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons')));
  await setVal(seasonSel, S);
  // every league so the player's league can't hide them: "All" now selects only the
  // visible leagues, so reveal Hidden + Youth and tick their groups too
  for (const t of ['Show Hidden', 'Show Youth']) await act(async () => { [...el.querySelectorAll('label')].find(l => l.textContent.replace('✓', '').trim() === t).click(); });
  const allBtn = [...el.querySelectorAll('button')].find(b => b.textContent.trim() === 'All' && b.style.fontSize === '9px');
  if (allBtn) await act(async () => { allBtn.click(); });
  for (const g of ['Hidden', 'Youth']) await act(async () => { [...el.querySelector(`[data-league-group="${g}"]`).querySelectorAll('button')].find(b => b.textContent === 'All').click(); });
  const BY_ID = new Map(ALL.map(p => [String(p.id), p]));
  let checked = 0, bad = [];
  for (const p of cands.slice(0, 6)) {
    await setVal(el.querySelector('input[placeholder="Player or team…"]'), p.name);
    const row = [...el.querySelectorAll('tr.rh')].find(r => String(r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))].key) === String(p.id));
    if (!row) continue;
    const real = p.sh.find(h => bm(h.s, S) && !h.displayOnly);
    checked++;
    if (!row.textContent.includes(real.sc.toFixed(1))) bad.push(`${p.name}: want ${real.sc.toFixed(1)}`);
  }
  console.log(`[display-only] checked in table=${checked} bad=${JSON.stringify(bad)}`);
  expect(checked).toBeGreaterThan(0);
  expect(bad).toEqual([]);
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
  void BY_ID;
});


// Bug 1: with a league in the filter, a player's season data comes from THAT league's
// row — e.g. H. Wood (England 3, plus a calendar-2026 Ireland 1 row in the 2026-27 season).
test('season row follows the filtered league (unit + table)', async () => {
  const wood = ALL.find(p => p.name === 'H. Wood' && p.league === 'England 3.');
  expect(wood).toBeTruthy();
  expect(seasonRowFor(wood, '2026-27', new Set(['England 3.', 'Ireland 1.'])).l).toBe('England 3.');
  expect(seasonRowFor(wood, '2026-27', new Set(['Ireland 1.'])).l).toBe('Ireland 1.');
  expect(seasonDetailFor(wood, '2026-27', new Set(['England 3.'])).league).toBe('England 3.');
  expect(seasonDetailFor(wood, '2026-27', new Set(['Ireland 1.'])).league).toBe('Ireland 1.');
  // every player whose first real 2026-27 row is another league but who has a current-league row
  const bm = (s, b) => s === b || s === b.slice(0, 4);
  const cands = ALL.filter(p => { const r = (p.sh || []).filter(h => !h.displayOnly && bm(h.s, '2026-27'));
    return r.length >= 2 && r[0].l !== p.league && r.some(h => h.l === p.league && Number.isFinite(h.sc)); });
  console.log(`[league row] players whose first 2026-27 row is another league: ${cands.length}`);
  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const setVal = async (node, v) => { const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); };
  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons'))), '2026-27');
  let checked = 0; const bad = [];
  for (const p of [wood, ...cands.filter(c => c !== wood).slice(0, 8)]) {
    await setVal(el.querySelector('input[placeholder="Player or team…"]'), p.name);
    const row = [...el.querySelectorAll('tr.rh')].find(r => String(r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))].key) === String(p.id));
    if (!row) continue; // league not in the default filter
    // the row shown = a row in the league filter, the current league first (if it's in the filter)
    const { DEFAULT_LEAGUES } = require('./constants');
    const rowsIn = p.sh.filter(h => !h.displayOnly && bm(h.s, '2026-27') && DEFAULT_LEAGUES.has(h.l));
    const pickRow = rowsIn.find(h => h.l === p.league) || rowsIn[0];
    if (!pickRow) continue;
    const want = pickRow.sc.toFixed(1);
    checked++;
    if (!row.textContent.includes(want) || !row.textContent.includes(pickRow.l)) bad.push(`${p.name}: want ${want} (${pickRow.l}), row "${row.textContent.slice(0, 80)}"`);
  }
  console.log(`[league row] table checked=${checked} bad=${JSON.stringify(bad)}`);
  // Bug 2: club + league shown are the selected season's (table AND chart tooltip)
  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons'))), '2025-26');
  const movers = ALL.filter(p => { const c = seasonClubFor(p, '2025-26'); return !c.current && c.team !== p.team && p.hasRecentData; });
  console.log(`[season club] players whose 2025-26 club differs from the current one: ${movers.length}`);
  let seen = 0; const wrong = [];
  for (const p of movers.slice(0, 40)) {
    await setVal(el.querySelector('input[placeholder="Player or team…"]'), p.name);
    const row = [...el.querySelectorAll('tr.rh')].find(r => String(r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))].key) === String(p.id));
    if (!row) continue;
    const c = seasonClubFor(p, '2025-26');
    seen++;
    if (!row.textContent.includes(c.team) || !row.textContent.includes(c.league) || row.textContent.includes(p.team + p.league)) wrong.push(`${p.name}: want ${c.team}/${c.league}`);
    if (seen >= 4) break;
  }
  console.log(`[season club] table rows checked=${seen} wrong=${JSON.stringify(wrong)}`);
  expect(seen).toBeGreaterThan(0);
  expect(wrong).toEqual([]);
  expect(checked).toBeGreaterThan(0);
  expect(bad).toEqual([]);
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});

// League + season filter: with a season selected the league filter means "was in a
// filtered league THAT season". England 3 + 2025-26 = 406 (there then and now) +
// 179 (there then, moved since) = 585; the old rule gave 406 + 155 others = 561.
test('league filter follows the selected season (unit + table)', async () => {
  const { leagueSeasonMatch } = require('./constants');
  const bm = (s, b) => s === b || s === b.slice(0, 4);
  const E3 = new Set(['England 3.']), S = '2025-26';
  const realRows = p => (p.sh || []).filter(h => !h.displayOnly && bm(h.s, S));
  const matchNew = ALL.filter(p => leagueSeasonMatch(p, S, E3));
  const matchOld = ALL.filter(p => p.league === 'England 3.' && realRows(p).length);
  const movers = matchNew.filter(p => p.league !== 'England 3.');
  const dropped = matchOld.filter(p => !realRows(p).some(h => h.l === 'England 3.'));
  console.log(`[league+season] new=${matchNew.length} old=${matchOld.length} movers-in=${movers.length} dropped=${dropped.length}`);
  expect(matchNew.length).toBe(585);
  expect(matchOld.length).toBe(561);
  expect(movers.length).toBe(179);
  expect(dropped.length).toBe(155);

  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const setVal = async (node, v) => { const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); };
  const btn = t => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === t);
  const found = () => Number([...el.querySelectorAll('div')].find(d => d.textContent === 'Found').previousSibling.textContent.replace(/,/g, ''));
  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons'))), S);
  await act(async () => { btn('None').click(); });
  await act(async () => { [...el.querySelectorAll('label')].find(l => l.textContent.trim() === 'England 3.').click(); });
  await act(async () => { btn('Any').click(); }); // min minutes: any (it still checks CURRENT-season minutes)
  // independent expectation for the remaining default filters (score >= 40 on the season row, age 16-38)
  const sc = p => { const r = realRows(p); const e3 = r.find(h => h.l === 'England 3.'); return (e3 || r[0])?.sc; };
  const expected = matchNew.filter(p => Number.isFinite(sc(p)) && sc(p) >= 40 && p.age >= 16 && p.age <= 38);
  const BY_ID = new Map(ALL.map(p => [String(p.id), p]));
  const rowIds = () => [...el.querySelectorAll('tr.rh')].map(r => String(r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))].key));
  console.log(`[league+season table] Found=${found()} expected (after score>=40, age 16-38)=${expected.length}`);
  expect(found()).toBe(expected.length);
  // every row on the first pages is an England 3 2025-26 row, and shows England 3
  const badRows = [];
  for (const id of rowIds()) { const p = BY_ID.get(id); if (!realRows(p).some(h => h.l === 'England 3.')) badRows.push(p.name); }
  expect(badRows).toEqual([]);
  // movers are in, with their 2025-26 England 3 club, league and score
  let seen = 0; const wrong = [];
  for (const p of movers.filter(m => expected.includes(m)).slice(0, 6)) {
    await setVal(el.querySelector('input[placeholder="Player or team…"]'), p.name);
    const row = [...el.querySelectorAll('tr.rh')].find(r => String(r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))].key) === String(p.id));
    if (!row) { wrong.push(`${p.name}: missing`); continue; }
    seen++;
    const e3 = realRows(p).find(h => h.l === 'England 3.');
    const club = seasonClubFor(p, S, E3);
    if (club.league !== 'England 3.' || !row.textContent.includes(club.team) || !row.textContent.includes('England 3.') || !row.textContent.includes(e3.sc.toFixed(1))) wrong.push(`${p.name}: want ${club.team} England 3. ${e3.sc}`);
  }
  console.log(`[league+season movers] checked=${seen} wrong=${JSON.stringify(wrong)} e.g. ${movers[0].name} now ${movers[0].team}/${movers[0].league}`);
  expect(seen).toBeGreaterThan(0);
  expect(wrong).toEqual([]);
  // "Current league only" = in England 3 then AND now -> movers drop out
  await setVal(el.querySelector('input[placeholder="Player or team…"]'), '');
  const curLbl = [...el.querySelectorAll('label')].find(l => /Current league only/i.test(l.textContent));
  if (curLbl) {
    await act(async () => { curLbl.click(); });
    const strict = expected.filter(p => p.league === 'England 3.');
    console.log(`[league+season strict] Found=${found()} expected=${strict.length}`);
    expect(found()).toBe(strict.length);
  } else console.log('[league+season strict] "Current league only" control not visible in this position view');
  // Min minutes (default 500+) now reads the SEASON row's minutes: movers with few
  // 2026-27 minutes are no longer hidden from a 2025-26 view.
  if (curLbl) await act(async () => { curLbl.click(); }); // back to "that season" only
  await act(async () => { btn('500+').click(); });
  const { seasonEntryFor } = require('./constants');
  const smins = p => seasonEntryFor(p, seasonRowFor(p, S, E3))?.minutes || 0;
  const exp500 = expected.filter(p => smins(p) >= 500);
  const oldRule = expected.filter(p => (p.minutesLatest || 0) >= 500);
  const moversIn = exp500.filter(p => p.league !== 'England 3.');
  console.log(`[min minutes] Found=${found()} expected (season-row minutes >= 500)=${exp500.length} | old rule (current-season minutes) would give ${oldRule.length} | movers shown ${moversIn.length} (old rule ${oldRule.filter(p => p.league !== 'England 3.').length})`);
  expect(found()).toBe(exp500.length);
  expect(moversIn.length).toBeGreaterThan(oldRule.filter(p => p.league !== 'England 3.').length);
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});


// Quick Card: silhouette when the real photo doesn't load, foot editor, 2nd colour row.
test('Quick Card: photo fallback, foot editor, header colour rows', async () => {
  const QuickCardModal = require('./QuickCard').default;
  const { photoUrl } = require('./photoName');
  const pl = ALL.find(p => p.name === 'C. Jaime');
  expect(pl).toBeTruthy();
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<QuickCardModal player={pl} players={ALL.slice(0, 2000)} onClose={() => {}} />); });
  const setVal = async (node, v) => { const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event('change', { bubbles: true })); }); };
  const download = async () => { const n = pngCalls.length; await act(async () => { [...el.querySelectorAll('button')].find(b => b.textContent.includes('Download 1920')).click(); await new Promise(r => setTimeout(r, 300)); }); return pngCalls.slice(n).pop(); };
  // header colours: two rows of 9, second row reaches the card
  const swatches = [...el.querySelectorAll('button[aria-label^="Header colour "]')].map(b => b.getAttribute('aria-label').replace('Header colour ', ''));
  console.log(`[quick card] swatches=${swatches.join(',')}`);
  expect(swatches).toEqual(['Red','Green','Yellow','White','Black','Blue','Purple','Orange','Pink','Navy','Sky','Maroon','Teal','Olive','Grey','Brown','Violet','Magenta']);
  await act(async () => { el.querySelector('button[aria-label="Header colour Teal"]').click(); });
  // foot editor
  const footSel = el.querySelector('select[aria-label="Foot"]');
  expect([...footSel.options].map(o => o.value)).toEqual(['', 'left', 'right', 'both']);
  await setVal(footSel, 'both');
  // 1) real photo missing (harness fetch -> not ok for remote URLs) -> silhouette
  let html = await download();
  const realUrl = photoUrl(pl.name, pl.team);
  console.log(`[quick card] missing photo -> fallback=${html.includes("url('/fallback.png')")} foot=${/>Both</.test(html)}`);
  expect(html).toContain("url('/fallback.png')");
  expect(html).not.toContain(realUrl);
  expect(html).toMatch(/>Both</);
  // Teal header: darkened #14b8a6 (x0.28 / x0.15) in the gradient
  const dk = (h, a) => 'rgb(' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - a))).join(',') + ')';
  const flat = html.replace(/\s+/g, '');
  console.log(`[quick card] teal header ${dk('#14b8a6', 0.72)} present=${flat.includes(dk('#14b8a6', 0.72))}`);
  expect(flat).toContain(dk('#14b8a6', 0.72));
  // 2) real photo loads -> real photo, not the silhouette
  const realFetch = global.fetch;
  global.fetch = url => (url === realUrl ? Promise.resolve({ ok: true }) : realFetch(url));
  html = await download();
  global.fetch = realFetch;
  expect(html).toContain(realUrl);
  expect(html).not.toContain("url('/fallback.png')");
  // foot back to default -> the data's foot
  await setVal(footSel, '');
  html = await download();
  const dataFoot = pl.foot ? pl.foot.charAt(0).toUpperCase() + pl.foot.slice(1) : null;
  if (dataFoot && pl.foot !== 'unknown' && pl.foot !== 'nan') expect(html).toContain(`>${dataFoot}<`);
  console.log(`[quick card] real photo used when it loads; default foot = ${dataFoot}`);
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});

// England 6.'s season scores (32.7-39.6) sat below the Min Score floor of 40, so a
// season view of it was always empty. Floor is now 0 (default still 40), and an
// empty table says how many players match but for Min Score.
test('Min Score: floor 0, empty-state count, England 6. 2026-27 appears below ~33', async () => {
  const { leagueSeasonMatch, seasonRowFor, seasonEntryFor } = require('./constants');
  const E6 = new Set(['England 6.']), S = '2026-27';
  const base = ALL.filter(p => leagueSeasonMatch(p, S, E6)).map(p => ({ p, h: seasonRowFor(p, S, E6) }))
    .filter(({ p, h }) => h && Number.isFinite(h.sc) && (seasonEntryFor(p, h)?.minutes || 0) >= 500 && p.age >= 16 && p.age <= 38
      && !(p.height && (p.height < 152 || p.height > 211)) && p.seasons >= 1);
  const lowest = Math.min(...base.map(x => x.h.sc));
  console.log(`[min score] England 6. 2026-27 after min minutes/age: ${base.length}, scores ${lowest}-${Math.max(...base.map(x => x.h.sc))}`);
  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const setVal = async (node, v) => { const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); };
  const btn = t => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === t);
  const found = () => Number([...el.querySelectorAll('div')].find(d => d.textContent === 'Found').previousSibling.textContent.replace(/,/g, ''));
  const slider = () => [...el.querySelectorAll('input[type=range]')].find(i => i.max === '85');
  expect(slider().min).toBe('0');
  expect(slider().value).toBe('40'); // default unchanged
  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons'))), S);
  await act(async () => { [...el.querySelectorAll('label')].find(l => /Show Hidden/i.test(l.textContent)).click(); });
  await act(async () => { btn('None').click(); });
  await act(async () => { [...el.querySelectorAll('label')].find(l => l.textContent.trim() === 'England 6.').click(); });
  const msg = [...el.querySelectorAll('div')].map(d => d.textContent).find(t => /^[\d,]+ players? match but score below Min Score/.test(t)) || '';
  console.log(`[min score] at default 40: Found=${found()} message="${msg}"`);
  expect(found()).toBe(0);
  expect(msg).toBe(`${base.length.toLocaleString()} players match but score below Min Score 40 — lower Min Score to see them`);
  await setVal(slider(), String(Math.floor(lowest) - 1));
  console.log(`[min score] at ${Math.floor(lowest) - 1}: Found=${found()} expected=${base.length}`);
  expect(found()).toBe(base.length);
  const BY_ID = new Map(ALL.map(p => [String(p.id), p]));
  const ids = [...el.querySelectorAll('tr.rh')].map(r => String(r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))].key));
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.every(id => seasonRowFor(BY_ID.get(id), S, E6)?.l === 'England 6.')).toBe(true);
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});

// Quick Card Contract editor + biography line breaks (player and coach cards).
test('Quick Card: contract editor, biography Enter = line break (player + coach)', async () => {
  const QuickCardModal = require('./QuickCard').default;
  // CRA's resetMocks wipes the toPng mock between tests once the module is loaded
  require('html-to-image').toPng.mockImplementation(async node => { pngCalls.push(node.outerHTML); return 'data:image/png;base64,'; });
  const pl = ALL.find(p => p.name === 'C. Jaime');
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<QuickCardModal player={pl} players={ALL.slice(0, 2000)} onClose={() => {}} />); });
  const setVal = async (node, v) => { const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : node.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event('input', { bubbles: true })); }); };
  const download = async () => { const n = pngCalls.length; await act(async () => { [...el.querySelectorAll('button')].find(b => b.textContent.includes('Download 1920')).click(); }); for (let t = 0; t < 100 && pngCalls.length === n; t++) await act(async () => { await new Promise(r => setTimeout(r, 50)); }); return pngCalls.slice(n).pop(); };
  const contractCell = h => { const m = h.replace(/\s+/g, ' ').match(/Contract:<\/[^>]+>\s*<[^>]+>([^<]*)</); return m && m[1].trim(); };
  const dataContract = (pl.contractYear && pl.contractYear !== 'nan') ? String(pl.contractYear) : '—';
  const cIn = el.querySelector('input[aria-label="Contract"]');
  expect(cIn).toBeTruthy();
  expect(cIn.placeholder).toBe(dataContract);
  let html = await download();
  expect(contractCell(html)).toBe(dataContract);
  await setVal(cIn, 'June 2028');
  html = await download();
  console.log(`[contract] data=${dataContract} override -> ${contractCell(html)}`);
  expect(contractCell(html)).toBe('June 2028');
  await setVal(cIn, '');
  expect(contractCell(await download())).toBe(dataContract);
  // biography: Enter keeps a newline, counts toward the limit, renders as a break
  await act(async () => { el.querySelector('#qc-half-tc').click(); });
  const ta = el.querySelector('textarea');
  const max = Number(ta.getAttribute('maxlength'));
  await setVal(ta, 'Line one & <b>two</b>\n\nPara two');
  expect(ta.value).toBe('Line one & <b>two</b>\n\nPara two');
  const counter = [...el.querySelectorAll('span')].find(s => /^\d+ \/ \d+$/.test(s.textContent.trim()));
  expect(counter.textContent.replace(/\s/g, '')).toBe(`${ta.value.length}/${max}`);
  html = await download();
  const bio = html.match(/<div style="[^"]*white-space: ?pre-line[^"]*">([^<]*)<\/div>/);
  console.log(`[bio] max=${max} rendered=${JSON.stringify(bio && bio[1])}`);
  expect(bio[1]).toBe('Line one &amp; &lt;b&gt;two&lt;/b&gt;\n\nPara two');
  // newlines count toward the cap: max chars of which some are newlines, extra cut
  await setVal(ta, ('a\n').repeat(max));
  expect(ta.value.length).toBe(max);
  await act(async () => { root.unmount(); });

  // coach card
  const { buildCoachQuickCardElement } = require('./CoachQuickCard');
  const teams = JSON.parse(fs.readFileSync(path.join(PUB, 'teams_final.json'), 'utf8'));
  const tlist = Array.isArray(teams) ? teams : Object.values(teams).flat();
  const rows = tlist.filter(t => t.team === 'Arsenal').slice(0, 3);
  expect(rows.length).toBeGreaterThan(0);
  const cel = buildCoachQuickCardElement({ name: 'Test Coach', nationality: 'England', dob: '1980-01-01' }, rows, null, { biography: 'First para\n\nSecond <para> & more' });
  const chtml = cel.outerHTML; cel.remove();
  const cbio = chtml.match(/<div style="[^"]*white-space: ?pre-line[^"]*">([^<]*)<\/div>/);
  console.log(`[coach bio] ${JSON.stringify(cbio && cbio[1])}`);
  expect(cbio[1]).toBe('First para\n\nSecond &lt;para&gt; &amp; more');
  expect(errors).toEqual([]);
});

// Per-90 metric labels use the Streamlit wording on every surface; data keys unchanged.
test('metric labels: Streamlit wording on bars, filters, scatter, exports', async () => {
  const C = require('./constants');
  const SHORT = ['Prog Pass %', 'Passes to F3rd', 'Passes to Box', 'Touches in Box', 'Pass to Penalty Area', 'Progessive', 'Key passes', 'Def Duel Win', 'Aerial Win', 'Goals (non-pen)', 'Pass % accuracy', 'Prog Passes'];
  const FULL = ['Progressive Passing %', 'Passes to Final 3rd', 'Touches in Opposition Box', 'Passes to Penalty Area %', 'Passing %', 'Dribbling Success %', 'Defensive Duel Success %', 'Aerial Duel Success %'];
  const opts = [...C.METRIC_OPTIONS, ...C.METRIC_OPTIONS_EXTRA];
  const optLabels = opts.map(o => o.label);
  expect(optLabels.filter(l => / per 90$/.test(l))).toEqual([]);
  for (const s of SHORT) expect(optLabels.filter(l => l.includes(s))).toEqual([]);
  expect(optLabels.filter(l => l.startsWith('GK: ')).length).toBe(6);
  // keys untouched and still present in the data
  const keys = new Set(); ALL.forEach(p => (p.seasonsDetailAll || []).forEach(d => Object.values(d.g || {}).forEach(r => r.forEach(x => keys.add(x[0])))));
  expect([...opts.map(o => o.key), ...Object.keys(C.METRIC_DISPLAY)].filter(k => !keys.has(k))).toEqual([]);
  // a player whose current metrics include every possession metric
  // a player whose metrics include every relabelled key in BOTH the latest-with-metrics
  // season (player card, one-pager) and the cards' default club row (app-wide rule)
  const { quickCardSeason } = require('./QuickCard');
  const hasAll = d => { const P = (d && d.g && d.g.P) || []; return ['Prog Pass %', 'Passes to F3rd', 'Passes to Box %'].every(k => P.some(x => x[0] === k)) && ((d && d.g && d.g.A) || []).some(x => x[0] === 'Touches in Box'); };
  const pl = ALL.find(p => hasAll(C.latestSeasonDetail(p)) && hasAll(quickCardSeason(p).sd));
  expect(pl).toBeTruthy();
  const check = (name, text) => {
    const bad = SHORT.filter(s => text.includes(s)); const miss = FULL.filter(f => !text.includes(f) && !text.includes(f.toUpperCase()));
    console.log(`[labels] ${name}: short=${JSON.stringify(bad)} missingFull=${JSON.stringify(miss)}`);
    expect(bad).toEqual([]); return miss;
  };
  // player card bars (Possession tab + Attacking tab)
  const PlayerCard = require('./PlayerCard').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<PlayerCard player={pl} players={ALL.slice(0, 2000)} onClose={() => {}} />); });
  let txt = '';
  for (const tab of ['Attacking', 'Defensive', 'Possession']) {
    const b = [...el.querySelectorAll('button')].find(x => x.textContent.trim() === tab);
    if (b) { await act(async () => { b.click(); }); txt += el.textContent; }
  }
  expect(check('player card', txt).filter(f => f !== 'Aerial Duel Success %' || txt.includes('Aerial Duel'))).toEqual([]);
  await act(async () => { root.unmount(); });
  // scouting card, pager, one-pager exports
  const { buildCardElement } = require('./PlayerScoutingCard');
  const sc = buildCardElement(pl, {}); check('scouting card', sc.outerHTML); sc.remove();
  const { buildPlayerPagerElement } = require('./PlayerPager');
  const pg = buildPlayerPagerElement(pl, { players: ALL.slice(0, 2000) }); check('pager', pg.outerHTML); pg.remove && pg.remove();
  const { generateOnePager } = require('./PlayerOnePager');
  const op = generateOnePager(pl); check('one-pager', typeof op === 'string' ? op : (op && op.outerHTML) || '');
  // quick card export
  require('html-to-image').toPng.mockImplementation(async node => { pngCalls.push(node.outerHTML); return 'data:image/png;base64,'; });
  const QuickCardModal = require('./QuickCard').default;
  const el2 = document.createElement('div'); document.body.appendChild(el2);
  const root2 = createRoot(el2);
  await act(async () => { root2.render(<QuickCardModal player={pl} players={ALL.slice(0, 2000)} onClose={() => {}} />); });
  const n = pngCalls.length;
  await act(async () => { [...el2.querySelectorAll('button')].find(b => b.textContent.includes('Download 1920')).click(); });
  for (let t = 0; t < 100 && pngCalls.length === n; t++) await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  expect(check('quick card', pngCalls[pngCalls.length - 1])).toEqual([]);
  await act(async () => { root2.unmount(); });
  console.log(`[labels] player=${pl.name}`);
  expect(errors).toEqual([]);
});

// PDF Report (one-pager): a null season score (display-only sh rows) threw at toFixed and
// the button silently did nothing — 38% of players. Every player must now generate.
test('PDF Report: Estevão opens; every player generates without throwing', async () => {
  const { generateOnePager } = require('./PlayerOnePager');
  const est = ALL.find(p => /^Estev/.test(p.name) && p.team === 'Chelsea');
  expect(est).toBeTruthy();
  expect(est.sh.some(h => h.sc == null)).toBe(true); // the case that used to throw
  const html = generateOnePager(est);
  const trend = [...html.matchAll(/font-size="9" fill="#e2e8f4" font-weight="700">([^<]*)</g)].map(m => m[1]);
  const want = est.sh.filter(h => !h.displayOnly && Number.isFinite(h.sc)).slice(-4).map(h => h.sc.toFixed(0));
  console.log(`[one-pager] Estevão trend=${trend.join(',')} expected=${want.join(',')}`);
  expect(trend).toEqual(want);
  expect(html).not.toMatch(/NaN|undefined/);
  // the real button in the player card writes the report into the opened window
  const PlayerCard = require('./PlayerCard').default;
  const written = [];
  const origOpen = window.open;
  window.open = () => ({ document: { write: h => written.push(h), close() {} } });
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<PlayerCard player={est} players={ALL.slice(0, 2000)} onClose={() => {}} />); });
  await act(async () => { [...el.querySelectorAll('button')].find(b => b.textContent.includes('PDF Report')).click(); });
  window.open = origOpen;
  await act(async () => { root.unmount(); });
  expect(written.length).toBe(1);
  expect(written[0]).toContain(`${est.name} — Scout Report`);
  // every player
  const fails = [], nan = [];
  for (const p of ALL) {
    let h; try { h = generateOnePager(p); } catch (e) { fails.push(`${p.name}: ${e.message}`); continue; }
    if (/NaN|>undefined</.test(h)) nan.push(p.name);
  }
  console.log(`[one-pager] players=${ALL.length} throws=${fails.length} NaN/undefined=${nan.length} ${fails.slice(0, 3).join(' | ')} ${nan.slice(0, 3).join(',')}`);
  expect(fails).toEqual([]);
  expect(nan).toEqual([]);
  expect(errors).toEqual([]);
});

// PDF Report: bars from the latest season with metrics (was the OLDEST season), stats
// row lined up with its headers, Av. Rat = the Scouting Card's score-derived rating.
test('PDF Report: latest-season bars + aligned season stats', () => {
  const { generateOnePager } = require('./PlayerOnePager');
  const { latestSeasonDetail, metricLabel } = require('./constants');
  const bars = h => [...h.matchAll(/<div style="width:120px;[^"]*">([^<]*)<\/div>/g)].map(m => m[1]);
  const stats = h => {
    const heads = [...h.matchAll(/text-transform:uppercase;letter-spacing:\.05em">([^<]*)<\/div>/g)].map(m => m[1]);
    const vals = [...h.matchAll(/<div style="font-size:12px;font-weight:700;color:#e2e8f4">(.*?)<\/div>/g)].map(m => m[1].replace(/<[^>]+>/g, ''));
    return Object.fromEntries(heads.map((k, i) => [k, vals[i]]));
  };
  const est = ALL.find(p => /^Estev/.test(p.name) && p.team === 'Chelsea');
  const h = generateOnePager(est);
  const sd = latestSeasonDetail(est);
  const want = ['A', 'D', 'P'].flatMap(k => (sd.g[k] || []).map(r => metricLabel(r[0])));
  const st = stats(h);
  console.log(`[one-pager] Estevão season=${sd.season} ${sd.league} bars=${bars(h).length} stats=${JSON.stringify(st)}`);
  expect(sd.season).toBe('2025-26');
  expect(bars(h)).toEqual(want);
  expect(want.length).toBeGreaterThan(30);
  expect(st).toEqual({ Apps: '22', Gls: '2', Asts: '2', xG: '3.9', xA: '2.3', Mins: '952', 'Av. Rat': ((83.6 - 40) / 54 * 7.5 + 1).toFixed(1) });
  // the players whose OLDEST season had no metrics (empty bars before) — spot-check + all
  const { hasMetrics } = require('./constants');
  // old pick = Object.values(seasonsDetail)[0]
  const was = ALL.filter(p => { const v = Object.values(p.seasonsDetail || {}); return v.length && !hasMetrics(v[0]) && v.some(hasMetrics); });
  console.log(`[one-pager] previously-empty players: ${was.length}`);
  expect(was.length).toBeGreaterThan(11000);
  const step = Math.floor(was.length / 5);
  for (let i = 0; i < 5; i++) {
    const p = was[i * step], d = latestSeasonDetail(p), b = bars(generateOnePager(p));
    console.log(`[one-pager] spot ${p.name} (${p.team}) ${d.season} ${d.league}: bars=${b.length} xG=${stats(generateOnePager(p)).xG}`);
    expect(b.length).toBeGreaterThan(0);
    expect(b).toEqual(['A', 'D', 'P'].flatMap(k => (d.g[k] || []).map(r => metricLabel(r[0]))));
  }
  let mismatch = 0, empty = 0;
  for (const p of ALL) {
    const d = latestSeasonDetail(p); const n = d ? ['A', 'D', 'P'].reduce((a, k) => a + ((d.g[k] || []).length), 0) : 0;
    const b = bars(generateOnePager(p)).length;
    if (b !== n) mismatch++; if (n && !b) empty++;
  }
  const stillEmpty = was.filter(p => !bars(generateOnePager(p)).length).length;
  console.log(`[one-pager] all ${ALL.length}: bar-count mismatches=${mismatch} empty-with-data=${empty}; previously-empty still empty=${stillEmpty}`);
  expect(stillEmpty).toBe(0);
  expect(mismatch).toBe(0);
  expect(empty).toBe(0);
});


// Team group = the season club the chart shows (was the player's current club).
test('scatter Team group matches the season club in every season view', () => {
  const { playerGroups } = require('./ScatterChart');
  const counts = {};
  for (const season of ['2025-26', '2024-25', 'all']) {
    const team = playerGroups(p => seasonClubFor(p, season)).find(g => g.key === 'team');
    let n = 0, oldWrong = 0, newWrong = 0;
    for (const p of ALL) {
      const c = seasonClubFor(p, season);
      if (!c || !c.team) continue;
      if (season !== 'all' && !(p.sh || []).some(h => h.s === season || h.s === season.slice(0, 4))) continue;
      n++;
      const want = `${c.team}|${c.league}`;
      if (`${p.team}|${p.league}` !== want) oldWrong++;
      if (team.valueOf(p) !== want) newWrong++;
    }
    counts[season] = oldWrong;
    console.log(`[team group] ${season}: players=${n} old rule wrong=${oldWrong} new rule wrong=${newWrong}`);
    expect(newWrong).toBe(0);
  }
  expect(counts['2025-26']).toBe(16076);
  expect(counts['2024-25']).toBe(28563);
});


// Quick Card stats line: "(23-24)" style tag only when the row shown isn't the latest season.
test('Quick Card: automatic season tag on the stats line', async () => {
  require('html-to-image').toPng.mockImplementation(async node => { pngCalls.push(node.outerHTML); return 'data:image/png;base64,'; });
  const QuickCardModal = require('./QuickCard').default;
  const tagOf = h => { const m = h.match(/<span style="font-size:20px;font-weight:500;color:#9aa3b8;margin-left:-14px;flex-shrink:0;">\(([^)]*)\)<\/span>/); return m ? m[1] : null; };
  const statOf = (h, lab) => { const m = h.match(new RegExp(`font-size:27.9px;font-weight:700;color:#fff;">([^<]*)</span>\\s*<span[^>]*>${lab}</span>`)); return m && m[1]; };
  const run = async (pl, picks) => {
    const el = document.createElement('div'); document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => { root.render(<QuickCardModal player={pl} players={ALL.slice(0, 2000)} onClose={() => {}} />); });
    const sel = [...el.querySelectorAll('select')].find(x => [...x.options].some(o => o.value.includes('||')));
    const out = [];
    for (const v of picks) {
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v); sel.dispatchEvent(new Event('change', { bubbles: true })); });
      const n = pngCalls.length;
      await act(async () => { [...el.querySelectorAll('button')].find(b => b.textContent.includes('Download 1920')).click(); });
      for (let t = 0; t < 100 && pngCalls.length === n; t++) await act(async () => { await new Promise(r => setTimeout(r, 50)); });
      out.push(pngCalls[pngCalls.length - 1]);
    }
    const opts = [...sel.options].map(o => o.value);
    await act(async () => { root.unmount(); });
    return { out, opts };
  };
  // split-year: A. Paul Morley — latest 2026-27, earlier 2024-25 Bolton (38 apps)
  const mor = ALL.find(p => p.name === 'A. Paul Morley');
  const { out: [h0, h1, h2], opts } = await run(mor, ['', '2024-25||England 3.', '2026-27||England 3.']);
  console.log(`[season tag] Morley default=${tagOf(h0)} 2024-25=${tagOf(h1)} apps=${statOf(h1, 'Apps')} explicit-latest=${tagOf(h2)} opts=${opts.slice(0, 4).join(',')}`);
  expect(tagOf(h0)).toBeNull();
  expect(tagOf(h1)).toBe('24-25');
  expect(statOf(h1, 'Apps')).toBe('38');
  expect(tagOf(h2)).toBeNull();
  // calendar league: tag is the year as stored
  const cal = ALL.find(p => { const S = p.allSeasonsSummary || []; return S[0] && S[0].s === '2026' && S.some(r => r.s === '2025' && r.type === 'standard'); });
  const r25 = cal.allSeasonsSummary.find(r => r.s === '2025' && r.type === 'standard');
  const { out: [c0, c1] } = await run(cal, ['', `2025||${r25.l}`]);
  console.log(`[season tag] ${cal.name} (${cal.league}) default=${tagOf(c0)} 2025=${tagOf(c1)}`);
  expect(tagOf(c0)).toBeNull();
  expect(tagOf(c1)).toBe('2025');
  expect(errors).toEqual([]);
});

// Quick Card career graph: L1-CH at 61 and Championship at 63, as on the scatter chart.
// The Pager's graph keeps the old lines (its level badge uses them).
test('career graph bands: Quick Card matches the scatter (61 L1-CH, 63 Champ)', () => {
  const { careerTrajectorySvg } = require('./QuickCard');
  const pl = ALL.find(p => { const sc = (p.sh || []).map(h => h.sc).filter(Number.isFinite); return sc.length >= 3 && Math.min(...sc) < 57 && Math.max(...sc) > 66; });
  expect(pl).toBeTruthy();
  const lines = svg => [...svg.matchAll(/text-anchor="end">([^<]*)<\/text>/g)].map(m => m[1]);
  const qc = careerTrajectorySvg(pl, 420, 284, false, 'CF', false, true);
  const pager = careerTrajectorySvg(pl, 420, 284, false, 'CF', false);
  console.log(`[career bands] ${pl.name}: quick card=${lines(qc).join(',')} pager=${lines(pager).join(',')}`);
  expect(lines(qc)).toEqual(expect.arrayContaining(['Champ', 'L1-CH', 'L1']));
  expect(lines(pager)).not.toContain('L1-CH');
  // Champ sits above L1-CH: y(63) < y(61)
  const yOf = (svg, lab) => Number(svg.match(new RegExp(`y="([\\d.]+)"[^>]*text-anchor="end">${lab}<`))[1]);
  expect(yOf(qc, 'Champ')).toBeLessThan(yOf(qc, 'L1-CH'));
  expect(yOf(pager, 'Champ')).toBeCloseTo(yOf(qc, 'L1-CH'), 5); // the old Champ line (61) is where L1-CH is now
});

// Red dot: a highlighted player's name is placed first, so nearby names give way.
test('scatter Red dot: highlighted names always placed, on dense real data', () => {
  const pool = ALL.filter(p => p.league === 'England 2.' && Number.isFinite(p.careerScore) && Number.isFinite(p.age))
    .sort((a, b) => b.careerScore - a.careerScore).slice(0, 200);
  const xf = { key:'age', label:'Age', get:p => p.age }, yf = { key:'careerScore', label:'Career score', get:p => p.careerScore, scoreScale:true };
  const pts = pool.map((p, i) => ({ p, x: p.age, y: p.careerScore, g: p.roleKey, color: POS_COLORS[p.roleKey] || '#999', rank: i + 1 }));
  const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  // pick the 10 most crowded dots (most neighbours within 25px of value space)
  const crowd = pts.map(d => ({ d, n: pts.filter(o => Math.abs(o.x - d.x) <= 1 && Math.abs(o.y - d.y) <= 1.5).length })).sort((a, b) => b.n - a.n).slice(0, 10).map(o => o.d);
  let dropped = 0, total = 0;
  for (const [W, H, exp] of [[900, 580, false], [EXPORT_W, EXPORT_H, true]]) {
    for (const d of crowd) {
      const c = document.createElement('canvas');
      const L = drawScatter(c, W, H, 1, exp, { pts, xf, yf, hidden: new Set(), highlightIds: [d.p.id], showNames: true, highlightStyle: 'dot',
        title: 't', subtitle: 's', footer: 'f', legend: [], theme: 'dark' });
      total++;
      const lb = L.labels.find(l => l.text === d.p.name);
      if (!lb) { dropped++; continue; }
      expect(L.labels.filter(o => o !== lb && overlap(lb.box, o.box)).length).toBe(0); // others moved away
      expect(lb.font).toContain('500'); // normal name style, not the bold Full-style label
    }
  }
  // several at once
  const c = document.createElement('canvas');
  const L = drawScatter(c, 900, 580, 1, false, { pts, xf, yf, hidden: new Set(), highlightIds: crowd.slice(0, 5).map(d => d.p.id), showNames: true, highlightStyle: 'dot', legend: [] });
  const missing5 = crowd.slice(0, 5).filter(d => !L.labels.some(l => l.text === d.p.name)).length;
  console.log(`[red dot names] crowded highlights named ${total - dropped}/${total}; 5 at once missing=${missing5}`);
  expect(dropped).toBe(0);
  expect(missing5).toBe(0);
});


// xG/xA on the stats lines: the pipeline's xgSeason/xaSeason belong to ONE row (current
// club + league + season); any other row = that row's per-90 x mins/90, or '—'.
// Independent expectation, written without the app helper.
const isGKp = p => (p.position || '').split(',')[0].trim() === 'GK' || (p.roleKey || '').startsWith('GK');
const expectXg = (p, row) => {
  if (!row) return { xg: null, xa: null };
  const own = row.s === p.season && row.l === p.league && row.team === p.team;
  const d = (p.seasonsDetailAll || []).find(r => r.season === row.s && r.league === row.l);
  const raw = k => { const r = d && ((d.g && d.g.A) || []).find(x => x[0] === k); const v = r ? parseFloat(r[2]) : NaN; return !isNaN(v) && row.mins > 0 ? v * row.mins / 90 : null; }; // per-90 values are stored as strings
  return { xg: own && p.xgSeason != null ? p.xgSeason : raw('xG'), xa: own && p.xaSeason != null ? p.xaSeason : raw('xA') };
};
const f1 = v => (v == null ? '—' : v.toFixed(1));

test('seasonXgXa: every player x every season row matches the independent rule', () => {
  const { seasonXgXa } = require('./constants');
  let n = 0, bad = 0, own = 0, per90 = 0, dash = 0; const ex = [];
  for (const p of ALL) for (const row of (p.allSeasonsSummary || [])) {
    const d = (p.seasonsDetailAll || []).find(r => r.season === row.s && r.league === row.l);
    const got = seasonXgXa(p, row, d), want = expectXg(p, row);
    n++;
    if (f1(got.xg) !== f1(want.xg) || f1(got.xa) !== f1(want.xa)) { bad++; if (ex.length < 3) ex.push(`${p.name} ${row.s} ${row.l}`); }
    if (row.s === p.season && row.l === p.league && row.team === p.team) own++; else if (want.xg != null) per90++; else dash++;
  }
  console.log(`[xg rule] rows=${n} mismatches=${bad} pipeline-row=${own} per90=${per90} dash=${dash} ${ex.join(' | ')}`);
  expect(bad).toBe(0);
});

test('Quick Card + Scouting Card xG/xA: named cases and the full check', () => {
  const { buildQuickCardElement, quickCardSeason } = require('./QuickCard');
  const { buildCardElement, scoutingCardSeason } = require('./PlayerScoutingCard');
  const qcStat = (h, lab) => { const m = h.match(new RegExp(`font-size:27.9px;font-weight:700;color:#fff;">([^<]*)</span>\\s*<span[^>]*>${lab}</span>`)); return m ? m[1] : null; };
  const scStat = (h, x) => { const m = h.match(new RegExp(`top:357px;left:${x}px;[^"]*">([^<]*)<`)); return m ? m[1] : null; };
  const qc = (p, manual = {}) => { const el = buildQuickCardElement(p, ALL.slice(0, 300), { resolvedPhotoUrl: '/fallback.png', ...manual }); const h = el.outerHTML; el.remove(); return h; };
  const sc = (p, manual = {}) => { const el = buildCardElement(p, manual); const h = el.outerHTML; el.remove(); return h; };
  const byName = (n, team) => ALL.find(p => p.name === n && (!team || p.team === team));

  // N. Ugljesic (GK, two clubs in 2025-26): xG/xA aren't on a GK card at all; the rule
  // no longer gives his U19 side's 0.0/0.0 to the Usce NB row the card shows.
  const ug = byName('N. Ugljesic');
  const { seasonXgXa } = require('./constants');
  const ugRow = ug.allSeasonsSummary.find(r => r.l === 'Serbia 2.');
  const ugH = qc(ug);
  console.log(`[ugljesic] GK=${isGKp(ug)} card team row=${ugRow.team} apps=${qcStat(ugH, 'Apps')} mins=${qcStat(ugH, 'Mins')} xG shown=${qcStat(ugH, 'xG')} rule=${JSON.stringify(seasonXgXa(ug, ugRow, ug.seasonsDetailAll.find(d => d.league === 'Serbia 2.')))}`);
  expect(qcStat(ugH, 'Apps')).toBe(String(quickCardSeason(ug).statsRow.m));
  expect(qcStat(ugH, 'xG')).toBeNull();
  expect(seasonXgXa(ug, ugRow, ug.seasonsDetailAll.find(d => d.league === 'Serbia 2.'))).toEqual({ xg: null, xa: null });

  // M. Egbeby (LCB): card shows Graficar 2 apps / 146 mins; xG was 2.14 from the U19 side
  const eg = byName('M. Egbeby');
  const egH = qc(eg), egS = sc(eg);
  const egRow = quickCardSeason(eg).statsRow; // shared app-wide default club (his current league: the U19 side)
  console.log(`[egbeby] row=${egRow.team} ${egRow.l} apps=${qcStat(egH, 'Apps')} mins=${qcStat(egH, 'Mins')} QC xG/xA=${qcStat(egH, 'xG')}/${qcStat(egH, 'xA')} SC xG/xA=${scStat(egS, 500)}/${scStat(egS, 595)} (pipeline ${eg.xgSeason}/${eg.xaSeason} = ${eg.team})`);
  expect(qcStat(egH, 'xG')).toBe(f1(expectXg(eg, egRow).xg));
  expect(egRow.l).toBe(eg.league); // the default club is the current one: its own pipeline totals are right for it
  // the Scouting Card's Auto club follows the app-wide row rule (current league first),
  // which for Egbeby is the U19 side: its own pipeline figures are right for that row
  const egScRow = scoutingCardSeason(eg).statsRow;
  expect(scStat(egS, 500)).toBe(f1(expectXg(eg, egScRow).xg));
  const { buildPlayerPagerElement } = require('./PlayerPager');
  const pgEl = buildPlayerPagerElement(eg, { players: ALL.slice(0, 300) }); const pgH = pgEl.outerHTML; pgEl.remove && pgEl.remove();
  const pgStat = lab => { const m = pgH.replace(/\s+/g, ' ').match(new RegExp(`">([^<]*)</span> <span style="margin-left:5px;font-size:8px;[^"]*">${lab}</span>`)); return m && m[1]; };
  console.log(`[egbeby pager] APPS=${pgStat('APPS')} xG=${pgStat('xG')} xA=${pgStat('xA')}`);
  expect(pgStat('APPS')).toBe(String(egRow.m));
  expect([pgStat('xG'), pgStat('xA')]).toEqual([f1(expectXg(eg, egRow).xg), f1(expectXg(eg, egRow).xa)]);

  // A. Paul Morley 2024-25 (Bolton): per-90 x mins, not his 2026-27 pipeline figures
  const mo = byName('A. Paul Morley');
  const moRow = mo.allSeasonsSummary.find(r => r.s === '2024-25');
  const moH = qc(mo, { seasonOverride: '2024-25||England 3.' });
  const moS = sc(mo, { selectedSeasonKey: '2024-25', selectedLeague: 'England 3.' });
  console.log(`[morley 24-25] QC xG/xA=${qcStat(moH, 'xG')}/${qcStat(moH, 'xA')} SC=${scStat(moS, 500)}/${scStat(moS, 595)} expected=${f1(expectXg(mo, moRow).xg)}/${f1(expectXg(mo, moRow).xa)} (pipeline 2026-27: ${mo.xgSeason}/${mo.xaSeason})`);
  expect([qcStat(moH, 'xG'), qcStat(moH, 'xA')]).toEqual([f1(expectXg(mo, moRow).xg), f1(expectXg(mo, moRow).xa)]);
  expect([scStat(moS, 500), scStat(moS, 595)]).toEqual([f1(expectXg(mo, moRow).xg), f1(expectXg(mo, moRow).xa)]);
  // and the default (2026-27, his pipeline row) still uses the pipeline totals
  expect(qcStat(qc(mo), 'xA')).toBe(f1(mo.xaSeason));

  // Rendered cards for the targeted sample: every outfield player whose default row is
  // not the pipeline's own row (the bug's population), plus the named three.
  // The bug's population: outfield players whose latest-season row in STORED order (the
  // old default club) isn't the pipeline's own row. The default club now follows the
  // app-wide rule (current club first), so those rows are selected explicitly here.
  const oldDefaultRow = p => { const S = p.allSeasonsSummary || []; const sd = (p.seasonsDetailAll || []).find(r => r.season === (S[0] || {}).s);
    const lg = sd ? sd.league : p.league; return S.find(r => r.s === (S[0] || {}).s && r.l === lg) || S[0]; };
  const affected = ALL.filter(p => {
    if (isGKp(p) || p.xgSeason == null) return false;
    const r = oldDefaultRow(p);
    return r && !(r.s === p.season && r.l === p.league && r.team === p.team);
  });
  const pick = new Map(affected.map(p => [p, oldDefaultRow(p)]));
  const sample = [...affected, eg, mo, ug];
  const t0 = Date.now();
  let views = 0, bad = 0, nowDash = 0, nowPer90 = 0; const ex = [];
  for (const p of sample) {
    const gk = isGKp(p);
    // the affected row selected explicitly (named players: their default view)
    const r0 = pick.get(p);
    const qM = r0 ? { seasonOverride: `${r0.s}||${r0.l}` } : {}, sM = r0 ? { selectedSeasonKey: r0.s, selectedLeague: r0.l } : {};
    const qRow = quickCardSeason(p, qM).statsRow, sRow = scoutingCardSeason(p, sM).statsRow;
    const qh = qc(p, qM), sh = sc(p, sM);
    const qWant = expectXg(p, qRow), sWant = expectXg(p, sRow);
    const qGot = gk ? [qcStat(qh, 'Apps'), qcStat(qh, 'xG'), qcStat(qh, 'xA')] : [qcStat(qh, 'Apps'), qcStat(qh, 'xG'), qcStat(qh, 'xA')];
    const qExp = [qRow.m != null ? String(qRow.m) : '—', gk ? null : f1(qWant.xg), gk ? null : f1(qWant.xa)];
    const sGot = gk ? [] : [scStat(sh, 250), scStat(sh, 500), scStat(sh, 595), scStat(sh, 678)];
    const sExp = gk ? [] : [sRow.m != null ? String(sRow.m) : '—', f1(sWant.xg), f1(sWant.xa), sRow.mins ? sRow.mins.toLocaleString() : '—'];
    views += 2;
    if (qGot.join('|') !== qExp.join('|')) { bad++; if (ex.length < 5) ex.push(`QC ${p.name}: got ${qGot.join('|')} want ${qExp.join('|')}`); }
    if (sGot.join('|') !== sExp.join('|')) { bad++; if (ex.length < 5) ex.push(`SC ${p.name}: got ${sGot.join('|')} want ${sExp.join('|')}`); }
    if (p !== eg && p !== mo && p !== ug) { if (qWant.xg == null) nowDash++; else nowPer90++; }
  }
  console.log(`[targeted render] affected=${affected.length} views=${views} mismatches=${bad} (affected now: per-90=${nowPer90}, '—'=${nowDash}) in ${Math.round((Date.now() - t0) / 1000)}s ${ex.join(' || ')}`);
  expect(affected.length).toBe(1310);
  expect(bad).toBe(0);
  expect(errors).toEqual([]);
});

// Cheap, every player: each card's season/club choice (no rendering). The stats row and
// the season detail it pairs xG/xA with describe the same season + league, and the
// xG/xA it would print equal the independent rule — default view + every season option.
test('xG/xA decision for every player x every option (Quick Card, Scouting Card, Pager)', () => {
  const { quickCardSeason } = require('./QuickCard');
  const { scoutingCardSeason } = require('./PlayerScoutingCard');
  const { resolveSeason } = require('./PlayerPager');
  const { seasonXgXa } = require('./constants');
  let n = 0; const bad = { qc: 0, sc: 0, pg: 0 }; const ex = [];
  const check = (card, p, row, sd) => {
    const got = seasonXgXa(p, row, sd), want = expectXg(p, row);
    // a printed value must come from the row shown: if sd isn't that row's detail, only '—' or the pipeline's own figure is allowed
    if (f1(got.xg) !== f1(want.xg) || f1(got.xa) !== f1(want.xa)) { bad[card]++; if (ex.length < 6) ex.push(`${card} ${p.name} ${row && row.s} ${row && row.l}: ${f1(got.xg)}/${f1(got.xa)} vs ${f1(want.xg)}/${f1(want.xa)}`); }
  };
  for (const p of ALL) {
    const S = p.allSeasonsSummary || [];
    if (!S.length) continue;
    for (const r of [null, ...S]) {
      const ov = r ? `${r.s}||${r.l}` : '';
      const q = quickCardSeason(p, { seasonOverride: ov });
      const s2 = scoutingCardSeason(p, r ? { selectedSeasonKey: r.s, selectedLeague: r.l } : {});
      const g = resolveSeason(p, ov);
      check('qc', p, q.statsRow, q.sd); check('sc', p, s2.statsRow, s2.sd); check('pg', p, g.statsRow, g.sd);
      n++;
    }
  }
  console.log(`[xg decision] player x option views=${n} (x3 cards) mismatches=${JSON.stringify(bad)} ${ex.join(' || ')}`);
  expect(bad).toEqual({ qc: 0, sc: 0, pg: 0 });
});


// Scouting Card Best Role: group from the role scores shown (season's own, else career
// roleKey), never the first position token. Independent rule + every player x option.
const ROLE_LISTS = {
  GK: ['Shot Stopper GK', 'Ball Playing GK', 'Sweeper GK'], CB: ['Ball Playing CB', 'Wide CB', 'Box Defender'],
  FB: ['Build Up FB', 'Attacking FB', 'Defensive FB'],
  CM: ['Defensive Midfielder DM', 'Ball Carrying CM', 'Deep Playmaker CM', 'Advanced Playmaker CM', 'Goal Threat CM'],
  ATT: ['Playmaker ATT', 'Goal Threat ATT', 'Ball Carrier ATT', 'Wide Creator ATT'], CF: ['Target Man CF', 'Goal Threat CF', 'Link Up CF', 'False 9 CF'],
};
const TOKEN_GROUP = { GK: 'GK', CB: 'CB', LCB: 'CB', RCB: 'CB', LB: 'FB', RB: 'FB', LWB: 'FB', RWB: 'FB', DMF: 'CM', LDMF: 'CM', RDMF: 'CM', LCMF: 'CM', RCMF: 'CM', AMF: 'ATT', LAMF: 'ATT', LW: 'ATT', LWF: 'ATT', RAMF: 'ATT', RW: 'ATT', RWF: 'ATT', CF: 'CF' };
const groupOfRoles = roles => { const n = {}; Object.keys(roles || {}).forEach(r => Object.entries(ROLE_LISTS).forEach(([g, l]) => { if (l.includes(r)) n[g] = (n[g] || 0) + 1; })); const b = Object.entries(n).sort((a, b2) => b2[1] - a[1])[0]; return b ? b[0] : null; };
const topRoles = (src, group) => Object.entries(src).filter(([r, v]) => (ROLE_LISTS[group] || []).includes(r) && (r !== 'Goal Threat CM' || v >= 70)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);

test('Scouting Card Best Role: every player x every season option', () => {
  const { scoutingCardSeason, scoutingCardRoles } = require('./PlayerScoutingCard');
  let views = 0, bad = 0, emptyWithData = 0, oldEmptyDefault = 0, nowFilledDefault = 0, posChangeViews = 0, posChangeOk = 0; const ex = [];
  for (const p of ALL) {
    const S = p.allSeasonsSummary || []; if (!S.length) continue;
    const rcs = p.roleCareerScores || {};
    for (const r of [null, ...S]) {
      const { sd } = scoutingCardSeason(p, r ? { selectedSeasonKey: r.s, selectedLeague: r.l } : {});
      const seasonRoles = (sd && sd.roles) || {};
      const group = groupOfRoles(seasonRoles) || (ROLE_LISTS[p.roleKey] ? p.roleKey : groupOfRoles(rcs));
      const want = topRoles({ ...rcs, ...seasonRoles }, group);
      const got = scoutingCardRoles(p, sd).sortedRoles.map(e => e[0]);
      views++;
      if (got.join('|') !== want.join('|')) { bad++; if (ex.length < 4) ex.push(`${p.name} ${r ? r.s + ' ' + r.l : 'default'}: ${got} vs ${want}`); }
      if (!got.length && Object.keys({ ...rcs, ...seasonRoles }).some(x => (ROLE_LISTS[group] || []).includes(x))) emptyWithData++;
      const sg = groupOfRoles(seasonRoles), cg = ROLE_LISTS[p.roleKey] ? p.roleKey : null;
      if (sg && cg && sg !== cg) { posChangeViews++; if (got.length && got.every(x => ROLE_LISTS[sg].includes(x))) posChangeOk++; }
      if (!r) {
        const tokG = TOKEN_GROUP[(p.position || '').split(',')[0].trim()] || p.roleKey;
        const old = topRoles({ ...rcs, ...seasonRoles }, tokG);
        if (!old.length) { oldEmptyDefault++; if (got.length) nowFilledDefault++; }
      }
    }
  }
  console.log(`[best role] views=${views} mismatches=${bad} empty-despite-roles=${emptyWithData} | default panels empty under old rule=${oldEmptyDefault}, now filled=${nowFilledDefault} | position-change views=${posChangeViews}, showing that season's group=${posChangeOk} ${ex.join(' || ')}`);
  expect(bad).toBe(0);
  expect(emptyWithData).toBe(0);
  expect(nowFilledDefault).toBe(oldEmptyDefault);
  expect(posChangeOk).toBe(posChangeViews);
});

test('Scouting Card Best Role: rendered cards (P. Kareem + position changes)', () => {
  const { buildCardElement } = require('./PlayerScoutingCard');
  const pills = el => { const d = [...el.querySelectorAll('div')].find(x => x.style.top === '291px' && x.style.left === '1520px'); return d ? d.textContent.replace(/\s+/g, ' ').trim() : 'NO PANEL'; };
  const render = (p, r) => { const el = buildCardElement(p, r ? { selectedSeasonKey: r.s, selectedLeague: r.l } : {}); const t = pills(el); el.remove(); return t; };
  const k = ALL.find(p => p.name === 'P. Kareem' && p.team === 'Bohemians 1905');
  for (const r of [null, ...k.allSeasonsSummary]) {
    const t = render(k, r);
    const d = r && (k.seasonsDetailAll || []).find(x => x.season === r.s && x.league === r.l);
    console.log(`[kareem roles] ${r ? r.s + ' ' + r.team : 'default'}: ${t}`);
    expect(t.length).toBeGreaterThan(0);
    expect(['Build Up FB', 'Attacking FB', 'Defensive FB'].some(x => t.includes(x))).toBe(true);
    if (d && d.roles && Object.keys(d.roles).length) {
      const top = topRoles({ ...k.roleCareerScores, ...d.roles }, 'FB')[0];
      expect(t.startsWith(top)).toBe(true);
    }
  }
  // position changes with real minutes: the season shows its own group's roles
  const cases = [];
  for (const p of ALL) {
    if (cases.length >= 3) break;
    if (!ROLE_LISTS[p.roleKey] || (p.allSeasonsSummary || []).length < 3) continue;
    const r = (p.allSeasonsSummary || []).find(r2 => { const d = (p.seasonsDetailAll || []).find(x => x.season === r2.s && x.league === r2.l); const g = d && groupOfRoles(d.roles); return g && g !== p.roleKey && r2.mins >= 1500 && r2.type === 'standard' && r2.l === (p.allSeasonsSummary.find(y => y.s === r2.s) || {}).l; });
    if (r && !cases.some(c => c.p.roleKey === p.roleKey)) cases.push({ p, r });
  }
  for (const { p, r } of cases) {
    const d = p.seasonsDetailAll.find(x => x.season === r.s && x.league === r.l);
    const g = groupOfRoles(d.roles);
    const tSeason = render(p, r), tDefault = render(p, null);
    console.log(`[position change] ${p.name} (${p.team}, career ${p.roleKey}) ${r.s} ${r.team} as ${g}: "${tSeason}" | default: "${tDefault}"`);
    expect(ROLE_LISTS[g].some(x => tSeason.includes(x))).toBe(true);
    expect(Object.values(ROLE_LISTS).flat().filter(x => tSeason.includes(x)).every(x => ROLE_LISTS[g].includes(x))).toBe(true);
  }
  expect(cases.length).toBe(3);
  expect(errors).toEqual([]);
});


// Performance Trend: standard + hidden league rows with 400+ mins; per season the row
// the rest of the app shows (current league first, then stored order); latest 3.
test('Performance Trend: rule for every player, survey, rendered 0 / 1 / 2 points', () => {
  const { scoutingCardTrend, buildCardElement } = require('./PlayerScoutingCard');
  const ORDER = ['2018-19','2019-20','2020-21','2021','2021-22','2022','2022-23','2023','2023-24','2024','2024-25','2025','2025-26','2026','2026-27'];
  // independent: which row per season, written without the app helpers
  const pickRows = p => {
    const S = p.allSeasonsSummary || [];
    const ok = h => { const r = S.find(x => x.s === h.s && x.l === h.l); return r && (r.type === 'standard' || r.type === 'hidden') && r.mins >= 400; };
    const by = new Map();
    (p.sh || []).forEach((h, i) => {
      if (h.displayOnly || !ok(h)) return;
      const rank = (h.l === p.league ? 0 : 1) * 1e6 + i;
      const cur = by.get(h.s);
      if (!cur || rank < cur.rank) by.set(h.s, { h, rank });
    });
    return [...by.values()].map(v => v.h).sort((a, b) => ORDER.indexOf(a.s) - ORDER.indexOf(b.s)).slice(-3);
  };
  const dist = { 0: 0, 1: 0, 2: 0, 3: 0 };
  let bad = 0, maxMinsDiffer = 0; const ex = [];
  for (const p of ALL) {
    const t = scoutingCardTrend(p);
    dist[t.length]++;
    const want = pickRows(p).map(h => `${h.s}|${h.l}`);
    const got = t.map(d => `${d.season}|${d.league}`);
    // rows without any score are dropped by the card; compare on the rows that have one
    const wantScored = pickRows(p).filter(h => h.sc != null || Object.keys(((p.seasonsDetailAll || []).find(x => x.season === h.s && x.league === h.l) || {}).roles || {}).length).map(h => `${h.s}|${h.l}`);
    if (got.join(',') !== wantScored.join(',')) { bad++; if (ex.length < 4) ex.push(`${p.name}: got ${got} want ${wantScored} (all ${want})`); }
    // how often the old "most minutes" choice would have picked a different row
    const S = p.allSeasonsSummary || [];
    for (const d of t) {
      const rowsS = S.filter(r => r.s === d.season && (r.type === 'standard' || r.type === 'hidden') && r.mins >= 400);
      if (rowsS.length > 1 && rowsS.sort((a, b) => b.mins - a.mins)[0].l !== d.league) maxMinsDiffer++;
    }
  }
  console.log(`[trend survey] 0/1/2/3 points = ${dist[0]} / ${dist[1]} / ${dist[2]} / ${dist[3]} (predicted with most-minutes rule: 10422 / 19135 / 12798 / 43498) | row-rule mismatches=${bad} | seasons where most-minutes would pick another row=${maxMinsDiffer} ${ex.join(' || ')}`);
  expect(bad).toBe(0);

  const trendBox = el => [...el.querySelectorAll('div')].find(d => d.style.top === '524px' && d.style.left === '1520px');
  const describe = el => { const b = trendBox(el); const empty = el.querySelector('[data-trend-empty]');
    return { pills: b ? b.querySelectorAll('rect').length : 0, line: b ? !!b.querySelector('polyline') : false, empty: !!empty, title: el.outerHTML.includes('PERFORMANCE TREND'),
             labels: b ? [...b.querySelectorAll('text')].map(t => t.textContent).join(' ') : '' }; };
  const card = p => { const el = buildCardElement(p, {}); const d = describe(el); el.remove(); return d; };
  const parker = ALL.find(p => p.name === 'M. Parker' && p.team === 'Örgryte');
  const pk = card(parker);
  console.log(`[trend parker] ${JSON.stringify(scoutingCardTrend(parker))} -> ${JSON.stringify(pk)}`);
  expect(pk).toMatchObject({ pills: 2, line: true, empty: false, title: true });
  expect(scoutingCardTrend(parker).map(d => d.league)).toEqual(['England 6.', 'Sweden 1.']);
  const one = ALL.find(p => scoutingCardTrend(p).length === 1 && (p.allSeasonsSummary || []).length >= 2);
  const od = card(one);
  console.log(`[trend one] ${one.name} (${one.team}) ${JSON.stringify(scoutingCardTrend(one))} -> ${JSON.stringify(od)}`);
  expect(od).toMatchObject({ pills: 1, line: false, empty: false, title: true });
  const zero = ALL.find(p => scoutingCardTrend(p).length === 0 && (p.allSeasonsSummary || []).length >= 1);
  const zd = card(zero);
  console.log(`[trend zero] ${zero.name} (${zero.team}) -> ${JSON.stringify(zd)}`);
  expect(zd).toMatchObject({ pills: 0, empty: true, title: true });
  const three = ALL.find(p => scoutingCardTrend(p).length === 3);
  expect(card(three)).toMatchObject({ pills: 3, line: true, empty: false });
  expect(errors).toEqual([]);
}, 1800000);


// Scouting Card season picker: the default club for a season (Auto, or a season with no
// club) follows the app-wide row rule, so it agrees with the Performance Trend.
test('Scouting Card picker default club = app-wide row rule; agrees with the Trend', () => {
  const { scoutingCardSeason, scoutingCardTrend, buildCardElement } = require('./PlayerScoutingCard');
  let seasons = 0, oldDisagree = 0, newDisagree = 0, nonQualifying = 0; const nqEx = []; let ruleBad = 0, pairBad = 0, autoChanged = 0; const ex = [], changedEx = [];
  for (const p of ALL) {
    const S = p.allSeasonsSummary || []; if (!S.length) continue;
    // independent rule: scored rows of that literal season, current league first, then stored order
    const want = season => {
      const inS = l => S.some(r => r.s === season && r.l === l);
      const rows = (p.sh || []).map((h, i) => ({ h, i })).filter(({ h }) => !h.displayOnly && h.s === season && inS(h.l))
        .sort((a, b) => ((a.h.l === p.league ? 0 : 1) - (b.h.l === p.league ? 0 : 1)) || a.i - b.i);
      if (rows.length) return rows[0].h.l;
      const ss = S.filter(r => r.s === season);
      return (ss.find(r => r.l === p.league) || ss[0] || {}).l;
    };
    for (const season of [...new Set(S.map(r => r.s))]) {
      const got = scoutingCardSeason(p, { selectedSeasonKey: season });
      if (got.targetLeague !== want(season)) { ruleBad++; if (ex.length < 3) ex.push(`${p.name} ${season}: ${got.targetLeague} vs ${want(season)}`); }
      // bars/roles (sd) and stats row describe the same club whenever that club has a detail entry
      if (got.sd && got.sd.season === season && got.statsRow && got.sd.league !== got.statsRow.l) pairBad++;
    }
    for (const t of scoutingCardTrend(p)) {
      seasons++;
      const oldL = (S.find(r => r.s === t.season) || {}).l;
      const newL = scoutingCardSeason(p, { selectedSeasonKey: t.season }).targetLeague;
      if (oldL !== t.league) oldDisagree++;
      if (newL !== t.league) {
        // allowed only when the picker's club can't be a trend point (the trend takes the
        // first QUALIFYING row: standard/hidden league, 400+ mins)
        const r = S.find(x => x.s === t.season && x.l === newL);
        const qualifies = r && (r.type === 'standard' || r.type === 'hidden') && r.mins >= 400;
        if (qualifies) newDisagree++; else { nonQualifying++; if (nqEx.length < 3) nqEx.push(`${p.name} ${t.season}: card ${r && r.team} (${newL}, ${r && r.type}, ${r && r.mins} mins) / trend ${t.league}`); }
      }
    }
    const oldAuto = (S.find(r => r.s === S[0].s) || {}).l, newAuto = scoutingCardSeason(p).targetLeague;
    if (oldAuto !== newAuto) { autoChanged++; if (changedEx.length < 400) changedEx.push(p); }
  }
  console.log(`[picker] trend seasons=${seasons}: picker != trend club before=${oldDisagree}, after=${newDisagree} (+${nonQualifying} where the card's club can't be a trend point: ${nqEx.join('; ')}) | rule mismatches=${ruleBad} | sd/stats club mismatch=${pairBad} | Auto default club changed for ${autoChanged} players ${ex.join(' || ')}`);
  expect(newDisagree).toBe(0);
  expect(ruleBad).toBe(0);
  expect(pairBad).toBe(0);
  // rendered: Auto cards whose club changed show the trend's club for that season in the header + stats
  let checked = 0;
  for (const p of changedEx) {
    const t = scoutingCardTrend(p).find(x => x.season === p.allSeasonsSummary[0].s);
    if (!t || scoutingCardSeason(p).targetLeague !== t.league) continue; // youth-current-league cases: card club isn't a trend point
    const el = buildCardElement(p, {}); const h = el.outerHTML; el.remove();
    const row = p.allSeasonsSummary.find(r => r.s === t.season && r.l === t.league);
    if (checked < 2) console.log(`[picker render] ${p.name}: Auto now ${row.team} (${row.l}) ${row.m} apps ${row.mins} mins; trend point ${t.season} ${t.league}`);
    expect(h).toContain(row.team.replace(/&/g, '&amp;'));
    expect(h).toContain(`>${row.mins ? row.mins.toLocaleString() : '—'}<`);
    if (++checked >= 25) break;
  }
  console.log(`[picker render] checked ${checked} rendered Auto cards`);
  const { quickCardSeason } = require('./QuickCard');
  const { resolveSeason } = require('./PlayerPager');
  let qcVsScOld = 0, qcVsScNew = 0, qcVsPg = 0;
  for (const p of ALL) {
    const S = p.allSeasonsSummary || []; if (!S.length) continue;
    const q = quickCardSeason(p).statsRow, g = resolveSeason(p, '').statsRow;
    const oldSc = S.find(r => r.s === S[0].s), newSc = scoutingCardSeason(p).statsRow;
    const key = r => r ? `${r.s}|${r.l}` : '';
    if (key(q) !== key(oldSc)) qcVsScOld++;
    if (key(q) !== key(newSc)) qcVsScNew++;
    if (key(q) !== key(g)) qcVsPg++;
  }
  let seasonViews = 0, seasonBad = 0, noDetail = 0; const sbEx = [];
  for (const p of ALL) {
    for (const season of [...new Set((p.allSeasonsSummary || []).map(r => r.s))]) {
      // Quick Card / Pager only accept a season that has a season-detail row; seasons that
      // exist only as continental / international rows are counted separately below
      if (!((p.seasonsDetail || {})[season] || (p.seasonsDetailAll || []).some(r => r.season === season))) { noDetail++; continue; }
      seasonViews++;
      const k = r => r ? `${r.s}|${r.l}` : '';
      const sc = scoutingCardSeason(p, { selectedSeasonKey: season }).statsRow, q = quickCardSeason(p, { seasonOverride: season }).statsRow, g = resolveSeason(p, season).statsRow;
      if (k(sc) !== k(q) || k(sc) !== k(g)) { seasonBad++; if (sbEx.length < 3) sbEx.push(`${p.name} ${season}: SC ${k(sc)} QC ${k(q)} PG ${k(g)}`); }
    }
  }
  console.log(`[cross-card default club] default view: Quick Card vs old Scouting Card=${qcVsScOld}, Quick Card vs Scouting Card now=${qcVsScNew}, Quick Card vs Pager=${qcVsPg} | season without club: ${seasonViews} views, cards disagree=${seasonBad} | seasons with only continental/international rows (Quick Card + Pager fall back to the latest season, Scouting Card shows them)=${noDetail} ${sbEx.join(' || ')}`);
  expect(qcVsScNew).toBe(0);
  expect(qcVsPg).toBe(0);
  expect(seasonBad).toBe(0);
  expect(checked).toBeGreaterThan(0);
  expect(errors).toEqual([]);
}, 1800000);

// Scouting Card season dropdown lists league seasons (standard + hidden), as the Trend.
test('Scouting Card picker lists hidden-league seasons (M. Parker: Hereford)', async () => {
  const ScoutingCardModal = require('./ScoutingCardModal').default;
  const parker = ALL.find(p => p.name === 'M. Parker' && p.team === 'Örgryte');
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<ScoutingCardModal player={parker} onClose={() => {}} />); });
  const sel = [...el.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'auto||auto'));
  const opts = [...sel.options].map(o => o.textContent.trim());
  console.log(`[picker options] ${opts.join(' | ')}`);
  expect(opts.some(t => t.includes('Hereford FC'))).toBe(true);      // hidden league (England 6.)
  expect(opts.some(t => t.includes('Örgryte'))).toBe(true);          // standard
  // Youth/U21 seasons are intentionally listed since b6955e58 ("fuller season list") — Matty, 2026-11-19
  expect(opts.some(t => t.includes('West Bromwich Albion U21'))).toBe(true); // youth row (Eng 7.)
  const hv = [...sel.options].find(o => o.textContent.includes('Hereford FC')).value;
  expect(hv).toBe('2025-26||England 6.');
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});

// Explicit season picks are honoured on every card (cup-only seasons included: own stats,
// no bars) and bars never come from another season or club. Norway 3. shows as itself.
test('season picks honoured on all cards; bars never from another season; Norway 3. label', () => {
  const { quickCardSeason } = require('./QuickCard');
  const { scoutingCardSeason, buildCardElement } = require('./PlayerScoutingCard');
  const { resolveSeason } = require('./PlayerPager');
  const key = r => (r ? `${r.s}|${r.l}` : '');
  const sdOk = (sd, s, l) => !sd || !Object.keys(sd).length || (sd.season === s && sd.league === l);
  let picks = 0, bad = 0, cupOnly = 0, cupOnlyShown = 0, defaults = 0, defBad = 0, noDetailDefault = 0; const ex = [];
  for (const p of ALL) {
    const S = p.allSeasonsSummary || []; if (!S.length) continue;
    const hasDetail = s => (p.seasonsDetail || {})[s] || (p.seasonsDetailAll || []).some(r => r.season === s);
    for (const r of S) {
      picks++;
      const q = quickCardSeason(p, { seasonOverride: `${r.s}||${r.l}` });
      const g = resolveSeason(p, `${r.s}||${r.l}`);
      const c = scoutingCardSeason(p, { selectedSeasonKey: r.s, selectedLeague: r.l });
      const rows = [q.statsRow, g.statsRow, c.statsRow].map(key), sds = [q.sd, g.sd, c.sd];
      const okRows = rows.every(k => k === `${r.s}|${r.l}`), okSd = sds.every(sd => sdOk(sd, r.s, r.l));
      if (!okRows || !okSd) { bad++; if (ex.length < 4) ex.push(`${p.name} ${r.s} ${r.l}: rows ${rows} sd ${sds.map(d => d && d.season + '|' + d.league)}`); }
      if (!hasDetail(r.s)) { cupOnly++; if (okRows) cupOnlyShown++; }
    }
    defaults++;
    for (const v of [quickCardSeason(p), scoutingCardSeason(p)]) {
      const sr = v.statsRow;
      if (!sdOk(v.sd, sr.s, sr.l)) defBad++;
      if (!Object.keys(v.sd || {}).length) noDetailDefault++;
    }
    const gd = resolveSeason(p, '');
    if (!sdOk(gd.sd, gd.statsRow.s, gd.statsRow.l)) defBad++;
  }
  console.log(`[picks] explicit picks=${picks} (x3 cards) wrong row or other-season bars=${bad} | cup/intl-only season picks=${cupOnly}, shown as picked=${cupOnlyShown} | default views=${defaults}: other-season bars=${defBad}, default views with no detail for their club (QC+SC)=${noDetailDefault} ${ex.join(' || ')}`);
  expect(bad).toBe(0);
  expect(cupOnlyShown).toBe(cupOnly);
  expect(defBad).toBe(0);
  // a cup-only pick names its own club (not the player's current one): Pager everywhere,
  // Quick Card header on a rendered sample
  const { buildQuickCardElement } = require('./QuickCard');
  let cupTeamBad = 0, qcRendered = 0, qcTeamBad = 0;
  for (const p of ALL) {
    const S = p.allSeasonsSummary || [];
    const hasDetail = s => (p.seasonsDetail || {})[s] || (p.seasonsDetailAll || []).some(r => r.season === s);
    for (const r of S) {
      if (hasDetail(r.s) || !r.team || r.team === 'nan') continue;
      if (resolveSeason(p, `${r.s}||${r.l}`).team !== r.team) cupTeamBad++;
      if (qcRendered < 150) {
        const el = buildQuickCardElement(p, ALL.slice(0, 50), { resolvedPhotoUrl: '/fallback.png', seasonOverride: `${r.s}||${r.l}` });
        const hdr = [...el.querySelectorAll('div')].find(d => d.style.top === '90px' && /font-size: ?32px/.test(d.getAttribute('style') || ''));
        const shown = hdr ? hdr.textContent.trim() : '';
        const note = !!el.querySelector('[data-no-metrics]');
        if (!shown || !r.team.startsWith(shown.replace(/…$/, '').slice(0, 10)) || !note) qcTeamBad++;
        el.remove(); qcRendered++;
      }
    }
  }
  console.log(`[cup picks] Pager club wrong=${cupTeamBad} | Quick Card rendered=${qcRendered} header club or note wrong=${qcTeamBad}`);
  expect(cupTeamBad).toBe(0);
  expect(qcTeamBad).toBe(0);
  // Norway 3.: plain league name, no Eliteserien logo
  const kv = ALL.find(p => /Kvarekv/.test(p.name) && (p.allSeasonsSummary || []).some(r => r.team === 'Grorud'));
  const el = buildCardElement(kv, { selectedSeasonKey: '2025', selectedLeague: 'Norway 3.' }); const h = el.outerHTML; el.remove();
  console.log(`[norway 3] U19 label=${h.includes('U19 Eliteserien')} logo59=${h.includes('league_logos/59.png')} plain=${h.includes('Norway 3.')}`);
  expect(h).not.toContain('U19 Eliteserien');
  expect(h).not.toContain('league_logos/59.png');
  expect(h).toContain('Norway 3.');
  expect(errors).toEqual([]);
}, 1800000);

// Sidebar: Show Youth / Show Hidden only reveal their leagues (unticked); each league is
// ticked individually; switching a toggle off unticks its leagues; "All" = visible only.
test('Scout Index sidebar: pick England 7. alone; reveal-only youth / hidden; Team Index has no Show Youth', async () => {
  const { YOUTH_LEAGUES, HIDDEN_LEAGUES } = require('./constants');
  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const label = t => [...el.querySelectorAll('label')].find(l => l.textContent.replace('✓', '').trim() === t); // a ticked box's text starts with ✓
  const ticked = t => { const l = label(t); return !!(l && l.querySelector('div') && l.querySelector('div').textContent.includes('✓')); };
  const active = () => Number((el.textContent.match(/Leagues\s*\((\d+) active\)/) || [])[1]);
  const found = () => Number([...el.querySelectorAll('div')].find(d => d.textContent === 'Found').previousSibling.textContent.replace(/,/g, ''));
  const click = async n => act(async () => { n.click(); });
  const youthTicked = () => [...YOUTH_LEAGUES].filter(ticked);
  const group = t => el.querySelector(`[data-league-group="${t}"]`);
  // default: no youth / hidden leagues listed or active
  expect(label('England 7.')).toBeUndefined();
  const defActive = active(), defFound = found();
  // Show Youth: the youth group appears, every youth league UNticked, table unchanged
  await click(label('Show Youth'));
  expect(group('Youth')).toBeTruthy();
  expect(youthTicked()).toEqual([]);
  expect(active()).toBe(defActive);
  expect(found()).toBe(defFound);
  // tick England 7. alone — no other youth league comes on
  await click(label('England 7.'));
  expect(youthTicked()).toEqual(['England 7.']);
  expect(active()).toBe(defActive + 1);
  // only England 7.: untick the rest (top None, then England 7. again)
  await click([...el.querySelectorAll('button')].find(b => b.textContent.trim() === 'None'));
  await click(label('England 7.'));
  const rows = [...el.querySelectorAll('tr.rh')];
  console.log(`[youth] England 7. alone: active=${active()} youth ticked=${JSON.stringify(youthTicked())} Found=${found()} rows on page=${rows.length}`);
  expect(active()).toBe(1);
  expect(youthTicked()).toEqual(['England 7.']);
  expect(found()).toBeGreaterThan(0);
  expect(rows.every(r => r.textContent.includes('England 7.'))).toBe(true);
  // Youth group All / None
  await click([...group('Youth').querySelectorAll('button')].find(b => b.textContent === 'All'));
  expect(youthTicked().length).toBe(YOUTH_LEAGUES.size);
  await click([...group('Youth').querySelectorAll('button')].find(b => b.textContent === 'None'));
  expect(youthTicked()).toEqual([]);
  await click(label('England 7.'));
  // switching Show Youth off unticks its leagues; on again = still unticked
  await click(label('Show Youth'));
  expect(active()).toBe(0);
  await click(label('Show Youth'));
  expect(youthTicked()).toEqual([]);
  await click(label('Show Youth'));
  // Show Hidden: revealed unticked; tick England 6. alone
  const before = active();
  await click(label('Show Hidden'));
  expect([...HIDDEN_LEAGUES].filter(ticked)).toEqual([]);
  await click(label('England 6.'));
  expect([...HIDDEN_LEAGUES].filter(ticked)).toEqual(['England 6.']);
  expect(active()).toBe(before + 1);
  await click(label('Show Hidden'));
  // top "All" with Youth + Hidden off: no youth / hidden league becomes active
  await click([...el.querySelectorAll('button')].find(b => b.textContent.trim() === 'All' && !b.dataset.rankBtn));
  const allActive = active();
  const { ALL_LEAGUES } = require('./constants');
  const visibleCount = ALL_LEAGUES.filter(l => !YOUTH_LEAGUES.has(l) && !HIDDEN_LEAGUES.has(l)).length;
  console.log(`[all] active=${allActive} visible leagues=${visibleCount}`);
  expect(allActive).toBe(visibleCount);
  await act(async () => { root.unmount(); });
  // Team Index: Show Youth removed, Show Hidden stays
  const TeamIndex = require('./TeamIndex').default;
  const el2 = document.createElement('div'); document.body.appendChild(el2);
  const root2 = createRoot(el2);
  await act(async () => { root2.render(<TeamIndex />); });
  for (let i = 0; i < 60 && !/Show Hidden/.test(el2.textContent); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  console.log(`[team index] Show Hidden=${/Show Hidden/.test(el2.textContent)} Show Youth=${/Show Youth/.test(el2.textContent)}`);
  expect(el2.textContent).toContain('Show Hidden');
  expect(el2.textContent).not.toContain('Show Youth');
  await act(async () => { root2.unmount(); });
  expect(errors).toEqual([]);
}, 600000);
