// "Dönem özeti" (035; first card of /donemler since 038; a vertical timeline
// since 038 EK 3): pill filters (program period, sprint, status), a summary
// line, one card per sprint / inventory on a line with status nodes, a legend,
// then three info boxes. Server component; the rows come from the period list
// the page already loaded.
//
// URL parameters: the page's own `donem`, `sprint` and `status` are reused, so
// the whole page follows the one program period picker.
import Link from "next/link";
import { Users } from "lucide-react";

import { badgeVariants } from "@/components/ui/badge";
import type { PeriodDisplayStatus } from "@/lib/status-labels";
import { cn } from "cn";

import type {
  IterationOption,
  IterationSprint,
  PeriodListItem,
  PeriodParticipation,
} from "./load-period-list";
import { shortIterationName } from "./period-detail";
import {
  DEFAULT_PERIOD_LIST_VIEW,
  type PeriodListView,
} from "./period-list-filters";
import {
  buildOverviewRows,
  rowsWithEvaluations,
  closingText,
  completionPercent,
  filterOverviewRows,
  formatDayRange,
  formatTimeRange,
  overviewAction,
  overviewSelectionKey,
  overviewTone,
  pickSelectedOverviewKey,
  type OverviewRow,
} from "./period-overview-table";
// 040 (Claude Yardımcı 2): filter pills, summary line, legend and info cards.
import { PeriodOverviewFilterPills } from "./period-overview-filter-pills";
import {
  OverviewNodeRing,
  PeriodOverviewLegend,
} from "./period-overview-legend";
import { overviewSummaryText } from "./period-overview-summary";
import {
  getPeriodListStatusMeta,
  type PeriodListStatus,
} from "./period-status";

export type PeriodOverviewTableProps = {
  periods: readonly PeriodListItem[];
  iterations: readonly IterationOption[];
  selectedIterationId: number | null;
  iterationSprints: readonly IterationSprint[];
  participationByPeriodId?: Record<string, PeriodParticipation>;
  sprintId?: number;
  status?: PeriodDisplayStatus;
  /** Other page parameters, kept when the filters are sent. */
  teamId?: number;
  query?: string;
  view?: PeriodListView;
  /** "kapanışa N gün" of the open row; the page's request time. */
  now: Date;
  /** `?secim=` (038 EK 5): the selected timeline card; default the one covering `now`. */
  selection?: string;
};

export function PeriodOverviewTable({
  periods,
  iterations,
  selectedIterationId,
  iterationSprints,
  participationByPeriodId,
  sprintId,
  status,
  teamId,
  query = "",
  view = DEFAULT_PERIOD_LIST_VIEW,
  now,
  selection,
}: PeriodOverviewTableProps) {
  const rows = filterOverviewRows(
    buildOverviewRows(
      periods,
      iterationSprints,
      selectedIterationId,
      participationByPeriodId,
    ),
    { sprintId, status },
  );

  const selectedKey = pickSelectedOverviewKey(rows, selection, now);

  const hidden: Record<string, string> = {};
  if (query.trim()) hidden.q = query.trim();
  if (teamId !== undefined) hidden.team = String(teamId);
  if (view !== DEFAULT_PERIOD_LIST_VIEW) hidden.gorunum = view;

  return (
    // 038: at the top of the page, a card without its own heading; the name is
    // for screen readers only.
    <section
      id="period-overview"
      aria-label="Program dönemi özeti"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        {/* User (20 Ara): the filter on the left, the counts as a small card in the right corner. */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <PeriodOverviewFilterPills
            hidden={hidden}
            pills={[
              {
                id: "overview-iteration",
                name: "donem",
                label: "Program dönemi",
                value:
                  selectedIterationId === null
                    ? ""
                    : String(selectedIterationId),
                withCalendarIcon: true,
                options: iterations.map((iteration) => ({
                  id: iteration.id,
                  name: shortIterationName(iteration.name),
                })),
              },
              // User (20 Ara): the "Sprint" and "Durum" pills were removed.
            ]}
          />
          {/* 050 EK 1: sprints without an evaluation have a row but are not counted. */}
          <OverviewSummaryCard text={overviewSummaryText(rowsWithEvaluations(rows))} />
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            Bu seçimde değerlendirme yok.
          </p>
        ) : (
          <ol className="relative flex flex-col gap-4">
            {rows.map((row, index) => (
              <TimelineItem
                key={row.key}
                row={row}
                now={now}
                selected={overviewSelectionKey(row) === selectedKey}
                last={index === rows.length - 1}
              />
            ))}
          </ol>
        )}

        <PeriodOverviewLegend />

        {/* User (20 Ara): the three info cards (360° modeli, İsimlendirme, Kavramlar) were removed. */}
      </div>
    </section>
  );
}

