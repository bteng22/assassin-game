import { Eyebrow } from "../../ui/card";
import { CreateGameForm } from "./create-game-form";

export default function NewGamePage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Eyebrow>New job</Eyebrow>
        <h1 className="font-display text-3xl">Create a game</h1>
        <p className="text-soft">
          You&apos;ll be the Boss: you write the contracts, recruit the crew and start the game. You can play
          too.
        </p>
      </div>
      <CreateGameForm />
    </div>
  );
}
