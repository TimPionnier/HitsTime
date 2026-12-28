import { beforeEach, describe, expect, it } from "vitest";
import { MAX_FAILED_PINS, MAX_PLAYERS, PARTY_ANCHORS, PARTY_THEMES, PIN_LOCK_MS } from "./config";
import { dealRounds, isSameSong, mergeSubmissions } from "./deal";
import { scoreAnswer } from "./scoring";
import {
  advance,
  answerSong,
  createParty,
  forceReveal,
  joinParty,
  removePlayer,
  skipSong,
  startParty,
  submitSong,
  type PartyResult,
} from "./state";
import type { PartyAnswer, PartyGame, PartySong, PartyState } from "./types";
import { viewFor } from "./view";

const NAMES = ["Ana", "Bob", "Cleo", "Dan", "Eve"];
const NOW = 1_000_000;

/** Letters only: fuzzy title matching must not merge the generated songs. */
const word = (n: number): string => String.fromCharCode(65 + n).repeat(4);

function song(n: number, overrides: Partial<PartySong> = {}): PartySong {
  return { id: String(n), title: word(n), artist: word(n), year: 1960 + n, ...overrides };
}

function unwrap(result: PartyResult): PartyState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function join(state: PartyState, name: string, pin = "1234", now = NOW) {
  return joinParty(state, { name, pin, newId: `id-${name}`, newToken: `t-${name}`, now });
}

function fullParty(): PartyState {
  let state = createParty("ABCDE", "host");
  NAMES.forEach((name) => (state = join(state, name).state));
  let n = 0;
  for (const player of state.players) {
    for (const theme of PARTY_THEMES) {
      state = unwrap(submitSong(state, player.id, theme.id, song(n++)));
    }
  }
  return state;
}

function gameOf(state: PartyState): PartyGame {
  if (state.phase === "collecting") throw new Error("not started");
  return state.game;
}

function currentSong(state: PartyState) {
  const game = gameOf(state);
  return game.rounds[game.roundIndex].songs[game.songIndex];
}

const blank: PartyAnswer = { index: 0, title: "", artist: "", ownerId: null };

function answerAll(state: PartyState, answer: PartyAnswer = blank): PartyState {
  const { step } = gameOf(state);
  return state.players.reduce((s, p) => unwrap(answerSong(s, p.id, step, answer)), state);
}

describe("joinParty", () => {
  it("creates a player, then lets the same name and PIN back in", () => {
    const first = join(createParty("ABCDE", "host"), " Zoé ");
    expect(first).toMatchObject({ ok: true, token: "t- Zoé " });
    const again = joinParty(first.state, {
      name: "zoe",
      pin: "1234",
      newId: "x",
      newToken: "y",
      now: NOW,
    });
    expect(again).toMatchObject({ ok: true, token: "t- Zoé " });
    expect(again.state.players).toHaveLength(1);
  });

  it("locks a name after too many wrong PINs, then opens again", () => {
    let { state } = join(createParty("ABCDE", "host"), "Ana");
    for (let i = 0; i < MAX_FAILED_PINS; i++) {
      const wrong = join(state, "Ana", "0000");
      expect(wrong).toMatchObject({ ok: false, error: "wrong_pin" });
      state = wrong.state;
    }
    expect(join(state, "Ana")).toMatchObject({ ok: false, error: "locked" });
    expect(join(state, "Ana", "1234", NOW + PIN_LOCK_MS + 1)).toMatchObject({ ok: true });
  });

  it("refuses a bad name or PIN, a full party and a late newcomer", () => {
    const empty = createParty("ABCDE", "host");
    expect(join(empty, "  ")).toMatchObject({ error: "bad_name" });
    expect(join(empty, "Ana", "12a4")).toMatchObject({ error: "bad_pin_format" });
    let full = empty;
    for (let i = 0; i < MAX_PLAYERS; i++) full = join(full, `P${i}`).state;
    expect(join(full, "Late")).toMatchObject({ error: "party_full" });
    const started = unwrap(startParty(fullParty(), Math.random));
    expect(join(started, "Late")).toMatchObject({ error: "already_started" });
    expect(join(started, "Ana")).toMatchObject({ ok: true });
  });
});

describe("submitSong", () => {
  let state: PartyState;
  beforeEach(() => {
    state = join(createParty("ABCDE", "host"), "Ana").state;
  });

  it("replaces and clears a pick", () => {
    state = unwrap(submitSong(state, "id-Ana", "love", song(1)));
    state = unwrap(submitSong(state, "id-Ana", "love", song(2)));
    expect(state.players[0].songs.love.id).toBe("2");
    state = unwrap(submitSong(state, "id-Ana", "love", null));
    expect(state.players[0].songs).toEqual({});
  });

  it("refuses the same song twice from one player, an unknown theme or player", () => {
    state = unwrap(submitSong(state, "id-Ana", "love", song(1)));
    expect(submitSong(state, "id-Ana", "teen", song(1))).toMatchObject({ error: "duplicate_song" });
    expect(submitSong(state, "id-Ana", "nope", song(3))).toMatchObject({ error: "bad_request" });
    expect(submitSong(state, "id-X", "love", song(3))).toMatchObject({ error: "unauthorized" });
  });

  it("is closed, like removals, once the game has started", () => {
    const started = unwrap(startParty(fullParty(), Math.random));
    expect(submitSong(started, "id-Ana", "love", null)).toMatchObject({ error: "already_started" });
    expect(removePlayer(started, "id-Ana")).toMatchObject({ error: "already_started" });
  });
});

