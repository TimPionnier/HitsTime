import { useEffect, useState, type FormEvent } from "react";
import { MIN_YEAR } from "../../engine/party/config";
import { getTrackYear, type TrackHit } from "../../providers/deezer/api";
import { Button, ErrorText, TextInput } from "./ui";

type YearConfirmProps = {
  track: TrackHit;
  error: string | null;
  isSaving: boolean;
  onConfirm: (year: number) => void;
};

export function YearConfirm({ track, error, isSaving, onConfirm }: YearConfirmProps) {
  const [suggested, setSuggested] = useState<string>("");
  const [typed, setTyped] = useState<string | null>(null);

  useEffect(() => {
    let isStale = false;
    getTrackYear(track.id).then(
      (year) => {
        if (!isStale && year !== null) setSuggested(String(year));
      },
      () => undefined, // No suggestion: the player types the year.
    );
    return () => {
      isStale = true;
    };
  }, [track.id]);

  const text = typed ?? suggested;
  const year = Number(text);
  const isValid = Number.isInteger(year) && year >= MIN_YEAR && year <= new Date().getFullYear();

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    if (isValid) onConfirm(year);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {track.cover && <img src={track.cover} alt="" className="size-24 rounded-xl" />}
        <div className="min-w-0">
          <p className="text-lg font-extrabold">{track.title}</p>
          <p className="text-muted">{track.artist}</p>
        </div>
      </div>
      <label className="flex flex-col gap-2 font-bold">
        Année de sortie originale
        <TextInput
          value={text}
          onChange={(event) => setTyped(event.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          maxLength={4}
          className="text-2xl"
        />
      </label>
      <p className="text-sm text-muted">
        Vérifie-la avec une recherche rapide : Deezer donne souvent la date d'une réédition ou d'une
        compilation. C'est cette année qui compte dans le jeu.
      </p>
      <Button type="submit" disabled={!isValid || isSaving}>
        Valider cette chanson
      </Button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
