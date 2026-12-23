// Data of the sprint wizard (042 EK 1): the program period's sprints, each with
// its squads, shared status, participants and mentors. Pure rules; Supabase
// comes in through `deps` (sprint-wizard-data.ts), so they are unit tested.

import type { ActionResult } from "@/lib/action-result";

import { pickSelectedIteration, type IterationRow } from "./load-period-list";
import type { PeriodAuthorization } from "./period-access";
import { toPeriodListStatus } from "./period-status";
import { sprintDisplayName, sprintOrdinals } from "./sprint-ordinal";
import { sprintCardStatus, sprintCode, type WizardSprint, type WizardSquad } from "./sprint-wizard";

export type WizardSprintRow = { id: number; name: string; startsOn: string | null; endsOn: string | null };
export type WizardPeriodRow = {
  id: string;
  sprintId: number;
  teamId: number;
  status: string;
  resultStatus: string;
  /** 1., 2. değerlendirme… of the sprint and squad. */
  round: number;
};

/** Draft and active periods are still open: a new one opens next to them. */
const OPEN_STATUSES: ReadonlySet<string> = new Set(["draft", "active"]);
export type WizardSquadRow = { id: number; name: string };
export type WizardMemberRow = { squadId: number; userId: string; memberRole: string };
/** Lead and mentor tasks of the existing periods (who leads whom). */
export type WizardRaterRow = { periodId: string; raterType: string; raterId: string };
export type WizardUserRow = { id: string; name: string; surname: string };

export interface LoadSprintWizardDeps {
  /** Same check as the old wizard: session, role and `periods:create`. */
  authorize(): Promise<PeriodAuthorization>;
  listIterations(): Promise<IterationRow[]>;
  listSprints(iterationId: number): Promise<WizardSprintRow[]>;
  /** System periods of the sprints. */
  listPeriods(sprintIds: readonly number[]): Promise<WizardPeriodRow[]>;
  listSquads(): Promise<WizardSquadRow[]>;
  /** Active (`left_on` empty) `uye` and `mentor` rows. */
  listActiveMembers(): Promise<WizardMemberRow[]>;
  listLeadAndMentorRaters(periodIds: readonly string[]): Promise<WizardRaterRow[]>;
  listUsers(userIds: readonly string[]): Promise<WizardUserRow[]>;
  logError?(error: unknown): void;
}

export type SprintWizardData = {
  iteration: Pick<IterationRow, "id" | "name"> | null;
  sprints: WizardSprint[];
};

