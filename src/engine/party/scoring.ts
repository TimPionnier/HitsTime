import { isCorrectPlacement } from "../game";
import { matchesArtist, matchesTitle } from "../guess";
import { PARTY_POINTS } from "./config";
import type { AnswerResult, GameSong, PartyAnswer, PartySong, PlayedSong } from "./types";

export function scoreAnswer(
  timeline: PartySong[],
  song: GameSong,
  playerId: string,
  answer: PartyAnswer,
): AnswerResult {
  const placed = isCorrectPlacement(timeline, song.year, answer.index);
  const titleFound = matchesTitle(answer.title, song.title);
  const artistFound = matchesArtist(answer.artist, song.artist);
  // A player knows who submitted their own song: no points for it.
  const ownerFound =
    !song.ownerIds.includes(playerId) &&
    answer.ownerId !== null &&
    song.ownerIds.includes(answer.ownerId);

  const points =
    (placed ? PARTY_POINTS.placement : 0) +
    (ownerFound ? PARTY_POINTS.owner : 0) +
    (titleFound ? PARTY_POINTS.title : 0) +
    (artistFound ? PARTY_POINTS.artist : 0);

  return { placed, titleFound, artistFound, ownerFound, points };
}

/** Points of one player, over the whole game or a single round. */
export function playerScore(played: PlayedSong[], playerId: string, roundIndex?: number): number {
  return played
    .filter((song) => roundIndex === undefined || song.roundIndex === roundIndex)
    .reduce((sum, song) => sum + (song.results[playerId]?.points ?? 0), 0);
}
