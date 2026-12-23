// Messages for question routing (US 1.2.2). Shown to the user, so Turkish.

import type { RouteProblem } from "./routing-rules";

export const ROUTING_MESSAGES = {
  notSignedIn: "Bu işlem için giriş yapmalısın.",
  forbidden: "Bu işlem için yetkin yok.",
  periodNotFound: "Dönem bulunamadı.",
  periodNotDraft: "Yönlendirmeler yalnızca taslak dönemde düzenlenebilir.",
  questionNotFound: "Soru bulunamadı.",
  optionNotFound: "Seçenek bulunamadı. Sayfayı yenileyip tekrar dene.",
  invalidForm: "Yönlendirme bilgileri geçersiz.",
  saveFailed: "Yönlendirme kaydedilemedi. Lütfen tekrar dene.",
} as const;

/** Why a rule cannot be saved or is no longer valid (AC2, AC5). */
export const ROUTE_PROBLEM_MESSAGES: Record<RouteProblem, string> = {
  source_not_multiple_choice: "Yönlendirme yalnızca çoktan seçmeli sorularda tanımlanabilir.",
  target_missing: "Hedef soru bu dönemde bulunamadı.",
  target_is_source: "Bir soru kendisine yönlendirilemez.",
  target_not_after: "Hedef soru, soru sırasında bu sorudan sonra gelmelidir.",
  no_shared_relation: "Hedef soru, bu sorunun değerlendirme ilişkilerinden en az birine atanmış olmalıdır.",
};

/** Shown on the question page when a saved rule is no longer valid (AC5). */
export const INVALID_ROUTES_WARNING =
  "Geçersiz yönlendirmeler var. Düzeltilmeden veya kaldırılmadan dönem başlatılamaz.";
