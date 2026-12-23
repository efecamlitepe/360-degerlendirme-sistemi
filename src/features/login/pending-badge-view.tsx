"use client";

import { Suspense, use } from "react";

type PendingBadgeVariant = "sidebar" | "rail" | "mobile" | "tooltip-suffix";
type PendingBadgeKind = "pending" | "unread";

type PendingCountBadgeProps = {
  countPromise: Promise<number>;
  variant: PendingBadgeVariant;
  kind?: PendingBadgeKind;
};

function PendingCountBadgeInner({
  countPromise,
  variant,
  kind = "pending",
}: PendingCountBadgeProps) {
  const count = use(countPromise);
  if (count <= 0) return null;

  const displayCount = kind === "unread" && count > 9 ? "9+" : String(count);
  const srSuffix = kind === "unread" ? "okunmamış" : "bekleyen";

  if (variant === "tooltip-suffix") {
    return <> ({displayCount})</>;
  }

  if (variant === "rail") {
    return (
      <>
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-1 py-0.5 text-[11px] leading-none font-semibold text-[var(--text-primary)] tabular-nums"
        >
          {displayCount}
        </span>
        <span className="sr-only">
          {" "}
          ({count} {srSuffix})
        </span>
      </>
    );
  }

  if (variant === "mobile") {
    return (
      <span className="absolute -top-1.5 -right-3 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-1 py-0.5 text-[11px] leading-none font-semibold text-[var(--text-primary)] tabular-nums">
        {displayCount}
      </span>
    );
  }

  // Prototype `.nav a>.cnt`: an amber pill on the icon corner while collapsed,
  // cross-fading smoothly to the end-of-row pill once expanded (no position jump).
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 left-[26px] rounded-[var(--radius-button)] border-2 border-[var(--sidebar)] bg-[var(--accent-on-inverse)] px-[5px] text-[11px] leading-[15px] font-semibold text-[var(--text-on-accent)] tabular-nums transition-opacity duration-[220ms] ease-[cubic-bezier(0.2,0,0,1)] group-data-[expanded=true]/side:opacity-0 motion-reduce:transition-none"
      >
        {displayCount}
      </span>
      <span
        data-pending-badge={kind === "pending" ? "sidebar" : undefined}
        data-unread-badge={kind === "unread" ? "sidebar" : undefined}
        className="ml-auto shrink-0 rounded-[var(--radius-button)] bg-[var(--accent-on-inverse)] px-[7px] py-px text-[11px] leading-[1.4] font-semibold text-[var(--text-on-accent)] tabular-nums opacity-0 transition-opacity duration-[220ms] ease-[cubic-bezier(0.2,0,0,1)] group-data-[expanded=true]/side:opacity-100 motion-reduce:transition-none"
      >
        {displayCount}
        <span className="sr-only"> {srSuffix}</span>
      </span>
    </>
  );
}

/** Streams a sidebar count badge inside its own Suspense boundary without blocking navigation or page content. */
export function PendingCountBadge({
  countPromise,
  variant,
  kind = "pending",
}: PendingCountBadgeProps) {
  return (
    <Suspense fallback={null}>
      <PendingCountBadgeInner countPromise={countPromise} variant={variant} kind={kind} />
    </Suspense>
  );
}
