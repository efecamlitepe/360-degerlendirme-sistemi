import { z } from "zod";

import { RATER_TYPES, type RaterType } from "@/lib/rater-types";
import type { Database } from "@/types/database";

import { parseIstanbulDateTime } from "./date-time";

// Period creation form (US 1.1.1 / US 1.1.5).
// The same schema runs in the form and on the server (ADR-0007).
// In create mode, selecting a sprint pre-fills endsAt to sprint ends_on + 3 calendar days at 23:59 (Turkey time);
// the program team can still adjust both dates manually.

function requiredText(message: string) {
  return z.string({ error: message }).trim().min(1, { error: message });
}

/** True for a positive whole number written as text, e.g. "12". */
export function isPositiveIntegerText(value: string): boolean {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

// Sprint and team ids are bigint in the database, but <select> values are text,
// so the schema keeps them as text. They are turned into numbers when saving.
function requiredId(requiredMessage: string, invalidMessage: string) {
  return requiredText(requiredMessage).refine(
    // An empty value already has the "required" message; don't add a second one.
    (value) => value === "" || isPositiveIntegerText(value),
    { error: invalidMessage }
  );
}

function requiredDateTime(message: string) {
  return requiredText(message).refine(
    // An empty value already has the "required" message; don't add a second one.
    (value) => value === "" || parseIstanbulDateTime(value) !== null,
    { error: "Geçerli bir tarih ve saat gir." }
  );
}

const dateFields = z.object({
  startsAt: requiredDateTime("Başlangıç tarihi zorunludur."),
  endsAt: requiredDateTime("Bitiş tarihi zorunludur."),
});

/**
 * Where a period's answers come from (US 2.2.1). "system": evaluations filled in the app,
 * tied to a sprint and a team. "peer_import": past peer evaluations imported from a file;
 * no sprint or team, and its assignments are opened by the import, not by the app.
 * "baseline_inventory" / "end_inventory" (CU-z8r3fece71): answers are imported too, but the
 * period belongs to a sprint and a team; its questions come from the iteration's question set.
 * Values are the same as deg360.period_source.
 */
export const PERIOD_FORM_SOURCES = [
  "system",
  "baseline_inventory",
  "end_inventory",
  "peer_import",
] as const satisfies readonly Database["deg360"]["Enums"]["period_source"][];
export type PeriodFormSource = (typeof PERIOD_FORM_SOURCES)[number];

export const PERIOD_SOURCE_LABELS: Record<PeriodFormSource, string> = {
  system: "Sistem dönemi",
  baseline_inventory: "Başlangıç envanteri",
  end_inventory: "Bitiş envanteri",
  peer_import: "Geçmiş akran aktarımı",
};

export type InventorySource = Extract<PeriodFormSource, "baseline_inventory" | "end_inventory">;

export function isInventorySource(source: string): source is InventorySource {
  return source === "baseline_inventory" || source === "end_inventory";
}

export const PERIOD_TITLE_MAX_LENGTH = 120;

const sprintIdField = requiredId("Sprint seçimi zorunludur.", "Geçerli bir sprint seç.");
const teamIdField = requiredId("Ekip seçimi zorunludur.", "Geçerli bir ekip seç.");
const titleField = requiredText("Dönem adı zorunludur.").max(PERIOD_TITLE_MAX_LENGTH, {
  error: `Dönem adı en fazla ${PERIOD_TITLE_MAX_LENGTH} karakter olabilir.`,
});

/** Source-dependent fields, read as plain text so they can be checked even when a date is still empty. */
const sourceFields = z.object({
  source: z.enum(PERIOD_FORM_SOURCES),
  sprintId: z.string(),
  teamId: z.string(),
  title: z.string(),
});

/** Copies the first error of `schema` for `value` onto `path`. */
function checkField(ctx: z.RefinementCtx, schema: z.ZodType, value: unknown, path: string) {
  const result = schema.safeParse(value);
  if (!result.success) {
    ctx.addIssue({ code: "custom", path: [path], message: result.error.issues[0]?.message ?? "Geçersiz değer." });
  }
}

export const PERIOD_RELATION_GROUPS = [
  "self",
  "peer",
  "mentor",
  "program_team",
] as const;

export type PeriodRelationGroup = (typeof PERIOD_RELATION_GROUPS)[number];

export const PERIOD_RELATION_GROUP_LABELS: Record<PeriodRelationGroup, string> = {
  self: "Öz",
  peer: "Akran",
  mentor: "Mentor ↔ Üye",
  program_team: "Program ekibi ↔ Üye",
};

export const PERIOD_RELATION_GROUP_TO_RATER_TYPES: Record<
  PeriodRelationGroup,
  readonly RaterType[]
> = {
  self: ["self"],
  peer: ["teammate"],
  mentor: ["mentor", "member_to_mentor"],
  program_team: ["program_team", "member_to_program_team"],
};

// Efe (21 Ara) "sınır koymayalım": any count the database takes (periods_peer_count_check
// 1..20). A count larger than the team is allowed; the screens warn (peerCountExceedsTeam).
export const MIN_PEER_COUNT = 1;
export const MAX_PEER_COUNT = 20;
// Default number of peers each member evaluates in a large team (DEG-1.12 AC3, AC4).
export const DEFAULT_PEER_COUNT = 4;

export function relationGroupsToRaterTypes(
  groups: readonly PeriodRelationGroup[],
): RaterType[] {
  const expanded = new Set<RaterType>();
  for (const group of groups) {
    for (const raterType of PERIOD_RELATION_GROUP_TO_RATER_TYPES[group]) {
      expanded.add(raterType);
    }
  }
  return RATER_TYPES.filter((raterType) => expanded.has(raterType));
}

export function raterTypesToRelationGroups(
  raterTypes: readonly RaterType[],
): PeriodRelationGroup[] {
  const present = new Set<RaterType>(raterTypes);
  return PERIOD_RELATION_GROUPS.filter((group) =>
    PERIOD_RELATION_GROUP_TO_RATER_TYPES[group].some((raterType) =>
      present.has(raterType),
    ),
  );
}

export function parsePeerCountText(value: string): number | null {
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Field error of a typed peer count, or null (period forms and the sprint wizard). */
export function peerCountTextError(value: string): string | null {
  if (value === "") return "Akran sayısı zorunludur.";
  const parsed = parsePeerCountText(value);
  if (parsed === null) return "Akran sayısı tam sayı olmalıdır.";
  if (parsed < MIN_PEER_COUNT) return `Akran sayısı en az ${MIN_PEER_COUNT} olmalıdır.`;
  if (parsed > MAX_PEER_COUNT) return `Akran sayısı en fazla ${MAX_PEER_COUNT} olabilir.`;
  return null;
}

/**
 * The team has fewer other members than the peer count, so not everyone can get that many
 * peers: everyone evaluates everyone (Efe, 21 Ara). A warning, never a blocker.
 */
export function peerCountExceedsTeam(memberCount: number, peerCount: number): boolean {
  return peerCount > memberCount - 1;
}

export function resolvePeerCountForSave(
  relationGroups: readonly PeriodRelationGroup[],
  peerCountText: string,
): number {
  const parsed = parsePeerCountText(peerCountText);
  if (
    parsed !== null &&
    parsed >= MIN_PEER_COUNT &&
    parsed <= MAX_PEER_COUNT
  ) {
    return parsed;
  }
  if (relationGroups.includes("peer")) {
    throw new Error(`Invalid peerCount after validation: ${peerCountText}`);
  }
  return DEFAULT_PEER_COUNT;
}

/** Warn when peer is open and the peer count does not fit the team (peerCountExceedsTeam). */
export function needsSmallTeamPeerWarning(
  activeMemberCount: number | null | undefined,
  peerEnabled: boolean,
  peerCount: number | null,
): boolean {
  return (
    peerEnabled &&
    activeMemberCount !== null &&
    activeMemberCount !== undefined &&
    peerCount !== null &&
    peerCountExceedsTeam(activeMemberCount, peerCount)
  );
}

/** `now` is injectable so tests do not depend on the current date. */
export function createPeriodFormSchema(now: () => Date = () => new Date()) {
  return z
    .object({
      // Left out (older callers, edit form): a system period.
      source: z.enum(PERIOD_FORM_SOURCES, { error: "Dönem kaynağını seç." }).default("system"),
      // System and inventory periods need sprint and team; a peer import period needs a title instead.
      sprintId: z.string().trim().default(""),
      teamId: z.string().trim().default(""),
      title: z.string().trim().default(""),
      relationGroups: z
        .array(
          z.enum(PERIOD_RELATION_GROUPS, {
            error: "Geçersiz değerlendirme ilişkisi.",
          }),
        )
        .default([...PERIOD_RELATION_GROUPS]),
      peerCount: z.string().trim().default(String(DEFAULT_PEER_COUNT)),
      startsAt: dateFields.shape.startsAt,
      endsAt: dateFields.shape.endsAt,
    })
    .superRefine((values, ctx) => {
      if (values.source === "peer_import") {
        checkField(ctx, titleField, values.title, "title");
        return;
      }
      checkField(ctx, sprintIdField, values.sprintId, "sprintId");
      checkField(ctx, teamIdField, values.teamId, "teamId");
      // An optional title (sprint wizard, 042 EK 8) still has the length limit.
      if (values.title !== "") checkField(ctx, titleField, values.title, "title");
      // An inventory's answers come from a file: no relations or peers to choose.
      if (values.source === "system") {
        if (values.relationGroups.length === 0) {
          ctx.addIssue({
            code: "custom",
            path: ["relationGroups"],
            message: "En az bir değerlendirme ilişkisi seç.",
          });
        }
        if (values.relationGroups.includes("peer")) {
          const peerCountMessage = peerCountTextError(values.peerCount);
          if (peerCountMessage) {
            ctx.addIssue({ code: "custom", path: ["peerCount"], message: peerCountMessage });
          }
        }
      }
    }, {
      // Check these even when a date is still empty, so every field shows its error.
      when: (payload) => sourceFields.safeParse(payload.value).success,
    })
    .superRefine((values, ctx) => {
      const startsAt = parseIstanbulDateTime(values.startsAt);
      const endsAt = parseIstanbulDateTime(values.endsAt);
      if (!startsAt || !endsAt) return;

      if (endsAt.getTime() <= startsAt.getTime()) {
        ctx.addIssue({
          code: "custom",
          path: ["endsAt"],
          message: "Bitiş, başlangıçtan sonra olmalıdır.",
        });
        return;
      }

      if (endsAt.getTime() <= now().getTime()) {
        ctx.addIssue({
          code: "custom",
          path: ["endsAt"],
          message: "Bitiş tarihi geçmişte olamaz.",
        });
      }
    }, {
      // Check the date range even when another field is still empty.
      when: (payload) => dateFields.safeParse(payload.value).success,
    });
}

export const periodFormSchema = createPeriodFormSchema();

/** What the form fields hold before the schema runs. */
export type PeriodFormInput = z.input<typeof periodFormSchema>;

/** What the form holds and sends (every field filled in, "" when empty). */
export type PeriodFormValues = z.output<typeof periodFormSchema>;

/** A period id (`deg360.periods.id` is a uuid). It comes from the address bar or the browser. */
export const periodIdSchema = z.uuid();

// Which relations are open in a period, and how many peers each member evaluates.
// Every relation is open by default (US 1.3.1 AC1). User-facing messages are Turkish (ADR-0007).
export const assignmentSettingsSchema = z.object({
  self: z.boolean({ error: "Öz değerlendirme ayarı geçersiz." }).default(true),
  peer: z.boolean({ error: "Akran değerlendirmesi ayarı geçersiz." }).default(true),
  mentorToMember: z
    .boolean({ error: "Mentor → üye ayarı geçersiz." })
    .default(true),
  memberToMentor: z
    .boolean({ error: "Üye → mentor ayarı geçersiz." })
    .default(true),
  directorateToMember: z
    .boolean({ error: "Program ekibi → üye ayarı geçersiz." })
    .default(true),
  memberToDirectorate: z
    .boolean({ error: "Üye → program ekibi ayarı geçersiz." })
    .default(true),
  peerCount: z
    .number({ error: "Akran sayısı bir sayı olmalıdır." })
    .int({ error: "Akran sayısı tam sayı olmalıdır." })
    .min(MIN_PEER_COUNT, { error: `Akran sayısı en az ${MIN_PEER_COUNT} olmalıdır.` })
    .max(MAX_PEER_COUNT, { error: `Akran sayısı en fazla ${MAX_PEER_COUNT} olabilir.` })
    .default(DEFAULT_PEER_COUNT),
});

// Input may omit fields (defaults apply); output always has every field.
export type AssignmentSettingsInput = z.input<typeof assignmentSettingsSchema>;
export type AssignmentSettings = z.output<typeof assignmentSettingsSchema>;

// Period-level assignment configuration read from `deg360.periods`
// (`assignment_rater_types` and `peer_count`).
export const periodAssignmentConfigSchema = z.object({
  assignmentRaterTypes: z
    .array(z.enum(RATER_TYPES, { error: "Geçersiz değerlendirme ilişkisi." }))
    .default([...RATER_TYPES]),
  peerCount: assignmentSettingsSchema.shape.peerCount,
});

export type PeriodAssignmentConfigInput = z.input<typeof periodAssignmentConfigSchema>;
export type PeriodAssignmentConfig = z.output<typeof periodAssignmentConfigSchema>;

// Manual assignment addition form & server validation (US 1.3.3 AC1–AC3).
export const addManualAssignmentSchema = z.object({
  raterId: z.uuid({ error: "Geçerli bir değerlendiren seç." }),
  rateeId: z.uuid({ error: "Geçerli bir değerlendirilen seç." }),
  raterType: z.enum(RATER_TYPES, { error: "Geçerli bir ilişki seç." }),
});

export type AddManualAssignmentValues = z.infer<typeof addManualAssignmentSchema>;

/** An assignment id (`deg360.assignments.id` is a uuid). */
export const assignmentIdSchema = z.uuid();
