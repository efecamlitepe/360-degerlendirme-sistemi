"use client";

// "Sprintten bağımsız değerlendirme" create screen (045). In steps like the sprint
// wizard (072): Ad ve süre → Form → Dolduracak kişiler → Değerlendirme ilişkisi →
// Kontrol (the summary with "Taslak kaydet" and "Formu gönder"). Every step stays
// mounted and only the current one is shown, so nothing typed in a card is lost. The rules live in standalone-create.ts. Saved for real: "Ana Envanter +
// Kendisi" (a draft inventory period per sprint × squad through createPeriodAction, 083) and a custom form
// made in the Form card's panel (053), saved like the sprint wizard (a system period
// per sprint × squad, the picked bank questions copied into each).
// A selected form card has a "Düzenle · Önizle · Sil" strip (054): Düzenle copies the
// form for this evaluation only, Önizle shows the participant's form (the sprint
// wizard's preview), Sil takes it off this page's list.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, Check, ChevronDown, Eye, Flag, Pencil, Play, Plus, Send, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import { BackLink } from "@/components/ui-kit/back-link";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import { PageHeader } from "@/components/ui-kit/page-header";
import { addBankQuestionsToPeriodAction } from "@/features/question-bank/actions";
import { QuestionBankPicker } from "@/features/question-bank/question-bank-picker";
import type { RaterType } from "@/lib/rater-types";
import { LinkButton } from "@/components/ui-kit/link-button";
import { pillClass, SEGMENTED_RAIL_CLASS, segmentedButtonClass } from "@/lib/ui-kit/segmented";

import { createPeriodAction, generatePeriodAssignmentsAction, startPeriodAction } from "./actions";
import { restoreStandaloneDraft, standaloneDraftSnapshot } from "./create-flow-drafts";
import { DraftConflictNotice, DraftSaveStatusText } from "./draft-save-status";
import type { OpenedDraft } from "./evaluation-drafts";
import { useDraftAutosave } from "./use-draft-autosave";
import { PERIOD_LIST_PATH } from "./period-list-filters";
import {
  addCustomForm,
  allShownSelected,
  appendNameSuggestion,
  applyQuickDuration,
  applySprintSuggestion,
  canAppendNameSuggestion,
  END_AFTER_START_MESSAGE,
  endsBeforeStart,
  evaluationNameError,
  istanbulToday,
  NAME_SUGGESTIONS,
  nameCounterLabel,
  nameSprint,
  QUICK_DURATIONS,
  STANDALONE_NAME_MAX_LENGTH,
  STANDALONE_NAME_MESSAGES,
  suggestionSprint,
  AUDIENCE_MODE_LABELS,
  AUDIENCE_MODES,
  chooseSprints,
  SPRINT_FIRST_MESSAGE,
  squadsOfSprints,
  customFormId,
  isCustomFormId,
  CUSTOM_FORM_NAME_MAX_LENGTH,
  customSaveNote,
  filterPeople,
  formEditStart,
  firstSubject,
  formPickerRelation,
  bankPickerRelations,
  INITIAL_STANDALONE_STATE,
  clampStandaloneStep,
  restoredStandaloneStep,
  STANDALONE_STEPS,
  standaloneStepMissing,
  INVENTORY_ALONE_NOTE,
  STEP_MISSING_TITLE,
  INVENTORY_FORM_ID,
  unfitFormWarnings,
  type StandaloneStepId,
  locksAfterSave,
  PREVIEW_ONLY_HINT,
  questionCountLabel,
  removeStandaloneForm,
  saveFormEdit,
  saveStandaloneCustomForm,
  selectAllPeopleLabel,
  selectedForms,
  toggleStandaloneForm,
  SAVED_LOCK_NOTE,
  standaloneBackLink,
  standaloneFormPreview,
  standaloneSaveability,
  standaloneSummary,
  inventorySavedMessage,
  inventorySaveNote,
  saveStandaloneInventory,
  toggleShownPeople,
  takenFormNames,
  filterFormsByQuestionType,
  QUESTION_TYPE_FILTER_MESSAGES,
  QUESTION_TYPE_FILTERS,
  type QuestionTypeFilter,
  validateCustomForm,
  type StandaloneCreateData,
  type StandaloneCustomForm,
  type StandalonePerson,
  type StandaloneState,
} from "./standalone-create";
import { loadSprintWizardFormPreviewAction } from "./sprint-wizard-forms-actions";
import { NO_COMPACT_PREVIEW_LABEL, NoCompactPreview, StandaloneFormPreview } from "./standalone-form-preview";
import { loadStandaloneFormPreviewAction } from "./standalone-form-preview-actions";
import { saveOutcomeSummary, type SaveMode } from "./sprint-wizard-save";
import { StandaloneRelationCard } from "./standalone-relation-card";
import { SprintWizardStepBar, WizardFooter } from "./sprint-wizard-parts";

export const STANDALONE_TITLE = "Sprintten Bağımsız Değerlendirme";
export const NEW_FORM_LABEL = "Yeni form hazırla";

const CARD_CLASS =
  "flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]";

export type StandaloneSaveFeedback = {
  type: "success" | "error";
  message: string;
  periodId?: string;
  /** "Sprint · Squad: message" lines of a custom form save. */
  details?: string[];
};
type Feedback = StandaloneSaveFeedback;

/** The Form card's panel: a new custom form, or a form being edited. */
export type FormPanelMode = "new" | "edit";

/** "Düzenle · Önizle · Sil" of the selected form card (054). */
export const FORM_ACTION_LABELS = { edit: "Düzenle", preview: "Önizle", remove: "Sil" } as const;
export const READY_FORM_EDIT_NOTE = "Değişiklik yalnız bu değerlendirmeye uygulanır; hazır form değişmez.";
export const NO_BANK_QUESTIONS_NOTE = "Bu formun soruları soru havuzunda yok: soruları havuzdan seç.";
export const NO_PREVIEW_LABEL = NO_COMPACT_PREVIEW_LABEL;

