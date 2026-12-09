// User-facing messages for period creation (US 1.1.1).
// Kept in a plain module so Client Components can read them without pulling
// server-side creation rules into the browser bundle. Session and permission
// messages come from `AUTH_MESSAGES` (`@/lib/auth/roles`).

export const MESSAGES = {
  invalidForm: "Formdaki hataları düzeltin.",
  conflict: "Bu sprint ve ekip için zaten taslak veya açık bir dönem var.",
  unexpected: "Dönem oluşturulamadı. Lütfen tekrar deneyin.",
} as const;

// Editing and deleting a draft period (US 1.1.3). Session, role and permission
// messages come from lib/auth (AUTH_MESSAGES); the form and conflict messages
// above are reused.

export const EDIT_MESSAGES = {
  notFound: "Dönem bulunamadı.",
  notEditable: "Yalnızca taslak dönemler düzenlenebilir.",
  /** Saving changed no row: missing or no longer a draft (one query cannot tell which). */
  notFoundOrNotDraft: "Dönem bulunamadı ya da artık taslak değil.",
  updated: "Dönem güncellendi.",
  unexpected: "Dönem güncellenemedi. Lütfen tekrar deneyin.",
  /** The edit page could not be loaded. */
  loadFailed: "Dönem yüklenemedi. Lütfen sayfayı yenileyin.",
} as const;

export const DELETE_MESSAGES = {
  notFound: "Dönem bulunamadı.",
  /** Deleting removed no row: missing or no longer a draft (one query cannot tell which). */
  notFoundOrNotDraft: "Dönem bulunamadı ya da artık taslak değil.",
  unexpected: "Dönem silinemedi. Lütfen tekrar deneyin.",
} as const;

// Default assignment generation and listing (US 1.3.1) and manual management (US 1.3.3).
// Session and role messages come from lib/auth (AUTH_MESSAGES); rule messages
// come from assignment-rules.ts (ASSIGNMENT_RULE_MESSAGES).
export const ASSIGNMENT_MESSAGES = {
  periodNotFound: "Dönem bulunamadı.",
  assignmentNotFound: "Atama bulunamadı ya da zaten kaldırılmış.",
  onlyDraftAllowed: "Atamalar yalnızca taslak dönemde oluşturulabilir.",
  missingTeam: "Bu döneme bağlı bir ekip bulunamadı.",
  noTeamMembers: "Ekibe bağlı aktif üye bulunmadığı için atama oluşturulamadı.",
  invalidAddForm: "Lütfen değerlendiren, değerlendirilen ve ilişki alanlarını kontrol edin.",
  added: "Atama eklendi.",
  addFailed: "Atama eklenemedi. Lütfen tekrar deneyin.",
  removeFailed: "Atama kaldırılamadı. Lütfen tekrar deneyin.",
  generateFailed: "Atamalar oluşturulamadı. Lütfen tekrar deneyin.",
  loadFailed: "Atamalar yüklenemedi. Lütfen sayfayı yenileyin.",
} as const;

// Closing an active period by hand (US 1.4.3, T1.4.3-01). Session, role and
// permission messages come from lib/auth (AUTH_MESSAGES).
export const CLOSE_MESSAGES = {
  periodNotFound: "Dönem bulunamadı.",
  /** The close changed no row: missing, or not active any more (one query cannot tell which). */
  notActive: "Yalnızca açık dönem kapatılabilir. Dönem artık açık değil ya da bulunamadı.",
  unexpected: "Dönem kapatılamadı. Lütfen tekrar deneyin.",
  summaryFailed: "Tamamlanmamış görevler okunamadı. Lütfen tekrar deneyin.",
  /** Shown when a later step failed; the period stays closed (the close is not undone). */
  stepsLeft: "Dönem kapatıldı ancak şu adımlar tamamlanamadı:",
  markNotCompletedStep: "Gönderilmemiş görevler “Tamamlanmadı” olarak işaretlenemedi.",
  notifyStep: "Program ekibine kapanış bildirimi gönderilemedi.",
  computeResultsStep: "Sonuçlar hesaplanamadı.",
  computeRetryHint: "Sonuç ekranındaki “Sonuçları hesapla” ile yeniden deneyebilirsiniz.",
} as const;
