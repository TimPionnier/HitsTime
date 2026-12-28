import { shuffle } from "../game";
import { matchesArtist, matchesTitle } from "../guess";
import { PARTY_ANCHORS, ROUND_COUNT } from "./config";
import type { GameSong, PartyPlayer, PartyRound, PartySong } from "./types";

export function isSameSong(a: PartySong, b: PartySong): boolean {
  if (a.id === b.id) return true;
  // Matching strips "- Remastered 2010" from its second argument only: try both ways.
  const sameTitle = matchesTitle(a.title, b.title) || matchesTitle(b.title, a.title);
  const sameArtist = matchesArtist(a.artist, b.artist) || matchesArtist(b.artist, a.artist);
  return sameTitle && sameArtist;
}

/** Every submitted song once. A song picked by several players belongs to all of them. */
export function mergeSubmissions(players: PartyPlayer[]): GameSong[] {
  const songs: GameSong[] = [];
  for (const player of players) {
    for (const [themeId, song] of Object.entries(player.songs)) {
      const known = songs.find((other) => isSameSong(other, song));
      if (!known) {
        songs.push({ ...song, ownerIds: [player.id], themeIds: [themeId] });
        continue;
      }
      if (!known.ownerIds.includes(player.id)) known.ownerIds.push(player.id);
      if (!known.themeIds.includes(themeId)) known.themeIds.push(themeId);
      // Two versions of one song: the later year is most likely a reissue.
      known.year = Math.min(known.year, song.year);
    }
  }
  return songs;
}

/** Shuffles the songs into ROUND_COUNT rounds whose sizes differ by one at most. */
export function dealRounds(songs: GameSong[], rng: () => number): PartyRound[] {
  const deck = shuffle(songs, rng);
  const freeAnchors = PARTY_ANCHORS.filter(
    (anchor) => !songs.some((song) => isSameSong(anchor, song)),
  );
  // All the anchors submitted at once is absurd, but must not break the game.
  const anchors = shuffle(freeAnchors.length >= ROUND_COUNT ? freeAnchors : PARTY_ANCHORS, rng);

  return Array.from({ length: ROUND_COUNT }, (_, round) => ({
    anchor: anchors[round],
    songs: deck.filter((_song, position) => position % ROUND_COUNT === round),
  }));
}
