import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/ui-kit/back-link";

import { Card, CardContent } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { redirectDirector } from "@/features/period/director-gate";
import { getFrameworkPicker } from "@/features/competency-framework/data";
import { FrameworkPicker } from "@/features/competency-framework/framework-picker";
import { QUESTION_SET_PATH, questionSetHref } from "@/features/inventory-questions/question-set";
import { periodDetailPath } from "@/features/period/period-detail";
import { findStartBlockers } from "@/features/period/start-period";
import { isInventorySource } from "@/features/period/schemas";
import { StartPeriodButton } from "@/features/period/start-period-button";
import { getStartPeriodInfo } from "@/features/period/start-period-data";
import { getQuestionPageData } from "@/features/period-question/data";
import type { QuestionView } from "@/features/period-question/load-questions";
import { QuestionForm } from "@/features/period-question/question-form";
import { QuestionList } from "@/features/period-question/question-list";
import { BankQuestionPicker } from "@/features/question-bank/bank-question-picker";
import { getBankPicker } from "@/features/question-bank/data";
import { QuestionOrderEditor } from "@/features/question-order/question-order-editor";
import { QuestionPreview } from "@/features/question-order/question-preview";
import { findStartProblems } from "@/features/question-order/start-readiness";
import { LinkButton } from "@/components/ui-kit/link-button";
import { PageHeader } from "@/components/ui-kit/page-header";

export const metadata: Metadata = {
  title: "Dönem Soruları",
};

export default function PeriodQuestionsPage({
  params,
}: {
  params: Promise<{ periodId: string }>;
}) {
  return (
    <div className="flex w-full max-w-4xl flex-col gap-6">
      {/* Params, session and database are read per request, so with
          cacheComponents the content streams in behind Suspense. */}
      <Suspense
        fallback={
          <p role="status" className="text-sm text-muted-foreground">
            Yükleniyor…
          </p>
        }
      >
        <PeriodQuestionsContent params={params} />
      </Suspense>
    </div>
  );
}

async function PeriodQuestionsContent({ params }: { params: Promise<{ periodId: string }> }) {
  await redirectDirector();
  const { periodId } = await params;
  const result = await getQuestionPageData(periodId);
  const backLink = (
    <BackLink href={periodDetailPath(periodId)}>Değerlendirmeye dön</BackLink>
  );

  if (!result.ok) {
    return (
      <>
        {backLink}
        <Card>
          <CardContent>
            <StatusMessage variant="error">{result.message}</StatusMessage>
          </CardContent>
        </Card>
      </>
    );
  }

  const { period, canEdit, isInventory, iterationId, competencies, questions } = result.data;
  // Inventory questions are defined once for the iteration (CU-z8r3fece71 AC7).
  const canAdd = canEdit && !isInventory;

  return (
    <>
      {backLink}
      <PageHeader title={`${period.title ?? "Değerlendirme Dönemi"} · Sorular`} />

      {isInventory && (
        <div className="flex flex-col items-start gap-2.5">
          <p className="text-sm text-muted-foreground">
            {canEdit && questions.length > 0
              ? "Bu dönemde elle eklenmiş sorular var. Envanter soruları iterasyon için tanımlanır; önce buradaki soruları kaldır."
              : "Bu dönemin soruları iterasyonun envanter sorularından gelir; buradan değiştirilemez."}
          </p>
          <LinkButton href={iterationId === null ? QUESTION_SET_PATH : questionSetHref(iterationId)} arrow>
            Envanter sorularına git
          </LinkButton>
        </div>
      )}

      {isInventory ? null : canAdd ? (
        competencies.length > 0 ? (
          <QuestionForm periodId={period.id} competencies={competencies} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Soru eklemek için önce yetkinlik tanımlanmalı.
          </p>
        )
      ) : (
        <p className="text-sm text-muted-foreground">
          Dönem taslak olmadığı için soru eklenemez, düzenlenemez ve kaldırılamaz.
        </p>
      )}

      {/* US 1.2.5: copy competency framework criteria into a draft period. */}
      {canAdd && (
        <Suspense
          fallback={
            <p role="status" className="text-sm text-muted-foreground">
              Yetkinlik çerçevesi yükleniyor…
            </p>
          }
        >
          <FrameworkPickerSection periodId={period.id} />
        </Suspense>
      )}

      {/* US 1.2.4 AC3: copy bank questions into a draft period. */}
      {canAdd && (
        <Suspense
          fallback={
            <p role="status" className="text-sm text-muted-foreground">
              Soru havuzu yükleniyor…
            </p>
          }
        >
          <BankPickerSection periodId={period.id} />
        </Suspense>
      )}

      <section className="flex flex-col gap-3">
        <h2>Dönemin soruları</h2>
        {/* US 1.2.8 AC1: the order can be changed only in a draft period. The
            key resets the editor after the saved order comes back. */}
        {canEdit && (
          <QuestionOrderEditor
            key={questions.map((question) => question.id).join()}
            periodId={period.id}
            questions={questions.map((question) => ({ id: question.id, body: question.body }))}
          />
        )}
        <QuestionList
          periodId={period.id}
          questions={questions}
          competencies={competencies}
          canEdit={canEdit}
        />
      </section>

      {/* US 1.2.8 AC2–AC4: the form as each relation will see it, and what
          blocks the start (only a draft period can still be started). */}
      <section className="flex flex-col gap-3">
        <h2>Form önizleme</h2>
        <QuestionPreview
          questions={questions}
          problems={period.status === "draft" ? findStartProblems(questions, { isInventory }) : []}
        />
        {/* US 1.4.1: start the period, under the preview that shows what the raters will see. */}
        <Suspense
          fallback={
            <p role="status" className="text-sm text-muted-foreground">
              Dönem başlatma bilgisi yükleniyor…
            </p>
          }
        >
          <StartPeriodSection periodId={period.id} status={period.status} questions={questions} />
        </Suspense>
      </section>
    </>
  );
}

async function StartPeriodSection({
  periodId,
  status,
  questions,
}: {
  periodId: string;
  status: "draft" | "active" | "closed";
  questions: QuestionView[];
}) {
  const result = await getStartPeriodInfo(periodId, status);
  if (!result.ok) {
    return (
      <StatusMessage variant="error">
        {result.message}
      </StatusMessage>
    );
  }
  // Only people with periods:update see the button.
  if (!result.data.canStart) return null;

  const isDraft = status === "draft";
  const blockers = isDraft
    ? findStartBlockers({
        source: result.data.source ?? undefined,
        status,
        questions,
        activeAssignmentCount: result.data.activeAssignmentCount ?? 0,
      })
    : [];
  return (
    <StartPeriodButton
      periodId={periodId}
      isDraft={isDraft}
      isInventory={isInventorySource(result.data.source ?? "")}
      blockers={blockers}
    />
  );
}

async function BankPickerSection({ periodId }: { periodId: string }) {
  const result = await getBankPicker(periodId);
  if (!result.ok) {
    return (
      <StatusMessage variant="error">
        {result.message}
      </StatusMessage>
    );
  }
  return <BankQuestionPicker periodId={periodId} picker={result.data} />;
}

async function FrameworkPickerSection({ periodId }: { periodId: string }) {
  const result = await getFrameworkPicker(periodId);
  if (!result.ok) {
    return (
      <StatusMessage variant="error">
        {result.message}
      </StatusMessage>
    );
  }
  return <FrameworkPicker periodId={periodId} picker={result.data} />;
}
