// Yetki talebi kuralları ve mesajları (CU-z8r3fedk9n; karar #83 S1: onay yetkiyi otomatik verir).
// Saf kurallar: veritabanına bağlanmaz. Veritabanı aynı kuralları deg360.request_access,
// cancel_access_request ve decide_access_request içinde de uygular.
import type { AccessRequestRow } from "./rpc-types";

export const ACCESS_REQUEST_NOTE_MAX_LENGTH = 500;

export const ACCESS_REQUEST_MESSAGES = {
  requestInvalid: "Geçersiz talep.",
  noteTooLong: `Not en fazla ${ACCESS_REQUEST_NOTE_MAX_LENGTH} karakter olabilir.`,
  forbidden: "Bu işlem için yetkin yok.",
  selfDecision: "Kendi talebine karar veremezsin.",
  rejected: "Talep gönderilemedi. Bekleyen bir talebin ya da zaten yetkin olabilir. Sayfayı yenile.",
  notPending: "Bu talep artık beklemiyor. Sayfayı yenile.",
  notFound: "Talep bulunamadı. Sayfayı yenile.",
  requestFailed: "Talep gönderilemedi. Lütfen tekrar dene.",
  cancelFailed: "Talep iptal edilemedi. Lütfen tekrar dene.",
  decideFailed: "Karar kaydedilemedi. Lütfen tekrar dene.",
  loadFailed: "Yetki talepleri yüklenemedi.",
  requested: "Talep iletildi.",
  cancelled: "Talep iptal edildi.",
  approved: "Talep onaylandı; hesap yetkisi verildi.",
  declined: "Talep reddedildi.",
} as const;

function dbErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const { code } = error as { code?: unknown };
  return typeof code === "string" ? code : undefined;
}

/** 42501 izin yok ya da kendi talebi, P0001 kural ihlali, P0002 talep yok. */
export function isKnownAccessRequestDbError(error: unknown): boolean {
  const code = dbErrorCode(error);
  return code === "42501" || code === "P0001" || code === "P0002";
}

/** Beklenen veritabanı hatasını Türkçe mesaja çevirir; teknik ayrıntı göstermez. */
export function mapAccessRequestDbError(
  error: unknown,
  fallback: string,
  onRuleError: string = ACCESS_REQUEST_MESSAGES.rejected,
): string {
  const code = dbErrorCode(error);
  if (code === "42501") return ACCESS_REQUEST_MESSAGES.forbidden;
  if (code === "P0001") return onRuleError;
  if (code === "P0002") return ACCESS_REQUEST_MESSAGES.notFound;
  return fallback;
}

/** Bekleyen talepler, eskiden yeniye (önce gelen önce görülür). */
export function pendingAccessRequests(rows: readonly AccessRequestRow[]): AccessRequestRow[] {
  return rows.filter((row) => row.status === "pending").toSorted((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Kişinin en son talebi (iptal edilenler hariç); yoksa null. */
export function latestOwnAccessRequest(rows: readonly AccessRequestRow[], userId: string): AccessRequestRow | null {
  return (
    rows
      .filter((row) => row.requester_id === userId && row.status !== "cancelled")
      .toSorted((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
  );
}
