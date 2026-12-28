import { useEffect, useState } from "react";
import { searchTracks, type TrackHit } from "../../providers/deezer/api";

const SEARCH_DELAY_MS = 400;

export type TrackSearch =
  { status: "idle" | "loading" | "error" } | { status: "ready"; hits: TrackHit[] };

type Settled = { query: string; hits: TrackHit[] | null };

export function useTrackSearch(text: string): TrackSearch {
  const query = text.trim();
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    if (!query) return;
    let isStale = false;
    const settle = (hits: TrackHit[] | null): void => {
      if (!isStale) setSettled({ query, hits });
    };
    const timer = setTimeout(() => {
      searchTracks(query).then(settle, () => settle(null));
    }, SEARCH_DELAY_MS);
    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [query]);

  if (!query) return { status: "idle" };
  if (settled?.query !== query) return { status: "loading" };
  return settled.hits ? { status: "ready", hits: settled.hits } : { status: "error" };
}
