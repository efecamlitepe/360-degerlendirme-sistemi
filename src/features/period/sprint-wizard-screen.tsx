"use client";

// "Sprint değerlendirmesi oluştur" (042 EK 1–4): the wizard's state and steps.
// Steps 3–5 are the components of tasks 043 (Atamalar) and 044 (Formlar,
// Takvim). Each step is one card; the Geri / Devam row sits under it.
// Saving: sprint-wizard-save.ts with the existing Server Actions.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Send } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";
import { PageHeader } from "@/components/ui-kit/page-header";
import { SectionCard } from "@/components/ui-kit/section-card";

import { addBankQuestionsToPeriodAction } from "@/features/question-bank/actions";
import { QuestionBankPicker } from "@/features/question-bank/question-bank-picker";

import { createPeriodAction, deletePeriodAction, generatePeriodAssignmentsAction, startPeriodAction } from "./actions";
import { WizardBackLink } from "./create-choice-view";
import { DraftConflictNotice, DraftSaveStatusText } from "./draft-save-status";
import type { OpenedDraft } from "./evaluation-drafts";
import { evaluationTypeOf, type EvaluationTypeKey } from "./evaluation-types";
import { periodListHref } from "./period-list-filters";
import {
  ALL_EVALUATION_TYPE_KEYS,
  clampStepIndex,
  CONTINUE_MESSAGES,
  continueBlocker,
  estimateEvaluationCount,
  nextStepIndex,
  reviewRows,
  saveBlockers,
  SPRINT_WIZARD_STEPS,
  SPRINT_WIZARD_TITLE,
  toAssignmentSprints,
  isAllSelected,
  selectAllLabel,
  toggleAllSelection,
  toggleSelection,
  type WizardSprint,
} from "./sprint-wizard";
import {
  DEFAULT_SPRINT_WIZARD_PEER_COUNT,
  parseSprintWizardPeerCount,
} from "./sprint-wizard-assignments";
import { SprintWizardAssignmentsStep } from "./sprint-wizard-assignments-step";
import {
  applyPickedQuestions,
  extendQuestionPool,
  noQuestionsBlocker,
  pickerRelations,
  questionIdsToCopy,
  shareQuestionsAcrossTypes,
  typeQuestionIds,
  typesWithoutQuestions,
  type SprintWizardBankQuestion,
  type SprintWizardQuestionPool,
  type SprintWizardSelectedQuestions,
} from "./sprint-wizard-forms";
import { SprintWizardFormsStep } from "./sprint-wizard-forms-step";
import { SprintWizardReviewQuestions } from "./sprint-wizard-review-questions";
import {
  ReviewStepBody,
  SprintsStepBody,
  SprintWizardStepBar,
  TypesStepBody,
  WizardFooter,
} from "./sprint-wizard-parts";
import { allPairsCreated, pairKey, saveOutcomeSummary, saveSprintWizard, type SaveMode, type SaveOutcome } from "./sprint-wizard-save";
import { unscoredSendBlocker } from "./sprint-wizard-scores";
import {
  defaultScheduleForSprints,
  validateSchedule,
  type SprintWizardSchedule,
} from "./sprint-wizard-schedule";
import { SprintWizardScheduleStep } from "./sprint-wizard-schedule-step";
import { applySquadSelection, sprintsWithoutSquads } from "./sprint-wizard-squads";
import { SprintWizardSquadsStep } from "./sprint-wizard-squads-step";
import { restoreSprintWizardDraft, sprintWizardDraftSnapshot } from "./sprint-wizard-draft";
import { useDraftAutosave } from "./use-draft-autosave";
import { SprintWizardCompetencyWeights, SprintWizardTypeWeights } from "./sprint-wizard-weights-card";
import { saveSprintWizardWeightsAction } from "./sprint-wizard-weights-actions";
import {
  competencyWeightsError,
  scoredCompetencies,
  typeWeightsError,
  weightsToSave,
  type SprintWizardCompetencyWeights as CompetencyWeightValues,
  type SprintWizardTypeWeights as TypeWeightValues,
} from "./sprint-wizard-weights";

