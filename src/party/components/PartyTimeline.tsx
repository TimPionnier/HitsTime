import { Fragment, useEffect, useRef } from "react";
import { MysteryCardFace, TimelineCard, type CardTone } from "../../components/TimelineCard";
import type { PartySong } from "../../engine/party/types";
import { cn } from "../../lib/cn";

type PartyTimelineProps = {
  cards: PartySong[];
  wrongIds?: string[];
  /** Card that was just revealed: scrolled into view and highlighted. */
  newId?: string;
  pendingIndex?: number | null;
  onPick?: (index: number) => void;
};

export function PartyTimeline({
  cards,
  wrongIds = [],
  newId,
  pendingIndex = null,
  onPick,
}: PartyTimelineProps) {
  const targetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    targetRef.current?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [newId, pendingIndex]);

  const toneOf = (card: PartySong): CardTone => {
    if (wrongIds.includes(card.id)) return "wrong";
    return card.id === newId ? "correct" : "normal";
  };

  const slot = (index: number) => {
    if (pendingIndex === index) {
      return (
        <div ref={targetRef} className="shrink-0">
          <MysteryCardFace small />
        </div>
      );
    }
    if (!onPick) return null;
    return (
      <button
        type="button"
        onClick={() => onPick(index)}
        aria-label={slotLabel(cards, index)}
        className="flex h-44 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-muted/40 text-2xl font-bold text-muted hover:border-accent hover:text-accent sm:h-52 short:h-36 tiny:h-24"
      >
        +
      </button>
    );
  };

  return (
    <div className="timeline-scroll w-full overflow-x-auto py-2">
      <div className={cn("mx-auto flex w-max items-center px-3", onPick ? "gap-1" : "gap-2")}>
        {cards.map((card, index) => (
          <Fragment key={card.id}>
            {slot(index)}
            <div ref={card.id === newId ? targetRef : undefined}>
              <TimelineCard track={card} tone={toneOf(card)} />
            </div>
          </Fragment>
        ))}
        {slot(cards.length)}
      </div>
    </div>
  );
}

function slotLabel(cards: PartySong[], index: number): string {
  if (index === 0) return `Placer avant ${cards[0].year}`;
  if (index === cards.length) return `Placer après ${cards[index - 1].year}`;
  return `Placer entre ${cards[index - 1].year} et ${cards[index].year}`;
}
