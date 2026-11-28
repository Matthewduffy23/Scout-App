/* Verification harness for the Similar Teams calculator — NOT committed.
   Real public/teams_final.json, real TeamCard mounted in jsdom. */
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
const pngCalls = [];
jest.mock('html-to-image', () => ({ toPng: jest.fn() }));
import TeamCard from './TeamCard';
import { findSimilarTeams, prepareTeamSim, leagueStrength } from './teamSimilarity';
import { computeSimilarTeams } from './TeamReport';

jest.setTimeout(300000);
global.IS_REACT_ACT_ENVIRONMENT = true;
const ALL = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'teams_final.json'), 'utf8'));
const errors = [];
const origErr = console.error;
const downloads = [];
beforeAll(() => {
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.fetch = () => Promise.resolve({ ok: false, blob: () => Promise.resolve(new Blob()) });
  HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : (k.startsWith && k.startsWith('create') ? () => ({ addColorStop() {} }) : () => {})), set: (t, k, v) => { t[k] = v; return true; } }); };
  HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
});
afterAll(() => { console.error = origErr; });

const swansea = ALL.find(t => t.team === 'Swansea City' && t.season === '2025-26');
const champLevel = { lsMin: Math.floor(leagueStrength('England 2') - 8), lsMax: Math.ceil(leagueStrength('England 2') + 8) };

test('Swansea 2025-26 top 10, all seasons, Championship level', () => {
  const t0 = performance.now(); prepareTeamSim(ALL); const prep = performance.now() - t0;
  const r = findSimilarTeams(swansea, ALL, { ...champLevel, n: 10 });
  const r2 = findSimilarTeams(swansea, ALL, { ...champLevel, n: 10 });
  const lines = r.results.map((x, i) => `${i + 1}. ${x.t.team} · ${x.t.season} · ${x.t.league} · ${x.sim}% · [${(x.t.attributes || []).join(', ')}] | ≈ ${x.why.closest.map(m => m.label).join(', ')} | ≠ ${x.why.furthest.map(m => m.label).join(', ')}`);
  const pm = swansea.metricGroups.Possession.find(m => m[0] === 'Possession');
  const pp = swansea.metricGroups.Defence.find(m => m[0] === 'PPDA');
  // eslint-disable-next-line no-console
  console.log(`LS range ${champLevel.lsMin}-${champLevel.lsMax}; Swansea poss ${pm[2]} (${pm[1]}p) PPDA ${pp[2]} (${pp[1]}p) attrs ${swansea.attributes}\nprepare ${prep.toFixed(0)}ms, query ${r.ms.toFixed(1)}ms, repeat ${r2.ms.toFixed(1)}ms, pool ${r.poolSize}\n` + lines.join('\n') + '\n' +
    r.results.map(x => { const g = x.t.metricGroups; return `${x.t.team} ${x.t.season}: poss ${g.Possession.find(m => m[0] === 'Possession')[2]} PPDA ${g.Defence.find(m => m[0] === 'PPDA')[2]}`; }).join('\n'));
  expect(r.results).toHaveLength(10);
  expect(r.results.every(x => x.t.team !== 'Swansea City')).toBe(true);
  expect(new Set(r.results.map(x => x.t.team)).size).toBe(10);
  expect(r.results.every(x => x.t.matches >= 8)).toBe(true);
  expect(r.results.every(x => leagueStrength(x.t.league) >= champLevel.lsMin && leagueStrength(x.t.league) <= champLevel.lsMax)).toBe(true);
  expect(r2.ms).toBeLessThan(100);
});

test('same-season, no exclusions == existing per-season port (computeSimilarTeams)', () => {
  for (const subj of [swansea, ALL.find(t => t.team === 'Arsenal' && t.season === '2025-26'), ALL.find(t => t.season === '2025' && t.league === 'Brazil 1')]) {
    const a = computeSimilarTeams(subj, ALL, 10);
    const b = findSimilarTeams(subj, ALL, { seasons: new Set([subj.season]), minMatches: 0, n: 10, onePerClub: false }).results;
    // same set + same scores; order may differ only within exact ties
    expect(b.map(x => `${x.t.team}|${x.sim}`).sort()).toEqual(a.map(x => `${x.team}|${x.__sim}`).sort());
    expect(b.map(x => x.sim)).toEqual(a.map(x => x.__sim));
  }
});

