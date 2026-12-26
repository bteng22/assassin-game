"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { buttonStyles } from "./styles";

/** Re-renders the current page with the latest data from the server. */
export function RefreshButton({ className = buttonStyles.secondary }: { className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "Refreshing…" : "Refresh"}
    </button>
  );
}
