import type { GameTrack } from "../types";

/** A song as submitted by a player, with the year that player confirmed. */
export type PartySong = Pick<GameTrack, "id" | "title" | "artist" | "year" | "cover">;

/** Two players may submit the same song: it is played once, for both of them. */
export type GameSong = PartySong & { ownerIds: string[]; themeIds: string[] };

export type PartyPlayer = {
  id: string;
  name: string;
  /** Four digits: lets a player come back from another phone or browser. */
  pin: string;
  token: string;
  failedPins: number;
  lockedUntil: number;
  /** themeId -> song */
  songs: Record<string, PartySong>;
};

export type PartyAnswer = {
  index: number;
  title: string;
  artist: string;
  ownerId: string | null;
};

export type AnswerResult = {
  placed: boolean;
  titleFound: boolean;
  artistFound: boolean;
  ownerFound: boolean;
  points: number;
};

export type PlayedSong = {
  song: GameSong;
  roundIndex: number;
  skipped: boolean;
  answers: Record<string, PartyAnswer>;
  results: Record<string, AnswerResult>;
};

export type PartyRound = { anchor: PartySong; songs: GameSong[] };

export type PartyStage = "answering" | "revealed" | "roundEnd";

export type PartyGame = {
  rounds: PartyRound[];
  roundIndex: number;
  songIndex: number;
  /** Changes at every host move, so a double click cannot act twice. */
  step: number;
  stage: PartyStage;
  timeline: PartySong[];
  answers: Record<string, PartyAnswer>;
  played: PlayedSong[];
};

type PartyBase = {
  /** Grows with every change: clients drop answers older than what they show. */
  version: number;
  code: string;
  hostKey: string;
  players: PartyPlayer[];
};

export type PartyState = PartyBase &
  ({ phase: "collecting" } | { phase: "playing" | "finished"; game: PartyGame });

export type PartyError =
  | "bad_request"
  | "not_found"
  | "unauthorized"
  | "bad_name"
  | "bad_pin_format"
  | "wrong_pin"
  | "locked"
  | "party_full"
  | "already_started"
  | "not_started"
  | "duplicate_song"
  | "not_enough_players"
  | "not_enough_songs"
  | "already_answered"
  | "stale_step";
