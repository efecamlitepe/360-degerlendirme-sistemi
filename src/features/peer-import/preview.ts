// US 2.2.1 – yükleme ekranının Server Action kuralları: yükleme yolu ve önizleme.
// Akış (ADR-0012): tarayıcı yükleme yolunu ister → dosyayı Storage'a yükler →
// önizleme o yoldaki dosyayı seçilen döneme göre okur. Önizleme hiçbir şey yazmaz.
// Supabase'e bağlanan kısımlar dışarıdan verilir (test edilebilir); bağlantı actions.ts'de.
import "server-only";

import type { ImportSpec } from "@/lib/import/check-file";
import { DUPLICATE_IMPORT_MESSAGE } from "@/lib/import/duplicate";
import type { PreviewImportResult } from "@/lib/import/import-flow";
import { type ImportIssueListData, toIssueListData } from "@/lib/import/issue-view";
import type { ImportUploadInput } from "@/lib/import/schemas";

import {
  type PeerImportContext,
  type PeerImportSummary,
  peerSpec,
  periodBlockMessage,
  planPeerImport,
} from "./process";
import { NO_QUESTIONS, PERIOD_NOT_FOUND } from "./save";
import { ambiguousQuestions, ambiguousQuestionsMessage, type PeerRow, peerPreviewSchema } from "./schemas";

type AuthorizeResult = { ok: true } | { ok: false; message: string };

const GENERIC_ERROR = "Dosya işlenirken beklenmeyen bir hata oluştu. Lütfen tekrar dene.";

// ---------------------------------------------------------------------------
// 1. Yükleme yolu
// ---------------------------------------------------------------------------

export type UploadTarget =
  | { ok: true; path: string; token: string }
  | { ok: false; message: string };

export type PeerPrepareDeps = {
  /** Oturum ve imports:create izni. */
  authorize: () => Promise<AuthorizeResult>;
  prepare: (
    input: ImportUploadInput,
  ) => Promise<{ ok: true; path: string; token: string } | { ok: false; fieldErrors: Record<string, string[]> }>;
  logError: (error: unknown) => void;
};

export async function preparePeerUpload(
  input: { fileName: unknown; sizeBytes: unknown },
  deps: PeerPrepareDeps,
): Promise<UploadTarget> {
  const auth = await deps.authorize();
  if (!auth.ok) return auth;

  try {
    // Ad ve boyut ortak şemada (importUploadSchema) doğrulanır.
    const result = await deps.prepare({
      kind: "peer_import",
      fileName: input.fileName as string,
      sizeBytes: input.sizeBytes as number,
    });
    if (!result.ok) {
      const message = Object.values(result.fieldErrors).flat()[0] ?? GENERIC_ERROR;
      return { ok: false, message };
    }
    return result;
  } catch (error) {
    deps.logError(error);
    return { ok: false, message: GENERIC_ERROR };
  }
}

// ---------------------------------------------------------------------------
// 2. Önizleme
// ---------------------------------------------------------------------------

export type PeerPreviewState =
  | { status: "idle" }
  | { status: "error"; message: string; issueList: ImportIssueListData | null }
  | {
      status: "done";
      summary: PeerImportSummary;
      issueList: ImportIssueListData;
      /** Aynı dosya bu dönem için zaten aktarıldıysa (kaydetme durdurulur, AC5). */
      duplicateMessage: string | null;
    };

export type PeerPreviewDeps = {
  /** Oturum ve imports:read izni. */
  authorize: () => Promise<AuthorizeResult>;
  loadContext: (periodId: string) => Promise<PeerImportContext | null>;
  /** Ortak akışın previewImport adımı: Storage'daki dosyayı okur, hiçbir şey yazmaz. */
  previewFile: (
    path: string,
    spec: ImportSpec<string, PeerRow>,
    periodId: string,
  ) => Promise<PreviewImportResult<PeerRow>>;
  logError: (error: unknown) => void;
};

function fail(message: string): PeerPreviewState {
  return { status: "error", message, issueList: null };
}

export async function previewPeerUpload(formData: FormData, deps: PeerPreviewDeps): Promise<PeerPreviewState> {
  // 1. Yetki: Server Action dışarıdan da çağrılabilir.
  const auth = await deps.authorize();
  if (!auth.ok) return fail(auth.message);

  // 2. Form.
  const parsed = peerPreviewSchema.safeParse({
    periodId: formData.get("periodId"),
    path: formData.get("path"),
    mode: formData.get("mode"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? GENERIC_ERROR);

  try {
    const { periodId, path, mode } = parsed.data;
    const context = await deps.loadContext(periodId);
    if (context === null) return fail(PERIOD_NOT_FOUND);
    if (context.items.length === 0) return fail(NO_QUESTIONS);
    const ambiguous = ambiguousQuestions(context.items);
    if (ambiguous.length > 0) return fail(ambiguousQuestionsMessage(ambiguous));

    const { check, alreadyImported } = await deps.previewFile(path, peerSpec(context), periodId);
    const preview = planPeerImport(check, context, mode);

    if (!preview.ok) {
      return {
        status: "error",
        message: "Dosya aktarılamadı. Sorunları düzeltip tekrar yükle.",
        issueList: toIssueListData(preview.errors),
      };
    }

    const issueList = toIssueListData([...preview.errors, ...preview.warnings, ...preview.notes]);
    // Dönem kaydı engelliyorsa (taslak değil, sonuç yayımlanmış) Kaydet hiç gösterilmez.
    const blocked = periodBlockMessage(context, preview.rows);
    if (blocked !== null) return { status: "error", message: blocked, issueList };

    return {
      status: "done",
      summary: preview.summary,
      issueList,
      duplicateMessage: alreadyImported ? DUPLICATE_IMPORT_MESSAGE : null,
    };
  } catch (error) {
    deps.logError(error);
    return fail(GENERIC_ERROR);
  }
}
