// Sonuç ekranı ve hesaplama mesajları (US 3.1.2). Kullanıcıya gösterilir: Türkçe, teknik ayrıntısız.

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
