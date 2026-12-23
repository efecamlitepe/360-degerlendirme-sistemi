import type * as React from "react";
import { cn } from "cn";

import { clampPercent } from "@/lib/ui-kit/geometry";

type ScoreBarProps = {
  label: string;
  /** 1–5 score; null draws no bar and shows "—". */
  score: number | null;
  max?: number;
  /** CSS colour of the bar; defaults to the accent token. */
  color?: string;
  /** Average to compare with: a thin mark on the bar and the difference ("+0,2") next to the score. */
  reference?: { value: number; label: string };
  /** "stacked" puts the label and score above the bar, for narrow cards. */
  layout?: "inline" | "stacked";
  /** Fill from zero when first drawn (globals.css .overview-meter-rise; none with reduced motion). */
  rise?: boolean;
  /** Extra content after the value, e.g. a change badge. */
  trailing?: React.ReactNode;
  className?: string;
};

const LABEL_WIDTH = "w-28 shrink-0 sm:w-44";
const VALUE_WIDTH = "w-9 shrink-0";

/** Same rounding as formatScore, so one score never shows two values on a page. */
function formatOne(value: number): string {
  return (Math.round((value + Number.EPSILON) * 10) / 10).toFixed(1).replace(".", ",");
}

/** "+0,2" / "−0,1"; a difference shown as 0,0 has no sign. */
function formatDifference(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${formatOne(Math.abs(rounded))}`;
}

/** Whole points between 0 and `max`, both ends left out. */
function innerTicks(max: number): number[] {
  return Array.from({ length: Math.max(0, Math.ceil(max) - 1) }, (_, index) => index + 1);
}

type TrackProps = Pick<ScoreBarProps, "score" | "color" | "reference" | "rise"> & { max: number };

function Track({ score, max, color, reference, rise }: TrackProps) {
  const left = (value: number) => `${clampPercent((value / max) * 100)}%`;
  return (
    <div className="relative min-w-0 flex-1" aria-hidden="true">
      <div className={cn("h-3 overflow-hidden rounded-full bg-[var(--bg-muted)]", rise && "overview-meter-rise")}>
        {score === null ? null : (
          <div className="h-full rounded-full" style={{ width: left(score), background: color ?? "var(--chart-single)" }} />
        )}
      </div>
      {innerTicks(max).map((tick) => (
        <span key={tick} className="absolute inset-y-0 w-px bg-[var(--bg-surface)]" style={{ left: left(tick) }} />
      ))}
      {reference && score !== null ? (
        <span
          title={`${reference.label}: ${formatOne(reference.value)}`}
          className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-[var(--text-primary)]"
          style={{ left: left(reference.value) }}
        />
      ) : null}
    </div>
  );
}

/** Label + thick bar + value (prototype "Yetkinlik bazında" rows). The bar starts at 0; thin gaps mark whole points. */
export function ScoreBar({ label, score, max = 5, color, reference, layout = "inline", rise, trailing, className }: ScoreBarProps) {
  const track = <Track score={score} max={max} color={color} reference={reference} rise={rise} />;
  const difference =
    reference && score !== null ? (
      <span className="w-9 shrink-0 text-right text-sm text-[var(--text-secondary)] tabular-nums">
        {formatDifference(score - reference.value)}
        <span className="sr-only"> ({reference.label} ile fark)</span>
      </span>
    ) : null;
  const value = (
    <span className={cn(VALUE_WIDTH, "text-right text-base font-semibold tabular-nums")}>
      {score === null ? <span className="text-[var(--text-secondary)]">—</span> : formatOne(score)}
    </span>
  );

  if (layout === "stacked") {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 text-sm font-semibold break-words">{label}</span>
          {difference}
          {value}
          {trailing}
        </div>
        <div className="flex">{track}</div>
      </div>
    );
  }
  return (
    <div className={cn("flex items-center gap-3.5", className)}>
      <span title={label} className={cn(LABEL_WIDTH, "text-sm font-semibold break-words")}>
        {label}
      </span>
      {track}
      {difference}
      {value}
      {trailing}
    </div>
  );
}

/** Scale numbers (0–max) under a list of inline ScoreBars without `reference` or `trailing`. */
export function ScoreBarScale({ max = 5 }: { max?: number }) {
  return (
    <div aria-hidden="true" className="flex gap-3.5 text-xs text-[var(--text-secondary)] tabular-nums">
      <span className={LABEL_WIDTH} />
      <span className="relative h-4 min-w-0 flex-1">
        {[0, ...innerTicks(max), max].map((tick) => (
          <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${(tick / max) * 100}%` }}>
            {tick}
          </span>
        ))}
      </span>
      <span className={VALUE_WIDTH} />
    </div>
  );
}