export const SPRINT_WIZARD_MESSAGES = {
  unexpected: "Sprint listesi yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export async function loadSprintWizard(
  deps: LoadSprintWizardDeps,
  requestedIterationId: number | undefined,
  now: Date = new Date(),
): Promise<ActionResult<SprintWizardData>> {
  try {
    // 1. Permission before any data.
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. The program period: requested, else covering today, else the newest.
    const iteration = pickSelectedIteration(await deps.listIterations(), requestedIterationId, now);
    if (!iteration) return { ok: true, data: { iteration: null, sprints: [] } };

    // 3. Its sprints, their periods and the people.
    const sprintRows = await deps.listSprints(iteration.id);
    const periods = sprintRows.length === 0 ? [] : await deps.listPeriods(sprintRows.map((row) => row.id));
    const [squads, members, raters] = await Promise.all([
      deps.listSquads(),
      deps.listActiveMembers(),
      periods.length === 0
        ? Promise.resolve([])
        : deps.listLeadAndMentorRaters(periods.map((period) => period.id)),
    ]);
    const mentorIds = new Set<string>([
      ...members.filter((row) => row.memberRole === "mentor").map((row) => row.userId),
      ...raters.filter((row) => row.raterType === "mentor").map((row) => row.raterId),
    ]);
    const users = mentorIds.size === 0 ? [] : await deps.listUsers([...mentorIds]);

    return {
      ok: true,
      data: {
        iteration: { id: iteration.id, name: iteration.name },
        sprints: buildWizardSprints({ sprints: sprintRows, periods, squads, members, raters, users }),
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: SPRINT_WIZARD_MESSAGES.unexpected };
  }
}

/**
 * Builds the sprint cards, oldest sprint first.
 * - Squads of a sprint: the teams of its periods; without one, the teams used
 *   elsewhere in the program period; without any, squads with active members.
 * - Participants: active `uye` members of the squad (what generation uses).
 * - Mentors and leads: the raters of the existing period's
 *   tasks (the local prototype keeps them only there); without a period the
 *   squad's `mentor` members, and no leads.
 */
/**
 * How many evaluations a squad has in a sprint, how many are open, and the next round.
 * Also used by the standalone screen (058) for its custom form's sprint × squad pairs.
 */
export function roundsOf(
  periods: readonly Pick<WizardPeriodRow, "status" | "round">[],
): Pick<WizardSquad, "existingCount" | "openCount" | "nextRound"> {
  return {
    existingCount: periods.length,
    openCount: periods.filter((period) => OPEN_STATUSES.has(period.status)).length,
    nextRound: periods.reduce((max, period) => Math.max(max, period.round), 0) + 1,
  };
}

export function buildWizardSprints(input: {
  sprints: readonly WizardSprintRow[];
  periods: readonly WizardPeriodRow[];
  squads: readonly WizardSquadRow[];
  members: readonly WizardMemberRow[];
  raters: readonly WizardRaterRow[];
  users: readonly WizardUserRow[];
}): WizardSprint[] {
  const squadName = new Map(input.squads.map((squad) => [squad.id, squad.name]));
  const userName = new Map(input.users.map((user) => [user.id, `${user.name} ${user.surname}`.trim()]));

  const participantsBySquad = new Map<number, number>();
  const mentorIdsBySquad = new Map<number, Set<string>>();
  for (const member of input.members) {
    if (member.memberRole === "uye") {
      participantsBySquad.set(member.squadId, (participantsBySquad.get(member.squadId) ?? 0) + 1);
    } else if (member.memberRole === "mentor") {
      addTo(mentorIdsBySquad, member.squadId, member.userId);
    }
  }

  const ratersByPeriod = new Map<string, { lead: Set<string>; mentor: Set<string> }>();
  for (const row of input.raters) {
    const entry = ratersByPeriod.get(row.periodId) ?? { lead: new Set(), mentor: new Set() };
    if (row.raterType === "lead") entry.lead.add(row.raterId);
    else if (row.raterType === "mentor") entry.mentor.add(row.raterId);
    ratersByPeriod.set(row.periodId, entry);
  }

  const iterationTeamIds = unique(input.periods.map((period) => period.teamId));
  const fallbackTeamIds =
    iterationTeamIds.length > 0
      ? iterationTeamIds
      : input.squads.filter((squad) => (participantsBySquad.get(squad.id) ?? 0) > 0).map((squad) => squad.id);

  const ordinals = sprintOrdinals(input.sprints);
  const ordered = [...input.sprints].sort((a, b) => (ordinals.get(a.id) ?? 0) - (ordinals.get(b.id) ?? 0));

  return ordered.map((sprint) => {
    const periods = input.periods.filter((period) => period.sprintId === sprint.id);
    // The latest round of each squad gives its leads and mentors.
    const periodByTeam = new Map(
      [...periods].sort((a, b) => a.round - b.round).map((period) => [period.teamId, period]),
    );
    const baseTeamIds = periods.length > 0 ? unique(periods.map((period) => period.teamId)) : fallbackTeamIds;
    // 050 EK 1: the sprint's participants are the squad named like the sprint
    // (from ortak.squads and squad_members); include it even when it has no
    // period yet, so ownSquads() finds it.
    const sprintKey = sprint.name.trim().toLocaleLowerCase("tr");
    const ownSquadIds = input.squads
      .filter((squad) => squad.name.trim().toLocaleLowerCase("tr") === sprintKey)
      .map((squad) => squad.id);
    const teamIds = unique([...baseTeamIds, ...ownSquadIds]);

    const squads = [...teamIds]
      .sort((a, b) => a - b)
      .map((teamId) => {
        const period = periodByTeam.get(teamId) ?? null;
        const raters = period ? ratersByPeriod.get(period.id) : undefined;
        const mentorIds = raters && raters.mentor.size > 0 ? raters.mentor : (mentorIdsBySquad.get(teamId) ?? new Set());
        return {
          teamId,
          teamName: squadName.get(teamId) ?? `Ekip ${teamId}`,
          participantCount: participantsBySquad.get(teamId) ?? 0,
          leadCount: raters?.lead.size ?? 0,
          mentorNames: [...mentorIds]
            .map((id) => userName.get(id))
            .filter((name): name is string => Boolean(name))
            .sort((a, b) => a.localeCompare(b, "tr")),
          ...roundsOf(periods.filter((item) => item.teamId === teamId)),
        };
      });

    return {
      id: sprint.id,
      name: sprint.name,
      code: sprintCode(ordinals.get(sprint.id) ?? null),
      displayName: sprintDisplayName(ordinals.get(sprint.id) ?? null, sprint.name),
      startsOn: sprint.startsOn,
      endsOn: sprint.endsOn,
      status: sprintCardStatus(periods.map((period) => toPeriodListStatus(period.status, period.resultStatus))),
      squads,
    };
  });
}

function addTo(map: Map<number, Set<string>>, key: number, value: string) {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
}

function unique(values: readonly number[]): number[] {
  return [...new Set(values)];
}
