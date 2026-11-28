/* Real-data checks for playerSimilarity.js (not part of the app's committed tests). */
import fs from 'fs';
import path from 'path';
import { findSimilarPlayers, preparePlayerSim, defaultFromRow, playerSeasonRows, groupFeatures, SIM_GROUPS } from './playerSimilarity';

const PUB = path.join(__dirname, '..', 'public');
const man = JSON.parse(fs.readFileSync(path.join(PUB, 'players_manifest.json'), 'utf8'));
const files = Object.values(man).flat().filter(f => typeof f === 'string' && f.endsWith('.json'));
const all = [];
for (const f of files) all.push(...JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8')));

const show = (label, out) => {
  const lines = out.results.map((r, i) => `  ${i + 1}. ${r.sim.toFixed(1)}%  ${r.p.name} — ${r.sd.team} (${r.sd.league}) ${r.sd.season} · age ${r.sd.age} · ${r.sd.minutes}' · closest ${r.why.closest.map(m => m.label).join(', ')} · furthest ${r.why.furthest.map(m => m.label).join(', ')}`);
  console.log(`${label}\n  pool ${out.poolSize} · ${out.ms.toFixed(0)} ms · feats ${out.feats.length} · roles ${out.roleKeys.join('/')}\n${lines.join('\n')}`);
};

test('features resolve to data labels', () => {
  const P = preparePlayerSim(all);
  for (const rk of SIM_GROUPS) {
    const G = P.groups[rk];
    const cov = groupFeatures(rk).map(([lab], c) => [lab, G.rows.filter(r => isFinite(r.v[c])).length / G.rows.length]);
    console.log(rk, G.rows.length, 'rows; roles', G.roleKeys.join(', '), '\n   ', cov.map(([l, x]) => `${l}:${(x * 100).toFixed(0)}`).join(' | '));
    if (!cov.every(([, x]) => x > 0.9)) console.log('LOW COVERAGE', rk);
    expect(rk === 'X' || cov.every(([, x]) => x > 0.9)).toBe(true);
  }
});

test('real players', () => {
  for (const name of (process.env.SIM_NAMES || 'Haaland|Rodri|van Dijk|Saka|Delap').split('|')) {
    const p = all.find(x => x.name === name) || all.find(x => x.name.includes(name) && x.league === 'England 1.') || all.find(x => x.name.includes(name));
    if (!p) { console.log('not found', name); continue; }
    const sd = defaultFromRow(p);
    show(`${p.name} ${sd.season} ${sd.team} (${sd.league}) ${sd.minutes}'`, findSimilarPlayers({ player: p, sd }, all, { n: 10, lsMin: 0 }));
  }
});

// Self-retrieval: query a player's season A against a pool that INCLUDES his other
// seasons (excludeSelf off, one per player off) — where does his season B land?
test('self-retrieval: roles on vs off', () => {
  const rng = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const sample = all.filter(p => playerSeasonRows(p).filter(r => r.minutes >= 1500).length >= 2);
  const picks = Array.from({ length: 150 }, () => sample[Math.floor(rng() * sample.length)]);
  for (const useRoles of [false, true]) {
    let top1 = 0, top10 = 0, n = 0, rr = 0;
    for (const p of picks) {
      const rows = playerSeasonRows(p).filter(r => r.minutes >= 1500);
      const [a, b] = rows;
      const out = findSimilarPlayers({ player: p, sd: a }, all, { n: 400, excludeSelf: false, onePerPlayer: false, minMinutes: 1500, useRoles, seasons: new Set([String(b.season)]) });
      if (out.missing) continue;
      n++;
      const rank = out.results.findIndex(r => r.sd === b);
      if (rank === 0) top1++;
      if (rank >= 0 && rank < 10) top10++;
      if (rank >= 0) rr += 1 / (rank + 1);
    }
    console.log(`roles ${useRoles ? 'ON ' : 'OFF'}: n=${n} top1 ${(top1 / n * 100).toFixed(1)}% · top10 ${(top10 / n * 100).toFixed(1)}% · MRR ${(rr / n).toFixed(3)}`);
  }
});