describe("dealing", () => {
  it("gives three rounds of ten for five players, every song once", () => {
    const rounds = gameOf(unwrap(startParty(fullParty(), Math.random))).rounds;
    expect(rounds.map((round) => round.songs.length)).toEqual([10, 10, 10]);
    expect(new Set(rounds.flatMap((round) => round.songs.map((s) => s.id))).size).toBe(30);
    expect(new Set(rounds.map((round) => round.anchor.id)).size).toBe(3);
  });

  it("plays a song picked twice only once, for both players, at the earliest year", () => {
    let state = join(join(createParty("ABCDE", "host"), "Ana").state, "Bob").state;
    const original = song(1, { title: "Imagine", artist: "John Lennon", year: 1971 });
    const reissue = song(2, {
      title: "Imagine - Remastered 2010",
      artist: "John Lennon",
      year: 2010,
    });
    state = unwrap(submitSong(state, "id-Ana", "love", reissue));
    state = unwrap(submitSong(state, "id-Bob", "tears", original));
    expect(mergeSubmissions(state.players)).toMatchObject([
      { year: 1971, ownerIds: ["id-Ana", "id-Bob"], themeIds: ["love", "tears"] },
    ]);
  });

  it("never starts a round with a song somebody submitted", () => {
    const submitted = PARTY_ANCHORS.slice(0, 4).map((anchor) => ({
      ...anchor,
      ownerIds: ["a"],
      themeIds: ["love"],
    }));
    for (const round of dealRounds(submitted, Math.random)) {
      expect(submitted.some((s) => isSameSong(s, round.anchor))).toBe(false);
    }
  });

  it("still deals when every anchor was submitted", () => {
    const all = PARTY_ANCHORS.map((anchor) => ({ ...anchor, ownerIds: ["a"], themeIds: ["love"] }));
    expect(dealRounds(all, Math.random).every((round) => round.anchor)).toBe(true);
  });

  it("needs two players and three songs", () => {
    let state = join(createParty("ABCDE", "host"), "Ana").state;
    expect(startParty(state, Math.random)).toMatchObject({ error: "not_enough_players" });
    state = join(state, "Bob").state;
    expect(startParty(state, Math.random)).toMatchObject({ error: "not_enough_songs" });
    expect(startParty(unwrap(removePlayer(state, "id-Bob")), Math.random)).toMatchObject({
      error: "not_enough_players",
    });
  });
});

describe("scoreAnswer", () => {
  const timeline = [song(0, { year: 1980 }), song(1, { year: 1990 })];
  const target = {
    ...song(2, { title: "Billie Jean", artist: "Michael Jackson", year: 1985 }),
    ownerIds: ["bob"],
    themeIds: ["dance"],
  };
  const perfect = { index: 1, title: "billie jean", artist: "michael jackson", ownerId: "bob" };

  it("adds 100 + 50 + 25 + 25", () => {
    expect(scoreAnswer(timeline, target, "ana", perfect).points).toBe(200);
    expect(scoreAnswer(timeline, target, "ana", { ...perfect, index: 0 }).points).toBe(100);
    expect(scoreAnswer(timeline, target, "ana", { ...blank, ownerId: "bob" }).points).toBe(50);
    expect(scoreAnswer(timeline, target, "ana", blank).points).toBe(0);
  });

  it("gives no owner points on one's own song", () => {
    expect(scoreAnswer(timeline, target, "bob", perfect).points).toBe(150);
  });

  it("has no tolerance, but accepts both sides of an equal year", () => {
    const at = (year: number, index: number) =>
      scoreAnswer(timeline, { ...target, year }, "ana", { ...blank, index }).placed;
    expect(at(1979, 1)).toBe(false);
    expect(at(1980, 0)).toBe(true);
    expect(at(1980, 1)).toBe(true);
  });
});

