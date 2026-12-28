import type { GameView } from "../../engine/party/view";
import { cn } from "../../lib/cn";

type GameHeaderProps = { game: GameView; large?: boolean };

export function GameHeader({ game, large = false }: GameHeaderProps) {
  const isRoundEnd = game.stage === "roundEnd";
  return (
    <div className="px-4 text-center">
      <p className={cn("text-xs font-bold text-muted", large && "text-lg")}>
        Manche {game.roundIndex + 1}/{game.roundCount}
        {!isRoundEnd && ` · Chanson ${game.songIndex + 1}/${game.songCount}`}
      </p>
      <h1 className={cn("mt-1 text-xl font-extrabold", large && "text-4xl")}>
        {isRoundEnd ? "Classement après la manche" : game.themes.join(" + ")}
      </h1>
    </div>
  );
}
