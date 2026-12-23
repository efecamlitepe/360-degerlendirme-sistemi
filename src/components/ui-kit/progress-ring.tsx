import type * as React from "react";
import { cn } from "cn";

import { clampPercent, ringDash, ringRadius } from "@/lib/ui-kit/geometry";

type ProgressRingProps = {
  /** 0–100; values outside are clamped. */
  percent: number;
  size?: number;
  strokeWidth?: number;
  /** Accessible name, e.g. "Değerlendirme tamamlama oranı". */
  label: string;
  /** Shown in the middle (e.g. "%72" and "18/25 görev"). */
  children?: React.ReactNode;
  className?: string;
};

/** Circular progress (prototype `ring`). Exposed as a progressbar to screen readers. */
export function ProgressRing({
  percent,
  size = 168,
  strokeWidth = 16,
  label,
  children,
  className,
}: ProgressRingProps) {
  const value = Math.round(clampPercent(percent));
  const radius = ringRadius(size, strokeWidth);
  const { circumference, offset } = ringDash(value, radius);
  const center = size / 2;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        className="-rotate-90"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--bg-muted)"
          strokeWidth={strokeWidth}
        />
        {value > 0 && (
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--chart-single)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
        )}
      </svg>
      {children ? (
        <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
      ) : null}
    </div>
  );
}
