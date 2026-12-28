import { Eye, SkipForward, StepForward } from "lucide-react";
import { ROUND_COUNT } from "../../engine/party/config";
import type { GameView } from "../../engine/party/view";
import type { SendAction } from "../hooks/useParty";
import { Button } from "./ui";

type HostControlsProps = { game: GameView; isSending: boolean; send: SendAction };

function nextLabel(game: GameView): string {
  if (game.stage === "roundEnd") {
    return game.roundIndex + 1 < ROUND_COUNT ? "Manche suivante" : "Voir le podium";
  }
  return game.songIndex + 1 < game.songCount ? "Chanson suivante" : "Fin de la manche";
}

export function HostControls({ game, isSending, send }: HostControlsProps) {
  const { step } = game;
  if (game.stage !== "answering") {
    return (
      <Button disabled={isSending} onClick={() => void send({ type: "next", step })}>
        <StepForward size={20} strokeWidth={2} aria-hidden="true" />
        {nextLabel(game)}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap justify-center gap-2 text-sm">
      <Button
        variant="quiet"
        disabled={isSending}
        onClick={() => void send({ type: "reveal", step })}
      >
        <Eye size={18} strokeWidth={2} aria-hidden="true" />
        Révéler sans attendre
      </Button>
      <Button
        variant="quiet"
        disabled={isSending}
        onClick={() => void send({ type: "skip", step })}
      >
        <SkipForward size={18} strokeWidth={2} aria-hidden="true" />
        Passer la chanson
      </Button>
    </div>
  );
}
