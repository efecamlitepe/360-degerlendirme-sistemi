import { cn } from "cn";

import { clampPercent } from "@/lib/ui-kit/geometry";

type MeterBarProps = {
  percent: number;
  /** Accessible name; without it the bar is decorative (numbers shown next to it). */
  label?: string;
  /** CSS colour; defaults to the accent token. */
  color?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
};

const HEIGHT = { sm: "h-1.5", md: "h-2", lg: "h-3" } as const;

/** Thin horizontal progress bar (prototype `.bar`). */
export function MeterBar({ percent, label, color, size = "md", className }: MeterBarProps) {
  const value = Math.round(clampPercent(percent));
  const a11y = label
    ? {
        role: "progressbar" as const,
        "aria-label": label,
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": value,
      }
    : { "aria-hidden": true as const };

  return (
    <div
      {...a11y}
      className={cn("w-full overflow-hidden rounded-full bg-[var(--bg-muted)]", HEIGHT[size], className)}
    >
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${value}%`, background: color ?? "var(--chart-single)" }}
      />
    </div>
  );
}
