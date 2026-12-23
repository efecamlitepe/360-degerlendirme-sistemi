"use client";

// Team detail page under "Değerlendirme takibi" (Efe rev35, 21 Ara): one team of the selected period, in tabs.
// The tabs change the address (?sekme=) without reloading the page.
import {
  ChevronDown,
  ClipboardCheck,
  ExternalLink,
  GraduationCap,
  MessageSquareQuote,
  MessagesSquare,
  SearchX,
  UserRound,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useId, useState, type MouseEvent, type ReactNode } from "react";
import { BackLink } from "@/components/ui-kit/back-link";
import { BrowserTabs } from "@/components/ui-kit/browser-tabs";
import { FilterSelect } from "@/components/ui-kit/filter-select";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { ANONYMOUS_RATER_TYPES, ANONYMITY_NOTICES } from "@/features/period/anonymity-notice";
import { formatIstanbulEdge } from "@/features/period/date-time";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { RATER_TYPE_LABELS, RATER_TYPES, type RaterType } from "@/lib/rater-types";
import { ASSIGNMENT_STATUS_META } from "@/lib/status-labels";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";
import { cn } from "@/lib/utils";

import { RATER_TYPE_CHART_COLORS } from "./completion-overview";
import {
  ASSIGNMENT_STATUS_FILTER_LABELS,
  filterAssignmentRows,
  squadRolesIn,
  toAssignmentRows,
  type AssignmentStatusFilter,
} from "./team-assignments";
import { PeriodTimeCard } from "./period-time-card";
import { personDetailRelations, type RaterTasksByUser } from "./rater-tasks";
import { isSquadRole, SQUAD_ROLE_LABELS, SQUAD_ROLES, type SquadRole } from "./squad-roles";
import {
  periodLengthDays,
  RATER_TYPE_DESCRIPTIONS,
  TEAM_DETAIL_TAB_LABELS,
  TEAM_DETAIL_TABS,
  teamDetailBackLink,
  teamDetailPath,
  type TeamDetail,
  type TeamDetailTab,
} from "./team-detail";

const RATER_TYPE_ICONS: Record<RaterType, typeof UserRound> = {
  self: UserRound,
  teammate: UsersRound,
  mentor: GraduationCap,
  member_to_mentor: MessageSquareQuote,
  program_team: ClipboardCheck,
  member_to_program_team: MessagesSquare,
};

type TeamDetailViewProps = {
  detail: TeamDetail;
  initialTab: TeamDetailTab;
  /** Whole days left while the period is open; null otherwise. */
  daysLeft: number | null;
  /** The server's Turkey day (YYYY-MM-DD) for the "Süre" card. */
  today?: string | null;
  /** Period-wide actions (reminder, extend, close), built by the page. */
  actions?: ReactNode;
  /** Participant id → squad role (rev41); empty when the column is not in the database. */
  squadRoles?: Readonly<Record<string, SquadRole>>;
  /** Participant id → whom they evaluate, with task status (rev43); empty when not read. */
  raterTasks?: RaterTasksByUser;
};

