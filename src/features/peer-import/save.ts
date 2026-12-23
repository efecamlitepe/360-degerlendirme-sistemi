// US 2.2.1 – akran dosyasını kaydetme kuralları.
// Akış (ADR-0012): saveImport dosyayı yeniden okuyup doğrular ve imports +
// import_rows yazar → akran görevleri açılır → cevaplar deg360.import_responses
// ile tek işlemde yazılır → finishImport.
// Supabase'e bağlanan kısımlar dışarıdan verilir (test edilebilir); bağlantı
// actions.ts ve save-supabase.ts'de.
//
// Her cevap değerlendirilen kişinin görevine, dönemdeki soruya (yetkinliği
// sorudan gelir) ve dosyadaki satırına (import_row_id) bağlanır (AC2). Görev
// değerlendireni tutar; anonim satırda boş kalır (AC3).
import "server-only";

import type { InventoryQuestionRef } from "@/features/baseline-inventory-import/context";
import { answer, type ImportResponseRow, type ImportResponsesResult } from "@/features/baseline-inventory-import/save";
import type { InventoryItem } from "@/features/baseline-inventory-import/schemas";
import type { ImportSpec } from "@/lib/import/check-file";
import type { SavedRow, SaveImportOptions, SaveImportResult } from "@/lib/import/import-flow";
import { type ImportIssueListData, toIssueListData } from "@/lib/import/issue-view";
import type { ImportIssue } from "@/lib/import/types";

import type { PeerPair } from "./assignments";
import { type PeerImportContext, peerRowIssues, peerSpec, periodBlockMessage, RESULTS_PUBLISHED } from "./process";
import { ambiguousQuestions, ambiguousQuestionsMessage, type PeerRow, peerSaveSchema } from "./schemas";

export type { ImportResponsesResult };

/** Kullanıcıya olduğu gibi gösterilebilen hata (ör. dönem taslak değil). */
export class PeerSaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PeerSaveError";
  }
}

/** Her satır için dönemin her sorusuna bir import_responses satırı. */
export function toPeerResponseRows(
  rows: readonly SavedRow<PeerRow>[],
  items: readonly InventoryItem[],
  questions: Record<string, InventoryQuestionRef>,
  assignmentIdByRow: ReadonlyMap<number, string>,
): ImportResponseRow[] {
  const result: ImportResponseRow[] = [];
  for (const row of rows) {
    const assignmentId = assignmentIdByRow.get(row.rowNumber);
    if (assignmentId === undefined) throw new Error(`No peer assignment for row ${row.rowNumber}.`);

    for (const item of items) {
      const question = questions[item.code];
      if (question === undefined) throw new Error(`No question for column ${item.code}.`);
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

export type PeerSaveState =
  | { status: "idle" }
  | { status: "error"; message: string; issueList: ImportIssueListData | null }
  | {
      status: "saved";
      importId: string;
      /** Cevabı yazılan değerlendirme (satır) sayısı. */
      savedRows: number;
      responses: ImportResponsesResult;
      issueList: ImportIssueListData;
    };

export type PeerSaveDeps = {
  /** Oturum ve izinler: imports:create, assignments:create, responses:create (import_responses). */
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  /** Seçilen akran dönemi; yoksa ya da kaynağı akran aktarımı değilse null. */
  loadContext: (periodId: string) => Promise<PeerImportContext | null>;
  saveFile: (
    path: string,
    spec: ImportSpec<string, PeerRow>,
    options: Omit<SaveImportOptions<PeerRow>, "kind">,
  ) => Promise<SaveImportResult<PeerRow>>;
  /** Satırların görevlerini açar (gerekirse) ve satır numarası → görev kimliğini döner. */
  ensureAssignments: (periodId: string, pairs: PeerPair[]) => Promise<Map<number, string>>;
  importResponses: (rows: ImportResponseRow[], overwrite: boolean) => Promise<ImportResponsesResult>;
  finish: (importId: string, status: "done" | "failed") => Promise<void>;
  logError: (error: unknown) => void;
};

export const PERIOD_NOT_FOUND = "Seçilen dönem bulunamadı ya da akran aktarımı dönemi değil.";
export const NO_QUESTIONS = "Seçilen dönemde soru yok. Önce döneme sorular eklenmeli.";
const GENERIC_ERROR = "Kayıt sırasında beklenmeyen bir hata oluştu. Lütfen tekrar dene.";
const WRITE_ERROR = "Cevaplar kaydedilemedi; hiçbir cevap yazılmadı. Lütfen tekrar dene.";

function fail(message: string, issues: ImportIssue[] | null = null): PeerSaveState {
  return { status: "error", message, issueList: issues === null ? null : toIssueListData(issues) };
}

export async function savePeerUpload(formData: FormData, deps: PeerSaveDeps): Promise<PeerSaveState> {
  // 1. Yetki: Server Action dışarıdan da çağrılabilir.
  const auth = await deps.authorize();
  if (!auth.ok) return fail(auth.message);

  // 2. Form.
  const parsed = peerSaveSchema.safeParse({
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
    if (context.items.length === 0) return fail(NO_QUESTIONS);
    const ambiguous = ambiguousQuestions(context.items);
    if (ambiguous.length > 0) return fail(ambiguousQuestionsMessage(ambiguous));
    if (context.period.resultsPublished) return fail(RESULTS_PUBLISHED);

    // 3. imports + import_rows. Tekrar eden / kayıtlı değerlendirmeler ve yazılamayacak
    //    cevaplar import_rows'a yazılmadan önce ayıklanır (classify).
    const saved = await deps.saveFile(path, peerSpec(context), {
      periodId,
      fileName,
      async classify(valid) {
        const { errors, warnings, notes } = peerRowIssues(valid, context, mode);
        return [...errors, ...warnings, ...notes];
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
      // Önizlemeyle aynı kural; arada dönem değiştiyse aktarım "başarısız" kapanır.
      const blocked = periodBlockMessage(context, saved.valid);
      if (blocked !== null) throw new PeerSaveError(blocked);
      const pairs = saved.valid.map((row) => ({
        rowNumber: row.rowNumber,
        raterId: row.data.raterId,
        rateeId: row.data.rateeId,
      }));
      const assignments = await deps.ensureAssignments(periodId, pairs);
      const rows = toPeerResponseRows(saved.valid, context.items, context.questions, assignments);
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
    if (error instanceof PeerSaveError) return fail(error.message);
    return fail(importId === null ? GENERIC_ERROR : WRITE_ERROR);
  }
}
