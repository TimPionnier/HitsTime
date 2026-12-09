import { describe, it, expect } from "vitest";
import { CARDS_PER_DAY, challengeFor, type DailyPool } from "./daily";
import { applyReplacements, replacementCandidates, type Replacement } from "./replacements";
import { poolVersionFor } from "../daily/pools/registry";
import poolV1 from "../daily/pools/pool-v1.json";
import poolV2 from "../daily/pools/pool-v2.json";
import recorded from "../daily/replacements.json";

const POOLS: Record<number, DailyPool> = { 1: poolV1 as DailyPool, 2: poolV2 as DailyPool };
const DATE = "2026-12-09";
const pool = POOLS[poolVersionFor(DATE)];

describe("replacements", () => {
  it("leaves a day untouched when no entry targets it", async () => {
    const day = await challengeFor(DATE, pool);
    const other: Replacement = { date: "2030-01-01", dead: "x", with: "y" };
    expect(applyReplacements(day, pool, [other])).toEqual(day);
  });

  it("swaps only the dead card and keeps its position", async () => {
    const day = await challengeFor(DATE, pool);
    const dead = day.draw[3];
    const [incoming] = replacementCandidates(pool, day, dead.id, new Set());

    const out = applyReplacements(day, pool, [{ date: DATE, dead: dead.id, with: incoming.id }]);

    expect(out.draw[3].id).toBe(incoming.id);
    expect(out.anchor.id).toBe(day.anchor.id);
    expect(out.draw.filter((_, i) => i !== 3).map((t) => t.id)).toEqual(
      day.draw.filter((_, i) => i !== 3).map((t) => t.id),
    );
  });

  it("can replace the anchor", async () => {
    const day = await challengeFor(DATE, pool);
    const [incoming] = replacementCandidates(pool, day, day.anchor.id, new Set());
    const out = applyReplacements(day, pool, [
      { date: DATE, dead: day.anchor.id, with: incoming.id },
    ]);
    expect(out.anchor.id).toBe(incoming.id);
  });

  it("offers candidates that keep years distinct and exclude unavailable ids", async () => {
    const day = await challengeFor(DATE, pool);
    const dead = day.draw[0];
    const banned = new Set<string>();
    const first = replacementCandidates(pool, day, dead.id, banned);
    banned.add(first[0].id);
    const second = replacementCandidates(pool, day, dead.id, banned);

    expect(second.map((t) => t.id)).not.toContain(first[0].id);
    const years = [day.anchor, ...day.draw].filter((c) => c.id !== dead.id).map((c) => c.year);
    for (const c of first) expect(years).not.toContain(c.year);
  });

  it("orders candidates by closeness to the dead track year", async () => {
    const day = await challengeFor(DATE, pool);
    const dead = day.draw[0];
    const gaps = replacementCandidates(pool, day, dead.id, new Set()).map((t) =>
      Math.abs(t.year - dead.year),
    );
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
  });

  it("rejects an entry whose dead track is not in the day", async () => {
    const day = await challengeFor(DATE, pool);
    const bad: Replacement = { date: DATE, dead: "nope", with: day.anchor.id };
    expect(() => applyReplacements(day, pool, [bad])).toThrow(/not in that day/);
  });

  it("rejects an entry whose replacement is already in the day", async () => {
    const day = await challengeFor(DATE, pool);
    const bad: Replacement = { date: DATE, dead: day.draw[0].id, with: day.draw[1].id };
    expect(() => applyReplacements(day, pool, [bad])).toThrow(/does not fit/);
  });

  it("rejects an entry whose replacement is not in the pool", async () => {
    const day = await challengeFor(DATE, pool);
    const bad: Replacement = { date: DATE, dead: day.draw[0].id, with: "not-a-track" };
    expect(() => applyReplacements(day, pool, [bad])).toThrow(/not in the pool/);
  });
});

describe("recorded replacements file", () => {
  it("applies cleanly to every date it names", async () => {
    const entries = recorded as Replacement[];
    for (const date of new Set(entries.map((e) => e.date))) {
      const p = POOLS[poolVersionFor(date)];
      const out = applyReplacements(await challengeFor(date, p), p, entries);
      expect(out.draw).toHaveLength(CARDS_PER_DAY - 1);
    }
  });
});
