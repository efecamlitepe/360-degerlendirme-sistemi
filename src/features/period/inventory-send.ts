// "Formu gönder" of the inventory wizard: for each squad with a selected person, create the inventory
// period (or use the squad's unassigned draft), keep only the picked questions (baseline), assign the form to those people (each rates themself) and start it. Pure rules; the database
// comes in through `deps` (actions.ts). Without this step an inventory's assignments come from the import.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import type { RaterType } from "@/lib/rater-types";

import type { CreatePeriodResult } from "./create-period";
import type { InventoryDraftPlan } from "./inventory-create";
import type { PeriodAuthorization } from "./period-access";
import { isInventorySource, type PeriodFormInput } from "./schemas";
import { RAISE_EXCEPTION } from "./start-period";

export const INVENTORY_SEND_MESSAGES = {
  notFound: "Envanter dönemi bulunamadı.",
  notDraft: "Form yalnızca taslak durumundaki envantere atanabilir.",
  noQuestions: "En az bir soru seç.",
  notMembers: "Seçilen kişilerden bazıları artık bu ekibin üyesi değil. Sayfayı yenileyip tekrar dene.",
  /** submit_response stores one option per question; several options need a database change. */
  multipleChoice:
    "Soru setinde birden çok seçenek işaretlenen soru var; bu sorular uygulamada doldurulamadığı için form gönderilemez.",
  unexpected: "Form katılımcılara atanamadı. Lütfen tekrar dene.",
} as const;

const inputSchema = z.object({
  periodId: z.guid(),
  participantIds: z.array(z.guid()).min(1).max(500),
  /** Baseline inventory: the picked set questions. An end inventory has the baseline's (copied by the database). */
  questionIds: z.array(z.guid()).max(500).nullable(),
});

export type InventoryAssignmentRow = {
  rater_id: string;
  ratee_id: string;
  rater_type: RaterType;
  rater_team_id: number;
  ratee_team_id: number;
};

export interface AssignInventoryDeps {
  /** Session and the program team role. */
  authorize(): Promise<PeriodAuthorization>;
  getPeriod(periodId: string): Promise<{ source: string; status: string; teamId: number | null } | null>;
  listSquadMembers(teamId: number): Promise<readonly { userId: string; memberRole: string; leftOn: string | null }[]>;
  /** deg360.set_inventory_period_questions: keeps only these set questions in the draft. */
  setQuestions(periodId: string, questionIds: string[]): Promise<void>;
  hasMultipleChoiceQuestions(periodId: string): Promise<boolean>;
  /** deg360.insert_assignments: existing ones are skipped. */
  insertAssignments(periodId: string, rows: InventoryAssignmentRow[]): Promise<number>;
  logError?(error: unknown): void;
}

export async function assignInventory(input: unknown, deps: AssignInventoryDeps): Promise<ActionResult<{ created: number }>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: INVENTORY_SEND_MESSAGES.notFound };
    const { periodId, participantIds, questionIds } = parsed.data;

    const period = await deps.getPeriod(periodId);
    if (!period || !isInventorySource(period.source) || period.teamId === null) {
      return { ok: false, message: INVENTORY_SEND_MESSAGES.notFound };
    }
    if (period.status !== "draft") return { ok: false, message: INVENTORY_SEND_MESSAGES.notDraft };
    if (period.source === "baseline_inventory") {
      if (!questionIds || questionIds.length === 0) return { ok: false, message: INVENTORY_SEND_MESSAGES.noQuestions };
      await deps.setQuestions(periodId, questionIds);
    }
    if (await deps.hasMultipleChoiceQuestions(periodId)) {
      return { ok: false, message: INVENTORY_SEND_MESSAGES.multipleChoice };
    }

    // The ids come from the browser: only the squad's current members can get the form.
    const teamId = period.teamId;
    const members = new Set(
      (await deps.listSquadMembers(teamId))
        .filter((member) => member.memberRole === "uye" && member.leftOn === null)
        .map((member) => member.userId),
    );
    const people = [...new Set(participantIds)];
    if (people.some((id) => !members.has(id))) return { ok: false, message: INVENTORY_SEND_MESSAGES.notMembers };

    const created = await deps.insertAssignments(
      periodId,
      people.map((id) => ({
        rater_id: id,
        ratee_id: id,
        rater_type: "self",
        rater_team_id: teamId,
        ratee_team_id: teamId,
      })),
    );
    return { ok: true, data: { created } };
  } catch (error) {
    // Raised by the database function with a Turkish message (the set changed meanwhile…).
    if (error instanceof Error && "code" in error && error.code === RAISE_EXCEPTION) {
      return { ok: false, message: error.message };
    }
    deps.logError?.(error);
    return { ok: false, message: INVENTORY_SEND_MESSAGES.unexpected };
  }
}

// ---------------------------------------------------------------------------
// The wizard's order of calls

export type InventorySendOutcome = {
  /** Squads whose form is open now, with the people it went to. */
  sent: { squadName: string; periodId: string; count: number }[];
  /** `periodId`: the period to look at (made here but not sent, or already there). */
  problems: { squadName: string; message: string; periodId?: string }[];
  /** Periods made or taken over by this attempt, sent or not: sending again would meet them. */
  createdCount: number;
};

export interface SendInventoryDeps {
  createPeriod(input: PeriodFormInput): Promise<CreatePeriodResult>;
  /** Writes the chosen dates to the squad's draft; refused when it is no longer a draft. */
  updatePeriod(periodId: string, input: PeriodFormInput): Promise<CreatePeriodResult>;
  assign(input: { periodId: string; participantIds: string[]; questionIds: string[] | null }): Promise<ActionResult<unknown>>;
  startPeriod(periodId: string): Promise<ActionResult<{ notifyFailed: boolean }>>;
}

/** Squad by squad; each call keeps its own checks, and one squad's problem does not stop the others. */
export async function sendInventory(
  plan: readonly InventoryDraftPlan[],
  deps: SendInventoryDeps,
): Promise<InventorySendOutcome> {
  const outcome: InventorySendOutcome = { sent: [], problems: [], createdCount: 0 };
  for (const { squadName, participantIds, questionIds, draftPeriodId, input } of plan) {
    const created = await (draftPeriodId ? deps.updatePeriod(draftPeriodId, input) : deps.createPeriod(input));
    if (!created.ok) {
      const fieldMessage =
        "fieldErrors" in created && created.fieldErrors ? Object.values(created.fieldErrors).flat()[0] : undefined;
      outcome.problems.push({
        squadName,
        message: fieldMessage ?? created.message,
        periodId: ("existingPeriodId" in created ? created.existingPeriodId : undefined) ?? draftPeriodId,
      });
      continue;
    }
    const periodId = created.data.id;
    outcome.createdCount += 1;

    const assigned = await deps.assign({ periodId, participantIds, questionIds });
    if (!assigned.ok) {
      outcome.problems.push({ squadName, message: assigned.message, periodId });
      continue;
    }
    const started = await deps.startPeriod(periodId);
    if (!started.ok) {
      outcome.problems.push({ squadName, message: started.message, periodId });
      continue;
    }
    outcome.sent.push({ squadName, periodId, count: participantIds.length });
    if (started.data.notifyFailed) {
      outcome.problems.push({ squadName, message: "Form açıldı ancak bildirim gönderilemedi.", periodId });
    }
  }
  return outcome;
}
