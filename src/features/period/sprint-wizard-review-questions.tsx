// Sprint wizard, Kontrol step: every selected type's questions, editable (Efe, 21 Ara).
// One type at a time (a tab per type), shown as one view: the participant's own form in
// preview mode (PreviewForm), each question box with "Yukarı", "Aşağı" and "Çıkar";
// "Soru seç" adds questions. What is shown here is what every new period gets, in this
// order (questionIdsToCopy). Edits are wizard state (and so in the draft); "Çıkar"
// takes the question out of this evaluation only, never out of the bank.
// The question texts are loaded per type when its tab is shown (Server Action, read
// only) and kept, so moving or taking out a question does not load again.
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ListPlus, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";
import { SectionCard } from "@/components/ui-kit/section-card";
import { SEGMENTED_RAIL_CLASS, segmentedButtonClass } from "@/lib/ui-kit/segmented";
import type { ActionResult } from "@/lib/action-result";

import { evaluationTypeOf, type EvaluationTypeKey } from "./evaluation-types";
import { orderSelectedTypes } from "./sprint-wizard-assignments";
import {
  canPickQuestions,
  coversRaterTypes,
  MAX_SELECTED_QUESTIONS,
  moveShownQuestion,
  removeQuestionFromEvaluation,
  typeQuestionIds,
  type SprintWizardFormPreviewInput,
  type SprintWizardPreviewQuestion,
  type SprintWizardQuestionPool,
  type SprintWizardSelectedQuestions,
} from "./sprint-wizard-forms";
import { loadSprintWizardFormPreviewAction } from "./sprint-wizard-forms-actions";
import { NOT_PICKABLE_LABEL, PreviewForm } from "./sprint-wizard-forms-step";
import { isScoredQuestionType, isWeightedTypeKey } from "./sprint-wizard-weights";

export const REVIEW_QUESTIONS_TITLE = "Sorular";
export const REVIEW_QUESTIONS_DESCRIPTION =
  "Her türün soracağı sorular. Sırayı değiştirebilir, soru çıkarabilir ya da ekleyebilirsin; değerlendirmeler bu sorularla oluşur.";
export const REMOVE_NOTE =
  "Çıkar, soruyu bu değerlendirmenin tüm türlerinden çıkarır; soru havuzundan silinmez.";
export const REVIEW_LOADING_LABEL = "Sorular yükleniyor…";
export const REVIEW_EMPTY_LABEL = "Bu tür için soru yok. Soru seç ile ekleyebilirsin.";
const REVIEW_FAILED_MESSAGE = "Sorular yüklenemedi. Lütfen tekrar dene.";
export const INCLUDED_LABEL = "Puanlamaya dahil";
export const EXCLUDED_LABEL = "Puanlama dışı";
export const SCORING_NOTE =
  "Bir yetkinliğin soruları eşit sayılır; yetkinliklerin payı yukarıdaki kartta belirlenir. Açık uçlu sorular puanlamaya girmez.";

export type PreviewLoader = (
  input: SprintWizardFormPreviewInput,
) => Promise<ActionResult<SprintWizardPreviewQuestion[]>>;

export type SprintWizardReviewQuestionsProps = {
  types: readonly string[];
  pool: SprintWizardQuestionPool;
  selectedQuestions: SprintWizardSelectedQuestions;
  /** The edited lists (moves and removals); the wizard keeps them. */
  onChange: (next: SprintWizardSelectedQuestions) => void;
  /** Opens "Soru seç" for a type; without it there is no add button. */
  onPickQuestions?: (key: EvaluationTypeKey) => void;
  /** The form's period title in the preview header (e.g. the first sprint). */
  title: string;
  /** Closing day of the evaluations ("YYYY-MM-DD"), the form's deadline. */
  endsOn: string;
  /** Reads question texts; the Server Action unless a test passes its own. */
  load?: PreviewLoader;
};

/** The type's questions that are loaded and asked in it, in the type's order. */
export function shownQuestions(
  key: EvaluationTypeKey,
  ids: readonly string[],
  loaded: Readonly<Record<string, SprintWizardPreviewQuestion>>,
): SprintWizardPreviewQuestion[] {
  const raterTypes = evaluationTypeOf(key).raterTypes as readonly string[];
  return ids.flatMap((id) => {
    const question = loaded[id];
    return question && coversRaterTypes(question.raterTypes, raterTypes) ? [question] : [];
  });
}

// "Loading" is not stored: it is "some of the type's questions were not asked for yet".
type LoadState = { status: "idle" } | { status: "error"; message: string };

