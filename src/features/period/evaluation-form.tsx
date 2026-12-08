"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle } from "lucide-react";
import { Controller, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";

import {
  AUTOSAVE_STATUS_LABELS,
  createAutosaver,
  type Autosaver,
  type AutosaveStatus,
} from "./evaluation-autosave";
import { MAX_SAVE_DURATION_MS } from "./evaluation-answer-save";
import { buildAnswersSchema } from "./evaluation-answer-schemas";
import type { EvaluationQuestion, FormAnswer, FormAnswers } from "./evaluation-form-types";
import { isPeriodClosedFailure, PERIOD_CLOSED_MESSAGE } from "./evaluation-period-closed";
import { QuestionField } from "./evaluation-question-field";
import { EvaluationSubmitDialog } from "./evaluation-submit-dialog";
import { EvaluationSubmitted } from "./evaluation-submitted";
import { createQuestionTimer, type QuestionTimer } from "./question-timer";

/** Saves one answer with the time spent on the question since its last save (US 3.1.8). */
export type SaveAnswerWithDuration = (
  questionId: string,
  answer: FormAnswer | undefined,
  durationMs: number,
) => Promise<void> | void;

type EvaluationFormProps = {
  questions: EvaluationQuestion[];
  /** Saved answers to start from (e.g. when the form is opened again). */
  initialAnswers?: FormAnswers;
  /**
   * Called a short time after an answer changes, with the time spent on that
   * question since its last save. The form does not write to the database.
   */
  onAutosave: SaveAnswerWithDuration;
  /** Called with valid answers when the form is sent. */
  onSubmit: (answers: FormAnswers) => Promise<ActionResult | void> | ActionResult | void;
  /** When true, fields cannot be edited and submit/autosave are disabled. */
  readOnly?: boolean;
};

/** Shows the questions in `position` order and validates them with Zod. */
export function EvaluationForm({
  questions,
  initialAnswers,
  onAutosave,
  onSubmit,
  readOnly = false,
}: EvaluationFormProps) {
  const sortedQuestions = useMemo(
    () => [...questions].sort((a, b) => a.position - b.position),
    [questions],
  );
  const schema = useMemo(() => buildAnswersSchema(sortedQuestions), [sortedQuestions]);

  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm<FormAnswers>({
    resolver: zodResolver(schema),
    defaultValues: initialAnswers ?? {},
  });

  // Keep the latest callback without re-creating the autosaver.
  const onAutosaveRef = useRef(onAutosave);
  useEffect(() => {
    onAutosaveRef.current = onAutosave;
  }, [onAutosave]);

  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>("idle");
  const autosaverRef = useRef<Autosaver | null>(null);
  // US 1.4.4 AC1: the server said the period ended while the form was open.
  // From then on nothing can be changed or sent; "Dönem kapandı." is shown.
  const [periodClosed, setPeriodClosed] = useState(false);
  const periodClosedRef = useRef(false);
  // Time spent per question (US 3.1.8). A question counts while it is the
  // active one (focused or clicked) and the tab is visible.
  const timerRef = useRef<QuestionTimer | null>(null);
  useEffect(() => {
    if (readOnly) return;
    const timer = createQuestionTimer();
    timerRef.current = timer;

    const autosaver = createAutosaver({
      async save(questionId, answer) {
        // The server refuses more than 24 hours per save. Send at most that;
        // the rest is dropped, otherwise this question could never be saved.
        const durationMs = Math.min(timer.takeElapsed(questionId), MAX_SAVE_DURATION_MS);
        try {
          await onAutosaveRef.current(questionId, answer, durationMs);
        } catch (error) {
          // Not saved: keep the time for the next save of this question.
          timer.giveBack(questionId, durationMs);
          if (isPeriodClosedFailure(error)) {
            periodClosedRef.current = true;
            setPeriodClosed(true);
          }
          throw error;
        }
      },
      onStatusChange: setAutosaveStatus,
    });
    autosaverRef.current = autosaver;

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") timer.pause();
      else timer.resume();
    }
    if (document.visibilityState === "hidden") timer.pause();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      autosaver.cancel();
      autosaverRef.current = null;
      timerRef.current = null;
    };
  }, [readOnly]);

  /** Starts counting again after a failed submit, if the tab is visible. */
  function resumeTimerAfterFailedSubmit() {
    if (document.visibilityState === "visible") timerRef.current?.resume();
  }

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAnswers, setPendingAnswers] = useState<FormAnswers | null>(null);
  const [isConfirmSubmitting, setIsConfirmSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function openConfirmDialog(answers: FormAnswers) {
    if (readOnly) return;
    setSubmitError(null);
    setPendingAnswers(answers);
    setConfirmOpen(true);
  }

  async function confirmSubmit() {
    if (readOnly || !pendingAnswers || isConfirmSubmitting) return;
    setIsConfirmSubmitting(true);
    setSubmitError(null);
    // Sending the form ends the time of the active question (AC2); flush then
    // sends the time gathered with the waiting answers.
    timerRef.current?.pause();
    try {
      await autosaverRef.current?.flush();
      if (autosaverRef.current?.getStatus() === "error") {
        resumeTimerAfterFailedSubmit();
        setConfirmOpen(false);
        setSubmitError(
          periodClosedRef.current
            ? PERIOD_CLOSED_MESSAGE
            : "Bazı cevapların kaydedilemedi. Göndermeden önce tekrar dene.",
        );
        return;
      }
      const result = await onSubmit(pendingAnswers);
      if (result && !result.ok) {
        resumeTimerAfterFailedSubmit();
        setConfirmOpen(false);
        if (result.message === PERIOD_CLOSED_MESSAGE) {
          periodClosedRef.current = true;
          setPeriodClosed(true);
        }
        setSubmitError(result.message);
        if (result.fieldErrors) {
          for (const [questionId, messages] of Object.entries(result.fieldErrors)) {
            const message = messages[0];
            if (message) {
              setError(questionId, { message });
            }
          }
        }
        return;
      }
      setConfirmOpen(false);
      setSubmitted(true);
    } catch {
      resumeTimerAfterFailedSubmit();
      setConfirmOpen(false);
      setSubmitError("Form gönderilemedi. Lütfen tekrar dene.");
    } finally {
      setIsConfirmSubmitting(false);
    }
  }

  if (submitted) {
    return <EvaluationSubmitted />;
  }

  const submitting = isSubmitting || isConfirmSubmitting;
  // Answers can no longer be changed: read-only from the start, or the period ended while open.
  const locked = readOnly || periodClosed;
  const errorMessage = periodClosed ? PERIOD_CLOSED_MESSAGE : submitError;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        if (locked) {
          event.preventDefault();
          return;
        }
        void handleSubmit(openConfirmDialog)(event);
      }}
      className="flex flex-col gap-6"
    >
      {!readOnly && (
        <p className="rounded-sm border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          Formun ilk açılış ve gönderim zamanı kaydedilir.
        </p>
      )}

      {sortedQuestions.map((question, index) => (
        // Focus or click anywhere in the question makes it the active one
        // for the timer (AC1). Capture, so QuestionField needs no change.
        <div
          key={question.id}
          onFocusCapture={() => timerRef.current?.activate(question.id)}
          onPointerDownCapture={() => timerRef.current?.activate(question.id)}
        >
          <Controller
            control={control}
            name={question.id}
            render={({ field, fieldState }) => (
              <QuestionField
                question={question}
                number={index + 1}
                value={field.value}
                onChange={(answer) => {
                  if (locked) return;
                  field.onChange(answer);
                  autosaverRef.current?.change(question.id, answer);
                }}
                onBlur={field.onBlur}
                error={locked ? undefined : fieldState.error?.message}
                readOnly={locked}
              />
            )}
          />
        </div>
      ))}

      {errorMessage && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}

      {!readOnly && (
        <>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <p
              role="status"
              aria-live="polite"
              className={
                autosaveStatus === "error"
                  ? "text-sm text-destructive"
                  : "text-sm text-muted-foreground"
              }
            >
              {periodClosed ? "" : AUTOSAVE_STATUS_LABELS[autosaveStatus]}
            </p>
            <Button
              type="submit"
              disabled={submitting || periodClosed}
              aria-disabled={submitting || periodClosed || undefined}
              className="h-11 rounded-sm px-5 font-semibold"
            >
              {submitting ? "Gönderiliyor…" : "Gönder"}
            </Button>
          </div>
          <EvaluationSubmitDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            onConfirm={() => void confirmSubmit()}
            isSubmitting={submitting}
          />
        </>
      )}
    </form>
  );
}