export type SprintWizardScreenProps = {
  iteration: { id: number; name: string } | null;
  sprints: WizardSprint[];
  /** Active bank questions (getSprintWizardQuestionPool): each type's default questions. */
  questionPool: SprintWizardQuestionPool;
  /** Set when the bank could not be read (the pool is then empty). */
  questionPoolError?: string | null;
  /** Step shown first; set by render tests. */
  initialStepIndex?: number;
  /** Preselected sprints; set by render tests. */
  initialSprintIds?: number[];
  /** A half finished wizard opened from "Taslak değerlendirmeler" (?taslak=<id>). */
  draft?: OpenedDraft<"sprint"> | null;
};

export function SprintWizardScreen({
  iteration,
  sprints,
  questionPool: loadedPool,
  questionPoolError = null,
  initialStepIndex = 0,
  initialSprintIds = [],
  draft = null,
}: SprintWizardScreenProps) {
  // A draft gives the starting state (what no longer exists is dropped).
  const [restored] = useState(() =>
    draft ? restoreSprintWizardDraft(draft, { sprints, questionPool: questionPoolError ? null : loadedPool }) : null,
  );
  const [stepIndex, setStepIndex] = useState(restored?.stepIndex ?? clampStepIndex(initialStepIndex));
  const [sprintIds, setSprintIds] = useState<number[]>(restored?.sprintIds ?? initialSprintIds);
  // Ekipler (Efe, 22 Ara): kaldırılan sprint × ekip anahtarları; varsayılan hepsi seçili.
  const [excludedSquadKeys, setExcludedSquadKeys] = useState<string[]>(restored?.excludedSquadKeys ?? []);
  const [types, setTypes] = useState<EvaluationTypeKey[]>(restored?.types ?? [...ALL_EVALUATION_TYPE_KEYS]);
  // "Akran" (Efe, 21 Ara): typed freely; peerCount keeps the last valid count (estimate, draft).
  const [peerCount, setPeerCount] = useState<number>(restored?.peerCount ?? DEFAULT_SPRINT_WIZARD_PEER_COUNT);
  const [peerCountText, setPeerCountText] = useState(() => String(peerCount));
  const [schedule, setSchedule] = useState<SprintWizardSchedule>(
    () =>
      restored?.schedule ??
      defaultScheduleForSprints(sprints.filter((sprint) => initialSprintIds.includes(sprint.id))),
  );
  // "Soru seç" (Efe, 21 Ara): a type's own questions (picked or edited), and whose picker is open.
  // A type without its own list asks its active bank questions (questionPool).
  const [selectedQuestions, setSelectedQuestions] = useState<SprintWizardSelectedQuestions>(
    restored?.selectedQuestions ?? {},
  );
  const [pickerKey, setPickerKey] = useState<EvaluationTypeKey | null>(null);
  // Picked questions that were added to the bank after this page was opened.
  const [pickedQuestions, setPickedQuestions] = useState<readonly SprintWizardBankQuestion[]>([]);
  const questionPool = extendQuestionPool(loadedPool, pickedQuestions);
  // Puan ağırlıkları (Efe, 21 Ara): only typed values are kept; the rest show defaults.
  const [typeWeights, setTypeWeights] = useState<TypeWeightValues>(restored?.typeWeights ?? {});
  const [competencyWeights, setCompetencyWeights] = useState<CompetencyWeightValues>(restored?.competencyWeights ?? {});
  const [scheduleTouched, setScheduleTouched] = useState(restored?.scheduleTouched ?? false);
  const [showScheduleErrors, setShowScheduleErrors] = useState(false);
  const [saving, setSaving] = useState<SaveMode | null>(null);
  const [outcome, setOutcome] = useState<{ mode: SaveMode; result: SaveOutcome } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // PR #209 review 3: pairs already created (also by a try that failed half way), skipped on a retry.
  const [createdKeys, setCreatedKeys] = useState<ReadonlySet<string>>(() => new Set());
  // K-5: pairs whose period exists with its questions but did not start: a retry goes on with it.
  const [resumeIds, setResumeIds] = useState<ReadonlyMap<string, string>>(() => new Map());
  const stepRef = useRef<HTMLDivElement>(null);
  const movedRef = useRef(false);

  // After a step change, move focus to the new step (not on first render).
  useEffect(() => {
    if (movedRef.current) stepRef.current?.focus();
  }, [stepIndex]);

  const sprintOrder = sprints.map((sprint) => sprint.id);
  const pickedSprints = sprints.filter((sprint) => sprintIds.includes(sprint.id));
  // Atamalar, sayı, Kontrol ve kayıt yalnız seçili ekipleri görür.
  const selectedSprints = applySquadSelection(pickedSprints, excludedSquadKeys);
  const squadlessCount = sprintsWithoutSquads(pickedSprints, excludedSquadKeys).length;
  const count = estimateEvaluationCount(selectedSprints, types, peerCount);
  const step = SPRINT_WIZARD_STEPS[stepIndex];
  // What the periods really ask: a question shared by several selected types is in all of them.
  const askedQuestions = shareQuestionsAcrossTypes(questionPool, selectedQuestions, types);
  const competencies = scoredCompetencies(types, questionPool, askedQuestions);
  const competencyWeightError = competencyWeightsError(competencies, competencyWeights);
  const typeWeightError = typeWeightsError(types, typeWeights);
  // K-7: a type without questions would make periods that can never start.
  const questionBlocker = noQuestionsBlocker(typesWithoutQuestions(questionPool, askedQuestions, types));
  const blockers = [
    ...saveBlockers({ sprints: selectedSprints, types, peerCount, peerCountText, schedule }),
    ...(squadlessCount > 0 ? [CONTINUE_MESSAGES.noSquad] : []),
    ...(typeWeightError ? [typeWeightError] : []),
    ...(competencyWeightError ? [competencyWeightError] : []),
    ...(questionBlocker ? [questionBlocker] : []),
  ];
  // Every planned pair fully succeeded: saving again would only repeat them, so the buttons close.
  const allCreated = allPairsCreated(selectedSprints, createdKeys);
  const unscoredBlocker = unscoredSendBlocker(questionPool, questionIdsToCopy(types, questionPool, askedQuestions));
  // Sprint, Türler and Atamalar keep "Devam et" disabled; Takvim shows its date errors instead.
  const nextDisabled =
    step.id !== "schedule" && continueBlocker(step.id, { sprintIds, types, schedule, peerCountText, sprintsWithoutSquads: squadlessCount }) !== null;
  const listHref = periodListHref({ iterationId: iteration?.id });
  // Taslak değerlendirmeler (Efe, 21 Ara): kept as a draft while it is half finished.
  const drafts = useDraftAutosave({
    kind: "sprint",
    draft,
    snapshot: sprintWizardDraftSnapshot(
      {
        stepIndex,
        sprintIds,
        excludedSquadKeys,
        types,
        peerCount,
        schedule,
        scheduleTouched,
        selectedQuestions,
        typeWeights,
        competencyWeights,
      },
      { sprints, iterationId: iteration?.id ?? null },
    ),
  });

  function goTo(index: number) {
    movedRef.current = true;
    setStepIndex(clampStepIndex(index));
  }

  function goNext() {
    // Until the dates are edited they follow the selected sprints (044's default).
    if (step.id === "forms" && !scheduleTouched) setSchedule(defaultScheduleForSprints(selectedSprints));
    const next = nextStepIndex(stepIndex, { sprintIds, types, schedule, peerCountText, sprintsWithoutSquads: squadlessCount });
    if (next === stepIndex) {
      setShowScheduleErrors(true);
      return;
    }
    goTo(next);
  }

  /** Drops a type's own questions: it asks its bank questions again. */
  function clearQuestions(key: EvaluationTypeKey) {
    setSelectedQuestions((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  /** "Ekle" in the picker: the full list, in the order picked, becomes the type's questions. */
  function pickQuestions(key: EvaluationTypeKey, ids: string[], questions: readonly SprintWizardBankQuestion[]) {
    setPickedQuestions((current) => [...current, ...questions]);
    setSelectedQuestions(applyPickedQuestions(extendQuestionPool(questionPool, questions), askedQuestions, key, ids));
  }

  async function save(mode: SaveMode) {
    setSaving(mode);
    setSaveError(null);
    try {
      const result = await saveSprintWizard(
        {
          sprints: selectedSprints,
          types,
          peerCount,
          schedule,
          mode,
          questionIds: questionIdsToCopy(types, questionPool, askedQuestions),
          weights: weightsToSave(types, typeWeights, competencies, competencyWeights),
          done: createdKeys,
          resume: resumeIds,
        },
        {
          createPeriod: createPeriodAction,
          generateAssignments: generatePeriodAssignmentsAction,
          startPeriod: startPeriodAction,
          addQuestions: addBankQuestionsToPeriodAction,
          saveWeights: saveSprintWizardWeightsAction,
          deletePeriod: deletePeriodAction,
          onCreated: (pair, done) => {
            const key = pairKey(pair);
            if (done) setCreatedKeys((keys) => new Set(keys).add(key));
            setResumeIds((ids) => {
              const next = new Map(ids);
              if (done) next.delete(key);
              else next.set(key, pair.periodId);
              return next;
            });
          },
        },
      );
      setOutcome({ mode, result });
      // Periods were made: the half finished draft is done (best effort).
      if (result.created.length > 0) void drafts.complete().catch(() => {});
    } catch {
      setSaveError("Kaydedilemedi. Lütfen tekrar dene.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <WizardBackLink />
      <PageHeader
        title={SPRINT_WIZARD_TITLE}
        description={iteration?.name ?? null}
        actions={outcome ? undefined : <DraftSaveStatusText status={drafts.status} />}
      />
      <SprintWizardStepBar currentIndex={stepIndex} />
      {!outcome && (
        <DraftConflictNotice
          status={drafts.status}
          onReload={drafts.reload}
          onSaveAsNew={() => void drafts.saveAsNew()}
        />
      )}

      {outcome ? (
        <div className="flex flex-col gap-3">
          <StatusMessage
            variant={(outcome.mode === "send" ? outcome.result.started : outcome.result.created).length > 0 ? "success" : "warning"}
            appearance="box"
          >
            {saveOutcomeSummary(outcome.result, outcome.mode)}
          </StatusMessage>
          {outcome.result.problems.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm text-[var(--text-secondary)]">
              {outcome.result.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-3">
            {/* K-5: failed pairs can be tried again; done ones are skipped. */}
            {outcome.result.problems.length > 0 && !allCreated && (
              <Button type="button" variant="outline" onClick={() => setOutcome(null)}>
                Hatalı olanları tekrar dene
              </Button>
            )}
            <Link href={listHref} className={buttonVariants({ className: "w-fit" })}>
              Değerlendirme dönemlerine dön
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Focus target after a step change: the card's heading is read first. */}
          <div ref={stepRef} tabIndex={-1} data-step={step.id} className="outline-none">
            {step.id === "sprints" && (
              <SectionCard
                as="h2"
                title={step.title}
                action={
                  sprints.length > 0 ? (
                    // 042 EK 9: small button, 44px touch area via ::after (design-rules §5).
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-slot="select-all-sprints"
                      className="relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2"
                      onClick={() => setSprintIds((current) => toggleAllSelection(current, sprintOrder))}
                    >
                      {selectAllLabel(isAllSelected(sprintIds, sprintOrder))}
                    </Button>
                  ) : undefined
                }
              >
                <SprintsStepBody
                  sprints={sprints}
                  selectedIds={sprintIds}
                  onToggle={(id) => setSprintIds((current) => toggleSelection(current, id, sprintOrder))}
                />
              </SectionCard>
            )}
            {step.id === "teams" && (
              <SprintWizardSquadsStep
                title={step.title}
                sprints={pickedSprints}
                excludedKeys={excludedSquadKeys}
                onChange={setExcludedSquadKeys}
              />
            )}
            {step.id === "types" && (
              <SectionCard as="h2" title={step.title}>
                <TypesStepBody
                  selected={types}
                  onToggle={(key) => setTypes((current) => toggleSelection(current, key, ALL_EVALUATION_TYPE_KEYS))}
                />
              </SectionCard>
            )}
            {step.id === "assignments" && (
              <SprintWizardAssignmentsStep
                sprints={toAssignmentSprints(selectedSprints)}
                types={types}
                peerCount={peerCount}
                peerCountText={peerCountText}
                onPeerCountTextChange={(text) => {
                  setPeerCountText(text);
                  const valid = parseSprintWizardPeerCount(text);
                  if (valid !== null) setPeerCount(valid);
                }}
              />
            )}
            {step.id === "forms" && (
              <SprintWizardFormsStep
                types={types}
                pool={questionPool}
                poolError={questionPoolError}
                selectedQuestions={askedQuestions}
                onPickQuestions={setPickerKey}
                onClearQuestions={clearQuestions}
              />
            )}
            {step.id === "schedule" && (
              <SprintWizardScheduleStep
                schedule={schedule}
                errors={showScheduleErrors ? validateSchedule(schedule) : {}}
                onChange={(next) => {
                  setScheduleTouched(true);
                  setSchedule(next);
                }}
              />
            )}
            {step.id === "review" && (
              <SectionCard as="h2" title={step.title}>
                <ReviewStepBody
                  rows={reviewRows({
                    iterationName: iteration?.name ?? null,
                    sprints: selectedSprints,
                    types,
                    peerCount,
                    schedule,
                  })}
                  blockers={blockers}
                />
              </SectionCard>
            )}
            {step.id === "review" && (
              <SprintWizardTypeWeights
                types={types}
                weights={typeWeights}
                onChange={(key, value) => setTypeWeights((current) => ({ ...current, [key]: value }))}
              />
            )}
            {step.id === "review" && (
              <SprintWizardCompetencyWeights
                competencies={competencies}
                weights={competencyWeights}
                onChange={(id, value) => setCompetencyWeights((current) => ({ ...current, [id]: value }))}
              />
            )}
            {step.id === "review" && (
              // Efe (21 Ara): every type's questions as the participant sees them, editable.
              <SprintWizardReviewQuestions
                types={types}
                pool={questionPool}
                selectedQuestions={askedQuestions}
                onChange={setSelectedQuestions}
                onPickQuestions={setPickerKey}
                title={selectedSprints[0]?.displayName ?? "Sprint değerlendirmesi"}
                endsOn={schedule.endsOn}
              />
            )}
          </div>

          {step.id === "review" && unscoredBlocker && (
            <StatusMessage variant="warning" appearance="box">
              {unscoredBlocker}
            </StatusMessage>
          )}

          <WizardFooter
            onBack={stepIndex > 0 ? () => goTo(stepIndex - 1) : undefined}
            backDisabled={saving !== null}
            count={count}
          >
            {step.id === "review" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={blockers.length > 0 || saving !== null || allCreated}
                  loading={saving === "draft"}
                  loadingText="Kaydediliyor…"
                  onClick={() => void save("draft")}
                >
                  Taslak kaydet
                </Button>
                <Button
                  type="button"
                  disabled={blockers.length > 0 || unscoredBlocker !== null || saving !== null || allCreated}
                  loading={saving === "send"}
                  loadingText="Gönderiliyor…"
                  onClick={() => void save("send")}
                >
                  <Send aria-hidden="true" />
                  Formları gönder
                </Button>
              </>
            ) : (
              <Button type="button" disabled={nextDisabled} onClick={goNext}>
                Devam et
              </Button>
            )}
          </WizardFooter>
          {saveError && <StatusMessage variant="error">{saveError}</StatusMessage>}
          {pickerKey !== null && (
            <QuestionBankPicker
              open
              onOpenChange={(open) => {
                if (!open) setPickerKey(null);
              }}
              relations={pickerRelations(pickerKey)}
              // The type's current questions (the bank default too) start selected.
              selectedIds={typeQuestionIds(questionPool, askedQuestions, pickerKey)}
              onConfirm={(ids, questions) =>
                pickQuestions(
                  pickerKey,
                  ids,
                  questions.map((question) => ({ ...question, raterTypes: question.relations })),
                )
              }
              title={`Soru seç · ${evaluationTypeOf(pickerKey).label}`}
            />
          )}
        </>
      )}
    </div>
  );
}
