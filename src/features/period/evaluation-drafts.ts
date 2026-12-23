// Taslak değerlendirmeler (Efe, 21 Ara): a half finished "Değerlendirme oluştur"
// flow is kept in deg360.evaluation_drafts so the program team can continue it
// later, from the same step with what was entered. Three flows: the sprint wizard,
// the standalone screen and the inventory wizard.
//
// Pure: payload schemas, labels, titles, links and the save / delete rules. The
// table is reached through evaluation-drafts-store.ts (server only).
//
// Not to be confused with "Taslak kaydet" in the flows, which creates draft
// PERIODS from complete data; these are unfinished create flows.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import { EVALUATION_TYPES, type EvaluationTypeKey } from "./evaluation-types";

export const DRAFTS_PATH = "/donemler/yeni/taslaklar";
export const DRAFTS_BUTTON_LABEL = "Taslak değerlendirmeler";
export const DRAFTS_PAGE_TITLE = "Yarım Kalan Oluşturmalar";
export const DRAFTS_PAGE_DESCRIPTION =
  "Oluşturulurken yarıda bırakılan değerlendirmeler. Program ekibi hepsini görür; devam edince kalınan adımdan sürer. Bunlar henüz dönem değildir.";

export const DRAFT_KINDS = ["sprint", "standalone", "inventory"] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const DRAFT_KIND_LABELS: Record<DraftKind, string> = {
  sprint: "Sprint değerlendirmesi",
  standalone: "Sprintten bağımsız değerlendirme",
  inventory: "Envanter testi",
};

/** `?tur=` of /donemler/yeni for each flow (create-choice.ts). */
const KIND_CHOICE_PARAM: Record<DraftKind, string> = {
  sprint: "sprint",
  standalone: "bagimsiz",
  inventory: "envanter",
};

/** Step names of each flow, as the flows show them (index = stored step). */
const KIND_STEP_LABELS: Record<DraftKind, readonly string[]> = {
  // Efe (22 Ara): Ekipler adımı Sprint ile Türler arasında.
  sprint: ["Sprint", "Ekipler", "Türler", "Atamalar", "Formlar", "Takvim", "Kontrol"],
  // 072: the standalone screen in steps (STANDALONE_STEPS); older drafts are on step 0.
  standalone: ["Ad ve süre", "Form", "Kişiler", "İlişki", "Kontrol"],
  inventory: ["Sorular", "Katılımcılar", "Özet"],
};

export const MAX_DRAFT_STEP = 20;
export const MAX_DRAFT_TITLE = 200;

/** "Formlar adımında". */
export function draftStepLabel(kind: DraftKind, step: number): string {
  const label = KIND_STEP_LABELS[kind][step];
  return label ? `${label} adımında` : "Başlangıçta";
}

/** Link that opens the flow on the draft: /donemler/yeni?tur=sprint&taslak=<id>. */
export function draftResumeHref(draft: { id: string; kind: DraftKind; iterationId?: number | null }): string {
  const query = new URLSearchParams({ tur: KIND_CHOICE_PARAM[draft.kind] });
  if (draft.iterationId !== undefined && draft.iterationId !== null) query.set("donem", String(draft.iterationId));
  query.set("taslak", draft.id);
  return `/donemler/yeni?${query.toString()}`;
}

/** `?taslak=<id>` of /donemler/yeni; null when absent. */
export function draftIdFromParams(params: Record<string, string | string[] | undefined>): string | null {
  const value = params.taslak;
  const id = Array.isArray(value) ? value[0] : value;
  return id && id.trim() ? id.trim() : null;
}

// ── Payloads ──────────────────────────────────────────────────────────────
// What each flow keeps. Read back with these schemas; ids that no longer exist
// are dropped by the flow when it starts (see the restore helpers there).

const day = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]);
/** "HH:mm" of <input type="time"> (055). */
const time = z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]);
const ids = (max: number) => z.array(z.string().min(1).max(64)).max(max);
const numberIds = (max: number) => z.array(z.number().int().positive()).max(max);
const TYPE_KEYS = EVALUATION_TYPES.map((type) => type.key) as [EvaluationTypeKey, ...EvaluationTypeKey[]];

