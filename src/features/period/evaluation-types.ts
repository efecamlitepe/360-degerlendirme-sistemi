// Evaluation type rows of the period page and the squad cards, in the
// prototype's order and wording (025 EK 4). Pure helpers only (the icons are
// component references, nothing is rendered here). The type detail page
// (/donemler/{periodId}/tur/<key>, task 029) imports the list from here.
//
// Two directions of a relation (e.g. mentor → member and member → mentor) share
// one row. Besides the six database relations (src/lib/rater-types.ts), the
// local prototype database has five more values (progress_survey, lead,
// member_to_lead, technical_lead, member_to_technical_lead; task 028). They are
// matched here as plain text, so this file works whether or not the type list
// in rater-types.ts knows them yet.

import {
  CircleUser,
  Code,
  Flag,
  GraduationCap,
  LoaderCircle,
  Users,
  type LucideIcon,
} from "lucide-react";

import { RATER_TYPE_LABELS, type RaterType } from "@/lib/rater-types";

import { PERIOD_LIST_PATH } from "./period-list-filters";

/**
 * Card code of a squad, as on the prototype: "SPR-01" .. "SPR-04" by squad id
 * (ortak.squads has no display code yet). Defined here, not imported, because
 * period-groups.ts imports this file (no import cycle).
 */
export function squadCode(teamId: number | null): string | null {
  return teamId === null ? null : `SPR-${String(teamId).padStart(2, "0")}`;
}

/**
 * @deprecated The `?tur=` view of the period page was dropped (025 EK 5); link
 * rows with `evaluationTypeHref`. Kept so the period list keeps compiling.
 */
export const EVALUATION_TYPE_PARAM = "tur";

type EvaluationTypeSpec = {
  /** The row's key, also its URL key (`/donemler/{periodId}/tur/<key>`). */
  key: string;
  label: string;
  description: string;
  /** Prototype icon (CircleUser is lucide's current name of UserCircle). */
  icon: LucideIcon;
  /**
   * Icon tile colour (032 EK 2): the type's colour at 16% as background, the
   * colour itself for the icon. Öz, Akran and Mentor have the chart colours (RATER_COLORS in
   * lib/ui-kit/chart-colors.ts), so a type looks the same everywhere; the others have a `--type-*` token. Written out in full so
   * Tailwind finds the classes; text never takes this colour.
   */
  iconClass: string;
  /** Database values (rater_type): forward direction first, then "member → …" if any. */
  raterTypes: readonly string[];
};

/**
 * The rows in display order (prototype "Bu sprintin değerlendirmeleri").
 * "Program ekibi" is left out on purpose (user decision, 025): its tasks get no
 * row even if they exist; they still count in the totals.
 */
export const EVALUATION_TYPES = [
  {
    key: "progress_survey",
    label: "İlerleme anketi",
    description: "Katılımcı → sprint süreci",
    icon: LoaderCircle,
    iconClass: "bg-[color-mix(in_srgb,var(--type-violet)_16%,transparent)] text-[var(--type-violet)]",
    raterTypes: ["progress_survey"],
  },
  {
    key: "self",
    label: "Öz",
    description: "Katılımcı → kendisi",
    icon: CircleUser,
    iconClass: "bg-[color-mix(in_srgb,var(--chart-self)_16%,transparent)] text-[var(--chart-self)]",
    raterTypes: ["self"],
  },
  {
    key: "teammate",
    label: "Akran",
    description: "Katılımcı ↔ katılımcı",
    icon: Users,
    iconClass: "bg-[color-mix(in_srgb,var(--chart-peer)_16%,transparent)] text-[var(--chart-peer)]",
    raterTypes: ["teammate"],
  },
  {
    key: "lead",
    label: "Lead",
    description: "Ekip lideri ↔ katılımcı",
    icon: Flag,
    iconClass: "bg-[color-mix(in_srgb,var(--type-lead)_16%,transparent)] text-[var(--type-lead)]",
    raterTypes: ["lead", "member_to_lead"],
  },
  {
    key: "technical",
    label: "Teknik",
    description: "Teknik liderlik ↔ katılımcı",
    icon: Code,
    iconClass: "bg-[color-mix(in_srgb,var(--type-technical)_16%,transparent)] text-[var(--type-technical)]",
    raterTypes: ["technical_lead", "member_to_technical_lead"],
  },
  {
    key: "mentor",
    label: "Mentor",
    description: "Mentor ↔ katılımcı",
    icon: GraduationCap,
    iconClass: "bg-[color-mix(in_srgb,var(--chart-mentor)_16%,transparent)] text-[var(--chart-mentor)]",
    raterTypes: ["mentor", "member_to_mentor"],
  },
] as const satisfies readonly EvaluationTypeSpec[];

export type EvaluationTypeKey = (typeof EVALUATION_TYPES)[number]["key"];

