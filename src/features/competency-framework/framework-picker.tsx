"use client";

// "Yetkinlik çerçevesinden ekle" on the period questions page (US 1.2.5, T1.2.5-01).
// Lists the framework's competencies and their criteria (AC1); the selected
// criteria are copied to the draft period through the same Server Action as
// the bank picker, which also enforces AC3 and AC5 on the server.
import { useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { LongText } from "@/components/ui-kit/long-text";
import { addBankQuestionsToPeriodAction } from "@/features/question-bank/actions";

import type { FrameworkCriterion, FrameworkPicker as FrameworkPickerData } from "./framework";

type Feedback = { type: "added"; count: number } | { type: "error"; message: string };

export function FrameworkPicker({ periodId, picker }: { periodId: string; picker: FrameworkPickerData }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isPending, startTransition] = useTransition();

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
        setFeedback({ type: "error", message: "Ölçütler döneme eklenemedi. Lütfen tekrar deneyin." });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Yetkinlik çerçevesinden ekle</CardTitle>
        <CardDescription>
          Seçilen ölçütler türü ve puanlarıyla döneme kopya olarak eklenir. Dönem başladıktan sonra
          çerçevede yapılan değişiklik bu dönemi etkilemez. Davranış tanımları şimdilik yalnızca
          burada gösterilir, döneme eklenmez.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {picker.competencies.length === 0 ? (
          <p className="text-sm text-muted-foreground">Yetkinlik çerçevesinde eklenebilecek ölçüt yok.</p>
        ) : (
          picker.competencies.map((competency) => (
            <fieldset key={competency.id} className="flex flex-col gap-2">
              <legend className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-medium">{competency.name}</span>
                <Badge variant="info">{competency.typeLabel}</Badge>
              </legend>
              {competency.criteria.map((criterion) => (
                <CriterionRow
                  key={criterion.id}
                  criterion={criterion}
                  checked={selected.includes(criterion.id)}
                  disabled={isPending}
                  onToggle={toggle}
                />
              ))}
            </fieldset>
          ))
        )}
      </CardContent>

      {picker.competencies.length > 0 && (
        <CardFooter className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {feedback?.type === "added" && (
            <StatusMessage variant="success" className="sm:mr-auto">
              {feedback.count} ölçüt döneme eklendi.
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
            Seçilen ölçütleri döneme ekle{selected.length > 0 ? ` (${selected.length})` : ""}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

function CriterionRow({
  criterion,
  checked,
  disabled,
  onToggle,
}: {
  criterion: FrameworkCriterion;
  checked: boolean;
  disabled: boolean;
  onToggle: (id: string, checked: boolean) => void;
}) {
  const id = `framework-criterion-${criterion.id}`;
  const blocked = criterion.isAdded || criterion.problem !== null;

  return (
    <div className="flex items-start gap-3 rounded-md border border-[var(--border-card)] p-3">
      <input
        id={id}
        type="checkbox"
        className="mt-1 size-4 accent-[var(--accent-default)]"
        disabled={blocked || disabled}
        checked={checked}
        onChange={(event) => onToggle(criterion.id, event.target.checked)}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <LongText htmlFor={id} text={criterion.body} />
        <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <Badge>{criterion.questionTypeLabel}</Badge>
          {criterion.relationLabels.length > 0 && <span>{criterion.relationLabels.join(", ")}</span>}
        </span>

        {criterion.behaviorLevels.length > 0 && (
          <ol className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
            {criterion.behaviorLevels.map((level) => (
              <li key={level.score}>
                <span className="font-medium">{level.score}</span> – {level.label}
              </li>
            ))}
          </ol>
        )}

        {criterion.isAdded && <span className="text-muted-foreground">Eklendi</span>}
        {!criterion.isAdded && criterion.problem && (
          <span className="text-muted-foreground">{criterion.problem}</span>
        )}
      </div>
    </div>
  );
}
