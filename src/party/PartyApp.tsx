import { useState } from "react";
import { isPartyServerConfigured, type PartyAuth } from "./client";
import { useParty } from "./hooks/useParty";
import { BigScreen } from "./screens/BigScreen";
import { CollectScreen } from "./screens/CollectScreen";
import { FinalScreen } from "./screens/FinalScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { JoinScreen } from "./screens/JoinScreen";
import { PlayScreen } from "./screens/PlayScreen";
import { loadSession, parseLocation, playerLink, saveSession } from "./session";

function openParty(code: string): void {
  window.location.assign(playerLink(window.location.pathname, code));
}

export function PartyApp() {
  const [{ code, isBigScreen, hostKey }] = useState(() =>
    parseLocation(window.location.search, window.location.hash),
  );

  if (!isPartyServerConfigured) {
    return <Message>Le défi du réveillon n'est pas encore ouvert.</Message>;
  }
  if (!code) return <HomeScreen onOpen={openParty} />;
  return <Party code={code} isBigScreen={isBigScreen} linkHostKey={hostKey} />;
}

function Message({ children }: { children: string }) {
  return (
    <p className="grid h-full place-items-center px-6 text-center font-bold text-muted">
      {children}
    </p>
  );
}

type PartyProps = { code: string; isBigScreen: boolean; linkHostKey: string | null };

function initialAuth({ code, isBigScreen, linkHostKey }: PartyProps): PartyAuth {
  const saved = loadSession(code);
  const hostKey = linkHostKey ?? saved.hostKey;
  // The big screen belongs to nobody, even when opened in a player's browser.
  return isBigScreen ? { hostKey } : { ...saved, hostKey };
}

function Party(props: PartyProps) {
  const { code, isBigScreen } = props;
  const [auth, setAuth] = useState<PartyAuth>(() => initialAuth(props));
  const party = useParty(code, auth);
  const { view, connectionError } = party;

  const handleJoined = (token: string): void => {
    const next = { ...auth, token };
    saveSession(code, next);
    setAuth(next);
  };

  if (!view) return <Message>{connectionError ?? "Chargement…"}</Message>;

  return (
    <div className="flex h-full flex-col">
      {connectionError && (
        <p role="status" className="bg-danger px-4 py-1 text-center text-sm font-bold">
          {connectionError}
        </p>
      )}
      <main className="min-h-0 flex-1 overflow-y-auto">
        {screenFor({ party: { ...party, view }, auth, isBigScreen, handleJoined })}
      </main>
    </div>
  );
}

type ScreenInput = {
  party: ReturnType<typeof useParty> & { view: NonNullable<ReturnType<typeof useParty>["view"]> };
  auth: PartyAuth;
  isBigScreen: boolean;
  handleJoined: (token: string) => void;
};

function screenFor({ party, auth, isBigScreen, handleJoined }: ScreenInput) {
  const { view } = party;
  if (isBigScreen && !view.isHost) {
    return <Message>Ce lien d'écran n'est pas valide. Copie-le depuis la page de l'hôte.</Message>;
  }
  if (view.phase === "finished") return <FinalScreen view={view} large={isBigScreen} />;
  if (isBigScreen) return <BigScreen party={party} />;
  if (view.meId === null) return <JoinScreen code={view.code} onJoined={handleJoined} />;
  if (view.phase === "collecting") return <CollectScreen party={party} hostKey={auth.hostKey} />;
  return <PlayScreen party={party} />;
}
