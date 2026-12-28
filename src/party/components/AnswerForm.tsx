import { useState } from "react";
import type { PartyAnswer } from "../../engine/party/types";
import type { GameView, PlayerView } from "../../engine/party/view";
import { cn } from "../../lib/cn";
import { PartyTimeline } from "./PartyTimeline";
import { Button, TextInput } from "./ui";

type AnswerFormProps = {
  game: GameView;
  others: PlayerView[];
  isSending: boolean;
  onSubmit: (answer: PartyAnswer) => void;
};

export function AnswerForm({ game, others, isSending, onSubmit }: AnswerFormProps) {
  const [index, setIndex] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [ownerId, setOwnerId] = useState<string | null>(null);

  return (
    <>
      <PartyTimeline
        cards={game.timeline}
        wrongIds={game.myWrongIds}
        pendingIndex={index}
        onPick={setIndex}
      />
      <div className="flex w-full max-w-md flex-col gap-3 px-4">
        <div className="grid grid-cols-2 gap-2">
          <TextInput
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Titre"
            aria-label="Titre"
            maxLength={100}
          />
          <TextInput
            value={artist}
            onChange={(event) => setArtist(event.target.value)}
            placeholder="Artiste"
            aria-label="Artiste"
            maxLength={100}
          />
        </div>
        {game.isMine ? (
          <p className="rounded-xl bg-gold/15 px-4 py-2 text-center text-sm font-bold text-gold">
            C'est ta chanson. Ne te trahis pas !
          </p>
        ) : (
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-muted">Qui l'a choisie ?</legend>
            <div className="flex flex-wrap gap-2">
              {others.map((player) => (
                <button
                  key={player.id}
                  type="button"
                  aria-pressed={ownerId === player.id}
                  onClick={() => setOwnerId(ownerId === player.id ? null : player.id)}
                  className={cn(
                    "min-h-11 rounded-full bg-raised px-4 font-bold",
                    ownerId === player.id && "bg-accent text-ground",
                  )}
                >
                  {player.name}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <Button
          disabled={index === null || isSending}
          onClick={() => index !== null && onSubmit({ index, title, artist, ownerId })}
        >
          {index === null ? "Place d'abord la carte" : "Valider ma réponse"}
        </Button>
      </div>
    </>
  );
}
