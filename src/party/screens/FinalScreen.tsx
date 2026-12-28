import { Trophy } from "lucide-react";
import { PARTY_THEMES } from "../../engine/party/config";
import type { PartyView } from "../../engine/party/view";
import { cn } from "../../lib/cn";
import { ownerNames } from "../components/RevealSummary";
import { Scoreboard } from "../components/Scoreboard";

type FinalScreenProps = { view: PartyView; large: boolean };

export function FinalScreen({ view, large }: FinalScreenProps) {
  const { players, meId, recap } = view;
  const best = Math.max(0, ...players.map((player) => player.score));
  const winners = players.filter((player) => player.score === best).map((player) => player.name);

  return (
    <div className={cn("mx-auto flex max-w-lg flex-col gap-8 px-4 py-8", large && "max-w-4xl")}>
      <div className="text-center">
        <Trophy
          size={large ? 96 : 56}
          strokeWidth={1.5}
          className="mx-auto text-gold"
          aria-hidden="true"
        />
        <h1 className={cn("mt-3 text-3xl font-extrabold", large && "text-6xl")}>
          Bravo {winners.join(" et ")} !
        </h1>
      </div>
      <Scoreboard players={players} meId={meId} large={large} />
      {PARTY_THEMES.map((theme) => (
        <section key={theme.id}>
          <h2 className="mb-2 font-extrabold">{theme.label}</h2>
          <ul className="flex flex-col gap-1">
            {recap
              ?.filter((song) => song.themeIds.includes(theme.id))
              .map((song) => (
                <li key={song.id} className="flex gap-3 rounded-xl bg-surface px-3 py-2 text-sm">
                  <span className="font-bold text-accent">{song.year}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{song.title}</span>, {song.artist}
                  </span>
                  <span className="shrink-0 font-bold text-gold">
                    {ownerNames(song.ownerIds, players)}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
