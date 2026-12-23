// Period list with filters (US 1.1.2), in the prototype "Dönemler" layout:
// KPI cards, a two-week timeline, status pills and the table with a "⋯" menu.
// A Server Component; only the row menu is a small client component.
// The sprint/team filter form is a plain GET form, so it works without JavaScript.

import Link from "next/link";
import {
  Check,
  ClipboardList,
  Clock,
  Flag,
  Hexagon,
  LayoutGrid,
  LockOpen,
  Pencil,
  PencilLine,
  Plus,
  Search,
  Table2,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { cn } from "cn";

import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { hasPeriodScope } from "@/features/period-scope/rules";
import { KpiCard } from "@/components/ui-kit/kpi-card";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { SEGMENTED_RAIL_CLASS, segmentedButtonClass } from "@/lib/ui-kit/segmented";
import { TONE_ICON_CLASSES, type Tone } from "@/lib/ui-kit/tones";
import {
  getPeriodStatusMeta,
  PERIOD_DISPLAY_STATUSES,
  type PeriodDisplayStatus,
} from "@/lib/status-labels";
import { LinkButton } from "@/components/ui-kit/link-button";
import { SoftGetForm } from "@/components/ui-kit/soft-get-form";

import { formatIstanbulDateRange, formatIstanbulLongDate } from "./date-time";
import { isClosablePeriod } from "./close-period";
import { DeletePeriodNavigateButton } from "./delete-period-navigate-button";
import { ExtendPeriodButton } from "./extend-period-button";
import { selectClassName } from "./form-styles";
import { inventoryAnswersHref } from "./inventory-answers";
import type { SelectOption } from "./load-period-form-options";
import {
  MISSING_NAME,
  type PeriodList as PeriodListData,
  type PeriodListItem,
  type PeriodParticipation,
} from "./load-period-list";
import { EvaluationTypeList } from "./evaluation-type-row";
import { evaluationTypeHref } from "./evaluation-types";
import { periodDetailPath } from "./period-detail";
import {
  selectStandalonePeriods,
  type SquadCard,
  type StandalonePeriodRow,
} from "./period-groups";
import {
  DEFAULT_PERIOD_LIST_VIEW,
  hasPeriodListFilters,
  NEW_PERIOD_PATH,
  PERIOD_LIST_PATH,
  periodListHref,
  type PeriodListFilters,
  type PeriodListView,
} from "./period-list-filters";
import {
  buildPeriodTimeline,
  countPeriodsByStatus,
  countPeriodsEndingThisMonth,
  formatDayRange,
  formatMonthYear,
  periodDurationDays,
} from "./period-overview";
import { PeriodOverviewTable } from "./period-overview-table-view";
import { PeriodRowMenu, type PeriodRowMenuLink } from "./period-row-menu";
import {
  getPeriodListStatusMeta,
  isEditablePeriodStatus,
  type PeriodListStatus,
} from "./period-status";
import { isInventorySource, PERIOD_SOURCE_LABELS } from "./schemas";

type PeriodListProps = PeriodListData & {
  /**
   * Status pill filter. The list in `periods` is filtered by sprint and team
   * only, so the KPI cards and pill counts cover every status; the status
   * filter is applied here.
   */
  statusFilter?: PeriodDisplayStatus;
  /** "Sprint ya da ekip ara…" text (address bar `q`); matched in the view. */
  query?: string;
  /** View mode from address bar (`gorunum=kart|tablo`), defaults to `"kart"`. */
  view?: PeriodListView;
  /** Current time, for "this month" and the timeline (read once per request). */
  now: Date;
  /** `?secim=`: the selected card of the summary timeline (038 EK 5). */
  overviewSelection?: string;
};

export function PeriodList({
  appliedFilters,
  periods,
  sprints,
  teams,
  canUpdatePeriods,
  canClosePeriods,
  participationByPeriodId,
  selectedIterationId,
  iterationSprints,
  iterations,
  statusFilter,
  query = "",
  view = DEFAULT_PERIOD_LIST_VIEW,
  now,
  overviewSelection,
}: PeriodListProps) {
  const filters: PeriodListFilters = statusFilter
    ? { ...appliedFilters, status: statusFilter }
    : appliedFilters;
  const filtered = hasPeriodListFilters(filters) || query.trim() !== "";

  // 038: the summary card leads the page; its "Program dönemi" filter is the
  // only iteration picker (`?donem=`), so it stays even when the list is empty.
  const overview = (
    <PeriodOverviewTable periods={periods} iterations={iterations} selectedIterationId={selectedIterationId} iterationSprints={iterationSprints} participationByPeriodId={participationByPeriodId} sprintId={appliedFilters.sprintId} status={statusFilter} teamId={appliedFilters.teamId} query={query} view={view} now={now} selection={overviewSelection} />
  );

  // AC4: no periods at all (and, for the cards, no sprint to pick) -> plain message.
  if (periods.length === 0 && !filtered && (iterationSprints.length === 0 || view === "tablo")) {
    return (
      <div className="flex flex-col gap-6">
        {overview}
        <p className="text-sm text-muted-foreground">
          Henüz değerlendirme dönemi yok
        </p>
      </div>
    );
  }

  // The sprint filter is applied here, not in the database (026): the cards need
  // every sprint for the picker and the inventories without a sprint (024).
  // The table keeps its old meaning: KPI cards and pills cover the chosen sprint.
  const tablePeriods =
    filters.sprintId !== undefined ? periods.filter((period) => period.sprintId === filters.sprintId) : periods;
  const counts = countPeriodsByStatus(tablePeriods);
  const matching = searchPeriods(
    statusFilter ? periods.filter((period) => period.status === statusFilter) : periods,
    query,
  );
  const shown =
    filters.sprintId !== undefined ? matching.filter((period) => period.sprintId === filters.sprintId) : matching;

  // 038 EK 2: the squad cards ("Sprint değerlendirmeleri") moved to the sprint
  // page (/donemler/sprint/[sprintId], the "Detay" of a sprint row). The card view
  // keeps the summary card and the inventories without a sprint (024).
  const standalone = view === "kart" ? selectStandalonePeriods(matching, participationByPeriodId) : [];

  return (
    <div className="flex flex-col gap-6">
      {overview}
      {view === "tablo" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-h2 font-semibold text-[var(--text-primary)]">
            Sprint değerlendirmeleri
          </h2>
          {/* The table is reached with ?gorunum=tablo and offers the way back. */}
          <ViewSwitcher filters={filters} query={query} view={view} />
        </div>
      )}

      {view === "kart" ? (
        <StandaloneEvaluations rows={standalone} />
      ) : (
        <>
          <PeriodKpis
            periods={tablePeriods}
            counts={counts}
            now={now}
            participation={participationByPeriodId}
          />
          <PeriodTimeline periods={shown} now={now} />

          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <StatusPills
                filters={filters}
                query={query}
                view={view}
                counts={counts}
                total={tablePeriods.length}
              />
            </div>
            <PeriodListFilterForm
              filters={filters}
              query={query}
              view={view}
              selectedIterationId={selectedIterationId}
              sprints={sprints}
              teams={teams}
            />
          </div>

          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Bu filtrelere uygun dönem yok.{" "}
              <ClearFiltersLink filters={filters} view={view} />
            </p>
          ) : (
            <PeriodTable
              periods={shown}
              canUpdatePeriods={canUpdatePeriods}
              canClosePeriods={canClosePeriods}
              participation={participationByPeriodId}
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * Top-right header action (038): [+ Değerlendirme oluştur]. Efe (21 Ara): program
 * periods (ortak.iterations) come from Program İzleme, so "Dönem oluştur" was removed.
 */
export function PeriodListHeaderActions() {
  return (
    <>
      <Link href={NEW_PERIOD_PATH} className={buttonVariants()}>
        <Plus aria-hidden="true" />
        Değerlendirme oluştur
      </Link>
    </>
  );
}

/** Periods whose sprint or team name contains the text (Turkish case-insensitive). */
export function searchPeriods<T extends Pick<PeriodListItem, "sprintName" | "teamName">>(
  periods: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLocaleLowerCase("tr");
  if (!needle) return [...periods];
  return periods.filter((period) =>
    `${period.sprintName} ${period.teamName}`.toLocaleLowerCase("tr").includes(needle),
  );
}

/**
 * Average completion rate over open and closed periods that have tasks
 * (each period counts once). Null when there is none.
 */
export function averageParticipationPercent(
  periods: readonly Pick<PeriodListItem, "id" | "status">[],
  participation: Record<string, PeriodParticipation> | undefined,
): number | null {
  if (!participation) return null;
  const rates = periods.flatMap((period) => {
    const counts = participation[period.id];
    if (period.status === "draft" || !counts || counts.assigned === 0) return [];
    return [counts.completed / counts.assigned];
  });
  if (rates.length === 0) return null;
  return Math.round((rates.reduce((sum, rate) => sum + rate, 0) / rates.length) * 100);
}

function PeriodKpis({
  periods,
  counts,
  now,
  participation,
}: {
  periods: PeriodListItem[];
  counts: Record<PeriodListStatus, number>;
  now: Date;
  participation?: Record<string, PeriodParticipation>;
}) {
  const average = averageParticipationPercent(periods, participation);
  const activeName = periods.find((period) => period.status === "active")?.sprintName;
  return (
    <section aria-label="Dönem özeti" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        label="Aktif dönem"
        value={counts.active}
        hint={activeName ?? "Açık dönem yok"}
        icon={<Zap />}
        tone="info"
      />
      <KpiCard label="Taslak" value={counts.draft} hint="Yayına hazır" icon={<PencilLine />} tone="accent" />
      <KpiCard
        label="Bu ay biten"
        value={countPeriodsEndingThisMonth(periods, now)}
        hint={formatMonthYear(now)}
        icon={<Flag />}
        tone="neutral"
      />
      <KpiCard
        label="Ortalama katılım"
        value={average === null ? "—" : `%${average}`}
        hint="Açık ve geçmiş dönemler"
        icon={<Users />}
        tone="success"
      />
    </section>
  );
}

/** Timeline bar colour by status, from the shared tones. */
const TIMELINE_TONES: Record<PeriodListStatus, Tone> = {
  draft: "accent",
  active: "info",
  closed: "neutral",
  approved: "warning",
  published: "success",
  unknown: "neutral",
};

const TIMELINE_LEGEND: readonly PeriodDisplayStatus[] = ["active", "draft", "closed"];
const TIMELINE_NAME_COLUMN = "150px";

function PeriodTimeline({ periods, now }: { periods: PeriodListItem[]; now: Date }) {
  const timeline = buildPeriodTimeline(periods, now);
  if (timeline.days.length === 0) return null;
  const first = timeline.days[0].date;
  const last = timeline.days[timeline.days.length - 1].date;
  const columns = `${TIMELINE_NAME_COLUMN} repeat(${timeline.days.length}, minmax(0, 1fr))`;

  return (
    <section
      aria-labelledby="period-timeline-heading"
      className="rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5"
    >
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div>
          <h2 id="period-timeline-heading" className="text-h3">
            Zaman çizelgesi
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">{formatDayRange(first, last)}</p>
        </div>
        <ul className="ml-auto flex flex-wrap gap-3.5 text-xs text-[var(--text-secondary)]">
          {TIMELINE_LEGEND.map((status) => (
            <li key={status} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("size-2.5 rounded-sm", TONE_ICON_CLASSES[TIMELINE_TONES[status]])} />
              {getPeriodStatusMeta(status).label}
            </li>
          ))}
        </ul>
      </div>

      {timeline.rows.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Bu iki haftada dönem yok.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="relative min-w-[640px]">
            <div
              aria-hidden="true"
              className="mb-2 grid text-center text-xs text-[var(--text-secondary)]"
              style={{ gridTemplateColumns: columns }}
            >
              <span />
              {timeline.days.map((day) => (
                <span
                  key={day.date}
                  className={cn(day.isToday && "font-semibold text-[var(--accent-text)]")}
                >
                  {day.dayOfMonth}
                </span>
              ))}
            </div>
            <ul className="flex flex-col">
              {timeline.rows.map(({ period, startIndex, endIndex }) => {
                const meta = getPeriodListStatusMeta(period.status);
                const range = formatIstanbulDateRange(period.startsAt, period.endsAt);
                return (
                  <li
                    key={period.id}
                    className="grid h-10 items-center"
                    style={{ gridTemplateColumns: columns }}
                  >
                    <span className="truncate pr-2.5 text-sm font-semibold">
                      {period.sprintName}{" "}
                      <span className="font-normal text-[var(--text-secondary)]">· {period.teamName}</span>
                    </span>
                    <span
                      title={range}
                      className={cn(
                        "flex h-[26px] items-center overflow-hidden rounded-[var(--radius-button)] px-2.5 text-xs font-semibold whitespace-nowrap",
                        TONE_ICON_CLASSES[TIMELINE_TONES[period.status]],
                      )}
                      style={{ gridColumn: `${startIndex + 2} / ${endIndex + 3}` }}
                    >
                      <span className="sr-only">
                        {meta.label}, {range}:{" "}
                      </span>
                      {PERIOD_SOURCE_LABELS[period.source]}
                    </span>
                  </li>
                );
              })}
            </ul>
            {timeline.todayIndex >= 0 && (
              <span
                aria-hidden="true"
                title="Bugün"
                className="pointer-events-none absolute top-6 bottom-0 w-0.5 rounded-sm bg-[var(--accent-default)]"
                style={{
                  left: `calc(${TIMELINE_NAME_COLUMN} + (100% - ${TIMELINE_NAME_COLUMN}) * ${(timeline.todayIndex + 0.5) / timeline.days.length})`,
                }}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const PILL_BASE =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]";

/** Status pills (prototype): links that keep the sprint/team filters, query, and view. */
function StatusPills({
  filters,
  query,
  view,
  counts,
  total,
}: {
  filters: PeriodListFilters;
  query: string;
  view: PeriodListView;
  counts: Record<PeriodListStatus, number>;
  total: number;
}) {
  const pills: { status: PeriodDisplayStatus | undefined; label: string; count: number }[] = [
    { status: undefined, label: "Tümü", count: total },
    ...PERIOD_DISPLAY_STATUSES.map((status) => ({
      status,
      label: getPeriodStatusMeta(status).label,
      count: counts[status],
    })),
  ];

  return (
    <nav aria-label="Durum filtresi">
      <ul className="flex flex-wrap gap-2">
        {pills.map((pill) => {
          const selected = filters.status === pill.status;
          return (
            <li key={pill.label}>
              <Link
                scroll={false}
                href={periodListHref({
                  iterationId: filters.iterationId,
                  sprintId: filters.sprintId,
                  teamId: filters.teamId,
                  status: pill.status,
                  query,
                  view,
                })}
                aria-current={selected ? "page" : undefined}
                className={cn(
                  PILL_BASE,
                  selected
                    ? "border-[var(--bg-inverse)] bg-[var(--bg-inverse)] text-[var(--text-on-inverse)]"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-default)] hover:bg-[var(--accent-subtle)]",
                )}
              >
                {pill.label}
                <span className="tabular-nums opacity-60">{pill.count}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function ViewSwitcher({
  filters,
  query,
  view,
}: {
  filters: PeriodListFilters;
  query: string;
  view: PeriodListView;
}) {
  const isCard = view === "kart";
  return (
    <nav aria-label="Görünüm seçici" className={SEGMENTED_RAIL_CLASS}>
      <Link
        scroll={false}
        href={periodListHref({
          iterationId: filters.iterationId,
          sprintId: filters.sprintId,
          teamId: filters.teamId,
          status: filters.status,
          query,
          view: "kart",
        })}
        aria-current={isCard ? "page" : undefined}
        className={segmentedButtonClass(isCard)}
      >
        <LayoutGrid className="size-4" aria-hidden="true" />
        Kartlar
      </Link>
      <Link
        scroll={false}
        href={periodListHref({
          iterationId: filters.iterationId,
          sprintId: filters.sprintId,
          teamId: filters.teamId,
          status: filters.status,
          query,
          view: "tablo",
        })}
        aria-current={!isCard ? "page" : undefined}
        className={segmentedButtonClass(!isCard)}
      >
        <Table2 className="size-4" aria-hidden="true" />
        Tablo
      </Link>
    </nav>
  );
}

type PeriodListFilterFormProps = {
  filters: PeriodListFilters;
  query: string;
  view: PeriodListView;
  selectedIterationId: number | null;
  sprints: SelectOption[];
  teams: SelectOption[];
};

function PeriodListFilterForm({
  filters,
  query,
  view,
  selectedIterationId,
  sprints,
  teams,
}: PeriodListFilterFormProps) {
  return (
    <SoftGetForm
      action={PERIOD_LIST_PATH}
      className="flex flex-wrap items-end gap-3"
    >
      <div className="flex w-72 flex-col gap-1.5">
        <label htmlFor="filter-query" className="text-sm font-medium">
          Ara
        </label>
        <div className="flex items-center gap-2 rounded-[var(--radius-field)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3">
          <Search className="size-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
          <input
            id="filter-query"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Sprint ya da ekip ara…"
            className="min-h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
      </div>
      <FilterSelect
        id="filter-sprint"
        name="sprint"
        label="Sprint"
        defaultValue={filters.sprintId?.toString() ?? ""}
        options={sprints}
      />
      <FilterSelect
        id="filter-team"
        name="team"
        label="Ekip"
        defaultValue={filters.teamId?.toString() ?? ""}
        options={teams}
      />
      {/* Iteration, status and view come from the controls above; keep them when the form is sent. */}
      {filters.iterationId !== undefined && selectedIterationId !== null && (
        <input type="hidden" name="donem" value={selectedIterationId} />
      )}
      {filters.status && <input type="hidden" name="status" value={filters.status} />}
      {view !== DEFAULT_PERIOD_LIST_VIEW && <input type="hidden" name="gorunum" value={view} />}
      {/* Design Rules, section 5: "Hayalet" for filters. */}
      <Button type="submit" variant="ghost">
        Filtrele
      </Button>
      {(hasPeriodListFilters(filters) || query.trim() !== "") && (
        <ClearFiltersLink filters={filters} view={view} />
      )}
    </SoftGetForm>
  );
}

type FilterSelectProps = {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  options: SelectOption[];
};

function FilterSelect({ id, name, label, defaultValue, options }: FilterSelectProps) {
  return (
    <div className="flex w-44 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        className={selectClassName}
      >
        <option value="">Tümü</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function ClearFiltersLink({
  filters,
  view,
}: {
  filters: PeriodListFilters;
  view: PeriodListView;
}) {
  return (
    <LinkButton href={periodListHref({ iterationId: filters.iterationId, view })}>Filtreleri temizle</LinkButton>
  );
}

const SPRINT_STATUS_ICONS: Record<PeriodListStatus, typeof Clock> = {
  draft: Pencil,
  active: LockOpen,
  closed: Clock,
  approved: Clock,
  published: Check,
  unknown: Clock,
};

function SprintStatusPill({ status }: { status: PeriodListStatus }) {
  const { label, variant, className } = getPeriodListStatusMeta(status);
  const Icon = SPRINT_STATUS_ICONS[status];
  return (
    <span className={cn(badgeVariants({ variant }), "rounded-full px-2.5", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function EmptySprintState() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-dashed border-[var(--border-card)] bg-[var(--bg-surface)] p-5">
      <p className="text-sm text-[var(--text-secondary)]">Bu sprintte henüz değerlendirme oluşturulmadı.</p>
      <Link href={NEW_PERIOD_PATH} className={buttonVariants({ variant: "outline", size: "sm" })}>
        <Plus aria-hidden="true" />
        Değerlendirme oluştur
      </Link>
    </div>
  );
}

/**
 * Squad cards of one sprint (prototype "Sprint değerlendirmeleri", 026): moved
 * to the sprint page in 038 EK 2. An empty sprint offers "Değerlendirme oluştur".
 */
type CardDeleteProps = {
  /** periods:delete: "Sil" on every card (task 048 + EK 1, sprint page). */
  canDelete?: boolean;
};

export function SprintSquadCards({
  cards,
  canManage,
  canDelete = false,
}: { cards: readonly SquadCard[]; canManage: boolean } & CardDeleteProps) {
  return cards.length === 0 ? (
    <EmptySprintState />
  ) : (
    <SquadCardGrid
      cards={cards}
      canManage={canManage}
      canDelete={canDelete}
    />
  );
}

function SquadCardGrid({
  cards,
  canManage,
  canDelete,
}: { cards: readonly SquadCard[]; canManage: boolean } & CardDeleteProps) {
  return (
    // Efe (23 Ara): as many columns as fit (at least 22rem each: 3 at 1440, 2 at 1280, 1 on phones), so
    // the cards fill the content's width; every squad's cards line up in the same columns.
    <div
      data-squad-card-grid=""
      className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-stretch gap-5"
    >
      {cards.map((card) => (
        <SquadPeriodCard
          key={card.periodId}
          card={card}
          canManage={canManage}
          canDelete={canDelete}
        />
      ))}
    </div>
  );
}

/** One squad's period in the shown sprint (prototype card; type rows are the shared component). */
function SquadPeriodCard({
  card,
  canManage,
  canDelete = false,
}: {
  card: SquadCard;
  canManage: boolean;
  canDelete?: boolean;
}) {
  // Only a draft can be deleted (US 1.1.3 AC4; the server checks it too, PR #209 review).
  const showDelete = canDelete && isEditablePeriodStatus(card.status);
  const headingId = `squad-card-${card.periodId}`;
  const subtitle = [
    card.summary && card.summary.participantCount !== null ? `${card.summary.participantCount} katılımcı` : null,
    card.dateRange || null,
    card.summary ? `${card.summary.completed} / ${card.summary.assigned} tamamlandı` : null,
  ].filter((part): part is string => part !== null);

  return (
    <article
      aria-labelledby={headingId}
      className="flex h-full flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)] tabular-nums">
          {card.code ?? "Dönem"}
        </span>
        <SprintStatusPill status={card.status} />
      </div>
      <div>
        <h3 id={headingId} className="text-h3 font-semibold text-[var(--text-primary)]">
          <Link
            href={periodDetailPath(card.periodId)}
            className="transition-colors hover:text-[var(--accent-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
          >
            {card.name}
          </Link>
        </h3>
        {subtitle.length > 0 && (
          <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">{subtitle.join(" · ")}</p>
        )}
      </div>
      {card.summary && card.summary.rows.length > 0 ? (
        <EvaluationTypeList
          rows={card.summary.rows}
          hrefFor={(key) => evaluationTypeHref(card.periodId, key)}
        />
      ) : card.summary ? (
        <p className="rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
          Henüz atama yok.
        </p>
      ) : null}
      {/* 033: explicit way into the period page (its default tab: Değerlendirmeler).
          Program team only, like the other management buttons of the page. */}
      {(canManage || showDelete) && (
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {canManage && (
            <Link
              href={periodDetailPath(card.periodId)}
              aria-label={`Sprinti yönet: ${card.name}`}
              className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-4 font-medium")}
            >
              <Hexagon aria-hidden="true" />
              Sprinti yönet
            </Link>
          )}
          {/* 048: a draft only (PR #209 review); the page refreshes after. */}
          {showDelete && (
            <DeletePeriodNavigateButton
              periodId={card.periodId}
              periodName={`${card.name} dönemi`}
              periodNameAccusative={`${card.name} dönemini`}
              trigger={{ label: "Sil", icon: <Trash2 aria-hidden="true" />, variant: "outline" }}
              triggerClassName="min-h-11 px-4 text-sm font-medium"
              afterDelete="refresh"
            />
          )}
        </div>
      )}
    </article>
  );
}

/**
 * "Sprintten bağımsız değerlendirmeler" (prototype, 024): one card with a row per
 * inventory period of the iteration that has no sprint. Each row opens the
 * period's page, which supports inventory periods.
 */
function StandaloneEvaluations({ rows }: { rows: readonly StandalonePeriodRow[] }) {
  return (
    <section aria-labelledby="standalone-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="standalone-heading" className="text-h2 font-semibold text-[var(--text-primary)]">
          Sprintten bağımsız değerlendirmeler
        </h2>
        {/* User (20 Ara): "Envanter soruları" and "Sprintten bağımsız form gönder" were removed here. */}
      </div>
      <div className="rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        {rows.length === 0 ? (
          <p className="px-5 py-4 text-sm text-[var(--text-secondary)]">
            Bu dönemde sprintten bağımsız değerlendirme yok.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--border-default)]">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={periodDetailPath(row.id)}
                  className="group flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--accent-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-default)] sm:flex-nowrap"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-[var(--radius-card)] [&_svg]:size-4",
                      TONE_ICON_CLASSES.accent,
                    )}
                  >
                    <ClipboardList />
                  </span>
                  {/* Efe (23 Ara): on a phone the title takes the row beside the icon (no "TE…"); progress and status go below. */}
                  <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] sm:truncate">{row.title}</div>
                    <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                      Kaynak: {PERIOD_SOURCE_LABELS[row.source]}
                      {row.dateRange ? ` · ${row.dateRange}` : ""}
                    </div>
                  </div>
                  <div className="ml-12 flex w-28 shrink-0 flex-col items-start gap-1 sm:ml-0 sm:items-end">
                    {row.progress ? (
                      <>
                        <MeterBar
                          size="sm"
                          percent={row.progress.percent}
                          label={`${row.title} tamamlanma oranı`}
                        />
                        <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                          {row.progress.completed} / {row.progress.assigned} görev
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-[var(--text-secondary)]">Henüz atama yok</span>
                    )}
                  </div>
                  <SprintStatusPill status={row.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function PeriodTable({
  periods,
  canUpdatePeriods,
  canClosePeriods,
  participation,
}: {
  periods: PeriodListItem[];
  canUpdatePeriods: boolean;
  canClosePeriods: boolean;
  participation?: Record<string, PeriodParticipation>;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)]">
      <Table>
        <TableCaption className="sr-only">Değerlendirme dönemleri</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Sprint</TableHead>
            <TableHead scope="col">Tür</TableHead>
            <TableHead scope="col">Tarih aralığı (Türkiye saati)</TableHead>
            <TableHead scope="col">Durum</TableHead>
            <TableHead scope="col" className="text-right">
              İşlemler
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {periods.map((period) => (
            <TableRow key={period.id}>
              <TableCell>
                <div className="font-semibold">{period.sprintName}</div>
                <span className="mt-1 inline-flex rounded-[var(--radius-button)] bg-[var(--bg-card)] px-2 py-0.5 text-xs font-medium">
                  {period.teamName}
                </span>
              </TableCell>
              <TableCell className="text-[var(--text-secondary)]">
                {PERIOD_SOURCE_LABELS[period.source]}
              </TableCell>
              <TableCell className="min-w-52">
                <PeriodDateRange period={period} />
                {period.status === "active" && participation?.[period.id] && (
                  <MeterBar
                    size="sm"
                    className="mt-1.5"
                    label={`${period.sprintName} katılım oranı`}
                    percent={
                      participation[period.id].assigned === 0
                        ? 0
                        : (participation[period.id].completed / participation[period.id].assigned) * 100
                    }
                  />
                )}
              </TableCell>
              <TableCell>
                <PeriodStatusBadge status={period.status} />
              </TableCell>
              <TableCell>
                <PeriodActions
                  period={period}
                  canUpdatePeriods={canUpdatePeriods}
                  canClosePeriods={canClosePeriods}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** "14 Ara – 21 Ara 2026" with the length below. */
function PeriodDateRange({ period }: { period: PeriodListItem }) {
  const days = periodDurationDays(period);
  return (
    <>
      <div className="text-sm font-semibold whitespace-nowrap">{formatIstanbulDateRange(period.startsAt, period.endsAt)}</div>
      {days !== null ? <div className="text-sm text-[var(--text-secondary)]">{days} gün</div> : null}
    </>
  );
}

/** Statuses of a closed period, where the results page has something to show (US 3.1.2). */
const RESULT_STATUSES: ReadonlySet<PeriodListItem["status"]> = new Set(["closed", "approved", "published"]);

/**
 * Questions and assignments links for every period, scoring, weights and levels
 * for all but inventories (US 1.2.1, US 1.2.3 and US 1.3.1 pages; non-draft
 * periods open in read-only mode). Edit
 * and delete for drafts only (US 1.1.3 AC4; the server checks too).
 * Prototype layout: the frequent links and every dialog button stay visible,
 * the other links sit in the "⋯" menu.
 */
function buildPeriodRowMenuProps(period: PeriodListItem, canClosePeriods: boolean) {
  const names = periodNames(period);
  const base = periodDetailPath(period.id);
  const links: PeriodRowMenuLink[] = [];
  // An inventory takes its scores from the iteration's question set and has no weights or levels.
  if (!isInventorySource(period.source)) {
    links.push(
      { href: `${base}/puanlama`, label: "Puanlama", ariaLabel: `${names.genitive} soru puanlaması` },
      { href: `${base}/agirliklar`, label: "Ağırlıklar", ariaLabel: `${names.genitive} puan ağırlıkları` },
      { href: `${base}/seviyeler`, label: "Seviyeler", ariaLabel: `${names.genitive} seviyeleri` },
    );
  }
  if (hasPeriodScope(period)) {
    // CU-z8r3federh: dönem kapsamı yalnızca ekibi olan sistem dönemlerinde vardır; sayfa izni ve dönem durumunu kendisi kontrol eder.
    links.push({ href: `${base}/kapsam`, label: "Kapsam", ariaLabel: `${names.genitive} kapsamı` });
  }
  if (isEditablePeriodStatus(period.status) && period.source !== "peer_import") {
    links.push({ href: `${base}/duzenle`, label: "Düzenle", ariaLabel: `${names.accusative} düzenle` });
  }

  return {
    links,
    triggerLabel: `${names.genitive} diğer işlemleri`,
    closePeriod:
      canClosePeriods && isClosablePeriod(period)
        ? {
            periodId: period.id,
            periodNameAccusative: names.accusative,
            source: period.source,
          }
        : null,
    deletePeriod: isEditablePeriodStatus(period.status)
      ? { periodId: period.id, periodName: names.nominative, periodNameAccusative: names.accusative }
      : null,
  };
}

function PeriodActions({
  period,
  canUpdatePeriods,
  canClosePeriods,
  align = "end",
}: {
  period: PeriodListItem;
  canUpdatePeriods: boolean;
  canClosePeriods: boolean;
  align?: "start" | "end";
}) {
  // Each row has the same visible texts, so the accessible names say which period.
  const names = periodNames(period);
  const base = periodDetailPath(period.id);
  const linkClass = buttonVariants({ variant: "outline", size: "sm" });
  const menuProps = buildPeriodRowMenuProps(period, canClosePeriods);

  return (
    <div
      className={cn(
        "flex flex-nowrap items-center gap-2 whitespace-nowrap",
        align === "start" ? "justify-start" : "justify-end",
      )}
    >
      <Link
        href={base}
        className={cn(
          buttonVariants({ variant: "secondary", size: "sm" }),
          "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2",
        )}
      >
        Sprinti yönet
        <span className="sr-only"> ({names.nominative})</span>
      </Link>
      <Link href={`${base}/sorular`} className={linkClass} aria-label={`${names.genitive} soruları`}>
        Sorular
      </Link>
      {isInventorySource(period.source) ? (
        // The import opens an inventory's assignments: who has answers matters, not who rates whom.
        <Link
          href={inventoryAnswersHref(period.id)}
          className={linkClass}
          aria-label={`${names.genitive} cevapları`}
        >
          Cevaplar
        </Link>
      ) : (
        <Link href={`${base}/atamalar`} className={linkClass} aria-label={`${names.genitive} atamaları`}>
          Atamalar
        </Link>
      )}
      {period.status === "draft" && (
        // Prototype "Yayımla": the period is opened from its questions page (StartPeriodButton checks blockers there).
        <Link
          href={`${base}/sorular`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
          aria-label={`${names.accusative} yayımla (sorular sayfasında)`}
        >
          Yayımla
        </Link>
      )}
      {RESULT_STATUSES.has(period.status) && (
        // US 3.1.2: sonuçlar dönem kapandıktan sonra hesaplanır ve görülür.
        <Link
          href={`${base}/sonuclar`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
          aria-label={`${names.genitive} sonuçları`}
        >
          Sonuçlar
        </Link>
      )}
      {canUpdatePeriods && period.status === "active" && (
        <ExtendPeriodButton
          periodId={period.id}
          periodName={names.nominative}
          periodNameGenitive={names.genitive}
          currentEndsAt={period.endsAt}
          originalEndsAt={period.originalEndsAt}
        />
      )}
      <PeriodRowMenu {...menuProps} />
    </div>
  );
}

/**
 * How a row's period is named in accessible names and in the delete dialog.
 * With sprint and team: "Sprint 3 – Ekip A dönemi". An imported period may
 * have no names ("—"); then the start date tells the rows apart:
 * "05.12.2026 başlangıçlı dönem" (with the one known name in front, if any).
 */
function periodNames(period: PeriodListItem): {
  nominative: string;
  accusative: string;
  genitive: string;
} {
  const known = [period.sprintName, period.teamName].filter(
    (name) => name !== MISSING_NAME,
  );

  if (known.length === 2) {
    // A sprint and team can have a system period and both inventories.
    const kind = isInventorySource(period.source)
      ? ` ${PERIOD_SOURCE_LABELS[period.source].toLocaleLowerCase("tr")}`
      : "";
    const base = known.join(" – ") + kind;
    return {
      nominative: `${base} dönemi`,
      accusative: `${base} dönemini`,
      genitive: `${base} döneminin`,
    };
  }

  const startDate = formatIstanbulLongDate(period.startsAt);
  const prefix = known.length === 1 ? `${known[0]}, ` : "";
  const base = `${prefix}${startDate} başlangıçlı`;
  return {
    nominative: `${base} dönem`,
    accusative: `${base} dönemi`,
    genitive: `${base} dönemin`,
  };
}

/** Shared label and colour, or a neutral "Bilinmiyor" for bad data. */
function PeriodStatusBadge({ status }: { status: PeriodListStatus }) {
  const { label, variant, className } = getPeriodListStatusMeta(status);
  return (
    <Badge variant={variant} className={className}>
      {label}
    </Badge>
  );
}
