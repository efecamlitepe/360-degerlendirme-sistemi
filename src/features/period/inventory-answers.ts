// Which participants' answers have been imported into an inventory period
// (CU-z8r3fece71 AC4). Pure: the data access is injected, see inventory-answers-data.ts.
import type { ActionResult } from "@/lib/action-result";
import { istanbulDate, type SquadMembership, teamsOnDate } from "@/lib/import/participant-teams";
import {
  type DbPeriodStatus,
  type DbResultStatus,
  derivePeriodDisplayStatus,
  type PeriodDisplayStatus,
} from "@/lib/status-labels";

import type { PeriodAuthorization } from "./period-access";
import { PERIOD_LIST_PATH } from "./period-list-filters";
import {
  type InventorySource,
  isInventorySource,
  PERIOD_SOURCE_LABELS,
  periodIdSchema,
} from "./schemas";

export const INVENTORY_ANSWERS_MESSAGES = {
  notFound: "Envanter dönemi bulunamadı.",
  systemError: "Aktarılan cevaplar yüklenemedi. Lütfen sayfayı yenile.",
} as const;

const IMPORT_PATHS: Record<InventorySource, string> = {
  baseline_inventory: "/aktarim/baslangic-envanteri",
  end_inventory: "/aktarim/bitis-envanteri",
};

export function inventoryAnswersHref(periodId: string): string {
  return `${PERIOD_LIST_PATH}/${periodId}/cevaplar`;
}

/** The import screen with this period selected. */
export function inventoryImportHref(source: InventorySource, periodId: string): string {
  return `${IMPORT_PATHS[source]}?donem=${periodId}`;
}

export type InventoryPeriodInfo = {
  source: string;
  title: string | null;
  sprintName: string | null;
  teamId: number | null;
  teamName: string | null;
  startsAt: string;
  status: DbPeriodStatus;
  resultStatus: DbResultStatus;
};

/** A self assignment of the period that is not removed. */
export type InventoryAssignment = { userId: string; status: string; completedAt: string | null };

export type InventoryAnswerRow = {
  userId: string;
  name: string;
  /** Empty: the answers are not imported yet. */
  importedAt: string | null;
  isImported: boolean;
  /** Not a member of the period's team on its first day, but has answers. */
  isOutsideTeam: boolean;
};

export type InventoryAnswersData = {
  periodId: string;
  name: string;
  displayStatus: PeriodDisplayStatus;
  rows: InventoryAnswerRow[];
  importedCount: number;
  /** Null once the results are published: the import no longer accepts the period. */
  importHref: string | null;
  /** New participants can be imported only while the period is a draft. */
  missingIsFinal: boolean;
};

export interface InventoryAnswersDeps {
  authorize(): Promise<PeriodAuthorization>;
  getPeriod(periodId: string): Promise<InventoryPeriodInfo | null>;
  listSelfAssignments(periodId: string): Promise<InventoryAssignment[]>;
  /** Members (role "uye") of the team, past ones included. */
  listTeamMemberships(teamId: number): Promise<SquadMembership[]>;
  listUsersByIds(userIds: readonly string[]): Promise<{ id: string; name: string; surname: string }[]>;
  logError(error: unknown): void;
}

export async function loadInventoryAnswers(
  periodId: string,
  deps: InventoryAnswersDeps,
): Promise<ActionResult<InventoryAnswersData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const id = periodIdSchema.safeParse(periodId);
    const period = id.success ? await deps.getPeriod(id.data) : null;
    if (!id.success || !period || !isInventorySource(period.source)) {
      return { ok: false, message: INVENTORY_ANSWERS_MESSAGES.notFound };
    }

    const [assignments, memberships] = await Promise.all([
      deps.listSelfAssignments(id.data),
      period.teamId === null ? Promise.resolve([]) : deps.listTeamMemberships(period.teamId),
    ]);
    // The import matches people to the team of the period's first day (US 5.2.1).
    const members = new Set(teamsOnDate(memberships, istanbulDate(period.startsAt)).keys());
    const userIds = [...new Set([...members, ...assignments.map((row) => row.userId)])];
    const users = await deps.listUsersByIds(userIds);

    const rows = toAnswerRows({
      userIds,
      members,
      hasTeam: period.teamId !== null,
      assignments,
      names: new Map(users.map((user) => [user.id, `${user.name} ${user.surname}`.trim()])),
    });
    return {
      ok: true,
      data: {
        periodId: id.data,
        name: inventoryPeriodName(period, period.source),
        displayStatus: derivePeriodDisplayStatus(period.status, period.resultStatus),
        rows,
        importedCount: rows.filter((row) => row.isImported).length,
        importHref:
          period.resultStatus === "published" ? null : inventoryImportHref(period.source, id.data),
        missingIsFinal: period.status !== "draft",
      },
    };
  } catch (error) {
    deps.logError(error);
    return { ok: false, message: INVENTORY_ANSWERS_MESSAGES.systemError };
  }
}

function toAnswerRows(input: {
  userIds: readonly string[];
  members: ReadonlySet<string>;
  hasTeam: boolean;
  assignments: readonly InventoryAssignment[];
  names: ReadonlyMap<string, string>;
}): InventoryAnswerRow[] {
  const completed = new Map(
    input.assignments
      .filter((row) => row.status === "completed")
      .map((row) => [row.userId, row.completedAt]),
  );
  return input.userIds
    .map((userId) => ({
      userId,
      name: input.names.get(userId) || "Adı bilinmeyen kişi",
      importedAt: completed.get(userId) ?? null,
      isImported: completed.has(userId),
      isOutsideTeam: input.hasTeam && !input.members.has(userId),
    }))
    // Missing people first: they are what the screen is opened for.
    .sort(
      (a, b) => Number(a.isImported) - Number(b.isImported) || a.name.localeCompare(b.name, "tr"),
    );
}

/** "Sprint 5 – Takım A başlangıç envanteri"; older periods have a title instead. */
function inventoryPeriodName(period: InventoryPeriodInfo, source: InventorySource): string {
  const place = [period.sprintName, period.teamName].filter(Boolean).join(" – ");
  if (!place) return period.title?.trim() || PERIOD_SOURCE_LABELS[source];
  return `${place} ${PERIOD_SOURCE_LABELS[source].toLocaleLowerCase("tr")}`;
}
