// Small shared pieces of the growth comparison screens. No state: usable from server and client components.
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type { ReactNode } from "react";

import { formatScoreValue, formatSignedDelta, INCOMPARABLE_LABEL } from "@/features/results/comparison-shared";
import { cn } from "@/lib/utils";

import type { SideValue } from "./comparison";
import { MISSING_LABEL } from "./summary";
import { SIDE_COLORS } from "./side-style";

/**
 * Signed difference. `judged`: the same person or squad over time, so up is good and down is not.
 * Between two different people or squads the difference stays neutral.
 */
export function Delta({ value, judged = true, className }: { value: number | null; judged?: boolean; className?: string }) {
  if (value === null) {
    return <span className={cn("text-sm text-[var(--text-secondary)]", className)}>{INCOMPARABLE_LABEL}</span>;
  }
  const Icon = value === 0 ? Minus : value > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-sm font-semibold whitespace-nowrap tabular-nums",
        !judged
          ? "text-[var(--text-primary)]"
          : value === 0
            ? "text-[var(--text-secondary)]"
            : value > 0
              ? "text-[var(--status-success-fg)]"
              : "text-[var(--status-error-fg)]",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {formatSignedDelta(value)}
    </span>
  );
}

export function SideDot({ side, className }: { side: keyof typeof SIDE_COLORS; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ background: SIDE_COLORS[side] }}
    />
  );
}

export function SideLegend({ first, second }: { first: string; second: string }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--text-secondary)]">
      <li className="inline-flex items-center gap-2">
        <SideDot side="first" />
        {first}
      </li>
      <li className="inline-flex items-center gap-2">
        <SideDot side="second" />
        {second}
      </li>
    </ul>
  );
}

export function sideValueText(value: SideValue): string {
  return value.score === null ? MISSING_LABEL : formatScoreValue(value.score);
}

/** "3,54 → 4,50" */
export function ScoreChange({ from, to }: { from: number; to: number }) {
  return (
    <span className="text-sm whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
      {formatScoreValue(from)} <span aria-hidden="true">→</span>
      <span className="sr-only">puandan</span>{" "}
      <span className="font-semibold text-[var(--text-primary)]">{formatScoreValue(to)}</span>
      <span className="sr-only"> puana</span>
    </span>
  );
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters.map((part) => part.charAt(0).toLocaleUpperCase("tr")).join("") || "?";
}

export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--avatar-katilimci)] text-sm font-semibold text-[var(--avatar-text)]"
    >
      {initialsOf(name)}
    </span>
  );
}

/** Rank in an ordered list: first in the accent colour, second and third softer, the rest a plain number. */
export function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      data-rank={rank}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-button)] font-heading text-lg font-semibold tabular-nums",
        rank === 1
          ? "bg-[var(--accent-default)] text-[var(--text-on-accent)]"
          : rank <= 3
            ? "bg-[var(--bg-muted)] text-[var(--text-primary)]"
            : "text-[var(--text-secondary)]",
      )}
    >
      {rank}
      <span className="sr-only">. sıra</span>
    </span>
  );
}

/** "▲1": places gained or lost since the previous sprint; nothing when the rank is the same. */
export function RankChange({ value }: { value: number }) {
  if (value === 0) return null;
  const places = Math.abs(value);
  return (
    <span
      title={`Önceki sprinte göre ${places} sıra ${value > 0 ? "yükseldi" : "düştü"}`}
      className={cn(
        "text-xs font-semibold whitespace-nowrap tabular-nums",
        value > 0 ? "text-[var(--status-success-fg)]" : "text-[var(--status-error-fg)]",
      )}
    >
      <span aria-hidden="true">
        {value > 0 ? "▲" : "▼"}
        {places}
      </span>
      <span className="sr-only">
        {places} sıra {value > 0 ? "yükseldi" : "düştü"}
      </span>
    </span>
  );
}

export function SectionNote({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[var(--text-secondary)]">{children}</p>;
}
