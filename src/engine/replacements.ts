import {
  MIN_INTERIOR,
  interiorPlacements,
  type DailyChallenge,
  type DailyPool,
  type DailyPoolTrack,
} from "./daily";

/**
 * A track swapped out of one specific, not-yet-published day because Deezer no
 * longer serves its preview. Append-only: an entry is only ever safe to add for
 * a date nobody has played yet, since it changes that day's answer.
 */
export type Replacement = {
  date: string;
  dead: string;
  with: string;
};

function cardsOf(challenge: DailyChallenge): DailyPoolTrack[] {
  return [challenge.anchor, ...challenge.draw];
}

/**
 * Whether `candidate` can take the place of `dead` without breaking the rules
 * the draw itself enforces: no equal years (a tie would give a card two correct
 * slots), no repeated artist, and the day must keep its difficulty floor.
 */
function fitsInDay(
  cards: DailyPoolTrack[],
  dead: DailyPoolTrack,
  candidate: DailyPoolTrack,
): boolean {
  const others = cards.filter((c) => c.id !== dead.id);
  if (others.some((c) => c.id === candidate.id)) return false;
  if (others.some((c) => c.year === candidate.year)) return false;
  if (others.some((c) => c.artist === candidate.artist)) return false;

  const swapped = cards.map((c) => (c.id === dead.id ? candidate : c));
  const floor = Math.min(MIN_INTERIOR, interiorPlacements(cards));
  return interiorPlacements(swapped) >= floor;
}

/**
 * Applies the recorded replacements for the challenge's date, in file order.
 * Throws on an entry that cannot apply, so a bad entry fails the build rather
 * than quietly shipping the dead track.
 */
export function applyReplacements(
  challenge: DailyChallenge,
  pool: DailyPool,
  replacements: Replacement[],
): DailyChallenge {
  let cards = cardsOf(challenge);

  for (const r of replacements) {
    if (r.date !== challenge.date) continue;

    const dead = cards.find((c) => c.id === r.dead);
    if (!dead) throw new Error(`Replacement for ${r.date}: track ${r.dead} is not in that day.`);
    const incoming = pool.tracks.find((t) => t.id === r.with);
    if (!incoming)
      throw new Error(`Replacement for ${r.date}: track ${r.with} is not in the pool.`);
    if (!fitsInDay(cards, dead, incoming)) {
      throw new Error(`Replacement for ${r.date}: ${r.with} does not fit in place of ${r.dead}.`);
    }
    cards = cards.map((c) => (c.id === dead.id ? incoming : c));
  }

  return { ...challenge, anchor: cards[0], draw: cards.slice(1) };
}

/**
 * Candidates to stand in for `dead`, best first: closest release year (keeps
 * the card's difficulty), then lowest id so the order is deterministic.
 * `unavailable` holds ids that must not be offered: tracks already used in the
 * same cycle and tracks known to be unplayable.
 */
export function replacementCandidates(
  pool: DailyPool,
  challenge: DailyChallenge,
  deadId: string,
  unavailable: ReadonlySet<string>,
): DailyPoolTrack[] {
  const cards = cardsOf(challenge);
  const dead = cards.find((c) => c.id === deadId);
  if (!dead) throw new Error(`Track ${deadId} is not in the challenge for ${challenge.date}.`);

  return pool.tracks
    .filter((t) => !unavailable.has(t.id) && fitsInDay(cards, dead, t))
    .sort(
      (a, b) =>
        Math.abs(a.year - dead.year) - Math.abs(b.year - dead.year) || a.id.localeCompare(b.id),
    );
}
