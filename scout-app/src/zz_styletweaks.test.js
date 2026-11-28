/* Temporary verification harness for the style-filter-tweaks branch — NOT committed.
   Covers: (1) sidebar Style filter — no 2-row cap + rounding matches the hexagon/
   Profile display; (2) Career blend vs This season toggle — one source of truth
   (styleRolesFor) feeding the QuickCard hexagon, the Profile Style Scores panel and
   the sidebar filter; (3) QuickCard foot-label gap markup. Real production data from
   public/*.json throughout. */
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { styleRolesFor, styleScoreDisplay, seasonDetailFor } from './constants';
import { buildQuickCardElement, quickCardSeason } from './QuickCard';

jest.mock('html-to-image', () => ({ toPng: jest.fn(async () => 'data:image/png;base64,') }));
jest.setTimeout(900000);

const PUB = path.join(__dirname, '..', 'public');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8'));
const CM1 = readJson('players_cm_1.json');
const ATT1 = readJson('players_att_1.json');
const GK = readJson('players_gk.json');
const CB1 = readJson('players_cb_1.json');
const FB1 = readJson('players_fb_1.json');
const CF1 = readJson('players_cf_1.json');

const KHOUIDSSI = CM1.find(p => p.name === 'A. Khouidssi') || ATT1.find(p => p.name === 'A. Khouidssi');
const REIXON = ATT1.find(p => p.name === 'Reixon Saya');

global.IS_REACT_ACT_ENVIRONMENT = true;
const errors = [];
const origErr = console.error;
beforeAll(() => {
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.fetch = url => {
    const f = path.join(PUB, String(url).replace(/^\//, ''));
    if (!fs.existsSync(f)) return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(fs.readFileSync(f, 'utf8'))) });
  };
});
afterAll(() => { console.error = origErr; });
afterEach(() => { errors.length = 0; });

const mount = (el) => {
  const div = document.createElement('div');
  document.body.appendChild(div);
  const root = createRoot(div);
  act(() => { root.render(el); });
  return { div, root };
};

test('fixture sanity: A. Khouidssi Sustainer=55 (rounds to 6), Reixon Saya has one qualifying season', () => {
  expect(KHOUIDSSI).toBeTruthy();
  const qc = KHOUIDSSI.qcRoleCareerScores || KHOUIDSSI.qcLatestRoles;
  expect(qc.Sustainer).toBe(55);
  expect(REIXON).toBeTruthy();
  expect(Object.keys(REIXON.seasonsDetail)).toEqual(['2026']);
});

// ── 1. Rounding: filter must match what the hexagon/Profile SHOW, not the raw value ──
test('styleScoreDisplay: 55 raw (5.5) rounds to 6 — matches the hexagon fill count', () => {
  expect(styleScoreDisplay(55)).toBe(6);
  expect(styleScoreDisplay(54)).toBe(5);
  expect(styleScoreDisplay(65)).toBe(7);
});

test('Controller >= 6 on real CM data: rounded-display logic widens the raw-value logic, never narrows it, and every kept player really does show >= 6', () => {
  const pool = CM1.filter(p => { const qc = p.qcRoleCareerScores || p.qcLatestRoles; return qc && qc.Controller != null; });
  const oldRaw = pool.filter(p => { const qc = p.qcRoleCareerScores || p.qcLatestRoles; return (qc.Controller / 10) >= 6; });
  const newDisplay = pool.filter(p => { const qc = p.qcRoleCareerScores || p.qcLatestRoles; return styleScoreDisplay(qc.Controller) >= 6; });
  const newlyIncluded = newDisplay.filter(p => !oldRaw.includes(p));
  console.log(`[Controller>=6, players_cm_1.json only] pool=${pool.length} old(raw>=6)=${oldRaw.length} new(shows>=6)=${newDisplay.length} newlyIncluded=${newlyIncluded.length}`);
  expect(newDisplay.length).toBeGreaterThan(oldRaw.length);
  expect(oldRaw.every(p => newDisplay.includes(p))).toBe(true); // nothing the old logic kept is ever dropped
  expect(newlyIncluded.every(p => { const qc = p.qcRoleCareerScores || p.qcLatestRoles; return qc.Controller / 10 >= 5.5 && qc.Controller / 10 < 6; })).toBe(true);
  expect(newDisplay.every(p => styleScoreDisplay((p.qcRoleCareerScores || p.qcLatestRoles).Controller) >= 6)).toBe(true);
});

