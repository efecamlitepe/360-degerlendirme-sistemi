"use client";

// "Havuzdan soru ekle" on the period questions page (US 1.2.4 AC3, T1.2.4-02).
// Lists bank questions that are not archived; the selected ones are copied to
// the draft period. The Server Action refreshes the page, so added questions
// show up in the period list and are marked "Eklendi" here.
import { useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { LongText } from "@/components/ui-kit/long-text";

import { addBankQuestionsToPeriodAction } from "./actions";
import type { BankPicker } from "./add-to-period";
import { QUESTION_BANK_PATH } from "./schemas";
import { LinkButton } from "@/components/ui-kit/link-button";
import { selectClassName } from "@/features/period/form-styles";

type Feedback = { type: "added"; count: number } | { type: "error"; message: string };

export function BankQuestionPicker({ periodId, picker }: { periodId: string; picker: BankPicker }) {
  const [competencyId, setCompetencyId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isPending, startTransition] = useTransition();

  const visible = picker.questions.filter(
    (question) => competencyId === "" || question.competencyId === competencyId,
  );

  function toggle(id: string, checked: boolean) {
    setFeedback(null);
    setSelected((current) => (checked ? [...current, id] : current.filter((item) => item !== id)));
  }

  function add() {
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await addBankQuestionsToPeriodAction({ periodId, bankQuestionIds: selected });
        if (result.ok) {
          setSelected([]);
          setFeedback({ type: "added", count: result.data.addedCount });
        } else {
          setFeedback({ type: "error", message: result.message });
        }
      } catch {
        setFeedback({ type: "error", message: "Sorular döneme eklenemedi. Lütfen tekrar deneyin." });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Havuzdan soru ekle</CardTitle>
        <CardDescription>
          Seçilen sorular döneme kopya olarak eklenir. Dönemde yapılan değişiklik havuzdaki soruyu
          değiştirmez. Arşivlenen sorular burada görünmez.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {picker.questions.length === 0 ? (
          <div className="flex flex-col items-start gap-2.5">
            <p className="text-sm text-muted-foreground">Havuzda eklenebilecek soru yok.</p>
            <LinkButton href={QUESTION_BANK_PATH} arrow>
              Soru havuzuna git
            </LinkButton>
          </div>
        ) : (
          <>
            {picker.competencies.length > 1 && (
              <Field className="sm:w-64">
                <FieldLabel htmlFor="picker-competency">Yetkinlik</FieldLabel>
                <select
                  id="picker-competency"
                  value={competencyId}
                  onChange={(event) => setCompetencyId(event.target.value)}
                  className={selectClassName}
                >
                  <option value="">Tümü</option>
                  {picker.competencies.map((competency) => (
                    <option key={competency.id} value={competency.id}>
                      {competency.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Eklenecek sorular</legend>
              {visible.map((question) => {
                const disabled = question.isAdded || question.hasInactiveCompetency;
                const id = `bank-question-${question.id}`;
                return (
                  <div
                    key={question.id}
                    className="flex items-start gap-3 rounded-md border border-[var(--border-card)] p-3"
                  >
                    <input
                      id={id}
                      type="checkbox"
                      className="mt-1 size-4 accent-[var(--accent-default)]"
                      disabled={disabled || isPending}
                      checked={selected.includes(question.id)}
                      onChange={(event) => toggle(question.id, event.target.checked)}
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                      <LongText htmlFor={id} text={question.body} />
                      <label htmlFor={id} className="flex flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                        <Badge>{question.questionTypeLabel}</Badge>
                        <span>{question.competencyName}</span>
                        <span>· {question.relationLabels.join(", ")}</span>
                      </span>
                      {question.isAdded && <span className="text-muted-foreground">Eklendi</span>}
                      {!question.isAdded && question.hasInactiveCompetency && (
                        <span className="text-muted-foreground">
                          Yetkinliği kullanılmıyor; önce havuzda değiştirin.
                        </span>
                      )}
                      </label>
                    </div>
                  </div>
                );
              })}
            </fieldset>
          </>
        )}
      </CardContent>

      {picker.questions.length > 0 && (
        <CardFooter className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {feedback?.type === "added" && (
            <StatusMessage variant="success" className="sm:mr-auto">
              {feedback.count} soru döneme eklendi.
            </StatusMessage>
          )}
          {feedback?.type === "error" && (
            <StatusMessage variant="error" className="sm:mr-auto">
              {feedback.message}
            </StatusMessage>
          )}
          <Button
            type="button"
            disabled={selected.length === 0}
            loading={isPending}
            loadingText="Ekleniyor…"
            onClick={add}
          >
            Seçilenleri döneme ekle{selected.length > 0 ? ` (${selected.length})` : ""}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
