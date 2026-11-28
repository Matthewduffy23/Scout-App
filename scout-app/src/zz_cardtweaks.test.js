/* Temporary verification harness for the scout-card-tweaks branch — NOT committed.
   Mounts the real ScoutingCardModal / QuickCard modal in jsdom with real player data
   and checks: team/badge override, season-list filtering (youth/continental rows),
   and season-option label format + domestic-first ordering. */
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

const PUB = path.join(__dirname, '..', 'public');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8'));
const ATT1 = readJson('players_att_1.json');
const CF3 = readJson('players_cf_3.json');
const UMAR = ATT1.find(p => p.name === 'A. Umar');
const JESUS = CF3.find(p => p.name === 'Gabriel Jesus');
// Small pool for the club-search picker — enough distinct clubs to exercise search.
const PLAYERS_POOL = [...ATT1.slice(0, 200), ...CF3.slice(0, 200)];

jest.mock('./PlayerScoutingCard', () => ({
  ...jest.requireActual('./PlayerScoutingCard'),
  downloadScoutingCardPNG: jest.fn(async () => {}),
}));
import { downloadScoutingCardPNG } from './PlayerScoutingCard';

global.IS_REACT_ACT_ENVIRONMENT = true;
const errors = [];
const origErr = console.error;
beforeAll(() => {
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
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

test('fixture sanity: Umar has a youth row and 3 rows in 2026-27', () => {
  expect(UMAR).toBeTruthy();
  const types = UMAR.allSeasonsSummary.map(r => `${r.s}|${r.l}|${r.type}`);
  console.log('[fixture] Umar rows:', types.join(' ; '));
  expect(UMAR.allSeasonsSummary.some(r => r.type === 'youth')).toBe(true);
  expect(UMAR.allSeasonsSummary.filter(r => r.s === '2026-27').length).toBe(3);
  expect(JESUS).toBeTruthy();
});

// ── 1. Scouting Card team/badge override (pure function, no mount needed) ──
test('buildCardElement: teamPick overrides header club/crest/league, not the stats row', () => {
  const { buildCardElement } = require('./PlayerScoutingCard');
  const pick = { team: 'Arsenal', league: 'England 1.', fotmobId: '9825' };
  const elDefault = buildCardElement(UMAR, {});
  const elOverride = buildCardElement(UMAR, { teamPick: pick });
  const htmlDefault = elDefault.innerHTML;
  const htmlOverride = elOverride.innerHTML;
  console.log('[scc default] crest/team match:', /Hradec/.test(htmlDefault), /1712\.png/.test(htmlDefault));
  expect(htmlDefault).toMatch(/Hradec Kr/);
  expect(htmlDefault).toContain('1712.png');
  console.log('[scc override] team=Arsenal crest=9825 league=England present:', /Arsenal/.test(htmlOverride), /9825\.png/.test(htmlOverride));
  expect(htmlOverride).toContain('Arsenal');
  expect(htmlOverride).toContain('9825.png');
  expect(htmlOverride).toContain('Premier League'); // LEAGUE_DISPLAY_NAMES['England 1.']
  // stats row (mins=431 for the default 2026-27 Czech 1 season) must be untouched by the club override
  expect(htmlOverride).toContain('>431<');
  document.body.removeChild(elDefault);
  document.body.removeChild(elOverride);
});

test('buildCardElement: teamOverride is a plain name-only swap (badge/league stay as resolved)', () => {
  const { buildCardElement } = require('./PlayerScoutingCard');
  const el = buildCardElement(UMAR, { teamOverride: 'Hradec Kralove B' });
  expect(el.innerHTML).toContain('Hradec Kralove B');
  expect(el.innerHTML).toContain('1712.png'); // crest unaffected by a plain name override
  document.body.removeChild(el);
});

test('buildCardElement: selecting the youth 2025-26 season shows that season\'s own stats', () => {
  const { buildCardElement } = require('./PlayerScoutingCard');
  const el = buildCardElement(UMAR, { selectedSeasonKey: '2025-26', selectedLeague: 'Czech 3.' });
  console.log('[scc youth season] mins 2392 present:', />2,392<|>2392</.test(el.innerHTML));
  expect(el.innerHTML).toMatch(/>2,392<|>2392</);
  expect(el.innerHTML).toContain('Hradec Kr');
  document.body.removeChild(el);
});

// ── 2 & 3. ScoutingCardModal: season list + labels + team/badge UI ──
test('ScoutingCardModal: season dropdown includes the youth row with "Season — Club (League)" label, domestic sorted first', async () => {
  const ScoutingCardModal = require('./ScoutingCardModal').default;
  const { div } = mount(<ScoutingCardModal player={UMAR} players={PLAYERS_POOL} onClose={() => {}} />);
  const select = [...div.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'auto||auto'));
  expect(select).toBeTruthy();
  const labels = [...select.options].map(o => o.textContent);
  console.log('[scc season options]', labels.join(' | '));
  expect(labels.some(l => l.includes('Hradec Králové U19') && l.includes('Czech 3.'))).toBe(true);
  // within 2026-27, the domestic Czech 1. option must sort before the two continental qualifiers
  const idx = (needle) => labels.findIndex(l => l.includes(needle));
  const iDomestic = idx('Czech 1.');
  const iConf = idx('Conference League Qualifiers');
  const iEuropa = idx('Europa League Qualifiers');
  console.log('[scc order] domestic idx', iDomestic, 'conf idx', iConf, 'europa idx', iEuropa);
  expect(iDomestic).toBeGreaterThan(-1);
  expect(iDomestic).toBeLessThan(iConf);
  expect(iDomestic).toBeLessThan(iEuropa);
  expect(errors).toEqual([]);
});

test('ScoutingCardModal: Team Name + Badge search picker feed teamOverride/teamPick into the generated card', async () => {
  downloadScoutingCardPNG.mockClear();
  const ScoutingCardModal = require('./ScoutingCardModal').default;
  const { div } = mount(<ScoutingCardModal player={UMAR} players={PLAYERS_POOL} onClose={() => {}} />);

  const teamNameInput = [...div.querySelectorAll('input')].find(i => i.placeholder === UMAR.team);
  expect(teamNameInput).toBeTruthy();
  const setVal = async (node, v) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, v);
      node.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  await setVal(teamNameInput, 'Hradec B Team');

  const searchInput = [...div.querySelectorAll('input')].find(i => i.placeholder === 'Search any club…');
  expect(searchInput).toBeTruthy();
  const pooledTeam = PLAYERS_POOL.find(p => p.team && p.team !== UMAR.team).team;
  await setVal(searchInput, pooledTeam.slice(0, Math.max(2, Math.min(4, pooledTeam.length))));
  const choice = [...div.querySelectorAll('div')].find(d => d.textContent.startsWith(pooledTeam) && d.onclick !== undefined || d.textContent.includes(pooledTeam));
  // click the first matching result row (has cursor:pointer club rows)
  const rows = [...div.querySelectorAll('div')].filter(d => d.style && d.style.cursor === 'pointer' && d.textContent.includes(pooledTeam));
  expect(rows.length).toBeGreaterThan(0);
  await act(async () => { rows[0].click(); });

  const genBtn = [...div.querySelectorAll('button')].find(b => b.textContent.includes('Generate'));
  await act(async () => { genBtn.click(); });
  expect(downloadScoutingCardPNG).toHaveBeenCalled();
  const manual = downloadScoutingCardPNG.mock.calls[0][1];
  console.log('[scc wiring] teamOverride=', manual.teamOverride, 'teamPick=', manual.teamPick);
  expect(manual.teamOverride).toBe('Hradec B Team');
  expect(manual.teamPick && manual.teamPick.team).toBe(pooledTeam);
  expect(errors).toEqual([]);
});