export const sprintDraftPayloadSchema = z.object({
  sprintIds: numberIds(200),
  types: z.array(z.enum(TYPE_KEYS)).max(TYPE_KEYS.length),
  peerCount: z.number().int().min(1).max(20),
  /** Form choice per type; only older drafts have it (Efe, 21 Ara: no form select any more). */
  formChoices: z.record(z.string().max(40), z.string().max(100)).optional(),
  schedule: z.object({
    startsOn: day,
    endsOn: day,
    autoSend: z.boolean(),
    sendReminders: z.boolean(),
  }),
  scheduleTouched: z.boolean(),
  /** Ekipler (Efe, 22 Ara): kaldırılan "sprintId:teamId" anahtarları; eski taslaklarda yok (hepsi seçili, adım yok). */
  excludedSquadKeys: z.array(z.string().max(40)).max(2000).optional(),
  /** Bank questions per type that differ from the bank default; absent in older drafts. */
  selectedQuestionIds: z.record(z.string().max(40), ids(500)).optional(),
  /**
   * Typed scoring weights (Kontrol step); absent in older drafts, missing values show defaults.
   * Older drafts may also hold `questionWeights` (before 23 Ara): not read any more.
   */
  typeWeights: z.record(z.string().max(40), z.string().max(12)).optional(),
  competencyWeights: z
    .record(z.string().max(64), z.string().max(12))
    .refine((value) => Object.keys(value).length <= 500)
    .optional(),
});

export const standaloneDraftPayloadSchema = z.object({
  /** The selected forms in the order selected (075); absent in older drafts. */
  formIds: z.array(z.string().max(64)).max(80).optional(),
  /** The one selected form of older drafts (before 075); read only, as `formIds`. */
  formId: z.string().max(64).nullable().optional(),
  // "all" (Bütün katılımcılar) only in older drafts (053): restoreStandaloneDraft turns
  // it into "Kişi seç" with everyone selected; a new save may not send it.
  audienceMode: z.enum(["all", "sprint", "squad", "person", "mentors"]),
  sprintIds: numberIds(200),
  squadIds: numberIds(500),
  personIds: ids(5000),
  /** The chosen relations (077); absent in older drafts. */
  subjects: z.array(z.enum(["self", "each_other", "person", "program"])).max(4).optional(),
  /** The one relation of older drafts (before 077); read only, as `subjects`. */
  subject: z.enum(["self", "each_other", "person", "program"]).nullable().optional(),
  subjectPersonId: z.string().max(64).nullable(),
  name: z.string().max(MAX_DRAFT_TITLE),
  nameEdited: z.boolean(),
  startsOn: day,
  endsOn: day,
  /** "Açılış" and "Bitiş" times (055); absent in older drafts (they open with the default times). */
  startsTime: time.optional(),
  endsTime: time.optional(),
  /**
   * The single form made on the screen in older drafts (053). Read only:
   * restoreStandaloneDraft turns it into the first entry of `customForms`.
   */
  customForm: z
    .object({ name: z.string().max(MAX_DRAFT_TITLE), questionIds: ids(500) })
    .nullable()
    .optional(),
  /** The forms made on the screen, in the order made (067); absent in older drafts. */
  customForms: z
    .array(
      z.object({
        id: z.string().max(64),
        name: z.string().max(MAX_DRAFT_TITLE),
        questionIds: ids(500),
      }),
    )
    .max(50)
    .optional(),
  /** Ready forms edited for this evaluation (054): form id → its copy; absent in older drafts. */
  formEdits: z
    .record(z.string().max(64), z.object({ name: z.string().max(MAX_DRAFT_TITLE), questionIds: ids(500) }))
    .refine((edits) => Object.keys(edits).length <= 20, { error: "Çok fazla düzenlenmiş form var." })
    .optional(),
  /** Ready forms removed from the list with "Sil" (054); absent in older drafts. */
  hiddenFormIds: z.array(z.string().max(64)).max(20).optional(),
});

/** A save of the standalone screen: as stored, without the dropped "all" (053). */
const standaloneDraftSaveSchema = standaloneDraftPayloadSchema.refine(
  (payload) => payload.audienceMode !== "all",
  { error: "“Bütün katılımcılar” artık seçilemez.", path: ["audienceMode"] },
);

export const inventoryDraftPayloadSchema = z.object({
  selectedIds: ids(5000),
  source: z.enum(["baseline_inventory", "end_inventory"]).nullable(),
  /** The sprint and kind the draft was made for; the wizard itself always follows the active sprint. */
  sprintId: z.number().int().positive().nullable().optional(),
  /** Picked questions of a baseline inventory, by text (missing in older drafts). */
  questionBodies: z.array(z.string().max(2000)).max(500).optional(),
  startsOn: day,
  endsOn: day,
});

export type SprintDraftPayload = z.infer<typeof sprintDraftPayloadSchema>;
export type StandaloneDraftPayload = z.infer<typeof standaloneDraftPayloadSchema>;
export type InventoryDraftPayload = z.infer<typeof inventoryDraftPayloadSchema>;

export type DraftPayloads = {
  sprint: SprintDraftPayload;
  standalone: StandaloneDraftPayload;
  inventory: InventoryDraftPayload;
};

