import { LIVE_PING, LIVE_PONG } from "../engine/party/config";
import type { PartyView } from "../engine/party/view";
import type { PartyAuth } from "./client";

/** Reading pace while there is no working live connection. */
export const FAST_POLL_MS = 1_500;
/** Safety net while the live connection works, should a push ever get lost. */
export const SLOW_POLL_MS = 10_000;
export const HEARTBEAT_MS = 3_000;
/** Two missed heartbeats: the connection is considered dead, even if it looks open. */
export const SILENCE_MS = 5_500;
/** Connecting may take long on a weak network; fast reads carry on meanwhile. */
export const CONNECT_TIMEOUT_MS = 10_000;
/** An unanswered read must not hold the next one back on a frozen network. */
export const READ_TIMEOUT_MS = 6_000;
export const MIN_RETRY_MS = 1_000;
export const MAX_RETRY_MS = 15_000;

export type LinkSocket = Pick<
  WebSocket,
  "send" | "close" | "onopen" | "onmessage" | "onclose" | "onerror"
>;

export type LiveLinkOptions = {
  auth: PartyAuth;
  readView: (signal: AbortSignal) => Promise<PartyView>;
  openSocket: () => LinkSocket;
  onView: (view: PartyView) => void;
  /** Reading failed while the live connection was down too. */
  onReadError: (error: unknown) => void;
};

export type LiveLink = {
  /** To call when the page is shown again or the network is back. */
  wake: () => void;
  stop: () => void;
};

/**
 * Keeps a party's view up to date. The server pushes changes over a WebSocket;
 * plain reads run fast whenever that connection is not proven to work, so that
 * the game goes on at the former pace on a network that blocks or drops it.
 */
export function startLiveLink(options: LiveLinkOptions): LiveLink {
  let isStopped = false;
  let socket: LinkSocket | null = null;
  let isLive = false;
  let lastHeardAt = 0;
  let retryMs = MIN_RETRY_MS;
  let readId = 0;
  let readAbort: AbortController | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const schedulePoll = (): void => {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(() => void read(), isLive ? SLOW_POLL_MS : FAST_POLL_MS);
  };

  const read = async (): Promise<void> => {
    clearTimeout(pollTimer);
    readAbort?.abort();
    const id = ++readId;
    const abort = new AbortController();
    readAbort = abort;
    const timeout = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    try {
      const view = await options.readView(abort.signal);
      if (!isStopped && id === readId) options.onView(view);
    } catch (error) {
      if (!isStopped && id === readId && !isLive) options.onReadError(error);
    } finally {
      clearTimeout(timeout);
      if (!isStopped && id === readId) schedulePoll();
    }
  };

  const connect = (): void => {
    clearTimeout(retryTimer);
    let opened: LinkSocket;
    try {
      opened = options.openSocket();
    } catch {
      scheduleRetry();
      return;
    }
    socket = opened;
    lastHeardAt = Date.now();
    opened.onopen = () => opened.send(JSON.stringify({ type: "hello", ...options.auth }));
    opened.onmessage = ({ data }) => {
      if (socket !== opened) return;
      lastHeardAt = Date.now();
      if (data === LIVE_PONG) return;
      const view = parseView(data);
      if (!view) return;
      retryMs = MIN_RETRY_MS;
      if (!isLive) {
        isLive = true;
        schedulePoll();
      }
      options.onView(view);
    };
    const handleLoss = (): void => {
      if (socket === opened) drop();
    };
    opened.onclose = handleLoss;
    opened.onerror = handleLoss;
  };

  const scheduleRetry = (): void => {
    clearTimeout(retryTimer);
    // Spread out, so that phones cut off together do not all come back together.
    retryTimer = setTimeout(connect, retryMs * (0.5 + Math.random() / 2));
    retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
  };

  const discard = (): void => {
    const old = socket;
    socket = null;
    isLive = false;
    try {
      old?.close();
    } catch {
      return; // Some browsers refuse to close a socket that is still connecting.
    }
  };

  const drop = (): void => {
    const wasLive = isLive;
    discard();
    scheduleRetry();
    if (wasLive) void read();
  };

  const checkHeartbeat = (): void => {
    if (!socket) return;
    if (Date.now() - lastHeardAt > (isLive ? SILENCE_MS : CONNECT_TIMEOUT_MS)) {
      drop();
      return;
    }
    if (!isLive) return;
    try {
      socket.send(LIVE_PING);
    } catch {
      drop();
    }
  };

  const heartbeat = setInterval(checkHeartbeat, HEARTBEAT_MS);
  void read();
  connect();

  return {
    wake: () => {
      if (isStopped) return;
      // A sleeping phone may have lost its connection without being told: start afresh.
      discard();
      retryMs = MIN_RETRY_MS;
      connect();
      void read();
    },
    stop: () => {
      isStopped = true;
      clearInterval(heartbeat);
      clearTimeout(pollTimer);
      clearTimeout(retryTimer);
      readAbort?.abort();
      discard();
    },
  };
}

function parseView(data: unknown): PartyView | null {
  if (typeof data !== "string") return null;
  try {
    const view: unknown = JSON.parse(data);
    const isView = typeof view === "object" && view !== null && "version" in view;
    // Sent by our own Worker, from the very type imported here.
    return isView ? (view as PartyView) : null;
  } catch {
    return null;
  }
}
