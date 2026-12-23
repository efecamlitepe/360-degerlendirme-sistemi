"use client";

// "Envanter testi oluştur" (047): a three step wizard (Sorular · Katılımcılar · Özet) for the
// active sprint. The sprint's next inventory decides the kind: for a baseline the questions are
// picked from the set (and new ones can be added), an end inventory shows the baseline's. Rules:
// inventory-create.ts. "Taslak kaydet" keeps the wizard as a draft; "Formu gönder" makes the
// inventory periods, assigns the form to the selected people and opens it (inventory-send.ts).
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ClipboardList, Plus, Send } from "lucide-react";
import { cn } from "cn";
import { BackLink } from "@/components/ui-kit/back-link";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import { PageHeader } from "@/components/ui-kit/page-header";
import { SectionCard } from "@/components/ui-kit/section-card";
import { LinkButton } from "@/components/ui-kit/link-button";
import { InventoryQuestionForm } from "@/features/inventory-questions/inventory-question-form";

import { assignInventoryAction, createPeriodAction, startPeriodAction, updatePeriodAction } from "./actions";
import { inventoryDraftSnapshot, restoreInventoryDraft } from "./create-flow-drafts";
import { DeletePeriodButton } from "./delete-period-button";
import { DraftConflictNotice, DraftSaveStatusText } from "./draft-save-status";
import { DRAFTS_PATH, type OpenedDraft } from "./evaluation-drafts";
import { useDraftAutosave } from "./use-draft-autosave";
import {
  advanceBlocker,
  allParticipantIds,
  chosenQuestions,
  clampInventoryStep,
  DRAFT_HINT,
  draftReuseNote,
  hasFixedQuestions,
  LEFT_OVER_NOTE,
  namedDrafts,
  UNUSED_DRAFTS_NOTE,
  unusedDrafts,
  type UnusedDraft,
  INVENTORY_CREATE_STEPS,
  INVENTORY_CREATE_TITLE,
  INVENTORY_SOURCE_LABELS,
  inventoryBackLink,
  inventorySaveability,
  inventorySummary,
  initialInventoryState,
  nextStepIndex,
  previousStepIndex,
  scheduleErrors,
  selectedCount,
  selectionCountText,
  SEND_HINT,
  toggleAllQuestions,
  toggleAllSelection,
  toggleParticipant,
  type InventoryCreateData,
  type InventoryCreateState,
  type InventoryDraftPlan,
  type InventoryPhase,
  type InventoryQuestion,
} from "./inventory-create";
import { INVENTORY_SEND_MESSAGES, sendInventory, type InventorySendOutcome } from "./inventory-send";
import { PERIOD_LIST_PATH } from "./period-list-filters";
import { sprintPageHref } from "./sprint-page";

/** Result line of "Taslak kaydet", or of a send that broke off. */
type Notice = "draftSaved" | "draftFailed" | "sendFailed";

type OpenPhase = Extract<InventoryPhase, { kind: "open" }>;

export type InventoryCreateScreenProps = {
  data: InventoryCreateData;
  /** The program period's inventory question set. */
  questions: InventoryQuestion[];
  /** Tests only. */
  initialState?: InventoryCreateState;
  now?: Date;
  /** A half finished wizard opened from "Taslak değerlendirmeler" (?taslak=<id>). */
  draft?: OpenedDraft<"inventory"> | null;
};

export function InventoryCreateScreen(props: InventoryCreateScreenProps) {
  // Kept from the first render: right after sending, the refreshed data says the baseline is open now,
  // and the result must stay on the screen.
  const [phase, setPhase] = useState(props.data.phase);
  if (phase.kind === "blocked") return <BlockedScreen data={props.data} phase={phase} />;

  function dropDraft(periodId: string) {
    if (phase.kind !== "open") return;
    // The wizard was only about the left over drafts: what comes next is decided again.
    if (phase.leftOver) window.location.reload();
    else setPhase({ ...phase, drafts: phase.drafts?.filter((item) => item.periodId !== periodId) });
  }
  return <InventoryWizard {...props} data={{ ...props.data, phase }} phase={phase} onDraftDeleted={dropDraft} />;
}

