import type { PartySong } from "./types";

export type PartyTheme = { id: string; label: string; hint?: string };

export const PARTY_THEMES: PartyTheme[] = [
  { id: "love", label: "La plus belle chanson d'amour" },
  { id: "teen", label: "Le son de ton adolescence", hint: "Collège ou lycée" },
  { id: "guilty", label: "Ton plaisir coupable" },
  { id: "dance", label: "Celui qui te fait danser ou bouger à coup sûr" },
  { id: "childhood", label: "Le son de ton enfance", hint: "Celui de tes parents" },
  { id: "tears", label: "Une chanson qui te fait pleurer" },
];

export const ROUND_COUNT = 3;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const MIN_SONGS = ROUND_COUNT;

export const PARTY_POINTS = { placement: 100, owner: 50, title: 25, artist: 25 } as const;

export const MAX_FAILED_PINS = 5;
export const PIN_LOCK_MS = 5 * 60_000;

export const MIN_YEAR = 1900;

/** Starting card of each round: well-known songs whose release year is certain. */
export const PARTY_ANCHORS: PartySong[] = [
  {
    id: "364951",
    title: "Daddy Cool",
    artist: "Boney M.",
    year: 1976,
    cover:
      "https://cdn-images.dzcdn.net/images/cover/c2ecc5f062629f42115e28f9a2b6ccd0/250x250-000000-80-0-0.jpg",
  },
  {
    id: "665714672",
    title: "Message In A Bottle",
    artist: "The Police",
    year: 1979,
    cover:
      "https://cdn-images.dzcdn.net/images/cover/b11b98eb4bea1c8abcff67eee2a7eeb7/250x250-000000-80-0-0.jpg",
  },
  {
    id: "2173954687",
    title: "Running Up That Hill",
    artist: "Kate Bush",
    year: 1985,
    cover:
      "https://cdn-images.dzcdn.net/images/cover/22fedaf5d2b0ac8977b93bc1db7a4a2a/250x250-000000-80-0-0.jpg",
  },
  {
    id: "4298172",
    title: "Voyage voyage",
    artist: "Desireless",
    year: 1986,
    cover:
      "https://cdn-images.dzcdn.net/images/cover/3fcbfc72be5ad78fa6277eb5dc5df8d3/250x250-000000-80-0-0.jpg",
  },
  {
    id: "3132726",
    title: "Foule sentimentale",
    artist: "Alain Souchon",
    year: 1993,
    cover:
      "https://cdn-images.dzcdn.net/images/cover/beca67efc4b98663f08e2a3cf4d5c137/250x250-000000-80-0-0.jpg",
  },
  {
    id: "3750996632",
    title: "Lemon Tree",
    artist: "Fools Garden",
    year: 1995,
    cover:
      "https://cdn-images.dzcdn.net/images/cover/31e10efa1be6cda1f97a17b94175f79b/250x250-000000-80-0-0.jpg",
  },
  {
    id: "1092293262",
    title: "Seven Nation Army",
    artist: "The White Stripes",
    year: 2003,
    cover:
      "https://cdn-images.dzcdn.net/images/cover/370483b6b448fafeeff053a1556467da/250x250-000000-80-0-0.jpg",
  },
];

/** Heartbeat of the live connection, answered by Cloudflare without waking the party. */
export const LIVE_PING = "ping";
export const LIVE_PONG = "pong";