const PAYLOAD_SCHEMAS = {
  sprint: sprintDraftPayloadSchema,
  standalone: standaloneDraftPayloadSchema,
  inventory: inventoryDraftPayloadSchema,
} as const;

/** The stored payload of a kind, or null when it no longer fits (then the draft cannot be continued). */
export function parseDraftPayload<K extends DraftKind>(kind: K, payload: unknown): DraftPayloads[K] | null {
  const parsed = PAYLOAD_SCHEMAS[kind].safeParse(payload);
  return parsed.success ? (parsed.data as DraftPayloads[K]) : null;
}

// ── Titles ────────────────────────────────────────────────────────────────

function clampTitle(title: string): string {
  const trimmed = title.trim();
  return trimmed.length <= MAX_DRAFT_TITLE ? trimmed : `${trimmed.slice(0, MAX_DRAFT_TITLE - 1)}…`;
}

/** "Sprint 3, Sprint 4"; more than three: "Sprint 1, Sprint 2, Sprint 3 +2". */
export function sprintDraftTitle(sprintLabels: readonly string[]): string {
  if (sprintLabels.length === 0) return DRAFT_KIND_LABELS.sprint;
  const shown = sprintLabels.slice(0, 3).join(", ");
  return clampTitle(sprintLabels.length > 3 ? `${shown} +${sprintLabels.length - 3}` : shown);
}

/** The name typed or suggested, else the form's name, else the kind. */
export function standaloneDraftTitle(name: string, formName: string | null): string {
  return clampTitle(name.trim() || formName?.trim() || DRAFT_KIND_LABELS.standalone);
}

const INVENTORY_TITLES = { baseline_inventory: "Başlangıç envanteri", end_inventory: "Bitiş envanteri" } as const;

export function inventoryDraftTitle(source: InventoryDraftPayload["source"]): string {
  return source ? INVENTORY_TITLES[source] : DRAFT_KIND_LABELS.inventory;
}

// ── Rows ──────────────────────────────────────────────────────────────────

