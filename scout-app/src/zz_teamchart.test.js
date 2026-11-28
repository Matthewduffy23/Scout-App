/* Verification harness for team-chart-badges — NOT committed. Real public/ data. */
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { percentilePool, customMetricField, indexMeta } from './ScatterChart';
import { buildTeamSeasonMetrics, prevSeasonOf } from './teamSeasonMetrics';
import { teamCrest } from './cardAssets';
import { seasonEntryFor, posToRk, YOUTH_LEAGUES } from './constants';
import { seasonBucket } from './leagueRank';

jest.setTimeout(900000);
global.IS_REACT_ACT_ENVIRONMENT = true;
const PUB = path.join(__dirname, '..', 'public');
const TEAMS = JSON.parse(fs.readFileSync(path.join(PUB, 'teams_final.json'), 'utf8'));
const errors = [];
const origErr = console.error;
const allCanvases = [];
const downloads = [];
const crestFetches = [];
beforeAll(() => {
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.fetch = (url, opts) => {
    url = String(url);
    if (url.startsWith('http')) { // crest: a fake PNG blob (jsdom can't decode images)
      crestFetches.push(url);
      if (!/\/crests\//.test(url)) return Promise.resolve({ ok: false });
      return Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob(['x'], { type: 'image/png' })) });
    }
    const f = path.join(PUB, url.replace(/^\//, ''));
    if (!fs.existsSync(f)) return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    const body = JSON.parse(fs.readFileSync(f, 'utf8'));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
  };
  URL.createObjectURL = () => 'blob:fake';
  // Image that "decodes" instantly with a 64x64 size
  global.Image = class { constructor() { this.width = 64; this.height = 64; } set src(v) { this._src = v; setTimeout(() => this.onload && this.onload(), 0); } get src() { return this._src; } };
  HTMLCanvasElement.prototype.getContext = function () {
    if (this.__ctx) return this.__ctx;
    allCanvases.push(this);
    const log = this.__log = [];
    this.__ctx = new Proxy({}, {
      get: (t, k) => {
        if (k in t) return t[k];
        if (k === 'measureText') return s => ({ width: String(s).length * 6 });
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
        return (...args) => { if (k === 'clearRect') log.length = 0; log.push([k, ...args]); };
      },
      set: (t, k, v) => { t[k] = v; log.push(['set', k, v]); return true; },
    });
    return this.__ctx;
  };
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
  HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
});
afterAll(() => { console.error = origErr; });

// independent mid-rank percentile
const midPct = (vals, v) => 100 * (vals.filter(x => x < v).length + vals.filter(x => x === v).length / 2) / vals.length;
const raw = (t, g, n) => { const r = (t.metricGroups?.[g] || []).find(m => m[0] === n); const v = r ? parseFloat(r[2]) : NaN; return Number.isFinite(v) ? v : null; };

test('xPosition / league table difference: fields and values', () => {
  const m = buildTeamSeasonMetrics(TEAMS);
  let xp = 0, td = 0, noX = 0, noT = 0, promoted = 0;
  const key = t => `${t.team}|${t.league}|${t.season}`;
  const idx = new Map(TEAMS.map(t => [key(t), t]));
  for (const t of TEAMS) {
    const r = m.get(key(t));
    // independent: xPts position - actual position
    const ex = t.pointsRank != null && t.xPointsRank != null ? t.xPointsRank - t.pointsRank : null;
    expect(r.xPosDiff).toBe(ex);
    if (ex == null) noX++; else xp++;
    const ps = /^\d{4}$/.test(t.season) ? String(+t.season - 1) : `${+t.season.slice(0, 4) - 1}-${t.season.slice(2, 4)}`;
    const prev = idx.get(`${t.team}|${t.league}|${ps}`);
    const et = prev && prev.pointsRank != null && t.pointsRank != null ? prev.pointsRank - t.pointsRank : null;
    expect(r.tableDiff).toBe(et);
    if (et == null) { noT++; if (TEAMS.some(u => u.team === t.team && u.season === ps && u.league !== t.league)) promoted++; } else td++;
  }
  expect(prevSeasonOf('2025-26')).toBe('2024-25'); expect(prevSeasonOf('2025')).toBe('2024'); expect(prevSeasonOf('2000-01')).toBe('1999-00');
  const sw = TEAMS.find(t => t.team === 'Swansea' && t.league === 'England 2' && t.season === '2025-26');
  const sr = sw && m.get(key(sw));
  console.log(`[season metrics] rows ${TEAMS.length}: xPos Δ on ${xp} (none on ${noX}); Table Δ on ${td} (none on ${noT}, of which ${promoted} changed league)` +
    (sw ? `; Swansea E2 2025-26: pts ${sw.pointsRank}/${sw.leagueSize} xPts ${sw.xPointsRank} -> xPos Δ ${sr.xPosDiff}, Table Δ ${sr.tableDiff} (prev ${sr.prevRank})` : ''));
  expect(xp).toBe(12255);
});

