import { useState, type FormEvent } from "react";
import { Button, ErrorText, TextInput } from "../components/ui";
import { errorMessage, joinParty } from "../client";

type JoinScreenProps = { code: string; onJoined: (token: string) => void };

export function JoinScreen({ code, onJoined }: JoinScreenProps) {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setIsJoining(true);
    setError(null);
    try {
      onJoined((await joinParty(code, name, pin)).token);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-4 px-6 py-6"
    >
      <div>
        <p className="text-sm font-bold text-muted">Partie {code}</p>
        <h1 className="text-3xl font-extrabold">Le défi du réveillon</h1>
      </div>
      <TextInput
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Ton prénom"
        aria-label="Ton prénom"
        maxLength={20}
        required
      />
      <TextInput
        value={pin}
        onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
        placeholder="Un code secret à 4 chiffres"
        aria-label="Un code secret à 4 chiffres"
        inputMode="numeric"
        maxLength={4}
        required
      />
      <p className="text-sm text-muted">
        Invente un code et retiens-le : avec ton prénom, il te permet de revenir le soir du jeu ou
        depuis un autre téléphone. N'utilise pas celui de ta carte ou de ton téléphone.
      </p>
      <Button type="submit" disabled={isJoining || !name.trim() || pin.length !== 4}>
        C'est parti
      </Button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
