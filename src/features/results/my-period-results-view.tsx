// Server Component for a participant's published period results ("/sonuclarim/[periodId]", US 3.2.2).
// Pure presentation: all threshold masking, identity stripping, and comment shuffling happen on the server
// inside load-my-results.ts and rater-identity.ts.
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PERIOD_STATUS_META } from "@/lib/status-labels";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import { formatScore, RELATIONS } from "./calculate-results";
import type {
  MyCompetencyResultView,
  MyPeriodResultView,
  MyRelationCell,
} from "./load-my-results";
import { RELATION_LABELS } from "./load-results";

export function MyPeriodResultsView({ data }: { data: MyPeriodResultView }) {
  const publishedBadge = PERIOD_STATUS_META.published;

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div>
          <Link
            href="/sonuclarim"
            className="inline-flex items-center text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            ← Sonuçlarıma dön
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{data.period.title} · Sonuçlarım</h1>
          <Badge variant={publishedBadge.variant}>{publishedBadge.label}</Badge>
        </div>

        {/* design-rules.md Section 1.5 & Section 6: anonymity rule must remain visible. */}
        <p className="rounded-[var(--radius-card)] border-l-[3px] border-[var(--accent-default)] bg-[var(--accent-subtle)] px-4 py-3 text-sm text-[var(--text-primary)]">
          <span className="font-semibold text-[var(--status-info-fg)]" aria-hidden="true">
            ⓘ{" "}
          </span>
          Akran değerlendirmeleri kimlik gizlenerek tek ortalama olarak paylaşılır; en az 3
          değerlendirici olmadan akran puanı ve yorumları gösterilmez.
        </p>
      </div>

      {data.competencies.length === 0 ? (
        <EmptyState
          title="Sonuç bulunamadı"
          description={SYSTEM_MESSAGES.noEvaluation}
        />
      ) : (
        <>
          <section aria-labelledby="competency-scores-heading" className="flex flex-col gap-3">
            <h2 id="competency-scores-heading" className="text-lg font-semibold">
              Yetkinlik puanları
            </h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Yetkinlik</TableHead>
                  {RELATIONS.map((relation) => (
                    <TableHead key={relation}>{RELATION_LABELS[relation]} (1–5)</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.competencies.map((competency) => (
                  <TableRow key={competency.id} className="h-auto align-top">
                    <TableCell className="font-medium">{competency.name}</TableCell>
                    {competency.relations.map((cell) => (
                      <TableCell key={cell.relation}>
                        <MyRelationScoreCell cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <MyCommentsSection competencies={data.competencies} />
        </>
      )}
    </div>
  );
}

function MyRelationScoreCell({ cell }: { cell: MyRelationCell }) {
  if (cell.status === "insufficient_responses") {
    return (
      <span className="text-sm text-[var(--text-secondary)]">
        {SYSTEM_MESSAGES.insufficientResponses}
      </span>
    );
  }

  if (cell.status === "no_evaluation" || cell.score === null) {
    return (
      <span className="text-sm text-[var(--text-secondary)]">
        {SYSTEM_MESSAGES.noEvaluation}
      </span>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold tabular-nums">{formatScore(cell.score)}</span>
        {cell.levelLabel ? <Badge variant="neutral">{cell.levelLabel}</Badge> : null}
      </div>
      {cell.raterCount !== null ? (
        <span className="text-xs text-[var(--text-secondary)] tabular-nums">
          {cell.raterCount} değerlendirici
        </span>
      ) : null}
      {cell.raters.length > 0 ? (
        <ul className="text-xs text-[var(--text-primary)]">
          {cell.raters.map((rater, index) => (
            <li key={`${rater.raterName}-${index}`} className="tabular-nums">
              {rater.raterName}: {rater.score === null ? "—" : formatScore(rater.score)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function MyCommentsSection({
  competencies,
}: {
  competencies: readonly MyCompetencyResultView[];
}) {
  const withComments = competencies.filter((c) => c.comments.length > 0);
  if (withComments.length === 0) return null;

  return (
    <section aria-labelledby="my-comments-heading" className="flex flex-col gap-4">
      <h2 id="my-comments-heading" className="text-lg font-semibold">
        Açık uçlu cevaplar ve yorumlar
      </h2>
      {withComments.map((competency) => (
        <div key={competency.id} className="flex flex-col gap-2">
          <h3 className="text-base font-semibold">{competency.name}</h3>
          {competency.comments.map((group, groupIndex) => (
            <div
              key={`${group.relation}-${group.raterName ?? ""}-${groupIndex}`}
              className="flex flex-col gap-1 text-sm"
            >
              <p className="font-medium text-[var(--text-secondary)]">
                {RELATION_LABELS[group.relation]}
                {group.raterName ? ` · ${group.raterName}` : null}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-base text-[var(--text-primary)]">
                {group.texts.map((text, textIndex) => (
                  <li key={textIndex}>{text}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
