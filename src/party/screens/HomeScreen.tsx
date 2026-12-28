import { useState, type FormEvent } from "react";
import { Button, ErrorText, TextInput } from "../components/ui";
import { createParty, errorMessage } from "../client";
import { parseCode, saveSession } from "../session";

type HomeScreenProps = { onOpen: (code: string) => void };

export function HomeScreen({ onOpen }: HomeScreenProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    const code = parseCode(text);
    if (code) onOpen(code);
    else setError("Un code de partie fait 5 caractères.");
  };

  const handleCreate = async (): Promise<void> => {
    setIsCreating(true);
    setError(null);
    try {
      const { code, hostKey } = await createParty();
      saveSession(code, { hostKey });
      onOpen(code);
    } catch (failure) {
      setError(errorMessage(failure));
      setIsCreating(false);
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-sm flex-col justify-center gap-6 px-6">
      <div>
        <h1 className="text-3xl font-extrabold">Le défi du réveillon</h1>
        <p className="mt-2 text-muted">
          Chacun apporte ses chansons. Le soir venu, on les classe et on devine qui a choisi quoi.
        </p>
      </div>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <TextInput
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Code de la partie"
          aria-label="Code de la partie"
          autoCapitalize="characters"
          maxLength={5}
        />
        <Button type="submit">Entrer</Button>
      </form>
      <Button variant="quiet" disabled={isCreating} onClick={() => void handleCreate()}>
        Créer une partie
      </Button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
