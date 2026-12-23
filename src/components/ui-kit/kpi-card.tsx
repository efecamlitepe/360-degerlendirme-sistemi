import type * as React from "react";
import { cn } from "cn";

import { TONE_ICON_CLASSES, type Tone } from "@/lib/ui-kit/tones";

type KpiCardProps = {
  label: string;
  value: React.ReactNode;
  /** Small line under the value, e.g. a sprint name. Only real data. */
  hint?: React.ReactNode;
  /** A lucide icon element, e.g. `<Zap />`. */
  icon?: React.ReactNode;
  tone?: Tone;
  /** "card" has its own border (KPI row); "inset" sits on a card (prototype ilerleme). */
  variant?: "card" | "inset";
  className?: string;
};

/** Icon + label + big number (prototype `.kpi`). The value is a <dd> for screen readers. */
export function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = "accent",
  variant = "card",
  className,
}: KpiCardProps) {
  return (
    <div
      data-slot="kpi-card"
      className={cn(
        "flex items-center gap-3.5 rounded-[var(--radius-card)]",
        variant === "card"
          ? "border border-[var(--border-card)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)]"
          : "gap-2.5 bg-[var(--bg-card)] p-2.5",
        className,
      )}
    >
      {icon ? (
        <span
          aria-hidden="true"
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-[var(--radius-card)] [&_svg]:size-5",
            variant === "inset" && "size-10",
            TONE_ICON_CLASSES[tone],
          )}
        >
          {icon}
        </span>
      ) : null}
      <dl className={cn("flex min-w-0", variant === "inset" && !hint ? "flex-col-reverse" : "flex-col")}>
        <dt className="text-sm text-[var(--text-secondary)]">{label}</dt>
        <dd className="font-heading text-2xl leading-[1.1] font-semibold tabular-nums">{value}</dd>
        {hint ? <dd className="text-xs text-[var(--text-secondary)]">{hint}</dd> : null}
      </dl>
    </div>
  );
}
