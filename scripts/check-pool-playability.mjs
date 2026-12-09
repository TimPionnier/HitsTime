#!/usr/bin/env node
/**
 * Checks every track of every registered pool against Deezer and lists the
 * daily challenges that contain a track which is no longer playable.
 *
 * Pools are frozen, but Deezer's catalogue is not: a track can lose its
 * preview or become unreadable after the pool was built. The player then sees
 * "no preview, place it blind" on that day.
 *
 * Read-only: nothing is written. Exits with code 1 when a future (or current)
 * day is affected, so it can gate a scheduled workflow.
 *
 * Usage: npx vite-node scripts/check-pool-playability.mjs [daysAhead=60]
 */
import { challengeFor, dateForDayIndex, dayIndexFor, localDateISO } from "../src/engine/daily.ts";
import { poolVersionFor } from "../src/daily/pools/registry.ts";
import poolV1 from "../src/daily/pools/pool-v1.json" with { type: "json" };
import poolV2 from "../src/daily/pools/pool-v2.json" with { type: "json" };

const POOLS = { 1: poolV1, 2: poolV2 };
const DEFAULT_DAYS_AHEAD = 60;
const REQUEST_GAP_MS = 130; // stays under Deezer's 50 requests per 5 s
const QUOTA_PAUSE_MS = 5500;
const MAX_ATTEMPTS = 4;
const DEEZER_QUOTA_CODE = 4;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchTrack(id) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`https://api.deezer.com/track/${id}`);
      const body = await res.json();
      if (body.error?.code === DEEZER_QUOTA_CODE) {
        await sleep(QUOTA_PAUSE_MS);
        continue;
      }
      return body;
    } catch (err) {
      if (attempt === MAX_ATTEMPTS) throw err;
      await sleep(QUOTA_PAUSE_MS);
    }
  }
  throw new Error(`Deezer quota still exceeded for track ${id}`);
}

const daysAhead = Number(process.argv[2] ?? DEFAULT_DAYS_AHEAD);
if (!Number.isInteger(daysAhead) || daysAhead < 0) {
  console.error("daysAhead must be a non-negative integer");
  process.exit(2);
}

const trackById = new Map();
for (const pool of Object.values(POOLS)) {
  for (const t of pool.tracks) trackById.set(String(t.id), t);
}
console.log(`Checking ${trackById.size} distinct tracks against Deezer...`);

const dead = new Map(); // id -> reason
const unchecked = [];
let done = 0;
for (const id of trackById.keys()) {
  try {
    const info = await fetchTrack(id);
    if (info.error) dead.set(id, `deezer error: ${info.error.message ?? info.error.code}`);
    else if (info.readable === false) dead.set(id, "not readable");
    else if (!info.preview) dead.set(id, "no preview");
  } catch {
    unchecked.push(id);
  }
  done += 1;
  if (done % 50 === 0) console.log(`  ${done}/${trackById.size}`);
  await sleep(REQUEST_GAP_MS);
}

const label = (id) => {
  const t = trackById.get(id);
  return `${id} ${t.artist} - ${t.title}`;
};

console.log(`\nUnplayable tracks: ${dead.size}`);
for (const [id, reason] of dead) console.log(`  ${label(id)} (${reason})`);
if (unchecked.length > 0) {
  console.log(`\nCould not be checked (network): ${unchecked.length}`);
  for (const id of unchecked) console.log(`  ${label(id)}`);
}

const today = localDateISO();
const lastIndex = dayIndexFor(today) + daysAhead;
const affected = [];
for (let d = 1; d <= lastIndex; d++) {
  const date = dateForDayIndex(d);
  const c = await challengeFor(date, POOLS[poolVersionFor(date)]);
  const cards = [c.anchor, ...c.draw];
  const hits = cards.filter((t) => dead.has(String(t.id)));
  if (hits.length > 0) affected.push({ date, hits });
}

console.log(`\nAffected days (day 1 to ${dateForDayIndex(lastIndex)}): ${affected.length}`);
for (const { date, hits } of affected) {
  const when = date < today ? "past" : date === today ? "today" : "upcoming";
  console.log(`  ${date} [${when}] ${hits.map((t) => label(String(t.id))).join(" | ")}`);
}

const needsAction = affected.some((a) => a.date >= today);
process.exit(needsAction ? 1 : 0);
