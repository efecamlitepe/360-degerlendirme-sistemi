// Period management page (/donemler/[periodId], prototype "Sprinti yönet"):
// one squad's period in one sprint. Back link to the iteration and sprint,
// squad name with code, sprint, iteration, dates and status, the main actions,
// then underlined tabs as links (`?sekme=`).
// Server component; the buttons are the existing client components.
import type * as React from "react";
import Link from "next/link";
import { Briefcase, CalendarPlus, CircleUser, ClipboardList, GraduationCap, Lock, Trash2, Users } from "lucide-react";
import { BackLink } from "@/components/ui-kit/back-link";

import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { PageHeader } from "@/components/ui-kit/page-header";
import { SectionCard } from "@/components/ui-kit/section-card";
import { RATER_COLORS } from "@/lib/ui-kit/chart-colors";
import { cn } from "cn";

import { isClosablePeriod } from "./close-period";
import { assignmentGroups, type AssignmentGroupKey } from "./assignment-groups";
import { ClosePeriodButton } from "./close-period-button";
import { DeletePeriodNavigateButton } from "./delete-period-navigate-button";
import { DetailTabs } from "./detail-tabs";
import { EvaluationTypeList } from "./evaluation-type-row";
import {
  evaluationTypeHref,
  evaluationTypeIconClass,
  relationPartnerNames,
  summarizeEvaluationTypes,
} from "./evaluation-types";
import { ExtendPeriodButton } from "./extend-period-button";
import { inventoryAnswersHref } from "./inventory-answers";
import {
  completionByPerson,
  countByRelation,
  periodBackLink,
  periodDetailHeading,
  periodDetailPath,
  periodDetailSubtitle,
  periodDetailTitle,
  periodDurationLabel,
  periodSprintLabel,
  totalProgress,
  type PeriodDetailTab,
} from "./period-detail";
import type { PeriodDetailData } from "./period-detail-data";
import { PeriodRulesCard } from "./period-rules-card";
import type { PeriodListStatus } from "./period-status";
import { periodStatusPill } from "./period-status-pill";
import { isInventorySource } from "./schemas";

const RESULT_STATUSES = new Set(["closed", "approved", "published"]);

export type PeriodDetailViewProps = PeriodDetailData & {
  tab: PeriodDetailTab;
  /** Bulk reminder button (results feature), given by the page for an active period. */
  reminderButton?: React.ReactNode;
  /** Question count for the "Formlar" tab; null when it could not be read or the tab is not open. */
  questionCount?: number | null;
};

export function PeriodDetailView({
  period,
  assignments,
  canUpdatePeriods,
  canDeletePeriods = false,
  tab,
  reminderButton,
  questionCount = null,
}: PeriodDetailViewProps) {
  // "Sprint 3 · Mobil": names the period in the dialogs of the action buttons.
  const title = periodDetailTitle(period);
  const subtitle = periodDetailSubtitle(period);
  const back = periodBackLink(period);

  return (
    <>
      <BackLink href={back.href}>{back.label}</BackLink>
      <PageHeader
        title={<span className="font-semibold">{periodDetailHeading(period)}</span>}
        description={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {subtitle && <span className="tabular-nums">{subtitle}</span>}
            <PeriodStatusPillView status={period.status} />
          </span>
        }
        actions={
          <PeriodDetailActions
            period={period}
            title={title}
            canUpdatePeriods={canUpdatePeriods}
            canDeletePeriods={canDeletePeriods}
            backHref={back.href}
            reminderButton={reminderButton}
          />
        }
      />

      <DetailTabs basePath={periodDetailPath(period.id)} current={tab} label="Dönem bölümleri">
        <div className="flex flex-col gap-6">
          {tab === "degerlendirmeler" && (
            <EvaluationsTab period={period} assignments={assignments} />
          )}
          {tab === "atamalar" && <AssignmentsTab period={period} assignments={assignments} />}
          {tab === "formlar" && <FormsTab periodId={period.id} questionCount={questionCount} />}
          {tab === "tamamlanma" && <CompletionTab period={period} assignments={assignments} />}
          {tab === "kurallar" && <PeriodRulesCard />}
        </div>
      </DetailTabs>
    </>
  );
}

/**
 * Header status pill (prototype): light pill on the dark theme (inverse
 * colours), lock icon on the left, page-specific wording (period-status-pill.ts).
 */
function PeriodStatusPillView({ status }: { status: PeriodListStatus }) {
  const pill = periodStatusPill(status);
  const Icon = pill.icon;
  return (
    <span
      data-slot="period-status-pill"
      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-inverse)] px-3 py-1 text-xs font-semibold text-[var(--text-on-inverse)]"
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {pill.label}
    </span>
  );
}

