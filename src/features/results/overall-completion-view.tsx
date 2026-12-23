"use client";

import { ArrowDown, ArrowUp, Bell, CircleCheck, Clock, ListChecks } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { DELTA_FILLS } from "@/lib/ui-kit/chart-colors";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIstanbulDateRange, formatIstanbulEdge } from "@/features/period/date-time";
import { Donut } from "@/components/ui-kit/donut";
import { KpiCard } from "@/components/ui-kit/kpi-card";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { PageHeader } from "@/components/ui-kit/page-header";
import { PeriodSelect } from "@/components/ui-kit/period-select";
import { COMPLETION_SELECT_CLASS, CompletionViewTabs } from "./completion-view-tabs";
import { laggingTeam } from "./team-overview-data";
import { ProgressRing } from "@/components/ui-kit/progress-ring";
import { SEGMENTED_RAIL_CLASS, segmentedButtonClass } from "@/lib/ui-kit/segmented";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";
import { cn } from "@/lib/utils";

import {
  hasUnsubmittedParticipantTasks,
  isBelowFullCompletion,
  sortTeamCompletionRates,
  teamFilterKey,
  type OverallCompletionData,
  type TeamCompletionSummary,
  type TeamSortDirection,
} from "./completion";
import {
  RATER_TYPE_CHART_COLORS,
  sumCompletionByRaterType,
} from "./completion-overview";
import {
  bulkReminderPeriodIds,
  EMPTY_ITERATION_DESCRIPTION,
  EMPTY_ITERATION_MESSAGE,
} from "./iteration-completion";
import { SendBulkReminderButton } from "./send-bulk-reminder-button";
import { teamDetailPath } from "./team-detail";

