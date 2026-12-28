import type { PartyAuth } from "./client";

const KEY_PREFIX = "hitstime.party.";
const CODE_FORMAT = /^[A-Z0-9]{5}$/;
const HOST_FRAGMENT = "hote";

export function loadSession(code: string): PartyAuth {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY_PREFIX + code) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    const { token, hostKey } = saved as Record<string, unknown>; // checked just below
    return {
      ...(typeof token === "string" ? { token } : {}),
      ...(typeof hostKey === "string" ? { hostKey } : {}),
    };
  } catch {
    return {};
  }
}

/** Storage can be refused (private browsing): the PIN then lets the player back in. */
export function saveSession(code: string, auth: PartyAuth): void {
  try {
    localStorage.setItem(KEY_PREFIX + code, JSON.stringify(auth));
  } catch {
    return;
  }
}

export function parseCode(text: string | null): string | null {
  const code = (text ?? "").trim().toUpperCase();
  return CODE_FORMAT.test(code) ? code : null;
}

export type PartyLocation = { code: string | null; isBigScreen: boolean; hostKey: string | null };

export function parseLocation(search: string, hash: string): PartyLocation {
  const params = new URLSearchParams(search);
  return {
    code: parseCode(params.get("p")),
    isBigScreen: params.get("ecran") === "1",
    hostKey: new URLSearchParams(hash.replace(/^#/, "")).get(HOST_FRAGMENT),
  };
}

export function playerLink(page: string, code: string): string {
  return `${page}?p=${code}`;
}

/** The host key travels in the fragment, which browsers never send to a server. */
export function bigScreenLink(page: string, code: string, hostKey: string): string {
  return `${page}?p=${code}&ecran=1#${HOST_FRAGMENT}=${hostKey}`;
}

export function currentPage(): string {
  return `${window.location.origin}${window.location.pathname}`;
}
