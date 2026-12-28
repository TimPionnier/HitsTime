import { correctIndexFor } from "../game";
import {
  MAX_FAILED_PINS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  MIN_SONGS,
  PARTY_THEMES,
  PIN_LOCK_MS,
} from "./config";
import { dealRounds, isSameSong, mergeSubmissions } from "./deal";
import { scoreAnswer } from "./scoring";
import type {
  PartyAnswer,
  PartyError,
  PartyGame,
  PartyPlayer,
  PartySong,
  PartyState,
} from "./types";

export type PartyResult = { ok: true; state: PartyState } | { ok: false; error: PartyError };

const MAX_NAME_LENGTH = 20;
const PIN_FORMAT = /^\d{4}$/;

function fail(error: PartyError): { ok: false; error: PartyError } {
  return { ok: false, error };
}

function changed(state: PartyState): { ok: true; state: PartyState } {
  return { ok: true, state: { ...state, version: state.version + 1 } };
}

export function createParty(code: string, hostKey: string): PartyState {
  return { version: 1, code, hostKey, players: [], phase: "collecting" };
}

function nameKey(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function replacePlayer(state: PartyState, player: PartyPlayer): PartyState {
  return {
    ...state,
    players: state.players.map((other) => (other.id === player.id ? player : other)),
  };
}

export type JoinInput = { name: string; pin: string; newId: string; newToken: string; now: number };
/** `state` comes back even on failure: a wrong PIN has to be counted. */
export type JoinResult = { state: PartyState } & (
  { ok: true; token: string } | { ok: false; error: PartyError }
);

/** Signs a new player in, or an existing one back in when the name and PIN match. */
export function joinParty(state: PartyState, input: JoinInput): JoinResult {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return { state, ...fail("bad_name") };
  if (!PIN_FORMAT.test(input.pin)) return { state, ...fail("bad_pin_format") };

  const known = state.players.find((player) => nameKey(player.name) === nameKey(name));
  if (known) return signBackIn(state, known, input);

  if (state.phase !== "collecting") return { state, ...fail("already_started") };
  if (state.players.length >= MAX_PLAYERS) return { state, ...fail("party_full") };

  const player: PartyPlayer = {
    id: input.newId,
    name,
    pin: input.pin,
    token: input.newToken,
    failedPins: 0,
    lockedUntil: 0,
    songs: {},
  };
  const next = changed({ ...state, players: [...state.players, player] });
  return { ok: true, state: next.state, token: player.token };
}

function signBackIn(state: PartyState, player: PartyPlayer, input: JoinInput): JoinResult {
  if (player.lockedUntil > input.now) return { state, ...fail("locked") };
  if (player.pin === input.pin) {
    return {
      ok: true,
      state: replacePlayer(state, { ...player, failedPins: 0 }),
      token: player.token,
    };
  }
  const failedPins = player.failedPins + 1;
  const isLocked = failedPins >= MAX_FAILED_PINS;
  const next = replacePlayer(state, {
    ...player,
    failedPins: isLocked ? 0 : failedPins,
    lockedUntil: isLocked ? input.now + PIN_LOCK_MS : 0,
  });
  return { state: next, ...fail("wrong_pin") };
}

/** Sets a player's song for a theme; `null` clears it. */
export function submitSong(
  state: PartyState,
  playerId: string,
  themeId: string,
  song: PartySong | null,
): PartyResult {
  if (state.phase !== "collecting") return fail("already_started");
  const player = state.players.find((other) => other.id === playerId);
  if (!player) return fail("unauthorized");
  if (!PARTY_THEMES.some((theme) => theme.id === themeId)) return fail("bad_request");

  const others = Object.fromEntries(
    Object.entries(player.songs).filter(([otherTheme]) => otherTheme !== themeId),
  );
  if (song === null) return changed(replacePlayer(state, { ...player, songs: others }));

  if (Object.values(others).some((other) => isSameSong(other, song))) {
    return fail("duplicate_song");
  }
  return changed(replacePlayer(state, { ...player, songs: { ...others, [themeId]: song } }));
}

export function removePlayer(state: PartyState, playerId: string): PartyResult {
  if (state.phase !== "collecting") return fail("already_started");
  return changed({ ...state, players: state.players.filter((player) => player.id !== playerId) });
}

export function startParty(state: PartyState, rng: () => number): PartyResult {
  if (state.phase !== "collecting") return fail("already_started");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  const songs = mergeSubmissions(state.players);
  if (songs.length < MIN_SONGS) return fail("not_enough_songs");

  const rounds = dealRounds(songs, rng);
  const game: PartyGame = {
    rounds,
    roundIndex: 0,
    songIndex: 0,
    step: 1,
    stage: "answering",
    timeline: [rounds[0].anchor],
    answers: {},
    played: [],
  };
  return changed({ ...state, phase: "playing", game });
}

/** Records a final answer, and reveals the song once everybody has answered. */
export function answerSong(
  state: PartyState,
  playerId: string,
  step: number,
  answer: PartyAnswer,
): PartyResult {
  if (state.phase !== "playing") return fail("not_started");
  const { game } = state;
  if (game.stage !== "answering" || game.step !== step) return fail("stale_step");
  if (game.answers[playerId]) return fail("already_answered");
  if (answer.index < 0 || answer.index > game.timeline.length) return fail("bad_request");

  const answers = { ...game.answers, [playerId]: answer };
  const everybodyAnswered = state.players.every((player) => answers[player.id]);
  const next: PartyGame = { ...game, answers };
  return changed({ ...state, game: everybodyAnswered ? reveal(next) : next });
}

function reveal(game: PartyGame): PartyGame {
  const { songs } = game.rounds[game.roundIndex];
  const song = songs[game.songIndex];
  const results = Object.fromEntries(
    Object.entries(game.answers).map(([playerId, answer]) => [
      playerId,
      scoreAnswer(game.timeline, song, playerId, answer),
    ]),
  );
  const { id, title, artist, year, cover } = song;
  const timeline = [...game.timeline];
  timeline.splice(correctIndexFor(timeline, year), 0, { id, title, artist, year, cover });

  return {
    ...game,
    stage: "revealed",
    step: game.step + 1,
    timeline,
    played: [
      ...game.played,
      { song, roundIndex: game.roundIndex, skipped: false, answers: game.answers, results },
    ],
  };
}

/** Host only: reveals without waiting for the players who have not answered. */
export function forceReveal(state: PartyState, step: number): PartyResult {
  if (state.phase !== "playing") return fail("not_started");
  if (state.game.stage !== "answering" || state.game.step !== step) return fail("stale_step");
  return changed({ ...state, game: reveal(state.game) });
}

/** Host only: drops a song whose clip cannot be played. Nobody scores. */
export function skipSong(state: PartyState, step: number): PartyResult {
  if (state.phase !== "playing") return fail("not_started");
  const { game } = state;
  if (game.stage !== "answering" || game.step !== step) return fail("stale_step");
  const song = game.rounds[game.roundIndex].songs[game.songIndex];
  const skipped = { song, roundIndex: game.roundIndex, skipped: true, answers: {}, results: {} };
  return changed({
    ...state,
    game: toNextSong({ ...game, played: [...game.played, skipped] }),
  });
}

function toNextSong(game: PartyGame): PartyGame {
  const step = game.step + 1;
  const isLastOfRound = game.songIndex + 1 >= game.rounds[game.roundIndex].songs.length;
  if (isLastOfRound) return { ...game, step, stage: "roundEnd" };
  return { ...game, step, stage: "answering", songIndex: game.songIndex + 1, answers: {} };
}

/** Host only: next song, then the round ranking, then the next round or the podium. */
export function advance(state: PartyState, step: number): PartyResult {
  if (state.phase !== "playing") return fail("not_started");
  const { game } = state;
  if (game.stage === "answering" || game.step !== step) return fail("stale_step");
  if (game.stage === "revealed") return changed({ ...state, game: toNextSong(game) });

  const roundIndex = game.roundIndex + 1;
  if (roundIndex >= game.rounds.length) return changed({ ...state, phase: "finished" });
  return changed({
    ...state,
    game: {
      ...game,
      roundIndex,
      songIndex: 0,
      step: game.step + 1,
      stage: "answering",
      timeline: [game.rounds[roundIndex].anchor],
      answers: {},
    },
  });
}