export function OverallCompletionView({
  data,
}: {
  data: OverallCompletionData;
}) {
  const {
    periods,
    selectedPeriod,
    completion,
    teamCompletions,
    participantsByTeam,
    activity,
    sprints = [],
    selectedSprint = null,
  } = data;

  // Efe (23 Ara): no description line. The view tabs are at the top; their panel is one toolbar row with
  // Dönem and Sprint (inline labels, like Sonuçlar) and, on the right, Hepsine hatırlat.
  const periodSelect = (
    <PeriodSelect
      label="Dönem"
      className={COMPLETION_SELECT_CLASS}
      selectedId={selectedPeriod?.id ?? null}
      options={periods.map((period) => ({
        id: period.id,
        label: period.title,
        description: period.statusLabel,
        href: `/ilerleme?donem=${encodeURIComponent(period.id)}`,
      }))}
    />
  );
  const sprintSelect =
    selectedPeriod && selectedSprint ? (
      <PeriodSelect
        label="Sprint"
        className={COMPLETION_SELECT_CLASS}
        selectedId={selectedSprint.id}
        options={sprints.map((sprint) => ({
          id: sprint.id,
          label: sprint.title,
          description: sprint.statusLabel,
          href: `/ilerleme?${new URLSearchParams({ donem: selectedPeriod.id, sprint: sprint.id })}`,
        }))}
      />
    ) : null;
  const tabs = (toolbar: React.ReactNode, actions?: React.ReactNode) => (
    <CompletionViewTabs activeView="sprint" selectedIterationId={selectedPeriod?.id ?? null} actions={actions}>
      {toolbar}
    </CompletionViewTabs>
  );

  // 049 (EK 1): a program period without evaluations is listed; it shows an empty state.
  if (selectedPeriod && !completion && data.scope) {
    return (
      <section className="space-y-6" aria-labelledby="overall-completion-heading">
        <PageHeader title="Değerlendirme takibi" titleId="overall-completion-heading" />
        {tabs(periodSelect)}
        <EmptyState
          icon={<ListChecks />}
          titleAs="h2"
          title={EMPTY_ITERATION_MESSAGE}
          description={EMPTY_ITERATION_DESCRIPTION}
        />
      </section>
    );
  }

  if (!selectedPeriod || !completion) {
    return (
      <section className="space-y-6" aria-labelledby="overall-completion-heading">
        <PageHeader title="Değerlendirme takibi" titleId="overall-completion-heading" />
        {tabs(null)}

        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm text-muted-foreground">
              Görüntülenecek açık veya geçmiş değerlendirme dönemi bulunmuyor.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

  // The numbers belong to the chosen sprint, so its name, dates and status are shown.
  const shown = selectedSprint ?? selectedPeriod;
  const byRaterType = sumCompletionByRaterType(participantsByTeam);
  // 049: reminders go to the open evaluations (one period, or those of the program period).
  const reminderPeriodIds = bulkReminderPeriodIds(data);
  const canSendReminder = reminderPeriodIds.length > 0;
  const doneByRelation = byRaterType.reduce((sum, item) => sum + item.completed, 0);
  const hasEligibleParticipant = participantsByTeam.some((group) =>
    group.participants.some(hasUnsubmittedParticipantTasks),
  );

  return (
    <section className="space-y-6" aria-labelledby="overall-completion-heading">
      <PageHeader title="Değerlendirme takibi" titleId="overall-completion-heading" />
      {tabs(
        <>
          {periodSelect}
          {sprintSelect}
        </>,
        // Period-wide reminder; a team page reminds only its team (Efe, 21 Ara). Efe (23 Ara): the toolbar's
        // primary action, filled accent with a bell, the controls' height.
        canSendReminder && hasEligibleParticipant ? (
          <SendBulkReminderButton
            periodId={reminderPeriodIds}
            trigger={{ variant: "default", icon: <Bell aria-hidden="true" /> }}
          />
        ) : null,
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="flex flex-wrap items-center gap-8">
            <ProgressRing
              percent={completion.percent ?? 0}
              label="Değerlendirme tamamlama oranı"
            >
              <div>
                <p className="font-heading text-display font-semibold tabular-nums">
                  {completion.percent === null ? "—" : `%${completion.percent}`}
                </p>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {completion.completed}/{completion.assigned} görev
                </p>
              </div>
            </ProgressRing>

            <div className="min-w-[260px] flex-1 space-y-5">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <CardTitle as="h2">
                    {selectedPeriod.title}
                    {selectedSprint ? ` · ${selectedSprint.title}` : ""}
                  </CardTitle>
                  <Badge variant={shown.status === "active" ? "info" : "neutral"}>
                    {shown.statusLabel}
                  </Badge>
                </div>
                <CardDescription>
                  {formatIstanbulDateRange(shown.startsAt, shown.endsAt)}
                </CardDescription>
                {completion.percent === null && (
                  <p className="mt-2 text-sm font-medium text-muted-foreground">
                    {SYSTEM_MESSAGES.noAssignments}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9.75rem,1fr))]">
                <KpiCard variant="inset" label="Atanan görev" value={completion.assigned} icon={<ListChecks />} tone="accent" />
                <KpiCard
                  variant="inset"
                  label="Tamamlanan görev"
                  value={completion.completed}
                  icon={<CircleCheck />}
                  tone="success"
                />
                <KpiCard variant="inset" label="Kalan görev" value={completion.remaining} icon={<Clock />} tone="info" />
              </div>
            </div>
          </CardContent>
        </Card>

        <PeriodClockCard
          isSprint={selectedSprint !== null}
          isActive={shown.status === "active"}
          endsAt={data.scope && !selectedSprint ? (data.scope.primaryEndsAt ?? undefined) : shown.endsAt}
          remaining={completion.remaining}
          activity={activity}
        />
      </div>

      {/* min-w-0: the grid items may shrink below their content (the team table scrolls inside), no page overflow on phones. */}
      <div className="grid gap-5 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="lg:col-span-2">
          {teamCompletions.length > 0 ? (
            <TeamCompletionSection teams={teamCompletions} periodId={selectedPeriod.id} sprintId={selectedSprint?.id} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle as="h2">Ekip bazında tamamlama</CardTitle>
                <CardDescription>Henüz veri yok.</CardDescription>
              </CardHeader>
            </Card>
          )}
        </div>

        <div className="grid content-start gap-5">
          <Card>
            <CardHeader>
              <CardTitle as="h2">İlişki türüne göre</CardTitle>
              <CardDescription>Tamamlanan / atanan görevler</CardDescription>
            </CardHeader>
            <CardContent>
              {byRaterType.length === 0 ? (
                <p className="text-sm text-muted-foreground">Henüz veri yok.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-5">
                  <Donut
                    size={130}
                    strokeWidth={18}
                    label="İlişki türüne göre tamamlanan görevler"
                    segments={byRaterType.map((item) => ({
                      label: item.label,
                      value: item.completed,
                      color: RATER_TYPE_CHART_COLORS[item.raterType],
                    }))}
                  >
                    <div>
                      <p className="font-heading text-h2 font-semibold tabular-nums">{doneByRelation}</p>
                      <p className="text-xs text-muted-foreground">tamam</p>
                    </div>
                  </Donut>
                  <ul className="grid min-w-40 flex-1 gap-2.5">
                    {byRaterType.map((item) => (
                      <li key={item.raterType}>
                        <div className="flex justify-between gap-2 text-sm">
                          <span>{item.label}</span>
                          <span className="font-semibold tabular-nums">
                            {item.completed}/{item.total}
                          </span>
                        </div>
                        <MeterBar
                          size="sm"
                          className="mt-1"
                          percent={(item.completed / item.total) * 100}
                          color={RATER_TYPE_CHART_COLORS[item.raterType]}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

/** Sprint choice: buttons for up to four, a select for more. */
const WEEKDAY_SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"] as const;

/** Plain card (Efe, 23 Ara; it was dark with an amber glow): days left, and tasks completed on each of the last 7 days. */
function PeriodClockCard({
  isSprint,
  isActive,
  endsAt,
  remaining,
  activity,
}: {
  isSprint: boolean;
  isActive: boolean;
  endsAt?: string;
  remaining: number;
  activity?: OverallCompletionData["activity"];
}) {
  const days = activity?.lastSevenDays ?? [];
  const max = Math.max(1, ...days.map((day) => day.count));
  const daysLeft = activity?.daysLeft ?? null;

  return (
    <section
      aria-label="Dönem süresi ve son 7 gün"
      className="rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
    >
      <p className="text-sm text-[var(--text-secondary)]">
        {isSprint
          ? isActive ? "Değerlendirmenin bitmesine" : "Değerlendirme tamamlandı"
          : isActive ? "Dönemin bitmesine" : "Dönem tamamlandı"}
      </p>
      <p className="my-1.5 font-heading text-display leading-none font-semibold tabular-nums">
        {isActive ? (daysLeft === null ? "—" : `${daysLeft} gün`) : "✓"}
      </p>
      <p className="mb-5 text-sm text-[var(--text-secondary)]">
        {isActive
          ? `${endsAt ? formatIstanbulEdge(endsAt, "end") : "—"} · ${remaining} görev bekliyor`
          : isSprint ? "Sprintin görevleri kapandı" : "Dönemin görevleri kapandı"}
      </p>
      <p className="mb-2 text-sm text-[var(--text-secondary)]">Son 7 gün · tamamlanan</p>
      {days.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Henüz veri yok.</p>
      ) : (
        <ul className="flex h-20 items-end gap-2">
          {days.map((day, index) => {
            const weekday = WEEKDAY_SHORT[new Date(`${day.date}T00:00:00Z`).getUTCDay()];
            const isToday = index === days.length - 1;
            return (
              <li key={day.date} className="flex-1 text-center" title={`${weekday}: ${day.count} görev`}>
                <span className="sr-only">
                  {weekday}: {day.count} görev
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "block rounded-[var(--radius-button)]",
                    isToday
                      ? "bg-[var(--chart-single)]"
                      : "bg-[color-mix(in_srgb,var(--chart-single)_45%,transparent)]",
                  )}
                  style={{ height: `${8 + (day.count / max) * 48}px` }}
                />
                <span aria-hidden="true" className="mt-1 block text-[11px] text-[var(--text-secondary)]">
                  {weekday}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** "Ada Katılımcı" -> "AK" for the small avatar circle. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase("tr"))
    .join("");
}

function TeamCompletionSection({
  teams,
  periodId,
  sprintId,
}: {
  teams: readonly TeamCompletionSummary[];
  /** Selected (program) period, carried to the team detail page. */
  periodId: string;
  sprintId?: string;
}) {
  const router = useRouter();
  const [sortDirection, setSortDirection] = useState<TeamSortDirection>("asc");
  const sortedTeams = sortTeamCompletionRates(teams, sortDirection);
  const lagging = laggingTeam(teams);

  return (
    <Card>
      <section aria-labelledby="team-completion-heading" className="space-y-4">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle as="h2" id="team-completion-heading">
              Ekip bazında tamamlama oranları
            </CardTitle>
            <CardDescription>Her görev değerlendirmeyi yapacak kişinin ekibine sayılır.</CardDescription>
          </div>

          <div
            className={SEGMENTED_RAIL_CLASS}
            role="group"
            aria-label="Ekip tamamlama oranı sıralaması"
          >
            <button
              type="button"
              aria-pressed={sortDirection === "asc"}
              onClick={() => setSortDirection("asc")}
              className={segmentedButtonClass(sortDirection === "asc")}
            >
              <ArrowUp className="size-3.5" aria-hidden="true" />
              Düşükten yükseğe
            </button>
            <button
              type="button"
              aria-pressed={sortDirection === "desc"}
              onClick={() => setSortDirection("desc")}
              className={segmentedButtonClass(sortDirection === "desc")}
            >
              <ArrowDown className="size-3.5" aria-hidden="true" />
              Yüksekten düşüğe
            </button>
          </div>
        </CardHeader>

        <CardContent>
          <Table>
            <TableCaption className="sr-only">
              Ekip bazında değerlendirme tamamlama oranları
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Ekip</TableHead>
                <TableHead scope="col" className="w-[38%]">
                  İlerleme
                </TableHead>
                <TableHead scope="col" numeric>
                  Tamamlanan / Atanan
                </TableHead>
                <TableHead scope="col" numeric>
                  Tamamlama Oranı
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedTeams.map((team) => {
                const { percent, completed, assigned } = team.completion;
                const belowFull = isBelowFullCompletion(team.completion);
                const href = teamDetailPath(teamFilterKey(team.teamId), periodId, undefined, sprintId);
                return (
                  // Efe (21 Ara): the whole row opens the team detail (/ilerleme/ekip); the name link is the
                  // keyboard / screen reader target, the row click is a mouse shortcut.
                  <TableRow
                    key={team.teamId ?? "unassigned"}
                    className="cursor-pointer"
                    onClick={() => router.push(href)}
                  >
                    <TableCell className="font-semibold whitespace-nowrap">
                      <Link
                        href={href}
                        onClick={(event) => event.stopPropagation()}
                        className="flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
                      >
                        <span
                          aria-hidden="true"
                          className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--bg-card)] text-[11px] font-semibold"
                        >
                          {initialsOf(team.teamName)}
                        </span>
                        {team.teamName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {percent === null ? (
                        <span className="text-sm text-muted-foreground">—</span>
                      ) : (
                        <MeterBar
                          size="lg"
                          percent={percent}
                          color={belowFull ? undefined : DELTA_FILLS.up}
                        />
                      )}
                    </TableCell>
                    <TableCell numeric>
                      {percent === null ? "—" : `${completed}/${assigned}`}
                    </TableCell>
                    <TableCell numeric>
                      {percent === null ? (
                        <Badge variant="neutral">
                          {SYSTEM_MESSAGES.noAssignments}
                        </Badge>
                      ) : (
                        <TeamRateBadge percent={percent} lagging={team === lagging} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </section>
    </Card>
  );
}

/** Rate badge of a team table (UI/UX review, 23 Ara): the warning tone marks only the lagging team (laggingTeam). */
export function TeamRateBadge({ percent, lagging }: { percent: number; lagging: boolean }) {
  return (
    <Badge variant={lagging ? "warning" : "neutral"} title={lagging ? "Geride kalan ekip" : teamRateLabel(percent)}>
      %{percent}
    </Badge>
  );
}

/**
 * Ekip kartı rozetinin adı (360#205): görev durumlarıyla (Bekliyor, Devam ediyor, Tamamlandı, Süresi geçti)
 * karışmasın diye farklı adlar.
 */
export function teamRateLabel(percent: number): "Hepsi tamam" | "İyi gidiyor" | "Düşük" {
  if (percent >= 100) return "Hepsi tamam";
  if (percent < 60) return "Düşük";
  return "İyi gidiyor";
}