function PeriodDetailActions({
  period,
  title,
  canUpdatePeriods,
  canDeletePeriods,
  backHref,
  reminderButton,
}: {
  period: PeriodDetailData["period"];
  title: string;
  canUpdatePeriods: boolean;
  canDeletePeriods: boolean;
  /** The iteration's period list: where to go after "Sil". */
  backHref: string;
  reminderButton?: React.ReactNode;
}) {
  const base = periodDetailPath(period.id);
  const outline = buttonVariants({ variant: "outline" });

  return (
    <>
      {/* Only a draft can be deleted (US 1.1.3 AC4; the server checks it too, PR #209 review). */}
      {canDeletePeriods && period.status === "draft" && (
        <DeletePeriodNavigateButton
          periodId={period.id}
          periodName={`${title} dönemi`}
          periodNameAccusative={`${title} dönemini`}
          trigger={{ label: "Sil", icon: <Trash2 aria-hidden="true" />, variant: "outline" }}
          triggerClassName="h-[var(--button-height)] px-5 text-base"
          afterDelete={{ href: backHref }}
        />
      )}
      {period.status === "draft" && period.source !== "peer_import" && (
        <Link href={`${base}/duzenle`} className={outline}>
          Düzenle
        </Link>
      )}
      {period.status === "draft" && (
        // The period is opened from its questions page (StartPeriodButton checks blockers there).
        <Link
          href={`${base}/sorular`}
          className={buttonVariants()}
          aria-label="Yayımla (sorular sayfasında)"
        >
          Yayımla
        </Link>
      )}
      {period.status === "active" && reminderButton}
      {canUpdatePeriods && period.status === "active" && (
        <ExtendPeriodButton
          periodId={period.id}
          periodName={`${title} dönemi`}
          periodNameGenitive={`${title} döneminin`}
          currentEndsAt={period.endsAt}
          originalEndsAt={period.originalEndsAt}
          trigger={{ label: "Süreyi uzat", icon: <CalendarPlus aria-hidden="true" />, variant: "outline" }}
        />
      )}
      {canUpdatePeriods && isClosablePeriod(period) && (
        <ClosePeriodButton
          periodId={period.id}
          periodNameAccusative={`${title} dönemini`}
          isClosable
          source={period.source}
          // Prototype wording for an open period; a draft import keeps "Dönemi kapat".
          trigger={
            period.status === "active"
              ? { label: "Doldurmayı kapat", icon: <Lock aria-hidden="true" />, variant: "secondary" }
              : undefined
          }
        />
      )}
      {RESULT_STATUSES.has(period.status) && (
        <Link href={`${base}/sonuclar`} className={buttonVariants()}>
          Sonuçlar
        </Link>
      )}
    </>
  );
}

type Assignments = PeriodDetailData["assignments"];

