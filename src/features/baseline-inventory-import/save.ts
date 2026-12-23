// US 2.1.1 – envanter dosyasını kaydetme kuralları.
// Akış (ADR-0012): saveImport dosyayı yeniden okuyup doğrular ve imports +
// import_rows yazar → envanter görevleri açılır → cevaplar
// deg360.import_responses ile tek işlemde yazılır → finishImport.
// Supabase'e bağlanan kısımlar dışarıdan verilir (test edilebilir); bağlantı
// actions.ts ve save-supabase.ts'de.
//
// Envanter görevi katılımcının kendisine açılır (rater = ratee = katılımcı,
// rater_type = self): "kişi kendine yalnız self ile atanır" (360 Veritabanı
// Kararları, 7 Aralık). insert_assignments yalnızca taslak dönemde görev açar;
// import_responses yalnızca sistem dışı ve sonucu yayımlanmamış döneme yazar.
import "server-only";

import type { ImportSpec } from "@/lib/import/check-file";
import type { SavedRow, SaveImportOptions, SaveImportResult } from "@/lib/import/import-flow";
import { type ImportIssueListData, toIssueListData } from "@/lib/import/issue-view";
import type { ImportIssue } from "@/lib/import/types";

import type { InventoryQuestionRef } from "./context";
import { type InventoryImportContext, inventoryRowIssues, inventorySpec, periodBlockMessage, RESULTS_PUBLISHED } from "./process";
import {
  CANNOT_EVALUATE_CHOICE,
  INVENTORY_CONFIG,
  inventoryHeaderProblem,
  type InventoryItem,
  type InventoryKind,
  type InventoryRow,
  inventorySaveSchema,
  isChoiceItem,
  PERIOD_NOT_FOUND,
} from "./schemas";

export type InventorySaveContext = InventoryImportContext & {
  periodStatus: string | null;
  resultsPublished: boolean;
  questions: Record<string, InventoryQuestionRef>;
  assignedParticipantIds: string[];
};

/** insert_assignments satırı. */
export type InventoryAssignmentInput = {
  rater_id: string;
  ratee_id: string;
  rater_type: "self";
};

/** import_responses satırı (divizyon-veri 20261210160000). */
export type ImportResponseRow = {
  assignment_id: string;
  period_question_id: string;
  option_id: string | null;
  /** Yalnızca çok seçimli soruda (option_id yerine); boş dizi cevap yok demektir. */
  option_ids?: string[];
  text_answer: string | null;
  import_row_id: string;
};

export type ImportResponsesResult = { inserted: number; updated: number; skipped: number };

/** Kullanıcıya olduğu gibi gösterilebilen hata (ör. dönem taslak değil). */
export class InventorySaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InventorySaveError";
  }
}

// ---------------------------------------------------------------------------
// Saf fonksiyonlar
// ---------------------------------------------------------------------------

/** Görevi olmayan katılımcılar için açılacak envanter görevleri (self). */
export function buildInventoryAssignments(
  participantIds: readonly string[],
  existingAssignments: readonly { ratee_id: string }[],
): InventoryAssignmentInput[] {
  const has = new Set(existingAssignments.map((assignment) => assignment.ratee_id));
  return [...new Set(participantIds)]
    .filter((id) => !has.has(id))
    .map((id) => ({ rater_id: id, ratee_id: id, rater_type: "self" }));
}

/**
 * Kaydedilen satırları import_responses satırlarına çevirir. Her cevap dosyadaki
 * satırına (import_row_id) bağlanır. Ölçek maddesi puanın seçeneğiyle, seçenekli madde
 * (çoktan seçmeli, doğru/yanlış) seçeneğin adıyla bulunan seçenekle yazılır; puan
 * seçenekten gelir. Çok seçimli madde seçenek dizisiyle (option_ids) yazılır, puanlanmaz. Açık uçlu madde metin olarak yazılır.
 *
 * Her madde için satır yazılır. "Değerlendiremiyorum" ve boş hücre seçeneksiz ve
 * metinsiz (puansız) yazılır: "güncelle" seçiliyken eski puan böylece silinir ve
 * bütün cevapları boş olan katılımcının görevi de tamamlanmış sayılır (import_responses
 * yazdığı görevi tamamlar). Aktarım "Değerlendiremiyorum"u ayrıca taşımaz (DB kararı).
 */
