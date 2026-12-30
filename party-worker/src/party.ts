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
import { LIVE_PING, LIVE_PONG } from "../../src/engine/party/config";
import { parseAction, parseHello, type LiveHello, type PartyAction } from "./actions";
import type { LiveSocket, PartyObjectState } from "./env";
import { errorResponse, json } from "./http";

const STATE_KEY = "party";
/** Parties hold first names and tastes: they are erased a month after creation. */
const RETENTION_MS = 30 * 86_400_000;

type JoinAction = Extract<PartyAction, { type: "join" }>;
type GameAction = Exclude<PartyAction, JoinAction>;

/** Far above a dozen players on two devices; more would only be abuse. */
const MAX_LIVE_SOCKETS = 60;
const CLOSE_NORMAL = 1000;
const CLOSE_POLICY = 1008;

function viewerOf(state: PartyState, { token, hostKey }: LiveHello): Viewer {
  const player = token ? state.players.find((other) => other.token === token) : undefined;
  return { playerId: player?.id ?? null, isHost: hostKey === state.hostKey };
}

function credentialsOf(req: Request): LiveHello {
  return {
    token: req.headers.get("authorization")?.replace(/^Bearer /, ""),
    hostKey: req.headers.get("x-host-key") ?? undefined,
  };
}

/** Never throws: a phone that has just gone must not fail somebody else's action. */
function sendView(socket: LiveSocket, state: PartyState, viewer: Viewer): void {
  try {
    socket.send(JSON.stringify(viewFor(state, viewer)));
  } catch {
    closeSocket(socket, CLOSE_NORMAL);
  }
}

function closeSocket(socket: LiveSocket, code: number): void {
  try {
    socket.close(code);
  } catch {
    return; // Already closed.
  }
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
  constructor(private readonly ctx: PartyObjectState) {
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LIVE_PING, LIVE_PONG));
  }

  async fetch(req: Request): Promise<Response> {
    const { pathname, searchParams } = new URL(req.url);
    if (pathname === "/create") return this.create(searchParams.get("code") ?? "");

    // Parsed first: no await on the network may sit between reading and writing the state.
    const body: unknown = req.method === "POST" ? await req.json().catch(() => null) : null;
    const state = await this.ctx.storage.get<PartyState>(STATE_KEY);
    if (!state) return errorResponse("not_found");

    if (pathname.endsWith("/live")) return this.openLive(req);

    const viewer = viewerOf(state, credentialsOf(req));
    if (req.method === "GET") return json(viewFor(state, viewer));

    const action = parseAction(body, new Date().getUTCFullYear());
    if (!action) return errorResponse("bad_request");
    if (action.type === "join") return this.join(state, action);

    const result = applyAction(state, viewer, action);
    if (!result.ok) return errorResponse(result.error);
    await this.save(result.state);
    return json(viewFor(result.state, viewer));
  }

  /** Only a hello is expected: actions keep going through HTTP, whose failures are visible. */
  async webSocketMessage(socket: LiveSocket, message: unknown): Promise<void> {
    const hello = parseHello(message);
    const state = await this.ctx.storage.get<PartyState>(STATE_KEY);
    if (!hello || !state) {
      closeSocket(socket, CLOSE_POLICY);
      return;
    }
    const viewer = viewerOf(state, hello);
    socket.serializeAttachment(viewer);
    sendView(socket, state, viewer);
  }

  webSocketClose(socket: LiveSocket): void {
    closeSocket(socket, CLOSE_NORMAL);
  }

  webSocketError(socket: LiveSocket): void {
    closeSocket(socket, CLOSE_NORMAL);
  }

  /** Erases the party when its retention is over. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
    for (const socket of this.ctx.getWebSockets()) closeSocket(socket, CLOSE_NORMAL);
  }

  private openLive(req: Request): Response {
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return errorResponse("bad_request");
    }
    if (this.ctx.getWebSockets().length >= MAX_LIVE_SOCKETS) {
      return json({ error: "too_many_connections" }, 503);
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Stores the state, then sends each connected screen its own filtered view of it. */
  private async save(state: PartyState): Promise<void> {
    await this.ctx.storage.put(STATE_KEY, state);
    for (const socket of this.ctx.getWebSockets()) {
      // Written by webSocketMessage; null until the hello has arrived.
      const viewer = socket.deserializeAttachment() as Viewer | null;
      if (viewer) sendView(socket, state, viewer);
    }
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
    await this.save(result.state);
    return result.ok ? json({ token: result.token }) : errorResponse(result.error);
  }
}