function BlockedScreen({ data, phase }: { data: InventoryCreateData; phase: Extract<InventoryPhase, { kind: "blocked" }> }) {
  const back = inventoryBackLink(data.iteration);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <BackLink href={back.href}>{back.label}</BackLink>
      <PageHeader title={INVENTORY_CREATE_TITLE} description={phase.sprint?.label ?? data.iteration?.name.trim() ?? null} />
      <EmptyState
        icon={<ClipboardList />}
        title="Şu an yeni envanter açılamaz"
        description={phase.reason}
        action={
          phase.sprint ? (
            <Link href={sprintPageHref(phase.sprint.id, data.iteration?.id ?? null)} className={buttonVariants({ variant: "outline" })}>
              Sprint sayfasına git
            </Link>
          ) : undefined
        }
      />
    </div>
  );
}

function InventoryWizard({
  data,
  phase,
  questions,
  initialState,
  now,
  draft = null,
  onDraftDeleted,
}: InventoryCreateScreenProps & { phase: OpenPhase; onDraftDeleted(periodId: string): void }) {
  const [state, setState] = useState<InventoryCreateState>(
    () => (draft ? restoreInventoryDraft(draft, data, now) : null) ?? initialState ?? initialInventoryState(data, now),
  );
  // Taslak değerlendirmeler (Efe, 21 Ara): kept as a draft while it is half finished.
  const drafts = useDraftAutosave({ kind: "inventory", draft, snapshot: inventoryDraftSnapshot(state, data) });
  const [busy, setBusy] = useState<"draft" | "send" | null>(null);
  const [outcome, setOutcome] = useState<InventorySendOutcome | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const movedRef = useRef(false);
  const back = inventoryBackLink(data.iteration);
  const stepIndex = clampInventoryStep(state.stepIndex);
  const step = INVENTORY_CREATE_STEPS[stepIndex];
  const chosen = chosenQuestions(phase, questions, state.questionBodies);
  const selected = selectedCount(data, state.selectedIds);
  const progress = { questionCount: chosen.length, selected };
  const blocker = advanceBlocker(step.id, progress);

  // After a step change, move focus to the new step (not on first render).
  useEffect(() => {
    if (movedRef.current) stepRef.current?.focus();
  }, [stepIndex]);

  function update(patch: Partial<InventoryCreateState>) {
    // After a send that made periods the result stays: the wizard is finished.
    if (!outcome?.createdCount) setOutcome(null);
    setNotice(null);
    setState((current) => ({ ...current, ...patch }));
  }

  function goTo(index: number) {
    movedRef.current = true;
    update({ stepIndex: index });
  }

  async function saveDraft() {
    if (busy !== null) return;
    setBusy("draft");
    setOutcome(null);
    setNotice(null);
    try {
      setNotice((await drafts.saveNow()) ? "draftSaved" : "draftFailed");
    } catch {
      setNotice("draftFailed");
    } finally {
      setBusy(null);
    }
  }

  async function send(plan: readonly InventoryDraftPlan[]) {
    if (busy !== null) return;
    setBusy("send");
    setOutcome(null);
    setNotice(null);
    try {
      const result = await sendInventory(plan, {
        createPeriod: createPeriodAction,
        updatePeriod: updatePeriodAction,
        assign: assignInventoryAction,
        startPeriod: startPeriodAction,
      });
      setOutcome(result);
      // Periods were made: the half finished draft is done (best effort).
      if (result.createdCount > 0) void drafts.complete().catch(() => {});
    } catch {
      setNotice("sendFailed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <BackLink href={back.href}>{back.label}</BackLink>
      <PageHeader
        title={INVENTORY_CREATE_TITLE}
        description={`${INVENTORY_SOURCE_LABELS[phase.source]} · ${phase.sprint.label}`}
        actions={<DraftSaveStatusText status={drafts.status} />}
      />
      <InventoryStepBar currentIndex={stepIndex} />
      <DraftConflictNotice
        status={drafts.status}
        onReload={drafts.reload}
        onSaveAsNew={() => void drafts.saveAsNew()}
      />

      {phase.leftOver && !outcome?.createdCount ? (
        <DraftListNotice note={LEFT_OVER_NOTE} drafts={namedDrafts(data, phase)} onDeleted={onDraftDeleted} />
      ) : null}

      {/* Focus target after a step change: the card's heading is read first. */}
      <div ref={stepRef} tabIndex={-1} data-step={step.id} className="flex flex-col gap-5 outline-none">
        {step.id === "questions" && (
          <QuestionsStep data={data} phase={phase} questions={questions} chosen={chosen} state={state} onChange={update} />
        )}

        {step.id === "participants" && (
          <ParticipantsStep data={data} state={state} onChange={update} />
        )}

        {step.id === "review" && (
          <ReviewStep
            data={data}
            phase={phase}
            state={state}
            chosen={chosen}
            now={now}
            onChange={update}
            busy={busy}
            outcome={outcome}
            notice={notice}
            onBack={() => goTo(previousStepIndex(stepIndex))}
            onSaveDraft={saveDraft}
            onSend={send}
            onDraftDeleted={onDraftDeleted}
          />
        )}
      </div>

      {step.id !== "review" && (
        <div className="flex flex-wrap items-center gap-3">
          {stepIndex > 0 ? (
            <Button type="button" variant="outline" onClick={() => goTo(previousStepIndex(stepIndex))}>
              <ArrowLeft aria-hidden="true" />
              Geri
            </Button>
          ) : null}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
            {blocker ? (
              <p id="inventory-next-blocker" className="text-sm text-[var(--text-secondary)]">
                {blocker}
              </p>
            ) : null}
            <Button
              type="button"
              disabled={blocker !== null}
              aria-describedby={blocker ? "inventory-next-blocker" : undefined}
              onClick={() => goTo(nextStepIndex(stepIndex, progress))}
            >
              İleri
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Drafts that hold back the end inventory; one that is not wanted can be deleted here. */
function DraftListNotice({
  note,
  drafts,
  onDeleted,
}: {
  note: string;
  drafts: readonly UnusedDraft[];
  onDeleted(periodId: string): void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <StatusMessage variant="warning" appearance="box">
        {note}
      </StatusMessage>
      <ul className="flex flex-col divide-y divide-[var(--border-default)]">
        {drafts.map((draft) => (
          <li key={draft.periodId} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="text-sm font-semibold">{draft.squadName}</span>
            <DeletePeriodButton
              periodId={draft.periodId}
              periodName={`${draft.squadName} başlangıç envanteri taslağı`}
              periodNameAccusative={`${draft.squadName} başlangıç envanteri taslağını`}
              trigger={{ label: "Taslağı sil", variant: "outline" }}
              triggerClassName="min-h-11"
              onDeleted={() => onDeleted(draft.periodId)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Three equal parts, the same look as the sprint wizard's step bar. */
export function InventoryStepBar({ currentIndex }: { currentIndex: number }) {
  return (
    <ol aria-label="Adımlar" className="grid grid-cols-3 gap-2 sm:gap-3">
      {INVENTORY_CREATE_STEPS.map((step, index) => {
        const active = index === currentIndex;
        return (
          <li key={step.id} aria-current={active ? "step" : undefined} className="flex min-w-0 flex-col gap-2">
            <span
              aria-hidden="true"
              className={cn(
                "h-1 rounded-[var(--radius-card)]",
                index <= currentIndex ? "bg-[var(--text-primary)]" : "bg-[var(--bg-muted)]",
              )}
            />
            <span
              className={cn(
                "truncate text-xs sm:text-sm",
                active ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]",
              )}
            >
              {step.label}
              {index < currentIndex && <span className="sr-only"> (tamamlandı)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Step 1

function QuestionsStep({
  data,
  phase,
  questions,
  chosen,
  state,
  onChange,
}: {
  data: InventoryCreateData;
  phase: OpenPhase;
  questions: readonly InventoryQuestion[];
  chosen: readonly InventoryQuestion[];
  state: InventoryCreateState;
  onChange(patch: Partial<InventoryCreateState>): void;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);

  if (hasFixedQuestions(phase)) {
    const reason =
      phase.source === "end_inventory"
        ? "Bitiş envanterinin soruları başlangıç envanteriyle aynıdır, değiştirilemez."
        : "Sorular, bu sprintte başlangıç envanteri gönderilen ekiplerle aynıdır, değiştirilemez.";
    return (
      <SectionCard
        as="h2"
        title="Envanter soruları"
        description={`${chosen.length} soru · ${reason}`}
      >
        <ol className="flex flex-col divide-y divide-[var(--border-default)]">
          {chosen.map((question, index) => (
            <li key={question.id} className="py-3">
              <QuestionText question={question} number={index + 1} />
            </li>
          ))}
        </ol>
      </SectionCard>
    );
  }

  const selectable = questions.filter((question) => question.answerable);
  const allSelected = selectable.length > 0 && chosen.length === selectable.length;
  return (
    <SectionCard
      as="h2"
      title="Envanter soruları"
      description="Bu sprintin başlangıç envanterinde sorulacak soruları seç. Bitiş envanteri de aynı soruları kullanır."
      action={
        data.iteration ? (
          <Button type="button" variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Yeni soru ekle
          </Button>
        ) : null
      }
    >
      {questions.length === 0 ? (
        <EmptyState
          titleAs="h3"
          icon={<ClipboardList />}
          title="Envanter sorusu yok"
          description="Bu dönemin havuzunda henüz envanter sorusu yok. “Yeni soru ekle” ile ekle."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm font-semibold tabular-nums">
              {chosen.length} / {selectable.length} soru seçildi
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2"
              disabled={selectable.length === 0}
              onClick={() => onChange({ questionBodies: toggleAllQuestions(questions, state.questionBodies) })}
            >
              {allSelected ? "Tümünü kaldır" : "Tümünü seç"}
            </Button>
          </div>
          <ul className="flex flex-col divide-y divide-[var(--border-default)]">
            {questions.map((question) => (
              <li key={question.body}>
                <label
                  className={cn(
                    "flex min-h-11 items-start gap-3 rounded-[var(--radius-field)] px-2 py-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-[var(--accent-default)]",
                    question.answerable ? "cursor-pointer hover:bg-[var(--bg-muted)]" : "cursor-not-allowed",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={question.answerable && state.questionBodies.includes(question.body)}
                    disabled={!question.answerable}
                    onChange={() => onChange({ questionBodies: toggleParticipant(state.questionBodies, question.body) })}
                    className="mt-0.5 size-5 shrink-0 accent-[var(--bg-inverse)]"
                  />
                  <QuestionText question={question} />
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      {data.iteration ? (
        <Dialog open={adding} onOpenChange={setAdding}>
          <DialogPopup className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
            <DialogHeader className="mb-4">
              <DialogTitle>Yeni envanter sorusu</DialogTitle>
            </DialogHeader>
            <InventoryQuestionForm
              iterationId={data.iteration.id}
              iterationName={data.iteration.name}
              sections={[...new Set(questions.map((question) => question.section))]}
              returnPath=""
              embedded={{
                onAdded(body) {
                  setAdding(false);
                  // Selected at once; the list itself comes with the refreshed page.
                  onChange({ questionBodies: [...state.questionBodies, body] });
                  router.refresh();
                },
                onCancel: () => setAdding(false),
              }}
            />
          </DialogPopup>
        </Dialog>
      ) : null}
    </SectionCard>
  );
}

function QuestionText({ question, number }: { question: InventoryQuestion; number?: number }) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-semibold whitespace-pre-line wrap-anywhere text-[var(--text-primary)]">
        {number === undefined ? null : `${number}. `}
        {question.body}
      </span>
      <span className="text-xs text-[var(--text-secondary)]">
        {[question.section, question.kindLabel].filter(Boolean).join(" · ")}
      </span>
      {question.answerable ? null : (
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          Birden çok seçenekli sorular uygulamada doldurulamadığı için seçilemez.
        </span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Step 2

function ParticipantsStep({
  data,
  state,
  onChange,
}: {
  data: InventoryCreateData;
  state: InventoryCreateState;
  onChange(patch: Partial<InventoryCreateState>): void;
}) {
  const total = allParticipantIds(data).length;
  const selected = selectedCount(data, state.selectedIds);
  const allSelected = total > 0 && selected === total;

  return (
    <SectionCard as="h2" title="Atanacak katılımcılar" description="Envanter öz değerlendirmedir: her katılımcı kendini değerlendirir.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm font-semibold tabular-nums">
          {selectionCountText(selected, total)}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2"
          onClick={() => onChange({ selectedIds: toggleAllSelection(data, state.selectedIds) })}
          disabled={total === 0}
        >
          {allSelected ? "Tümünü kaldır" : "Tümünü seç"}
        </Button>
      </div>

      {data.listsAllSquads && data.squads.length > 0 ? (
        <StatusMessage variant="warning">
          Bu dönemde henüz sprint değerlendirmesi yok; bu yüzden bütün aktif squad&apos;lar listelendi. Döneme ait
          olmayanların seçimini kaldır.
        </StatusMessage>
      ) : null}

      {data.squads.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Aktif üyesi olan ekip yok.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.squads.map((squad) => {
            const squadSelected = squad.members.filter((member) => state.selectedIds.includes(member.id)).length;
            return (
              <fieldset
                key={squad.id}
                className="flex min-w-0 flex-col rounded-[var(--radius-card)] border border-[var(--border-card)] p-3"
              >
                <legend className="px-1 text-sm font-semibold">
                  {squad.name}{" "}
                  <span className="font-normal text-[var(--text-secondary)] tabular-nums">
                    ({squadSelected} / {squad.members.length})
                  </span>
                </legend>
                {squad.members.length === 0 ? (
                  <p className="p-2 text-sm text-[var(--text-secondary)]">Aktif üye yok.</p>
                ) : (
                  <ul className="flex flex-col">
                    {squad.members.map((member) => (
                      <li key={member.id}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-field)] px-2 hover:bg-[var(--bg-muted)] has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-[var(--accent-default)]">
                          <input
                            type="checkbox"
                            checked={state.selectedIds.includes(member.id)}
                            onChange={() => onChange({ selectedIds: toggleParticipant(state.selectedIds, member.id) })}
                            className="size-5 shrink-0 accent-[var(--bg-inverse)]"
                          />
                          <span className="text-sm">{member.name}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </fieldset>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Step 3

function ReviewStep({
  data,
  phase,
  state,
  chosen,
  now,
  onChange,
  busy,
  outcome,
  notice,
  onBack,
  onSaveDraft,
  onSend,
  onDraftDeleted,
}: {
  data: InventoryCreateData;
  phase: OpenPhase;
  state: InventoryCreateState;
  chosen: readonly InventoryQuestion[];
  now?: Date;
  onChange(patch: Partial<InventoryCreateState>): void;
  busy: "draft" | "send" | null;
  outcome: InventorySendOutcome | null;
  notice: Notice | null;
  onBack(): void;
  onSaveDraft(): void;
  onSend(plan: readonly InventoryDraftPlan[]): void;
  onDraftDeleted(periodId: string): void;
}) {
  const startId = useId();
  const endId = useId();
  const noteId = useId();
  const rows = inventorySummary(data, phase, state, chosen.length);
  const errors = scheduleErrors(state, now);
  const planned = inventorySaveability(data, phase, state, chosen, now);
  const saveability =
    planned.ok && chosen.some((question) => !question.answerable) ? { ok: false as const, reason: INVENTORY_SEND_MESSAGES.multipleChoice } : planned;
  // Periods were made: sending or saving again would only meet them.
  const done = outcome !== null && outcome.createdCount > 0;
  // Left over drafts are already listed above the steps.
  const unused = phase.leftOver ? [] : unusedDrafts(data, phase, state.selectedIds);
  const reuseNote = planned.ok && !done ? draftReuseNote(planned.plan) : null;

  return (
    <>
      <SectionCard as="h2" title="Özet">
        <dl className="flex flex-col divide-y divide-[var(--border-default)]">
          {rows.map((row) => (
            <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt className="text-sm text-[var(--text-secondary)]">{row.label}</dt>
              <dd className="text-right font-semibold tabular-nums">{row.value}</dd>
            </div>
          ))}
        </dl>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-semibold">Süre</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={startId} className="text-sm font-semibold">
                Açılış
              </label>
              <Input
                id={startId}
                type="date"
                value={state.startsOn}
                aria-invalid={errors.startsOn ? true : undefined}
                aria-describedby={errors.startsOn ? `${startId}-error` : undefined}
                onChange={(event) => onChange({ startsOn: event.target.value })}
              />
              {errors.startsOn ? (
                <StatusMessage id={`${startId}-error`} variant="error">
                  {errors.startsOn}
                </StatusMessage>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={endId} className="text-sm font-semibold">
                Bitiş
              </label>
              <Input
                id={endId}
                type="date"
                value={state.endsOn}
                min={state.startsOn || undefined}
                aria-invalid={errors.endsOn ? true : undefined}
                aria-describedby={errors.endsOn ? `${endId}-error` : undefined}
                onChange={(event) => onChange({ endsOn: event.target.value })}
              />
              {errors.endsOn ? (
                <StatusMessage id={`${endId}-error`} variant="error">
                  {errors.endsOn}
                </StatusMessage>
              ) : null}
            </div>
          </div>
        </fieldset>

        <div id={noteId} className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
          {!saveability.ok && !done ? (
            <p className="font-semibold text-[var(--text-primary)]">{saveability.reason}</p>
          ) : null}
          {reuseNote ? <p className="font-semibold text-[var(--text-primary)]">{reuseNote}</p> : null}
          <p>{DRAFT_HINT}</p>
          <p>{SEND_HINT}</p>
        </div>

        {unused.length > 0 ? (
          <DraftListNotice note={UNUSED_DRAFTS_NOTE} drafts={unused} onDeleted={onDraftDeleted} />
        ) : null}

        {notice === "draftSaved" ? (
          <StatusMessage variant="success" appearance="box">
            <span className="flex flex-col items-start gap-2">
              <span>Taslak kaydedildi.</span>
              <LinkButton href={DRAFTS_PATH} arrow>
                Taslak değerlendirmelere git
              </LinkButton>
            </span>
          </StatusMessage>
        ) : null}
        {notice === "draftFailed" || notice === "sendFailed" ? (
          <StatusMessage variant="error" appearance="box">
            {notice === "draftFailed"
              ? "Taslak kaydedilemedi. Lütfen tekrar dene."
              : "Form gönderilemedi. Sayfayı yenileyip envanterin oluşup oluşmadığını kontrol et."}
          </StatusMessage>
        ) : null}
        {outcome ? (
          <SendOutcomeMessage
            outcome={outcome}
            sprintHref={sprintPageHref(phase.sprint.id, data.iteration?.id ?? null)}
          />
        ) : null}
      </SectionCard>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
          Geri
        </Button>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null || done}
            loading={busy === "draft"}
            loadingText="Kaydediliyor…"
            aria-describedby={noteId}
            onClick={onSaveDraft}
          >
            Taslak kaydet
          </Button>
          <Button
            type="button"
            disabled={!saveability.ok || busy !== null || done}
            loading={busy === "send"}
            loadingText="Gönderiliyor…"
            aria-describedby={noteId}
            onClick={() => {
              if (saveability.ok) onSend(saveability.plan);
            }}
          >
            <Send aria-hidden="true" />
            Formu gönder
          </Button>
        </div>
      </div>
    </>
  );
}

function SendOutcomeMessage({ outcome, sprintHref }: { outcome: InventorySendOutcome; sprintHref: string }) {
  const people = outcome.sent.reduce((sum, item) => sum + item.count, 0);
  return (
    <div className="flex flex-col gap-2">
      {outcome.sent.length > 0 ? (
        <StatusMessage variant="success" appearance="box">
          <span className="flex flex-col items-start gap-2">
            <span>Envanter açıldı; form {people} katılımcıya gönderildi.</span>
            <LinkButton href={sprintHref} arrow>
              Sprint sayfasında gör
            </LinkButton>
          </span>
        </StatusMessage>
      ) : null}
      {outcome.problems.length > 0 ? (
        <StatusMessage variant="error" appearance="box">
          <span className="flex flex-col gap-1">
            {outcome.problems.map((problem) => (
              <span key={problem.squadName} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span>
                  {problem.squadName}: {problem.message}
                </span>
                {problem.periodId ? (
                  <LinkButton href={`${PERIOD_LIST_PATH}/${problem.periodId}`} arrow>
                    Döneme git
                  </LinkButton>
                ) : null}
              </span>
            ))}
          </span>
        </StatusMessage>
      ) : null}
    </div>
  );
}