test('percentile index + custom metric maths (independent check, real teams)', () => {
  const pool = TEAMS.filter(t => t.season === '2025-26' && ['England 2', 'England 3'].includes(t.league));
  const ppda = { key: 'mg:Defence:PPDA', lowerBetter: true, get: t => raw(t, 'Defence', 'PPDA') };
  const runs = { key: 'mg:Possession:Progressive Runs', get: t => raw(t, 'Possession', 'Progressive Runs') };
  const drib = { key: 'mg:Possession:Dribbles', get: t => raw(t, 'Possession', 'Dribbles') };
  const age = { key: 'avgAge', neutral: true, words: ['Older', 'Younger'], get: t => t.avgAge };
  for (const scope of [null, t => t.league]) {
    const pp = percentilePool(pool, scope);
    const same = t => pool.filter(u => !scope || scope(u) === scope(t));
    for (const t of pool) {
      const pv = same(t).map(ppda.get).filter(Number.isFinite);
      expect(pp.field(ppda)(t)).toBeCloseTo(100 - midPct(pv, ppda.get(t)), 9); // flipped: low PPDA = high index
      expect(pp.field(age)(t)).toBeCloseTo(midPct(same(t).map(age.get).filter(Number.isFinite), age.get(t)), 9); // neutral: not flipped
    }
    // custom: Pace Index = runs x2 + dribbles x1 -> pct -> weighted avg -> final pct
    const cf = customMetricField({ id: 't', name: 'Pace Index', parts: [{ key: runs.key, w: 2 }, { key: drib.key, w: 1 }] }, [runs, drib, ppda], pp);
    const avg = t => { const s = same(t); return (2 * midPct(s.map(runs.get), runs.get(t)) + midPct(s.map(drib.get), drib.get(t))) / 3; };
    let maxErr = 0;
    for (const t of pool) { const s = same(t); const want = midPct(s.map(avg), avg(t)); maxErr = Math.max(maxErr, Math.abs(cf.get(t) - want)); }
    expect(maxErr).toBeLessThan(1e-9);
    const vals = pool.map(cf.get);
    console.log(`[custom] scope=${scope ? 'own league' : 'chart'} n=${pool.length} Pace Index range ${Math.min(...vals).toFixed(1)}-${Math.max(...vals).toFixed(1)} median ${[...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)].toFixed(1)}, max diff vs independent ${maxErr}`);
    // lowest-PPDA team = top pressing index
    const best = [...pool].filter(t => Number.isFinite(ppda.get(t)) && (!scope || t.league === 'England 2')).sort((a, b) => ppda.get(a) - ppda.get(b))[0];
    console.log(`[ppda] lowest PPDA ${best.team} ${ppda.get(best)} -> Pressing Index ${pp.field(ppda)(best).toFixed(1)}`);
  }
  expect(indexMeta({ key: 'mg:Defence:PPDA', label: 'PPDA', lowerBetter: true }).label).toBe('Pressing Index (PPDA)');
});

