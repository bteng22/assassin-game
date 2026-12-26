import type { ReactNode } from "react";

/** A dark panel. */
export function Card({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-line bg-card/90 p-4">
      {title && <h2 className="font-display text-xl uppercase tracking-wide">{title}</h2>}
      {children}
    </section>
  );
}

/** A mission briefing with a neon sunset border, for secret things. */
export function MissionCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-gradient-to-br from-sunset via-accent to-violet p-[2px] shadow-[0_0_24px_rgb(255_46_136/0.35)]">
      <div className="space-y-4 rounded-[10px] bg-card p-4">
        <p className="font-hud text-xs font-bold uppercase tracking-[0.25em] text-accent">{label}</p>
        {children}
      </div>
    </section>
  );
}

/** A yellow sticky note for tips and asides. */
export function StickyNote({ children }: { children: ReactNode }) {
  return (
    <aside className="-rotate-1 rounded-sm bg-sticky p-4 text-sm font-semibold leading-relaxed text-stone-900 shadow-[2px_3px_10px_rgba(0,0,0,0.5)]">
      {children}
    </aside>
  );
}

const STAMP_TONES = {
  wasted: "text-wasted [text-shadow:0_0_14px_rgb(227_38_47/0.6)]",
  passed: "text-gold [text-shadow:0_0_14px_rgb(255_210_63/0.5)]",
  muted: "text-muted",
};

/** Big full-width HUD text, like the game's WASTED and MISSION PASSED screens. */
export function Stamp({ children, tone = "wasted" }: { children: ReactNode; tone?: keyof typeof STAMP_TONES }) {
  return (
    <p className={`font-display text-4xl uppercase tracking-wider ${STAMP_TONES[tone]}`}>{children}</p>
  );
}

const STATUS_LABELS = {
  setup: { label: "Recruiting", className: "border-sunset text-sunset" },
  active: { label: "Live", className: "border-alive text-alive" },
  completed: { label: "Mission passed", className: "border-gold text-gold" },
  cancelled: { label: "Mission failed", className: "border-wasted text-wasted" },
} as const;

export function StatusBadge({ status }: { status: keyof typeof STATUS_LABELS }) {
  const { label, className } = STATUS_LABELS[status];
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-hud text-[11px] font-bold uppercase tracking-widest ${className}`}
    >
      {label}
    </span>
  );
}

/** Small uppercase label above a heading. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-hud text-xs font-bold uppercase tracking-[0.25em] text-accent">{children}</p>;
}

/** Wanted level: one star per hit, up to five. */
export function WantedLevel({ hits }: { hits: number }) {
  const filled = Math.min(hits, 5);
  return (
    <p className="text-2xl tracking-widest" aria-label={`Wanted level ${filled} of 5`}>
      <span className="text-gold [text-shadow:0_0_8px_rgb(255_210_63/0.6)]">{"★".repeat(filled)}</span>
      <span className="text-line">{"★".repeat(5 - filled)}</span>
    </p>
  );
}

/** Badge for games deleted by the super admin. */
export function BustedBadge() {
  return (
    <span className="inline-block shrink-0 whitespace-nowrap rounded-full border border-[#4c8dff] px-2.5 py-0.5 font-hud text-[11px] font-bold uppercase tracking-widest text-[#4c8dff]">
      Busted
    </span>
  );
}
