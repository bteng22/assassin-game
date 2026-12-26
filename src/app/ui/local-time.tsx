"use client";

import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};

/** Formats a time in the viewer's own time zone. Renders nothing on the server to avoid a mismatch. */
export function LocalTime({ date }: { date: Date }) {
  const isClient = useSyncExternalStore(noSubscription, () => true, () => false);
  return (
    <time dateTime={date.toISOString()}>
      {isClient
        ? date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
        : ""}
    </time>
  );
}
