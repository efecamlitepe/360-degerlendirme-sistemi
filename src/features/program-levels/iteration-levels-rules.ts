// Program (iterasyon) seviye tanımlarının kuralları (Efe, 21 Aralık 2026; deg360.iteration_levels).
// Saf fonksiyonlar: veritabanına bağlanmaz. Aynı şema düzenleyicide ve server action'da kullanılır.
//
// Kararlar (Efe, 21 Aralık):
// - Aralıkları program ekibi elle girer: her seviye için alt ve üst sınır, 2 ondalık, iki uç dahil.
// - Sınırlarda sabit bir aralık (1–5) yoktur (Efe, 22 Aralık); yalnız sayı olmalıdır. Tek üst bağ veritabanı
//   kolonunun kapasitesidir (numeric(7,2): ±99.999,99).
// - Puan 2 ondalığa yuvarlanır; alt ≤ puan ≤ üst olan seviye seçilir.
// - Aralıklar çakışamaz (veritabanı da reddeder). Boşluk kaydedilebilir ama uyarılır; puan boşluğa düşerse
//   kartta "Tanımlı aralık dışında" yazar.
// - Liste katılımcıların kayıtlı seviyelerini ve yayımlanmış sonuçları değiştirmez; yalnız ekrandaki sprint
//   seviyesini sınıflar.
import { z } from "zod";

export type IterationLevel = {
  label: string;
  minScore: number;
  maxScore: number;
};

export const ITERATION_LEVEL_MESSAGES = {
  outOfRange: "Tanımlı aralık dışında",
  noLevels: "Bu program için seviye tanımlanmamış.",
  noScore: "Bu sprintte henüz hesaplanmış puan yok.",
  notSignedIn: "Bu işlem için giriş yapmalısın.",
  forbidden: "Bu işlem için yetkin yok.",
  invalidForm: "Formdaki hataları düzelt.",
  overlap: "Seviye aralıkları çakışamaz.",
  stale: "Seviye listesi başka bir oturumda değişmiş. Sayfayı yenileyip tekrar dene.",
  loadFailed: "Seviyeler yüklenemedi. Lütfen sayfayı yenile.",
  saveFailed: "Seviyeler kaydedilemedi. Lütfen tekrar dene.",
  saved: "Seviyeler kaydedildi.",
} as const;

/** 2 ondalığa yuvarlar (kayan nokta hatasına karşı EPSILON ile). */
export function roundScore(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type LevelPick =
  | { status: "no-score" }
  | { status: "no-levels"; score: number }
  | { status: "out-of-range"; score: number }
  | { status: "ok"; score: number; index: number; level: IterationLevel };

/** Puanı 2 ondalığa yuvarlar ve alt ≤ puan ≤ üst olan seviyeyi döndürür; levels sıradadır. */
export function pickIterationLevel(average: number | null, levels: readonly IterationLevel[]): LevelPick {
  if (average === null || !Number.isFinite(average)) return { status: "no-score" };
  const score = roundScore(average);
  if (levels.length === 0) return { status: "no-levels", score };
  const index = levels.findIndex((level) => level.minScore <= score && score <= level.maxScore);
  if (index === -1) return { status: "out-of-range", score };
  return { status: "ok", score, index, level: levels[index] };
}

/** deg360.iteration_levels.min_score / max_score numeric(7,2) kapasitesi. */
export const MAX_ABS_BOUND = 99999.99;

const scoreField = (label: string) =>
  z
    .number({ error: `${label} sayı olmalıdır.` })
    .refine((value) => Math.abs(value) <= MAX_ABS_BOUND, `${label} en fazla 99.999,99 olabilir.`)
    .refine((value) => roundScore(value) === value, `${label} en fazla 2 ondalık olabilir.`);

export const iterationLevelSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1, "Seviye adı boş olamaz.")
      .max(60, "Seviye adı en fazla 60 karakter olabilir."),
    minScore: scoreField("Alt sınır"),
    maxScore: scoreField("Üst sınır"),
  })
  .refine((level) => level.maxScore >= level.minScore, {
    message: "Üst sınır alt sınırdan küçük olamaz.",
    path: ["maxScore"],
  });

export const iterationLevelsSchema = z
  .array(iterationLevelSchema)
  .min(1, "En az bir seviye gerekir.")
  .max(20, "En fazla 20 seviye tanımlanabilir.")
  .superRefine((levels, ctx) => {
    const seen = new Map<string, number>();
    levels.forEach((level, index) => {
      const key = level.label.trim().toLocaleLowerCase("tr");
      if (seen.has(key)) {
        ctx.addIssue({ code: "custom", message: "Aynı adla iki seviye olamaz.", path: [index, "label"] });
      }
      seen.set(key, index);
    });
    for (const [a, b] of findOverlaps(levels)) {
      ctx.addIssue({
        code: "custom",
        message: `${ITERATION_LEVEL_MESSAGES.overlap} (${levels[a].label || `${a + 1}. satır`} ile ${levels[b].label || `${b + 1}. satır`})`,
        path: [b, "minScore"],
      });
    }
  });

export const saveIterationLevelsSchema = z.object({
  iterationId: z.number().int().positive(),
  levels: iterationLevelsSchema,
  /** Ekranın okuduğu listenin en son güncellenme zamanı; liste boşsa null. */
  expectedUpdatedAt: z.string().nullable(),
});

export type SaveIterationLevelsInput = z.infer<typeof saveIterationLevelsSchema>;

/** Uçlar dahil kesişen aralık çiftleri (satır indeksleriyle, a < b). */
export function findOverlaps(levels: readonly IterationLevel[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (let a = 0; a < levels.length; a++) {
    for (let b = a + 1; b < levels.length; b++) {
      if (levels[a].minScore <= levels[b].maxScore && levels[b].minScore <= levels[a].maxScore) pairs.push([a, b]);
    }
  }
  return pairs;
}

/**
 * Tanımlı seviyelerin ARASINDA hiçbir seviyenin kapsamadığı 2 ondalıklı puan aralıkları. Kaydı engellemez; uyarıdır.
 * Sabit bir 1–5 aralığı yoktur (Efe, 22 Aralık): en düşük alt sınırın altı ve en yüksek üst sınırın üstü boşluk sayılmaz.
 * Sınırı boş ya da geçersiz satır hesaba girmez (o satırın kendi hatası gösterilir).
 * Örn. 1,00–1,99 ve 2,50–5,00 için [{ from: 2, to: 2.49 }].
 */
export function findGaps(levels: readonly IterationLevel[]): { from: number; to: number }[] {
  const sorted = levels
    .filter((l) => Number.isFinite(l.minScore) && Number.isFinite(l.maxScore) && l.maxScore >= l.minScore)
    .toSorted((x, y) => x.minScore - y.minScore);
  const gaps: { from: number; to: number }[] = [];
  let next: number | null = null;
  for (const level of sorted) {
    if (next !== null && level.minScore > next) gaps.push({ from: next, to: roundScore(level.minScore - 0.01) });
    next = Math.max(next ?? -Infinity, roundScore(level.maxScore + 0.01));
  }
  return gaps;
}

/** Veritabanı hatasını kullanıcı mesajına çevirir. */
export function mapIterationLevelsDbError(code: string | undefined): string {
  if (code === "23514") return ITERATION_LEVEL_MESSAGES.overlap;
  if (code === "23505") return "Aynı adla iki seviye olamaz.";
  if (code === "40001") return ITERATION_LEVEL_MESSAGES.stale;
  if (code === "42501") return ITERATION_LEVEL_MESSAGES.forbidden;
  return ITERATION_LEVEL_MESSAGES.saveFailed;
}
