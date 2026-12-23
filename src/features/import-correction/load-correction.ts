// Aktarım detay ekranının verisi (US 2.4.5, T2.4.5-1). Yalnızca kurallar: Supabase'e gereken
// her şey `deps` ile gelir. Gerçek `deps` data.ts'dedir.
// Cevaplar deg360.get_imported_responses ile okunur (responses tablosu RLS ile kapalı).
// Değerlendirici kimliğini veritabanı yalnız responses:read izni olana döndürür (AC5);
// burada ayrıca gizlenmez, gelen boşsa ekranda gösterilmez.
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { isRaterType, RATER_TYPE_LABELS } from "@/lib/rater-types";

export const LOAD_MESSAGES = {
  notSignedIn: "Bu sayfayı görmek için giriş yapmalısın.",
  forbidden: "Bu sayfayı görme yetkin yok.",
  notFound: "Aktarım bulunamadı.",
  notResponseImport: "Bu aktarım cevap içermiyor; düzeltilecek cevap yok.",
  published: "Bu dönemin sonuçları yayımlanmış. Düzeltme yapmak için önce sonuçlar yayından kaldırılmalı.",
  loadFailed: "Aktarım yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export const IMPORT_KIND_LABELS: Record<string, string> = {
  questions: "Soru yükleme",
  baseline_inventory: "Başlangıç envanteri",
  end_inventory: "Bitiş envanteri",
  peer_import: "Geçmiş akran değerlendirmesi",
};

export type ImportRecord = {
  id: string;
  kind: string;
  file_name: string;
  created_at: string;
  period_id: string | null;
};

export type PeriodRecord = { title: string | null; result_status: string };

/** deg360.get_imported_responses satırı. Üretilen tipler boş olabilecek alanları boş göstermediği için burada doğrulanır. */
const importedResponseSchema = z.object({
  response_id: z.string(),
  row_number: z.number(),
  assignment_id: z.string(),
  rater_type: z.string(),
  ratee_name: z.string().nullable(),
  rater_name: z.string().nullable(),
  period_question_id: z.string(),
  question_body: z.string(),
  question_type: z.string(),
  question_position: z.number(),
  option_id: z.string().nullable(),
  score: z.number().nullable(),
  text_answer: z.string().nullable(),
  last_corrected_at: z.string().nullable(),
  /** Çok seçimli soruda seçilenler; diğerlerinde boş. */
  option_ids: z.array(z.string()).nullish(),
});
export type ImportedResponseRow = z.infer<typeof importedResponseSchema>;

export type OptionRecord = { id: string; period_question_id: string; label: string; score: number | null; position: number };

export type CorrectableAnswer = {
  responseId: string;
  questionBody: string;
  questionPosition: number;
  /** Açık uçlu soruda metin, çok seçimlide seçenekler, diğerlerinde tek seçenek düzeltilir. */
  kind: "text" | "option" | "options";
  optionId: string | null;
  /** Çok seçimli soruda seçili seçenekler; diğerlerinde boş. */
  optionIds: string[];
  /** Ekranda gösterilecek değer: seçenek etiketi (puanıyla) ya da metin. Boşsa null. */
  displayValue: string | null;
  text: string | null;
  options: { id: string; label: string }[];
  lastCorrectedAt: string | null;
};

export type CorrectionGroup = {
  key: string;
  rowNumber: number;
  rateeName: string;
  raterTypeLabel: string;
  /** Yalnız yetkili program ekibine dolu gelir (AC5). */
  raterName: string | null;
  answers: CorrectableAnswer[];
};

export type ImportCorrectionData = {
  importId: string;
  fileName: string;
  kindLabel: string;
  createdAt: string;
  periodTitle: string | null;
  /** Yayımlanmış dönemde düzeltme kapalıdır (AC6); neden lockedMessage'da. */
  editable: boolean;
  lockedMessage: string | null;
  groups: CorrectionGroup[];
};

export interface LoadCorrectionDeps {
  getUserId(): Promise<string | null>;
  /** imports:read izni. */
  canReadImports(): Promise<boolean>;
  /** imports:update izni; yoksa ekran yalnız okunur. */
  canCorrect(): Promise<boolean>;
  getImport(importId: string): Promise<ImportRecord | null>;
  getPeriod(periodId: string): Promise<PeriodRecord | null>;
  listResponses(importId: string): Promise<unknown[]>;
  listOptions(questionIds: string[]): Promise<OptionRecord[]>;
  /** Verilen sorulardan çok seçimli olanların kimlikleri. */
  listMultipleChoiceIds(questionIds: string[]): Promise<string[]>;
  logError?(error: unknown): void;
}