/** A row of deg360.evaluation_drafts as read (checked with this schema in the store). */
export const draftRowSchema = z.object({
  id: z.string(),
  kind: z.enum(DRAFT_KINDS),
  iteration_id: z.number().int().nullable(),
  step: z.number().int(),
  payload: z.unknown(),
  title: z.string(),
  version: z.number().int(),
  created_by: z.string().nullable(),
  updated_by: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type DraftRow = z.infer<typeof draftRowSchema>;

/** A list row (DRAFTS_PATH). */
export type EvaluationDraftSummary = {
  id: string;
  kind: DraftKind;
  kindLabel: string;
  title: string;
  stepLabel: string;
  iterationId: number | null;
  /** ISO time of the last save. */
  updatedAt: string;
  /** "Ayşe Yılmaz"; null when the user is gone or unnamed. */
  updatedByName: string | null;
  version: number;
  href: string;
};

export function toDraftSummary(row: DraftRow, names: ReadonlyMap<string, string>): EvaluationDraftSummary {
  return {
    id: row.id,
    kind: row.kind,
    kindLabel: DRAFT_KIND_LABELS[row.kind],
    title: row.title || DRAFT_KIND_LABELS[row.kind],
    stepLabel: draftStepLabel(row.kind, row.step),
    iterationId: row.iteration_id,
    updatedAt: row.updated_at,
    updatedByName: row.updated_by ? (names.get(row.updated_by) ?? null) : null,
    version: row.version,
    href: draftResumeHref({ id: row.id, kind: row.kind, iterationId: row.iteration_id }),
  };
}

/** A draft opened in its flow: the step to start on and the parsed payload. */
export type OpenedDraft<K extends DraftKind = DraftKind> = {
  id: string;
  kind: K;
  step: number;
  version: number;
  iterationId: number | null;
  payload: DraftPayloads[K];
};

export function toOpenedDraft<K extends DraftKind>(row: DraftRow, kind: K): OpenedDraft<K> | null {
  if (row.kind !== kind) return null;
  const payload = parseDraftPayload(kind, row.payload);
  if (payload === null) return null;
  return {
    id: row.id,
    kind,
    step: Math.min(Math.max(row.step, 0), MAX_DRAFT_STEP),
    version: row.version,
    iterationId: row.iteration_id,
    payload,
  };
}

// ── Save and delete ───────────────────────────────────────────────────────

const saveBase = {
  /** Absent: a new draft. */
  id: z.uuid().optional(),
  /** The version this save was made from (with `id`). */
  version: z.number().int().min(1).optional(),
  step: z.number().int().min(0).max(MAX_DRAFT_STEP),
  iterationId: z.number().int().positive().nullable(),
  title: z.string().max(MAX_DRAFT_TITLE * 2),
};

export const saveDraftInputSchema = z.discriminatedUnion("kind", [
  z.object({ ...saveBase, kind: z.literal("sprint"), payload: sprintDraftPayloadSchema }),
  z.object({ ...saveBase, kind: z.literal("standalone"), payload: standaloneDraftSaveSchema }),
  z.object({ ...saveBase, kind: z.literal("inventory"), payload: inventoryDraftPayloadSchema }),
]);

export type SaveDraftInput = z.input<typeof saveDraftInputSchema>;

export const DRAFT_MESSAGES = {
  invalid: "Taslak kaydedilemedi: bilgiler okunamadı.",
  unexpected: "Taslak kaydedilemedi. Lütfen tekrar dene.",
  conflict: "Bu taslak başka biri tarafından güncellendi.",
  notFound: "Bu taslak silinmiş.",
  deleteFailed: "Taslak silinemedi. Lütfen tekrar dene.",
  openFailed: "Taslak açılamadı. Silinmiş ya da başka bir değerlendirme türüne ait olabilir.",
  listFailed: "Taslaklar yüklenemedi. Sayfayı yenileyip tekrar dene.",
} as const;

export type DraftSaveOutcome =
  | { ok: true; data: { id: string; version: number; updatedAt: string } }
  | { ok: false; reason: "denied" | "invalid" | "conflict" | "notFound" | "error"; message: string };

export type DraftWrite = {
  kind: DraftKind;
  step: number;
  iteration_id: number | null;
  title: string;
  payload: unknown;
  updated_by: string;
};

export type SaveDraftDeps = {
  authorize: () => Promise<{ ok: true; userId: string } | { ok: false; message: string }>;
  insert: (row: DraftWrite & { created_by: string }) => Promise<DraftRow>;
  /** Updates only when the row still has `expectedVersion`; null otherwise. */
  update: (id: string, expectedVersion: number, row: DraftWrite & { version: number }) => Promise<DraftRow | null>;
  exists: (id: string) => Promise<boolean>;
  logError?: (error: unknown) => void;
};

/**
 * Permission first, then the input. A new draft is inserted; an existing one is
 * updated only from the version it was read at (optimistic lock): otherwise the
 * caller hears "conflict" (someone else saved) or "notFound" (it was deleted).
 */
export async function saveEvaluationDraft(input: unknown, deps: SaveDraftDeps): Promise<DraftSaveOutcome> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, reason: "denied", message: auth.message };
    const parsed = saveDraftInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, reason: "invalid", message: DRAFT_MESSAGES.invalid };
    const value = parsed.data;
    const write: DraftWrite = {
      kind: value.kind,
      step: value.step,
      iteration_id: value.iterationId,
      title: clampTitle(value.title) || DRAFT_KIND_LABELS[value.kind],
      payload: value.payload,
      updated_by: auth.userId,
    };

    if (value.id === undefined) {
      const row = await deps.insert({ ...write, created_by: auth.userId });
      return { ok: true, data: { id: row.id, version: row.version, updatedAt: row.updated_at } };
    }
    if (value.version === undefined) return { ok: false, reason: "invalid", message: DRAFT_MESSAGES.invalid };

    const row = await deps.update(value.id, value.version, { ...write, version: value.version + 1 });
    if (row) return { ok: true, data: { id: row.id, version: row.version, updatedAt: row.updated_at } };
    return (await deps.exists(value.id))
      ? { ok: false, reason: "conflict", message: DRAFT_MESSAGES.conflict }
      : { ok: false, reason: "notFound", message: DRAFT_MESSAGES.notFound };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, reason: "error", message: DRAFT_MESSAGES.unexpected };
  }
}

export const deleteDraftInputSchema = z.object({ id: z.uuid() });

export type DeleteDraftDeps = {
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  /** Deleting a draft that is already gone is not an error. */
  remove: (id: string) => Promise<void>;
  logError?: (error: unknown) => void;
};

export async function deleteEvaluationDraft(input: unknown, deps: DeleteDraftDeps): Promise<ActionResult> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };
    const parsed = deleteDraftInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: DRAFT_MESSAGES.deleteFailed };
    await deps.remove(parsed.data.id);
    return { ok: true, data: undefined };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: DRAFT_MESSAGES.deleteFailed };
  }
}

// ── Time ──────────────────────────────────────────────────────────────────

const CLOCK = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
const DATE_TIME = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "14:32" (Turkey time), for "Kaydedildi · 14:32". */
export function formatDraftClock(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : CLOCK.format(date);
}

/** "21.12.2026 14:32" (Turkey time), for the list. */
export function formatDraftDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : DATE_TIME.format(date);
}
