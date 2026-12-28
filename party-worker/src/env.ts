/** Minimal binding types, for the reason given in worker/src/env.ts. */

export type PartyStorage = {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  setAlarm(scheduledTimeMs: number): Promise<void>;
  deleteAll(): Promise<void>;
};

export type PartyObjectState = { storage: PartyStorage };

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
