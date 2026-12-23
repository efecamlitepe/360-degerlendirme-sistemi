// Assignment list for a period (US 1.3.1 AC7).
// Server Component: relation filter uses plain links so it works without JS
// and stays bookmarkable. Only the generate button is a Client Component.

import { ClipboardList } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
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
import { ALL_RATER_TYPE_LABELS, RATER_TYPE_LABELS, RATER_TYPES, type RaterType } from "@/lib/rater-types";
import { ASSIGNMENT_STATUS_META, getPeriodStatusMeta } from "@/lib/status-labels";
import { BackLink } from "@/components/ui-kit/back-link";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import { AddAssignmentForm } from "./add-assignment-form";
import { formatFormDuration } from "./form-duration";
import { GenerateAssignmentsButton } from "./generate-assignments-button";
import type {
  PeriodAssignmentItem,
  PeriodAssignmentsPageData,
} from "./load-period-assignments";
import { PERIOD_LIST_PATH } from "./period-list-filters";
import { RemoveAssignmentButton } from "./remove-assignment-button";
import { ReopenAssignmentButton } from "./reopen-assignment-button";
import { PERIOD_RELATION_GROUP_LABELS } from "./schemas";

export function PeriodAssignmentList({
  period,
  canGenerate,
  canAdd,
  canRemove,
  people,
  programTeamPeople,
  assignmentSettings,
  smallTeamPeerWarning,
  selectedRelation,
  totalCount,
  countsByRelation,
  assignments,
}: PeriodAssignmentsPageData) {
  const periodStatusMeta = getPeriodStatusMeta(period.displayStatus);
  const basePath = `${PERIOD_LIST_PATH}/${period.id}/atamalar`;
  const isActivePeriod = period.displayStatus === "active";
  const isClosedOrLater =
    period.displayStatus !== "draft" && period.displayStatus !== "active";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <BackLink href={PERIOD_LIST_PATH}>Dönemlere dön</BackLink>
          <div className="flex flex-wrap items-center gap-3">
            <h1>{period.title} · Atamalar</h1>
            <Badge variant={periodStatusMeta.variant} className={periodStatusMeta.className}>
              {periodStatusMeta.label}
            </Badge>
          </div>
          {isActivePeriod && (
            <p className="text-sm text-muted-foreground">
              Açık dönemde yeni atama eklenemez; yalnızca mevcut atamalar kaldırılabilir.
            </p>
          )}
          {isClosedOrLater && (
            <p className="text-sm text-muted-foreground">
              Dönem kapandığı için atamalar değiştirilemez.
            </p>
          )}
        </div>

        {canGenerate && <GenerateAssignmentsButton periodId={period.id} />}
      </div>

      {assignmentSettings && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-foreground">
              <span className="font-medium">Açık ilişkiler:</span>{" "}
              {assignmentSettings.relationGroups.length > 0
                ? assignmentSettings.relationGroups
                    .map((group) => PERIOD_RELATION_GROUP_LABELS[group])
                    .join(", ")
                : "Seçili ilişki yok"}
              {assignmentSettings.relationGroups.includes("peer") && (
                <>
                  {" · "}
                  <span className="font-medium">Akran sayısı:</span>{" "}
                  <span className="tabular-nums">{assignmentSettings.peerCount}</span>
                </>
              )}
            </p>
            {assignmentSettings.isLocked && (
              <p className="text-xs text-muted-foreground">
                Dönem açıldığı için atama ayarları kilitlidir.
              </p>
            )}
          </div>
          {assignmentSettings.editHref && (
            <Link
              href={assignmentSettings.editHref}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Ayarları düzenle
            </Link>
          )}
        </div>
      )}

      {smallTeamPeerWarning && (
        <StatusMessage variant="warning" appearance="box">
          {smallTeamPeerWarning}
        </StatusMessage>
      )}

      {canAdd && (
        <AddAssignmentForm
          periodId={period.id}
          people={people}
          programTeamPeople={programTeamPeople}
        />
      )}

      <RelationFilterBar
        basePath={basePath}
        selectedRelation={selectedRelation}
        totalCount={totalCount}
        countsByRelation={countsByRelation}
      />

      {totalCount === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={SYSTEM_MESSAGES.noAssignments}
          description={
            canGenerate
              ? "Henüz atama oluşturulmadı. Dönem ayarlarına göre atamaları oluşturmak için yukarıdaki düğmeyi kullan."
              : "Bu dönem için kayıtlı atama bulunmuyor."
          }
        />
      ) : assignments.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={SYSTEM_MESSAGES.noAssignments}
          description="Seçilen ilişki için atama bulunamadı."
          action={
            <Link
              href={basePath}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Filtreyi temizle
            </Link>
          }
        />
      ) : (
        <AssignmentsTable
          periodId={period.id}
          assignments={assignments}
          canRemove={canRemove}
          isActivePeriod={isActivePeriod}
          canReopen={period.status === "active"}
        />
      )}
    </div>
  );
}