// ── 2. styleRolesFor: single source of truth for career vs per-season scores ──
test('styleRolesFor: career mode reads qcRoleCareerScores; season mode reads that season\'s own qcRoles and differs from career', () => {
  const career = styleRolesFor(REIXON, 'career', 'all', null);
  expect(career).toEqual(REIXON.qcRoleCareerScores);
  const season = styleRolesFor(REIXON, 'season', 'all', null);
  const sd = seasonDetailFor(REIXON, 'all', null);
  expect(season).toEqual(sd.qcRoles);
  expect(season['Wide Playmaker']).not.toBe(career['Wide Playmaker']); // proves the toggle actually changes the source
});

test('styleRolesFor: season mode returns null (not a silent career fallback) when the player has no row for that season', () => {
  expect(styleRolesFor(REIXON, 'season', '2018-19', null)).toBeNull();
  expect(styleRolesFor(REIXON, 'career', '2018-19', null)).toEqual(REIXON.qcRoleCareerScores); // career is season-independent
});

// ── 3. QuickCard hexagon: manual.styleScoreMode wiring + "Style: <season>" note ──
test('buildQuickCardElement: styleScoreMode "season" shows that card\'s resolved season\'s qcRoles + a "Style: <season>" note; default "career" shows the blend with no note', () => {
  const { chosenSeasonKey, sd } = quickCardSeason(REIXON, {});
  expect(sd.qcRoles).toBeTruthy();
  const elCareer = buildQuickCardElement(REIXON, [REIXON], {});
  expect(elCareer.innerHTML).not.toContain('Style: ');
  // career-mode hexagon lists the top career role by name
  const topCareerRole = Object.entries(REIXON.qcRoleCareerScores).sort((a, b) => b[1] - a[1])[0][0];
  expect(elCareer.innerHTML).toContain(topCareerRole);

  const elSeason = buildQuickCardElement(REIXON, [REIXON], { styleScoreMode: 'season' });
  expect(elSeason.innerHTML).toContain(`Style: ${chosenSeasonKey}`);
  const topSeasonRole = Object.entries(sd.qcRoles).sort((a, b) => b[1] - a[1])[0][0];
  expect(elSeason.innerHTML).toContain(topSeasonRole);
  document.body.removeChild(elCareer);
  document.body.removeChild(elSeason);
});

test('buildQuickCardElement: styleScoreMode "season" with a real but display-only season (no qcRoles) shows "— (no data this season)", not a silent revert to career', () => {
  const LOHAKE = CM1.find(p => p.name === 'A. Lohake');
  expect(LOHAKE).toBeTruthy();
  const displayOnlyRow = LOHAKE.seasonsDetailAll.find(r => r.season === '2026' && r.league === 'Sweden 3.');
  expect(Object.keys(displayOnlyRow.qcRoles || {}).length).toBe(0); // confirms the fixture really has no qc data that season
  const el = buildQuickCardElement(LOHAKE, [LOHAKE], { styleScoreMode: 'season', seasonOverride: '2026||Sweden 3.' });
  expect(el.innerHTML).toContain('Style: — (no data this season)');
  document.body.removeChild(el);
});

// ── 4. PlayerCard Profile tab: same toggle, wired independently, proven to source
//      from the player's own currently-selected season tab rather than career ──
test('PlayerCard: Style Scores panel renders a different value under "season" mode than under "career" mode for the same player', async () => {
  const PlayerCard = require('./PlayerCard').default;
  const { div: divCareer } = mount(<PlayerCard player={REIXON} players={[REIXON]} onClose={() => {}} styleScoreMode="career" />);
  const { div: divSeason } = mount(<PlayerCard player={REIXON} players={[REIXON]} onClose={() => {}} styleScoreMode="season" />);
  const textOf = (div) => [...div.querySelectorAll('div')].find(d => d.textContent.includes('Wide Playmaker'))?.parentElement?.textContent || '';
  const careerText = textOf(divCareer);
  const seasonText = textOf(divSeason);
  console.log('[profile career]', careerText, '[profile season]', seasonText);
  expect(careerText).toBeTruthy();
  expect(seasonText).toBeTruthy();
  expect(seasonText).not.toBe(careerText);
  expect(errors).toEqual([]);
});