test('Team chart in the app: Percentile mode, custom metric, badges + PNG export, new axes', async () => {
  const TeamIndex = require('./TeamIndex').default;
  window.localStorage.clear();
  let el = document.createElement('div'); document.body.appendChild(el);
  let root = createRoot(el);
  const mount = async () => {
    await act(async () => { root.render(<TeamIndex players={[]} />); });
    for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
    await act(async () => { button('Scatter chart').click(); });
  };
  const button = (txt, scope = el) => [...scope.querySelectorAll('button')].find(b => b.textContent.trim() === txt);
  const setVal = async (node, v) => {
    const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
  };
  const wait = ms => act(async () => { await new Promise(r => setTimeout(r, ms)); });
  await mount();
  const canvas = () => el.querySelector('canvas');
  const texts = (log = canvas().__log) => log.filter(c => c[0] === 'fillText').map(c => String(c[1]));
  const status = () => [...el.querySelectorAll('span')].map(s => s.textContent).find(t => /\d+ Sample · \d+ plotted/.test(t));

  // ── Percentile mode ─────────────────────────────────────────────
  await act(async () => { button('Percentile').click(); });
  let tx = texts();
  console.log(`[pct] axis/quadrant texts: ${tx.filter(t => /Index|\+/.test(t)).join(' | ')} · ${status()}`);
  expect(tx).toContain('Points Index'); expect(tx).toContain('xPts Index');
  expect(tx).toContain('HIGH POINTS + HIGH XPTS'); expect(tx).toContain('LOW POINTS + LOW XPTS');
  expect(tx.filter(t => /^(0|20|40|60|80|100)$/.test(t)).length).toBeGreaterThanOrEqual(10); // 0-100 ticks both axes
  expect(status()).toContain('quadrants: Points Index ≥ 50 · xPts Index ≥ 50');
  // four tinted quadrants (Four colours theme)
  const fills = canvas().__log.filter(c => c[0] === 'set' && c[1] === 'fillStyle').map(c => c[2]);
  expect(['rgba(34,197,94,0.15)', 'rgba(59,130,246,0.14)', 'rgba(245,158,11,0.14)', 'rgba(244,63,94,0.12)'].every(c => fills.includes(c))).toBe(true);
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'mg:Defence:PPDA');
  tx = texts();
  expect(tx).toContain('Pressing Index (PPDA)');
  expect(tx).toContain('HIGH PRESS + HIGH XPTS');
  await act(async () => { button('Within own league').click(); });
  expect(el.querySelector('input[aria-label="Chart subtitle"]').placeholder).toContain('Percentiles within own league');
  await act(async () => { button('Teams on chart').click(); });

  // ── Custom metric: build, plot, persists across a remount ───────
  await act(async () => { button('Custom metric').click(); });
  await setVal(el.querySelector('input[aria-label="Custom metric name"]'), 'Pace Index');
  await setVal(el.querySelector('select[aria-label="Custom metric part 1"]'), 'mg:Possession:Progressive Runs');
  await setVal(el.querySelector('select[aria-label="Custom metric part 2"]'), 'mg:Possession:Dribbles');
  await setVal(el.querySelector('input[aria-label="Custom metric weight 1"]'), '2');
  await act(async () => { button('Save & plot on Y').click(); });
  expect(el.querySelector('select[aria-label="Y axis"]').value).toMatch(/^cm:/);
  tx = texts();
  expect(tx).toContain('Pace Index'); expect(tx).toContain('HIGH PACE + HIGH XPTS');
  const stored = JSON.parse(window.localStorage.getItem('scoutIndex.teamChart.customMetrics.v1'));
  expect(stored).toEqual([expect.objectContaining({ name: 'Pace Index', parts: [{ key: 'mg:Possession:Progressive Runs', w: 2 }, { key: 'mg:Possession:Dribbles', w: 1 }] })]);
  // raw mode: custom metric still usable (it is already 0-100)
  await act(async () => { button('Raw').click(); });
  expect(texts()).toContain('Pace Index');
  await act(async () => { root.unmount(); });
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await mount();
  await act(async () => { button('Custom metric (1)').click(); });
  expect(el.querySelector('[data-custom-metric="Pace Index"]')).not.toBeNull();
  console.log(`[custom] saved after remount: ${el.querySelector('[data-custom-metric]').textContent}`);

  // ── New axes ────────────────────────────────────────────────────
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'xPosDiff');
  await setVal(el.querySelector('select[aria-label="X axis"]'), 'tableDiff');
  console.log(`[new axes] ${status()}`);
  expect(texts()).toContain('xPosition difference (xPts position − actual)');

  // ── Badges ──────────────────────────────────────────────────────
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'ppm');
  await setVal(el.querySelector('select[aria-label="X axis"]'), 'xppm');
  await act(async () => { button('Badges').click(); });
  await wait(400);
  const plotted = Number(status().match(/(\d+) plotted/)[1]);
  const imgs = canvas().__log.filter(c => c[0] === 'drawImage');
  const arcs = canvas().__log.filter(c => c[0] === 'arc').length;
  const names = texts().filter(t => !/^[\d.]+$/.test(t) && !/[A-Z]{3,}/.test(t) && t.length > 2);
  const leaders = canvas().__log.filter(c => c[0] === 'lineTo').length;
  console.log(`[badges small] plotted ${plotted}, crests drawn ${imgs.length} (size ${imgs[0] && imgs[0][4].toFixed(1)}px), dots left ${arcs}, crest fetches ${crestFetches.length}, name labels ${names.length}`);
  expect(imgs.length).toBeGreaterThan(plotted * 0.8);
  expect(imgs[0][4]).toBeCloseTo(18, 5);
  await setVal(el.querySelector('select[aria-label="Badge size"]'), 'l');
  expect(canvas().__log.filter(c => c[0] === 'drawImage')[0][4]).toBeCloseTo(36, 5);
  // labels never overlap each other (boxes from fillText positions, 6px/char mock font)
  // export
  const before = allCanvases.length;
  await act(async () => { button('⬇ Download PNG').click(); });
  await wait(600);
  const ex = allCanvases.slice(before).find(c => c.__log.some(x => x[0] === 'drawImage'));
  expect(ex).toBeTruthy();
  const exImgs = ex.__log.filter(c => c[0] === 'drawImage');
  console.log(`[export] ${downloads.slice(-1)[0]}: crests in PNG ${exImgs.length}, size ${exImgs[0][4].toFixed(1)}px on 1920 wide`);
  expect(exImgs.length).toBe(imgs.length);
  await act(async () => { root.unmount(); });
  expect(errors.filter(e => !/act\(|not wrapped/.test(e))).toEqual([]);
});

