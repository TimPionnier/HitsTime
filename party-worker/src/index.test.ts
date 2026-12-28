import { beforeEach, describe, expect, it } from "vitest";
import type { PartyView } from "../../src/engine/party/view";
import type { Env, PartyStorage } from "./env";
import worker, { Party } from "./index";

const ORIGIN = "https://timpionnier.github.io";

class MemoryStorage implements PartyStorage {
  data = new Map<string, unknown>();
  alarm: number | null = null;
  async get<T>(key: string): Promise<T | undefined> {
    return structuredClone(this.data.get(key)) as T | undefined; // storage is untyped by nature
  }
  async put<T>(key: string, value: T): Promise<void> {
    this.data.set(key, structuredClone(value));
  }
  async setAlarm(time: number): Promise<void> {
    this.alarm = time;
  }
  async deleteAll(): Promise<void> {
    this.data.clear();
  }
}

let parties: Map<string, { party: Party; storage: MemoryStorage }>;
let env: Env;

beforeEach(() => {
  parties = new Map();
  env = {
    ALLOWED_ORIGINS: ORIGIN,
    PARTY: {
      idFromName: (name) => name,
      get: (id) => {
        const key = String(id);
        const storage = new MemoryStorage();
        const entry = parties.get(key) ?? { party: new Party({ storage }), storage };
        parties.set(key, entry);
        return entry.party;
      },
    },
  };
});

type Auth = { token?: string; hostKey?: string };

async function call(path: string, body?: unknown, auth: Auth = {}, method?: string) {
  const res = await worker.fetch(
    new Request(`https://api.test${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        origin: ORIGIN,
        ...(auth.token ? { authorization: `Bearer ${auth.token}` } : {}),
        ...(auth.hostKey ? { "x-host-key": auth.hostKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
}

async function create(): Promise<{ code: string; hostKey: string }> {
  return (await call("/v1/parties", {})).data;
}

const TITLES = ["Alpha", "Bravo", "Charlie", "Delta"];
const songAt = (n: number) => ({
  id: String(n + 1),
  title: TITLES[n],
  artist: TITLES[n],
  year: 1980 + n,
  cover: "https://cdn-images.dzcdn.net/x.jpg",
});

describe("party worker", () => {
  it("creates a party that erases itself later", async () => {
    const { code, hostKey } = await create();
    expect(code).toMatch(/^[A-Z2-9]{5}$/);
    expect(hostKey).toBeTruthy();
    const entry = parties.get(code)!;
    expect(entry.storage.alarm).toBeGreaterThan(Date.now());
    await entry.party.alarm();
    expect((await call(`/v1/parties/${code}`)).status).toBe(404);
  });

  it("answers 404 for unknown parties and routes, and only names allowed origins", async () => {
    const missing = await call("/v1/parties/ZZZZZ");
    expect(missing.status).toBe(404);
    expect(missing.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect((await call("/nope")).status).toBe(404);
    const foreign = await worker.fetch(
      new Request("https://api.test/v1/parties", {
        method: "OPTIONS",
        headers: { origin: "https://evil.test" },
      }),
      env,
    );
    expect(foreign.status).toBe(204);
    expect(foreign.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("refuses host moves without the host key and player moves without a token", async () => {
    const { code } = await create();
    const path = `/v1/parties/${code}/actions`;
    for (const action of [
      { type: "start" },
      { type: "remove", playerId: "x" },
      { type: "submit", themeId: "love", song: null },
    ]) {
      expect((await call(path, action)).status).toBe(401);
    }
  });

  it("rejects malformed songs and drops covers from other hosts", async () => {
    const { code } = await create();
    const path = `/v1/parties/${code}/actions`;
    const { token } = (await call(path, { type: "join", name: "Ana", pin: "1234" })).data;
    const submit = (song: unknown) =>
      call(path, { type: "submit", themeId: "love", song }, { token });
    for (const bad of [
      { ...songAt(0), year: 3000 },
      { ...songAt(0), id: "javascript:1" },
      { ...songAt(0), title: " " },
      "song",
    ]) {
      expect((await submit(bad)).status).toBe(400);
    }
    const saved = await submit({ ...songAt(0), cover: "https://evil.test/track.gif" });
    expect(saved.status).toBe(200);
    expect((saved.data as PartyView).mySongs.love.cover).toBeUndefined();
  });

  it("counts wrong PINs across requests", async () => {
    const { code } = await create();
    const path = `/v1/parties/${code}/actions`;
    await call(path, { type: "join", name: "Ana", pin: "1234" });
    for (let i = 0; i < 5; i++) {
      expect((await call(path, { type: "join", name: "Ana", pin: "0000" })).status).toBe(403);
    }
    expect((await call(path, { type: "join", name: "Ana", pin: "1234" })).status).toBe(429);
  });

  it("plays a whole game over HTTP", async () => {
    const { code, hostKey } = await create();
    const path = `/v1/parties/${code}/actions`;
    const tokens: string[] = [];
    for (const [i, name] of ["Ana", "Bob"].entries()) {
      const { token } = (await call(path, { type: "join", name, pin: "1234" })).data;
      tokens.push(token);
      for (const [j, themeId] of ["love", "teen"].entries()) {
        await call(path, { type: "submit", themeId, song: songAt(i * 2 + j) }, { token });
      }
    }
    let view: PartyView = (await call(path, { type: "start" }, { hostKey })).data;
    expect(view.game?.clipTrackId).toBeTruthy();

    let moves = 0;
    while (view.phase === "playing" && moves++ < 50) {
      if (view.game?.stage === "answering") {
        const answer = { index: 0, title: "", artist: "", ownerId: null };
        const action = { type: "answer", step: view.game.step, answer };
        // One at a time: MemoryStorage lacks the input gates of a real Durable Object.
        for (const token of tokens) await call(path, action, { token });
      }
      view = (await call(`/v1/parties/${code}`, undefined, { hostKey })).data;
      const next = { type: "next", step: view.game?.step };
      view = (await call(path, next, { hostKey })).data;
    }
    expect(view.phase).toBe("finished");
    expect(view.recap).toHaveLength(4);
  });
});
