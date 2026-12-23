// The bank list with its filters (US 1.2.4 AC2). Only active questions (Efe, 21 Ara: no archive view).
import { Plus, Upload } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { PageHeader } from "@/components/ui-kit/page-header";
import { Pie } from "@/components/ui-kit/pie";

import { QuestionBankTable } from "./question-bank-table";
import type { QuestionBankPage } from "./question-bank";
import { isFiltered, NEW_BANK_QUESTION_PATH } from "./schemas";
import {
  buildCompetencyColorMap,
  buildCompetencyDistribution,
  buildQuestionTypeDistribution,
  type QuestionBankStats,
  separateShownColors,
} from "./summary";

export function QuestionBankList({
  page,
  stats = null,
  canImport = false,
  canCreate = false,
  canDelete = false,
  competenciesAction = null,
  tabs = null,
}: {
  page: QuestionBankPage;
  stats?: QuestionBankStats | null;
  canImport?: boolean;
  /** Shows "+ Yeni soru"; the new question page and its action check access themselves. */
  canCreate?: boolean;
  /** Shows "Sil" on the questions; the delete action checks access itself. */
  canDelete?: boolean;
  /** "Yetkinlikler" dialog button rendered at the top-right next to import/create. */
  competenciesAction?: React.ReactNode;
  /** "Değerlendirme soruları | Envanter soruları" tabs, under the page header. */
  tabs?: React.ReactNode;
}) {
  const { filter, competencies, questions } = page;

  // null: usage could not be read, so it is shown as "—" (not 0).
  const usageByQuestionId = stats?.usageByQuestionId ?? null;

  const competencyColors = separateShownColors(
    buildCompetencyColorMap(competencies, questions),
    buildCompetencyDistribution(questions).map((item) => item.name),
  );
  const competencyDist = buildCompetencyDistribution(questions, competencyColors);
  const typeDist = buildQuestionTypeDistribution(questions);
  // The charts follow the filters of the table, so their subtitle says so (Efe, 23 Ara).
  const scopeText = isFiltered(filter)
    ? `Süzülen sorular · ${questions.length}${stats ? `/${stats.activeCount}` : ""}`
    : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Soru havuzu"
        // Efe (23 Ara): no description; without it the buttons start at the left (PageHeader).
        actions={
          <>
            {competenciesAction}
            {canImport && (
              <Link href="/sorular/yukle" className={buttonVariants({ variant: "outline" })}>
                <Upload aria-hidden="true" className="size-4" />
                Toplu soru yükle
              </Link>
            )}
            {canCreate && (
              <Link href={NEW_BANK_QUESTION_PATH} className={buttonVariants()}>
                <Plus aria-hidden="true" className="size-4" />
                Yeni soru
              </Link>
            )}
          </>
        }
      />

      {tabs}

      {questions.length > 0 && (
        // Efe (21 Ara): the "Dikkat · Havuz dengesi önerileri" card was removed; the two cards share the row.
        <div data-bank-summary="" className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Card 1: total questions with the competency pie (Efe, 23 Ara; it was a ring): larger slices reach
              further out, the total and the legend are next to it (narrow screens: pie on top). Same header
              and padding as "Soru türleri": Card already pads the top, so the content adds none (pt-0). */}
          <Card>
            <CardContent data-bank-summary-card="" className="flex flex-1 flex-col gap-2 px-5 pt-0 pb-5">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">Toplam soru</h2>
                <p className="text-xs text-[var(--text-secondary)]">{scopeText ?? "Havuzdaki aktif sorular, yetkinliğe göre"}</p>
              </div>
              <div
                data-bank-competency-chart=""
                className="flex flex-1 flex-col items-center justify-center gap-5 sm:flex-row sm:gap-6"
              >
                <Pie
                  segments={competencyDist.map((c) => ({ label: c.name, value: c.count, color: c.colorVar }))}
                  label="Yetkinlik dağılımı"
                  unit="soru"
                  className="max-w-60 shrink-0"
                />
                <div className="flex w-full max-w-60 min-w-0 flex-col gap-3">
                  <p className="flex items-baseline gap-2">
                    <span className="font-heading text-display leading-none font-semibold text-[var(--text-primary)] tabular-nums">
                      {questions.length}
                    </span>
                    <span className="text-sm text-[var(--text-secondary)]">soru</span>
                  </p>
                  <ul aria-label="Yetkinlik dağılımı" className="flex max-h-52 flex-col gap-2 overflow-y-auto">
                    {competencyDist.map((item) => (
                      <li key={item.name} className="flex items-start gap-2 text-xs">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 size-2.5 shrink-0 rounded-[2px]"
                          style={{ backgroundColor: item.colorVar }}
                        />
                        <span className="min-w-0 flex-1 break-words text-[var(--text-primary)]">{item.name}</span>
                        <span className="font-semibold text-[var(--text-primary)] tabular-nums">{item.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Question types (always 3 core bars) */}
          <Card>
            <CardContent data-bank-summary-card="" className="flex flex-col gap-3 px-5 pt-0 pb-5">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">Soru türleri</h2>
                <p className="text-xs text-[var(--text-secondary)]">{scopeText ?? "Havuzdaki aktif soruların türü"}</p>
              </div>
              <div className="flex flex-col gap-3.5">
                {typeDist.map((item) => (
                  <div key={item.type} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">{item.label}</span>
                      <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                        {item.count}
                      </span>
                    </div>
                    <MeterBar percent={item.percent} color={item.colorVar} size="lg" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <QuestionBankTable
        filter={filter}
        competencies={competencies}
        questions={questions}
        competencyColors={competencyColors}
        usageByQuestionId={usageByQuestionId}
        totalCount={stats?.activeCount ?? null}
        canDelete={canDelete}
      />
    </div>
  );
}