export function TeamDetailView({
  detail,
  initialTab,
  daysLeft,
  today = null,
  actions,
  squadRoles,
  raterTasks,
}: TeamDetailViewProps) {
  const { period, team, teamKey } = detail;
  const backLink = teamDetailBackLink(period.id, detail.sprintId);
  const [tab, setTab] = useState<TeamDetailTab>(initialTab);
  const baseId = useId();

  function selectTab(next: TeamDetailTab) {
    setTab(next);
    // Address only: the data is already on the page, so nothing is fetched again.
    window.history.replaceState(null, "", tabHref(next));
  }

  // Efe (23 Ara): browser tabs (BrowserTabs, links with ?sekme=). The data is already on the page, so a
  // plain click only switches here and rewrites the address, as before; ctrl/cmd-click still opens a tab.
  function onTabsClick(event: MouseEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[data-browser-tab]");
    if (!link) return;
    const next = TEAM_DETAIL_TABS.find((key) => link.getAttribute("href") === tabHref(key));
    if (!next) return;
    event.preventDefault();
    selectTab(next);
  }
  const tabHref = (key: TeamDetailTab) => teamDetailPath(teamKey, period.id, key, detail.sprintId);

  return (
    <section className="space-y-6" aria-labelledby={`${baseId}-title`}>
      {/* From sm up the title is in the top band (out of the flow), so no gap is left for it under the back link. */}
      <div className="space-y-3 sm:space-y-0">
        <BackLink href={backLink.href}>{backLink.label}</BackLink>
        <h1 id={`${baseId}-title`}>{team.teamName}</h1>
      </div>

      {/* Efe (23 Ara): tabs at the top; their panel is one toolbar: the sprint and its status on the left (the
          dates are in Süre ve kurallar), Eksiklere hatırlat on the right. The cards stay below the panel. */}
      <div onClickCapture={onTabsClick} data-print-hidden>
        <BrowserTabs
          label="Ekip detayı"
          current={tab}
          tabs={TEAM_DETAIL_TABS.map((key) => ({ key, label: TEAM_DETAIL_TAB_LABELS[key], href: tabHref(key) }))}
          className="[&>[data-browser-tab-panel]]:p-3"
        >
          <div className="flex flex-wrap items-center gap-3">
            <p data-team-detail-meta="" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--text-secondary)]">
              <span>{period.title}</span>
              <span aria-hidden="true">·</span>
              <Badge variant={period.status === "active" ? "info" : "neutral"}>{period.statusLabel}</Badge>
            </p>
            {actions ? <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
        </BrowserTabs>
      </div>

      <div id={`${baseId}-panel`} data-team-detail-content="">
        {tab === "degerlendirmeler" && <EvaluationsTab detail={detail} daysLeft={daysLeft} />}
        {tab === "atamalar" && <AssignmentsTab detail={detail} squadRoles={squadRoles} raterTasks={raterTasks} />}
        {tab === "sure" && <TimeAndRulesTab detail={detail} today={today} />}
      </div>
    </section>
  );
}

