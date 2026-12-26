"use client";

import { useState, useSyncExternalStore } from "react";
import { buttonStyles } from "./styles";

const noSubscription = () => () => {};

/** Shows a link with Copy and, on phones that support it, Share buttons. */
export function ShareLink({ url, shareTitle }: { url: string; shareTitle: string }) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  // False during server rendering and hydration, then the browser's real capability.
  const canShare = useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === "function",
    () => false,
  );

  return (
    <div className="space-y-2">
      <p className="select-all break-all rounded-sm border border-dashed border-line bg-night px-4 py-3 font-hud text-sm text-ink">{url}</p>
      <div className="flex gap-2">
        <button
          type="button"
          className={buttonStyles.secondary}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopyStatus("copied");
            } catch {
              // The clipboard API needs HTTPS; the link above can still be copied by hand.
              setCopyStatus("failed");
            }
            setTimeout(() => setCopyStatus("idle"), 2500);
          }}
        >
          {copyStatus === "copied" ? "Copied!" : copyStatus === "failed" ? "Press and hold the link" : "Copy link"}
        </button>
        {canShare && (
          <button
            type="button"
            className={buttonStyles.secondary}
            onClick={() => navigator.share({ title: shareTitle, url }).catch(() => {})}
          >
            Share
          </button>
        )}
      </div>
    </div>
  );
}
