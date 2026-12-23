// Dönem kapsamı kuralları ve mesajları (CU-z8r3federh).
// Saf kurallar: veritabanına bağlanmaz. Veritabanı tarafı divizyon-veri'de
// (deg360.period_participants, add_period_participant, remove_period_participant).
//
// Kapsam yalnızca ekibi olan sistem dönemlerinde yönetilir; elle ekleme ve çıkarma yalnızca
// açık (active) dönemde yapılır. Çıkarma silmez (removed_at yazılır), kapsama bağlı veri korunur.
import type { DbPeriodStatus } from "@/lib/status-labels";

/** ortak.permissions kaynağı: read (listele), create (ekle), update (çıkar). Üçü de yalnızca program_ekibi'nde. */
export const PERIOD_SCOPE_RESOURCE = "period_participants";

export const REMOVE_REASON_MAX_LENGTH = 500;

export const PERIOD_SCOPE_MESSAGES = {
  periodInvalid: "Geçersiz dönem kimliği.",
  participantRequired: "Katılımcı seç.",
  participantInvalid: "Geçersiz katılımcı kimliği.",
  reasonTooLong: `Gerekçe en fazla ${REMOVE_REASON_MAX_LENGTH} karakter olabilir.`,
  periodNotFound: "Dönem bulunamadı.",
  forbidden: "Bu işlem için yetkin yok.",
  alreadyInScope: "Bu katılımcı bu dönem kapsamında zaten var.",
  notInScope: "Bu katılımcı bu dönemin kapsamında değil. Sayfayı yenileyip tekrar dene.",
  rejected:
    "İşlem tamamlanamadı. Dönemin durumu ya da katılımcı değişmiş olabilir. Sayfayı yenileyip tekrar dene.",
  notFoundInDb: "Dönem ya da katılımcı bulunamadı. Sayfayı yenileyip tekrar dene.",
  addFailed: "Katılımcı eklenemedi. Lütfen tekrar dene.",
  removeFailed: "Katılımcı çıkarılamadı. Lütfen tekrar dene.",
  loadFailed: "Dönem kapsamı yüklenemedi. Lütfen sayfayı yenile.",
  added: "Katılımcı dönem kapsamına eklendi.",
  readded: "Katılımcı dönem kapsamına yeniden eklendi. Kayıtlı teknik puanı varsa yeniden görünür.",
  removed: "Katılımcı dönem kapsamından çıkarıldı.",
} as const;

export const PERIOD_SCOPE_TEXTS = {
  removeNote: "Katılımcının kayıtlı teknik puanı silinmez, tekrar eklenirse yeniden görünür.",
  readdNote: "Daha önce çıkarılmış katılımcı tekrar eklenirse kayıtlı teknik puanı yeniden görünür.",
} as const;

export type ScopeAvailability =
  | { kind: "editable" }
  /** Liste görünür, ekle/çıkar kapalı; reason ekranda yazılır. */
  | { kind: "read-only"; reason: string }
  /** Bu dönem türünde kapsam yoktur. */
  | { kind: "unsupported"; reason: string };

const DRAFT_REASON =
  "Dönem henüz açılmadı. Açıldığında ekibin üyeleri kapsama otomatik eklenir; kapsam yalnızca açık dönemde değiştirilebilir.";
const CLOSED_REASON = "Dönem kapandı. Kapsam yalnızca açık dönemde değiştirilebilir.";
const UNSUPPORTED_REASON = "Dönem kapsamı yalnızca ekibi olan değerlendirme dönemlerinde yönetilir.";

/** Kapsamı olan dönem: ekibi olan sistem dönemi (envanter ve aktarım dönemlerinde kapsam yoktur). */
export function hasPeriodScope(period: { source: string; teamId: number | null }): boolean {
  return period.source === "system" && period.teamId !== null;
}

/** Dönemin kapsamının düzenlenip düzenlenemeyeceği; sunucu kontrolü ve ekran aynı kuralı kullanır. */
export function getScopeAvailability(period: {
  source: string;
  teamId: number | null;
  status: DbPeriodStatus;
}): ScopeAvailability {
  if (!hasPeriodScope(period)) return { kind: "unsupported", reason: UNSUPPORTED_REASON };
  if (period.status === "active") return { kind: "editable" };
  return { kind: "read-only", reason: period.status === "draft" ? DRAFT_REASON : CLOSED_REASON };
}

function dbErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const { code } = error as { code?: unknown };
  return typeof code === "string" ? code : undefined;
}

/** Veritabanı fonksiyonlarının beklenen hata kodları: 42501 izin yok, P0001 kural ihlali, P0002 kayıt yok. */
export function isKnownScopeDbError(error: unknown): boolean {
  const code = dbErrorCode(error);
  return code === "42501" || code === "P0001" || code === "P0002";
}

/** Beklenen veritabanı hatasını Türkçe mesaja çevirir; kod ve veritabanı metni kullanıcıya gösterilmez. */
export function mapScopeDbError(error: unknown, fallback: string): string {
  const code = dbErrorCode(error);
  if (code === "42501") return PERIOD_SCOPE_MESSAGES.forbidden;
  if (code === "P0001") return PERIOD_SCOPE_MESSAGES.rejected;
  if (code === "P0002") return PERIOD_SCOPE_MESSAGES.notFoundInDb;
  return fallback;
}
