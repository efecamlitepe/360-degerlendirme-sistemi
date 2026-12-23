"use client";

// Değerlendirmelerim (katılımcı ve mentor, a8fdf1a): dönem seçimi, süzgeçler ve formlar. Efe (23 Ara): açıklama satırı yok;
// Dönem, Kişi ve Tür tek satırda (FilterSelect), aynı satırın sağında "3 / 10 form" ve Filtreleri temizle; süzgeçler adreste
// (?tur=, ?ara=; history.replaceState). Efe (23 Ara, "Jira'ya benzesin"): formlar pano düzeninde, durum sütunlarında
// (Başlanmadı · Devam ediyor · Tamamlandı, varsa Süresi geçti); sütun durumu söylediği için Durum süzgeci ve rozet yok.
// Kartın tamamı forma bağlantıdır (RowLink).
import { Crown, GraduationCap, Lock, User, Users, type LucideIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useId, type ChangeEvent, type MouseEvent } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";
import { FilterSelect } from "@/components/ui-kit/filter-select";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { PageHeader } from "@/components/ui-kit/page-header";
import { ROW_LINK_ROW, RowLink } from "@/components/ui-kit/row-link";
import { sprintChoiceLabel } from "@/features/results/program-name";
import { RATER_COLORS } from "@/lib/ui-kit/chart-colors";
import { cn } from "@/lib/utils";

import type { AssignedEvaluationItem, EvaluationTaskStatus, TaskRelation } from "./assigned-evaluations";
import { formatShortDateTime, RELATION_SHORT_LABELS } from "./assigned-evaluations-groups";
import { CURRENT_TASKS_ANCHOR, statusFilterHref } from "./current-status-filter";
import { evaluationFormHref } from "./form-return";
import { buildTaskPeriods, busiestOpenPeriod, filterTasks, selectTaskPeriod, taskName, taskPeriodHref, type TaskPeriod } from "./participant-tasks";
import { ServerClockProvider } from "./remaining-time-display";

const RELATION_ICONS: Record<TaskRelation, LucideIcon> = {
  self: User,
  teammate: Users,
  mentor: GraduationCap,
  member_to_mentor: GraduationCap,
  program_team: Crown,
  member_to_program_team: Crown,
};

type ParticipantTaskListProps = {
  items: AssignedEvaluationItem[];
  /** Sayfanın yapıldığı sunucu zamanı; son saat geçince liste yeniden okunur. */
  serverNow: string;
  periodParam?: string | string[] | null;
  /** The old ?durum= filter; the board shows every status in its own column, so it is not used. */
  statusParam?: string | string[] | null;
  /** Mentor: without ?donem= the open period with the most waiting forms opens. */
  startAtBusiest?: boolean;
};

export function ParticipantTaskList({ items, serverNow, periodParam = null, startAtBusiest = false }: ParticipantTaskListProps) {
  const periods = buildTaskPeriods(items);
  const selected = selectTaskPeriod(periods, periodParam, startAtBusiest ? busiestOpenPeriod(periods) : null);
  const otherLeft = periods
    .filter((period) => period.isOpen && period.periodId !== selected?.periodId)
    .flatMap((period) => period.items)
    .filter((item) => item.status === "assigned" || item.status === "draft").length;

  return (
    <section className="flex w-full flex-col gap-5" aria-labelledby="participant-tasks-heading">
      <PageHeader titleId="participant-tasks-heading" title="Değerlendirmelerim" />
      {otherLeft > 0 ? (
        <StatusMessage variant="info">
          Diğer açık dönemlerde {otherLeft} formun daha var. Dönem seçiminden açabilirsin.
        </StatusMessage>
      ) : null}
      <ServerClockProvider serverNow={serverNow} deadlines={items.map((item) => item.periodEndsAt)}>
        {selected ? (
          // Dönem değişince süzgeçler sıfırlanır.
          <PeriodTasks key={selected.periodId} period={selected} periods={periods} />
        ) : (
          <EmptyState
            icon={<Users />}
            title="Henüz formun yok"
            description="Yeni dönem açılınca dolduracağın formlar burada görünür."
          />
        )}
      </ServerClockProvider>
    </section>
  );
}

/** Address parameters of the type and name filters. */
const RELATION_PARAM = "tur";
const SEARCH_PARAM = "ara";
const ALL = "tum";
// Efe (23 Ara): on phones the labels share a width and every select fills the row; one row from sm up.
const FILTER_BASE =
  "w-full sm:w-auto [&>div]:w-full sm:[&>div]:w-auto [&>div>span:first-child]:w-14 sm:[&>div>span:first-child]:w-auto [&_[data-filter-trigger]]:min-w-0 [&_[data-filter-trigger]]:flex-1 sm:[&_[data-filter-trigger]]:min-w-44 sm:[&_[data-filter-trigger]]:flex-none";