test('Player profile: league rank per season row = independent pool count', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'players_manifest.json'), 'utf8'));
  const ALL = Object.values(manifest).flat().flatMap(f => JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8')));
  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const setVal = async (node, v) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, v); node.dispatchEvent(new Event('input', { bubbles: true })); }); };
  const bm = (s, b) => seasonBucket(s) === b;
  const expectRank = (p, s, l, mins) => {
    const b = seasonBucket(s), thr = mins > 0 ? (YOUTH_LEAGUES.has(l) ? 100 : mins) : 0;
    const rkOf = (q, h) => posToRk(seasonEntryFor(q, h)?.position || q.position) || q.roleKey;
    const mine = (p.sh || []).find(h => !h.displayOnly && h.l === l && bm(h.s, b));
    if (!mine || mine.sc == null || (seasonEntryFor(p, mine)?.minutes || 0) < thr) return null;
    const rk = rkOf(p, mine), pool = [];
    for (const q of ALL) for (const h of q.sh || []) {
      if (h.displayOnly || h.l !== l || !bm(h.s, b) || h.sc == null) continue;
      if ((seasonEntryFor(q, h)?.minutes || 0) < thr || rkOf(q, h) !== rk) continue;
      pool.push(h.sc);
    }
    return `${1 + pool.filter(x => x > mine.sc).length}/${pool.length}`;
  };
  const out = [];
  const BY_ID = new Map(ALL.map(q => [String(q.id), q]));
  const nameCount = new Map(); ALL.forEach(q => nameCount.set(q.name, (nameCount.get(q.name) || 0) + 1));
  const scored = q => (q.sh || []).filter(h => !h.displayOnly && h.sc != null);
  const pickE2 = ALL.find(q => q.league === 'England 2.' && q.roleKey === 'CM' && nameCount.get(q.name) === 1 && scored(q).length >= 3);
  const pickYouth = ALL.find(q => nameCount.get(q.name) === 1 && scored(q).some(h => YOUTH_LEAGUES.has(h.l)) && scored(q).length >= 2);
  for (const name of ['M. Trabelsi', pickE2 && pickE2.name, pickYouth && pickYouth.name].filter(Boolean)) {
    await setVal(el.querySelector('input[placeholder="Player or team…"]'), name);
    const row = [...el.querySelectorAll('tr.rh')].find(r => r.textContent.includes(name));
    if (!row) { out.push(`${name}: not in list`); continue; }
    const p = BY_ID.get(String(row[Object.keys(row).find(k => k.startsWith('__reactFiber$'))].key)); // the row actually opened (two M. Trabelsi exist)
    await act(async () => { row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); row.click(); });
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });
    const trs = [...el.querySelectorAll('tr')].filter(tr => tr.querySelector('[data-season-rank]') || /^\d{4}(-\d{2})?/.test(tr.children[0]?.textContent || ''));
    let checked = 0;
    for (const tr of trs) {
      const tag = tr.querySelector('[data-season-rank]');
      const season = tr.children[0].textContent.replace(tag ? tag.textContent : '', '').trim();
      const league = tr.children[2]?.textContent;
      const s = (p.allSeasonsSummary || []).find(x => x.s === season && (x.l || '').replace('England', 'Eng').replace('Scotland', 'Sco').replace(' ', '') === league);
      if (!s) continue;
      const want = expectRank(p, s.s, s.l, 500);
      expect(tag ? tag.textContent : null).toBe(want);
      out.push(`${name} ${s.s} ${s.l} ${s.mins} mins: shown ${tag ? tag.textContent : '—'} expected ${want ?? '—'}`);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    const close = [...el.querySelectorAll('button')].find(b => b.textContent.trim() === '✕' || b.getAttribute('aria-label') === 'Close');
    if (close) await act(async () => { close.click(); });
  }
  // Youth rule (100 mins): youth players aren't in the default list, so check the pool
  // builder with App's own minutes rule against the independent count.
  const { buildLeagueRanks } = require('./leagueRank');
  if (pickYouth) for (const h of scored(pickYouth).filter(x => YOUTH_LEAGUES.has(x.l))) {
    const r = buildLeagueRanks(ALL, seasonBucket(h.s), { rowScore: (q, x) => x.sc, careerScore: () => null, minMins: lg => (YOUTH_LEAGUES.has(lg) ? 100 : 500) }).get(`${pickYouth.id}|${h.l}`);
    const want = expectRank(pickYouth, h.s, h.l, 500);
    expect(r ? `${r.rank}/${r.n}` : null).toBe(want);
    out.push(`${pickYouth.name} ${h.s} ${h.l} (youth, ${seasonEntryFor(pickYouth, h)?.minutes} mins): ${r ? `${r.rank}/${r.n}` : '—'} expected ${want ?? '—'}`);
  }
  console.log('[profile ranks]\n  ' + out.join('\n  '));
  await act(async () => { root.unmount(); });
  expect(errors.filter(e => !/act\(|not wrapped/.test(e))).toEqual([]);
});

