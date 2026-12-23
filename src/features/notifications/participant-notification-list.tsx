"use client";

// Katılımcının bildirim satırları: Bildirimler sayfası ve Genel bakış'taki "Yeni ne var?" aynı satırı kullanır.
import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { buttonVariants } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";
import { formatScore } from "@/features/results/calculate-results";
import { sprintChoiceLabel } from "@/features/results/program-name";
import { cn } from "@/lib/utils";

import { markNotificationReadAction } from "./actions";
import { relativeTimeLabel } from "./notifications";
import type { NotificationGroup, ParticipantNotification } from "./participant-notifications";

type ListProps = {
  groups: readonly NotificationGroup[];
  /** Göreli zaman sunucu ve tarayıcıda aynı çıksın diye sunucudan verilir. */
  nowIso: string;
  /** Kısa satır: düğme, puan ve eski bildirimler gösterilmez (Genel bakış). */
  compact?: boolean;
};

export function ParticipantNotificationList({ groups, nowIso, compact = false }: ListProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const now = new Date(nowIso);

  function handleOpen(group: NotificationGroup) {
    if (group.unreadIds.length === 0) return;
    setError(null);
    startTransition(async () => {
      const results = await Promise.all(group.unreadIds.map((id) => markNotificationReadAction(id)));
      const failed = results.find((result) => !result.ok);
      if (failed && !failed.ok) setError(failed.message);
      router.refresh();
    });
  }

  return (
    <>
      {error ? <StatusMessage variant="error">{error}</StatusMessage> : null}
      <ul className="divide-y divide-[var(--border-default)]">
        {groups.map((group) => (
          <li key={group.head.id} className={cn("flex items-start gap-3.5", compact ? "py-3 first:pt-0" : "py-4")}>
            <Row group={group} now={now} compact={compact} onOpen={() => handleOpen(group)} />
          </li>
        ))}
      </ul>
    </>
  );
}

function Row({
  group,
  now,
  compact,
  onOpen,
}: {
  group: NotificationGroup;
  now: Date;
  compact: boolean;
  onOpen: () => void;
}) {
  const { head, older } = group;
  const unread = group.unreadIds.length > 0;
  const meta = [head.deadline, relativeTimeLabel(head.createdAt, now)].filter(Boolean).join(" · ");
  const titleClass = cn("text-left text-[var(--text-primary)]", unread && "font-semibold");
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "grid size-11 shrink-0 place-items-center rounded-[var(--radius-card)] text-xl",
          unread ? "bg-[var(--accent-subtle)]" : "bg-[var(--bg-card)]",
        )}
      >
        {head.emoji}
      </span>
      <div className="min-w-0 flex-1">
        {head.href ? (
          <Link
            href={head.href}
            onClick={onOpen}
            className={cn(
              titleClass,
              "transition-colors hover:text-[var(--accent-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]",
            )}
          >
            {sprintChoiceLabel(head.title)}
          </Link>
        ) : unread ? (
          <button type="button" onClick={onOpen} className={cn(titleClass, "cursor-pointer transition-colors hover:text-[var(--accent-text)]")}>
            {sprintChoiceLabel(head.title)}
          </button>
        ) : (
          <p className={titleClass}>{sprintChoiceLabel(head.title)}</p>
        )}
        {head.message ? <p className="mt-0.5 text-sm">{head.message}</p> : null}
        {!compact && head.score ? <Score score={head.score} /> : null}
        <p className="mt-0.5 text-sm text-[var(--text-secondary)] tabular-nums">{meta}</p>
        {!compact && head.actionLabel && head.href ? (
          <Link
            href={head.href}
            onClick={onOpen}
            className={buttonVariants({ variant: "outline", size: "sm", className: "relative mt-2.5 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2" })}
          >
            {head.actionLabel}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
        {!compact && older.length > 0 ? <Older items={older} now={now} /> : null}
      </div>
      {unread ? (
        <span className="mt-2 shrink-0">
          <span aria-hidden="true" className="block size-2 rounded-full bg-[var(--accent-default)]" />
          <span className="sr-only">Okunmadı</span>
        </span>
      ) : null}
    </>
  );
}

function Score({ score }: { score: NonNullable<ParticipantNotification["score"]> }) {
  const { value, previous, change } = score;
  return (
    <p className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] bg-[var(--bg-card)] px-3 py-1.5 font-semibold tabular-nums">
      {previous === null ? `Genel puanın ${formatScore(value)}` : `${formatScore(previous)} → ${formatScore(value)}`}
      {change !== null && change !== 0 ? (
        <span className={change > 0 ? "text-[var(--status-success-fg)]" : "text-[var(--status-warning-fg)]"}>
          {change > 0 ? "↑ +" : "↓ −"}
          {formatScore(Math.abs(change))}
        </span>
      ) : null}
    </p>
  );
}

function Older({ items, now }: { items: readonly ParticipantNotification[]; now: Date }) {
  return (
    <details className="group mt-1.5 text-sm">
      {/* Efe (23 Ara): an opening control looks like a small outline button with a chevron. */}
      <summary
        className={buttonVariants({
          variant: "outline",
          size: "sm",
          className: "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden",
        })}
      >
        Bu dönemin {items.length} eski bildirimi
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--text-secondary)]">
        {items.map((item) => (
          <li key={item.id}>
            {sprintChoiceLabel(item.title)}, {relativeTimeLabel(item.createdAt, now)}
          </li>
        ))}
      </ul>
    </details>
  );
}
