import { useCallback, useEffect, useRef, useState } from "react";

/** `blocked`: the browser wants a click before it plays any sound. */
export type ClipStatus = "idle" | "loading" | "playing" | "done" | "blocked" | "error";

export type Clip = {
  status: ClipStatus;
  /** From 0 to 1. */
  progress: number;
  play: (getUrl: () => Promise<string | undefined>) => Promise<void>;
  stop: () => void;
};

/**
 * Plays one clip at a time through a single audio element: Safari grants the
 * right to play without a click to an element, not to the page.
 */
export function useClip(): Clip {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const requestRef = useRef(0);
  const [status, setStatus] = useState<ClipStatus>("idle");
  const [progress, setProgress] = useState(0);

  const stop = useCallback(() => {
    requestRef.current++;
    audioRef.current?.pause();
    setStatus("idle");
    setProgress(0);
  }, []);

  const play = useCallback(async (getUrl: () => Promise<string | undefined>) => {
    const request = ++requestRef.current;
    const isCurrent = (): boolean => requestRef.current === request;
    const audio = (audioRef.current ??= new Audio());
    audio.pause();
    setStatus("loading");
    setProgress(0);

    const url = await getUrl().catch(() => undefined);
    if (!isCurrent()) return;
    if (!url) {
      setStatus("error");
      return;
    }
    audio.ontimeupdate = () => {
      if (isCurrent() && audio.duration > 0) setProgress(audio.currentTime / audio.duration);
    };
    audio.onended = () => {
      if (isCurrent()) setStatus("done");
    };
    audio.src = url;
    try {
      await audio.play();
      if (isCurrent()) setStatus("playing");
    } catch (error) {
      if (!isCurrent()) return;
      const needsClick = error instanceof DOMException && error.name === "NotAllowedError";
      setStatus(needsClick ? "blocked" : "error");
    }
  }, []);

  useEffect(() => stop, [stop]);

  return { status, progress, play, stop };
}
