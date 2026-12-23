// Small shared pieces of "Sonuçlarım" and "Karşılaştırma". No hooks: server and client code use them.
import type * as React from "react";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Delta } from "@/components/ui-kit/change-bars";
import { ScoreAxis, ScoreDumbbell } from "@/features/growth-comparison/score-rail";
import { FULL_SCORE_SCALE, type ScoreScale } from "@/features/growth-comparison/side-style";
import { cn } from "@/lib/utils";
import { COMPARE_COLORS } from "@/lib/ui-kit/chart-colors";
import Link from "next/link";

import { formatScore, RELATIONS, type Relation } from "./calculate-results";
import { CHANGE_LABELS, changeDirection, formatDifference } from "./compare-my-periods";
import type { RelationScores } from "./my-journey";
import { SELF_GAP_LABELS, type SelfGapLabel } from "./self-gap";

/** Colours of the two compared periods; the second is not a relation colour, so nobody is implied. */
export const PERIOD_COLORS = COMPARE_COLORS;

/** "Sen" form of the relation names on the participant's screens. */
export const RELATION_SHORT_LABELS: Record<Relation, string> = {
  self: "Öz",
  teammate: "Akran",
  mentor: "Mentor",
  program_team: "Program ekibi",
};

const scoreText = (score: number | null) => (score === null ? "—" : formatScore(score));

/** The one sentence under a chart (prototype `.say`). */
export function Insight({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p className="border-l-[3px] border-[var(--accent-default)] bg-[var(--accent-subtle)] px-4 py-2.5 text-[var(--text-primary)]">
      {children}
    </p>
  );
}

/** Signed change; the direction is also said in words for screen readers. */
export function ChangeChip({ difference }: { difference: number | null }) {
  if (difference === null) return <span className="text-[var(--text-secondary)]">—</span>;
  const direction = changeDirection(difference);
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-[var(--radius-button)] px-2 text-xs font-semibold tabular-nums",
        direction === "increase"
          ? "bg-[color-mix(in_srgb,var(--status-success-fg)_8%,var(--bg-page))] text-[var(--status-success-fg)]"
          : direction === "decrease"
            ? "bg-[color-mix(in_srgb,var(--status-error-fg)_12%,var(--bg-page))] text-[var(--status-error-fg)]"
            : "bg-[var(--bg-muted)] text-[var(--text-primary)]",
      )}
    >
      {formatDifference(difference)}
      <span className="sr-only"> {CHANGE_LABELS[direction]}</span>
    </span>
  );
}

/** The shared Delta (↑ / ↓ with DELTA_COLORS), or "—" without a difference. */
export function DeltaOrDash({ difference }: { difference: number | null }) {
  if (difference === null) return <span className="text-[var(--text-secondary)]">—</span>;
  return <Delta value={difference} />;
}

export function LegendDot({ color, hollow = false }: { color: string; hollow?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-3 shrink-0 rounded-full border-2"
      style={{ borderColor: color, background: hollow ? "var(--bg-surface)" : color }}
    />
  );
}

export function Legend({ items }: { items: readonly { label: string; color: string; hollow?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Grafik açıklaması">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-2">
          <LegendDot color={item.color} hollow={item.hollow} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const TRACK_MAX = 5;
const position = (score: number) => `${(Math.min(TRACK_MAX, Math.max(0, score)) / TRACK_MAX) * 100}%`;

/**
 * One line of a start → end list. Efe (23 Ara, design system): the shared dumbbell (ScoreDumbbell) on one
 * zoomed axis for the whole list (`scale`, from scoreScale; ChangeRowAxis under the list writes its ticks and
 * "Ölçek: x–y"), thin grid lines, the dots at least 24px apart, the line coloured by the change (DELTA).
 */
export function ChangeRow({
  name,
  note,
  first,
  second,
  difference,
  delta = false,
  scale = FULL_SCORE_SCALE,
}: {
  name: string;
  note?: React.ReactNode;
  first: number | null;
  second: number | null;
  difference: number | null;
  /** The change as the shared Delta (↑ / ↓, DELTA_COLORS) instead of the chip; design-rules §7. */
  delta?: boolean;
  /** The list's shared axis (default the full 0–5). */
  scale?: ScoreScale;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 border-t border-[var(--border-default)] py-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto]">
      <span className="flex flex-wrap items-center gap-2 font-semibold">
        {name}
        {note}
      </span>
      <span className="order-last col-span-2 min-w-0 sm:order-none sm:col-span-1">
        <ScoreDumbbell first={first} second={second} scale={scale} judged values={false} />
      </span>
      <span className="flex min-w-[9rem] items-center justify-end gap-2 font-semibold tabular-nums">
        {scoreText(first)} → {scoreText(second)}
        {delta ? <DeltaOrDash difference={difference} /> : <ChangeChip difference={difference} />}
      </span>
    </li>
  );
}

/** Two filled dots, as on Gelişim karşılaştırması and Karşılaştırma (COMPARE colours). */
export function ChangeRowLegend({ first, second }: { first: string; second: string }) {
  return (
    <Legend
      items={[
        { label: first, color: PERIOD_COLORS.first },
        { label: second, color: PERIOD_COLORS.second },
      ]}
    />
  );
}

/** The ticks of a ChangeRow list's axis (same columns as the rows) and, when zoomed, "Ölçek: x–y". */
export function ChangeRowAxis({ scale }: { scale: ScoreScale }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto]">
      <div className="col-span-2 sm:col-span-1 sm:col-start-2">
        <ScoreAxis scale={scale} values={false} />
        {scale.zoomed ? <p className="text-center text-xs text-[var(--text-secondary)]">Ölçek: {scale.label}</p> : null}
      </div>
      <span aria-hidden="true" className="hidden min-w-[9rem] sm:block" />
    </div>
  );
}