describe("a game", () => {
  let state: PartyState;
  beforeEach(() => {
    state = unwrap(startParty(fullParty(), Math.random));
  });

  it("reveals only when the last player answers, and keeps the timeline sorted", () => {
    const { step } = gameOf(state);
    for (const player of state.players.slice(0, -1)) {
      state = unwrap(answerSong(state, player.id, step, blank));
      expect(gameOf(state).stage).toBe("answering");
    }
    state = unwrap(answerSong(state, "id-Eve", step, blank));
    expect(gameOf(state).stage).toBe("revealed");
    const years = gameOf(state).timeline.map((card) => card.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });

  it("refuses a second answer, a stale step and an impossible slot", () => {
    const { step } = gameOf(state);
    expect(answerSong(state, "id-Ana", step, { ...blank, index: 2 })).toMatchObject({
      error: "bad_request",
    });
    state = unwrap(answerSong(state, "id-Ana", step, blank));
    expect(answerSong(state, "id-Ana", step, blank)).toMatchObject({ error: "already_answered" });
    expect(answerSong(state, "id-Bob", step + 1, blank)).toMatchObject({ error: "stale_step" });
  });

  it("ignores a double click on the host buttons", () => {
    const { step } = gameOf(state);
    state = unwrap(forceReveal(state, step));
    expect(forceReveal(state, step)).toMatchObject({ error: "stale_step" });
    expect(skipSong(state, step)).toMatchObject({ error: "stale_step" });
    const revealed = gameOf(state).step;
    state = unwrap(advance(state, revealed));
    expect(advance(state, revealed)).toMatchObject({ error: "stale_step" });
  });

  it("skips an unplayable song without touching the timeline or the scores", () => {
    const before = gameOf(state).timeline;
    state = unwrap(skipSong(state, gameOf(state).step));
    expect(gameOf(state)).toMatchObject({ songIndex: 1, stage: "answering", timeline: before });
    expect(viewFor(state, { playerId: "id-Ana", isHost: false }).game?.myWrongIds).toEqual([]);
  });

  it("runs three rounds with a fresh timeline each, then finishes", () => {
    for (let round = 0; round < 3; round++) {
      expect(gameOf(state)).toMatchObject({ roundIndex: round, songIndex: 0 });
      expect(gameOf(state).timeline).toHaveLength(1);
      for (let i = 0; i < 10; i++) {
        state = answerAll(state);
        state = unwrap(advance(state, gameOf(state).step));
      }
      expect(gameOf(state).stage).toBe("roundEnd");
      expect(gameOf(state).timeline).toHaveLength(11);
      state = unwrap(advance(state, gameOf(state).step));
    }
    expect(state.phase).toBe("finished");
    expect(viewFor(state, { playerId: null, isHost: false }).recap).toHaveLength(30);
    expect(advance(state, gameOf(state).step)).toMatchObject({ error: "not_started" });
  });

  it("refuses game moves before the start", () => {
    const waiting = fullParty();
    for (const result of [
      answerSong(waiting, "id-Ana", 1, blank),
      forceReveal(waiting, 1),
      skipSong(waiting, 1),
      advance(waiting, 1),
    ]) {
      expect(result).toMatchObject({ error: "not_started" });
    }
    expect(startParty(state, Math.random)).toMatchObject({ error: "already_started" });
  });
});

describe("viewFor", () => {
  it("shows a player their own picks only, even when they host", () => {
    const state = fullParty();
    const json = JSON.stringify(viewFor(state, { playerId: "id-Ana", isHost: true }));
    for (const own of Object.values(state.players[0].songs)) expect(json).toContain(own.title);
    for (const other of state.players.slice(1)) {
      for (const hidden of Object.values(other.songs)) expect(json).not.toContain(hidden.title);
    }
  });

  it("never leaks secrets", () => {
    const state = unwrap(startParty(fullParty(), Math.random));
    const json = JSON.stringify(viewFor(state, { playerId: "id-Ana", isHost: true }));
    for (const secret of ["1234", "t-Ana", "t-Bob", '"host"']) expect(json).not.toContain(secret);
  });

  it("hides the current song and the answers until the reveal", () => {
    let state = unwrap(startParty(fullParty(), Math.random));
    const { title, ownerIds } = currentSong(state);
    const other = state.players.find((player) => !ownerIds.includes(player.id))!;
    const viewer = { playerId: other.id, isHost: true };
    state = unwrap(
      answerSong(state, ownerIds[0], gameOf(state).step, { ...blank, title: "SECRET" }),
    );

    const before = viewFor(state, viewer);
    expect(JSON.stringify(before)).not.toContain(title);
    expect(JSON.stringify(before)).not.toContain("SECRET");
    expect(before.game).toMatchObject({ clipTrackId: null, isMine: false, reveal: null });
    expect(before.players.filter((player) => player.hasAnswered)).toHaveLength(1);
    expect(viewFor(state, { playerId: ownerIds[0], isHost: false }).game?.isMine).toBe(true);

    state = unwrap(forceReveal(state, gameOf(state).step));
    expect(viewFor(state, viewer).game?.reveal?.song.title).toBe(title);
  });

  it("gives the track to play to the big screen only", () => {
    const state = unwrap(startParty(fullParty(), Math.random));
    const id = currentSong(state).id;
    expect(viewFor(state, { playerId: null, isHost: true }).game?.clipTrackId).toBe(id);
    expect(viewFor(state, { playerId: null, isHost: false }).game?.clipTrackId).toBeNull();
  });
});