test('filters: seasons, bands, exclude current, same club', () => {
  const r = findSimilarTeams(swansea, ALL, { seasons: new Set(['2022-23', '2023']), n: 25 });
  expect(r.results.every(x => ['2022-23', '2023'].includes(x.t.season))).toBe(true);
  const c = findSimilarTeams(swansea, ALL, { excludeCurrent: true, n: 25 });
  expect(c.results.some(x => ['2026-27', '2026'].includes(x.t.season))).toBe(false);
  const s = findSimilarTeams(swansea, ALL, { excludeSameClub: false, onePerClub: false, n: 25, lsMin: 70, lsMax: 80 });
  expect(s.results.some(x => x.t.team === 'Swansea City')).toBe(true);
  const b = findSimilarTeams(swansea, ALL, { bands: new Set([1]), n: 25 });
  expect(b.results.length).toBe(25);
});

test('mounts in TeamCard, filters drive, row opens profile, PNG exports', async () => {
  require('html-to-image').toPng.mockImplementation(async node => { pngCalls.push(node.outerHTML); return 'data:image/png;base64,'; });
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div);
  const opened = [];
  await act(async () => {
    root.render(<TeamCard team={swansea} allTeamSeasons={ALL.filter(t => t.team === 'Swansea City')} allTeams={ALL} onOpenTeam={t => opened.push(t)} onClose={() => {}} />);
  });
  const calc = div.querySelector('[data-testid="similar-calc"]');
  expect(calc).toBeTruthy();
  expect(div.querySelectorAll('[data-testid="similar-row"]').length).toBe(10);
  // seasons tick boxes include calendar years
  expect(calc.textContent).toContain('2026-27');
  expect(calc.textContent).toContain('2022');
  const btn = [...calc.querySelectorAll('button')].find(b => b.textContent === 'Same level ±8');
  await act(async () => { btn.click(); });
  const sel = calc.querySelector('select[aria-label="Number of results"]');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, '5'); sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(div.querySelectorAll('[data-testid="similar-row"]').length).toBe(5);
  const why = div.querySelector('[data-testid="similar-row"] button[aria-label="Why similar"]');
  await act(async () => { why.click(); });
  expect(div.querySelector('[data-testid="similar-row"]').textContent).toContain('vs');
  await act(async () => { div.querySelector('[data-testid="similar-row"] > div').click(); });
  expect(opened).toHaveLength(1);
  const dl = [...calc.querySelectorAll('button')].find(b => b.textContent.includes('Download PNG'));
  await act(async () => { dl.click(); });
  await act(async () => { await new Promise(r => setTimeout(r, 1500)); });
  expect(pngCalls.length).toBe(2); // warm-up pass + real pass
  expect(pngCalls[0]).toContain('Teams most similar to');
  expect(downloads[0]).toBe('similar_teams_Swansea_City_2025_26.png');
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});

test('Compare from season: defaults to last completed season, switchable', async () => {
  const sw2627 = ALL.find(t => t.team === 'Swansea City' && t.season === '2026-27');
  const cal = ALL.find(t => t.team === 'Corinthians' && t.season === '2026');
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div);
  await act(async () => { root.render(<TeamCard team={sw2627} allTeamSeasons={ALL.filter(t => t.team === 'Swansea City')} allTeams={ALL} onClose={() => {}} />); });
  const hdr = () => div.querySelector('[data-testid="similar-header"]').textContent;
  expect(hdr()).toContain('Teams most similar to Swansea City 2025-26');
  const sel = div.querySelector('select[aria-label="Compare from season"]');
  expect([...sel.options].map(o => o.textContent)).toEqual(['2026-27 · England 2 (in progress)', '2025-26 · England 2', '2024-25 · England 2', '2023-24 · England 2', '2022-23 · England 2', '2021-22 · England 2']);
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, [...sel.options][3].value); sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(hdr()).toContain('Teams most similar to Swansea City 2023-24');
  const first = div.querySelector('[data-testid="similar-row"]').textContent;
  const exp = findSimilarTeams(ALL.find(t => t.team === 'Swansea City' && t.season === '2023-24'), ALL, {}).results[0].t.team;
  expect(first).toContain(exp);
  await act(async () => { root.render(<TeamCard team={cal} allTeamSeasons={ALL.filter(t => t.team === 'Corinthians' && /Brazil/.test(t.league))} allTeams={ALL} onClose={() => {}} />); });
  expect(hdr()).toContain('Teams most similar to Corinthians 2025');
  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});
