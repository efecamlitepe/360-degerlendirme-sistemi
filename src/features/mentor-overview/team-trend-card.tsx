// "Ekibin nasıl gidiyor?" (Efe, 23 Ara): the team average of the last sprints on a zoomed axis, the change
// between each two sprints on the chart, and the members who moved most. It takes the place of the separate
// "Ekip ortalaması" card and the sprint line on the mentor's Genel bakış, so nothing is shown twice.
// The chart is an SVG line and area (stretched to the box) with HTML dots and labels placed in percent, so the
// text never stretches; on first load it draws in from the left (globals.css overview-trend-rise).
import type * as React from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Delta, formatSignedOne } from "@/components/ui-kit/change-bars";
import { LinkButton } from "@/components/ui-kit/link-button";
import { scoreScale } from "@/features/growth-comparison/side-style";
import { formatScore } from "@/features/results/calculate-results";
import { AREA_OPACITY, DELTA_COLORS } from "@/lib/ui-kit/chart-colors";
import { cn } from "@/lib/utils";

import type { TeamTrend } from "./mentor-overview";

/** Left and right room inside the plot, in percent, so the first and last dots and labels fit. */
const EDGE = 6;

export function TeamTrendCard({
  trend,
  teamResultsHref,
  teamPicker = null,
}: {
  trend: TeamTrend;
  teamResultsHref: string | null;
  /** Team choice (only when the mentor has more than one team): the line is always one team. */
  teamPicker?: React.ReactNode;
}) {
  const last = trend.points.at(-1) ?? null;
  return (
    <Card className="min-w-0 gap-4">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle as="h2">Ekibin nasıl gidiyor?</CardTitle>
        {teamPicker}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {last === null ? (
          <p className="text-sm text-[var(--text-secondary)]">
            Ekip ortalaması henüz hesaplanmadı.
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <p className="text-sm text-[var(--text-secondary)]">
                Ekip ortalaması · {last.label}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="font-heading text-display leading-none font-semibold tabular-nums">
                  {formatScore(last.score)}
                  <span className="text-base font-normal text-[var(--text-secondary)]">
                    {" "}
                    / 5
                  </span>
                </p>
                {trend.lastChange !== null ? (
                  <span className="rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2 py-1">
                    <Delta
                      value={trend.lastChange}
                      suffix="önceki sprinte göre"
                    />
                  </span>
                ) : null}
              </div>
            </div>
            <TrendSentence trend={trend} />
            {trend.points.length >= 2 ? <TrendChart trend={trend} /> : null}
          </>
        )}

        {trend.improvers.length > 0 ? (
          <section
            aria-labelledby="team-improvers-heading"
            className="flex flex-col gap-2 border-t border-[var(--border-default)] pt-4"
          >
            <h3
              id="team-improvers-heading"
              className="text-sm font-medium text-[var(--text-secondary)]"
            >
              En çok ilerleyenler
            </h3>
            <ul className="flex flex-col gap-3">
              {trend.improvers.map((member) => (
                <li key={member.id} className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-muted)] text-sm font-semibold"
                  >
                    {initials(member.name)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">
                      {member.name}
                    </span>
                    <span className="text-sm text-[var(--text-secondary)]">
                      {trend.improversSince} → {last?.label}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2 py-1">
                    <Delta value={member.change} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {teamResultsHref ? (
          <div className="mt-auto">
            <LinkButton href={teamResultsHref} arrow>
              Ekip sonuçlarını gör
            </LinkButton>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function TrendSentence({ trend }: { trend: TeamTrend }) {
  if (trend.lastChange === null) return null;
  const lead =
    trend.risingSprints >= 3 ? (
      <>
        Ekibin <strong>{trend.risingSprints} sprinttir yükseliyor</strong>
      </>
    ) : trend.lastChange > 0 ? (
      <>
        Ekip <strong>son sprintte yükseldi</strong>
      </>
    ) : trend.lastChange < 0 ? (
      <>
        Ekip <strong>son sprintte düştü</strong>
      </>
    ) : (
      <>
        Ekibin puanı <strong>son sprintte aynı kaldı</strong>
      </>
    );
  // With two sprints the total is the same as the last change, so it is not repeated.
  const total = trend.points.length >= 3 ? trend.total : null;
  return (
    <p>
      {lead}
      {total !== null ? (
        <>
          ; ilk sprintten bu yana toplam{" "}
          <span
            className="font-semibold tabular-nums"
            style={{ color: deltaColor(total) }}
          >
            {formatSignedOne(total)}
          </span>
        </>
      ) : null}
      .
    </p>
  );
}

function TrendChart({ trend }: { trend: TeamTrend }) {
  const scale = scoreScale(trend.points.map((point) => point.score));
  const count = trend.points.length;
  const xs = trend.points.map(
    (_, index) => EDGE + (index * (100 - 2 * EDGE)) / (count - 1),
  );
  const ys = trend.points.map((point) => 100 - scale.percent(point.score));
  const line = xs
    .map((x, index) => `${index === 0 ? "M" : "L"}${x},${ys[index]}`)
    .join(" ");
  const area = `${line} L${xs.at(-1)},100 L${xs[0]},100 Z`;
  const description = trend.points
    .map((point) => `${point.fullLabel} ${formatScore(point.score)}`)
    .join(", ");

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex gap-2">
        {/* Axis ticks of the zoomed scale. */}
        <div
          aria-hidden="true"
          className="relative mt-8 h-40 w-8 shrink-0 text-xs text-[var(--text-secondary)] tabular-nums"
        >
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${100 - scale.percent(tick)}%` }}
            >
              {formatScore(tick)}
            </span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div
            role="img"
            aria-label={`Ekip ortalaması sprintlere göre: ${description}`}
            className="relative mt-8 h-40"
          >
            {scale.ticks.map((tick) => (
              <span
                key={tick}
                aria-hidden="true"
                className="absolute inset-x-0 border-t border-[var(--border-default)]"
                style={{ top: `${100 - scale.percent(tick)}%` }}
              />
            ))}
            <div
              aria-hidden="true"
              className="overview-trend-rise absolute inset-0"
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 size-full overflow-visible"
              >
                <path d={area} fill="var(--chart-single)" fillOpacity={AREA_OPACITY} />
                <path
                  d={line}
                  fill="none"
                  stroke="var(--chart-single)"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {trend.points.map((point, index) => {
                const isLast = index === count - 1;
                return (
                  <span key={point.periodId}>
                    <span
                      className={cn(
                        "absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[var(--chart-single)]",
                        isLast
                          ? "size-5 border-0 bg-[var(--chart-single)]"
                          : "size-3.5 border-2 bg-[var(--bg-surface)]",
                      )}
                      style={{ left: `${xs[index]}%`, top: `${ys[index]}%` }}
                    />
                    <span
                      className={cn(
                        "absolute -translate-x-1/2 -translate-y-[calc(100%+0.75rem)] font-semibold tabular-nums",
                        isLast ? "text-base" : "text-sm",
                      )}
                      style={{ left: `${xs[index]}%`, top: `${ys[index]}%` }}
                    >
                      {formatScore(point.score)}
                    </span>
                  </span>
                );
              })}
              {/* The change between two sprints, under the middle of the segment. */}
              {trend.steps.map((step, index) => (
                <span
                  key={trend.points[index + 1]!.periodId}
                  className="absolute -translate-x-1/2 translate-y-3 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-1.5 py-0.5 text-xs font-semibold tabular-nums"
                  style={{
                    left: `${(xs[index]! + xs[index + 1]!) / 2}%`,
                    top: `${(ys[index]! + ys[index + 1]!) / 2}%`,
                    color: deltaColor(step),
                  }}
                >
                  {formatSignedOne(step)}
                </span>
              ))}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="relative h-5 text-sm text-[var(--text-secondary)]"
          >
            {trend.points.map((point, index) => (
              <span
                key={point.periodId}
                title={point.fullLabel}
                className={cn(
                  // Each label fits its share of the axis; the full name is in the title.
                  "absolute -translate-x-1/2 truncate text-center whitespace-nowrap",
                  index === count - 1 &&
                    "font-semibold text-[var(--text-primary)]",
                )}
                style={{
                  left: `${xs[index]}%`,
                  maxWidth: `${(100 - 2 * EDGE) / Math.max(count - 1, 1)}%`,
                }}
              >
                {point.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="text-sm text-[var(--text-secondary)]">
        Etiketler sprintten sprinte değişimi gösterir.
        {scale.zoomed
          ? ` Eksen ${scale.label} aralığında yakınlaştırılmıştır.`
          : null}
      </figcaption>
    </figure>
  );
}

function deltaColor(value: number): string {
  return value > 0
    ? DELTA_COLORS.up
    : value < 0
      ? DELTA_COLORS.down
      : DELTA_COLORS.same;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const letters =
    parts.length > 1 ? [parts[0]![0], parts.at(-1)![0]] : [parts[0]?.[0]];
  return letters.filter(Boolean).join("").toLocaleUpperCase("tr");
}