export function SprintWizardReviewQuestions({
  types,
  pool,
  selectedQuestions,
  onChange,
  onPickQuestions,
  title,
  endsOn,
  load = loadSprintWizardFormPreviewAction,
}: SprintWizardReviewQuestionsProps) {
  const selected = orderSelectedTypes(types);
  const [chosenType, setChosenType] = useState<EvaluationTypeKey | null>(null);
  const activeType = chosenType !== null && selected.includes(chosenType) ? chosenType : (selected[0] ?? null);
  // Question texts by id, and which `type:id` pairs were already asked for.
  const [loaded, setLoaded] = useState<Record<string, SprintWizardPreviewQuestion>>({});
  const [requested, setRequested] = useState<Record<string, true>>({});
  const [loadState, setLoadState] = useState<LoadState>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);

  const ids = activeType === null ? [] : typeQuestionIds(pool, selectedQuestions, activeType);
  const missing = activeType === null ? [] : ids.filter((id) => !requested[`${activeType}:${id}`]);
  const missingKey = activeType === null ? "" : JSON.stringify([activeType, missing]);

  useEffect(() => {
    if (missingKey === "") return;
    const [typeKey, questionIds] = JSON.parse(missingKey) as [EvaluationTypeKey, string[]];
    if (questionIds.length === 0) return;
    let current = true;
    (async () => {
      const found: SprintWizardPreviewQuestion[] = [];
      for (let start = 0; start < questionIds.length; start += MAX_SELECTED_QUESTIONS) {
        const result = await load({ typeKey, questionIds: questionIds.slice(start, start + MAX_SELECTED_QUESTIONS) });
        if (!result.ok) throw new Error(result.message);
        found.push(...result.data);
      }
      return found;
    })().then(
      (found) => {
        if (!current) return;
        setLoaded((before) => ({ ...before, ...Object.fromEntries(found.map((question) => [question.id, question])) }));
        setRequested((before) => ({
          ...before,
          ...Object.fromEntries(questionIds.map((id) => [`${typeKey}:${id}`, true as const])),
        }));
        setLoadState({ status: "idle" });
      },
      (error: unknown) => {
        if (!current) return;
        const message = error instanceof Error && error.message ? error.message : REVIEW_FAILED_MESSAGE;
        setLoadState({ status: "error", message });
      },
    );
    return () => {
      current = false;
    };
  }, [load, missingKey, attempt]);

  if (activeType === null) return null;
  const type = evaluationTypeOf(activeType);
  const questions = shownQuestions(activeType, ids, loaded);
  const stillLoading = missing.length > 0 && loadState.status !== "error";

  return (
    <SectionCard as="h2" title={REVIEW_QUESTIONS_TITLE} description={REVIEW_QUESTIONS_DESCRIPTION}>
      <div role="group" aria-label="Soruları gösterilen tür" className={`${SEGMENTED_RAIL_CLASS} flex-wrap self-start`}>
        {selected.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === activeType}
            className={segmentedButtonClass(key === activeType)}
            onClick={() => {
              setChosenType(key);
              setLoadState({ status: "idle" });
            }}
          >
            {evaluationTypeOf(key).label}
            <span className="tabular-nums">({typeQuestionIds(pool, selectedQuestions, key).length})</span>
          </button>
        ))}
      </div>

      <section data-slot="review-questions" aria-label={`${type.label} soruları`} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--text-secondary)]">{REMOVE_NOTE}</p>
          {onPickQuestions && canPickQuestions(activeType) && (
            <Button type="button" variant="outline" onClick={() => onPickQuestions(activeType)}>
              <ListPlus aria-hidden="true" />
              Soru seç
              <span className="sr-only">: {type.label}</span>
            </Button>
          )}
        </div>

        {isWeightedTypeKey(activeType) && <p className="text-sm text-[var(--text-secondary)]">{SCORING_NOTE}</p>}

        {loadState.status === "error" && (
          <div className="flex flex-wrap items-center gap-3">
            <StatusMessage variant="error">{loadState.message}</StatusMessage>
            <Button type="button" variant="outline" onClick={() => {
                setLoadState({ status: "idle" });
                setAttempt((value) => value + 1);
              }}>
              Tekrar dene
            </Button>
          </div>
        )}
        {stillLoading ? (
          <p role="status" className="text-sm text-[var(--text-secondary)]">
            {REVIEW_LOADING_LABEL}
          </p>
        ) : questions.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">{canPickQuestions(activeType) ? REVIEW_EMPTY_LABEL : NOT_PICKABLE_LABEL}</p>
        ) : (
          // One view (Efe, 21 Ara): the participant's form, each question box with its edits.
          <PreviewForm
            key={activeType}
            typeKey={activeType}
            title={title}
            endsOn={endsOn}
            questions={questions}
            renderQuestionTools={(id, shownIds, relation) => {
              const index = shownIds.indexOf(id);
              const question = questions.find((item) => item.id === id);
              const body = question?.body ?? "";
              // Counts in the participant's score only in the type's own relation (Mentor → Üye, …).
              const included = relation === activeType && isWeightedTypeKey(activeType) && isScoredQuestionType(question?.question_type);
              return (
                <QuestionTools
                  body={body}
                  scoring={included ? "included" : "excluded"}
                  first={index <= 0}
                  last={index === shownIds.length - 1}
                  onMove={(direction) =>
                    onChange(moveShownQuestion(pool, selectedQuestions, activeType, shownIds, id, direction))
                  }
                  onRemove={() => onChange(removeQuestionFromEvaluation(pool, selectedQuestions, id))}
                />
              );
            }}
          />
        )}
      </section>
    </SectionCard>
  );
}

/**
 * On top of a question box in the preview: Dahil/Hariç (read only) and "Yukarı", "Aşağı",
 * "Çıkar". No hooks.
 */
export function QuestionTools({
  body,
  first,
  last,
  onMove,
  onRemove,
  scoring,
}: {
  /** The question text, for the accessible names. */
  body: string;
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  /** Whether the question counts in the score here; no badge when absent. */
  scoring?: "included" | "excluded";
}) {
  return (
    <div data-slot="question-tools" className="-mt-1 mb-2 flex flex-wrap items-center justify-end gap-2">
      {scoring && (
        <Badge variant={scoring === "included" ? "success" : "neutral"}>
          {scoring === "included" ? INCLUDED_LABEL : EXCLUDED_LABEL}
        </Badge>
      )}
      <span className="flex-1" aria-hidden="true" />
      <Button type="button" variant="ghost" size="icon-sm" disabled={first} aria-label={`Yukarı taşı: ${body}`} onClick={() => onMove(-1)}>
        <ArrowUp aria-hidden="true" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" disabled={last} aria-label={`Aşağı taşı: ${body}`} onClick={() => onMove(1)}>
        <ArrowDown aria-hidden="true" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Çıkar: ${body}`} onClick={onRemove}>
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