type RelationFilterBarProps = {
  basePath: string;
  selectedRelation: RaterType | null;
  totalCount: number;
  countsByRelation: Record<RaterType, number>;
};

function RelationFilterBar({
  basePath,
  selectedRelation,
  totalCount,
  countsByRelation,
}: RelationFilterBarProps) {
  return (
    <nav aria-label="İlişkiye göre süz" className="flex flex-wrap gap-2">
      <Link
        scroll={false}
        href={basePath}
        aria-current={selectedRelation === null ? "page" : undefined}
        className={buttonVariants({
          variant: selectedRelation === null ? "secondary" : "ghost",
          size: "sm",
        })}
      >
        Tümü ({totalCount})
      </Link>
      {RATER_TYPES.map((type) => {
        const isSelected = selectedRelation === type;
        return (
          <Link
            scroll={false}
            key={type}
            href={`${basePath}?iliski=${type}`}
            aria-current={isSelected ? "page" : undefined}
            className={buttonVariants({
              variant: isSelected ? "secondary" : "ghost",
              size: "sm",
            })}
          >
            {RATER_TYPE_LABELS[type]} ({countsByRelation[type]})
          </Link>
        );
      })}
    </nav>
  );
}

function AssignmentsTable({
  periodId,
  assignments,
  canRemove,
  isActivePeriod,
  canReopen,
}: {
  periodId: string;
  assignments: readonly PeriodAssignmentItem[];
  canRemove: boolean;
  isActivePeriod: boolean;
  /** True when the period is active (T1.5.1-03); the server checks again. */
  canReopen: boolean;
}) {
  return (
    <Table>
      <TableCaption className="sr-only">Dönem atamaları</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Değerlendiren</TableHead>
          <TableHead scope="col">Değerlendirilen</TableHead>
          <TableHead scope="col">İlişki</TableHead>
          <TableHead scope="col">Durum</TableHead>
          <TableHead scope="col">Süre</TableHead>
          <TableHead scope="col">İşlem</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {assignments.map((assignment) => {
          const statusMeta = ASSIGNMENT_STATUS_META[assignment.displayStatus];
          const summary = `${assignment.raterName} → ${assignment.rateeName} (${ALL_RATER_TYPE_LABELS[assignment.raterType]})`;
          const showReopen = canReopen && assignment.status === "completed";
          return (
            <TableRow key={assignment.id}>
              <TableCell>{assignment.raterName}</TableCell>
              <TableCell>{assignment.rateeName}</TableCell>
              <TableCell>{ALL_RATER_TYPE_LABELS[assignment.raterType]}</TableCell>
              <TableCell>
                <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
              </TableCell>
              <TableCell>{formatFormDuration(assignment.durationMs)}</TableCell>
              <TableCell>
                {showReopen || canRemove ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {showReopen && (
                      <ReopenAssignmentButton
                        assignmentId={assignment.id}
                        raterName={assignment.raterName}
                      />
                    )}
                    {canRemove && (
                      <RemoveAssignmentButton
                        periodId={periodId}
                        assignmentId={assignment.id}
                        summary={summary}
                        isActivePeriod={isActivePeriod}
                      />
                    )}
                  </div>
                ) : (
                  <span className="sr-only">İşlem yok</span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
