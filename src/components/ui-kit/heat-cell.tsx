import type * as React from "react";
import { cn } from "cn";

import { heatBand, heatBandStyle } from "@/lib/ui-kit/heat-band";

/** Background and text colour of a 1–5 score: the shared half point steps (lib/ui-kit/heat-band.ts). */
export function heatStyle(score: number): { background: string; color: string } {
  return heatBandStyle(heatBand(score));
}

/**
 * The same tones on a zoomed scale (percent 0–100 inside the data's own range), so close scores are told
 * apart: the first five steps, without the two darkest.
 */
export function zoomedHeatStyle(percent: number): { background: string; color: string } {
  return heatBandStyle(1 + Math.round((Math.min(100, Math.max(0, percent)) / 100) * 4));
}

export const HEAT_CHIP_CLASS =
  "inline-block rounded-md px-2 py-0.5 font-semibold tabular-nums";

/** Heat-coloured score chip. Without a score it shows `empty` (never 0). */
export function HeatCell({
  score,
  text,
  empty,
  className,
}: {
  score: number | null;
  /** Formatted score, e.g. "3,8". */
  text: string;
  empty: React.ReactNode;
  className?: string;
}) {
  if (score === null) return <span className="text-[var(--text-secondary)]">{empty}</span>;
  return (
    <span className={cn(HEAT_CHIP_CLASS, className)} style={heatStyle(score)}>
      {text}
    </span>
  );
}
