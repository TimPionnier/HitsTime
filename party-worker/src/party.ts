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
} from "../../src/engine/party/state";
import type { PartyState } from "../../src/engine/party/types";
import { viewFor, type Viewer } from "../../src/engine/party/view";
import { parseAction, type PartyAction } from "./actions";
import type { PartyObjectState } from "./env";
import { errorResponse, json } from "./http";

const STATE_KEY = "party";
/** Parties hold first names and tastes: they are erased a month after creation. */
const RETENTION_MS = 30 * 86_400_000;

type JoinAction = Extract<PartyAction, { type: "join" }>;
type GameAction = Exclude<PartyAction, JoinAction>;

function viewerOf(req: Request, state: PartyState): Viewer {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const player = token ? state.players.find((other) => other.token === token) : undefined;
  return {
    playerId: player?.id ?? null,
    isHost: req.headers.get("x-host-key") === state.hostKey,
  };
}

function applyAction(state: PartyState, viewer: Viewer, action: GameAction): PartyResult {
  if (action.type === "submit" || action.type === "answer") {
    if (viewer.playerId === null) return { ok: false, error: "unauthorized" };
    return action.type === "submit"
      ? submitSong(state, viewer.playerId, action.themeId, action.song)
      : answerSong(state, viewer.playerId, action.step, action.answer);
  }
  if (!viewer.isHost) return { ok: false, error: "unauthorized" };
  switch (action.type) {
    case "remove":
      return removePlayer(state, action.playerId);
    case "start":
      return startParty(state, Math.random);
    case "reveal":
      return forceReveal(state, action.step);
    case "skip":
      return skipSong(state, action.step);
    case "next":
      return advance(state, action.step);
  }
}

/** One party. The rules live in src/engine/party: this only stores and serves. */
export class Party {
  constructor(private readonly ctx: PartyObjectState) {}

  async fetch(req: Request): Promise<Response> {
    const { pathname, searchParams } = new URL(req.url);
    if (pathname === "/create") return this.create(searchParams.get("code") ?? "");

    // Parsed first: no await on the network may sit between reading and writing the state.
    const body: unknown = req.method === "POST" ? await req.json().catch(() => null) : null;
    const state = await this.ctx.storage.get<PartyState>(STATE_KEY);
    if (!state) return errorResponse("not_found");

    const viewer = viewerOf(req, state);
    if (req.method === "GET") return json(viewFor(state, viewer));

    const action = parseAction(body, new Date().getUTCFullYear());
    if (!action) return errorResponse("bad_request");
    if (action.type === "join") return this.join(state, action);

    const result = applyAction(state, viewer, action);
    if (!result.ok) return errorResponse(result.error);
    await this.ctx.storage.put(STATE_KEY, result.state);
    return json(viewFor(result.state, viewer));
  }

  /** Erases the party when its retention is over. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  private async create(code: string): Promise<Response> {
    if (await this.ctx.storage.get(STATE_KEY)) return json({ error: "code_taken" }, 409);
    const hostKey = crypto.randomUUID();
    await this.ctx.storage.put(STATE_KEY, createParty(code, hostKey));
    await this.ctx.storage.setAlarm(Date.now() + RETENTION_MS);
    return json({ code, hostKey });
  }

  private async join(state: PartyState, action: JoinAction): Promise<Response> {
    const result = joinParty(state, {
      name: action.name,
      pin: action.pin,
      newId: crypto.randomUUID(),
      newToken: crypto.randomUUID(),
      now: Date.now(),
    });
    await this.ctx.storage.put(STATE_KEY, result.state);
    return result.ok ? json({ token: result.token }) : errorResponse(result.error);
  }
}