export function toImportResponseRows(
  rows: readonly SavedRow<InventoryRow>[],
  items: readonly InventoryItem[],
  questions: Record<string, InventoryQuestionRef>,
  assignmentIdByParticipant: ReadonlyMap<string, string>,
): ImportResponseRow[] {
  const result: ImportResponseRow[] = [];
  for (const row of rows) {
    const assignmentId = assignmentIdByParticipant.get(row.data.participantId);
    if (assignmentId === undefined) {
      throw new Error(`No inventory assignment for row ${row.rowNumber}.`);
    }

    for (const item of items) {
      const question = questions[item.code];
      if (question === undefined) throw new Error(`No question for item ${item.code}.`);
      result.push({
        assignment_id: assignmentId,
        period_question_id: question.periodQuestionId,
        import_row_id: row.importRowId,
        ...answer(row.data, item, question),
      });
    }
  }
  return result;
}

export function answer(
  data: Pick<InventoryRow, "scores" | "choices" | "selections" | "texts">,
  item: InventoryItem,
  question: InventoryQuestionRef,
): Pick<ImportResponseRow, "option_id" | "option_ids" | "text_answer"> {
  const empty = { option_id: null, text_answer: null };

  if (item.scored) {
    const value = data.scores[item.code];
    if (typeof value !== "number") return empty;
    const optionId = question.optionIdByScore[value];
    if (optionId === undefined) throw new Error(`No option for score ${value} in item ${item.code}.`);
    return { option_id: optionId, text_answer: null };
  }

  const optionIdOf = (label: string): string => {
    const optionId = question.optionIdByLabel[label];
    if (optionId === undefined) throw new Error(`No option "${label}" in item ${item.code}.`);
    return optionId;
  };

  if (isChoiceItem(item) && item.multiple) {
    return { ...empty, option_ids: (data.selections?.[item.code] ?? []).map(optionIdOf) };
  }

  if (isChoiceItem(item)) {
    const label = data.choices[item.code];
    if (label === undefined || label === CANNOT_EVALUATE_CHOICE) return empty;
    return { option_id: optionIdOf(label), text_answer: null };
  }

  const text = data.texts[item.code]?.trim();
  return text ? { option_id: null, text_answer: text } : empty;
}

// ---------------------------------------------------------------------------
// Server Action kuralları
// ---------------------------------------------------------------------------

export type InventorySaveState =
  | { status: "idle" }
  | { status: "error"; message: string; issueList: ImportIssueListData | null }
  | {
      status: "saved";
      /** deg360.imports kimliği: aktarım detay ekranına (düzeltme, US 2.4.5) bağlantı için. */
      importId: string;
      /** Cevabı yazılan katılımcı (satır) sayısı. */
      savedRows: number;
      responses: ImportResponsesResult;
      issueList: ImportIssueListData;
    };

export type SaveDeps = {
  /** Oturum ve izinler: imports:create, assignments:create, responses:create (import_responses). */
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  /** Dönem yoksa ya da bu envanter türünün dönemi değilse null. */
  loadContext: (periodId: string) => Promise<InventorySaveContext | null>;
  /** Ortak akışın saveImport adımı. */
  saveFile: (
    path: string,
    spec: ImportSpec<string, InventoryRow>,
    options: Omit<SaveImportOptions<InventoryRow>, "kind">,
  ) => Promise<SaveImportResult<InventoryRow>>;
  /** Katılımcıların envanter görevlerini açar (yoksa) ve katılımcı → görev kimliğini döner. */
  ensureAssignments: (periodId: string, participantIds: string[]) => Promise<Map<string, string>>;
  importResponses: (rows: ImportResponseRow[], overwrite: boolean) => Promise<ImportResponsesResult>;
  finish: (importId: string, status: "done" | "failed") => Promise<void>;
  logError: (error: unknown) => void;
};

