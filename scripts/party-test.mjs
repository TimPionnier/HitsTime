// Test party: you plus bots, with songs of the main playlist (pool v2).
//
//   node scripts/party-test.mjs [--server http://127.0.0.1:8787]
//                               [--site http://127.0.0.1:5173/reveillon/] [--auto]
//
// Keep it running: the bots answer from here. --auto also plays your part and
// presses "next", to check a whole game unattended.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({
  options: {
    server: { type: "string", default: "http://127.0.0.1:8787" },
    site: { type: "string", default: "http://127.0.0.1:5173/reveillon/" },
    auto: { type: "boolean", default: false },
  },
});

const YOU = "Toi";
const YOUR_PIN = "0000";
const BOTS = ["Alice", "Bruno", "Chloé", "David"];
const THEMES = ["love", "teen", "guilty", "dance", "childhood", "tears"];
const POLL_MS = options.auto ? 50 : 1_500;
const BOT_DELAY_MS = options.auto ? [0, 0] : [5_000, 20_000];
const ODDS = { placement: 0.65, title: 0.5, artist: 0.5, owner: 0.35 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isLucky = (odds) => Math.random() < odds;
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

async function call(path, auth = {}, body) {
  const res = await fetch(`${options.server}/v1/parties${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(auth.token ? { authorization: `Bearer ${auth.token}` } : {}),
      ...(auth.hostKey ? { "x-host-key": auth.hostKey } : {}),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: ${data.error}`);
  return data;
}

async function isPlayable(id) {
  const track = await fetch(`https://api.deezer.com/track/${id}`).then((res) => res.json());
  return track.readable === true && Boolean(track.preview);
}

/** Random playable tracks, all by different artists. */
async function drawSongs(count) {
  const { tracks } = JSON.parse(
    readFileSync(new URL("../src/daily/pools/pool-v2.json", import.meta.url), "utf8"),
  );
  const songs = [];
  const artists = new Set();
  while (songs.length < count) {
    const track = pickOne(tracks);
    if (artists.has(track.artist)) continue;
    artists.add(track.artist);
    if (!(await isPlayable(track.id))) continue;
    const { id, title, artist, year, cover } = track;
    songs.push({ id, title, artist, year, cover });
  }
  return songs;
}

function botAnswer(view, song, botId) {
  const { timeline } = view.game;
  const right = timeline.filter((card) => card.year < song.year).length;
  const others = view.players.filter((player) => player.id !== botId);
  return {
    index: isLucky(ODDS.placement) ? right : Math.floor(Math.random() * (timeline.length + 1)),
    title: isLucky(ODDS.title) ? song.title : "",
    artist: isLucky(ODDS.artist) ? song.artist : "",
    ownerId: isLucky(ODDS.owner) ? song.ownerId : pickOne(others).id,
  };
}

const { code, hostKey } = await call("", {}, {});
const path = `/${code}/actions`;
const songs = await drawSongs((BOTS.length + 1) * THEMES.length);
const songById = new Map();
const robots = [];

for (const [i, name] of [YOU, ...BOTS].entries()) {
  const pin = name === YOU ? YOUR_PIN : "9999";
  const { token } = await call(path, {}, { type: "join", name, pin });
  const { meId } = await call(`/${code}`, { token });
  for (const [j, themeId] of THEMES.entries()) {
    const song = songs[i * THEMES.length + j];
    songById.set(song.id, { ...song, ownerId: meId });
    await call(path, { token }, { type: "submit", themeId, song });
  }
  if (name !== YOU || options.auto) robots.push({ id: meId, token });
}

console.log(`Party ${code} is ready.`);
console.log(`Big screen: ${options.site}?p=${code}&ecran=1#hote=${hostKey}`);
console.log(`Your phone: ${options.site}?p=${code}  (name "${YOU}", code ${YOUR_PIN})`);
if (options.auto) await call(path, { hostKey }, { type: "start" });

let answeredStep = 0;
for (;;) {
  await sleep(POLL_MS);
  const view = await call(`/${code}`, { hostKey }).catch(() => null);
  if (!view) continue;
  if (view.phase === "finished") {
    console.log(view.players.map((player) => `${player.name} ${player.score}`).join(", "));
    break;
  }
  if (!view.game) continue;
  const { step, stage, clipTrackId } = view.game;

  if (stage !== "answering") {
    if (options.auto) await call(path, { hostKey }, { type: "next", step });
    continue;
  }
  if (step === answeredStep) continue;
  answeredStep = step;
  // You may have replaced a song: the bots then simply miss it.
  const song = songById.get(clipTrackId) ?? { year: 1990, title: "", artist: "", ownerId: null };
  const answers = robots.map(async ({ id, token }) => {
    const [min, max] = BOT_DELAY_MS;
    await sleep(min + Math.random() * (max - min));
    // Refused when the host revealed or skipped the song meanwhile.
    await call(path, { token }, { type: "answer", step, answer: botAnswer(view, song, id) }).catch(
      (error) => options.auto && console.error(error.message),
    );
  });
  if (options.auto) await Promise.all(answers);
}
