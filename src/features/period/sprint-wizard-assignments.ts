// Sprint wizard, step 3 "Atamalar" (042 EK 2, task 043): estimated assignment
// counts per selected sprint and evaluation type. Pure: no database access.
//
// The rules follow the assignments the system builds for one squad period
// (checked against the local Sprint 3 squad periods, 608 assignments):
// - progress survey and self: one per participant (n).
// - peer: n × peerCount; a squad of 5 or fewer (or peerCount ≥ n − 1) is
//   all-to-all, n × (n − 1), as in buildAssignments (assignments.ts).
// - lead: every squad lead with every participant who is not a lead, both
//   directions: 2 × leads × (n − leads). Leads are counted in n.
// - technical: the technical leader with everyone, both directions: 2 × n.
// - mentor: every mentor of the squad with everyone, both directions: 2 × n × mentors.
//
// A sprint has several squads, and the peer and lead rules are per squad, so a
// sprint should be given with its `squads`; without them the sprint's own
// numbers are counted as one squad.

import { ALL_PEERS_MAX_TEAM_SIZE } from "./assignments";
import { EVALUATION_TYPES, type EvaluationTypeKey } from "./evaluation-types";
import {
  DEFAULT_PEER_COUNT,
  MAX_PEER_COUNT,
  MIN_PEER_COUNT,
  parsePeerCountText,
  peerCountExceedsTeam,
  peerCountTextError,
} from "./schemas";

// "Akran" count (Efe, 21 Ara): typed freely within the period rule (MIN..MAX_PEER_COUNT,
// the database's 1..20) instead of the 2 | 3 | 4 segment.
export const DEFAULT_SPRINT_WIZARD_PEER_COUNT = DEFAULT_PEER_COUNT;

/** A count the period can be saved with (a whole number within MIN..MAX_PEER_COUNT). */
export function isSprintWizardPeerCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= MIN_PEER_COUNT && (value as number) <= MAX_PEER_COUNT;
}

/** The typed count, or null while the field has an error (sprintWizardPeerCountError). */
export function parseSprintWizardPeerCount(text: string): number | null {
  const parsed = parsePeerCountText(text);
  return isSprintWizardPeerCount(parsed) ? parsed : null;
}

/** Field error of the typed count; same messages as the period form. */
export function sprintWizardPeerCountError(text: string): string | null {
  return peerCountTextError(text);
}

/** Head counts of one squad (one squad period of the sprint). */
export type SprintWizardSquadCounts = {
  /** Squad name, for the peer count warning (sprintWizardPeerWarning). */
  name?: string;
  /** Participants of the squad, leads included. */
  participantCount: number;
  /** Squad leads (tech leads) among the participants. */
  leadCount: number;
  /** Mentors of the squad. */
  mentorCount: number;
};

/** One selected sprint. */
export type SprintWizardSprint = SprintWizardSquadCounts & {
  id: number;
  name: string;
  /** The sprint's squads; when given, the counts are summed over these. */
  squads?: readonly SprintWizardSquadCounts[];
};

export type SprintWizardTypeCounts = Partial<Record<EvaluationTypeKey, number>>;

export type SprintWizardAssignmentRow = {
  sprintId: number;
  sprintName: string;
  /** Only the selected types have a value. */
  counts: SprintWizardTypeCounts;
  total: number;
};

export type SprintWizardAssignmentEstimate = {
  /** Selected types in display order (EVALUATION_TYPES), without duplicates. */
  types: EvaluationTypeKey[];
  rows: SprintWizardAssignmentRow[];
  /** Sum of each selected type over all sprints. */
  totalsByType: SprintWizardTypeCounts;
  grandTotal: number;
};

/** Rule text on the right of each row (042 EK 2). Peer shows the segment instead. */
export const ASSIGNMENT_RULE_TEXTS: Readonly<Record<EvaluationTypeKey, string>> = {
  progress_survey: "Her katılımcı bir kez",
  self: "Her katılımcı bir kez",
  teammate: "Kişi başına ekip arkadaşı",
  lead: "Tech Lead ile ekip üyeleri, iki yönlü",
  technical: "Teknik liderlik ile herkes, iki yönlü",
  mentor: "Sprint mentoru ile herkes, iki yönlü",
};