const GENERIC_ERROR = "Kayıt sırasında beklenmeyen bir hata oluştu. Lütfen tekrar dene.";
const WRITE_ERROR = "Cevaplar kaydedilemedi; hiçbir cevap yazılmadı. Lütfen tekrar dene.";

function fail(message: string, issues: ImportIssue[] | null = null): InventorySaveState {
  return { status: "error", message, issueList: issues === null ? null : toIssueListData(issues) };
}

export async function saveInventoryUpload(
  formData: FormData,
  deps: SaveDeps,
  kind: InventoryKind = "baseline_inventory",
): Promise<InventorySaveState> {
  // 1. Yetki: Server Action dışarıdan da çağrılabilir.
  const auth = await deps.authorize();
  if (!auth.ok) return fail(auth.message);

  // 2. Form.
  const parsed = inventorySaveSchema.safeParse({
    periodId: formData.get("periodId"),
    path: formData.get("path"),
    fileName: formData.get("fileName"),
    mode: formData.get("mode"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? GENERIC_ERROR);
  const { periodId, path, fileName, mode } = parsed.data;

  let importId: string | null = null;
  try {
    const context = await deps.loadContext(periodId);
    if (context === null) return fail(PERIOD_NOT_FOUND);
    if (context.items.length === 0) return fail(INVENTORY_CONFIG[kind].noItemsMessage);
    const headerProblem = inventoryHeaderProblem(context.items);
    if (headerProblem !== null) return fail(headerProblem);
    if (context.resultsPublished) return fail(RESULTS_PUBLISHED);

    // 3. imports + import_rows. Tekrar eden / kayıtlı katılımcılar ve yazılamayacak
    //    cevaplar import_rows'a yazılmadan önce ayıklanır (classify).
    const saved = await deps.saveFile(path, inventorySpec(context), {
      periodId,
      fileName,
      async classify(valid, table) {
        const { errors, warnings } = inventoryRowIssues(valid, context, mode, table);
        return [...errors, ...warnings];
      },
    });
    if (!saved.ok) {
      return saved.reason === "duplicate"
        ? fail(saved.message)
        : fail("Dosya aktarılamadı. Sorunları düzeltip tekrar yükle.", saved.issues);
    }
    importId = saved.importId;

    // 4. Görevler ve cevaplar.
    let responses: ImportResponsesResult = { inserted: 0, updated: 0, skipped: 0 };
    if (saved.valid.length > 0) {
      const participantIds = saved.valid.map((row) => row.data.participantId);
      // Önizlemeyle aynı kural; arada dönem değiştiyse aktarım "başarısız" kapanır.
      const blocked = periodBlockMessage(context, participantIds);
      if (blocked !== null) throw new InventorySaveError(blocked);
      const assignments = await deps.ensureAssignments(periodId, participantIds);
      const rows = toImportResponseRows(saved.valid, context.items, context.questions, assignments);
      responses = await deps.importResponses(rows, mode === "update");
    }

    // 5. Aktarımı kapat.
    await deps.finish(importId, "done");
    return {
      status: "saved",
      importId,
      savedRows: saved.valid.length,
      responses,
      issueList: toIssueListData(saved.issues),
    };
  } catch (error) {
    deps.logError(error);
    if (importId !== null) {
      try {
        await deps.finish(importId, "failed");
      } catch (finishError) {
        deps.logError(finishError);
      }
    }
    if (error instanceof InventorySaveError) return fail(error.message);
    return fail(importId === null ? GENERIC_ERROR : WRITE_ERROR);
  }
}