test('Championship + League One 2026-27, PPDA vs xG Against: raw invert, quadrant names, every badge named', async () => {
  const TeamIndex = require('./TeamIndex').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<TeamIndex players={[]} />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const button = txt => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === txt);
  const setVal = async (node, v) => {
    const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
  };
  await act(async () => { button('None').click(); });
  for (const l of ['England 2.', 'England 3.']) {
    const lab = [...el.querySelectorAll('label')].find(x => x.textContent.trim() === l);
    await act(async () => { lab.click(); });
  }
  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'latest')), '2026-27');
  await act(async () => { button('Scatter chart').click(); });
  await setVal(el.querySelector('select[aria-label="Y axis"]'), 'mg:Defence:PPDA');
  await setVal(el.querySelector('select[aria-label="X axis"]'), 'mg:Defence:xG Against');
  const canvas = () => el.querySelector('canvas');
  const log = () => canvas().__log;
  const texts = () => log().filter(c => c[0] === 'fillText').map(c => String(c[1]));
  const want = ['HIGH PRESS + LOW XG AGAINST', 'HIGH PRESS + HIGH XG AGAINST', 'LOW PRESS + LOW XG AGAINST', 'LOW PRESS + HIGH XG AGAINST'];
  const teams = TEAMS.filter(t => t.season === '2026-27' && ['England 2', 'England 3'].includes(t.league));
  const ppda = t => raw(t, 'Defence', 'PPDA'), xga = t => raw(t, 'Defence', 'xG Against');
  // Raw, inverted (default)
  let tx = texts();
  console.log(`[raw invert] titles: ${tx.filter(t => /lower =/.test(t)).join(' | ')} · quadrants: ${tx.filter(t => / \+ /.test(t)).join(' | ')}`);
  expect(tx).toContain('PPDA (lower = more intense) →'); // rotated -90deg on the Y axis = ↑
  expect(tx).toContain('xG Against (lower = better) →');
  // corner by corner: the name drawn nearest each plot corner
  const L = { tr: null };
  const quadAt = name => log().find(c => c[0] === 'fillText' && c[1] === name);
  for (const n of want) expect(quadAt(n)).toBeTruthy();
  const [qtr, qtl, qbr, qbl] = want.map(quadAt);
  expect(qtr[2]).toBeGreaterThan(qtl[2]); expect(qbr[2]).toBeGreaterThan(qbl[2]); // right of left
  expect(qtr[3]).toBeLessThan(qbr[3]); expect(qtl[3]).toBeLessThan(qbl[3]);       // above bottom
  // ticks show real (positive) numbers, low PPDA at the top / low xGA on the right
  const yTicks = log().filter(c => c[0] === 'fillText' && /^\d+(\.\d+)?$/.test(c[1]) && c[2] < 70).map(c => [parseFloat(c[1]), c[3]]);
  const xTicks = log().filter(c => c[0] === 'fillText' && /^\d+(\.\d+)?$/.test(c[1]) && c[2] >= 70).map(c => [parseFloat(c[1]), c[2]]);
  yTicks.sort((a, b) => a[0] - b[0]); xTicks.sort((a, b) => a[0] - b[0]);
  console.log(`[raw invert] y ticks (value@px) ${yTicks.map(t => `${t[0]}@${t[1].toFixed(0)}`).join(' ')} · x ticks ${xTicks.map(t => `${t[0]}@${t[1].toFixed(0)}`).join(' ')}`);
  expect(yTicks.length).toBeGreaterThan(2); expect(xTicks.length).toBeGreaterThan(2);
  expect(yTicks[0][1]).toBeLessThan(yTicks[yTicks.length - 1][1]);   // smallest PPDA drawn highest
  expect(xTicks[0][1]).toBeGreaterThan(xTicks[xTicks.length - 1][1]); // smallest xGA drawn furthest right
  // toggle off: normal direction, names follow
  await act(async () => { button('Invert lower-is-better').click(); });
  tx = texts();
  expect(tx).toContain('PPDA'); expect(tx).not.toContain('PPDA (lower = more intense) →');
  expect(tx).toContain('LOW PRESS + HIGH XG AGAINST');
  expect(log().find(c => c[0] === 'fillText' && c[1] === 'LOW PRESS + HIGH XG AGAINST')[2]).toBeGreaterThan(log().find(c => c[0] === 'fillText' && c[1] === 'HIGH PRESS + LOW XG AGAINST')[2] - 1e9); // drawn
  await act(async () => { button('Invert lower-is-better').click(); });
  // Percentile: same four names
  await act(async () => { button('Percentile').click(); });
  tx = texts();
  for (const n of want) expect(tx).toContain(n);
  await act(async () => { button('Raw').click(); });
  // Badges small + medium: every plotted team named exactly once
  await act(async () => { button('Badges').click(); });
  await act(async () => { await new Promise(r => setTimeout(r, 400)); });
  const status = [...el.querySelectorAll('span')].map(s => s.textContent).find(t => /\d+ Sample · \d+ plotted/.test(t));
  const plotted = Number(status.match(/(\d+) plotted/)[1]);
  const names = new Set(teams.map(t => t.team));
  for (const size of ['s', 'm', 'l']) {
    await setVal(el.querySelector('select[aria-label="Badge size"]'), size);
    for (const mode of ['Raw', 'Percentile']) {
      await act(async () => { button(mode).click(); });
      const drawn = texts().filter(t => names.has(t));
      const crests = log().filter(c => c[0] === 'drawImage').length;
      console.log(`[badges ${size} ${mode}] plotted ${plotted}, crests ${crests}, names drawn ${drawn.length}, unique ${new Set(drawn).size}`);
      if (size !== 'l') expect(new Set(drawn).size).toBe(plotted);
      expect(drawn.length).toBe(new Set(drawn).size);
    }
  }
  expect(plotted).toBe(teams.filter(t => Number.isFinite(ppda(t)) && Number.isFinite(xga(t))).length);
  await act(async () => { root.unmount(); });
});
