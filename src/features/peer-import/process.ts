// US 2.2.1 – akran dosyasını önizlemeye çevirir. Okuma ve satır doğrulama ortak
// akıştan gelir (checkImportFile, ADR-0012); burada yazılamayacak cevaplar,
// tekrar eden ve zaten kayıtlı değerlendirmeler ayıklanır ve sayılır. Saf
// fonksiyonlar; önizleme ve kaydetme aynı kuralı kullanır. Hiçbir şey yazılmaz.
import "server-only";

import type { InventoryQuestionRef } from "@/features/baseline-inventory-import/context";
import { answerIssues } from "@/features/baseline-inventory-import/process";
import type { InventoryItem } from "@/features/baseline-inventory-import/schemas";
import type { ImportCheck, ImportSpec } from "@/lib/import/check-file";
import type { ImportIssue } from "@/lib/import/types";
import { validateRows, type ValidRow } from "@/lib/import/validate-rows";

import { missingPeerAssignments, type PeerAssignment } from "./assignments";
import {
  buildPeerColumns,
  createPeerRowSchema,
  type DuplicateMode,
  type ParticipantRef,
  PEER_IMPORT_LIMITS,
  type PeerRow,
  RATER_COLUMN,
  TIMESTAMP_COLUMN,
} from "./schemas";

export type PeerPeriod = {
  id: string;
  /** Yeni görev yalnızca taslak dönemde açılabilir (insert_assignments). */
  status: string;
  /** Sonucu yayımlanmış döneme cevap yazılamaz (import_responses). */
  resultsPublished: boolean;
};

export type PeerImportContext = {
  period: PeerPeriod;
  participants: ParticipantRef[];
  /** Dönemin soruları; sütun adı soru metnidir. */
  items: InventoryItem[];
  /** Soru metni → soru ve seçenek kimlikleri. */
  questions: Record<string, InventoryQuestionRef>;
  /** Dönemin kaldırılmamış akran görevleri. */
  assignments: PeerAssignment[];
  /** Bu döneme daha önce aktarılmış anonim satırların anahtarları (anonymousRowKey). */
  importedAnonymousKeys: ReadonlySet<string>;
};

export type PeerAction = "create" | "update";
export type PlannedPeerRow = ValidRow<PeerRow> & { action: PeerAction };

export type PeerImportSummary = {
  /** Dosyadaki veri satırı sayısı (boş satırlar sayılmaz). */
  totalRows: number;
  created: number;
  updated: number;
  /** Aktarılacak satırlardan değerlendireni boş olanlar (anonim). */
  anonymous: number;
  /** Uyarıyla atlanan satırlar. */
  skipped: number;
  /** En az bir hatası olan satırlar. */
  failed: number;
};

export const RESULTS_PUBLISHED = "Bu dönemin sonuçları yayımlanmış; cevap aktarılamaz.";
export const PERIOD_NOT_DRAFT =
  "Dönem taslak durumda olmadığı için yeni değerlendirme görevi açılamaz. Dönemi taslağa al ya da dosyada yalnızca görevi açılmış değerlendirmeler olsun.";

export function peerSpec(context: Pick<PeerImportContext, "participants" | "items">): ImportSpec<string, PeerRow> {
  return {
    limits: PEER_IMPORT_LIMITS,
    columns: buildPeerColumns(context.items),
    schema: createPeerRowSchema(context.participants, context.items),
  };
}

/** Kaydı dönem yüzünden yapılamayacaksa nedeni; önizleme baştan gösterir, kaydetme de bakar. */
export function periodBlockMessage(
  context: Pick<PeerImportContext, "period" | "assignments">,
  rows: readonly ValidRow<PeerRow>[],
): string | null {
  if (context.period.resultsPublished) return RESULTS_PUBLISHED;
  if (context.period.status === "draft") return null;
  const pairs = rows.map((row) => ({ rowNumber: row.rowNumber, raterId: row.data.raterId, rateeId: row.data.rateeId }));
  return missingPeerAssignments(pairs, context.assignments).length > 0 ? PERIOD_NOT_DRAFT : null;
}

