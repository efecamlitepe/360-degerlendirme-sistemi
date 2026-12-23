// "Süre" card of the team detail page (Efe, 23 Ara): countdown, a time bar from start to end with today on it,
// and the days as small figures. `today` comes from the server, so the browser's clock is never read.
import { CalendarClock } from "lucide-react";

import { MeterBar } from "@/components/ui-kit/meter-bar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIstanbulEdge, formatIstanbulLongDate } from "@/features/period/date-time";
import { enterDelay } from "@/lib/ui-kit/chart-enter";
import { cn } from "@/lib/utils";

import type { SelectablePeriod } from "./completion";
import { type PeriodTimeline, periodTimeline } from "./team-detail";

function headline(timeline: PeriodTimeline, endsAt: string): string {
  switch (timeline.state) {
    case "closed":
      // Closed before its end: the real closing day is not known here, so no date.
      return timeline.leftDays > 0 ? "Kapandı" : `Kapandı · ${formatIstanbulLongDate(endsAt)}`;
    case "upcoming":
      return timeline.startsInDays === 1 ? "Yarın başlıyor" : `${timeline.startsInDays} gün sonra başlıyor`;
    case "overdue":
      return "Süresi doldu";
    case "open":
      return timeline.leftDays === 0 ? "Bugün bitiyor" : `${timeline.leftDays} gün kaldı`;
  }
}

export function PeriodTimeCard({ period, today }: { period: SelectablePeriod; today: string | null }) {
  const { startsAt, endsAt } = period;
  const timeline = periodTimeline(period, today);

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Süre</CardTitle>
        <CardDescription>Türkiye saatiyle</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-6">
        {timeline && endsAt && (
          <div className="flex flex-col gap-1">
            <p
              className={cn(
                "flex items-center gap-2.5 font-heading text-[length:var(--font-size-h1)] leading-tight font-semibold tabular-nums",
                timeline.endingSoon && "text-[var(--status-warning-fg)]",
              )}
            >
              {timeline.endingSoon && <CalendarClock aria-hidden="true" className="size-7 shrink-0" />}
              {headline(timeline, endsAt)}
            </p>
            {timeline.state === "open" && (
              <p className="text-sm text-[var(--text-secondary)] tabular-nums">Sürenin %{timeline.percent} kadarı geçti</p>
            )}
          </div>
        )}
        <div className="flex flex-col gap-3">
          {timeline && <TimeBar timeline={timeline} />}
          <dl className="flex justify-between gap-4 text-sm">
            <div>
              <dt className="text-[var(--text-secondary)]">Başlangıç</dt>
              <dd className="font-semibold tabular-nums">{formatIstanbulEdge(startsAt, "start")}</dd>
            </div>
            {endsAt && (
              <div className="text-right">
                <dt className="text-[var(--text-secondary)]">Bitiş</dt>
                <dd className="font-semibold tabular-nums">{formatIstanbulEdge(endsAt, "end")}</dd>
              </div>
            )}
          </dl>
        </div>
        {timeline && (
          // The rows share the height left by the taller card next to it, so no empty block stays.
          <dl className="flex flex-1 flex-col divide-y divide-[var(--border-default)] border-t border-[var(--border-default)] text-sm">
            <Figure label="Toplam" value={`${timeline.totalDays} gün`} />
            <Figure label="Geçen" value={`${timeline.passedDays} gün`} />
            <Figure label="Kalan" value={`${timeline.leftDays} gün`} />
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

function TimeBar({ timeline }: { timeline: PeriodTimeline }) {
  const { percent } = timeline;
  const showToday = timeline.state === "open";
  return (
    <div className={cn("relative", showToday && "pt-6")}>
      <MeterBar percent={percent} size="lg" label="Geçen süre" className="overview-meter-rise" />
      {showToday && (
        // Text and mark appear when the bar has filled.
        <div aria-hidden="true" className="overview-ring-label" style={{ animationDelay: enterDelay(1) }}>
          <span
            className={cn(
              "absolute top-0 text-xs font-semibold",
              // Near an end the text stays inside the card.
              percent < 10 ? "" : percent > 90 ? "-translate-x-full" : "-translate-x-1/2",
            )}
            style={{ left: `${percent}%` }}
          >
            Bugün
          </span>
          <span
            className="absolute top-5 -bottom-1 w-0.5 -translate-x-1/2 bg-[var(--text-primary)]"
            style={{ left: `${percent}%` }}
          />
        </div>
      )}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-1 items-center justify-between gap-4 py-3 last:pb-0">
      <dt className="text-[var(--text-secondary)]">{label}</dt>
      <dd className="font-heading text-[length:var(--font-size-h3)] font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
