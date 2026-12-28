import type { PlayerView, RevealView } from "../../engine/party/view";
import { cn } from "../../lib/cn";

type RevealSummaryProps = { reveal: RevealView; players: PlayerView[]; large?: boolean };

export function ownerNames(ownerIds: string[], players: PlayerView[]): string {
  return players
    .filter((player) => ownerIds.includes(player.id))
    .map((player) => player.name)
    .join(" et ");
}

export function RevealSummary({ reveal, players, large = false }: RevealSummaryProps) {
  const { song } = reveal;
  return (
    <div className="flex items-center justify-center gap-4 px-4">
      {song.cover && (
        <img src={song.cover} alt="" className={cn("size-20 rounded-xl", large && "size-40")} />
      )}
      <div className="min-w-0">
        <p className={cn("text-3xl font-extrabold text-accent", large && "text-6xl")}>
          {song.year}
        </p>
        <p className={cn("font-extrabold", large && "text-3xl")}>{song.title}</p>
        <p className={cn("text-sm text-muted", large && "text-xl")}>{song.artist}</p>
        <p className={cn("mt-1 text-sm font-bold text-gold", large && "text-2xl")}>
          Choisie par {ownerNames(song.ownerIds, players)}
        </p>
      </div>
    </div>
  );
}
