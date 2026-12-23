// User-facing messages for period creation (US 1.1.1).
// Kept in a plain module so Client Components can read them without pulling
// server-side creation rules into the browser bundle. Session and permission
// messages come from `AUTH_MESSAGES` (`@/lib/auth/roles`).

import { ASSIGNMENT_STATUS_META } from "@/lib/status-labels";

export const MESSAGES = {
  invalidForm: "Formdaki hataları düzelt.",
  conflict: "Bu sprint ve ekip için zaten taslak veya açık bir dönem var.",
  roundConflict: "Aynı anda bu sprint ve ekip için başka bir değerlendirme oluşturuldu. Lütfen tekrar dene.",
  /** One inventory of each kind per sprint and team, even when it is closed (CU-z8r3fece71 AC5). */
  baselineOpen: "Bu sprintin başlangıç envanteri henüz kapanmadı. Bitiş envanteri ondan sonra oluşturulabilir.",
  inventoryConflict: "Bu sprint ve ekip için aynı türde bir envanter dönemi zaten var.",
  unexpected: "Dönem oluşturulamadı. Lütfen tekrar dene.",
} as const;

// Editing and deleting a draft period (US 1.1.3). Session, role and permission
// messages come from lib/auth (AUTH_MESSAGES); the form and conflict messages
// above are reused.

export const EDIT_MESSAGES = {
  notFound: "Dönem bulunamadı.",
  notEditable: "Yalnızca taslak dönemler düzenlenebilir.",
  /** Peer import periods (US 2.2.1) have no sprint or team; this form edits the other sources. */
  importPeriod: "Aktarım dönemleri bu ekrandan düzenlenemez.",
  /** The database refuses a new iteration once the inventory has answers. */
  inventoryHasAnswers:
    "Bu envanter dönemine cevap aktarılmış; sprinti başka bir iterasyonun sprintiyle değiştirilemez.",
  /** Saving changed no row: missing or no longer a draft (one query cannot tell which). */
  notFoundOrNotDraft: "Dönem bulunamadı ya da artık taslak değil.",
  updated: "Dönem güncellendi.",
  unexpected: "Dönem güncellenemedi. Lütfen tekrar dene.",
  /** The edit page could not be loaded. */
  loadFailed: "Dönem yüklenemedi. Lütfen sayfayı yenile.",
  existingAssignmentsWarning:
    "Bu dönemde atamalar oluşturulmuş. Ayar değişikliği mevcut atamaları değiştirmez; kapattığın ilişkilerin atamalarını Atamalar sayfasından kaldır.",
} as const;

export const DELETE_MESSAGES = {
  notFound: "Dönem bulunamadı.",
  /** Deleting removed no row: missing, not visible, or no longer a draft (only drafts are deleted, AC4). */
  notFoundOrNotDraft: "Dönem bulunamadı ya da artık taslak değil. Yalnız taslak dönem silinebilir.",
  unexpected: "Dönem silinemedi. Lütfen tekrar dene.",
} as const;

// Default assignment generation and listing (US 1.3.1) and manual management (US 1.3.3).
// Session and role messages come from lib/auth (AUTH_MESSAGES); rule messages
// come from assignment-rules.ts (ASSIGNMENT_RULE_MESSAGES).
export const ASSIGNMENT_MESSAGES = {
  periodNotFound: "Dönem bulunamadı.",
  assignmentNotFound: "Atama bulunamadı ya da zaten kaldırılmış.",
  onlyDraftAllowed: "Atamalar yalnızca taslak dönemde oluşturulabilir.",
  missingTeam: "Bu döneme bağlı bir ekip bulunamadı.",
  /** US 2.2.1: an import period's assignments are opened by the import, not generated. */
  importPeriod: "Aktarım dönemlerinde değerlendirme görevleri sistemde oluşturulmaz; görevler aktarımla açılır.",
  noTeamMembers:
    "Dönemin başlangıç gününde ekipte üye bulunmadığı için atama oluşturulamadı.",
  invalidAddForm: "Lütfen değerlendiren, değerlendirilen ve ilişki alanlarını kontrol et.",
  added: "Atama eklendi.",
  addFailed: "Atama eklenemedi. Lütfen tekrar dene.",
  removeFailed: "Atama kaldırılamadı. Lütfen tekrar dene.",
  noProgramTeamUsers:
    "Aktif program ekibi üyesi bulunamadığı için program ekibi atamaları oluşturulmadı.",
  generateFailed: "Atamalar oluşturulamadı. Lütfen tekrar dene.",
  loadFailed: "Atamalar yüklenemedi. Lütfen sayfayı yenile.",
} as const;

/** Shown when the peer count does not fit the team (needsSmallTeamPeerWarning); not a blocker. */
export function formatSmallTeamPeerWarning(activeMemberCount: number, peerCount: number): string {
  if (activeMemberCount <= 0) {
    return "Bu ekipte aktif üye yok; akran değerlendirmesi oluşmaz.";
  }
  if (activeMemberCount === 1) {
    return "Bu ekipte 1 aktif üye var; akran değerlendirmesi oluşmaz.";
  }
  return `Bu ekipte ${activeMemberCount} aktif üye var; kişi başına ${peerCount} ekip arkadaşı sağlanamaz. Bu ekipte herkes herkesi değerlendirir.`;
}

// Closing an active period by hand (US 1.4.3, T1.4.3-01). Session, role and
// permission messages come from lib/auth (AUTH_MESSAGES).
export const CLOSE_MESSAGES = {
  periodNotFound: "Dönem bulunamadı.",
  /** The close changed no row: missing, or not active any more (one query cannot tell which). */
  notActive: "Yalnızca açık dönem kapatılabilir. Dönem artık açık değil ya da bulunamadı.",
  confirm:
    `Dönem kapanınca yeni gönderim ve değişiklik kabul edilmez. Gönderilmemiş görevler “${ASSIGNMENT_STATUS_META.not_completed.label}” olur ve hesaba girmez; ardından sonuçlar hesaplanır.`,
  /** Import periods are filled while they are drafts and closed from there (CU-z8r3fece71 AC2). */
  confirmImport:
    "Dönem kapanınca yeni katılımcıların cevapları aktarılamaz ve dönem yeniden açılamaz; ardından sonuçlar hesaplanır. Önce aktarılmayan cevap kalmadığını kontrol et.",
  /** An inventory's results are not computed on close: it has no type weights. */
  confirmInventory:
    "Dönem kapanınca yeni katılımcıların cevapları aktarılamaz ve dönem yeniden açılamaz. Önce aktarılmayan cevap kalmadığını kontrol et.",
  unexpected: "Dönem kapatılamadı. Lütfen tekrar dene.",
  summaryFailed: "Tamamlanmamış görevler okunamadı. Lütfen tekrar dene.",
  /** Shown when a later step failed; the period stays closed (the close is not undone). */
  stepsLeft: "Dönem kapatıldı ancak şu adımlar tamamlanamadı:",
  markNotCompletedStep: `Gönderilmemiş görevler “${ASSIGNMENT_STATUS_META.not_completed.label}” olarak işaretlenemedi.`,
  notifyStep: "Program ekibine kapanış bildirimi gönderilemedi.",
  computeResultsStep: "Sonuçlar hesaplanamadı.",
  computeRetryHint: "Sonuç ekranındaki “Sonuçları hesapla” ile yeniden deneyebilirsin.",
} as const;
