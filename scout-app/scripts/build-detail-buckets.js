#!/usr/bin/env node
// Slices the three heavy per-season fields (seasonsDetail, seasonsDetailAll,
// allSeasonsSummary — stripped out of every players_*.lite.json by
// build-mobile-lite.js) into NUM_BUCKETS small id-bucketed files under
// public/detail_buckets/. Mobile fetches exactly one ~small bucket for the
// single player whose profile is open, instead of the ~140-230MB full-tier
// group chunk build-mobile-lite.js's sibling previously forced on every
// profile view (see App.js's playerDetailCacheRef effect).
//
// Bucket = ((id % NUM_BUCKETS) + NUM_BUCKETS) % NUM_BUCKETS — same formula
// App.js uses client-side, so a given player always resolves to the same
// bucket file without any separate id->bucket manifest.
//
// Run after any Pipeline rebuild that refreshes public/players_*.json (same
// trigger as build-mobile-lite.js — both read the same source chunks):
//   node scripts/build-detail-buckets.js
'use strict';
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');
const OUT_DIR = path.join(PUBLIC, 'detail_buckets');
const NUM_BUCKETS = 500;

function bucketOf(id) {
  return ((id % NUM_BUCKETS) + NUM_BUCKETS) % NUM_BUCKETS;
}

function fileList() {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'players_manifest.json'), 'utf8'));
  const files = new Set(Object.values(manifest).flat());
  files.add('players_gk.json');
  return [...files];
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const buckets = Array.from({ length: NUM_BUCKETS }, () => ({}));
  let playerCount = 0;
  let beforeTotal = 0;
  for (const fname of fileList()) {
    const src = path.join(PUBLIC, fname);
    if (!fs.existsSync(src)) { console.warn('skip (missing):', fname); continue; }
    beforeTotal += fs.statSync(src).size;
    const data = JSON.parse(fs.readFileSync(src, 'utf8'));
    for (const p of data) {
      if (p.id == null) continue;
      const { seasonsDetail, seasonsDetailAll, allSeasonsSummary } = p;
      if (!seasonsDetail && !seasonsDetailAll && !allSeasonsSummary) continue;
      buckets[bucketOf(p.id)][p.id] = { seasonsDetail, seasonsDetailAll, allSeasonsSummary };
      playerCount++;
    }
  }
  let afterTotal = 0, written = 0;
  for (let i = 0; i < NUM_BUCKETS; i++) {
    const entries = buckets[i];
    if (!Object.keys(entries).length) continue;
    const out = path.join(OUT_DIR, `bucket_${i}.json`);
    fs.writeFileSync(out, JSON.stringify(entries));
    afterTotal += fs.statSync(out).size;
    written++;
  }
  console.log(`${playerCount} players -> ${written}/${NUM_BUCKETS} bucket files, ${(afterTotal/1048576).toFixed(1)}MB total (source chunks: ${(beforeTotal/1048576).toFixed(1)}MB)`);
}

main();
