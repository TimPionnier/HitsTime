import { useCallback, useEffect } from "react";
import { Check, Play } from "lucide-react";
import { PARTY_THEMES } from "../../engine/party/config";
import type { GameView, PartyView, PlayerView } from "../../engine/party/view";
import { cn } from "../../lib/cn";
import { getOnePlayback } from "../../providers/deezer/api";
import { GameHeader } from "../components/GameHeader";
import { HostControls } from "../components/HostControls";
import { PartyTimeline } from "../components/PartyTimeline";
import { RevealSummary } from "../components/RevealSummary";
import { Scoreboard } from "../components/Scoreboard";
import { Button, ErrorText } from "../components/ui";
import { useClip, type Clip } from "../hooks/useClip";
import type { PartyConnection } from "../hooks/useParty";
import { currentPage } from "../session";
import { gainsOf } from "./PlayScreen";

type BigScreenProps = { party: PartyConnection & { view: PartyView } };

/** Shared screen: plays the clips and shows nothing a player should not see. */
export function BigScreen({ party }: BigScreenProps) {
  const { view, send, isSending, actionError } = party;
  const { game, players } = view;
  const clip = useClip();
  const { play, stop } = clip;
  const trackId = game?.clipTrackId ?? null;
  const isRoundOver = game?.stage === "roundEnd";

  const playTrack = useCallback(() => {
    if (trackId) void play(async () => (await getOnePlayback(trackId)).previewUrl);
  }, [trackId, play]);

  // At the reveal trackId is null and the clip deliberately keeps playing.
  useEffect(() => playTrack(), [playTrack]);
  useEffect(() => {
    if (isRoundOver) stop();
  }, [isRoundOver, stop]);

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-8 p-8">
      {game ? (
        <>
          <GameHeader game={game} large />
          <Stage game={game} players={players} clip={clip} onPlay={playTrack} />
          <HostControls game={game} isSending={isSending} send={send} />
        </>
      ) : (
        <Lobby view={view} isSending={isSending} onStart={() => void send({ type: "start" })} />
      )}
      <ErrorText>{actionError}</ErrorText>
    </div>
  );
}

type LobbyProps = { view: PartyView; isSending: boolean; onStart: () => void };

function Lobby({ view, isSending, onStart }: LobbyProps) {
  const missing = view.players.filter((player) => player.submittedCount < PARTY_THEMES.length);

  const handleStart = (): void => {
    const names = missing.map((player) => player.name).join(", ");
    const question = `Il manque des chansons à : ${names}. Commencer quand même ?`;
    if (missing.length === 0 || window.confirm(question)) onStart();
  };

  return (
    <>
      <div className="text-center">
        <h1 className="text-5xl font-extrabold">Le défi du réveillon</h1>
        <p className="mt-3 text-xl text-muted">{currentPage().replace(/^https?:\/\//, "")}</p>
        <p className="mt-6 text-8xl font-extrabold tracking-widest text-accent">{view.code}</p>
      </div>
      <ul className="flex flex-wrap justify-center gap-3">
        {view.players.map((player) => (
          <li key={player.id} className="rounded-full bg-surface px-6 py-3 text-xl font-bold">
            {player.name}{" "}
            <span className="text-muted">
              {player.submittedCount}/{PARTY_THEMES.length}
            </span>
          </li>
        ))}
      </ul>
      <Button className="px-10 py-5 text-2xl" disabled={isSending} onClick={handleStart}>
        Commencer la partie
      </Button>
      <p className="text-muted">Branche le son, puis commence quand tout le monde est prêt.</p>
    </>
  );
}

type StageProps = { game: GameView; players: PlayerView[]; clip: Clip; onPlay: () => void };

function Stage({ game, players, clip, onPlay }: StageProps) {
  if (game.stage === "answering") {
    return (
      <>
        <ClipBar clip={clip} onPlay={onPlay} />
        <PartyTimeline cards={game.timeline} />
        <ul className="flex flex-wrap justify-center gap-3" aria-label="Réponses">
          {players.map((player) => (
            <li
              key={player.id}
              className={cn(
                "flex items-center gap-2 rounded-full bg-surface px-5 py-2 text-xl font-bold text-muted",
                player.hasAnswered && "bg-accent text-ground",
              )}
            >
              {player.hasAnswered && <Check size={20} strokeWidth={3} aria-label="A répondu" />}
              {player.name}
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      {game.reveal && <RevealSummary reveal={game.reveal} players={players} large />}
      <PartyTimeline cards={game.timeline} newId={game.reveal?.song.id} />
      <div className="w-full max-w-2xl">
        <Scoreboard
          players={players}
          meId={null}
          gains={game.reveal ? gainsOf(game.reveal.results) : undefined}
          showRound={game.stage === "roundEnd"}
          large={game.stage === "roundEnd"}
        />
      </div>
    </>
  );
}

function ClipBar({ clip, onPlay }: { clip: Clip; onPlay: () => void }) {
  if (clip.status === "blocked" || clip.status === "error") {
    return (
      <div className="flex flex-col items-center gap-3">
        {clip.status === "error" && (
          <p className="text-xl font-bold text-danger">
            Extrait indisponible. Réessaie, ou passe la chanson.
          </p>
        )}
        <Button className="px-8 py-4 text-xl" onClick={onPlay}>
          <Play size={24} strokeWidth={2} aria-hidden="true" />
          Lancer l'extrait
        </Button>
      </div>
    );
  }
  return (
    <div className="flex w-full max-w-xl flex-col items-center gap-3">
      <div className="h-3 w-full overflow-hidden rounded-full bg-raised">
        <div
          className="h-full bg-accent transition-[width] duration-200"
          style={{ width: `${clip.status === "done" ? 100 : clip.progress * 100}%` }}
        />
      </div>
      <p className="text-lg font-bold text-muted">
        {clip.status === "done" ? "Extrait terminé : à vous de répondre" : "Une seule écoute"}
      </p>
    </div>
  );
}
