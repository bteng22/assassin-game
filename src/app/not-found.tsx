import Link from "next/link";
import { Stamp } from "./ui/card";
import { buttonStyles } from "./ui/styles";

export default function NotFound() {
  return (
    <div className="space-y-5">
      <Stamp tone="muted">Lost signal</Stamp>
      <h1 className="font-display text-3xl uppercase tracking-wide">Not found</h1>
      <p className="text-soft">
        This job doesn&apos;t exist, or this browser isn&apos;t cleared for it.
      </p>
      <Link href="/" className={buttonStyles.secondary}>
        Back to the map
      </Link>
    </div>
  );
}
