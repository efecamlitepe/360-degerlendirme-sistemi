import type * as React from "react";
import { cn } from "cn";

import { gaugeFraction, gaugeNeedleAngle, gaugePoint } from "@/lib/ui-kit/geometry";

type GaugeProps = {
  value: number;
  min?: number;
  max?: number;
  /** Accessible name, e.g. "Genel puan". */
  label: string;
  /** Text for screen readers and the tooltip; defaults to the value with a Turkish comma. */
  valueText?: string;
  /** Fill from zero when first drawn (globals.css .overview-gauge-*; none with reduced motion). */
  rise?: boolean;
  className?: string;
};

const WIDTH = 300;
const HEIGHT = 175;
const CX = 150;
const CY = 150;
const R = 110;
const STROKE = 20;
const TRACK = "color-mix(in srgb, var(--border-strong) 40%, var(--bg-surface))";

/** Half-circle meter with a needle (prototype `gauge`), default scale 1–5. */
export function Gauge({ value, min = 1, max = 5, label, valueText, rise = false, className }: GaugeProps) {
  const fraction = gaugeFraction(value, min, max);
  const arcLength = Math.PI * R;
  const angle = gaugeNeedleAngle(value, min, max);
  const ticks = Array.from({ length: max - min + 1 }, (_, index) => min + index).filter(
    (tick) => Number.isInteger(tick),
  );
  const text = valueText ?? value.toFixed(1).replace(".", ",");
  const arcPath = `M${CX - R} ${CY} A${R} ${R} 0 0 1 ${CX + R} ${CY}`;

  return (
    <svg
      role="img"
      aria-label={`${label}: ${text}`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={cn("mx-auto w-full max-w-[300px]", className)}
    >
      {/* Neutral grey, not --bg-muted: that beige almost disappears on the light card. */}
      <path d={arcPath} fill="none" stroke={TRACK} strokeWidth={STROKE} strokeLinecap="round" />
      {fraction > 0 && (
        <path
          d={arcPath}
          fill="none"
          stroke="var(--chart-single)"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={arcLength * (1 - fraction)}
          className={rise ? "overview-gauge-arc" : undefined}
        />
      )}
      {ticks.map((tick) => {
        const point = gaugePoint(gaugeFraction(tick, min, max), CX, CY, R + 26);
        return (
          <text
            key={tick}
            x={point.x}
            y={point.y + 4}
            textAnchor="middle"
            fontSize={12}
            fontWeight={500}
            fill="var(--text-secondary)"
          >
            {tick}
          </text>
        );
      })}
      <g transform={`rotate(${angle} ${CX} ${CY})`}>
        <path
          d={`M${CX - 5} ${CY} L${CX} ${CY - R + 18} L${CX + 5} ${CY}Z`}
          fill="var(--text-primary)"
          className={rise ? "overview-gauge-needle" : undefined}
          style={
            rise
              ? ({ "--needle-from": `${-90 - angle}deg`, transformOrigin: `${CX}px ${CY}px` } as React.CSSProperties)
              : undefined
          }
        />
      </g>
      <circle cx={CX} cy={CY} r={9} fill="var(--text-primary)" />
      <circle cx={CX} cy={CY} r={3.5} fill="var(--chart-single)" />
    </svg>
  );
}
