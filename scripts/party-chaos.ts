// Plays a whole party with the site's real connection code while its network misbehaves.
//
//   npx vite-node scripts/party-chaos.ts [-- --server http://127.0.0.1:8787] [--mode chaos] [--themes 6]
//
// Modes: chaos (default), calm (healthy network), blocked (WebSockets refused),
// restart (the server may stop and come back: tolerated, and played at a human pace).
// Every player goes through a local relay that cuts, freezes or blocks connections at random.
// Fails if a player misses a step for too long, sees a secret, or if the game does not finish.
import { createServer, connect as tcpConnect, type AddressInfo, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { parseArgs } from "node:util";
import type { PartyView } from "../src/engine/party/view";
import { startLiveLink } from "../src/party/liveLink";

const { values: options } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    server: { type: "string", default: "http://127.0.0.1:8787" },
    mode: { type: "string", default: "chaos" },
    themes: { type: "string", default: "6" },
  },
});

const SERVER = new URL(options.server);
const NAMES = ["Ana", "Bob", "Cleo", "Dan", "Eve"];
const THEMES = ["love", "teen", "guilty", "dance", "childhood", "tears"].slice(
  0,
  Number(options.themes),
);
const TIME_LIMIT_MS = 80_000;
const FAULT_EVERY_MS = 2_500;
const FREEZE_MS = 7_000;
/** Recovery: a read frozen by the fault gives up after 6 s, the next one starts 1.5 s later. */
const MAX_LAG_MS = { calm: 1_000, blocked: 5_000, restart: 25_000 }[options.mode] ?? 10_000;

type Relay = {
  origin: string;
  cut: () => void;
  freeze: (ms: number) => void;
  close: () => void;
  faultEndedAt: number;
};

/** TCP relay to the server. Frozen, it keeps connections open and drops what they carry. */
async function startRelay(): Promise<Relay> {
  const pairs = new Set<{ near: Socket; far: Socket; isDead: boolean }>();
  let frozenUntil = 0;
  const isSecure = SERVER.protocol === "https:";
  const port = Number(SERVER.port) || (isSecure ? 443 : 80);

  const relay = createServer((near) => {
    const far = isSecure
      ? tlsConnect({ host: SERVER.hostname, port, servername: SERVER.hostname })
      : tcpConnect({ host: SERVER.hostname, port });
    const pair = { near, far, isDead: Date.now() < frozenUntil };
    pairs.add(pair);
    const end = (): void => {
      pairs.delete(pair);
      near.destroy();
      far.destroy();
    };
    near.on("data", (data) => {
      if (pair.isDead) return;
      // The edge routes on Host, which names the relay here. WebSocket frames never match.
      const text = data.toString("latin1");
      if (!/^(GET|POST) /.test(text)) return void far.write(data);
      if (options.mode === "blocked" && /^upgrade: websocket/im.test(text)) return end();
      far.write(Buffer.from(text.replace(/^host: .*$/im, `Host: ${SERVER.host}`), "latin1"));
    });
    far.on("data", (data) => void (pair.isDead || near.write(data)));
    for (const socket of [near, far]) socket.on("error", end).on("close", end);
  });
  await new Promise<void>((resolve) => relay.listen(0, "127.0.0.1", resolve));
  const { port: relayPort } = relay.address() as AddressInfo; // a TCP server's address

  const self: Relay = {
    faultEndedAt: 0,
    origin: `http://127.0.0.1:${relayPort}`,
    cut: () => {
      self.faultEndedAt = Math.max(self.faultEndedAt, Date.now());
      pairs.forEach((pair) => pair.near.destroy());
    },
    freeze: (ms) => {
      frozenUntil = Date.now() + ms;
      self.faultEndedAt = frozenUntil;
      pairs.forEach((pair) => (pair.isDead = true));
    },
    close: () => {
      pairs.forEach((pair) => pair.near.destroy());
      relay.close();
    },
  };
  return self;
}

type Auth = { token?: string; hostKey?: string };
type Reply = { status: number; data: PartyView & { token: string; error?: string } };

