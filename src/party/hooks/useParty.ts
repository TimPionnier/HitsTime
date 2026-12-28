import { useCallback, useEffect, useState } from "react";
import type { PartyView } from "../../engine/party/view";
import {
  errorMessage,
  fetchParty,
  sendAction,
  type HostAction,
  type PartyAuth,
  type PlayerAction,
} from "../client";

const POLL_MS = 1_500;

export type SendAction = (action: PlayerAction | HostAction) => Promise<boolean>;

export type PartyConnection = {
  view: PartyView | null;
  /** Polling trouble; clears itself when the connection is back. */
  connectionError: string | null;
  actionError: string | null;
  isSending: boolean;
  send: SendAction;
};

/** Follows a party by polling: it survives a phone that sleeps better than a socket. */
export function useParty(code: string, { token, hostKey }: PartyAuth): PartyConnection {
  const [view, setView] = useState<PartyView | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const accept = useCallback((next: PartyView) => {
    // A slow poll may land after the answer to a more recent action.
    setView((current) => (current && current.version > next.version ? current : next));
  }, []);

  useEffect(() => {
    let isStopped = false;
    let timer: ReturnType<typeof setTimeout>;

    const poll = async (): Promise<void> => {
      clearTimeout(timer);
      try {
        const next = await fetchParty(code, { token, hostKey });
        if (isStopped) return;
        accept(next);
        setConnectionError(null);
      } catch (error) {
        if (isStopped) return;
        setConnectionError(errorMessage(error));
      }
      clearTimeout(timer);
      timer = setTimeout(() => void poll(), POLL_MS);
    };
    const onVisible = (): void => {
      if (document.visibilityState === "visible") void poll();
    };

    void poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      isStopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [code, token, hostKey, accept]);

  const send = useCallback<SendAction>(
    async (action) => {
      setIsSending(true);
      setActionError(null);
      try {
        accept(await sendAction(code, { token, hostKey }, action));
        return true;
      } catch (error) {
        setActionError(errorMessage(error));
        return false;
      } finally {
        setIsSending(false);
      }
    },
    [code, token, hostKey, accept],
  );

  return { view, connectionError, actionError, isSending, send };
}
