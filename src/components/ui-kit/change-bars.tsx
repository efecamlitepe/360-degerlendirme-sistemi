import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type * as React from "react";
import { cn } from "cn";

import { clampPercent } from "@/lib/ui-kit/geometry";
import { DELTA_COLORS, DELTA_FILLS } from "@/lib/ui-kit/chart-colors";

export type ChangeBarItem = { label: string; difference: number | null };

/** "+0,4" / "−0,2" / "0,0" with the minus sign used in the project. */
export function formatSignedOne(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const text = Math.abs(rounded).toFixed(1).replace(".", ",");
  if (rounded > 0) return `+${text}`;
  if (rounded < 0) return `−${text}`;
  return text;
}

/**
 * Signed change text in green/red (prototype `.delta`); colour is not the only cue (sign + arrow).
 * Efe (23 Ara, UI/UX review): a change of a score is ↑ / ↓ (lucide ArrowUp / ArrowDown) with DELTA_COLORS
 * on every screen; ▲ / ▼ are left for a change of rank (design-rules §7).
 */
export function Delta({ value, suffix, className }: { value: number; suffix?: React.ReactNode; className?: string }) {
  const up = value > 0;
  const down = value < 0;
  const Icon = up ? ArrowUp : down ? ArrowDown : Minus;
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-sm font-semibold tabular-nums", className)}
      style={{ color: up ? DELTA_COLORS.up : down ? DELTA_COLORS.down : DELTA_COLORS.same }}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {formatSignedOne(value)}
      {suffix ? <span className="font-normal text-[var(--text-secondary)]"> {suffix}</span> : null}
    </span>
  );
}

/** Rows of signed change bars (prototype "Değişim" / "Ekip ortalaması farkı"). Items without a difference are skipped. */
export function ChangeBars({ items, full = 1 }: { items: readonly ChangeBarItem[]; full?: number }) {
  const shown = items.filter((item): item is { label: string; difference: number } => item.difference !== null);
  return (
    <div className="flex flex-col gap-3">
      {shown.map((item) => (
        <div key={item.label} className="flex items-center gap-3">
          <span className="w-36 shrink-0 text-sm font-semibold sm:w-44">{item.label}</span>
          <div className="relative h-[22px] min-w-0 flex-1" aria-hidden="true">
            <div className="absolute top-1/2 left-0 h-px w-full bg-[var(--border-default)]" />
            <div
              className="absolute top-[3px] bottom-[3px] left-0 rounded-md"
              style={{
                width: `${clampPercent((Math.abs(item.difference) / full) * 100)}%`,
                background: item.difference < 0 ? DELTA_FILLS.down : DELTA_FILLS.up,
              }}
            />
          </div>
          <b
            className={cn(
              "w-12 shrink-0 text-right tabular-nums",
              item.difference < 0 ? "text-[var(--status-error-fg)]" : "text-[var(--status-success-fg)]",
            )}
          >
            {formatSignedOne(item.difference)}
          </b>
        </div>
      ))}
    </div>
  );
}
