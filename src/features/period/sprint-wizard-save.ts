// Saving the sprint wizard (042 EK 4) with the existing Server Actions, passed
// in so the order and the result text can be unit tested:
// - "Taslak kaydet": createPeriodAction for every planned sprint × squad.
// - "Formları gönder": the same, then generatePeriodAssignmentsAction and
//   startPeriodAction (draft → active) for each new period. The start keeps its
//   own checks (questions ready, assignments present); a refusal is listed.
// - Questions (PR #209 review 2): the selected types' bank questions are copied into
//   each new period right after it is made (still a draft), before assignments and
//   start. A failed copy (also half way) deletes that new draft again (K-2): the
//   squad counts as failed, "sorular kopyalanamadı, değerlendirme oluşturulmadı".
//   A copy, weights or delete call that throws (connection) is handled as a refusal, so
//   the new period is never left behind unrecorded (a retry would make a second round).
// - Puan ağırlıkları (Efe, 21 Ara): then the type and competency weights are written
//   into the same draft period; a failure there is undone the same way.
// - Retry (PR #209 review 3, K-5): a retry after a partial failure creates no duplicate
//   round and tries the failed pairs again. onCreated reports each pair as soon as its
//   period exists, also when a later call throws, with `done`: true only when the pair
//   fully succeeded (draft: created with its questions; send: also started). Done pairs
//   come back in `done` and are skipped; a pair whose period exists but did not start
//   comes back in `resume` and goes on from assignments with that period (no new one).

import type { ActionResult } from "@/lib/action-result";

import type { CreatePeriodResult } from "./create-period";
import type { EvaluationTypeKey } from "./evaluation-types";
import {
  buildSavePlan,
  periodInputFor,
  type PlannedPeriod,
  type WizardSprint,
} from "./sprint-wizard";
import type { PeriodScheduleDates } from "./sprint-wizard-schedule";
import type { PeriodFormValues } from "./schemas";
import type { SprintWizardWeightsInput } from "./sprint-wizard-weights";

export type SaveMode = "draft" | "send";

export interface SprintWizardSaveDeps {
  createPeriod(input: PeriodFormValues): Promise<CreatePeriodResult>;
  generateAssignments(periodId: string): Promise<ActionResult<unknown>>;
  startPeriod(periodId: string): Promise<ActionResult<unknown>>;
  /** Copies bank questions into a draft period (at most MAX_QUESTIONS_PER_COPY per call). */
  addQuestions?(input: { periodId: string; bankQuestionIds: string[] }): Promise<ActionResult<unknown>>;
  /** Writes the scoring weights into a draft period after its questions are copied. */
  saveWeights?(periodId: string, input: SprintWizardWeightsInput): Promise<ActionResult<unknown>>;
  /** Deletes a draft period (deletePeriodAction): undoes a period whose questions failed (K-2). */
  deletePeriod?(periodId: string): Promise<ActionResult<unknown>>;
  /** A pair's period exists (the wizard keeps it for a retry); `done` when nothing is left to do. */
  onCreated?(pair: PlannedPeriod & { periodId: string }, done: boolean): void;
}

/** Key of one sprint × squad pair: the wizard's record of what is already created. */
export function pairKey(pair: Pick<PlannedPeriod, "sprintId" | "teamId">): string {
  return `${pair.sprintId}:${pair.teamId}`;
}

export const NO_QUESTIONS_TO_COPY_MESSAGE =
  "Kopyalanacak soru yok: soru havuzunda seçilen türlerin aktif sorusu bulunmuyor. Değerlendirme oluşturulmadı.";

/** K-2: the squad's new draft was deleted again because its questions could not be copied. */
export function copyFailedText(reason: string): string {
  return `sorular kopyalanamadı, değerlendirme oluşturulmadı (${reason})`;
}

/** K-2: the undo failed too; the draft without (all) questions is still there. */
export function copyFailedNotDeletedText(reason: string): string {
  return `sorular kopyalanamadı (${reason}); taslak dönem silinemedi, Değerlendirme dönemleri sayfasından sil.`;
}

/** The weights could not be written; the new draft was deleted again. */
export function weightsFailedText(reason: string): string {
  return `puan ağırlıkları kaydedilemedi, değerlendirme oluşturulmadı (${reason})`;
}

/** The weights failed and the undo failed too. */
export function weightsFailedNotDeletedText(reason: string): string {
  return `puan ağırlıkları kaydedilemedi (${reason}); taslak dönem silinemedi, Değerlendirme dönemleri sayfasından sil.`;
}

/** The bank copy takes at most 50 questions per call (question-bank/add-to-period.ts). */
export const MAX_QUESTIONS_PER_COPY = 50;

export type SaveOutcome = {
  created: (PlannedPeriod & { periodId: string })[];
  started: (PlannedPeriod & { periodId: string })[];
  /** Pairs found open while saving (someone else created them meanwhile). */
  conflicts: PlannedPeriod[];
  /** "Sprint · Squad: message" lines. */
  problems: string[];
};

export const CALL_FAILED_REASON = "bağlantı kurulamadı";

/** A call after the period exists: a thrown error becomes a refusal, so the period is still undone or recorded. */
async function settled(call: () => Promise<ActionResult<unknown>>): Promise<ActionResult<unknown>> {
  try {
    return await call();
  } catch {
    return { ok: false, message: CALL_FAILED_REASON };
  }
}

