/* UI-mount checks for: PlayerSimilarCalc's Career toggle + Edit weights panel,
   TeamSimilarCalc's Edit weights panel + UK/EFL presets, and the new CoachProfile
   season click-through. Real public data, real components mounted in jsdom.
   (Not part of the app's committed tests.) */
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
jest.mock('html-to-image', () => ({ toPng: jest.fn(async () => 'data:image/png;base64,') }));
import PlayerSimilarCalc from './PlayerSimilarCalc';
import TeamSimilarCalc from './TeamSimilarCalc';
import CoachProfileModal from './CoachProfile';
import { defaultFromRow, playerSeasonRows } from './playerSimilarity';

jest.setTimeout(300000);
global.IS_REACT_ACT_ENVIRONMENT = true;

const PUB = path.join(__dirname, '..', 'public');
const man = JSON.parse(fs.readFileSync(path.join(PUB, 'players_manifest.json'), 'utf8'));
const files = Object.values(man).flat().filter(f => typeof f === 'string' && f.endsWith('.json'));
const all = [];
for (const f of files) all.push(...JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8')));
const ALLT = JSON.parse(fs.readFileSync(path.join(PUB, 'teams_final.json'), 'utf8'));

const errors = [];
const origErr = console.error;
beforeAll(() => {
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.fetch = () => Promise.resolve({ ok: false, blob: () => Promise.resolve(new Blob()) });
  HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : (k.startsWith && k.startsWith('create') ? () => ({ addColorStop() {} }) : () => {})), set: (t, k, v) => { t[k] = v; return true; } }); };
  HTMLAnchorElement.prototype.click = function () {};
  const store = {};
  global.localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; },
  };
});
afterAll(() => { console.error = origErr; });
afterEach(() => { errors.length = 0; try { localStorage.clear(); } catch {} });

test('PlayerSimilarCalc: Career toggle switches the header and pool, Edit weights persists', async () => {
  const p = all.find(pl => playerSeasonRows(pl).filter(r => r.minutes >= 1500).length >= 2);
  expect(p).toBeTruthy();
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div);
  await act(async () => { root.render(<PlayerSimilarCalc player={p} players={all} onOpenPlayer={() => {}} />); });

  const hdr = () => div.querySelector('[data-testid="player-similar-header"]').textContent;
  expect(hdr()).toContain('Players most similar to');
  expect(hdr()).not.toContain('Career profiles');

  const careerBtn = [...div.querySelectorAll('button[data-compare-basis]')].find(b => b.dataset.compareBasis === 'career');
  expect(careerBtn).toBeTruthy();
  await act(async () => { careerBtn.click(); });
  expect(hdr()).toContain('Career profiles most similar to');
  expect(div.querySelectorAll('[data-testid="player-similar-row"]').length).toBeGreaterThan(0);

  // back to season mode
  const seasonBtn = [...div.querySelectorAll('button[data-compare-basis]')].find(b => b.dataset.compareBasis === 'season');
  await act(async () => { seasonBtn.click(); });
  expect(hdr()).not.toContain('Career profiles');

  // Edit weights: open, change the first metric, confirm it persists to localStorage
  const weightsBtn = [...div.querySelectorAll('button')].find(b => b.textContent.includes('Edit weights'));
  await act(async () => { weightsBtn.click(); });
  const firstWeightInput = div.querySelector('input[aria-label^="Weight:"]');
  expect(firstWeightInput).toBeTruthy();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(firstWeightInput, '3');
    firstWeightInput.dispatchEvent(new Event('input', { bubbles: true }));
    firstWeightInput.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const saved = JSON.parse(localStorage.getItem('scout_player_sim_weights'));
  expect(saved).toBeTruthy();
  const rk = Object.keys(saved)[0];
  expect(Object.values(saved[rk])).toContain(3);
  expect([...div.querySelectorAll('button')].some(b => b.textContent.includes('Edit weights •'))).toBe(true);
  expect(div.textContent).toContain('custom weights');

  const resetBtn = [...div.querySelectorAll('button')].find(b => b.textContent === 'Reset to default');
  await act(async () => { resetBtn.click(); });
  expect(JSON.parse(localStorage.getItem('scout_player_sim_weights'))).toEqual({});

  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});

test('TeamSimilarCalc: UK preset narrows the Leagues filter, Edit weights persists', async () => {
  const subject = ALLT.find(t => t.season === '2025-26' && /England 2/.test(t.league)) || ALLT[0];
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div);
  await act(async () => {
    root.render(<TeamSimilarCalc subject={subject} allTeams={ALLT} getCrest={() => ''} onOpenTeam={() => {}} />);
  });
  const ukBtn = [...div.querySelectorAll('button')].find(b => b.textContent === 'UK');
  expect(ukBtn).toBeTruthy();
  await act(async () => { ukBtn.click(); });
  expect(div.textContent).toMatch(/\d+ selected/);

  const weightsBtn = [...div.querySelectorAll('button')].find(b => b.textContent.includes('Edit weights'));
  await act(async () => { weightsBtn.click(); });
  const firstWeightInput = div.querySelector('input[aria-label^="Weight:"]');
  expect(firstWeightInput).toBeTruthy();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(firstWeightInput, '0');
    firstWeightInput.dispatchEvent(new Event('input', { bubbles: true }));
    firstWeightInput.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const saved = JSON.parse(localStorage.getItem('scout_team_sim_weights'));
  expect(Object.values(saved)).toContain(0);
  expect(div.textContent).toContain('custom weights');

  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});

test('CoachProfile: lists tenure seasons, clicking one opens that season\'s TeamCard', async () => {
  const rows = ALLT.filter(t => t.matches >= 8).slice(0, 2);
  expect(rows.length).toBe(2);
  const coach = { id: 'c1', name: 'Test Coach', nationality: 'England', dob: '1975-01-01', tenures: rows.map(r => ({ team: r.team, league: r.league, season: r.season })) };
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div);
  await act(async () => {
    root.render(<CoachProfileModal coach={coach} tenureRows={rows} teams={ALLT} onClose={() => {}} />);
  });
  expect(div.textContent).toContain('Test Coach');
  expect(div.textContent).toContain(rows[0].team);
  expect(div.textContent).toContain(rows[1].team);
  expect(div.querySelector('[data-testid="similar-calc"]')).toBeFalsy(); // no TeamCard open yet

  const seasonBtn = [...div.querySelectorAll('button')].find(b => b.textContent.includes(rows[0].team));
  await act(async () => { seasonBtn.click(); });
  // TeamCard rendered for that season (its own Similar Teams calculator mounts inside it)
  expect(div.querySelector('[data-testid="similar-calc"]')).toBeTruthy();
  expect(div.textContent).toContain(rows[0].league);

  await act(async () => { root.unmount(); });
  expect(errors).toEqual([]);
});
