// Sonuç ekranı, hesaplama ve onay mesajları (US 3.1.2, US 3.1.5, US 3.1.6, US 3.1.7). Kullanıcıya gösterilir: Türkçe, teknik ayrıntısız.

export const RESULT_MESSAGES = {
  notSignedIn: "Bu işlem için giriş yapmalısınız.",
  forbidden: "Bu işlem için yetkiniz yok.",
  periodNotFound: "Dönem bulunamadı.",
  periodNotClosed: "Sonuçlar dönem kapandıktan sonra hesaplanır.",
  notPublished: "Bu dönemin sonuçları henüz yayımlanmadı.",
  resultsLocked: "Onaylanmış ya da yayımlanmış dönemin sonuçları yeniden hesaplanamaz.",
  noTypeWeights:
    "Dönemin değerlendirme türü ağırlıkları tanımlanmamış. Genel puan için önce ağırlıkları girin.",
  computeFailed: "Sonuçlar hesaplanamadı. Lütfen tekrar deneyin.",
  loadFailed: "Sonuçlar yüklenemedi. Lütfen sayfayı yenileyin.",
  unexpected: "Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.",
  // US 3.1.5 AC1: onay yalnızca kapanmış ve henüz onaylanmamış dönemde.
  approveNotAllowed: "Yalnızca kapanmış ve henüz onaylanmamış dönemin sonuçları onaylanabilir.",
  // Onaydan sonra yeniden hesaplama kapalıdır; hesaplanmamış sonuç onaylanırsa geri dönülmez.
  resultsNotComputed: "Sonuçlar henüz hesaplanmadı; önce sonuçları hesaplayın.",
  // US 3.1.6 AC1: yalnızca onaylanmış dönem yayımlanır.
  publishNotAllowed: "Yalnızca onaylanmış dönemin sonuçları yayımlanabilir.",
  // Yayın geri alınmaz; bildirim hatası ayrı bir uyarıyla bildirilir.
  notificationsFailed: "Sonuçlar yayımlandı ancak katılımcılara bildirim gönderilemedi.",
  // US 3.1.7 AC1: yalnızca yayımlanmış dönem yayından kaldırılır.
  unpublishNotAllowed: "Yalnızca yayımlanmış dönemin sonuçları yayından kaldırılabilir.",
} as const;

/** Supabase/Postgres hatasından saklanan kısım. */
export class DatabaseError extends Error {
  readonly code?: string;

  constructor(error: { message: string; code?: string }) {
    super(error.message);
    this.name = "DatabaseError";
    this.code = error.code;
  }
}
