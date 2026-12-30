# hitstime-party

Server of the New Year's Eve party game (`/reveillon/` on the site, not linked from it).
Friends submit one song per theme beforehand. On the night, a big screen plays the clips and
everyone answers on their phone: slot on the timeline, title, artist, and who chose the song.

- Rules and scoring: `src/engine/party/` (themes, points and round count in `config.ts`).
- UI: `src/party/`. The site reads the Worker's address from `VITE_PARTY_URL`; unset, the
  page says the game is not open yet.
- One Durable Object per party, erased 30 days after its creation.
- Each screen keeps a WebSocket (`GET /v1/parties/:code/live`) on which the server pushes that
  screen's own filtered view after every change. Actions stay plain HTTP. While the socket is down
  or refused, the client reads over HTTP every 1.5 s instead (`src/party/liveLink.ts`).
- `viewFor` (`src/engine/party/view.ts`) is the only way data leaves the server. The organiser
  plays too, so it must never show other players' picks or the current answer.
- The host key opens the big screen and the host buttons. It lives in the browser that created
  the party and in the big screen link: whoever has the link controls the game.

## Test locally

```bash
cd party-worker && npx wrangler@4 dev --port 8787
npm run dev -- --host 0.0.0.0
node scripts/party-test.mjs           # you + 4 bots, songs from the main playlist
node scripts/party-test.mjs --auto    # a whole game, unattended
# A whole game over connections that get cut and frozen (--mode chaos|calm|blocked|restart):
npx vite-node scripts/party-chaos.ts -- --mode chaos --server http://127.0.0.1:8787
```

## Deploy

```bash
cd party-worker
npx wrangler@4 login
npx wrangler@4 deploy
```

Then set the repository variable `VITE_PARTY_URL` to the address printed by the last command
and push to `main`. When a change touches both, deploy the Worker first: the previous site works
with the new Worker. Do not deploy the Worker or the site during a party.