function pairName(pair: PlannedPeriod): string {
  return `${pair.sprintName} · ${pair.teamName}`;
}

export async function saveSprintWizard(
  input: {
    sprints: readonly WizardSprint[];
    types: readonly EvaluationTypeKey[];
    peerCount: number;
    /** Dates; the standalone screen (055) also gives the times. */
    schedule: PeriodScheduleDates;
    mode: SaveMode;
    /** Bank questions to copy into every new period (questionIdsToCopy). */
    questionIds?: readonly string[];
    /** Type and competency weights for every new period (Kontrol step). */
    weights?: SprintWizardWeightsInput;
    /** pairKey of the pairs an earlier try fully finished: skipped. */
    done?: ReadonlySet<string>;
    /** pairKey → period id of pairs whose period exists with its questions but did not start. */
    resume?: ReadonlyMap<string, string>;
  },
  deps: SprintWizardSaveDeps,
): Promise<SaveOutcome> {
  const outcome: SaveOutcome = { created: [], started: [], conflicts: [], problems: [] };
  // K-7: without questions a period can never start, so none is created.
  if (input.questionIds !== undefined && input.questionIds.length === 0) {
    outcome.problems.push(NO_QUESTIONS_TO_COPY_MESSAGE);
    return outcome;
  }

  // One by one: each period is its own Server Action call with its own checks.
  for (const pair of buildSavePlan(input.sprints).create) {
    const key = pairKey(pair);
    if (input.done?.has(key)) continue;
    const resumedId = input.resume?.get(key);
    let created: PlannedPeriod & { periodId: string };
    if (resumedId !== undefined) {
      // K-5: made by an earlier try with its questions; only the start is left.
      created = { ...pair, periodId: resumedId };
      if (input.mode === "draft") {
        deps.onCreated?.(created, true);
        continue;
      }
    } else {
      const result = await deps.createPeriod(periodInputFor(pair, input.types, input.peerCount, input.schedule));
      if (!result.ok) {
        if ("existingPeriodId" in result && result.existingPeriodId) outcome.conflicts.push(pair);
        else outcome.problems.push(`${pairName(pair)}: ${result.message}`);
        continue;
      }
      created = { ...pair, periodId: result.data.id };

      const copied = await copyQuestions(created.periodId, input.questionIds ?? [], deps);
      const { weights } = input;
      const { saveWeights, deletePeriod } = deps;
      const { periodId } = created;
      const weighted = copied.ok && weights && saveWeights ? await settled(() => saveWeights(periodId, weights)) : null;
      const failure = !copied.ok ? copied : weighted && !weighted.ok ? weighted : null;
      if (failure) {
        // K-2: a draft with part of its setup is undone; the squad failed and can be tried again.
        const removed = deletePeriod ? await settled(() => deletePeriod(periodId)) : null;
        const text = !copied.ok
          ? removed?.ok
            ? copyFailedText(failure.message)
            : copyFailedNotDeletedText(failure.message)
          : removed?.ok
            ? weightsFailedText(failure.message)
            : weightsFailedNotDeletedText(failure.message);
        outcome.problems.push(`${pairName(pair)}: ${text}`);
        // A draft left behind is never made again (no second round); it is deleted by hand.
        if (!removed?.ok) deps.onCreated?.(created, true);
        continue;
      }
      outcome.created.push(created);
      deps.onCreated?.(created, input.mode === "draft");
      if (input.mode === "draft") continue;
    }

    const generated = await deps.generateAssignments(created.periodId);
    if (!generated.ok) {
      outcome.problems.push(`${pairName(pair)}: ${generated.message}`);
      continue;
    }
    const started = await deps.startPeriod(created.periodId);
    if (started.ok) {
      outcome.started.push(created);
      deps.onCreated?.(created, true);
    } else outcome.problems.push(`${pairName(pair)}: ${started.message}`);
  }
  return outcome;
}

async function copyQuestions(
  periodId: string,
  ids: readonly string[],
  deps: SprintWizardSaveDeps,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { addQuestions } = deps;
  if (ids.length === 0 || !addQuestions) return { ok: true };
  for (let start = 0; start < ids.length; start += MAX_QUESTIONS_PER_COPY) {
    const bankQuestionIds = ids.slice(start, start + MAX_QUESTIONS_PER_COPY);
    const result = await settled(() => addQuestions({ periodId, bankQuestionIds }));
    if (!result.ok) return { ok: false, message: result.message };
  }
  return { ok: true };
}

/** True when every planned pair fully succeeded: only then the save buttons close (PR #209 review 3, K-5). */
export function allPairsCreated(sprints: readonly WizardSprint[], done: ReadonlySet<string>): boolean {
  const pairs = buildSavePlan(sprints).create;
  return pairs.length > 0 && pairs.every((pair) => done.has(pairKey(pair)));
}

/** Headline of the result box. */
export function saveOutcomeSummary(outcome: SaveOutcome, mode: SaveMode): string {
  const parts = [`${outcome.created.length} taslak dönem oluşturuldu.`];
  if (mode === "send") {
    parts.push(
      outcome.started.length > 0
        ? `${outcome.started.length} dönem başlatıldı, formlar gönderildi.`
        : "Hiçbir dönem başlatılmadı, formlar gönderilmedi.",
    );
  }
  if (outcome.conflicts.length > 0) parts.push(`${outcome.conflicts.length} ekibin dönemi zaten açık, atlandı.`);
  return parts.join(" ");
}