function wholeCount(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Estimated peer assignments of one squad (same rule as buildAssignments). */
export function estimatePeerCount(participantCount: number, peerCount: number): number {
  const n = wholeCount(participantCount);
  const peers = wholeCount(peerCount);
  if (n < 2) return 0;
  if (n <= ALL_PEERS_MAX_TEAM_SIZE || peers >= n - 1) return n * (n - 1);
  return n * peers;
}

/** Estimated assignments of one type in one squad. */
export function estimateSquadTypeCount(
  key: EvaluationTypeKey,
  squad: SprintWizardSquadCounts,
  peerCount: number,
): number {
  const n = wholeCount(squad.participantCount);
  switch (key) {
    case "progress_survey":
    case "self":
      return n;
    case "teammate":
      return estimatePeerCount(n, peerCount);
    case "lead": {
      const leads = Math.min(wholeCount(squad.leadCount), n);
      return 2 * leads * (n - leads);
    }
    case "technical":
      return 2 * n;
    case "mentor":
      return 2 * n * wholeCount(squad.mentorCount);
  }
}

/** A squad whose members cannot each get `peerCount` peers (fewer other members). */
export type PeerCountMismatch = { name: string; participantCount: number };

/**
 * Squads of the selected sprints where the peer count does not fit (peerCountExceedsTeam).
 * Empty squads are left out: they get no peer evaluation either way.
 */
export function peerCountMismatches(
  sprints: readonly SprintWizardSprint[],
  peerCount: number,
): PeerCountMismatch[] {
  return sprints.flatMap((sprint) =>
    squadsOf(sprint)
      .filter((squad) => {
        const n = wholeCount(squad.participantCount);
        return n > 0 && peerCountExceedsTeam(n, peerCount);
      })
      .map((squad) => ({
        name: squad.name ?? sprint.name,
        participantCount: wholeCount(squad.participantCount),
      })),
  );
}

/**
 * Warning under the "Akran" count, or null (Efe, 21 Ara): not a blocker; in those squads
 * everyone evaluates everyone. With several squads it names the ones that do not fit.
 */
export function sprintWizardPeerWarning(mismatches: readonly PeerCountMismatch[], peerCount: number): string | null {
  if (mismatches.length === 0) return null;
  if (mismatches.length === 1) {
    const [only] = mismatches;
    return `${only.name} ekibinde ${only.participantCount} kişi var; kişi başına ${peerCount} ekip arkadaşı sağlanamaz. Bu ekipte herkes herkesi değerlendirir.`;
  }
  const list = mismatches.map((squad) => `${squad.name} (${squad.participantCount} kişi)`).join(", ");
  return `Kişi başına ${peerCount} ekip arkadaşı şu ekiplerde ekip büyüklüğünü aşıyor: ${list}. Bu ekiplerde herkes herkesi değerlendirir.`;
}

/** Selected keys in display order; unknown and repeated keys are dropped. */
export function orderSelectedTypes(types: readonly string[]): EvaluationTypeKey[] {
  return EVALUATION_TYPES.map((type) => type.key).filter((key) => types.includes(key));
}

function squadsOf(sprint: SprintWizardSprint): readonly SprintWizardSquadCounts[] {
  return sprint.squads && sprint.squads.length > 0 ? sprint.squads : [sprint];
}

/** Table and totals of the "Atamalar" step (and "N değerlendirme oluşacak"). */
export function estimateSprintAssignments({
  sprints,
  types,
  peerCount,
}: {
  sprints: readonly SprintWizardSprint[];
  types: readonly string[];
  peerCount: number;
}): SprintWizardAssignmentEstimate {
  const selected = orderSelectedTypes(types);
  const totalsByType: SprintWizardTypeCounts = Object.fromEntries(selected.map((key) => [key, 0]));

  const rows = sprints.map((sprint): SprintWizardAssignmentRow => {
    const counts: SprintWizardTypeCounts = {};
    let total = 0;
    for (const key of selected) {
      const count = squadsOf(sprint).reduce(
        (sum, squad) => sum + estimateSquadTypeCount(key, squad, peerCount),
        0,
      );
      counts[key] = count;
      totalsByType[key] = (totalsByType[key] ?? 0) + count;
      total += count;
    }
    return { sprintId: sprint.id, sprintName: sprint.name, counts, total };
  });

  return {
    types: selected,
    rows,
    totalsByType,
    grandTotal: rows.reduce((sum, row) => sum + row.total, 0),
  };
}
