// Evaluation type page (/donemler/{periodId}/tur/<tur>, task 029, prototype
// "İlerleme anketi" screen): back link to the squad, type heading with the
// sprint and completion line, "Formu gör", underlined type tabs, then the
// type's content. Server component; no rater name is ever shown.
import Link from "next/link";
import { FileText, MessageSquare } from "lucide-react";
import { BackLink } from "@/components/ui-kit/back-link";
import { ROW_LINK_ROW, RowLink } from "@/components/ui-kit/row-link";

import { buttonVariants } from "@/components/ui/button";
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
import { BrowserTabs } from "@/components/ui-kit/browser-tabs";
import { PageHeader } from "@/components/ui-kit/page-header";
import { SectionCard } from "@/components/ui-kit/section-card";
import { LongText } from "@/components/ui-kit/long-text";
import { participantResultsHref } from "@/features/results/participant-focus";
import { cn } from "cn";

import {
  averagePercent,
  formatAverage,
  isTwoWayType,
  partnerCards,
  questionAverages,
  rateeRows,
  suggestionTexts,
  TYPE_PAGE_MESSAGES,
  typeDirectionHref,
  typeDirectionLabels,
  typeFormHref,
  typePageSubtitle,
  typePageTabs,
  type PartnerCard,
  type QuestionAverage,
  type TypeDirection,
} from "./evaluation-type-page";
import type { EvaluationTypePageData } from "./evaluation-type-page-data";
import { evaluationTypeHref, evaluationTypeOf, type EvaluationTypeKey } from "./evaluation-types";
import { periodDetailHeading, periodDetailPath } from "./period-detail";

const FOCUS_CLASS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]";

/** Card without a heading (same look as SectionCard). */
const PLAIN_CARD_CLASS =
  "rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)]";

export type EvaluationTypePageViewProps = EvaluationTypePageData & {
  typeKey: EvaluationTypeKey;
  direction: TypeDirection;
};

export function EvaluationTypePageView({
  period,
  assignments,
  questions,
  scores,
  comments,
  typeKey,
  direction,
}: EvaluationTypePageViewProps) {
  const tabs = typePageTabs(assignments);
  const type = evaluationTypeOf(typeKey);
  const current = tabs.find((tab) => tab.key === typeKey) ?? { completed: 0, assigned: 0 };
  const [forward, reverse] = type.raterTypes as readonly string[];

  return (
    <>
      <BackLink href={periodDetailPath(period.id)}>{periodDetailHeading(period)}</BackLink>
      <PageHeader
        title={type.label}
        description={<span className="tabular-nums">{typePageSubtitle(period, current)}</span>}
        actions={
          <Link href={typeFormHref(period)} className={cn(buttonVariants({ variant: "outline" }), "gap-2")}>
            <FileText aria-hidden="true" className="size-4" />
            Formu gör
          </Link>
        }
      />

      <BrowserTabs
        label="Değerlendirme türleri"
        current={typeKey}
        tabs={tabs.map((tab) => ({ key: tab.key, label: tab.label, href: evaluationTypeHref(period.id, tab.key), icon: tab.icon }))}
      >
        <div className="flex flex-col gap-6">

          {typeKey === "progress_survey" ? (
            <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
              <QuestionAveragesCard
                averages={questionAverages(questions, scores, forward)}
                hasResponses={scores.some((row) => row.raterType === forward)}
              />
              <SuggestionsCard texts={suggestionTexts(comments, forward)} />
            </div>
          ) : (
            <>
              {isTwoWayType(typeKey) && reverse !== undefined && (
                <DirectionSwitch periodId={period.id} typeKey={typeKey} current={direction} />
              )}
              {isTwoWayType(typeKey) && reverse !== undefined && direction === "den" ? (
                <PartnerCards cards={partnerCards(assignments, scores, questions, reverse)} />
              ) : (
                <RateeTable
                  periodId={period.id}
                  label={type.label}
                  rows={rateeRows(assignments, scores, forward)}
                  backHref={typeDirectionHref(period.id, typeKey, direction)}
                />
              )}
            </>
          )}
        </div>
      </BrowserTabs>
    </>
  );
}

function NoResponses() {
  return (
    <EmptyState
      icon={<MessageSquare aria-hidden="true" />}
      titleAs="h3"
      title={TYPE_PAGE_MESSAGES.noResponses}
      description="Yanıtlar gönderildikçe burada görünür."
    />
  );
}

