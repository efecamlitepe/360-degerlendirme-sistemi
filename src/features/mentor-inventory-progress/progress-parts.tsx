// US 9.2.2: ekranların ortak küçük parçaları (fark değeri, avatar, özet kartı).
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { formatGap, gapDirection } from "./inventory-progress";

export const EMPTY_CELL = "—";

const DIRECTION_TEXT = {
  up: "text-[var(--status-success-fg)]",
  down: "text-[var(--status-error-fg)]",
  same: "text-[var(--text-secondary)]",
} as const;

/** İşaretli fark, renk ve ok ikonuyla (tasarım kuralları §7 Tablo). Boşsa "—". */
export function GapValue({ gap, className }: { gap: number | null; className?: string }) {
  if (gap === null) return <span className="text-[var(--text-secondary)]">{EMPTY_CELL}</span>;
  const direction = gapDirection(gap);
  // Efe (23 Ara): a score change is ↑ / ↓ everywhere (▲ / ▼ only for rank).
  const Icon = direction === "up" ? ArrowUp : direction === "down" ? ArrowDown : Minus;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-semibold tabular-nums",
        DIRECTION_TEXT[direction],
        className,
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
      {formatGap(gap)}
    </span>
  );
}

export function MemberAvatar({ initials, size = "md" }: { initials: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--avatar-katilimci)] font-semibold text-[var(--avatar-text)]",
        size === "lg" ? "size-14 text-lg" : "size-10 text-sm",
      )}
    >
      {initials}
    </span>
  );
}

/** Özet kartı: üstte etiket, ortada büyük değer, altta açıklama. */
export function SummaryCard({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <Card className="gap-2 px-5">
      <p className="text-sm text-[var(--text-secondary)]">{label}</p>
      <div className="font-heading text-h2 font-semibold">{value}</div>
      {note ? <div className="text-sm text-[var(--text-secondary)]">{note}</div> : null}
    </Card>
  );
}