async function call(
  origin: string,
  path: string,
  auth: Auth = {},
  body?: unknown,
  signal?: AbortSignal,
): Promise<Reply> {
  const res = await fetch(`${origin}/v1/parties${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(auth.token ? { authorization: `Bearer ${auth.token}` } : {}),
      ...(auth.hostKey ? { "x-host-key": auth.hostKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const text = await res.text();
  if (!text.startsWith("{")) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  return { status: res.status, data: JSON.parse(text) };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const failures: string[] = [];

/** With TRACE=1, tells what each screen went through. */
function trace(name: string, message: string): void {
  if (process.env.TRACE)
    console.log(`${(performance.now() / 1000).toFixed(1)}s ${name}: ${message}`);
}

/** When anybody first saw each version, to measure how late the others were. */
const bornAt = new Map<number, number>();
const lags: number[] = [];

const party = await fetch(`${SERVER.origin}/v1/parties`, { method: "POST" }).then(
  (res) => res.json() as Promise<{ code: string; hostKey: string }>,
);
const { code, hostKey } = party;
const actions = `/${code}/actions`;

const titles = new Map<string, string>();
const players: { name: string; token: string }[] = [];
for (const [i, name] of NAMES.entries()) {
  const joined = await call(SERVER.origin, actions, {}, { type: "join", name, pin: "9999" });
  const { token } = joined.data;
  players.push({ name, token });
  for (const [j, themeId] of THEMES.entries()) {
    const n = i * THEMES.length + j;
    const letter = (value: number): string => String.fromCharCode(65 + value).repeat(4);
    const title = `Song${letter(n % 26)}${letter(Math.floor(n / 26))}`;
    titles.set(title, name);
    const song = { id: String(n + 1), title, artist: title, year: 1960 + n };
    const saved = await call(SERVER.origin, actions, { token }, { type: "submit", themeId, song });
    if (saved.status !== 200) throw new Error(`submit: ${saved.data.error}`);
  }
}

type Screen = { name: string; view: PartyView | null; pushes: number; stop: () => void };

function follow(name: string, auth: Auth, relay: Relay, onView: (view: PartyView) => void): Screen {
  const screen: Screen = { name, view: null, pushes: 0, stop: () => undefined };
  const link = startLiveLink({
    auth,
    readView: async (signal) => {
      const startedAt = Date.now();
      const { status, data } = await call(relay.origin, `/${code}`, auth, undefined, signal).catch(
        (error: Error) => {
          trace(name, `read failed after ${Date.now() - startedAt} ms: ${error.message}`);
          throw error;
        },
      );
      if (Date.now() - startedAt > 2_000) trace(name, `slow read: ${Date.now() - startedAt} ms`);
      if (status !== 200) throw new Error(String(status));
      return data;
    },
    openSocket: () => {
      const url = `${relay.origin.replace("http", "ws")}/v1/parties/${code}/live`;
      const socket = new WebSocket(url);
      socket.addEventListener("message", (event) => {
        if (event.data !== "pong") screen.pushes++;
      });
      return socket;
    },
    onView: (view) => {
      if (screen.view && screen.view.version > view.version) return;
      if (screen.view?.version !== view.version) {
        if (!bornAt.has(view.version)) bornAt.set(view.version, Date.now());
        // Nobody can be up to date during a fault: what counts is how fast they recover.
        const lag = Date.now() - Math.max(bornAt.get(view.version) ?? 0, relay.faultEndedAt);
        lags.push(Math.max(0, lag));
        if (lag > 5_000) trace(name, `saw version ${view.version} ${lag} ms late`);
      }
      screen.view = view;
      checkSecrets(name, view);
      onView(view);
    },
    onReadError: () => undefined,
  });
  screen.stop = link.stop;
  return screen;
}

/** A title may only reach its owner, or everybody once it was revealed. */
function checkSecrets(name: string, view: PartyView): void {
  if (view.phase === "finished") return;
  const { game } = view;
  // Everything but the viewer's own picks and what the game has revealed.
  const text = JSON.stringify({
    ...view,
    mySongs: null,
    game: game && { ...game, timeline: null, reveal: null },
  });
  for (const [title] of titles) {
    if (text.includes(title)) failures.push(`${name} saw ${title} too early`);
  }
  for (const song of Object.values(view.mySongs)) {
    if (titles.get(song.title) !== name) failures.push(`${name} received a pick of someone else`);
  }
}

const relays = await Promise.all([...players, null].map(() => startRelay()));
const answered = new Set<string>();

const screens = players.map(({ name, token }, i) =>
  follow(name, { token }, relays[i], (view) => {
    const { game } = view;
    if (view.phase !== "playing" || game?.stage !== "answering" || game.myAnswer) return;
    const key = `${name}:${game.step}`;
    if (answered.has(key)) return;
    answered.add(key);
    // Like a person whose tap failed: try again as long as the song is on.
    void (async () => {
      const answer = { index: 0, title: "", artist: "", ownerId: null };
      for (let attempt = 0; attempt < 80; attempt++) {
        const abort = AbortSignal.timeout(3_000);
        const reply = await call(
          relays[i].origin,
          actions,
          { token },
          { type: "answer", step: game.step, answer },
          abort,
        ).catch(() => null);
        if (reply) return;
        await sleep(300);
      }
      failures.push(`${name} could not answer step ${game.step}`);
    })();
  }),
);
const big = follow("screen", { hostKey }, relays[NAMES.length], () => undefined);

/** Watches the truth directly, and plays the host. */
async function runHost(): Promise<void> {
  let last = 0;
  const startedAt = Date.now();
  await call(SERVER.origin, actions, { hostKey }, { type: "start" });
  /** Null while the server is away. */
  const ask = (path: string, body?: unknown): Promise<Reply | null> =>
    call(SERVER.origin, path, { hostKey }, body, AbortSignal.timeout(3_000)).catch(() => null);
  while (Date.now() - startedAt < TIME_LIMIT_MS) {
    const view = (await ask(`/${code}`))?.data;
    if (!view?.version) {
      await sleep(200);
      continue;
    }
    if (view.version !== last) {
      last = view.version;
      if (!bornAt.has(last)) bornAt.set(last, Date.now());
    }
    if (view.phase === "finished") return;
    if (view.game && view.game.stage !== "answering") {
      await sleep(options.mode === "calm" ? 60 : 250);
      await ask(actions, { type: "next", step: view.game.step });
    }
    await sleep(SERVER.hostname === "127.0.0.1" ? 40 : 250);
  }
  failures.push(`the game did not finish in time (version ${last})`);
}

const chaos =
  options.mode !== "chaos"
    ? undefined
    : setInterval(() => {
        const relay = relays[Math.floor(Math.random() * relays.length)];
        if (Math.random() < 0.6) relay.cut();
        else relay.freeze(FREEZE_MS);
      }, FAULT_EVERY_MS);

const begin = Date.now();
await runHost();
clearInterval(chaos);
const deadline = Date.now() + MAX_LAG_MS;
const everybody = [...screens, big];
while (Date.now() < deadline && everybody.some((s) => s.view?.phase !== "finished"))
  await sleep(50);
for (const { name, view } of everybody) {
  if (view?.phase !== "finished") failures.push(`${name} never saw the podium`);
}
everybody.forEach((screen) => screen.stop());
relays.forEach((relay) => relay.close());

lags.sort((a, b) => a - b);
const at = (share: number): number => lags[Math.floor((lags.length - 1) * share)] ?? 0;
if (at(1) > MAX_LAG_MS) failures.push(`a screen was ${at(1)} ms late`);
console.log(`${options.mode}: ${Math.round((Date.now() - begin) / 1000)} s`);
console.log(`lag ms: median ${at(0.5)}, 95% ${at(0.95)}, max ${at(1)} (${lags.length} updates)`);
console.log(`pushes: ${everybody.map((s) => `${s.name} ${s.pushes}`).join(", ")}`);
console.log(failures.length ? `FAILED\n${[...new Set(failures)].join("\n")}` : "OK");
process.exit(failures.length ? 1 : 0);
