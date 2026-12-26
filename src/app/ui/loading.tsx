export function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-2/3 animate-pulse rounded-lg bg-line/60" />
      <div className="h-32 animate-pulse rounded-xl bg-line/60" />
      <div className="h-32 animate-pulse rounded-xl bg-line/60" />
    </div>
  );
}