// ── 5. QuickCard foot-label gap: one fixed small margin, flex-flowed after the
//      position text (never an absolute x position) — across every position group
//      plus a long label. Pixel measurement on the real exported PNG happens
//      separately in a browser against the deployed preview, per the task's
//      "verify on the exported PNG" requirement — this just locks the markup. ──
test('QuickCard: foot label sits a single fixed 14px margin after the position text, for every position group + a long label', () => {
  const FIXTURES = [
    ['GK', GK.find(p => p.name === 'N. Bezmalinovic')],
    ['CB', CB1.find(p => p.name === 'O. Ononifieme')],
    ['FB', FB1.find(p => p.name === 'G. Dragona')],
    ['CM', CM1.find(p => p.name === 'M. Longhi')],
    ['ATT', ATT1.find(p => p.name === 'I. Sawaneh')],
    ['CF', CF1.find(p => p.name === 'D. Grasso')],
    ['CM long label (Defensive Midfielder)', CM1.find(p => p.name === 'B. Bakary Diawara')],
  ];
  for (const [label, p] of FIXTURES) {
    expect(p).toBeTruthy();
    const el = buildQuickCardElement(p, [p], {});
    const m = el.innerHTML.match(/<span style="font-size:26\.6px;font-weight:600;color:#fff;white-space:nowrap;">([^<]*)<\/span>\s*(<span style="font-size:21\.3px;color:#c0c0c0;white-space:nowrap;margin-left:14px;">([^<]*)<\/span>)?/);
    expect(m).toBeTruthy();
    console.log(`[foot gap markup] ${label}: pos="${m[1]}" foot="${m[3] || ''}" (${m[2] ? 'margin-left:14px present' : 'no foot span — no foot data'})`);
    expect(!!m[2]).toBe(!!(p.foot && p.foot !== 'unknown' && p.foot !== 'nan'));
    document.body.removeChild(el);
  }
});

// ── 6. App: no 2-row cap on the sidebar Style filter + the mode toggle is present ──
test('App: sidebar Style filter accepts more than 2 rows, and the Career blend / This season toggle renders', async () => {
  const App = require('./App').default;
  const { div: el } = mount(<App />);
  for (let i = 0; i < 80 && !el.textContent.includes('Found'); i++) await act(async () => { await new Promise(r => setTimeout(r, 200)); });
  expect(el.textContent).toContain('Found');

  // The Style filter (like "Filter by Role") only renders once a specific position
  // group is selected — 'All' has no single QC_ROLES set to offer.
  const setVal = async (node, v) => {
    const proto = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, v);
      node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  };
  const posSelect = [...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'Central Mid'));
  expect(posSelect).toBeTruthy();
  await setVal(posSelect, 'Central Mid');

  const button = txt => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === txt);
  expect(button('Career blend')).toBeTruthy();
  expect(button('This season')).toBeTruthy();

  const addBtn = () => [...el.querySelectorAll('button')].find(b => b.textContent.includes('Add style filter') || b.textContent.includes('Add another style'));
  await act(async () => { addBtn().click(); });
  await act(async () => { addBtn().click(); });
  await act(async () => { addBtn().click(); }); // 3rd row — the old code capped at 2 and hid the button after 2
  const roleSelects = () => [...el.querySelectorAll('select')].filter(s => [...s.options].some(o => o.textContent === 'Pick a style…'));
  console.log('[style filter rows after 3 adds]', roleSelects().length);
  expect(roleSelects().length).toBe(3);
  expect(errors).toEqual([]);
}, 120000);
