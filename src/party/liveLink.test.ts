import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PartyView } from "../engine/party/view";
import {
  CONNECT_TIMEOUT_MS,
  FAST_POLL_MS,
  HEARTBEAT_MS,
  MAX_RETRY_MS,
  READ_TIMEOUT_MS,
  SILENCE_MS,
  SLOW_POLL_MS,
  startLiveLink,
  type LinkSocket,
  type LiveLink,
} from "./liveLink";

const view = (version: number): PartyView => ({ version }) as PartyView; // only field used here

class FakeSocket implements LinkSocket {
  onopen: LinkSocket["onopen"] = null;
  onmessage: LinkSocket["onmessage"] = null;
  onclose: LinkSocket["onclose"] = null;
  onerror: LinkSocket["onerror"] = null;
  sent: string[] = [];
  isClosed = false;
  answersPing = true;
  send(data: string): void {
    this.sent.push(data);
    if (data === "ping" && this.answersPing) this.receive("pong");
  }
  close(): void {
    this.isClosed = true;
  }
  receive(data: unknown): void {
    this.onmessage?.call(null as never, { data } as MessageEvent);
  }
  open(): void {
    this.onopen?.call(null as never, {} as Event);
  }
  fail(): void {
    this.onclose?.call(null as never, {} as CloseEvent);
  }
}

let sockets: FakeSocket[];
let views: number[];
let errors: unknown[];
let readView: ReturnType<typeof vi.fn<(signal: AbortSignal) => Promise<PartyView>>>;
let link: LiveLink;

const lastSocket = (): FakeSocket => sockets[sockets.length - 1];
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const readsDuring = async (ms: number): Promise<number> => {
  const before = readView.mock.calls.length;
  await pass(ms);
  return readView.mock.calls.length - before;
};

function start(openSocket?: () => LinkSocket): void {
  link = startLiveLink({
    auth: { token: "t" },
    readView,
    openSocket:
      openSocket ??
      (() => {
        sockets.push(new FakeSocket());
        return lastSocket();
      }),
    onView: (next) => views.push(next.version),
    onReadError: (error) => errors.push(error),
  });
}

async function startLive(): Promise<void> {
  start();
  lastSocket().open();
  lastSocket().receive(JSON.stringify(view(2)));
  await pass(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  views = [];
  errors = [];
  readView = vi.fn(async () => view(1));
});

afterEach(() => {
  link.stop();
  vi.useRealTimers();
});

describe("startLiveLink", () => {
  it("shows the party at once, without waiting for the live connection", async () => {
    start();
    await pass(0);
    expect(views).toEqual([1]);
  });

  it("identifies itself in the first message, then relays every push", async () => {
    await startLive();
    expect(JSON.parse(lastSocket().sent[0])).toEqual({ type: "hello", token: "t" });
    lastSocket().receive(JSON.stringify(view(3)));
    expect(views).toContain(3);
  });

  it("reads slowly once live, and fast as long as it is not", async () => {
    start();
    lastSocket().open();
    expect(await readsDuring(FAST_POLL_MS * 4)).toBeGreaterThanOrEqual(4);
    lastSocket().receive(JSON.stringify(view(2)));
    expect(await readsDuring(SLOW_POLL_MS * 4)).toBe(4);
  });

  it("goes back to fast reads the moment the connection closes, then reconnects", async () => {
    await startLive();
    const first = lastSocket();
    expect(await readsDuring(0)).toBe(0);
    const before = readView.mock.calls.length;
    first.fail();
    expect(readView.mock.calls.length).toBe(before + 1);
    expect(await readsDuring(FAST_POLL_MS)).toBe(1);
    expect(sockets).toHaveLength(2);
    lastSocket().open();
    lastSocket().receive(JSON.stringify(view(9)));
    expect(views.at(-1)).toBe(9);
    expect(await readsDuring(SLOW_POLL_MS - 1)).toBe(0);
  });

  it("detects a connection that looks open but is dead", async () => {
    await startLive();
    const dead = lastSocket();
    dead.answersPing = false;
    await pass(SILENCE_MS + HEARTBEAT_MS);
    expect(dead.isClosed).toBe(true);
    expect(await readsDuring(FAST_POLL_MS * 2)).toBeGreaterThanOrEqual(2);
    dead.receive(JSON.stringify(view(99)));
    expect(views).not.toContain(99);
  });

  it("keeps a quiet but healthy connection", async () => {
    await startLive();
    await pass(10 * 60_000);
    expect(sockets).toHaveLength(1);
  });

  it("gives up on a connection that never opens or never answers the hello", async () => {
    start();
    await pass(CONNECT_TIMEOUT_MS + HEARTBEAT_MS);
    expect(sockets[0].isClosed).toBe(true);
    lastSocket().open();
    await pass(CONNECT_TIMEOUT_MS + HEARTBEAT_MS);
    expect(sockets.length).toBeGreaterThan(2);
  });

  it("plays on with reads alone where WebSockets are blocked, retrying sparingly", async () => {
    let attempts = 0;
    start(() => {
      attempts++;
      throw new Error("blocked");
    });
    const minutes = 5;
    const reads = await readsDuring(minutes * 60_000);
    expect(reads).toBeGreaterThan((minutes * 60_000) / FAST_POLL_MS - 5);
    expect(attempts).toBeLessThan((minutes * 60_000) / (MAX_RETRY_MS / 2) + 6);
    expect(errors).toEqual([]);
  });

  it("is not held back by a read that never answers", async () => {
    readView.mockImplementationOnce(
      (signal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    start();
    await pass(READ_TIMEOUT_MS + FAST_POLL_MS);
    expect(errors).toHaveLength(1);
    expect(views).toEqual([1]);
  });

  it("reports failed reads only when the live connection is down too", async () => {
    await startLive();
    readView.mockRejectedValue(new Error("offline"));
    await pass(SLOW_POLL_MS * 2);
    expect(errors).toEqual([]);
    lastSocket().fail();
    await pass(0);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("starts afresh when the phone wakes up", async () => {
    await startLive();
    const old = lastSocket();
    expect(await readsDuring(0)).toBe(0);
    const before = readView.mock.calls.length;
    link.wake();
    expect(readView.mock.calls.length).toBe(before + 1);
    expect(old.isClosed).toBe(true);
    expect(sockets).toHaveLength(2);
    old.fail();
    await pass(MAX_RETRY_MS / 2);
    expect(sockets.length).toBeLessThanOrEqual(3);
  });

  it("ignores messages it does not understand", async () => {
    await startLive();
    const before = views.length;
    for (const data of ["{", "null", "[]", '"x"', new ArrayBuffer(1)]) lastSocket().receive(data);
    expect(views).toHaveLength(before);
  });

  it("does nothing more once stopped", async () => {
    await startLive();
    link.stop();
    link.wake();
    lastSocket().fail();
    expect(await readsDuring(60_000)).toBe(0);
    expect(sockets).toHaveLength(1);
    expect(lastSocket().isClosed).toBe(true);
  });
});
