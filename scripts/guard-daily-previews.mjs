#!/usr/bin/env node
/**
 * Guards the challenges that are not published yet against tracks Deezer no
 * longer serves a preview for, and swaps them out.
 *
 * Pools are frozen but Deezer's catalogue is not: a track can become unreadable
 * after the pool was built, and the player then meets a card with no audio.
 * A day can still be fixed while nobody can play it, i.e. until its shard is
 * published (10:00 UTC the day before, when UTC+14 reaches it). This script
 * looks at the next unpublished days, and for each dead track appends an entry
 * to src/daily/replacements.json, which build/dailyShards.ts applies.
 *
 * A track counts as dead only if two reads, a pause apart, both say so; a
 * network error or quota answer never does. Availability is judged for the MARKET
 * country, not the one the script runs from: Deezer's `readable` and `preview` depend on
 * the caller's location, and the GitHub runner (US) saw tracks as dead that French
 * players can play. Published days are never touched.
 *
 * Usage: npx vite-node scripts/guard-daily-previews.mjs [--days N] [--write]
 *   --days N   unpublished days to inspect, starting with the next one (default 1)
 *   --from D   start at date D instead of the next unpublished day (dry runs only)
 *   --write    update replacements.json (without it, only report)
 *
 * Exit code 1 when a dead track was found that no candidate could replace.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  challengeFor,
  cycleSeed,
  selectCycle,
  CYCLE_DAYS,
  dateForDayIndex,
  dayIndexFor,
} from "../src/engine/daily.ts";
import { applyReplacements, replacementCandidates } from "../src/engine/replacements.ts";
import { maxPublishableDate } from "../src/build/publishWindow.ts";
import { poolVersionFor } from "../src/daily/pools/registry.ts";
import poolV1 from "../src/daily/pools/pool-v1.json" with { type: "json" };
import poolV2 from "../src/daily/pools/pool-v2.json" with { type: "json" };

const POOLS = { 1: poolV1, 2: poolV2 };
const REPLACEMENTS_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../src/daily/replacements.json",
);
const REQUEST_GAP_MS = 150;
const QUOTA_PAUSE_MS = 5500;
const CONFIRM_PAUSE_MS = 20_000;
const MAX_ATTEMPTS = 4;
const MAX_CANDIDATES_TRIED = 25;
const DEEZER_QUOTA_CODE = 4;
// The audience's country: a track is dead when Deezer does not offer it there.
const MARKET = "FR";

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : process.argv[i + 1];
}

/** 'playable' | 'dead' | 'unknown' (network or quota trouble: never counted as dead). */
async function readTrack(id) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const body = await (await fetch(`https://api.deezer.com/track/${id}`)).json();
      await sleep(REQUEST_GAP_MS);
      if (body.error?.code === DEEZER_QUOTA_CODE) {
        await sleep(QUOTA_PAUSE_MS);
        continue;
      }
      if (body.error) return "unknown";
      const countries = body.available_countries;
      if (!Array.isArray(countries) || countries.length === 0) return "unknown";
      return countries.includes(MARKET) ? "playable" : "dead";
    } catch {
      await sleep(QUOTA_PAUSE_MS);
    }
  }
  return "unknown";
}

async function isDead(id) {
  if ((await readTrack(id)) !== "dead") return false;
  await sleep(CONFIRM_PAUSE_MS);
  return (await readTrack(id)) === "dead";
}

const daysToInspect = Number(argValue("--days", "1"));
const write = process.argv.includes("--write");
if (write && process.argv.includes("--from")) {
  console.error("--from is for dry runs and cannot be combined with --write");
  process.exit(2);
}
if (!Number.isInteger(daysToInspect) || daysToInspect < 1) {
  console.error("--days must be a positive integer");
  process.exit(2);
}

const replacements = JSON.parse(readFileSync(REPLACEMENTS_PATH, "utf8"));
const fromDate = argValue("--from", null);
const firstUnpublished = fromDate
  ? dayIndexFor(fromDate)
  : dayIndexFor(maxPublishableDate(new Date())) + 1;
let unreplaced = 0;
let added = 0;

for (let d = firstUnpublished; d < firstUnpublished + daysToInspect; d++) {
  const date = dateForDayIndex(d);
  const pool = POOLS[poolVersionFor(date)];
  const drawn = await challengeFor(date, pool);
  let day = applyReplacements(drawn, pool, replacements);

  // Tracks this cycle already uses must not be offered again.
  const cycle = Math.floor((d - 1) / CYCLE_DAYS);
  const cycleIds = new Set(
    selectCycle(pool, await cycleSeed(cycle, pool.version)).flatMap((cards) =>
      cards.map((t) => t.id),
    ),
  );
  for (const r of replacements) cycleIds.add(r.with);

  console.log(`${date}: checking ${[day.anchor, ...day.draw].length} tracks`);
  for (const card of [day.anchor, ...day.draw]) {
    if (!(await isDead(card.id))) continue;
    console.log(`  DEAD ${card.id} ${card.artist} - ${card.title}`);

    let chosen = null;
    const candidates = replacementCandidates(pool, day, card.id, cycleIds);
    for (const candidate of candidates.slice(0, MAX_CANDIDATES_TRIED)) {
      if ((await readTrack(candidate.id)) === "playable") {
        chosen = candidate;
        break;
      }
    }

    if (!chosen) {
      console.log("  no playable replacement found");
      unreplaced += 1;
      continue;
    }
    console.log(`  -> ${chosen.id} ${chosen.artist} - ${chosen.title} (${chosen.year})`);
    const entry = { date, dead: card.id, with: chosen.id };
    replacements.push(entry);
    cycleIds.add(chosen.id);
    day = applyReplacements(drawn, pool, replacements);
    added += 1;
  }
}

if (added > 0 && write) {
  writeFileSync(REPLACEMENTS_PATH, JSON.stringify(replacements, null, 2) + "\n");
  console.log(`Wrote ${added} replacement(s) to ${REPLACEMENTS_PATH}`);
} else if (added > 0) {
  console.log(`${added} replacement(s) found; run with --write to record them`);
} else {
  console.log("No replacement needed");
}
process.exit(unreplaced > 0 ? 1 : 0);