function EvaluationsTab({
  period,
  assignments,
}: {
  period: PeriodDetailData["period"];
  assignments: Assignments;
}) {
  const summary = summarizeEvaluationTypes(assignments);
  const total = totalProgress(assignments);
  const leads = relationPartnerNames(assignments, "lead");
  const technicalLeads = relationPartnerNames(assignments, "technical");
  const mentors = relationPartnerNames(assignments, "mentor");
  // Lead and technical lead lines only when the period has such tasks (025 EK 3).
  const info: { label: string; value: string }[] = [
    { label: "Sprint", value: periodSprintLabel(period) },
    { label: "Süre", value: periodDurationLabel(period.startsAt, period.endsAt) || "—" },
    { label: "Katılımcı", value: String(summary.participantCount) },
    ...(leads.length > 0 ? [{ label: "Lead", value: leads.join(", ") }] : []),
    ...(technicalLeads.length > 0 ? [{ label: "Teknik liderlik", value: technicalLeads.join(", ") }] : []),
    { label: "Mentor", value: mentors.length > 0 ? mentors.join(", ") : "—" },
    { label: "Toplam değerlendirme", value: String(total.assigned) },
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <SectionCard as="h2" title="Bu sprintin değerlendirmeleri">
        {summary.rows.length === 0 ? (
          <EmptyState
            icon={<ClipboardList aria-hidden="true" />}
            titleAs="h3"
            title="Henüz atama yok"
            description="Atamalar oluşturulunca değerlendirme türleri burada görünür."
          />
        ) : (
          <EvaluationTypeList
            rows={summary.rows}
            hrefFor={(key) => evaluationTypeHref(period.id, key)}
          />
        )}
      </SectionCard>

      <SectionCard as="h2" title="Sprint bilgisi">
        <dl className="flex flex-col divide-y divide-[var(--border-default)] text-sm">
          {info.map((item) => (
            <div key={item.label} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[var(--text-secondary)]">{item.label}</dt>
              <dd className="text-right font-semibold tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
    </div>
  );
}

function AssignmentsTab({
  period,
  assignments,
}: {
  period: PeriodDetailData["period"];
  assignments: Assignments;
}) {
  // Efe (23 Ara): a big total, then the relations as small cards (pairs together) with their share,
  // completion and directions. Only the tab's own data; the manage button stays prominent.
  const groups = assignmentGroups(countByRelation(assignments));
  const totals = totalProgress(assignments);
  const inventory = isInventorySource(period.source);
  const href = inventory ? inventoryAnswersHref(period.id) : `${periodDetailPath(period.id)}/atamalar`;
  const manage = (
    <Link href={href} className={buttonVariants({ variant: "default", size: "sm" })}>
      {inventory ? "Cevapları görüntüle" : "Atamaları yönet"}
    </Link>
  );

  if (assignments.length === 0) {
    return (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title="Henüz atama yok"
        description="Bu dönemde etkin atama yok. Atama yapılınca ilişki türleri burada görünür."
        action={manage}
      />
    );
  }

  return (
    <SectionCard as="h2" title="Atamalar" action={manage}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <p className="flex items-baseline gap-2">
            <span className="font-heading text-display font-semibold tabular-nums">{totals.assigned}</span>
            <span className="text-[var(--text-secondary)]">etkin atama</span>
          </p>
          <p className="text-sm text-[var(--text-secondary)] tabular-nums">
            {totals.completed}/{totals.assigned} tamamlandı · %{totals.percent}
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="İlişki türlerine göre atamalar">
          {groups.map((group) => {
            const look = ASSIGNMENT_GROUP_LOOK[group.key];
            const Icon = look.icon;
            return (
              <li
                key={group.key}
                data-group={group.key}
                className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border-default)] p-4"
              >
                <div className="flex items-start gap-3">
                  <span className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-button)]", look.tile)}>
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{group.label}</p>
                    <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                      Toplam içinde %{group.share}
                    </p>
                  </div>
                  <p className="text-2xl font-semibold tabular-nums">
                    {group.directions.length > 1 ? group.directions.map((d) => d.assigned).join(" / ") : group.assigned}
                  </p>
                </div>
                {group.directions.length > 1 && (
                  <ul className="flex flex-col gap-0.5 text-sm text-[var(--text-secondary)]">
                    {group.directions.map((direction) => (
                      <li key={direction.raterType} className="flex justify-between gap-3">
                        <span>{direction.label}</span>
                        <span className="tabular-nums">{direction.assigned}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs text-[var(--text-secondary)] tabular-nums">
                    <span>Tamamlanan</span>
                    <span>
                      {group.completed}/{group.assigned} · %{group.percent}
                    </span>
                  </div>
                  <MeterBar percent={group.percent} size="sm" color={look.color} label={`${group.label} tamamlanan`} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </SectionCard>
  );
}

/** Icon and colour of each group: the relation's fixed colour (lib/ui-kit/chart-colors.ts) on tile and bar. */
const ASSIGNMENT_GROUP_LOOK: Record<AssignmentGroupKey, { icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>; tile: string; color: string }> = {
  self: { icon: CircleUser, tile: evaluationTypeIconClass("self"), color: RATER_COLORS.self },
  teammate: { icon: Users, tile: evaluationTypeIconClass("teammate"), color: RATER_COLORS.teammate },
  mentor: { icon: GraduationCap, tile: evaluationTypeIconClass("mentor"), color: RATER_COLORS.mentor },
  program_team: {
    icon: Briefcase,
    tile: "bg-[color-mix(in_srgb,var(--chart-lead)_16%,transparent)] text-[var(--chart-lead)]",
    color: RATER_COLORS.program_team,
  },
};

function FormsTab({ periodId, questionCount }: { periodId: string; questionCount: number | null }) {
  return (
    <SectionCard
      as="h2"
      title="Formlar"
      description={
        questionCount === null
          ? "Soru sayısı okunamadı."
          : `Bu dönemin formunda ${questionCount} soru var.`
      }
      action={
        <Link
          href={`${periodDetailPath(periodId)}/sorular`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Soruları görüntüle
        </Link>
      }
    />
  );
}

function CompletionTab({
  period,
  assignments,
}: {
  period: PeriodDetailData["period"];
  assignments: Assignments;
}) {
  const people = completionByPerson(assignments);
  if (people.length === 0) {
    return (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title="Henüz atama yok"
        description="Atamalar oluşturulunca kişi başına tamamlanma burada görünür."
        action={
          <Link href={`${periodDetailPath(period.id)}/atamalar`} className={buttonVariants({ variant: "outline" })}>
            Atamalara git
          </Link>
        }
      />
    );
  }

  return (
    <SectionCard
      as="h2"
      title="Kişi başına tamamlanma"
      description="Formu dolduracak kişiler; eksiği olanlar önce."
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border-default)] text-left text-[var(--text-secondary)]">
              <th scope="col" className="py-2 pr-4 font-medium">Kişi</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Tamamlanan</th>
              <th scope="col" className="py-2 text-right font-medium">Eksik</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <tr key={person.raterId} className="border-b border-[var(--border-default)]">
                <th scope="row" className="py-2 pr-4 text-left font-normal">{person.name}</th>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {person.completed}/{person.assigned}
                </td>
                <td
                  className={cn(
                    "py-2 text-right tabular-nums",
                    person.missing > 0 && "font-semibold text-[var(--status-error-fg)]",
                  )}
                >
                  {person.missing}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
