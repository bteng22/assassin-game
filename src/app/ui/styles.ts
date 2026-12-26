// Plain module so both server and client components can import these class names.

const base =
  "inline-flex items-center justify-center rounded-lg font-display uppercase tracking-wide transition-colors disabled:opacity-40";

export const buttonStyles = {
  primary: `${base} h-12 w-full bg-accent px-4 text-lg text-white shadow-[0_0_18px_rgb(255_46_136/0.45)] active:translate-y-px active:bg-accent-dark`,
  secondary: `${base} h-12 w-full border-2 border-soft/70 px-4 text-lg text-ink active:bg-line`,
  danger: `${base} h-12 w-full border-2 border-wasted px-4 text-lg text-wasted active:bg-wasted/15`,
  kill: `${base} h-14 w-full bg-wasted px-4 text-xl text-white shadow-[0_0_22px_rgb(227_38_47/0.55)] active:translate-y-px`,
  small: `${base} h-9 border border-line px-3 text-sm text-ink active:bg-line`,
  smallDanger: `${base} h-9 border border-wasted/80 px-3 text-sm text-wasted active:bg-wasted/15`,
};

export const inputStyles =
  "block w-full rounded-lg border-2 border-line bg-night px-4 py-3 text-base text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none";
