import { MIN_YEAR } from "../../src/engine/party/config";
import type { PartyAnswer, PartySong } from "../../src/engine/party/types";

export type PartyAction =
  | { type: "join"; name: string; pin: string }
  | { type: "submit"; themeId: string; song: PartySong | null }
  | { type: "remove"; playerId: string }
  | { type: "start" }
  | { type: "answer"; step: number; answer: PartyAnswer }
  | { type: "reveal" | "skip" | "next"; step: number };

const MAX_TEXT_LENGTH = 200;
const TRACK_ID = /^\d{1,15}$/;
const COVER_HOST = /(^|\.)dzcdn\.net$/;

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_TEXT_LENGTH;
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

/** Every player's browser loads the covers, so only Deezer's image host is accepted. */
function parseCover(value: unknown): string | undefined {
  if (!isText(value) || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" && COVER_HOST.test(url.hostname) ? value : undefined;
}

function parseSong(value: unknown, currentYear: number): PartySong | null {
  if (!isFields(value)) return null;
  const { id, title, artist, year, cover } = value;
  if (!isText(id) || !TRACK_ID.test(id)) return null;
  if (!isText(title) || !isText(artist) || !title.trim() || !artist.trim()) return null;
  if (!isInteger(year) || year < MIN_YEAR || year > currentYear) return null;
  return { id, title: title.trim(), artist: artist.trim(), year, cover: parseCover(cover) };
}

function parseAnswer(value: unknown): PartyAnswer | null {
  if (!isFields(value)) return null;
  const { index, title, artist, ownerId } = value;
  if (!isInteger(index) || !isText(title) || !isText(artist)) return null;
  if (ownerId !== null && !isText(ownerId)) return null;
  return { index, title, artist, ownerId };
}

export type LiveHello = { token?: string; hostKey?: string };

/** First message of a live connection: browsers cannot put headers on a WebSocket. */
export function parseHello(message: unknown): LiveHello | null {
  if (!isText(message)) return null;
  let body: unknown;
  try {
    body = JSON.parse(message);
  } catch {
    return null;
  }
  if (!isFields(body) || body.type !== "hello") return null;
  const { token, hostKey } = body;
  return { ...(isText(token) ? { token } : {}), ...(isText(hostKey) ? { hostKey } : {}) };
}

/** Turns an untrusted body into an action, or null. */
export function parseAction(body: unknown, currentYear: number): PartyAction | null {
  if (!isFields(body)) return null;
  switch (body.type) {
    case "join":
      return isText(body.name) && isText(body.pin)
        ? { type: "join", name: body.name, pin: body.pin }
        : null;
    case "submit": {
      if (!isText(body.themeId)) return null;
      if (body.song === null) return { type: "submit", themeId: body.themeId, song: null };
      const song = parseSong(body.song, currentYear);
      return song && { type: "submit", themeId: body.themeId, song };
    }
    case "remove":
      return isText(body.playerId) ? { type: "remove", playerId: body.playerId } : null;
    case "start":
      return { type: "start" };
    case "answer": {
      const answer = parseAnswer(body.answer);
      return answer && isInteger(body.step) ? { type: "answer", step: body.step, answer } : null;
    }
    case "reveal":
    case "skip":
    case "next":
      return isInteger(body.step) ? { type: body.type, step: body.step } : null;
    default:
      return null;
  }
}