function EvaluationsTab({ detail, daysLeft }: { detail: TeamDetail; daysLeft: number | null }) {
  const { period, team, byRaterType, participantCount } = detail;
  const { completion } = team;
  const lengthDays = periodLengthDays(period.startsAt, period.endsAt);

  return (
    <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
      {/* Efe (23 Ara): no title or description repeating the tab ("Değerlendirmeler"). */}
      <Card className="lg:col-span-2">
        <h2 className="sr-only">Değerlendirmeler</h2>
        <CardContent>
          {byRaterType.length === 0 ? (
            <p className="text-sm text-muted-foreground">{SYSTEM_MESSAGES.noAssignments}</p>
          ) : (
            <ul className="divide-y divide-[var(--border-default)]">
              {byRaterType.map((item) => {
                const Icon = RATER_TYPE_ICONS[item.raterType];
                const percent = (item.completed / item.total) * 100;
                return (
                  <li key={item.raterType} className="flex flex-wrap items-center gap-4 py-3.5">
                    <span
                      aria-hidden="true"
                      className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-card)] bg-[var(--bg-muted)] text-[var(--text-primary)]"
                    >
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-40 flex-1">
                      <p className="font-semibold">{RATER_TYPE_LABELS[item.raterType]}</p>
                      <p className="text-sm text-muted-foreground">{RATER_TYPE_DESCRIPTIONS[item.raterType]}</p>
                    </div>
                    <div className="w-full min-w-40 sm:w-56">
                      <div className="mb-1 flex justify-between gap-2 text-sm tabular-nums">
                        <span className="text-muted-foreground">%{Math.round(percent)}</span>
                        <span className="font-semibold">
                          {item.completed}/{item.total}
                        </span>
                      </div>
                      <MeterBar
                        size="sm"
                        percent={percent}
                        color={RATER_TYPE_CHART_COLORS[item.raterType]}
                        label={`${RATER_TYPE_LABELS[item.raterType]} tamamlanma oranı`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Sprint bilgisi</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="divide-y divide-[var(--border-default)] text-sm">
            <InfoRow label="Dönem" value={period.title} />
            <InfoRow label="Durum" value={period.statusLabel} />
            <InfoRow label="Ekip" value={team.teamName} />
            <InfoRow label="Başlangıç" value={formatIstanbulEdge(period.startsAt, "start")} />
            {period.endsAt && <InfoRow label="Bitiş" value={formatIstanbulEdge(period.endsAt, "end")} />}
            {lengthDays !== null && <InfoRow label="Süre" value={`${lengthDays} gün`} />}
            {daysLeft !== null && <InfoRow label="Kalan süre" value={daysLeft === 0 ? "Bugün bitiyor" : `${daysLeft} gün`} />}
            <InfoRow label="Katılımcı" value={`${participantCount} kişi`} />
            <InfoRow label="Toplam görev" value={completion.assigned} />
            <InfoRow label="Tamamlanan" value={completion.completed} />
            <InfoRow label="Kalan görev" value={completion.remaining} />
            <InfoRow label="Tamamlanma" value={completion.percent === null ? "—" : `%${completion.percent}`} />
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** Address parameters of the Atamalar filters (Efe 23 Ara). */
export const ASSIGNMENT_FILTER_PARAMS = { role: "rol", status: "durum" } as const;
const STATUS_PARAM_VALUES: Record<Exclude<AssignmentStatusFilter, "all">, string> & { all: string } = {
  all: "",
  done: "bitirenler",
  pending: "bekleyenler",
};
const ALL_ROLES = "tum";

function parseAssignmentStatus(value: string | null): AssignmentStatusFilter {
  if (value === STATUS_PARAM_VALUES.done) return "done";
  if (value === STATUS_PARAM_VALUES.pending) return "pending";
  return "all";
}

function AssignmentsTab({
  detail,
  squadRoles = {},
  raterTasks = {},
}: {
  detail: TeamDetail;
  squadRoles?: Readonly<Record<string, SquadRole>>;
  raterTasks?: RaterTasksByUser;
}) {
  const { period, team, group } = detail;
  // One person open at a time (rev43); clicking the open one closes it.
  const [openId, setOpenId] = useState<string | null>(null);
  const people = new Map((group?.participants ?? []).map((person) => [person.userId, person]));
  // Efe (23 Ara): the filters live in the address (?rol=, ?durum=; history.replaceState, like the sprint
  // page), so a reload keeps them; the data is already on the page.
  const params = new URLSearchParams(useSearchParams()?.toString() ?? "");
  const status = parseAssignmentStatus(params.get(ASSIGNMENT_FILTER_PARAMS.status));
  const roleParam = params.get(ASSIGNMENT_FILTER_PARAMS.role);
  const squadRole: SquadRole | null = isSquadRole(roleParam) ? roleParam : null;
  const filterHref = (next: { role?: SquadRole | null; status?: AssignmentStatusFilter }) => {
    const out = new URLSearchParams(params);
    if ("role" in next) {
      if (next.role) out.set(ASSIGNMENT_FILTER_PARAMS.role, next.role);
      else out.delete(ASSIGNMENT_FILTER_PARAMS.role);
    }
    if (next.status !== undefined) {
      if (next.status === "all") out.delete(ASSIGNMENT_FILTER_PARAMS.status);
      else out.set(ASSIGNMENT_FILTER_PARAMS.status, STATUS_PARAM_VALUES[next.status]);
    }
    return `?${out}`;
  };
  const fieldId = useId();
  const allRows = toAssignmentRows(group?.participants ?? [], squadRoles);
  const roleOptions = squadRolesIn(allRows, SQUAD_ROLES);
  const rows = filterAssignmentRows(allRows, { status, squadRole });
  const filtered = status !== "all" || squadRole !== null;
  const assignmentsLink = (
    <Link href={detail.assignmentsLink.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
      <ExternalLink aria-hidden="true" />
      {detail.assignmentsLink.label}
    </Link>
  );

  return (
    <Card>
      {/* Efe (23 Ara): no title or description repeating the tab ("Atamalar"). */}
      <h2 className="sr-only">Atamalar</h2>
      <CardContent className="space-y-5">
        {allRows.length === 0 ? (
          <>
          {assignmentsLink}
          <EmptyState
            icon={<UsersRound />}
            titleAs="h3"
            title="Atanmış görev yok"
            description="Bu ekipte bu dönem için değerlendirme görevi atanmış katılımcı bulunmuyor."
          />
          </>
        ) : (
          <>
            {/* Efe (23 Ara): one row like the results page: Rol and Durum menus (inline labels), the count,
                Filtreleri temizle when filtered, and the period's assignments link on the right. */}
            <div role="group" aria-label="Atama filtreleri" className="flex flex-wrap items-center gap-x-5 gap-y-3">
              {roleOptions.length > 0 && (
                <FilterSelect
                  label="Rol"
                  selectedValue={squadRole ?? ALL_ROLES}
                  options={[
                    { value: ALL_ROLES, label: "Tüm roller", href: filterHref({ role: null }) },
                    ...roleOptions.map((role) => ({ value: role, label: SQUAD_ROLE_LABELS[role], href: filterHref({ role }) })),
                  ]}
                />
              )}
              <FilterSelect
                label="Durum"
                selectedValue={status}
                options={(Object.keys(ASSIGNMENT_STATUS_FILTER_LABELS) as AssignmentStatusFilter[]).map((key) => ({
                  value: key,
                  label: ASSIGNMENT_STATUS_FILTER_LABELS[key],
                  href: filterHref({ status: key }),
                }))}
              />
              <p role="status" data-assignments-summary="" className="text-sm text-muted-foreground tabular-nums">
                {filtered ? `${rows.length} / ${allRows.length} katılımcı gösteriliyor` : `${rows.length} katılımcı gösteriliyor`}
              </p>
              {filtered && (
                <a
                  href={filterHref({ role: null, status: "all" })}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    window.history.replaceState(null, "", filterHref({ role: null, status: "all" }));
                  }}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Filtreleri temizle
                </a>
              )}
              <div className="ml-auto">{assignmentsLink}</div>
            </div>

            {rows.length === 0 ? (
              <EmptyState
                icon={<SearchX />}
                titleAs="h3"
                title="Filtreye uyan katılımcı yok"
                description="Rol ya da durum filtresini değiştir."
              />
            ) : (
              <Table>
                <TableCaption className="sr-only">
                  {team.teamName} ekibinde katılımcı bazında atanan ve tamamlanan görevler
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Kişi</TableHead>
                    <TableHead scope="col" numeric>
                      Atanan
                    </TableHead>
                    <TableHead scope="col" numeric>
                      Tamamlanan
                    </TableHead>
                    <TableHead scope="col" numeric>
                      Kalan
                    </TableHead>
                    <TableHead scope="col" className="min-w-44">
                      İlerleme
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const isOpen = openId === row.userId;
                    const panelId = `${fieldId}-person-${row.userId}`;
                    const person = people.get(row.userId);
                    return (
                      <Fragment key={row.userId}>
                        <TableRow data-state={isOpen ? "open" : undefined}>
                          <TableHead scope="row" className="font-normal whitespace-normal">
                            <span className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-controls={panelId}
                                onClick={() => setOpenId(isOpen ? null : row.userId)}
                                className="inline-flex items-center gap-1.5 rounded-sm font-semibold text-[var(--text-primary)] transition-colors hover:text-[var(--accent-text)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                              >
                                <ChevronDown
                                  aria-hidden="true"
                                  className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", isOpen && "rotate-180")}
                                />
                                {row.userName}
                                <span className="sr-only">{isOpen ? ", detayı kapat" : ", detayı aç"}</span>
                              </button>
                              {row.squadRole && <Badge variant="neutral">{SQUAD_ROLE_LABELS[row.squadRole]}</Badge>}
                            </span>
                          </TableHead>
                          <TableCell numeric>{row.assigned}</TableCell>
                          <TableCell numeric>{row.completed}</TableCell>
                          <TableCell numeric>{row.remaining}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <MeterBar
                                size="sm"
                                className="flex-1"
                                percent={row.percent ?? 0}
                                label={`${row.userName} ilerleme`}
                              />
                              <span className="w-11 text-right text-sm font-semibold tabular-nums">
                                {row.percent === null ? "—" : `%${row.percent}`}
                              </span>
                            </div>
                          </TableCell>
                        </TableRow>
                        {isOpen && person && (
                          <TableRow className="bg-[var(--bg-surface)] hover:bg-[var(--bg-surface)]">
                            <TableCell colSpan={5} id={panelId} className="whitespace-normal">
                              <PersonDetail
                                name={row.userName}
                                relations={personDetailRelations(
                                  person,
                                  raterTasks[row.userId] ?? [],
                                  squadRoles,
                                  period,
                                )}
                              />
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** What one participant evaluates, per relation (rev43). Task status only, no scores or answers. */
export function PersonDetail({ name, relations }: { name: string; relations: ReturnType<typeof personDetailRelations> }) {
  if (relations.length === 0) {
    return <p className="py-2 text-sm text-muted-foreground">{name} için bu dönem atanmış görev yok.</p>;
  }
  return (
    <section aria-label={`${name}: değerlendirdikleri`} className="space-y-4 py-2">
      <ul className="grid items-start gap-3 md:grid-cols-2">
        {relations.map((relation) => (
          <li
            key={relation.raterType}
            className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-card)] p-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold">{relation.label}</h4>
              <p className="text-xs text-muted-foreground tabular-nums">
                Atanan {relation.assigned} · Tamamlanan {relation.completed} · Kalan {relation.remaining}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <MeterBar
                size="sm"
                className="flex-1"
                percent={relation.percent ?? 0}
                label={`${name}, ${relation.label} ilerleme`}
              />
              <span className="w-11 text-right text-sm font-semibold tabular-nums">%{relation.percent ?? 0}</span>
            </div>
            {relation.ratees.length > 0 && (
              <ul aria-label={`${relation.label}: değerlendirilen kişiler`} className="divide-y divide-[var(--border-card)]">
                {relation.ratees.map((ratee, index) => {
                  const meta = ASSIGNMENT_STATUS_META[ratee.status];
                  return (
                    <li key={`${ratee.rateeId}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                      <span className="flex flex-wrap items-center gap-2">
                        {ratee.rateeName}
                        {ratee.squadRole && <Badge variant="neutral">{SQUAD_ROLE_LABELS[ratee.squadRole]}</Badge>}
                      </span>
                      <Badge variant={meta.variant} className={meta.className}>
                        {meta.label}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function TimeAndRulesTab({ detail, today }: { detail: TeamDetail; today: string | null }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <PeriodTimeCard period={detail.period} today={today} />

      <Card>
        <CardHeader>
          <CardTitle as="h2">Anonimlik kuralları</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3 text-sm">
            {RATER_TYPES.map((raterType) => (
              <li key={raterType}>
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {RATER_TYPE_LABELS[raterType]}
                  <Badge variant={ANONYMOUS_RATER_TYPES.includes(raterType) ? "info" : "neutral"}>
                    {ANONYMOUS_RATER_TYPES.includes(raterType) ? "Anonim" : "Anonim değil"}
                  </Badge>
                </p>
                <p className="mt-0.5 text-muted-foreground">{ANONYMITY_NOTICES[raterType]}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
