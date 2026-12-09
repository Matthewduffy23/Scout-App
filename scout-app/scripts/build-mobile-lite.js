#!/usr/bin/env node
// Generates a "lite" sibling of every player chunk file in public/ for mobile's
// initial load: same records, minus seasonsDetail/seasonsDetailAll/allSeasonsSummary
// (the three per-season breakdown fields that make up ~84% of a chunk's bytes but
// are only read by a handful of opt-in features), plus small precomputed
// replacements for the handful of list-level filters that do read them, so those
// filters keep working off the lite file alone with no behaviour change:
//   - careerMins:  same dedupe-summed total getCareerMinutes() computes from
//                  allSeasonsSummary (falls back to seasonsDetailAll/seasonsDetail)
//   - posSet:      same token set getPositionSet() builds from seasonsDetailAll
//   - currMins / prevMins: the two season totals notPlayingOnly reads off
//                  allSeasonsSummary (2026-27 / 2025-26, via seasonBucketMatch)
//   - attrsG:      the single resolved season's `g` object the attribute-filter
//                  block reads off seasonsDetail (same `['2026-27']||['2026']||
//                  ['2025-26']||first` fallback order it already uses)
// Run after any Pipeline rebuild that refreshes public/players_*.json:
//   node scripts/build-mobile-lite.js
'use strict';
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');
const CURR_SEASON = '2026-27';
const PREV_SEASON = '2025-26';

function seasonBucketMatch(literalSeason, bucketLabel) {
  if (literalSeason === bucketLabel) return true;
  const m = bucketLabel.match(/^(\d{4})-\d{2}$/);
  return !!(m && literalSeason === m[1]);
}

function getPositionSet(player) {
  const seasons = player.seasonsDetailAll || Object.values(player.seasonsDetail || {});
  const set = new Set();
  for (const s of seasons) {
    const raw = s && s.position;
    if (!raw) continue;
    raw.split(/[,/]/).map(t => t.trim().toUpperCase()).filter(t => t && t !== 'NAN').forEach(t => set.add(t));
  }
  return [...set];
}

function getCareerMinutes(player) {
  let total = 0;
  const summary = player.allSeasonsSummary;
  if (Array.isArray(summary) && summary.length) {
    const seen = new Set();
    for (const r of summary) {
      const k = `${r.s}|${r.l}|${r.team}|${r.mins}`;
      if (seen.has(k)) continue;
      seen.add(k);
      total += r.mins || 0;
    }
  } else {
    for (const r of (player.seasonsDetailAll || Object.values(player.seasonsDetail || {}))) total += (r && r.minutes) || 0;
  }
  return total;
}

function getNotPlayingMins(player) {
  const allS = player.allSeasonsSummary || [];
  const curr = allS.filter(x => seasonBucketMatch(x.s, CURR_SEASON));
  const prev = allS.filter(x => seasonBucketMatch(x.s, PREV_SEASON));
  return {
    currMins: curr.reduce((a, x) => a + (x.mins || 0), 0),
    prevMins: prev.reduce((a, x) => a + (x.mins || 0), 0),
  };
}

function getAttrsG(player) {
  const sdEntries = player.seasonsDetail || {};
  const sd = sdEntries[CURR_SEASON] || sdEntries['2026'] || sdEntries[PREV_SEASON] || Object.values(sdEntries)[0] || {};
  return sd.g || {};
}

function liteify(player) {
  const { seasonsDetail, seasonsDetailAll, allSeasonsSummary, ...rest } = player;
  const { currMins, prevMins } = getNotPlayingMins(player);
  return {
    ...rest,
    _liteCareerMins: getCareerMinutes(player),
    _litePosSet: getPositionSet(player),
    _liteCurrMins: currMins,
    _litePrevMins: prevMins,
    _liteAttrsG: getAttrsG(player),
  };
}

function fileList() {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'players_manifest.json'), 'utf8'));
  const files = new Set(Object.values(manifest).flat());
  files.add('players_gk.json');
  return [...files];
}

function main() {
  const files = fileList();
  let beforeTotal = 0, afterTotal = 0;
  for (const fname of files) {
    const src = path.join(PUBLIC, fname);
    if (!fs.existsSync(src)) { console.warn('skip (missing):', fname); continue; }
    const before = fs.statSync(src).size;
    const data = JSON.parse(fs.readFileSync(src, 'utf8'));
    const lite = data.map(liteify);
    const outName = fname.replace(/\.json$/, '.lite.json');
    const out = path.join(PUBLIC, outName);
    fs.writeFileSync(out, JSON.stringify(lite));
    const after = fs.statSync(out).size;
    beforeTotal += before; afterTotal += after;
    console.log(`${fname} -> ${outName}: ${(before/1048576).toFixed(1)}MB -> ${(after/1048576).toFixed(1)}MB (${(100*after/before).toFixed(1)}%)`);
  }
  console.log(`TOTAL: ${(beforeTotal/1048576).toFixed(1)}MB -> ${(afterTotal/1048576).toFixed(1)}MB (${(100*afterTotal/beforeTotal).toFixed(1)}%)`);
}

main();
