import { Check, X } from "lucide-react";
import type { AnswerResult } from "../../engine/party/types";
import type { GameView, PartyView } from "../../engine/party/view";
import { cn } from "../../lib/cn";
import { AnswerForm } from "../components/AnswerForm";
import { GameHeader } from "../components/GameHeader";
import { HostControls } from "../components/HostControls";
import { PartyTimeline } from "../components/PartyTimeline";
import { RevealSummary } from "../components/RevealSummary";
import { Scoreboard } from "../components/Scoreboard";
import { ErrorText } from "../components/ui";
import type { PartyConnection } from "../hooks/useParty";

type PlayScreenProps = { party: PartyConnection & { view: PartyView } };

export function PlayScreen({ party }: PlayScreenProps) {
  const { view, send, isSending, actionError } = party;
  const { game, players, meId } = view;
  if (!game) return null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 py-4">
      <GameHeader game={game} />
      {stageContent(view, game, party)}
      {game.stage !== "answering" && (
        <div className="w-full max-w-md px-4">
          <Scoreboard
            players={players}
            meId={meId}
            gains={game.reveal ? gainsOf(game.reveal.results) : undefined}
            showRound={game.stage === "roundEnd"}
          />
        </div>
      )}
      {view.isHost && <HostControls game={game} isSending={isSending} send={send} />}
      <ErrorText>{actionError}</ErrorText>
    </div>
  );
}

export function gainsOf(results: Record<string, AnswerResult>): Record<string, number> {
  return Object.fromEntries(Object.entries(results).map(([id, result]) => [id, result.points]));
}

function stageContent(view: PartyView, game: GameView, party: PlayScreenProps["party"]) {
  const { players, meId } = view;
  if (game.stage === "answering") {
    if (!game.myAnswer) {
      return (
        <AnswerForm
          key={game.step}
          game={game}
          others={players.filter((player) => player.id !== meId)}
          isSending={party.isSending}
          onSubmit={(answer) => void party.send({ type: "answer", step: game.step, answer })}
        />
      );
    }
    const waitingFor = players.filter((player) => !player.hasAnswered);
    return (
      <>
        <PartyTimeline
          cards={game.timeline}
          wrongIds={game.myWrongIds}
          pendingIndex={game.myAnswer.index}
        />
        <p role="status" className="px-4 text-center font-bold text-muted">
          Réponse envoyée. On attend {waitingFor.map((player) => player.name).join(", ")}.
        </p>
      </>
    );
  }

  return (
    <>
      {game.reveal && <RevealSummary reveal={game.reveal} players={players} />}
      {game.reveal && (
        <MyResult result={meId ? game.reveal.results[meId] : undefined} isMine={game.isMine} />
      )}
      <PartyTimeline
        cards={game.timeline}
        wrongIds={game.myWrongIds}
        newId={game.reveal?.song.id}
      />
    </>
  );
}

function MyResult({ result, isMine }: { result: AnswerResult | undefined; isMine: boolean }) {
  if (!result) return <p className="font-bold text-muted">Tu n'as pas répondu.</p>;
  const rows = [
    { label: "Place", found: result.placed },
    { label: "Titre", found: result.titleFound },
    { label: "Artiste", found: result.artistFound },
    ...(isMine ? [] : [{ label: "Qui", found: result.ownerFound }]),
  ];
  return (
    <ul className="flex flex-wrap justify-center gap-2 px-4">
      {rows.map(({ label, found }) => (
        <li
          key={label}
          className={cn(
            "flex items-center gap-1 rounded-full px-3 py-1 text-sm font-bold",
            found ? "bg-accent/15 text-accent" : "bg-danger/15 text-danger",
          )}
        >
          {found ? (
            <Check size={14} strokeWidth={3} aria-label="Trouvé" />
          ) : (
            <X size={14} strokeWidth={3} aria-label="Raté" />
          )}
          {label}
        </li>
      ))}
    </ul>
  );
}
