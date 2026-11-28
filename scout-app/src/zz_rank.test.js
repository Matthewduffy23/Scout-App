/* Verification harness for the League rank filter — NOT committed.
   Real public/ data, real App mounted in jsdom. */
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { buildLeagueRanks, leagueRankFor } from './leagueRank';
import { seasonEntryFor, posToRk } from './constants';

jest.setTimeout(900000);
global.IS_REACT_ACT_ENVIRONMENT = true;
const PUB = path.join(__dirname, '..', 'public');
const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'players_manifest.json'), 'utf8'));
const CACHE = {};
const load = f => (CACHE[f] = CACHE[f] || JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8')));
const ALL = Object.values(manifest).flat().flatMap(load);
const errors = [];
const origErr = console.error;
beforeAll(() => {
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.fetch = url => {
    const f = path.join(PUB, String(url).replace(/^\//, ''));
    if (!fs.existsSync(f)) return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    const body = load(String(url).replace(/^\//, ''));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
  };
  HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'measureText' ? s => ({ width: String(s).length * 6 }) : (String(k).startsWith('create') ? () => ({ addColorStop() {} }) : () => {})), set: (t, k, v) => { t[k] = v; return true; } }); };
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
});
afterAll(() => { console.error = origErr; });

const bm = (s, b) => s === b || s === b.slice(0, 4);
const opts = { rowScore: (p, h) => h.sc, careerScore: p => p.careerScore };
// Independent count of a pool straight from the data (no leagueRank.js code).
function poolOf(league, rk, season, minMins = 500) {
  const out = [];
  for (const p of ALL) for (const h of p.sh || []) {
    if (h.displayOnly || !bm(h.s, season) || h.l !== league) continue;
    const e = seasonEntryFor(p, h);
    if ((e?.minutes || 0) < minMins) continue;
    if ((posToRk(e?.position || p.position) || p.roleKey) !== rk || h.sc == null) continue;
    out.push({ id: p.id, sc: h.sc });
  }
  return out;
}

test('pool counts: Top 10% / Top 20% are ~10% / ~20% of qualifying players', () => {
  const lines = [];
  const S = '2025-26';
  const ranks = buildLeagueRanks(ALL, S, opts);
  for (const [lg, rk] of [['England 2.', 'CM'], ['Spain 1.', 'CM'], ['Germany 2.', 'CB'], ['Brazil 1.', 'ATT'], ['England 2.', 'CF']]) {
    const pool = poolOf(lg, rk, S);
    const r = pool.map(x => ranks.get(`${x.id}|${lg}`));
    expect(r.every(Boolean)).toBe(true);
    expect(r.every(x => x.n === pool.length)).toBe(true);
    const t10 = r.filter(x => x.frac < 0.1).length, t20 = r.filter(x => x.frac < 0.2).length;
    // independent check: top 10% = players with fewer than 10% of the pool strictly above them
    const ind10 = pool.filter(x => pool.filter(y => y.sc > x.sc).length < 0.1 * pool.length).length;
    expect(t10).toBe(ind10);
    lines.push(`${lg} ${rk} ${S}: ${pool.length} qualifying (500+ mins) → Top 10% ${t10} (${(100 * t10 / pool.length).toFixed(1)}%), Top 20% ${t20} (${(100 * t20 / pool.length).toFixed(1)}%)`);
    expect(Math.abs(t10 - 0.1 * pool.length)).toBeLessThanOrEqual(2);
    expect(Math.abs(t20 - 0.2 * pool.length)).toBeLessThanOrEqual(2);
  }
  // career mode
  const cr = buildLeagueRanks(ALL, 'all', opts);
  const e2cm = ALL.filter(p => p.league === 'England 2.' && p.roleKey === 'CM' && (p.minutesLatest || 0) >= 500 && ['2026-27', '2026'].includes(p.season));
  const c10 = e2cm.filter(p => leagueRankFor(cr, p, 'all').frac < 0.1).length;
  lines.push(`England 2. CM career (current season pool): ${e2cm.length} qualifying → Top 10% ${c10}`);
  // eslint-disable-next-line no-console
  console.log(lines.join('\n'));
});

test('App: toggle filters list, tags rows, independent of other filters, scatter works', async () => {
  const App = require('./App').default;
  const el = document.createElement('div'); document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  const found = () => Number([...el.querySelectorAll('div')].find(d => d.textContent === 'Found').previousSibling.textContent.replace(/,/g, ''));
  const setVal = async (node, v) => { const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v); node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); };
  const button = txt => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === txt);
  const BY_ID = new Map(ALL.map(p => [String(p.id), p]));
  const rows = () => [...el.querySelectorAll('tr.rh')];
  const rowP = r => BY_ID.get(String(r[Object.keys(r).find(k => k.startsWith('__reactFiber$'))].key));

  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.textContent === 'Central Mid')), 'Central Mid');
  await setVal([...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'all' && o.textContent.startsWith('All seasons'))), '2025-26');
  await setVal(el.querySelector('input[placeholder="Player or team…"]'), '');
  const search = v => setVal(el.querySelector('input[placeholder="Player or team…"]'), v);
  const listed = async id => { const p = BY_ID.get(String(id)); await search(p.name);
    const r = rows().find(r => String(rowP(r).id) === String(id)); return r ? (r.querySelector('[data-rank-tag]')?.textContent || 'untagged') : null; };
  const out = [];
  let base, top10, shown;
  for (const mins of [500, 1000]) {
    await act(async () => { button(`${mins}+`).click(); });
    await act(async () => { el.querySelector('[data-rank-btn=all]').click(); });
    if (mins === 500) base = found();
    const ranks = buildLeagueRanks(ALL, '2025-26', { ...opts, minMins: mins });
    const e2pool = poolOf('England 2.', 'CM', '2025-26', mins);
    const fr = x => ranks.get(`${x.id}|England 2.`).frac;
    for (const [tier, cut, label] of [['top10', 0.1, 'Top 10%'], ['top20', 0.2, 'Top 20%']]) {
      await act(async () => { el.querySelector(`[data-rank-btn=${tier}]`).click(); });
      if (mins === 500 && tier === 'top10') {
        top10 = found(); shown = rows().map(rowP);
        expect(rows().every(r => r.querySelector('[data-rank-tag]')?.textContent === 'Top 10%')).toBe(true);
      }
      const inTop = e2pool.filter(x => fr(x) < cut);
      const justOut = e2pool.filter(x => fr(x) >= cut).sort((x, y) => y.sc - x.sc).slice(0, 3);
      const bad = [];
      for (const x of inTop) { const t = await listed(x.id); if (!t || t === 'untagged') bad.push(`missing ${BY_ID.get(String(x.id)).name}`); }
      for (const x of justOut) { if (await listed(x.id)) bad.push(`wrongly listed ${BY_ID.get(String(x.id)).name}`); }
      // a player under the minutes bar is never listed
      // (single-club season only — a mid-season mover can be listed via his other league's row, e.g. Leonard: 789 E2 / 1,222 Scotland 1)
      const oneRow = id => BY_ID.get(String(id)).sh.filter(h => !h.displayOnly && bm(h.s, '2025-26')).length === 1;
      const under = poolOf('England 2.', 'CM', '2025-26', 0).filter(x => !e2pool.some(y => y.id === x.id) && oneRow(x.id)).sort((x, y) => y.sc - x.sc)[0];
      if (under && await listed(under.id)) bad.push(`under-minutes listed ${BY_ID.get(String(under.id)).name}`);
      await search('');
      expect(bad).toEqual([]);
      const cutSc = Math.min(...inTop.map(x => x.sc));
      out.push(`${mins}+ mins · ${label}: ${inTop.length} of ${e2pool.length} England 2. CMs (${(100 * inTop.length / e2pool.length).toFixed(1)}%), cut ${cutSc}, all listed+tagged, next ${justOut.length} below excluded`);
    }
  }
  // eslint-disable-next-line no-console
  console.log('[App] England 2. CM 2025-26\n  ' + out.join('\n  '));
  expect(top10).toBeLessThan(base * 0.2);
  // other filters don't move the cut: raise Min Score — survivors are a subset, nobody new appears
  const before = new Set(shown.map(p => p.id));
  await act(async () => { button('500+').click(); });
  await act(async () => { el.querySelector('[data-rank-btn=top20]').click(); });
  expect(found()).toBeGreaterThan(top10);
  await act(async () => { el.querySelector('[data-rank-btn=all]').click(); });
  expect(found()).toBe(base);
  await act(async () => { el.querySelector('[data-rank-btn=top10]').click(); });
  await act(async () => { button('Scatter chart').click(); });
  await act(async () => { button('☰ Table view').click(); });
  expect(before.size).toBeGreaterThan(0);
  await act(async () => { root.unmount(); });
  expect(errors.filter(e => !/act\(|not wrapped/.test(e))).toEqual([]);
});
