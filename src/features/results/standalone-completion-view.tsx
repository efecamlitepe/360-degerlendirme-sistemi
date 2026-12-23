"use client";

import { CircleCheck, ClipboardList, Clock, ListChecks, SearchX, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BackLink } from "@/components/ui-kit/back-link";
import { DELTA_FILLS } from "@/lib/ui-kit/chart-colors";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIstanbulDateRange } from "@/features/period/date-time";
import { KpiCard } from "@/components/ui-kit/kpi-card";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { PageHeader } from "@/components/ui-kit/page-header";
import { PeriodSelect } from "@/components/ui-kit/period-select";
import { COMPLETION_SELECT_CLASS, CompletionViewTabs } from "./completion-view-tabs";
import { ProgressRing } from "@/components/ui-kit/progress-ring";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import {
  splitRaterTypeCompletion,
  type CompletionStatusFilter,
} from "./completion";
import { formatReminderDateTime } from "./reminders";
import {
  SendBulkReminderButton,
  type BulkReminderFeedback,
} from "./send-bulk-reminder-button";
import { SendReminderButton } from "./send-reminder-button";
import {
  formatStandaloneRemainingLabel,
  type StandaloneCompletionData,
  type StandalonePeriodDetail,
  type StandalonePeriodSummary,
} from "./standalone-completion";

function buildStandaloneListHref(selectedIterationId: string | null): string {
  return selectedIterationId
    ? `/ilerleme?gorunum=bagimsiz&donem=${encodeURIComponent(selectedIterationId)}`
    : "/ilerleme?gorunum=bagimsiz";
}

function buildStandaloneDetailHref(listHref: string, periodId: string): string {
  return `${listHref}&degerlendirme=${encodeURIComponent(periodId)}`;
}

function rateBadgeVariant(percent: number): "success" | "error" | "warning" {
  if (percent >= 100) return "success";
  if (percent < 60) return "error";
  return "warning";
}

export function StandaloneCompletionView({
  data,
}: {
  data: StandaloneCompletionData;
}) {
  const selectedIterationId = data.selectedIteration?.id ?? null;
  const listHref = buildStandaloneListHref(selectedIterationId);

  return (
    <section className="space-y-6" aria-labelledby="overall-completion-heading">
      {/* Efe (23 Ara): no description line; the view tabs at the top with the Dönem toolbar (like Sonuçlar). */}
      <PageHeader title="Değerlendirme takibi" titleId="overall-completion-heading" />
      <CompletionViewTabs activeView="bagimsiz" selectedIterationId={selectedIterationId}>
        {data.iterations.length > 0 && data.selectedIteration ? (
          <PeriodSelect
            label="Dönem"
            className={COMPLETION_SELECT_CLASS}
            selectedId={data.selectedIteration.id}
            options={data.iterations.map((iteration) => ({
              id: iteration.id,
              label: iteration.title,
              description: iteration.statusLabel,
              href: buildStandaloneListHref(iteration.id),
            }))}
          />
        ) : null}
      </CompletionViewTabs>

      {data.periods.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="Sprintten bağımsız değerlendirme bulunmuyor"
          description="Takip edilecek sprintten bağımsız açık veya geçmiş değerlendirme dönemi yok. Mevcut veri modelinde sistem içi değerlendirme dönemleri bir sprint ve ekibe bağlı açılır."
        />
      ) : data.selectedDetail ? (
        <StandaloneDetailSection detail={data.selectedDetail} listHref={listHref} />
      ) : (
        <StandaloneListSection
          periods={data.periods}
          getDetailHref={(periodId) => buildStandaloneDetailHref(listHref, periodId)}
        />
      )}
    </section>
  );
}

