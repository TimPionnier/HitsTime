/** Minimal binding types, for the reason given in worker/src/env.ts. */

export type PartyStorage = {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  setAlarm(scheduledTimeMs: number): Promise<void>;
  deleteAll(): Promise<void>;
};

/** Server end of a WebSocket. The attachment survives the object's hibernation. */
export type LiveSocket = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
};

export type PartyObjectState = {
  storage: PartyStorage;
  acceptWebSocket(socket: LiveSocket): void;
  getWebSockets(): LiveSocket[];
  setWebSocketAutoResponse(pair: WebSocketRequestResponsePair): void;
};

declare global {
  // Workers runtime globals, missing from the DOM library.
  class WebSocketPair {
    0: WebSocket;
    1: LiveSocket;
  }
  class WebSocketRequestResponsePair {
    constructor(request: string, response: string);
  }
  interface ResponseInit {
    webSocket?: WebSocket;
  }
}

export type PartyStub = { fetch(request: Request): Promise<Response> };

export type PartyNamespace = {
  idFromName(name: string): unknown;
  get(id: unknown): PartyStub;
};

export type Env = {
  PARTY: PartyNamespace;
  /** Comma-separated exact origins allowed to call this Worker. */
  ALLOWED_ORIGINS: string;
};
