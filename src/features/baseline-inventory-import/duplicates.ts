// US 2.1.1 AC4: aynı katılımcının envanteri için ikinci kayıt oluşmaz.
// - Dosyada aynı katılımcı iki kez varsa ilk satır alınır, sonrakiler atlanır.
// - Katılımcının zaten kaydı varsa program ekibinin seçimine göre satır
//   "güncelle" olarak işaretlenir ya da atlanır.
import type { ImportIssue } from "@/lib/import/types";
import type { ValidRow } from "@/lib/import/validate-rows";

import { type DuplicateMode, EMAIL_COLUMN, type InventoryRow } from "./schemas";

export type InventoryAction = "create" | "update";

export type PlannedRow = ValidRow<InventoryRow> & { action: InventoryAction };

/**
 * `failedRows`: hatalı satırların katılımcısı → ilk hatalı satır numarası. Katılımcının
 * ilk satırı hatalıysa sonraki satırı da alınmaz (hangi satırın doğru olduğu belirsiz).
 */
export function resolveDuplicates(
  rows: ValidRow<InventoryRow>[],
  existingParticipantIds: Iterable<string>,
  mode: DuplicateMode,
  failedRows: ReadonlyMap<string, number> = new Map(),
): { rows: PlannedRow[]; warnings: ImportIssue[] } {
  const existing = new Set(existingParticipantIds);
  const firstRowByParticipant = new Map<string, number>();
  const planned: PlannedRow[] = [];
  const warnings: ImportIssue[] = [];

  for (const row of rows) {
    const { participantId } = row.data;
    const firstRow = firstRowByParticipant.get(participantId);
    const failedRow = failedRows.get(participantId);

    if (firstRow === undefined && failedRow !== undefined && failedRow < row.rowNumber) {
      firstRowByParticipant.set(participantId, failedRow);
      warnings.push({
        rowNumber: row.rowNumber,
        column: EMAIL_COLUMN.header,
        message: `Bu katılımcının ${failedRow}. satırı hatalı; satır atlandı. Hatalı satırı düzeltip dosyayı yeniden yükle.`,
        severity: "warning",
      });
      continue;
    }

    if (firstRow !== undefined) {
      warnings.push({
        rowNumber: row.rowNumber,
        column: EMAIL_COLUMN.header,
        message: `Bu katılımcı ${firstRow}. satırda da var; satır atlandı.`,
        severity: "warning",
      });
      continue;
    }
    firstRowByParticipant.set(participantId, row.rowNumber);

    if (!existing.has(participantId)) {
      planned.push({ ...row, action: "create" });
      continue;
    }

    if (mode === "skip") {
      warnings.push({
        rowNumber: row.rowNumber,
        column: EMAIL_COLUMN.header,
        message: "Bu katılımcının envanteri zaten kayıtlı; seçimine göre satır atlandı.",
        severity: "warning",
      });
      continue;
    }
    planned.push({ ...row, action: "update" });
  }

  return { rows: planned, warnings };
}
