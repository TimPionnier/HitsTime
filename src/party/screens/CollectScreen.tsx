import { useState } from "react";
import { ChevronRight, CircleCheck, Plus } from "lucide-react";
import { PARTY_THEMES } from "../../engine/party/config";
import type { PartySong } from "../../engine/party/types";
import type { PartyView } from "../../engine/party/view";
import { HostPanel } from "../components/HostPanel";
import { SongPicker } from "../components/SongPicker";
import { ErrorText } from "../components/ui";
import type { PartyConnection } from "../hooks/useParty";

type CollectScreenProps = {
  party: PartyConnection & { view: PartyView };
  hostKey: string | undefined;
};

export function CollectScreen({ party, hostKey }: CollectScreenProps) {
  const { view, send, isSending, actionError } = party;
  const [openThemeId, setOpenThemeId] = useState<string | null>(null);
  const openTheme = PARTY_THEMES.find((theme) => theme.id === openThemeId);
  const me = view.players.find((player) => player.id === view.meId);
  const missingCount = PARTY_THEMES.length - Object.keys(view.mySongs).length;

  const handleSave = async (themeId: string, song: PartySong): Promise<void> => {
    if (await send({ type: "submit", themeId, song })) setOpenThemeId(null);
  };

  if (openTheme) {
    return (
      <SongPicker
        theme={openTheme}
        error={actionError}
        isSaving={isSending}
        onSave={(song) => void handleSave(openTheme.id, song)}
        onClose={() => setOpenThemeId(null)}
      />
    );
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-6">
      <div>
        <h1 className="text-2xl font-extrabold">Tes chansons, {me?.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Une par thème. Garde-les pour toi : les autres devront deviner qui a choisi quoi.
        </p>
      </div>

      <ul className="flex flex-col gap-2">
        {PARTY_THEMES.map((theme) => {
          const song = view.mySongs[theme.id];
          return (
            <li key={theme.id}>
              <button
                type="button"
                onClick={() => setOpenThemeId(theme.id)}
                className="flex w-full items-center gap-3 rounded-2xl bg-surface p-3 text-left hover:bg-raised"
              >
                {song?.cover ? (
                  <img src={song.cover} alt="" className="size-14 shrink-0 rounded-lg" />
                ) : (
                  <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-raised text-muted">
                    <Plus size={22} strokeWidth={2} aria-hidden="true" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{theme.label}</span>
                  <span className="block truncate text-sm text-muted">
                    {song
                      ? `${song.year} · ${song.title}, ${song.artist}`
                      : (theme.hint ?? "Choisir une chanson")}
                  </span>
                </span>
                <ChevronRight
                  size={20}
                  strokeWidth={2}
                  className="shrink-0 text-muted"
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>

      {missingCount === 0 ? (
        <p className="flex items-center gap-2 font-bold text-accent">
          <CircleCheck size={20} strokeWidth={2} aria-hidden="true" />
          Tout est enregistré. Tu peux encore changer jusqu'au début de la partie.
        </p>
      ) : (
        <p className="text-sm font-bold text-muted">
          Encore {missingCount} {missingCount > 1 ? "chansons" : "chanson"} à choisir.
        </p>
      )}

      <HostPanel view={view} hostKey={hostKey} send={send} isSending={isSending} />
      <ErrorText>{actionError}</ErrorText>
    </div>
  );
}
