import { useState } from "react";
import { Check, Copy, MonitorPlay, Trash2 } from "lucide-react";
import { PARTY_THEMES } from "../../engine/party/config";
import type { PartyView } from "../../engine/party/view";
import type { SendAction } from "../hooks/useParty";
import { bigScreenLink, currentPage, playerLink } from "../session";
import { Button } from "./ui";

type HostPanelProps = {
  view: PartyView;
  hostKey: string | undefined;
  send: SendAction;
  isSending: boolean;
};

/** Who is ready, for everyone; links and removals, for the host. Never any title. */
export function HostPanel({ view, hostKey, send, isSending }: HostPanelProps) {
  const isHost = view.isHost && hostKey !== undefined;

  const handleRemove = (playerId: string, name: string): void => {
    if (window.confirm(`Retirer ${name} et ses chansons de la partie ?`)) {
      void send({ type: "remove", playerId });
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
      <h2 className="font-extrabold">Joueurs</h2>
      <ul className="flex flex-col gap-1">
        {view.players.map((player) => (
          <li key={player.id} className="flex min-h-9 items-center gap-2 text-sm font-semibold">
            <span className="min-w-0 flex-1 truncate">{player.name}</span>
            <span className="text-muted">
              {player.submittedCount}/{PARTY_THEMES.length}
            </span>
            {isHost && (
              <button
                type="button"
                disabled={isSending}
                onClick={() => handleRemove(player.id, player.name)}
                aria-label={`Retirer ${player.name}`}
                className="grid size-9 place-items-center text-muted hover:text-danger"
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {isHost && (
        <>
          <CopyButton
            label="Copier le lien pour les amis"
            text={playerLink(currentPage(), view.code)}
          />
          <Button
            variant="quiet"
            onClick={() => window.open(bigScreenLink(currentPage(), view.code, hostKey), "_blank")}
          >
            <MonitorPlay size={18} strokeWidth={2} aria-hidden="true" />
            Ouvrir le grand écran
          </Button>
          <CopyButton
            label="Copier le lien du grand écran"
            text={bigScreenLink(currentPage(), view.code, hostKey)}
          />
          <p className="text-xs text-muted">
            Le grand écran joue les extraits et lance la partie. Garde son lien pour toi : il donne
            les commandes du jeu.
          </p>
        </>
      )}
    </section>
  );
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [isCopied, setIsCopied] = useState(false);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
    } catch {
      // No clipboard outside HTTPS: show the link so it can be copied by hand.
      window.prompt(label, text);
    }
  };

  return (
    <Button variant="quiet" onClick={() => void handleCopy()}>
      {isCopied ? (
        <Check size={18} strokeWidth={2} aria-hidden="true" />
      ) : (
        <Copy size={18} strokeWidth={2} aria-hidden="true" />
      )}
      {isCopied ? "Lien copié" : label}
    </Button>
  );
}
