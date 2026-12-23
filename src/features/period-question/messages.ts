// Shared messages and error helpers for period questions (US 1.2.1, US 1.2.7).
// Messages are shown to the user, so they are Turkish and never technical.

export const MESSAGES = {
  notSignedIn: "Bu işlem için giriş yapmalısın.",
  forbidden: "Bu işlem için yetkin yok.",
  invalidForm: "Formdaki hataları düzelt.",
  periodNotFound: "Dönem bulunamadı.",
  periodNotDraft: "Sorular yalnızca taslak dönemde eklenip düzenlenebilir ya da kaldırılabilir.",
  questionNotFound: "Soru bulunamadı.",
  notMultipleChoice: "Yalnızca çoktan seçmeli soruların seçenekleri düzenlenebilir.",
  competencyNotFound: "Seçilen yetkinlik bulunamadı ya da kullanımda değil.",
  saveFailed: "Soru kaydedilemedi. Lütfen tekrar dene.",
  optionsSaveFailed: "Seçenekler kaydedilemedi. Lütfen tekrar dene.",
  optionsStale: "Seçenekler başka biri tarafından değiştirilmiş. Sayfayı yenileyip tekrar dene.",
  questionSaveFailed: "Soru güncellenemedi. Lütfen tekrar dene.",
  removeFailed: "Soru kaldırılamadı. Lütfen tekrar dene.",
  loadFailed: "Sorular yüklenemedi. Lütfen sayfayı yenile.",
} as const;

/** Postgres error code for a unique constraint violation. */
export const UNIQUE_VIOLATION = "23505";

export function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

/** The parts of a Supabase/Postgres error we keep. `code` must survive (e.g. "23505"). */
type SupabaseError = { message: string; code?: string };

export class DatabaseError extends Error {
  readonly code?: string;

  constructor(error: SupabaseError) {
    super(error.message);
    this.name = "DatabaseError";
    this.code = error.code;
  }
}