const importIdSchema = z.guid();

function formatScore(score: number): string {
  return String(score).replace(".", ",");
}

function optionText(option: OptionRecord): string {
  return option.score === null ? option.label : `${option.label} (${formatScore(option.score)})`;
}

/** Saf fonksiyon: cevapları satır ve kişiye göre gruplar, her cevaba seçeneklerini ekler. */
export function buildGroups(
  rows: ImportedResponseRow[],
  options: OptionRecord[],
  multipleChoiceIds: readonly string[] = [],
): CorrectionGroup[] {
  const multiple = new Set(multipleChoiceIds);
  const optionsByQuestion = new Map<string, OptionRecord[]>();
  for (const option of [...options].sort((a, b) => a.position - b.position)) {
    const list = optionsByQuestion.get(option.period_question_id) ?? [];
    list.push(option);
    optionsByQuestion.set(option.period_question_id, list);
  }

  const groups = new Map<string, CorrectionGroup>();
  const sorted = [...rows].sort(
    (a, b) => a.row_number - b.row_number || a.question_position - b.question_position,
  );
  for (const row of sorted) {
    const key = `${row.row_number}:${row.assignment_id}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        rowNumber: row.row_number,
        rateeName: row.ratee_name ?? "Bilinmeyen katılımcı",
        raterTypeLabel: isRaterType(row.rater_type) ? RATER_TYPE_LABELS[row.rater_type] : row.rater_type,
        raterName: row.rater_name,
        answers: [],
      };
      groups.set(key, group);
    }

    const questionOptions = optionsByQuestion.get(row.period_question_id) ?? [];
    const kind =
      row.question_type === "open_ended" ? "text" : multiple.has(row.period_question_id) ? "options" : "option";
    const selectedIds = new Set(kind === "options" ? row.option_ids : [row.option_id]);
    const selected = questionOptions.filter((option) => selectedIds.has(option.id));
    group.answers.push({
      responseId: row.response_id,
      questionBody: row.question_body,
      questionPosition: row.question_position,
      kind,
      optionId: row.option_id,
      optionIds: kind === "options" ? selected.map((option) => option.id) : [],
      displayValue: kind === "text" ? row.text_answer : selected.map(optionText).join(", ") || null,
      text: row.text_answer,
      options: questionOptions.map((option) => ({ id: option.id, label: optionText(option) })),
      lastCorrectedAt: row.last_corrected_at,
    });
  }
  return [...groups.values()];
}

export async function loadImportCorrection(
  importId: unknown,
  deps: LoadCorrectionDeps,
): Promise<ActionResult<ImportCorrectionData>> {
  try {
    if (!(await deps.getUserId())) return { ok: false, message: LOAD_MESSAGES.notSignedIn };
    if (!(await deps.canReadImports())) return { ok: false, message: LOAD_MESSAGES.forbidden };

    const id = importIdSchema.safeParse(importId);
    if (!id.success) return { ok: false, message: LOAD_MESSAGES.notFound };

    const record = await deps.getImport(id.data);
    if (record === null) return { ok: false, message: LOAD_MESSAGES.notFound };
    if (record.kind === "questions" || record.period_id === null) {
      return { ok: false, message: LOAD_MESSAGES.notResponseImport };
    }

    const [period, rawRows, canCorrect] = await Promise.all([
      deps.getPeriod(record.period_id),
      deps.listResponses(record.id),
      deps.canCorrect(),
    ]);
    const rows = z.array(importedResponseSchema).parse(rawRows);
    const questionIds = [...new Set(rows.map((row) => row.period_question_id))];
    const [options, multipleChoiceIds] =
      questionIds.length === 0
        ? [[], []]
        : await Promise.all([deps.listOptions(questionIds), deps.listMultipleChoiceIds(questionIds)]);

    const published = period?.result_status === "published";
    return {
      ok: true,
      data: {
        importId: record.id,
        fileName: record.file_name,
        kindLabel: IMPORT_KIND_LABELS[record.kind] ?? record.kind,
        createdAt: record.created_at,
        periodTitle: period?.title ?? null,
        editable: canCorrect && !published,
        lockedMessage: published ? LOAD_MESSAGES.published : null,
        groups: buildGroups(rows, options, multipleChoiceIds),
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: LOAD_MESSAGES.loadFailed };
  }
}