function StandaloneListSection({
  periods,
  getDetailHref,
}: {
  periods: readonly StandalonePeriodSummary[];
  getDetailHref: (periodId: string) => string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Sprintten bağımsız değerlendirmeler</CardTitle>
        <CardDescription>
          Sprinte bağlı olmadan açılan veya aktarılan değerlendirmeler.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableCaption className="sr-only">
            Sprintten bağımsız değerlendirmeler listesi
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Değerlendirme</TableHead>
              <TableHead scope="col">Kimler dolduracak</TableHead>
              <TableHead scope="col" className="min-w-44">
                Tamamlanma oranı
              </TableHead>
              <TableHead scope="col">Tarih / Kalan süre</TableHead>
              <TableHead scope="col" numeric className="w-px whitespace-nowrap">
                İşlem
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {periods.map((period) => {
              const { percent, completed, assigned } = period.completion;
              const belowFull = percent !== null && percent < 100;
              const href = getDetailHref(period.id);
              return (
                <TableRow key={period.id}>
                  <TableCell className="whitespace-normal">
                    <div className="space-y-1">
                      <Link
                        href={href}
                        className="font-semibold text-[var(--text-primary)] transition-colors hover:text-[var(--accent-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
                      >
                        {period.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={period.status === "active" ? "info" : "neutral"}
                        >
                          {period.statusLabel}
                        </Badge>
                        {period.source !== "system" && (
                          <span className="text-xs text-muted-foreground">
                            {period.sourceLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <p className="text-sm">
                      {period.audienceLabels.length > 0
                        ? period.audienceLabels.join(", ")
                        : "—"}
                    </p>
                    {period.raterCount > 0 && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {period.raterCount} kişi
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    {percent === null ? (
                      <Badge variant="neutral">{SYSTEM_MESSAGES.noAssignments}</Badge>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <Badge variant={rateBadgeVariant(percent)}>
                            %{percent}
                          </Badge>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {completed}/{assigned}
                          </span>
                        </div>
                        <MeterBar
                          size="sm"
                          percent={percent}
                          color={belowFull ? undefined : DELTA_FILLS.up}
                        />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <p className="text-sm tabular-nums">
                      {formatIstanbulDateRange(period.startsAt, period.endsAt)}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatStandaloneRemainingLabel(period)}
                    </p>
                  </TableCell>
                  <TableCell numeric className="w-px whitespace-nowrap">
                    <Link
                      href={href}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Detay
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

const STANDALONE_STATUS_FILTERS: readonly {
  value: CompletionStatusFilter;
  label: string;
}[] = [
  { value: "all", label: "Tümü" },
  { value: "completed", label: "Doldurdu" },
  { value: "not_completed", label: "Doldurmadı" },
];

function StandaloneDetailSection({
  detail,
  listHref,
}: {
  detail: StandalonePeriodDetail;
  listHref: string;
}) {
  const { period, people, completedPeopleCount, pendingPeopleCount } = detail;
  const [personQuery, setPersonQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<CompletionStatusFilter>("all");
  const [bulkFeedback, setBulkFeedback] = useState<
    (BulkReminderFeedback & { periodId: string }) | null
  >(null);

  const canSendReminder = period.status === "active";
  const hasEligiblePerson = people.some((person) => person.canRemind);
  const activeBulkFeedback =
    bulkFeedback?.periodId === period.id ? bulkFeedback : null;

  const normalizedQuery = personQuery.trim().toLocaleLowerCase("tr");
  const filteredPeople = people.filter((person) => {
    if (
      normalizedQuery &&
      !person.userName.toLocaleLowerCase("tr").includes(normalizedQuery)
    ) {
      return false;
    }
    if (statusFilter === "completed" && !person.isDone) return false;
    if (statusFilter === "not_completed" && person.isDone) return false;
    return true;
  });

  const filtersActive = normalizedQuery !== "" || statusFilter !== "all";
  const { percent, assigned, completed, remaining } = period.completion;

  return (
    <div className="space-y-6">
      <div>
        <BackLink href={listHref}>Listeye dön</BackLink>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-8">
          <ProgressRing
            percent={percent ?? 0}
            label="Değerlendirme tamamlama oranı"
          >
            <div>
              <p className="font-heading text-display font-semibold tabular-nums">
                {percent === null ? "—" : `%${percent}`}
              </p>
              <p className="text-sm text-muted-foreground tabular-nums">
                {completed}/{assigned} görev
              </p>
            </div>
          </ProgressRing>

          <div className="min-w-[260px] flex-1 space-y-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <CardTitle as="h2">
                  {period.title}
                </CardTitle>
                <Badge variant={period.status === "active" ? "info" : "neutral"}>
                  {period.statusLabel}
                </Badge>
                {period.source !== "system" && (
                  <Badge variant="neutral">{period.sourceLabel}</Badge>
                )}
              </div>
              <CardDescription className="tabular-nums">
                {formatIstanbulDateRange(period.startsAt, period.endsAt)} ·{" "}
                {formatStandaloneRemainingLabel(period)}
              </CardDescription>
              <p className="text-sm text-muted-foreground">
                Kimler dolduracak:{" "}
                <span className="text-[var(--text-primary)]">
                  {period.audienceLabels.length > 0
                    ? period.audienceLabels.join(", ")
                    : "—"}
                </span>
                {period.raterCount > 0 ? ` (${period.raterCount} kişi)` : ""}
              </p>
              {percent === null && (
                <p className="text-sm font-medium text-muted-foreground">
                  {SYSTEM_MESSAGES.noAssignments}
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9.75rem,1fr))]">
              <KpiCard
                variant="inset"
                label="Atanan"
                value={assigned}
                icon={<ListChecks />}
                tone="accent"
              />
              <KpiCard
                variant="inset"
                label="Tamamlanan"
                value={completed}
                icon={<CircleCheck />}
                tone="success"
              />
              <KpiCard
                variant="inset"
                label="Kalan"
                value={remaining}
                icon={<Clock />}
                tone="info"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <section
        className="space-y-4"
        aria-labelledby="standalone-people-heading"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
            <div className="min-w-0">
              <h2 id="standalone-people-heading">Kişi bazında tamamlanma</h2>
              <p className="max-w-[65ch] text-sm text-muted-foreground tabular-nums">
                {completedPeopleCount} kişi doldurdu · {pendingPeopleCount} kişi
                bekliyor
              </p>
            </div>
            {canSendReminder && hasEligiblePerson && (
              <SendBulkReminderButton
                periodId={period.id}
                onFeedback={(next) =>
                  setBulkFeedback(next ? { ...next, periodId: period.id } : null)
                }
              />
            )}
          </div>

          {activeBulkFeedback && (
            <StatusMessage variant={activeBulkFeedback.kind} className="w-full">
              {activeBulkFeedback.message}
            </StatusMessage>
          )}
        </div>

        {people.length === 0 ? (
          <EmptyState
            icon={<Users />}
            titleAs="h3"
            title="Atanmış kişi bulunmuyor"
            description="Bu değerlendirmede henüz görev atanmış kişi yok."
          />
        ) : (
          <>
            <div
              role="search"
              aria-label="Kişi filtreleri"
              className="flex flex-wrap items-end justify-between gap-4"
            >
              <div className="w-full max-w-xs space-y-1.5">
                <label
                  htmlFor="standalone-filter-person"
                  className="block text-sm font-semibold"
                >
                  Kişi
                </label>
                <Input
                  id="standalone-filter-person"
                  type="search"
                  placeholder="İsimle ara"
                  value={personQuery}
                  onChange={(event) => setPersonQuery(event.target.value)}
                />
              </div>

              <fieldset className="space-y-1.5">
                <legend className="mb-1.5 text-sm font-semibold">Durum</legend>
                <div className="flex flex-wrap items-center gap-2">
                  {STANDALONE_STATUS_FILTERS.map((item) => (
                    <Chip
                      key={item.value}
                      selected={statusFilter === item.value}
                      onClick={() => setStatusFilter(item.value)}
                    >
                      {item.label}
                    </Chip>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p
                role="status"
                className="text-sm text-muted-foreground tabular-nums"
              >
                {filteredPeople.length} kişi gösteriliyor
              </p>
              {filtersActive && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPersonQuery("");
                    setStatusFilter("all");
                  }}
                >
                  Filtreleri temizle
                </Button>
              )}
            </div>

            {filteredPeople.length === 0 ? (
              <EmptyState
                icon={<SearchX />}
                titleAs="h3"
                title="Filtreye uyan kişi yok"
                description="Filtreleri değiştirin ya da temizleyin."
              />
            ) : (
              <Card>
                <CardContent>
                  <Table>
                    <TableCaption className="sr-only">
                      {period.title} kişi bazında tamamlanma durumu
                    </TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Kişi</TableHead>
                        <TableHead scope="col">Durum</TableHead>
                        <TableHead scope="col">Tamamlanan</TableHead>
                        <TableHead scope="col">Tamamlanmayan</TableHead>
                        <TableHead
                          scope="col"
                          numeric
                          className="whitespace-normal"
                        >
                          Gönderilen / Toplam
                        </TableHead>
                        <TableHead scope="col">Son hatırlatma</TableHead>
                        {canSendReminder && (
                          <TableHead
                            scope="col"
                            numeric
                            className="w-px whitespace-nowrap"
                          >
                            İşlem
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredPeople.map((person) => {
                        const split = splitRaterTypeCompletion(person.byRaterType);
                        return (
                          <TableRow key={person.userId}>
                            <TableCell className="whitespace-normal">
                              <p className="font-medium">{person.userName}</p>
                              {person.teamName && (
                                <p className="text-xs text-muted-foreground">
                                  {person.teamName}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge
                                variant={person.isDone ? "success" : "warning"}
                              >
                                {person.isDone ? "Doldurdu" : "Doldurmadı"}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-48 whitespace-normal">
                              <RaterTypeList items={split.completed} />
                            </TableCell>
                            <TableCell className="max-w-48 whitespace-normal">
                              <RaterTypeList items={split.notCompleted} />
                            </TableCell>
                            <TableCell numeric>
                              {person.completed}/{person.total}
                            </TableCell>
                            <TableCell className="whitespace-normal text-sm text-muted-foreground tabular-nums">
                              {formatReminderDateTime(person.lastRemindedAt)}
                            </TableCell>
                            {canSendReminder && (
                              <TableCell
                                numeric
                                className="w-px whitespace-nowrap"
                              >
                                {person.canRemind ? (
                                  <SendReminderButton
                                    periodId={period.id}
                                    userId={person.userId}
                                    userName={person.userName}
                                  />
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function RaterTypeList({ items }: { items: readonly string[] }) {
  if (items.length === 0) return "—";
  return (
    <ul className="space-y-0.5 text-sm">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