function AverageBars({ items }: { items: readonly QuestionAverage[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {items.map((item) => (
        <li key={item.questionId} className="flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-3 text-sm">
            <LongText text={item.body} lines={2} />
            <span className="shrink-0 font-semibold tabular-nums">{formatAverage(item.average)}</span>
          </div>
          <div aria-hidden="true" className="h-3 rounded-[4px] bg-[var(--bg-muted)]">
            <div
              className="h-full rounded-[4px] bg-[var(--chart-single)]"
              style={{ width: `${averagePercent(item.average)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function QuestionAveragesCard({
  averages,
  hasResponses,
}: {
  averages: readonly QuestionAverage[];
  hasResponses: boolean;
}) {
  return (
    <SectionCard as="h2" title="Soru ortalamaları">
      {hasResponses && averages.length > 0 ? <AverageBars items={averages} /> : <NoResponses />}
    </SectionCard>
  );
}

function SuggestionsCard({ texts }: { texts: readonly string[] }) {
  return (
    <SectionCard as="h2" title="Öneriler">
      {texts.length === 0 ? (
        <NoResponses />
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--border-default)] text-sm">
          {texts.map((text, index) => (
            <li key={`${index}-${text}`} className="py-3 first:pt-0 last:pb-0">
              {text}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function DirectionSwitch({
  periodId,
  typeKey,
  current,
}: {
  periodId: string;
  typeKey: EvaluationTypeKey;
  current: TypeDirection;
}) {
  const labels = typeDirectionLabels(typeKey);
  return (
    <nav aria-label="Değerlendirme yönü">
      <ul className="inline-flex gap-1 rounded-[4px] bg-[var(--bg-muted)] p-1">
        {(["hak", "den"] as const).map((direction) => {
          const active = direction === current;
          return (
            <li key={direction}>
              <Link
                href={typeDirectionHref(periodId, typeKey, direction)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-8 items-center rounded-[4px] px-3 text-sm font-semibold text-[var(--text-primary)] after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2",
                  FOCUS_CLASS,
                  active && "bg-[var(--bg-surface)]",
                )}
              >
                {labels[direction]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function RateeTable({
  periodId,
  label,
  rows,
  backHref,
}: {
  periodId: string;
  label: string;
  rows: ReturnType<typeof rateeRows>;
  /** This page; the participant's results page links back to it. */
  backHref: string;
}) {
  return (
    <div className={PLAIN_CARD_CLASS}>
      {rows.length === 0 ? (
        <NoResponses />
      ) : (
        <Table>
          <TableCaption className="sr-only">{label} değerlendirmesinin katılımcı bazında yanıtları</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Değerlendirilen</TableHead>
              <TableHead>Yanıt</TableHead>
              <TableHead className="text-right">Ortalama</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              // Efe (23 Ara): the whole row opens the participant's answers; no "Görüntüle" button.
              <TableRow key={row.rateeId} className={ROW_LINK_ROW}>
                <TableCell>
                  <div className="flex flex-col">
                    <RowLink
                      href={participantResultsHref(periodDetailPath(periodId), row.rateeId, backHref)}
                      aria-label={`${row.name}: yanıtlar`}
                      className="font-semibold"
                    >
                      {row.name}
                    </RowLink>
                    <span className="text-sm text-[var(--text-secondary)]">Katılımcı</span>
                  </div>
                </TableCell>
                <TableCell className="tabular-nums">{row.responseLabel}</TableCell>
                <TableCell className="text-right tabular-nums">
                  <div className="flex flex-col items-end">
                    <span className="font-semibold">{formatAverage(row.average)}</span>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function PartnerCards({ cards }: { cards: readonly PartnerCard[] }) {
  if (cards.length === 0) {
    return (
      <div className={PLAIN_CARD_CLASS}>
        <NoResponses />
      </div>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {cards.map((card) => (
        <SectionCard
          key={card.partnerId}
          as="h2"
          title={card.name}
          description={
            <span className="tabular-nums">
              {card.answered} / {card.total} katılımcı yanıtladı
            </span>
          }
        >
          {card.criteria.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">{TYPE_PAGE_MESSAGES.noResponses}</p>
          ) : (
            <AverageBars items={card.criteria} />
          )}
        </SectionCard>
      ))}
    </div>
  );
}
