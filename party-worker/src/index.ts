/**
 * Server of the New Year's Eve party game (see party-worker/README.md).
 *
 *   POST /v1/parties               -> { code, hostKey }
 *   GET  /v1/parties/:code         -> what the caller may see of the party
 *   GET  /v1/parties/:code/live    -> WebSocket pushing that same view at every change
 *   POST /v1/parties/:code/actions -> one action, answers with the new view
 */
import type { Env } from "./env";
import { errorResponse, json } from "./http";

export { Party } from "./party";

const MAX_BODY_BYTES = 4_096;
/** No I, L, O, 0 or 1: codes are read aloud and typed on phones. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;
const CODE_ATTEMPTS = 5;
const PARTY_PATH = /^\/v1\/parties\/([A-Z0-9]{5})(\/actions|\/live)?$/;

function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  const allowed = env.ALLOWED_ORIGINS.split(",").map((entry) => entry.trim());
  return {
    ...(origin !== null && allowed.includes(origin)
      ? { "access-control-allow-origin": origin }
      : {}),
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization,x-host-key",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

function partyStub(env: Env, code: string) {
  return env.PARTY.get(env.PARTY.idFromName(code));
}

async function createParty(env: Env): Promise<Response> {
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const code = newCode();
    const url = `https://party/create?code=${code}`;
    const res = await partyStub(env, code).fetch(new Request(url, { method: "POST" }));
    if (res.ok) return res;
  }
  return json({ error: "server_error" }, 500);
}

async function route(req: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(req.url);
  if (req.method === "POST" && pathname === "/v1/parties") return createParty(env);

  const match = PARTY_PATH.exec(pathname);
  const expectedMethod = match?.[2] === "/actions" ? "POST" : "GET";
  if (!match || req.method !== expectedMethod) return errorResponse("not_found");
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return errorResponse("bad_request");
  }
  return partyStub(env, match[1]).fetch(req);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(env, req.headers.get("origin"));
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const res = await route(req, env).catch(() => json({ error: "server_error" }, 500));
    // An accepted WebSocket must be returned untouched, or the connection is lost.
    if (res.status === 101) return res;
    const headers = new Headers(res.headers);
    for (const [name, value] of Object.entries(cors)) headers.set(name, value);
    return new Response(res.body, { status: res.status, headers });
  },
};
