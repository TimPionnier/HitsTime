import type { PartyAnswer, PartyError, PartySong } from "../engine/party/types";
import type { PartyView } from "../engine/party/view";

const DEV_PROXY = "/party-api";
const BASE_URL: string | undefined =
  import.meta.env.VITE_PARTY_URL || (import.meta.env.DEV ? DEV_PROXY : undefined);

export const isPartyServerConfigured = BASE_URL !== undefined;

export type PartyAuth = { token?: string; hostKey?: string };

export type PlayerAction =
  | { type: "submit"; themeId: string; song: PartySong | null }
  | { type: "answer"; step: number; answer: PartyAnswer };

export type HostAction =
  | { type: "start" }
  | { type: "remove"; playerId: string }
  | { type: "reveal" | "skip" | "next"; step: number };

type RequestError = PartyError | "server_error" | "network";

const MESSAGES: Record<RequestError, string> = {
  bad_request: "Cette demande n'est pas valide.",
  not_found: "Aucune partie avec ce code.",
  unauthorized: "Tu n'as pas accès à cette action.",
  bad_name: "Choisis un prénom de 20 caractères maximum.",
  bad_pin_format: "Le code secret doit faire 4 chiffres.",
  wrong_pin: "Ce prénom est déjà pris, et le code secret ne correspond pas.",
  locked: "Trop d'essais. Réessaie dans 5 minutes.",
  party_full: "La partie est complète.",
  already_started: "La partie a déjà commencé.",
  not_started: "La partie n'a pas encore commencé.",
  duplicate_song: "Tu as déjà choisi cette chanson pour un autre thème.",
  not_enough_players: "Il faut au moins 2 joueurs.",
  not_enough_songs: "Il faut au moins 3 chansons.",
  already_answered: "Ta réponse est déjà enregistrée.",
  stale_step: "La partie a avancé entre-temps.",
  server_error: "Le serveur a un problème. Réessaie.",
  network: "Connexion impossible. Vérifie ton réseau.",
};

export class PartyRequestError extends Error {
  constructor(readonly code: RequestError) {
    super(MESSAGES[code]);
  }
}

function isKnownError(code: unknown): code is RequestError {
  return typeof code === "string" && code in MESSAGES;
}

/** On a frozen network, a tap must fail visibly instead of leaving its button disabled. */
const REQUEST_TIMEOUT_MS = 10_000;

function timeoutSignal(): AbortSignal {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  return abort.signal;
}

async function request<T>(
  path: string,
  auth: PartyAuth,
  body?: unknown,
  signal: AbortSignal = timeoutSignal(),
): Promise<T> {
  const headers: Record<string, string> = {};
  if (auth.token) headers.authorization = `Bearer ${auth.token}`;
  if (auth.hostKey) headers["x-host-key"] = auth.hostKey;
  if (body !== undefined) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/v1/parties${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch {
    throw new PartyRequestError("network");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new PartyRequestError(isKnownError(data?.error) ? data.error : "server_error");
  // Our own Worker produced this body, from the very types imported here.
  return data as T;
}

export function createParty(): Promise<{ code: string; hostKey: string }> {
  return request("", {}, {});
}

export function joinParty(code: string, name: string, pin: string): Promise<{ token: string }> {
  return request(`/${code}/actions`, {}, { type: "join", name, pin });
}

export function fetchParty(
  code: string,
  auth: PartyAuth,
  signal?: AbortSignal,
): Promise<PartyView> {
  return request(`/${code}`, auth, undefined, signal);
}

/** The credentials follow in the first message: a WebSocket address ends up in logs. */
export function openLiveSocket(code: string): WebSocket {
  const url = new URL(`${BASE_URL}/v1/parties/${code}/live`, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return new WebSocket(url);
}

export function sendAction(
  code: string,
  auth: PartyAuth,
  action: PlayerAction | HostAction,
): Promise<PartyView> {
  return request(`/${code}/actions`, auth, action);
}

export function errorMessage(error: unknown): string {
  return error instanceof PartyRequestError ? error.message : MESSAGES.server_error;
}
