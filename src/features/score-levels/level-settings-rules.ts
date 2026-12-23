// Puan seviyelerinin kilit ve değişiklik (diff) kuralları (US 5.2.2, CU-z8r3feb5yk).
// Saf fonksiyonlar: veritabanına bağlanmaz.
import type { Database } from "@/types/database";

import type { LevelRaterType, LevelSettingsRow } from "./level-settings-schemas";

export type LevelRuleResult = { ok: true } | { ok: false; message: string };

export const LEVEL_SETTINGS_LOCKED_MESSAGE = "Sonuçlar onaylandığı için seviyeler değiştirilemez.";

export const LEVEL_SETTINGS_MESSAGES = {
  notSignedIn: "Bu işlem için giriş yapmalısın.",
  forbidden: "Bu işlem için yetkin yok.",
  periodNotFound: "Dönem bulunamadı.",
  invalidForm: "Formdaki hataları düzelt.",
  staleList: "Seviye listesi başka bir oturumda değişmiş. Sayfayı yenileyip tekrar dene.",
  loadFailed: "Seviyeler yüklenemedi. Lütfen sayfayı yenile.",
  saveFailed: "Seviyeler kaydedilemedi. Lütfen tekrar dene.",
  levelUsedByProgram:
    "Bu seviye program seviyesi olarak seçilmiş. Önce Program seviyesi sayfasından değiştir.",
  recomputeHint: "Değişikliğin sonuçlara yansıması için Sonuçlar sayfasından 'Sonuçları yeniden hesapla'yı çalıştır.",
} as const;

function dbErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const { code } = error as { code?: unknown };
  return typeof code === "string" ? code : undefined;
}

/**
 * deg360.save_score_levels RPC'sinin fırlattığı bilinen veritabanı hata kodları:
 * - P0002: dönem bulunamadı
 * - 55000: dönem kilitli (result_status pending değil)
 * - 40001: silinen ya da güncellenen satır sayısı tutmadı (liste başka oturumda değişmiş)
 * - 23503: silinen seviye deg360.program_levels.level_id tarafından kullanılıyor (foreign key, on delete restrict)
 */
const KNOWN_LEVEL_SETTINGS_DB_ERRORS = new Map<string, string>([
  ["23503", LEVEL_SETTINGS_MESSAGES.levelUsedByProgram],
  ["40001", LEVEL_SETTINGS_MESSAGES.staleList],
  ["55000", LEVEL_SETTINGS_LOCKED_MESSAGE],
  ["P0002", LEVEL_SETTINGS_MESSAGES.periodNotFound],
]);

export function isKnownLevelSettingsDbError(error: unknown): boolean {
  const code = dbErrorCode(error);
  return code !== undefined && KNOWN_LEVEL_SETTINGS_DB_ERRORS.has(code);
}

/** Bilinen veritabanı hata kodlarını kullanıcıya gösterilen Türkçe mesaja çevirir. */
export function mapLevelSettingsDbError(error: unknown, fallback: string): string {
  const code = dbErrorCode(error);
  if (code === undefined) return fallback;
  return KNOWN_LEVEL_SETTINGS_DB_ERRORS.get(code) ?? fallback;
}

/**
 * Seviye listesi yalnızca sonuçlar onaylanana kadar (result_status === "pending") düzenlenebilir.
 * Onaylandıktan (approved) veya yayımlandıktan (published) sonra salt okunur olur.
 */
export function checkLevelSettingsEditable(resultStatus: string): LevelRuleResult {
  if (resultStatus === "pending") return { ok: true };
  return { ok: false, message: LEVEL_SETTINGS_LOCKED_MESSAGE };
}

export type ExistingScoreLevel = {
  id: string;
  raterType: LevelRaterType;
  label: string;
  minScore: number;
  maxScore: number;
};

export type NewScoreLevel = Omit<ExistingScoreLevel, "id">;

export type LevelSettingsDiff = {
  toUpdate: ExistingScoreLevel[];
  toInsert: NewScoreLevel[];
  toDeleteIds: string[];
};

export type DiffResult = { ok: true; diff: LevelSettingsDiff } | { ok: false; message: string };

/**
 * Mevcut satırları silip yeniden eklemek yerine (participant_results.level_id ON DELETE SET NULL
 * olduğundan sonuçlardaki seviyeler boşalmasın) kimlik bazlı fark çıkarır:
 * - Veritabanında olup `loadedIds` içinde olmayan (başka oturumda eklenmiş) satır varsa reddeder.
 * - Mevcut satırın `raterType` alanı değiştirilmişse güncelleme yapmaz, reddeder.
 * - Değişen mevcut satırlar `id` ile güncellenir, yeni satırlar eklenir.
 * - Yalnızca `loadedIds` içinde olup gönderilen listede olmayan satırlar silinir.
 */
export function computeLevelSettingsDiff(
  existing: readonly ExistingScoreLevel[],
  submitted: readonly LevelSettingsRow[],
  loadedIds: readonly string[],
): DiffResult {
  const existingById = new Map(existing.map((row) => [row.id, row]));
  const loadedSet = new Set(loadedIds);
  if (existing.some((row) => !loadedSet.has(row.id))) {
    return { ok: false, message: LEVEL_SETTINGS_MESSAGES.staleList };
  }

  const seenIds = new Set<string>();
  const toUpdate: ExistingScoreLevel[] = [];
  const toInsert: NewScoreLevel[] = [];

  for (const row of submitted) {
    if (row.id !== undefined) {
      const current = existingById.get(row.id);
      if (!current || !loadedSet.has(row.id) || seenIds.has(row.id)) {
        return { ok: false, message: LEVEL_SETTINGS_MESSAGES.staleList };
      }
      if (current.raterType !== row.raterType) {
        return { ok: false, message: LEVEL_SETTINGS_MESSAGES.staleList };
      }
      seenIds.add(row.id);

      const changed =
        current.label !== row.label ||
        current.minScore !== row.minScore ||
        current.maxScore !== row.maxScore;

      if (changed) {
        toUpdate.push({
          id: row.id,
          raterType: row.raterType,
          label: row.label,
          minScore: row.minScore,
          maxScore: row.maxScore,
        });
      }
      continue;
    }

    toInsert.push({
      raterType: row.raterType,
      label: row.label,
      minScore: row.minScore,
      maxScore: row.maxScore,
    });
  }

  const toDeleteIds = existing
    .filter((row) => loadedSet.has(row.id) && !seenIds.has(row.id))
    .map((row) => row.id);
  return { ok: true, diff: { toUpdate, toInsert, toDeleteIds } };
}

export type SaveScoreLevelsRpcArgs = Database["deg360"]["Functions"]["save_score_levels"]["Args"];

/** Fark nesnesini deg360.save_score_levels RPC'sinin beklediği snake_case argümanlara çevirir. */
export function buildSaveScoreLevelsArgs(
  periodId: string,
  diff: LevelSettingsDiff,
): SaveScoreLevelsRpcArgs {
  return {
    p_period_id: periodId,
    p_to_delete: [...diff.toDeleteIds],
    p_to_update: diff.toUpdate.map((row) => ({
      id: row.id,
      label: row.label,
      min_score: row.minScore,
      max_score: row.maxScore,
    })),
    p_to_insert: diff.toInsert.map((row) => ({
      label: row.label,
      min_score: row.minScore,
      max_score: row.maxScore,
      rater_type: row.raterType,
    })),
  };
}