function TimelineItem({
  row,
  now,
  selected,
  last = false,
}: {
  row: OverviewRow;
  now: Date;
  selected: boolean;
  last?: boolean;
}) {
  const tone = overviewTone(row.status);
  const open = tone === "open";
  const action = overviewAction(row);
  const percent = completionPercent(row.completed, row.assigned);
  const statusLabel = getPeriodListStatusMeta(row.status).label;

  return (
    <li className="relative flex items-start gap-4">
      {/* Efe (23 Ara): the line to the next node, from this node's centre to the next one's (gap 16px +
          node centre 36px); green after a closed item, neutral otherwise. */}
      {!last && (
        <span
          aria-hidden="true"
          data-slot="timeline-line"
          className={cn(
            "absolute top-9 -bottom-[52px] left-[11px] w-px",
            tone === "done" ? "bg-[var(--status-success-fg)]" : "bg-[var(--border-card)]",
          )}
        />
      )}
      {/* Same node as the legend (check / pulse / dashed pencil); it names the status for screen readers. */}
      <OverviewNodeRing tone={tone} labelled className="z-10 mt-6 size-6" />
      {/* Efe (23 Ara): a click anywhere on the card opens it (the sprint page, or the inventory's
          page / edit page), through one real stretched link; the separate "Takip et ›" link is gone.
          The amber frame shows on hover (User, 20 Ara). The node keeps showing the status. */}
      <div
        data-slot="timeline-card"
        data-selected={selected ? "true" : undefined}
        className={cn(
          "relative grid min-w-0 flex-1 cursor-pointer items-center gap-4 rounded-[var(--radius-card)] border p-4 transition-colors duration-150 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_auto]",
          "has-[a[data-slot=row-link]:focus-visible]:outline-2 has-[a[data-slot=row-link]:focus-visible]:outline-offset-2 has-[a[data-slot=row-link]:focus-visible]:outline-[var(--accent-default)]",
          // User (20 Ara): the amber frame shows on HOVER, not on click/selection.
          "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent-default)] hover:bg-[color-mix(in_srgb,var(--accent-default)_8%,var(--bg-surface))]",
        )}
      >
        <Link
          href={action.href}
          data-slot="row-link"
          aria-label={`${row.title}: ${action.label}`}
          className="absolute inset-0 z-0 rounded-[var(--radius-card)] focus-visible:outline-none"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              {row.title}
            </span>
            {open ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-subtle)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-text)]">
                <span aria-hidden="true">●</span>
                {statusLabel}
              </span>
            ) : (
              <span className="sr-only">Durum: {statusLabel}</span>
            )}
          </div>
          <span className="text-sm text-[var(--text-secondary)]">
            {open
              ? `${row.subtitle} · ${closingText(row.endsAt, now)}`
              : row.subtitle}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-base text-[var(--text-primary)] tabular-nums">
            {formatDayRange(row.startsAt, row.endsAt)}
          </span>
          {open ? (
            <>
              <span className="text-sm text-[var(--text-secondary)] tabular-nums">
                %{percent} tamamlandı
              </span>
              <span
                aria-hidden="true"
                className="h-1 w-full max-w-40 overflow-hidden rounded-full bg-[var(--bg-muted)]"
              >
                <span
                  className="block h-full rounded-full bg-[var(--accent-default)]"
                  style={{ width: `${percent}%` }}
                />
              </span>
            </>
          ) : (
            <span className="text-sm text-[var(--text-secondary)] tabular-nums">
              {row.hasEvaluations === false ? null : formatTimeRange(row.startsAt, row.endsAt)}
            </span>
          )}
        </div>

        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--bg-muted)] px-3 py-1 text-xs font-medium whitespace-nowrap text-[var(--text-primary)] tabular-nums">
          {row.kind === "inventory" && (
            <Users aria-hidden="true" className="size-3.5" />
          )}
          {row.scopeText}
        </span>

      </div>
    </li>
  );
}

/**
 * Small round status pill without a dot, used in the sprint page heading
 * (038 EK 2). Labels come from the shared status meta (status-labels.ts,
 * unchanged); tones from the status tokens: closed / published green, open
 * info, draft neutral.
 */
const PILL_TONES: Partial<
  Record<
    PeriodListStatus,
    NonNullable<Parameters<typeof badgeVariants>[0]>["variant"]
  >
> = {
  draft: "neutral",
  active: "info",
  closed: "success",
  published: "success",
};

export function OverviewStatusPill({ status }: { status: PeriodListStatus }) {
  const meta = getPeriodListStatusMeta(status);
  const tone = PILL_TONES[status];
  return (
    <span
      data-slot="badge"
      className={cn(
        badgeVariants({ variant: tone ?? meta.variant }),
        tone === undefined && meta.className,
        "rounded-full px-2.5",
      )}
    >
      {meta.label}
    </span>
  );
}

/**
 * "6 değerlendirme · 3 kapandı · 1 açık · 2 taslak" as a small corner card:
 * each part on its own, the number bold.
 */
function OverviewSummaryCard({ text }: { text: string }) {
  const parts = text.split(" · ");
  return (
    <p
      aria-live="polite"
      aria-label={text}
      data-slot="overview-summary-card"
      // Efe (23 Ara): wraps on a phone instead of running past the screen (392px at 390).
      className="ml-auto flex max-w-full min-w-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--radius-card)] border border-l-[3px] border-[var(--border-card)] border-l-[var(--accent-default)] bg-[var(--bg-muted)] px-4 py-3 sm:px-5 text-sm text-[var(--text-secondary)] shadow-[var(--shadow-card)]"
    >
      {parts.map((part, index) => {
        const match = /^(\d+)\s+(.*)$/.exec(part);
        return (
          <span
            key={part}
            aria-hidden="true"
            className="flex items-center gap-4 whitespace-nowrap"
          >
            {index > 0 && <span className="h-5 w-px bg-[var(--border-card)]" />}
            {match ? (
              <span>
                <span className="text-lg font-semibold text-[var(--text-primary)] tabular-nums">
                  {match[1]}
                </span>{" "}
                {match[2]}
              </span>
            ) : (
              part
            )}
          </span>
        );
      })}
    </p>
  );
}