const FILTER_CLASS = `${FILTER_BASE} sm:[&_[data-filter-trigger]]:max-w-72`;
// Dönem may be a little wider (long period names); on phones a long name takes two lines instead of being cut.
const PERIOD_FILTER_CLASS = `${FILTER_BASE} sm:[&_[data-filter-trigger]]:max-w-80 max-sm:[&_[data-filter-trigger]]:h-auto max-sm:[&_[data-filter-trigger]_.truncate]:whitespace-normal`;

/** Board columns, Jira-like. "Süresi geçti" only when such forms exist. */
const COLUMNS: readonly { status: EvaluationTaskStatus; title: string }[] = [
  { status: "assigned", title: "Başlanmadı" },
  { status: "draft", title: "Devam ediyor" },
  { status: "submitted", title: "Tamamlandı" },
  { status: "not_completed", title: "Süresi geçti" },
];

function PeriodTasks({ period, periods }: { period: TaskPeriod; periods: readonly TaskPeriod[] }) {
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams?.toString() ?? "");
  const searchId = useId();
  const relations = [...new Set(period.items.map((item) => item.relation))];

  // The address is the state.
  const relationParam = params.get(RELATION_PARAM);
  const relation = relations.find((value) => value === relationParam) ?? "";
  const search = (params.get(SEARCH_PARAM) ?? "").slice(0, 100);
  const shown = filterTasks(period.items, { status: "all", relation, search });
  const filtered = relation !== "" || search.trim() !== "";
  const hasExpired = period.items.some((item) => item.status === "not_completed");
  const columns = COLUMNS.filter((column) => column.status !== "not_completed" || hasExpired);

  // The address with these filters (the period stays; the anchor brings the board back into view).
  function href(next: { relation?: TaskRelation | ""; search?: string }): string {
    const base = statusFilterHref("all", period.periodId);
    const [path, anchor] = base.split("#");
    const url = new URL(path!, "http://x");
    const nextRelation = next.relation ?? relation;
    const nextSearch = next.search ?? search;
    if (nextRelation) url.searchParams.set(RELATION_PARAM, nextRelation);
    if (nextSearch.trim()) url.searchParams.set(SEARCH_PARAM, nextSearch);
    return `${url.pathname}${url.search}${anchor ? `#${anchor}` : ""}`;
  }
  const clearHref = href({ relation: "", search: "" });

  function onSearch(event: ChangeEvent<HTMLInputElement>) {
    window.history.replaceState(null, "", href({ search: event.target.value }));
  }
  function onClear(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.history.replaceState(null, "", clearHref);
    const box = document.getElementById(searchId) as HTMLInputElement | null;
    if (box) box.value = "";
  }

  return (
    <Card id={CURRENT_TASKS_ANCHOR} className="scroll-mt-6">
      {/* The period's name and state are on the Dönem select; no repeated title here. */}
      <h2 className="sr-only">{period.title}</h2>
      <CardContent className="flex flex-col gap-4">
        <div role="group" aria-label="Formları süz" className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {/* Another period is another page: its forms come from the server. */}
            <div className={PERIOD_FILTER_CLASS}>
              <FilterSelect
                label="Dönem"
                navigation="page"
                selectedValue={period.periodId}
                options={periods.map((item) => ({
                  value: item.periodId,
                  label: sprintChoiceLabel(item.title),
                  description: `${item.isOpen ? "Açık, son gün" : "Kapandı,"} ${formatShortDateTime(item.endsAt)}`,
                  href: taskPeriodHref(item.periodId),
                }))}
              />
            </div>
            <label className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
              <span className="w-14 shrink-0 text-sm font-semibold text-[var(--text-secondary)] sm:w-auto">Kişi</span>
              <input
                id={searchId}
                type="search"
                defaultValue={search}
                onChange={onSearch}
                placeholder="Ad soyad yaz"
                maxLength={100}
                className="min-h-11 w-full min-w-0 flex-1 rounded-[var(--radius-field)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm shadow-[var(--shadow-rest)] outline-none placeholder:text-[var(--text-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] sm:min-h-10 sm:w-44 sm:flex-none"
              />
            </label>
            {relations.length > 1 && (
              <div className={FILTER_CLASS}>
                <FilterSelect
                  label="Tür"
                  selectedValue={relation || ALL}
                  options={[
                    { value: ALL, label: "Tüm türler", href: href({ relation: "" }) },
                    ...relations.map((value) => ({
                      value,
                      label: RELATION_SHORT_LABELS[value],
                      href: href({ relation: value }),
                    })),
                  ]}
                />
              </div>
            )}
          {/* The counter ends the filter row (UI/UX review, 23 Ara); on phones it is the last line. */}
          <div className="flex w-full items-center justify-between gap-3 sm:ml-auto sm:w-auto">
            <p
              role="status"
              aria-live="polite"
              data-task-summary=""
              className="text-sm text-[var(--text-secondary)] tabular-nums"
            >
              {filtered ? `${shown.length} / ${period.items.length} form` : `${period.items.length} form`}
            </p>
            {filtered && (
              <a href={clearHref} onClick={onClear} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Filtreleri temizle
              </a>
            )}
          </div>
        </div>

        {/* Board: one column per status; on phones the columns stack, the one in progress first. */}
        <div data-task-board="" className={cn("grid gap-3", columns.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          {columns.map((column) => {
            const cards = shown.filter((item) => item.status === column.status);
            const headingId = `${searchId}-${column.status}`;
            return (
              <section
                key={column.status}
                aria-labelledby={headingId}
                data-task-column={column.status}
                className={cn(
                  "flex min-w-0 flex-col gap-2 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-2.5",
                  column.status === "draft" && "order-first lg:order-none",
                )}
              >
                <h3
                  id={headingId}
                  className="flex items-center gap-2 px-1 pt-0.5 font-sans text-xs font-semibold tracking-wide text-[var(--text-secondary)]"
                >
                  {column.title.toLocaleUpperCase("tr")}
                  <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[var(--text-primary)] tabular-nums">
                    {cards.length}
                  </span>
                </h3>
                {cards.length > 0 ? (
                  // No height limit: a scrolling column hid forms without saying so (UI/UX review, 23 Ara).
                  <ul className="flex flex-col gap-2 p-0.5">
                    {cards.map((item) => (
                      <TaskCard key={item.id} item={item} showType={relations.length > 1} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-1 pb-1 text-sm text-[var(--text-secondary)]">Form yok</p>
                )}
              </section>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

/** What opening the card does, for the link's accessible name. */
const OPEN_LABEL: Record<Exclude<AssignedEvaluationItem["status"], "not_completed">, string> = {
  assigned: "Başla",
  draft: "Devam et",
  submitted: "Görüntüle",
};

/** Short type name on the card. */
const TYPE_LABEL: Record<TaskRelation, string> = {
  self: "Öz",
  teammate: "Akran",
  mentor: "Mentor",
  member_to_mentor: "Mentor",
  program_team: "Program ekibi",
  member_to_program_team: "Program ekibi",
};

/** `showType` is off when every form of the period has the same type: the label would only repeat. */
function TaskCard({ item, showType }: { item: AssignedEvaluationItem; showType: boolean }) {
  const Icon = RELATION_ICONS[item.relation];
  const name = taskName(item);
  const locked = item.status === "not_completed";
  const progress = item.status === "draft" ? item.progress : null;
  return (
    <li
      data-task-card=""
      className={cn(
        "flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-rest)] transition-[translate,border-color,box-shadow] duration-150",
        !locked &&
          cn(
            ROW_LINK_ROW,
            "hover:border-[var(--accent-default)] hover:shadow-[var(--shadow-card)] motion-safe:hover:-translate-y-0.5",
          ),
      )}
    >
      <h4 className="min-w-0 font-sans text-sm font-semibold break-words">
        {locked ? (
          name
        ) : (
          // The whole card opens the form (RowLink); its name says what happens.
          <RowLink
            href={evaluationFormHref(item.id)}
            aria-label={`${OPEN_LABEL[item.status as keyof typeof OPEN_LABEL]}: ${name}, ${item.statusLabel}`}
          >
            {name}
          </RowLink>
        )}
      </h4>
      {progress && progress.total > 0 ? (
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
          <MeterBar percent={(progress.answered / progress.total) * 100} size="sm" className="min-w-0 flex-1" />
          {progress.answered}/{progress.total} soru
        </div>
      ) : null}
      {(showType || locked) && (
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          {showType && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: RATER_COLORS[item.relation] }} />
              <span className="truncate">{TYPE_LABEL[item.relation]}</span>
            </span>
          )}
          <span className="ml-auto inline-flex items-center gap-1.5">
            {locked && <Lock aria-label="Süresi geçti" className="size-3.5 text-[var(--status-error-fg)]" />}
            {showType && <Icon aria-hidden="true" className="size-4" />}
          </span>
        </div>
      )}
    </li>
  );
}
