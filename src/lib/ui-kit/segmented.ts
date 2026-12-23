import { cn } from "cn";

// Prototype `.seg`: sunken cream rail. Efe (23 Ara): the selected button is amber (--accent-default with
// --text-on-accent, bold) in every segment of the project; unselected ones stay plain.
// Class helpers (not a component) so each screen keeps its own buttons, roles and handlers.

/** Rail around the buttons (put `role="group"` and an aria-label on it). */
export const SEGMENTED_RAIL_CLASS =
  "inline-flex gap-0.5 rounded-[var(--radius-card)] bg-[var(--bg-muted)] p-1 shadow-[var(--shadow-seg)]";

/** One button in the rail. */
export function segmentedButtonClass(selected: boolean, className?: string): string {
  return cn(
    "inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-button)] px-3.5 py-[7px] text-left text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]",
    selected
      ? "bg-[var(--accent-default)] font-semibold text-[var(--text-on-accent)] shadow-[var(--shadow-rest)]"
      : "text-[var(--text-secondary)] hover:bg-[color-mix(in_srgb,var(--accent-default)_18%,transparent)] hover:text-[var(--text-primary)]",
    className,
  );
}

/** Prototype `.pill`: bordered light filter pill; the selected one is dark (amber in dark mode). */
export function pillClass(selected: boolean, className?: string): string {
  return cn(
    "inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-button)] border px-3.5 py-[7px] text-sm font-medium whitespace-nowrap shadow-[var(--shadow-rest)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]",
    selected
      ? "border-[var(--bg-inverse)] bg-[var(--bg-inverse)] text-[var(--text-on-inverse)] dark:border-[var(--accent-default)] dark:bg-[var(--accent-default)] dark:text-[var(--text-on-accent)]"
      : "border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--accent-subtle)] hover:text-[var(--text-primary)]",
    className,
  );
}