function warning(rowNumber: number, message: string): ImportIssue {
  return { rowNumber, column: RATER_COLUMN.header, message, severity: "warning" };
}

export const ANONYMOUS_ALREADY_IMPORTED =
  "Bu anonim değerlendirme bu döneme daha önce aktarılmış; satır atlandı.";
export const ANONYMOUS_NOT_CHECKED =
  "Zaman damgası boş olduğu için bu anonim değerlendirmenin daha önce aktarılıp aktarılmadığı kontrol edilemedi; yeni değerlendirme olarak eklenecek.";

function sortedEntries<T>(record: Record<string, T>): [string, T][] {
  return Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Anonim satırın kimliği yoktur; aynı satır başka bir dosyayla (ör. Forms'tan yeniden
 * dışa aktarılmış hâliyle) tekrar gelirse yalnızca içeriğinden tanınır: değerlendirilen,
 * zaman damgası ve cevaplar. Zaman damgası yoksa null: iki kişinin aynı cevapları
 * vermesi mümkün olduğu için zaman damgası olmadan eşleştirme yapılmaz.
 */
export function anonymousRowKey(row: PeerRow): string | null {
  if (row.raterId !== null || row.submittedAt === null) return null;
  return JSON.stringify([
    row.rateeId,
    row.submittedAt,
    sortedEntries(row.scores),
    sortedEntries(row.choices),
    sortedEntries(row.texts),
  ]);
}

/**
 * Daha önce aktarılmış satırların (import_rows.raw) anahtarları. Satırlar bugünkü
 * dosyayla aynı kurallarla okunur; böylece e-posta büyük/küçük harfi ya da boşluk
 * farkı eşleşmeyi bozmaz. Bugünkü kurallardan geçmeyen ya da kimlikli satırlar atlanır.
 */
export function importedAnonymousKeys(
  rawRows: readonly Record<string, string>[],
  context: Pick<PeerImportContext, "participants" | "items">,
): Set<string> {
  const spec = peerSpec(context);
  const keys = new Set<string>();
  for (const cells of rawRows) {
    const table = { headers: Object.keys(cells), rows: [{ rowNumber: 2, cells }] };
    const [row] = validateRows(table, spec.columns, spec.schema).valid;
    const key = row === undefined ? null : anonymousRowKey(row.data);
    if (key !== null) keys.add(key);
  }
  return keys;
}

/**
 * Şemadan geçen satırlar için akrana özgü sorunlar:
 * - yazılamayacak cevap (seçeneği olmayan puan, 600 karakteri aşan metin): hata;
 * - aynı değerlendiren → değerlendirilen dosyada ikinci kez: uyarı, satır atlanır;
 * - zaten kayıtlı değerlendirme: seçime göre güncellenir ya da atlanır (AC5);
 * - anonim satır: değerlendirilen, zaman damgası ve cevaplar aynıysa aynı değerlendirme
 *   sayılır. Dosyada ikinci kez ya da bu döneme daha önce aktarılmışsa uyarı, satır
 *   atlanır (seçimden bağımsız; anonim görev güncellenemez). Zaman damgası yoksa
 *   eşleştirilemez; satır eklenir ve bu bir notla gösterilir.
 * Aynı dosyanın ikinci kez yüklenmesini ortak akış dosya özetiyle (file_hash) engeller.
 */
export function peerRowIssues(
  valid: ValidRow<PeerRow>[],
  context: PeerImportContext,
  mode: DuplicateMode,
): { rows: PlannedPeerRow[]; errors: ImportIssue[]; warnings: ImportIssue[]; notes: ImportIssue[] } {
  const errors = answerIssues(valid, context.items, context.questions);
  const failed = new Set(errors.flatMap((issue) => (issue.rowNumber === null ? [] : [issue.rowNumber])));
  const completed = new Set(
    context.assignments
      .filter((assignment) => assignment.rater_id !== null && assignment.status === "completed")
      .map((assignment) => `${assignment.rater_id}:${assignment.ratee_id}`),
  );

  const firstRowByPair = new Map<string, number>();
  const firstRowByAnonymousKey = new Map<string, number>();
  const rows: PlannedPeerRow[] = [];
  const warnings: ImportIssue[] = [];
  const notes: ImportIssue[] = [];

  for (const row of valid) {
    const { raterId, rateeId } = row.data;
    if (raterId === null) {
      if (failed.has(row.rowNumber)) continue;
      const key = anonymousRowKey(row.data);
      if (key === null) {
        notes.push({ rowNumber: row.rowNumber, column: TIMESTAMP_COLUMN.header, message: ANONYMOUS_NOT_CHECKED, severity: "info" });
        rows.push({ ...row, action: "create" });
        continue;
      }
      const firstRow = firstRowByAnonymousKey.get(key);
      if (firstRow !== undefined) {
        warnings.push(warning(row.rowNumber, `Bu anonim değerlendirme ${firstRow}. satırda da var; satır atlandı.`));
      } else if (context.importedAnonymousKeys.has(key)) {
        firstRowByAnonymousKey.set(key, row.rowNumber);
        warnings.push(warning(row.rowNumber, ANONYMOUS_ALREADY_IMPORTED));
      } else {
        firstRowByAnonymousKey.set(key, row.rowNumber);
        rows.push({ ...row, action: "create" });
      }
      continue;
    }

    const key = `${raterId}:${rateeId}`;
    const firstRow = firstRowByPair.get(key);
    if (firstRow !== undefined) {
      if (!failed.has(row.rowNumber)) {
        warnings.push(warning(row.rowNumber, `Bu değerlendirme ${firstRow}. satırda da var; satır atlandı.`));
      }
      continue;
    }
    firstRowByPair.set(key, row.rowNumber);
    if (failed.has(row.rowNumber)) continue;

    if (!completed.has(key)) {
      rows.push({ ...row, action: "create" });
    } else if (mode === "skip") {
      warnings.push(warning(row.rowNumber, "Bu değerlendirme zaten kayıtlı; seçimine göre satır atlandı."));
    } else {
      rows.push({ ...row, action: "update" });
    }
  }

  return { rows, errors, warnings, notes };
}

export type PeerImportPreview =
  | {
      ok: true;
      rows: PlannedPeerRow[];
      errors: ImportIssue[];
      warnings: ImportIssue[];
      /** Aktarılan ama listelenen satırlar (ör. boş isteğe bağlı alan). */
      notes: ImportIssue[];
      summary: PeerImportSummary;
    }
  | {
      /** Dosya okunamadı ya da şablon sütunları eksik; hiçbir satır işlenmedi. */
      ok: false;
      errors: ImportIssue[];
    };

function rowsWith(issues: readonly ImportIssue[]): number {
  return new Set(issues.flatMap((issue) => (issue.rowNumber === null ? [] : [issue.rowNumber]))).size;
}

export function planPeerImport(
  check: ImportCheck<PeerRow>,
  context: PeerImportContext,
  mode: DuplicateMode,
): PeerImportPreview {
  if (!check.ok) return { ok: false, errors: check.issues };

  const { rows, errors: rowErrors, warnings, notes: rowNotes } = peerRowIssues(check.valid, context, mode);
  // "info" (boş isteğe bağlı alan, kontrol edilemeyen anonim satır) satırı engellemez; yalnızca listelenir.
  const errors = [...check.issues.filter((issue) => issue.severity === "error"), ...rowErrors];
  const notes = [...check.issues.filter((issue) => issue.severity === "info"), ...rowNotes];

  return {
    ok: true,
    rows,
    errors,
    warnings,
    notes,
    summary: {
      totalRows: check.table.rows.length,
      created: rows.filter((row) => row.action === "create").length,
      updated: rows.filter((row) => row.action === "update").length,
      anonymous: rows.filter((row) => row.data.raterId === null).length,
      skipped: rowsWith(warnings),
      failed: rowsWith(errors),
    },
  };
}
