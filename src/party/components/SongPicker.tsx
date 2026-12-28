import { useState } from "react";
import { ArrowLeft, Pause, Play } from "lucide-react";
import type { PartyTheme } from "../../engine/party/config";
import type { PartySong } from "../../engine/party/types";
import type { TrackHit } from "../../providers/deezer/api";
import { useClip } from "../hooks/useClip";
import { useTrackSearch } from "../hooks/useTrackSearch";
import { TextInput } from "./ui";
import { YearConfirm } from "./YearConfirm";

type SongPickerProps = {
  theme: PartyTheme;
  error: string | null;
  isSaving: boolean;
  onSave: (song: PartySong) => void;
  onClose: () => void;
};

export function SongPicker({ theme, error, isSaving, onSave, onClose }: SongPickerProps) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<TrackHit | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const search = useTrackSearch(text);
  const clip = useClip();

  const isPreviewing = (hit: TrackHit): boolean =>
    previewId === hit.id && (clip.status === "playing" || clip.status === "loading");

  const togglePreview = (hit: TrackHit): void => {
    if (isPreviewing(hit)) {
      clip.stop();
      return;
    }
    setPreviewId(hit.id);
    void clip.play(async () => hit.previewUrl);
  };

  const pick = (hit: TrackHit): void => {
    clip.stop();
    setPicked(hit);
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={picked ? () => setPicked(null) : onClose}
          aria-label="Retour"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface"
        >
          <ArrowLeft size={20} strokeWidth={2} aria-hidden="true" />
        </button>
        <h1 className="text-lg font-extrabold">{theme.label}</h1>
      </div>

      {picked ? (
        <YearConfirm
          key={picked.id}
          track={picked}
          error={error}
          isSaving={isSaving}
          onConfirm={(year) => {
            const { id, title, artist, cover } = picked;
            onSave({ id, title, artist, cover, year });
          }}
        />
      ) : (
        <>
          <TextInput
            type="search"
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Titre, artiste"
            aria-label="Rechercher une chanson"
          />
          {search.status === "loading" && <p className="text-sm text-muted">Recherche…</p>}
          {search.status === "error" && (
            <p className="text-sm text-danger">Deezer ne répond pas. Réessaie dans un instant.</p>
          )}
          {search.status === "ready" && search.hits.length === 0 && (
            <p className="text-sm text-muted">Aucune chanson avec un extrait. Essaie autrement.</p>
          )}
          {search.status === "ready" && (
            <ul className="flex flex-col gap-1">
              {search.hits.map((hit) => (
                <li key={hit.id} className="flex items-center gap-2 rounded-xl bg-surface p-2">
                  <button
                    type="button"
                    onClick={() => togglePreview(hit)}
                    aria-label={
                      isPreviewing(hit) ? "Arrêter l'extrait" : `Écouter l'extrait de ${hit.title}`
                    }
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-raised text-accent"
                  >
                    {isPreviewing(hit) ? (
                      <Pause size={18} strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Play size={18} strokeWidth={2} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => pick(hit)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    {hit.cover && (
                      <img src={hit.cover} alt="" className="size-11 shrink-0 rounded-md" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{hit.title}</span>
                      <span className="block truncate text-sm text-muted">{hit.artist}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
