import type { PartyError } from "../../src/engine/party/types";

const STATUS: Partial<Record<PartyError, number>> = {
  not_found: 404,
  unauthorized: 401,
  wrong_pin: 403,
  locked: 429,
  bad_request: 400,
  bad_name: 400,
  bad_pin_format: 400,
};
const CONFLICT = 409;

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export function errorResponse(error: PartyError): Response {
  return json({ error }, STATUS[error] ?? CONFLICT);
}
