import { Check } from "lucide-react";
import type { PlayerView } from "../../engine/party/view";
import { cn } from "../../lib/cn";

type ScoreboardProps = {
  players: PlayerView[];
  meId: string | null;
  /** Points of the song that was just revealed, by player. */
  gains?: Record<string, number>;
  showRound?: boolean;
  large?: boolean;
};

/** Ranking by total score; equal scores share a rank. */
export function Scoreboard({ players, meId, gains, showRound, large }: ScoreboardProps) {
  const ranked = [...players].sort((a, b) => b.score - a.score);
  return (
    <ol className="flex w-full flex-col gap-1.5">
      {ranked.map((player) => {
        const rank = ranked.findIndex((other) => other.score === player.score) + 1;
        return (
          <li
            key={player.id}
            className={cn(
              "flex items-center gap-3 rounded-xl bg-surface px-4 py-2 font-bold",
              player.id === meId && "ring-1 ring-accent",
              large && "py-3 text-xl",
            )}
          >
            <span className={cn("w-5 text-muted", rank === 1 && player.score > 0 && "text-gold")}>
              {rank}
            </span>
            <span className="min-w-0 flex-1 truncate">{player.name}</span>
            {player.hasAnswered && (
              <Check size={18} strokeWidth={3} className="text-accent" aria-label="A répondu" />
            )}
            {gains && (
              <span className={cn("text-sm text-muted", gains[player.id] > 0 && "text-accent")}>
                +{gains[player.id] ?? 0}
              </span>
            )}
            {showRound && <span className="text-sm text-muted">manche {player.roundScore}</span>}
            <span className="tabular-nums">{player.score}</span>
          </li>
        );
      })}
    </ol>
  );
}
