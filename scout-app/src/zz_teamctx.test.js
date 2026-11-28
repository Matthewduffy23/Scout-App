/* Real-data checks for teamContextFilter.js (not part of the app's committed tests). */
import fs from 'fs';
import path from 'path';
import { buildTeamContextPools, teamContextPcts, passesTeamContext, teamContextRow } from './teamContextFilter';
import { seasonTeamContext, leagueSeasonMatch } from './constants';

const PUB = path.join(__dirname, '..', 'public');
const man = JSON.parse(fs.readFileSync(path.join(PUB, 'players_manifest.json'), 'utf8'));
const all = [];
for (const f of Object.values(man).flat().filter(f => typeof f === 'string' && f.endsWith('.json'))) all.push(...JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8')));

const L = 'England 2.', S = '2026-27';
const leagues = new Set([L]);

test('Championship 2026-27: Quality 0-50, Pressing 75-100, both', () => {
  const pools = buildTeamContextPools(all);
  // Independent ranking: the 24 clubs' scores straight off the season rows.
  const clubs = new Map();
  for (const p of all) for (const sd of p.seasonsDetailAll || []) if (sd.league === L && sd.season === S && sd.teamContext) clubs.set(sd.team, sd.teamContext);
  const ranked = cat => [...clubs.entries()].sort((a, b) => a[1][cat] - b[1][cat]).map(([t]) => t);
  const n = clubs.size;
  const qBottom = new Set(ranked('Quality').slice(0, n / 2));
  const pTop = new Set(ranked('Pressing').slice(n - n / 4));
  console.log(`${n} clubs\nQuality bottom half: ${[...qBottom].join(', ')}\nPressing top 25%: ${[...pTop].join(', ')}\nBoth: ${[...qBottom].filter(t => pTop.has(t)).join(', ') || 'none'}`);
  console.log('Quality order (low→high):', ranked('Quality').map(t => `${t} ${clubs.get(t).Quality}`).join(' | '));
  console.log('Pressing order (low→high):', ranked('Pressing').map(t => `${t} ${clubs.get(t).Pressing}`).join(' | '));

  const pool = all.filter(p => leagueSeasonMatch(p, S, leagues));
  const run = filters => pool.filter(p => passesTeamContext(teamContextPcts(pools, p, S, leagues, 'league'), filters));
  const off = { on: false, min: 0, max: 100 };
  const F = (q, pr) => [{ cat: 'Quality', ...(q || off) }, { cat: 'Attack', ...off }, { cat: 'Possession', ...off }, { cat: 'Pressing', ...(pr || off) }];
  const teamOf = p => teamContextRow(p, S, leagues).team;
  const cases = [
    ['Quality 0-50', F({ on: true, min: 0, max: 50 }), qBottom],
    ['Pressing 75-100', F(null, { on: true, min: 75, max: 100 }), pTop],
    ['both', F({ on: true, min: 0, max: 50 }, { on: true, min: 75, max: 100 }), new Set([...qBottom].filter(t => pTop.has(t)))],
  ];
  for (const [name, filters, expectTeams] of cases) {
    const kept = run(filters);
    const teams = new Set(kept.map(teamOf));
    const wrong = [...teams].filter(t => !expectTeams.has(t));
    // every player of an expected club (with a row there) is kept
    const missed = pool.filter(p => expectTeams.has(teamOf(p)) && !kept.includes(p)).length;
    console.log(`${name}: ${kept.length} of ${pool.length} players kept, ${teams.size} clubs; wrong clubs ${wrong.length}; expected-club players dropped ${missed}`);
    expect(wrong).toEqual([]);
    expect([...expectTeams].every(t => teams.has(t))).toBe(true);
    expect(missed).toBe(0);
  }
  // the pool scores are the card's: seasonTeamContext on the shown row
  const p = pool[0], row = teamContextRow(p, S, leagues);
  expect(teamContextPcts(pools, p, S, leagues).Quality.score).toBe(Number(seasonTeamContext(p, row.sd).Quality));
  // All-teams pool differs from within-league
  const allTeams = pool.filter(x => passesTeamContext(teamContextPcts(pools, x, S, leagues, 'all'), F({ on: true, min: 0, max: 50 })));
  console.log(`Quality 0-50 vs ALL teams in ${S}: ${allTeams.length} players, clubs: ${[...new Set(allTeams.map(teamOf))].join(', ') || 'none'}`);
  console.log(`team-seasons in pool: ${pools.teams}`);
});