/** Horizontal score bar on the 0–5 scale with its value. */
export function ScoreLine({ score, color, label }: { score: number | null; color: string; label?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-3">
      <div aria-hidden="true" className="h-3 overflow-hidden rounded-[var(--radius-button)] bg-[var(--bg-muted)]">
        {score !== null && (
          <div className="h-full rounded-[var(--radius-button)]" style={{ width: position(score), background: color }} />
        )}
      </div>
      {/* leading-none: the number sits on the bar's middle line. */}
      <span className="text-right leading-none font-semibold tabular-nums">
        {label && <span className="sr-only">{label}: </span>}
        {scoreText(score)}
      </span>
    </div>
  );
}

/** "Kim nasıl değerlendirdi?" – one bar per relation and period. */
export function RelationBars({ sides }: { sides: readonly { title: string; color?: string; scores: RelationScores }[] }) {
  return (
    <dl className="flex flex-col gap-4">
      {RELATIONS.map((relation) => (
        <div key={relation} className="flex flex-col gap-1.5">
          <dt className="text-sm font-semibold">{RELATION_SHORT_LABELS[relation]}</dt>
          {sides.map((side) => (
            <dd key={side.title}>
              <ScoreLine score={side.scores[relation]} color={side.color ?? "var(--chart-single)"} label={side.title} />
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

/** Shown when there is only one period: what is missing, and what can already be read. */
export function SinglePeriodNote({
  title,
  description,
  period,
}: {
  title: string;
  description: string;
  period: { title: string; scores: RelationScores };
}) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle as="h2">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle as="h2">Kim nasıl değerlendirdi?</CardTitle>
          <CardDescription>{period.title} · puan 0–5</CardDescription>
        </CardHeader>
        <CardContent>
          <RelationBars sides={[period]} />
        </CardContent>
      </Card>
    </div>
  );
}

const STEPS = [
  ["Formlar doldurulur", "Sen ve seni değerlendirenler formları dönem kapanana kadar gönderir."],
  ["Dönem kapanır", "Puanlar hesaplanır, program ekibi kontrol eder."],
  ["Sonuçlar yayımlanır", "Bildirim gelir, puanların ve yorumların burada açılır."],
] as const;

/** No published result yet: how results come to be, and the way to the forms. */
export function NoResultsYet({ title }: { title: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{title}</CardTitle>
        <CardDescription>Sonuçların üç adımda hazır olur.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <ol className="grid gap-5 md:grid-cols-3">
          {STEPS.map(([name, text], index) => (
            <li key={name} className="flex flex-col gap-1 border-t-[3px] border-[var(--border-strong)] pt-3">
              <span className="font-semibold">
                {index + 1}. {name}
              </span>
              <span className="text-sm text-[var(--text-secondary)]">{text}</span>
            </li>
          ))}
        </ol>
        <Link href="/degerlendirmelerim" className={buttonVariants({ className: "w-fit" })}>
          Formlarını gör
        </Link>
      </CardContent>
    </Card>
  );
}

/** "Kör nokta" / "Gizli güç". The warning badge's text is --text-primary in the whole project (globals.css). */
export function SelfGapBadge({ label }: { label: SelfGapLabel | null }) {
  if (!label) return null;
  return <Badge variant={label === "blindSpot" ? "warning" : "info"}>{SELF_GAP_LABELS[label]}</Badge>;
}
