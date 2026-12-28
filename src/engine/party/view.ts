import { PARTY_THEMES } from "./config";
import { playerScore } from "./scoring";
import type {
  AnswerResult,
  GameSong,
  PartyAnswer,
  PartyGame,
  PartySong,
  PartyStage,
  PartyState,
} from "./types";

/** Who is asking. The big screen is a host without a player. */
export type Viewer = { playerId: string | null; isHost: boolean };

export type PlayerView = {
  id: string;
  name: string;
  submittedCount: number;
  hasAnswered: boolean;
  score: number;
  roundScore: number;
};

export type RevealView = {
  song: GameSong;
  answers: Record<string, PartyAnswer>;
  results: Record<string, AnswerResult>;
};

export type GameView = {
  roundIndex: number;
  roundCount: number;
  songIndex: number;
  songCount: number;
  step: number;
  stage: PartyStage;
  timeline: PartySong[];
  themes: string[];
  /** The current song was submitted by the viewer. */
  isMine: boolean;
  myAnswer: PartyAnswer | null;
  /** Songs of this round the viewer misplaced. */
  myWrongIds: string[];
  reveal: RevealView | null;
  /** Big screen only: the song to play. */
  clipTrackId: string | null;
};

export type PartyView = {
  version: number;
  code: string;
  phase: PartyState["phase"];
  isHost: boolean;
  meId: string | null;
  players: PlayerView[];
  /** The viewer's own picks, and nobody else's. */
  mySongs: Record<string, PartySong>;
  game: GameView | null;
  /** Every song of the evening, only once the game is over. */
  recap: GameSong[] | null;
};

/**
 * What one viewer may know. This is the only way data leaves the server: other
 * players' picks and the current answer must never appear before their reveal.
 */
export function viewFor(state: PartyState, viewer: Viewer): PartyView {
  const game = state.phase === "collecting" ? null : state.game;
  const me = state.players.find((player) => player.id === viewer.playerId);
  return {
    version: state.version,
    code: state.code,
    phase: state.phase,
    isHost: viewer.isHost,
    meId: me?.id ?? null,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      submittedCount: Object.keys(player.songs).length,
      hasAnswered: game?.stage === "answering" && game.answers[player.id] !== undefined,
      score: game ? playerScore(game.played, player.id) : 0,
      roundScore: game ? playerScore(game.played, player.id, game.roundIndex) : 0,
    })),
    mySongs: me?.songs ?? {},
    game: game ? gameView(game, viewer) : null,
    recap: state.phase === "finished" ? state.game.played.map((played) => played.song) : null,
  };
}

function gameView(game: PartyGame, viewer: Viewer): GameView {
  const round = game.rounds[game.roundIndex];
  const song = round.songs[game.songIndex];
  const { playerId } = viewer;
  const isBigScreen = viewer.isHost && playerId === null;
  const last = game.played[game.played.length - 1];
  const reveal =
    game.stage === "revealed" && last
      ? { song: last.song, answers: last.answers, results: last.results }
      : null;

  return {
    roundIndex: game.roundIndex,
    roundCount: game.rounds.length,
    songIndex: game.songIndex,
    songCount: round.songs.length,
    step: game.step,
    stage: game.stage,
    timeline: game.timeline,
    themes: PARTY_THEMES.filter((theme) => song.themeIds.includes(theme.id)).map(
      (theme) => theme.label,
    ),
    isMine: playerId !== null && song.ownerIds.includes(playerId),
    myAnswer: playerId === null ? null : (game.answers[playerId] ?? null),
    myWrongIds:
      playerId === null
        ? []
        : game.played
            .filter((played) => played.roundIndex === game.roundIndex && !played.skipped)
            .filter((played) => played.results[playerId]?.placed !== true)
            .map((played) => played.song.id),
    reveal,
    clipTrackId: isBigScreen && game.stage === "answering" ? song.id : null,
  };
}
