import { useCallback, useEffect, useState } from "react";
import type { PartyView } from "../../engine/party/view";
import {
  errorMessage,
  fetchParty,
  openLiveSocket,
  sendAction,
  type HostAction,
  type PartyAuth,
  type PlayerAction,
} from "../client";
import { startLiveLink } from "../liveLink";

export type SendAction = (action: PlayerAction | HostAction) => Promise<boolean>;

export type PartyConnection = {
  view: PartyView | null;
  /** Reading trouble; clears itself when the connection is back. */
  connectionError: string | null;
  actionError: string | null;
  isSending: boolean;
  send: SendAction;
};

/** Follows a party, see startLiveLink. Actions go through HTTP, whose failures are visible. */
export function useParty(code: string, { token, hostKey }: PartyAuth): PartyConnection {
  const [view, setView] = useState<PartyView | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const accept = useCallback((next: PartyView) => {
    // A slow read may land after the answer to a more recent action.
    setView((current) => (current && current.version > next.version ? current : next));
  }, []);

  useEffect(() => {
    const auth = { token, hostKey };
    const link = startLiveLink({
      auth,
      readView: (signal) => fetchParty(code, auth, signal),
      openSocket: () => openLiveSocket(code),
      onView: (next) => {
        accept(next);
        setConnectionError(null);
      },
      onReadError: (error) => setConnectionError(errorMessage(error)),
    });
    const onVisible = (): void => {
      if (document.visibilityState === "visible") link.wake();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", link.wake);
    return () => {
      link.stop();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", link.wake);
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