/** Icon tile classes of a type (shared by rows, list cards and the type page tabs). */
export function evaluationTypeIconClass(key: EvaluationTypeKey): string {
  return evaluationTypeOf(key).iconClass;
}

/** One row of the card: only types with tasks get a row. */
/** Plain data, so a server component can pass it to a client one (the icon comes from the key). */
export type EvaluationTypeRowData = {
  key: EvaluationTypeKey;
  label: string;
  description: string;
  assigned: number;
  completed: number;
  /** Whole percent, 0 when nothing is assigned. */
  percent: number;
};

export type EvaluationTypeSummary = {
  assigned: number;
  completed: number;
  /** Distinct participants (the "member" side of each task). */
  participantCount: number;
  rows: EvaluationTypeRowData[];
};

/**
 * Direction names for the people table ("Lead → Üye"). The database relations
 * use the labels of rater-types.ts; the prototype values have their own here.
 */
const DIRECTION_LABELS: Readonly<Record<string, string>> = {
  ...RATER_TYPE_LABELS,
  progress_survey: "İlerleme anketi",
  lead: "Lead → Üye",
  member_to_lead: "Üye → Lead",
  technical_lead: "Teknik liderlik → Üye",
  member_to_technical_lead: "Üye → Teknik liderlik",
};

export function directionLabel(raterType: string): string {
  return DIRECTION_LABELS[raterType] ?? raterType;
}

/** Link of a type row: the type detail page of the period (task 029). */
export function evaluationTypeHref(periodId: string, key: EvaluationTypeKey): string {
  return `${PERIOD_LIST_PATH}/${periodId}/tur/${key}`;
}

/** Reads a URL key (e.g. the `<tur>` route segment); only the row keys are accepted. */
export function parseEvaluationTypeKey(value: unknown): EvaluationTypeKey | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return EVALUATION_TYPES.find((type) => type.key === raw)?.key ?? null;
}

export function evaluationTypeOf(key: EvaluationTypeKey): (typeof EVALUATION_TYPES)[number] {
  // Every key comes from EVALUATION_TYPES, so the find always succeeds.
  return EVALUATION_TYPES.find((type) => type.key === key) ?? EVALUATION_TYPES[0];
}

export function isOfEvaluationType(raterType: RaterType | string, key: EvaluationTypeKey): boolean {
  return (evaluationTypeOf(key).raterTypes as readonly string[]).includes(raterType);
}

/** True for "member → …" tasks, where the rater is the participant. */
function isMemberToRelation(raterType: string): boolean {
  return raterType.startsWith("member_to_");
}

type SummarizableAssignment = {
  raterType: RaterType | string;
  status: string;
  raterId: string | null;
  rateeId: string;
};

function percentOf(completed: number, assigned: number): number {
  return assigned === 0 ? 0 : Math.round((completed / assigned) * 100);
}

/**
 * Totals, participant count and the type rows (prototype order, only types
 * with tasks). "Completed" is the database status `completed` (sent form).
 * Tasks of an unknown relation count in the totals but get no row.
 */
export function summarizeEvaluationTypes(
  assignments: readonly SummarizableAssignment[],
): EvaluationTypeSummary {
  const participants = new Set<string>();
  let completed = 0;
  for (const row of assignments) {
    if (row.status === "completed") completed += 1;
    const participantId = isMemberToRelation(row.raterType) ? row.raterId : row.rateeId;
    if (participantId) participants.add(participantId);
  }

  const rows = EVALUATION_TYPES.flatMap((type): EvaluationTypeRowData[] => {
    const tasks = assignments.filter((row) => isOfEvaluationType(row.raterType, type.key));
    if (tasks.length === 0) return [];
    const done = tasks.filter((row) => row.status === "completed").length;
    return [
      {
        key: type.key,
        label: type.label,
        description: type.description,
        assigned: tasks.length,
        completed: done,
        percent: percentOf(done, tasks.length),
      },
    ];
  });

  return { assigned: assignments.length, completed, participantCount: participants.size, rows };
}

/**
 * Names of the other side of a two-way relation, once each, in Turkish order:
 * raters of the forward tasks and ratees of the "member → …" tasks. Used for
 * the Lead, Teknik liderlik and Mentor lines of the info card.
 */
export function relationPartnerNames(
  assignments: readonly {
    raterType: RaterType | string;
    raterId: string | null;
    raterName: string;
    rateeId: string;
    rateeName: string;
  }[],
  key: EvaluationTypeKey,
): string[] {
  const [forward, reverse] = evaluationTypeOf(key).raterTypes as readonly string[];
  const byId = new Map<string, string>();
  for (const row of assignments) {
    if (row.raterType === forward && row.raterId !== null) byId.set(row.raterId, row.raterName);
    if (reverse !== undefined && row.raterType === reverse) byId.set(row.rateeId, row.rateeName);
  }
  return [...byId.values()].sort((a, b) => a.localeCompare(b, "tr"));
}