// ── 3. QuickCard season labels (league shown, domestic-first) ──
test('QuickCard modal: season dropdown labels include league, domestic sorted before continental', async () => {
  const QuickCardModal = require('./QuickCard').default;
  const { div } = mount(<QuickCardModal player={UMAR} players={PLAYERS_POOL} onClose={() => {}} />);
  const select = [...div.querySelectorAll('select')].find(s => [...s.options].some(o => o.textContent.startsWith('Default')));
  expect(select).toBeTruthy();
  const labels = [...select.options].map(o => o.textContent);
  console.log('[qc season options]', labels.join(' | '));
  expect(labels.some(l => l.includes('Hradec Králové U19') && l.includes('Czech 3.'))).toBe(true);
  const withLeague = labels.filter(l => l.startsWith('2026-27') && l.includes('Hradec Králové'));
  console.log('[qc 2026-27 rows]', withLeague.join(' | '));
  expect(withLeague.length).toBe(3);
  expect(withLeague.every(l => /\(.+\)$/.test(l))).toBe(true); // every option names its league
  const iDomestic = labels.findIndex(l => l.includes('(Czech 1.)'));
  const iConf = labels.findIndex(l => l.includes('Conference League Qualifiers'));
  const iEuropa = labels.findIndex(l => l.includes('Europa League Qualifiers'));
  expect(iDomestic).toBeGreaterThan(-1);
  expect(iDomestic).toBeLessThan(iConf);
  expect(iDomestic).toBeLessThan(iEuropa);
  expect(errors).toEqual([]);
});

test('QuickCard: buildQuickCardElement teamPick override still works (unchanged logic)', () => {
  const { buildQuickCardElement } = require('./QuickCard');
  const pick = { team: 'Arsenal', league: 'England 1.', fotmobId: '9825' };
  const el = buildQuickCardElement(JESUS, [JESUS], { teamPick: pick });
  expect(el.innerHTML).toContain('Arsenal');
  document.body.removeChild(el);
});