export type StandaloneCreateViewProps = {
  data: StandaloneCreateData;
  /** Starting values (tests); the screen starts empty. */
  initialState?: StandaloneState;
  /** A half finished screen opened from "Taslak değerlendirmeler" (?taslak=<id>). */
  draft?: OpenedDraft<"standalone"> | null;
  /** Opens the Form card's panel at the start (tests); closed by default. */
  initialFormPanel?: FormPanelMode | null;
  /** The form an "edit" panel starts on (tests); the custom form by default. */
  initialPanelFormId?: string;
  /** The form whose preview is open at the start (tests); none by default. */
  initialPreviewFormId?: string | null;
  /** The result of a save that made periods (tests): the screen starts locked. */
  initialSaved?: StandaloneSaveFeedback | null;
  /** The step shown first (tests); a draft opens on its own step (restoredStandaloneStep). */
  initialStepIndex?: number;
};

export function StandaloneCreateView({
  data,
  initialState = INITIAL_STANDALONE_STATE,
  draft = null,
  initialFormPanel = null,
  initialPanelFormId = customFormId(1),
  initialPreviewFormId = null,
  initialSaved = null,
  initialStepIndex = 0,
}: StandaloneCreateViewProps) {
  // A draft gives the starting values and step (072: not past its first incomplete step).
  const [start] = useState(() => {
    const restored = draft ? restoreStandaloneDraft(draft, data) : initialState;
    return {
      state: restored,
      step: draft ? restoredStandaloneStep(draft.step, restored, data) : clampStandaloneStep(initialStepIndex),
    };
  });
  const [state, setState] = useState<StandaloneState>(start.state);
  const [stepIndex, setStepIndex] = useState(start.step);
  // "Devam et" on Ad ve süre shows that card's missing fields (like the wizard's Takvim).
  const [showDetailErrors, setShowDetailErrors] = useState(false);
  // Taslak değerlendirmeler (Efe, 21 Ara): kept as a draft while it is half finished.
  const drafts = useDraftAutosave({
    kind: "standalone",
    draft,
    snapshot: standaloneDraftSnapshot(state, data, stepIndex),
  });
  const [pending, setPending] = useState<SaveMode | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  // 068: once a save made a period the screen is locked and its result stays (edits
  // clear only `feedback`). The ref stops a second click before `pending` re-renders.
  const [saved, setSaved] = useState<Feedback | null>(initialSaved);
  const saving = useRef(false);
  const back = standaloneBackLink(data.iteration);
  const summary = standaloneSummary(state, data);
  const saveability = standaloneSaveability(state, data);
  const noteId = useId();
  const stepRefs = useRef<(HTMLDivElement | null)[]>([]);
  const movedRef = useRef(false);

  // After a step change, move focus to the new step (not on first render), as the wizard does.
  useEffect(() => {
    if (movedRef.current) stepRefs.current[stepIndex]?.focus();
  }, [stepIndex]);

  function goTo(index: number) {
    movedRef.current = true;
    setStepIndex(clampStandaloneStep(index));
  }

  function goNext(stepId: StandaloneStepId, index: number) {
    if (standaloneStepMissing(stepId, state, data).length > 0) {
      if (stepId === "details") setShowDetailErrors(true);
      return;
    }
    goTo(index + 1);
  }

  function update(patch: Partial<StandaloneState>) {
    setFeedback(null);
    setState((current) => ({ ...current, ...patch }));
  }

  function chooseForm(formId: string) {
    setFeedback(null);
    // 075: a card click selects the form or takes it out; the suggestion follows the first one.
    setState((current) => toggleStandaloneForm(current, data, formId));
  }

  function saveCustomForm(form: StandaloneCustomForm) {
    setFeedback(null);
    setState((current) => addCustomForm(current, data, form));
  }

  function saveEditedForm(formId: string, form: StandaloneCustomForm) {
    setFeedback(null);
    setState((current) => saveFormEdit(current, data, formId, form));
  }

  function removeForm(formId: string) {
    setFeedback(null);
    setState((current) => removeStandaloneForm(current, formId, data));
  }

  async function save(mode: SaveMode) {
    if (saving.current || pending || saved) return;
    saving.current = true;
    try {
      if (saveability.kind === "custom") await saveCustom(saveability, mode);
      else if (saveability.kind === "inventory" && mode === "draft") await saveInventory(saveability);
    } finally {
      saving.current = false;
    }
  }

  /** A custom form: the sprint wizard's save, so the picked questions go into each new period. */
  async function saveCustom(target: Extract<typeof saveability, { kind: "custom" }>, mode: SaveMode) {
    setPending(mode);
    setFeedback(null);
    try {
      const outcome = await saveStandaloneCustomForm(state, target, mode, {
        createPeriod: createPeriodAction,
        generateAssignments: generatePeriodAssignmentsAction,
        startPeriod: startPeriodAction,
        addQuestions: addBankQuestionsToPeriodAction,
      });
      const result: Feedback = {
        type: outcome.created.length > 0 && outcome.problems.length === 0 ? "success" : "error",
        message: saveOutcomeSummary(outcome, mode),
        periodId: outcome.created[0]?.periodId,
        details: outcome.problems,
      };
      if (locksAfterSave(outcome.madeCount)) {
        // Periods were made: the half finished draft is done (best effort), and the
        // screen locks so the same form is not sent again (068).
        void drafts.complete().catch(() => {});
        setSaved(result);
      } else {
        setFeedback(result);
      }
    } catch {
      setFeedback({ type: "error", message: "Değerlendirme kaydedilemedi. Lütfen tekrar dene." });
    } finally {
      setPending(null);
    }
  }

  /** Ana Envanter (083): a draft inventory period per sprint × squad, one after the other. */
  async function saveInventory(target: Extract<typeof saveability, { kind: "inventory" }>) {
    setPending("draft");
    setFeedback(null);
    try {
      const { createdIds, firstError } = await saveStandaloneInventory(state, target, createPeriodAction);
      const made = createdIds.length;
      const result: Feedback =
        firstError === null
          ? { type: "success", message: inventorySavedMessage(made), periodId: createdIds[0] }
          : made > 0
            ? { type: "error", message: inventorySavedMessage(made), periodId: createdIds[0], details: [firstError.message] }
            : { type: "error", message: firstError.message, periodId: firstError.periodId };
      if (locksAfterSave(made)) {
        // Periods were made: the half finished draft is done (best effort), and the
        // screen locks so a retry does not repeat the saved pairs (068).
        void drafts.complete().catch(() => {});
        setSaved(result);
      } else {
        setFeedback(result);
      }
    } catch {
      setFeedback({ type: "error", message: "Değerlendirme kaydedilemedi. Lütfen tekrar dene." });
    } finally {
      setPending(null);
    }
  }

  const locked = saved !== null;
  // 079: a selected form none of whose questions the relation asks, told on the İlişki step too.
  const formWarnings = locked ? [] : unfitFormWarnings(state, data);
  const canSave = (saveability.kind === "inventory" || saveability.kind === "custom") && pending === null && !locked;
  const canSend = saveability.kind === "custom" && pending === null && !locked;
  const shownFeedback = saved ?? feedback;
  // 068: a savable custom form can still list questions its relation does not ask; nothing once saved.
  const issues = locked
    ? []
    : saveability.kind === "incomplete"
      ? saveability.missing
      : saveability.kind === "custom"
        ? saveability.warnings
        : [];
  const note = locked
    ? SAVED_LOCK_NOTE
    : saveability.kind === "preview"
      ? saveability.reason
      : saveability.kind === "inventory"
        ? inventorySaveNote(saveability.pairs.length)
        : saveability.kind === "custom"
          ? customSaveNote(saveability.sprints.length, saveability.questionIds.length)
          : null;

  const sendButton = (
    <Button
      type="button"
      disabled={!canSend}
      loading={pending === "send"}
      loadingText="Gönderiliyor…"
      title={locked || saveability.kind === "incomplete" || saveability.kind === "custom" ? undefined : PREVIEW_ONLY_HINT}
      aria-describedby={note ? noteId : undefined}
      onClick={() => void save("send")}
    >
      <Send aria-hidden="true" />
      Formu gönder
    </Button>
  );
  const draftButton = (
    <Button
      type="button"
      variant="outline"
      disabled={!canSave}
      loading={pending === "draft"}
      loadingText="Kaydediliyor…"
      title={!locked && saveability.kind === "preview" ? PREVIEW_ONLY_HINT : undefined}
      aria-describedby={note ? noteId : undefined}
      onClick={() => void save("draft")}
    >
      Taslak kaydet
    </Button>
  );

  function stepBody(stepId: StandaloneStepId) {
    switch (stepId) {
      case "details":
        return <NameAndDatesCard data={data} state={state} onChange={update} />;
      case "form":
        return (
          <FormCard
            data={data}
            state={state}
            initialPanel={
              initialFormPanel === "edit"
                ? { mode: "edit", formId: initialPanelFormId }
                : initialFormPanel === "new"
                  ? { mode: "new" }
                  : null
            }
            initialPreviewFormId={initialPreviewFormId}
            onSelect={chooseForm}
            onSaveCustom={saveCustomForm}
            onSaveEdit={saveEditedForm}
            onRemove={removeForm}
          />
        );
      case "audience":
        return <AudienceCard data={data} state={state} onChange={update} />;
      case "relation":
        return <StandaloneRelationCard data={data} state={state} onChange={update} />;
      case "review":
        return (
          <section aria-labelledby="standalone-summary-title" data-slot="standalone-summary" className={CARD_CLASS}>
            <h2 id="standalone-summary-title" className="text-h3">
              Özet
            </h2>
            <dl className="flex flex-col divide-y divide-[var(--border-default)] text-sm">
              <SummaryRow label="Form" value={summary.form} />
              <SummaryRow label="Dolduracak" value={summary.audience} />
              <SummaryRow label="İlişki" value={summary.subject} />
              <SummaryRow label="Süre" value={summary.duration} />
              <SummaryRow label="Sonucu gören" value={summary.viewers} />
            </dl>

            {issues.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-sm font-semibold">Eksikler</p>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-[var(--text-secondary)]">
                  {issues.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {note ? (
              <p id={noteId} data-slot="save-note" className="text-xs text-[var(--text-secondary)]">
                {!locked && saveability.kind === "preview" ? `${PREVIEW_ONLY_HINT}. ` : null}
                {note}
              </p>
            ) : null}

            {shownFeedback ? (
              <StatusMessage variant={shownFeedback.type} appearance="box">
                <span className="flex flex-col items-start gap-2">
                  <span>{shownFeedback.message}</span>
                  {shownFeedback.details && shownFeedback.details.length > 0 ? (
                    <ul className="flex list-disc flex-col gap-0.5 pl-5">
                      {shownFeedback.details.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {shownFeedback.periodId ? (
                    <LinkButton href={`${PERIOD_LIST_PATH}/${shownFeedback.periodId}`} arrow>
                      Döneme git
                    </LinkButton>
                  ) : null}
                </span>
              </StatusMessage>
            ) : null}
          </section>
        );
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <BackLink href={back.href}>{back.label}</BackLink>

      <PageHeader
        title={STANDALONE_TITLE}
        description={data.iteration?.name.trim() || null}
        actions={<DraftSaveStatusText status={drafts.status} />}
      />
      <SprintWizardStepBar currentIndex={stepIndex} steps={STANDALONE_STEPS} />
      <DraftConflictNotice
        status={drafts.status}
        onReload={drafts.reload}
        onSaveAsNew={() => void drafts.saveAsNew()}
      />

      {STANDALONE_STEPS.map((step, index) => {
        const current = index === stepIndex;
        const missing = step.id === "review" ? [] : standaloneStepMissing(step.id, state, data);
        // Ad ve süre: "Devam et" shows the missing fields (the wizard's Takvim); the
        // other steps keep it disabled while something is missing (Sprint, Türler).
        const nextDisabled = step.id !== "details" && missing.length > 0;
        const hintId = `${noteId}-${step.id}-missing`;
        return (
          <div
            key={step.id}
            ref={(element) => {
              stepRefs.current[index] = element;
            }}
            // Focus target after a step change: the card's heading is read first.
            tabIndex={-1}
            data-step={step.id}
            hidden={!current}
            className="flex flex-col gap-5 outline-none"
          >
            {stepBody(step.id)}
            {step.id === "relation" && formWarnings.length > 0 ? (
              <StatusMessage variant="warning" appearance="box" as="div">
                <ul className="flex flex-col gap-0.5">
                  {formWarnings.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </StatusMessage>
            ) : null}
            {/* 082: why "Devam et" is off, above the footer where it is seen (the footer's
                small hint stays). Ad ve süre shows its own list after "Devam et". */}
            {nextDisabled ? (
              <StatusMessage variant="warning" appearance="box" as="div" data-slot="step-missing">
                <p className="font-semibold">{STEP_MISSING_TITLE}</p>
                <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-5">
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </StatusMessage>
            ) : null}
            {step.id === "details" && showDetailErrors && missing.length > 0 ? (
              <StatusMessage variant="error" as="div">
                <ul className="flex flex-col gap-0.5">
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </StatusMessage>
            ) : null}
            <WizardFooter
              onBack={index > 0 ? () => goTo(index - 1) : undefined}
              backDisabled={pending !== null}
              statusText={summary.audience}
            >
              {step.id === "review" ? (
                <>
                  {draftButton}
                  {sendButton}
                </>
              ) : (
                <Button
                  type="button"
                  disabled={nextDisabled}
                  aria-describedby={nextDisabled ? hintId : undefined}
                  onClick={() => goNext(step.id, index)}
                >
                  Devam et
                </Button>
              )}
            </WizardFooter>
            {nextDisabled ? (
              <p id={hintId} className="text-right text-xs text-[var(--text-secondary)]">
                {missing.join(" ")}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <dt className="text-[var(--text-secondary)]">{label}</dt>
      <dd className="text-right font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cards

function CardHeading({ id, title, action }: { id: string; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={id} className="text-h3">
        {title}
      </h2>
      {action}
    </div>
  );
}

const SMALL_HIT_AREA = "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2";

type FormPanel = { mode: "new" } | { mode: "edit"; formId: string };

/**
 * "Tüm sorular · 1–5 ölçeklendirme · Çoktan seçmeli · Açık uçlu" (071): filter pills in
 * the Form card's heading, between the title and "Yeni form hazırla"; on a narrow
 * screen they wrap under the title. One is pressed at a time.
 */
export function FormTypeFilterButtons({
  value,
  onChange,
}: {
  value: QuestionTypeFilter;
  onChange(filter: QuestionTypeFilter): void;
}) {
  return (
    <div
      role="group"
      aria-label={QUESTION_TYPE_FILTER_MESSAGES.group}
      data-slot="form-type-filter"
      className="order-last flex basis-full flex-wrap gap-2 sm:order-none sm:basis-auto"
    >
      {QUESTION_TYPE_FILTERS.map((filter) => (
        <button
          key={filter.key}
          type="button"
          aria-pressed={value === filter.key}
          onClick={() => onChange(filter.key)}
          className={pillClass(value === filter.key, SMALL_HIT_AREA)}
        >
          {filter.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Under the filter (071): "Bu tipte sorusu olan form yok." when no form is left, and
 * a line for a selected form the filter hides (it stays selected; "Tüm soruları
 * göster" brings it back).
 */
export function FormFilterNotice({
  empty,
  hiddenSelectionNames,
  onShowAll,
}: {
  empty: boolean;
  /** The selected forms the filter hides (075: there can be several). */
  hiddenSelectionNames: readonly string[];
  onShowAll(): void;
}) {
  return (
    <>
      {empty ? (
        <p role="status" className="text-sm text-[var(--text-secondary)]">
          {QUESTION_TYPE_FILTER_MESSAGES.empty}
        </p>
      ) : null}
      {hiddenSelectionNames.length > 0 ? (
        <p
          data-slot="hidden-selected-form"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--text-secondary)]"
        >
          <span>
            {hiddenSelectionNames.length === 1 ? "Seçili form" : "Seçili formlar"}:{" "}
            <span className="font-semibold text-[var(--text-primary)]">{hiddenSelectionNames.join(", ")}</span> (bu
            filtrede gizli)
          </span>
          <button
            type="button"
            onClick={onShowAll}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), SMALL_HIT_AREA)}
          >
            {QUESTION_TYPE_FILTER_MESSAGES.showAll}
          </button>
        </p>
      ) : null}
    </>
  );
}

function FormCard({
  data,
  state,
  initialPanel,
  initialPreviewFormId,
  onSelect,
  onSaveCustom,
  onSaveEdit,
  onRemove,
}: {
  data: StandaloneCreateData;
  state: StandaloneState;
  initialPanel: FormPanel | null;
  initialPreviewFormId: string | null;
  onSelect(id: string): void;
  onSaveCustom(form: StandaloneCustomForm): void;
  onSaveEdit(formId: string, form: StandaloneCustomForm): void;
  onRemove(formId: string): void;
}) {
  const name = useId();
  const headingId = useId();
  const panelId = useId();
  const previewId = useId();
  // "Yeni form hazırla" and "Düzenle" open a panel in this card (053, 054): the page stays here.
  const [panel, setPanel] = useState<FormPanel | null>(() =>
    initialPanel?.mode === "edit" && formEditStart(state, data, initialPanel.formId) === null
      ? { mode: "new" }
      : initialPanel,
  );
  const [previewFormId, setPreviewFormId] = useState<string | null>(initialPreviewFormId);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  // "Tüm sorular · 1–5 ölçeklendirme · Çoktan seçmeli · Açık uçlu" (071): this screen only, not in the draft.
  const [typeFilter, setTypeFilter] = useState<QuestionTypeFilter>("all");
  const forms = filterFormsByQuestionType(state, data, typeFilter);
  // Selected forms the filter hides stay selected (the summary keeps them); a line says so.
  const hiddenSelection = selectedForms(state, data).filter((form) => !forms.some((shown) => shown.id === form.id));
  const editStart = panel?.mode === "edit" ? formEditStart(state, data, panel.formId) : null;
  const editedForm = panel?.mode === "edit" ? data.forms.find((form) => form.id === panel.formId) : undefined;
  const preview = previewFormId === null ? null : standaloneFormPreview(state, data, previewFormId);

  function openPanel(next: FormPanel | null) {
    setPreviewFormId(null);
    setPanel(next);
  }

  return (
    <section aria-labelledby={headingId} className={CARD_CLASS}>
      <CardHeading
        id={headingId}
        title="Form"
        action={
          <>
            <FormTypeFilterButtons value={typeFilter} onChange={setTypeFilter} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={SMALL_HIT_AREA}
              aria-expanded={panel?.mode === "new"}
              aria-controls={panel?.mode === "new" ? panelId : undefined}
              onClick={() => openPanel(panel?.mode === "new" ? null : { mode: "new" })}
            >
              <Plus aria-hidden="true" />
              {NEW_FORM_LABEL}
            </Button>
          </>
        }
      />
      <FormFilterNotice
        empty={forms.length === 0}
        hiddenSelectionNames={hiddenSelection.map((form) => form.name)}
        onShowAll={() => setTypeFilter("all")}
      />
      {/* 075: several forms can be selected (check boxes); each selected card has its strip. */}
      <div role="group" aria-labelledby={headingId} hidden={forms.length === 0} className="grid gap-3 sm:grid-cols-2">
        {forms.map((form) => {
          const checked = state.formIds.includes(form.id);
          return (
            <RadioCard
              key={form.id}
              multiple
              name={name}
              value={form.id}
              checked={checked}
              onChange={() => {
                // A form taken out of the selection closes its own edit panel or preview.
                if (checked && panel?.mode === "edit" && panel.formId === form.id) setPanel(null);
                if (checked && previewFormId === form.id) setPreviewFormId(null);
                onSelect(form.id);
              }}
              title={form.name}
              description={`${form.description} · ${questionCountLabel(form.questionCount)}${
                form.id === INVENTORY_FORM_ID ? ` · ${INVENTORY_ALONE_NOTE}` : ""
              }`}
              actions={
                checked ? (
                  <FormActionStrip
                    formName={form.name}
                    editing={panel?.mode === "edit" && panel.formId === form.id}
                    previewing={previewFormId === form.id}
                    panelId={panelId}
                    previewId={previewId}
                    onEdit={() =>
                      openPanel(panel?.mode === "edit" && panel.formId === form.id ? null : { mode: "edit", formId: form.id })
                    }
                    onPreview={() => {
                      setPanel(null);
                      setPreviewFormId((current) => (current === form.id ? null : form.id));
                    }}
                    onRemove={() => setRemoving({ id: form.id, name: form.name })}
                  />
                ) : null
              }
            />
          );
        })}
      </div>

      {panel?.mode === "new" ? (
        <CustomFormPanel
          key="new"
          id={panelId}
          initial={null}
          title="Yeni form"
          submitLabel="Formu ekle"
          takenNames={takenFormNames(state, data, null)}
          pickerRelation={formPickerRelation(null, firstSubject(state))}
          onCancel={() => setPanel(null)}
          onSubmit={(form) => {
            onSaveCustom(form);
            setPanel(null);
          }}
        />
      ) : null}
      {panel?.mode === "edit" && editStart ? (
        <CustomFormPanel
          // A fresh panel for each form: its fields start from the props.
          key={`edit:${panel.formId}`}
          id={panelId}
          initial={editStart}
          title={isCustomFormId(panel.formId) ? "Özel formu düzenle" : `${editedForm?.name ?? "Formu"} formunu düzenle`}
          note={
            isCustomFormId(panel.formId)
              ? undefined
              : editStart.questionIds.length === 0
                ? `${READY_FORM_EDIT_NOTE} ${NO_BANK_QUESTIONS_NOTE}`
                : READY_FORM_EDIT_NOTE
          }
          submitLabel="Formu güncelle"
          takenNames={takenFormNames(state, data, panel.formId)}
          pickerRelation={formPickerRelation(panel.formId, firstSubject(state))}
          onCancel={() => setPanel(null)}
          onSubmit={(form) => {
            onSaveEdit(panel.formId, form);
            setPanel(null);
          }}
        />
      ) : null}

      {preview ? (
        <div
          id={previewId}
          data-slot="standalone-form-preview"
          className="flex flex-col gap-4 border-t border-[var(--border-default)] pt-4"
        >
          {preview.questionIds ? (
            // The compact preview (057); the sprint wizard has its own (Kontrol step).
            <StandaloneFormPreview
              // Another form (or a changed copy) is another preview: its questions load again.
              key={`${previewFormId}:${JSON.stringify(preview.questionIds)}`}
              typeKey={preview.typeKey}
              questionIds={preview.questionIds}
              picked={preview.picked}
              label={preview.label}
              // A form's picked questions are read with every relation (060); a ready form as the wizard reads it.
              load={preview.picked ? loadStandaloneFormPreviewAction : loadSprintWizardFormPreviewAction}
              onClose={() => setPreviewFormId(null)}
            />
          ) : (
            <NoCompactPreview label={preview.label} onClose={() => setPreviewFormId(null)} />
          )}
        </div>
      ) : null}

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Form listeden kaldırılsın mı?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing
                ? isCustomFormId(removing.id)
                  ? `“${removing.name}” özel formu silinir.`
                  : `“${removing.name}” yalnız bu değerlendirmenin listesinden kaldırılır; hazır form silinmez.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="ghost">Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              onClick={() => {
                if (removing) {
                  if (panel?.mode === "edit" && panel.formId === removing.id) setPanel(null);
                  if (previewFormId === removing.id) setPreviewFormId(null);
                  onRemove(removing.id);
                }
                setRemoving(null);
              }}
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

const STRIP_BUTTON_CLASS = cn(
  SMALL_HIT_AREA,
  "inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-field)] px-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] aria-expanded:text-[var(--text-primary)] [&_svg]:size-4",
);

/** "Düzenle · Önizle · Sil" under the selected form card (054); outside the radio's label. */
function FormActionStrip({
  formName,
  editing,
  previewing,
  panelId,
  previewId,
  onEdit,
  onPreview,
  onRemove,
}: {
  formName: string;
  editing: boolean;
  previewing: boolean;
  panelId: string;
  previewId: string;
  onEdit(): void;
  onPreview(): void;
  onRemove(): void;
}) {
  return (
    <div
      role="group"
      aria-label={`${formName} formu işlemleri`}
      data-slot="form-action-strip"
      className="mx-4 flex flex-wrap items-center gap-1 border-t border-[var(--border-default)] py-1.5"
    >
      <button
        type="button"
        className={STRIP_BUTTON_CLASS}
        aria-label={`${formName} formunu düzenle`}
        aria-expanded={editing}
        aria-controls={editing ? panelId : undefined}
        onClick={onEdit}
      >
        <Pencil aria-hidden="true" />
        {FORM_ACTION_LABELS.edit}
      </button>
      <button
        type="button"
        className={STRIP_BUTTON_CLASS}
        aria-label={`${formName} formunu önizle`}
        aria-expanded={previewing}
        aria-controls={previewing ? previewId : undefined}
        onClick={onPreview}
      >
        <Eye aria-hidden="true" />
        {FORM_ACTION_LABELS.preview}
      </button>
      <button
        type="button"
        className={STRIP_BUTTON_CLASS}
        aria-label={`${formName} formunu sil`}
        aria-haspopup="dialog"
        onClick={onRemove}
      >
        <Trash2 aria-hidden="true" />
        {FORM_ACTION_LABELS.remove}
      </button>
    </div>
  );
}

/**
 * The custom form panel (053): "Form adı" and questions picked from the question
 * bank (Efe's QuestionBankPicker). "Formu ekle" checks them with customFormSchema.
 */
export function CustomFormPanel({
  id,
  initial,
  title,
  note,
  submitLabel,
  takenNames = [],
  pickerRelation,
  onCancel,
  onSubmit,
}: {
  id: string;
  /** The form being edited (054: also a ready form's name and questions); null for a new one. */
  initial: { name: string; questionIds: readonly string[] } | null;
  title: string;
  /** A line under the title (054: a ready form's copy is for this evaluation only). */
  note?: string;
  submitLabel: string;
  /** Names of the list's other forms (067): "Bu adda bir form zaten var." */
  takenNames?: readonly string[];
  /** The bank picker's starting relation. */
  pickerRelation: RaterType | null;
  onCancel(): void;
  onSubmit(form: StandaloneCustomForm): void;
}) {
  const headingId = useId();
  const nameId = useId();
  const questionsId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [questionIds, setQuestionIds] = useState<string[]>(() => [...(initial?.questionIds ?? [])]);
  const [errors, setErrors] = useState<{ name?: string; questionIds?: string }>({});
  const [pickerOpen, setPickerOpen] = useState(false);

  function submit() {
    const result = validateCustomForm({ name, questionIds }, takenNames);
    if (!result.ok) {
      setErrors(result.fieldErrors);
      return;
    }
    onSubmit(result.data);
  }

  return (
    <div
      id={id}
      role="region"
      aria-labelledby={headingId}
      data-slot="custom-form-panel"
      className="flex flex-col gap-4 border-t border-[var(--border-default)] pt-4"
    >
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="text-base font-semibold">
          {title}
        </h3>
        {note ? <p className="text-sm text-[var(--text-secondary)]">{note}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={nameId} className="text-sm font-semibold">
          Form adı
        </label>
        <Input
          id={nameId}
          value={name}
          maxLength={CUSTOM_FORM_NAME_MAX_LENGTH}
          placeholder="Ör. Sunum değerlendirmesi"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setErrors((current) => ({ ...current, name: undefined }));
          }}
        />
        <FieldError id={`${nameId}-error`}>{errors.name}</FieldError>
      </div>
      <div className="flex flex-col gap-1.5">
        <p id={questionsId} className="text-sm font-semibold">
          Sorular
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-[var(--text-secondary)]" aria-live="polite">
            {questionIds.length > 0 ? `${questionIds.length} soru seçildi` : "Henüz soru seçilmedi."}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={SMALL_HIT_AREA}
            aria-describedby={errors.questionIds ? `${questionsId}-error` : undefined}
            onClick={() => setPickerOpen(true)}
          >
            Soru havuzundan seç
          </Button>
        </div>
        <FieldError id={`${questionsId}-error`}>{errors.questionIds}</FieldError>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Vazgeç
        </Button>
        <Button type="button" variant="secondary" onClick={submit}>
          {submitLabel}
        </Button>
      </div>
      {pickerOpen ? (
        <QuestionBankPicker
          open
          onOpenChange={setPickerOpen}
          relations={bankPickerRelations(pickerRelation)}
          selectedIds={questionIds}
          onConfirm={(ids) => {
            setQuestionIds(ids);
            setErrors((current) => ({ ...current, questionIds: undefined }));
          }}
          title="Soru seç · Özel form"
        />
      ) : null}
    </div>
  );
}

function AudienceCard({
  data,
  state,
  onChange,
}: {
  data: StandaloneCreateData;
  state: StandaloneState;
  onChange(patch: Partial<StandaloneState>): void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={CARD_CLASS}>
      <CardHeading id={headingId} title="Dolduracak kişiler" />
      <div role="group" aria-label="Dolduracak kişiler" className={cn(SEGMENTED_RAIL_CLASS, "flex w-full flex-wrap")}>
        {AUDIENCE_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={state.audienceMode === mode}
            onClick={() => onChange({ audienceMode: mode })}
            className={segmentedButtonClass(state.audienceMode === mode, "min-h-11 flex-1 justify-center")}
          >
            {AUDIENCE_MODE_LABELS[mode]}
          </button>
        ))}
      </div>

      {state.audienceMode === "sprint" ? (
        <ChipPicker
          label="Sprintler"
          options={data.sprints.map((sprint) => ({ id: sprint.id, label: sprint.label }))}
          selected={state.sprintIds}
          onChange={(sprintIds) => onChange(chooseSprints(state, data, sprintIds))}
          empty="Bu dönemde sprint yok."
        />
      ) : null}
      {state.audienceMode === "squad" ? (
        // 076: a sprint first (the same chips as "Sprint seç", one shared choice), then its squads.
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Sprint</p>
            <ChipPicker
              label="Sprint"
              options={data.sprints.map((sprint) => ({ id: sprint.id, label: sprint.label }))}
              selected={state.sprintIds}
              onChange={(sprintIds) => onChange(chooseSprints(state, data, sprintIds))}
              empty="Bu dönemde sprint yok."
            />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Ekip</p>
            <ChipPicker
              label="Ekip"
              // Without a sprint every squad is shown, off (an older draft's choice stays visible).
              options={(state.sprintIds.length === 0 ? data.squads : squadsOfSprints(state.sprintIds, data)).map(
                (squad) => ({ id: squad.id, label: `${squad.name} · ${squad.memberIds.length}` }),
              )}
              selected={state.squadIds}
              disabled={state.sprintIds.length === 0}
              onChange={(squadIds) => onChange({ squadIds })}
              empty={state.sprintIds.length === 0 ? "Bu dönemde ekip yok." : "Seçilen sprintlerde ekip yok."}
            />
            {state.sprintIds.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">{SPRINT_FIRST_MESSAGE}</p>
            ) : null}
          </div>
        </div>
      ) : null}
      {state.audienceMode === "person" ? (
        <PersonPicker
          people={data.people}
          selected={state.personIds}
          onChange={(personIds) => onChange({ personIds })}
        />
      ) : null}
      {state.audienceMode === "mentors" ? (
        <p className="text-sm text-[var(--text-secondary)]">
          {data.mentors.length > 0 ? `${data.mentors.length} mentor: ${data.mentors.map((m) => m.name).join(", ")}` : "Mentor rolünde kimse yok."}
        </p>
      ) : null}
    </section>
  );
}

export const NAME_AND_DATES_TITLE = "Ad ve süre";
export const NAME_AND_DATES_DESCRIPTION = "Değerlendirmenin adı ve açık kalacağı tarihler";

/** The small rounded pills of the "Öneri:" row (055). */
const PILL_CLASS = cn(
  "inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-3.5 [&_svg]:shrink-0",
);
/** A suggestion button: 44px hit area around the 32px pill. */
const SUGGESTION_PILL_CLASS = cn(SMALL_HIT_AREA, PILL_CLASS);

function NameAndDatesCard({
  data,
  state,
  onChange,
}: {
  data: StandaloneCreateData;
  state: StandaloneState;
  onChange(patch: Partial<StandaloneState>): void;
}) {
  const headingId = useId();
  const descriptionId = useId();
  const nameId = useId();
  const counterId = useId();
  const suggestionsId = useId();
  const sprintSelectId = useId();
  const startId = useId();
  const endId = useId();
  // Only a name over 60 is shown here (an older draft); an empty name is in the summary's list.
  const nameTooLong = evaluationNameError(state.name) === STANDALONE_NAME_MESSAGES.tooLong;
  const endError = endsBeforeStart(state);
  const shownSprint = suggestionSprint(state, data.sprints);
  const pickedSprint = nameSprint(state.name, data.sprints);

  return (
    <section aria-labelledby={headingId} aria-describedby={descriptionId} className={CARD_CLASS}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-card)] bg-[var(--accent-subtle)] text-[var(--accent-text)]"
        >
          <CalendarDays className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={headingId} className="text-h3">
            {NAME_AND_DATES_TITLE}
          </h2>
          <p id={descriptionId} className="text-sm text-[var(--text-secondary)]">
            {NAME_AND_DATES_DESCRIPTION}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={nameId} className="text-sm font-semibold">
            Değerlendirme adı
          </label>
          <span id={counterId} data-slot="name-counter" className="text-xs text-[var(--text-secondary)] tabular-nums">
            {nameCounterLabel(state.name)}
          </span>
        </div>
        <Input
          id={nameId}
          value={state.name}
          maxLength={STANDALONE_NAME_MAX_LENGTH}
          placeholder="Form seçince önerilen ad gelir"
          aria-invalid={nameTooLong || undefined}
          aria-describedby={nameTooLong ? `${counterId} ${nameId}-error` : counterId}
          onChange={(event) => onChange({ name: event.target.value, nameEdited: true })}
        />
        <FieldError id={`${nameId}-error`}>{nameTooLong ? STANDALONE_NAME_MESSAGES.tooLong : undefined}</FieldError>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span id={suggestionsId} className="text-sm text-[var(--text-secondary)]">
            Öneri:
          </span>
          <div role="group" aria-labelledby={suggestionsId} className="flex flex-wrap items-center gap-2">
            {NAME_SUGGESTIONS.map((word) => (
              <button
                key={word}
                type="button"
                className={SUGGESTION_PILL_CLASS}
                aria-label={`Ada “${word}” ekle`}
                disabled={!canAppendNameSuggestion(state.name, word)}
                onClick={() => onChange({ name: appendNameSuggestion(state.name, word), nameEdited: true })}
              >
                <Plus aria-hidden="true" />
                {word}
              </button>
            ))}
            {shownSprint ? (
              // The existing pill pattern (period-overview-filter-pills): a real <select>
              // lies transparent over the pill, so the keyboard opens the native list.
              <div
                data-slot="sprint-suggestion"
                // No ::after hit area here: it would lie over the select; the select is 44px high itself.
                className={cn(
                  PILL_CLASS,
                  "relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--accent-default)]",
                )}
              >
                <label htmlFor={sprintSelectId} className="sr-only">
                  Ada sprint ekle
                </label>
                <span aria-hidden="true">{shownSprint.suggestion}</span>
                <ChevronDown aria-hidden="true" className="text-[var(--text-secondary)]" />
                <select
                  id={sprintSelectId}
                  value={pickedSprint ? String(pickedSprint.id) : ""}
                  onChange={(event) => {
                    const sprint = data.sprints.find((item) => String(item.id) === event.target.value);
                    if (!sprint) return;
                    onChange({ name: applySprintSuggestion(state.name, sprint, data.sprints), nameEdited: true });
                  }}
                  className="absolute inset-x-0 top-1/2 h-11 w-full -translate-y-1/2 cursor-pointer appearance-none opacity-0"
                >
                  <option value="" disabled>
                    Sprint seç
                  </option>
                  {data.sprints.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {sprint.suggestion}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div role="group" aria-label="Hızlı süre" className="flex flex-wrap gap-2">
        {QUICK_DURATIONS.map((duration) => (
          <Button
            key={duration.days}
            type="button"
            variant="outline"
            size="sm"
            className={SMALL_HIT_AREA}
            onClick={() => onChange(applyQuickDuration(state, duration.days, istanbulToday()))}
          >
            {duration.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
        <DateTimeBox
          id={startId}
          icon={Play}
          label="Açılış"
          date={state.startsOn}
          time={state.startsTime}
          onDate={(startsOn) => onChange({ startsOn })}
          onTime={(startsTime) => onChange({ startsTime })}
        />
        <ArrowRight aria-hidden="true" className="size-5 shrink-0 rotate-90 self-center text-[var(--text-secondary)] sm:rotate-0" />
        <DateTimeBox
          id={endId}
          icon={Flag}
          label="Bitiş"
          date={state.endsOn}
          time={state.endsTime}
          minDate={state.startsOn || undefined}
          errorId={endError ? `${endId}-error` : undefined}
          onDate={(endsOn) => onChange({ endsOn })}
          onTime={(endsTime) => onChange({ endsTime })}
        />
      </div>
      {endError ? (
        <StatusMessage id={`${endId}-error`} variant="error">
          {END_AFTER_START_MESSAGE}
        </StatusMessage>
      ) : null}
    </section>
  );
}

/** One of the "Açılış → Bitiş" boxes: an icon label, then the date and the time side by side. */
function DateTimeBox({
  id,
  icon: Icon,
  label,
  date,
  time,
  minDate,
  errorId,
  onDate,
  onTime,
}: {
  id: string;
  icon: LucideIcon;
  label: string;
  date: string;
  time: string;
  minDate?: string;
  /** The "Bitiş, açılıştan sonra olmalı" message, when shown. */
  errorId?: string;
  onDate(value: string): void;
  onTime(value: string): void;
}) {
  const timeId = `${id}-time`;
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      data-slot="date-time-box"
      className="flex min-w-0 flex-1 flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--border-card)] p-3"
    >
      <label
        id={`${id}-label`}
        htmlFor={id}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
      >
        <Icon aria-hidden="true" className="size-3.5" />
        {label}
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,7rem)] gap-2">
        <Input
          id={id}
          type="date"
          value={date}
          min={minDate}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
          onChange={(event) => onDate(event.target.value)}
        />
        <label htmlFor={timeId} className="sr-only">
          {`${label} saati`}
        </label>
        <Input
          id={timeId}
          type="time"
          value={time}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
          onChange={(event) => onTime(event.target.value)}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pieces

function RadioCard({
  name,
  value,
  checked,
  onChange,
  title,
  description,
  actions = null,
  multiple = false,
}: {
  /** 075: a check box (several can be selected) instead of a radio button; same place and size. */
  multiple?: boolean;
  name: string;
  value: string;
  checked: boolean;
  onChange(): void;
  title: string;
  description: string;
  /** Buttons under the card (054), outside the label so they never change the choice. */
  actions?: ReactNode;
}) {
  return (
    <div
      data-slot="radio-card"
      data-checked={checked || undefined}
      className={cn(
        "flex flex-col rounded-[var(--radius-card)] border transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-[var(--accent-default)]",
        checked
          ? "border-[var(--bg-inverse)] bg-[var(--accent-subtle)]"
          : "border-[var(--border-card)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]",
      )}
    >
      <label className="relative flex min-h-11 flex-1 cursor-pointer flex-col gap-1 p-4 pr-11">
        <input
          type={multiple ? "checkbox" : "radio"}
          name={name}
          value={value}
          checked={checked}
          onChange={onChange}
          className="sr-only"
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-4 right-4 grid size-5 place-items-center border-2",
            // A square box with a tick for a check box (4px); a circle for a radio button.
            multiple ? "rounded-[var(--radius-button)]" : "rounded-full",
            checked ? "border-[var(--bg-inverse)] bg-[var(--bg-inverse)]" : "border-[var(--border-strong)] bg-[var(--bg-page)]",
          )}
        >
          {checked ? (
            multiple ? (
              <Check data-slot="check-mark" className="size-3.5 text-[var(--text-on-inverse)]" strokeWidth={3} />
            ) : (
              <span className="size-2 rounded-full bg-[var(--text-on-inverse)]" />
            )
          ) : null}
        </span>
        <span className="font-semibold text-[var(--text-primary)]">{title}</span>
        <span className="text-sm text-[var(--text-secondary)]">{description}</span>
      </label>
      {actions}
    </div>
  );
}

function ChipPicker<T extends number>({
  label,
  options,
  selected,
  onChange,
  empty,
  disabled = false,
}: {
  label: string;
  options: { id: T; label: string }[];
  selected: readonly T[];
  onChange(next: T[]): void;
  empty: string;
  /** Every chip off (076: squads before a sprint is chosen). */
  disabled?: boolean;
}) {
  if (options.length === 0) return <p className="text-sm text-[var(--text-secondary)]">{empty}</p>;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = selected.includes(option.id);
        return (
          <Chip
            key={option.id}
            selected={isSelected}
            disabled={disabled}
            className="relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2"
            onClick={() =>
              onChange(isSelected ? selected.filter((id) => id !== option.id) : [...selected, option.id])
            }
          >
            {option.label}
          </Chip>
        );
      })}
    </div>
  );
}

function PersonPicker({
  people,
  selected,
  onChange,
}: {
  people: readonly StandalonePerson[];
  selected: readonly string[];
  onChange(next: string[]): void;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const shown = filterPeople(people, query);
  // "Hepsini seç" (053): only the people the search shows; all of them selected → "Seçimi kaldır".
  const allSelected = allShownSelected(selected, shown);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={searchId} className="text-sm font-semibold">
        Kişi ara
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          id={searchId}
          type="search"
          value={query}
          placeholder="Ad ya da ekip"
          className="sm:flex-1"
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(SMALL_HIT_AREA, "self-start sm:self-auto")}
          disabled={shown.length === 0}
          onClick={() => onChange(toggleShownPeople(selected, shown))}
        >
          {selectAllPeopleLabel(allSelected)}
        </Button>
      </div>
      <p className="text-xs text-[var(--text-secondary)]" aria-live="polite">
        {selected.length} kişi seçildi
      </p>
      <ul className="flex max-h-72 flex-col overflow-y-auto rounded-[var(--radius-field)] border border-[var(--border-default)]">
        {shown.length === 0 ? (
          <li className="p-3 text-sm text-[var(--text-secondary)]">Eşleşen kişi yok.</li>
        ) : (
          shown.map((person) => {
            const isSelected = selected.includes(person.id);
            return (
              <li key={person.id} className="border-b border-[var(--border-default)] last:border-b-0">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-[var(--accent-default)]">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() =>
                      onChange(isSelected ? selected.filter((id) => id !== person.id) : [...selected, person.id])
                    }
                    className="size-5 accent-[var(--bg-inverse)]"
                  />
                  <span className="flex-1 text-sm">{person.name}</span>
                  {person.squadName ? (
                    <span className="text-xs text-[var(--text-secondary)]">{person.squadName}</span>
                  ) : null}
                </label>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
