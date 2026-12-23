// Akran inceleme yetkisi kuralları ve mesajları (US 6.3.2, T6.3.2-02, CU-z8r3feba6a).
// Saf kurallar: veritabanına bağlanmaz.
//
// PO kararı (Büşra, 12 ve 15 Aralık): yetki bütün Divizyon programını kapsar; her program
// ekibi üyesi başka bir program ekibi üyesine verip geri alabilir, kimse kendine veremez (AC6).
// Veritabanı aynı kuralları deg360.grant_peer_review ve revoke_peer_review içinde de uygular.

/** ortak.permissions satırları (divizyon-veri #246): read, create (ver), update (geri al). */
export const PEER_REVIEW_GRANTS_RESOURCE = "peer_review_grants";

export const REVOKE_REASON_MAX_LENGTH = 500;

export const PEER_REVIEW_GRANT_MESSAGES = {
  userRequired: "Yetki verilecek kişiyi seç.",
  userInvalid: "Geçersiz kişi kimliği.",
  reasonTooLong: `Gerekçe en fazla ${REVOKE_REASON_MAX_LENGTH} karakter olabilir.`,
  selfGrant: "Kendine hesap yetkisi veremezsin.",
  forbidden: "Bu işlem için yetkin yok.",
  grantRejected:
    "Yetki verilemedi. Kişi program ekibinde olmayabilir ya da zaten yetkili olabilir. Sayfayı yenileyip tekrar dene.",
  noActiveGrant: "Bu kişinin aktif hesap yetkisi yok. Sayfayı yenileyip tekrar dene.",
  loadFailed: "Hesap yetkileri yüklenemedi. Lütfen sayfayı yenile.",
  grantFailed: "Yetki verilemedi. Lütfen tekrar dene.",
  revokeFailed: "Yetki geri alınamadı. Lütfen tekrar dene.",
  granted: "Hesap yetkisi verildi.",
  revoked: "Hesap yetkisi geri alındı.",
} as const;

function dbErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const { code } = error as { code?: unknown };
  return typeof code === "string" ? code : undefined;
}

/**
 * Veritabanı fonksiyonlarının beklenen hata kodları:
 * 42501 izin yok ya da kendine verme, P0001 kişi program ekibinde değil ya da zaten yetkili,
 * P0002 geri alınacak aktif yetki yok.
 */
export function isKnownPeerReviewDbError(error: unknown): boolean {
  const code = dbErrorCode(error);
  return code === "42501" || code === "P0001" || code === "P0002";
}

/** Beklenen veritabanı hatasını kullanıcıya gösterilen Türkçe mesaja çevirir; teknik ayrıntı göstermez. */
export function mapPeerReviewDbError(error: unknown, fallback: string): string {
  const code = dbErrorCode(error);
  if (code === "42501") return PEER_REVIEW_GRANT_MESSAGES.forbidden;
  if (code === "P0001") return PEER_REVIEW_GRANT_MESSAGES.grantRejected;
  if (code === "P0002") return PEER_REVIEW_GRANT_MESSAGES.noActiveGrant;
  return fallback;
}
