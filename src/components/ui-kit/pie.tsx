"use client";

// Efe (23 Ara): filled pie whose larger slices also reach further out (question bank "Toplam soru").
// The percentage is written inside the slice, or next to a narrow slice with a short line. Hovering
// (or tapping) a slice enlarges it and shows a tooltip. On first load the slices open one after the
// other (globals.css .overview-slice; none with reduced motion). The chart is an image for screen
// readers; pages show the same numbers as text in a legend next to it.
import type * as React from "react";
import { useState } from "react";
import { cn } from "cn";

import { enterDelay } from "@/lib/ui-kit/chart-enter";
import { pieSlices } from "@/lib/ui-kit/pie-geometry";

export type PieSegment = {
  label: string;
  value: number;
  /** CSS colour token, e.g. "var(--accent-default)". */
  color: string;
};

const RADIUS = 100;
/** When the last slice starts, as a share of the chart entry time; each slice opens in the rest (globals.css). */
const LAST_SLICE_AT = 0.6;

export function Pie({
  segments,
  label,
  unit,
  className,
}: {
  segments: readonly PieSegment[];
  /** Accessible name, e.g. "Yetkinlik dağılımı". */
  label: string;
  /** Unit in the tooltip, e.g. "soru". */
  unit: string;
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const slices = pieSlices(segments.map((segment) => segment.value), RADIUS);
  // Room for the hover growth, and for the outside labels when there are any.
  const half = RADIUS + (slices.some((slice) => slice && !slice.label.inside) ? 40 : 8);
  const percent = (share: number) => `%${Math.round(share * 100)}`;
  const place = (value: number) => `${((value + half) / (2 * half)) * 100}%`;
  const activeSlice = active === null ? null : slices[active];

  return (
    <div className={cn("relative aspect-square w-full", className)} onPointerLeave={() => setActive(null)}>
      <svg
        role="img"
        aria-label={`${label}: ${segments.map((segment) => `${segment.label} ${segment.value}`).join(", ")}`}
        viewBox={`${-half} ${-half} ${2 * half} ${2 * half}`}
        className="size-full"
        // The gap between slices is the card's own background.
        style={{ "--slice-gap": "var(--bg-surface)" } as React.CSSProperties}
      >
        {slices.map((slice, index) => {
          if (!slice) return null;
          const segment = segments[index];
          return (
            <g
              key={segment.label}
              data-pie-slice=""
              onPointerEnter={() => setActive(index)}
              onClick={() => setActive(index)}
              className={cn(
                "transition-transform duration-200 motion-reduce:transition-none",
                active === index && "scale-[1.06]",
              )}
            >
              <g
                className="overview-slice"
                style={{ animationDelay: enterDelay((index / Math.max(1, slices.length - 1)) * LAST_SLICE_AT) }}
              >
                <path d={slice.path} fill={segment.color} stroke="var(--slice-gap)" strokeWidth={1.5} strokeLinejoin="round" />
                {slice.lineFrom && (
                  <line
                    x1={slice.lineFrom.x}
                    y1={slice.lineFrom.y}
                    x2={slice.label.x}
                    y2={slice.label.y}
                    stroke="var(--border-strong)"
                  />
                )}
                <text
                  x={slice.label.x + (slice.label.inside ? 0 : slice.label.x < 0 ? -3 : 3)}
                  y={slice.label.y}
                  dominantBaseline="central"
                  textAnchor={slice.label.inside ? "middle" : slice.label.x < 0 ? "end" : "start"}
                  fontSize={slice.label.inside ? 14 : 12}
                  fontWeight={600}
                  fill={slice.label.inside ? "var(--text-on-accent)" : "var(--text-primary)"}
                  className="pointer-events-none tabular-nums"
                >
                  {percent(slice.share)}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
      {active !== null && activeSlice && (
        <div
          aria-hidden="true"
          data-pie-tooltip=""
          className="pointer-events-none absolute z-10 w-max max-w-56 -translate-x-1/2 -translate-y-[calc(100%+0.75rem)] rounded-[var(--radius-card)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-center text-xs font-semibold text-[var(--text-primary)] shadow-xl"
          style={{ left: place(activeSlice.middle.x), top: place(activeSlice.middle.y) }}
        >
          {segments[active].label} · {segments[active].value} {unit} · {percent(activeSlice.share)}
        </div>
      )}
    </div>
  );
}
