// US 2.1.1 – Başlangıç envanteri aktarımı: şablon sütunları ve satır kuralları.
//
// Şablon: her satır bir katılımcı; "E-posta" sütunu ve her soru için bir sütun.
// Envanter setinden gelen sorunun başlığı metnidir (Google Forms dışa aktarımı gibi),
// elle eklenmiş sorununki madde kodudur (M1, M2, …). Dosyadaki fazladan sütunlar
// (ör. "Zaman damgası") görmezden gelinir. Hangi maddenin hangi yetkinliğe ait
// olduğu ve puanlı olup olmadığı dosyada değil, madde listesinde (InventoryItem) durur.
import { z } from "zod";

import { type ParticipantRef, score, type ScoreValue, participantEmail } from "@/lib/import/rules";
import { normalizeHeader } from "@/lib/import/table";
import type { ImportLimits } from "@/lib/import/types";
import type { ImportColumns } from "@/lib/import/validate-rows";

export type { ParticipantRef };

/** Envanter aktarım türleri: başlangıç ve bitiş envanteri aynı akışla aktarılır. */
export const INVENTORY_KINDS = ["baseline_inventory", "end_inventory"] as const;
export type InventoryKind = (typeof INVENTORY_KINDS)[number];

export type InventoryKindConfig = {
  title: string;
  templateUrl: string;
  templateFileName: string;
  noPeriodsMessage: string;
  noItemsMessage: string;
  noTemplateItemsMessage: string;
};

export const INVENTORY_CONFIG: Record<InventoryKind, InventoryKindConfig> = {
  baseline_inventory: {
    title: "Başlangıç Envanteri Aktarımı",
    templateUrl: "/aktarim/baslangic-envanteri/sablon",
    templateFileName: "baslangic-envanteri-sablonu.csv",
    noPeriodsMessage: "Başlangıç envanteri dönemi yok. Önce dönem oluşturulmalı ve sorular eklenmeli.",
    noItemsMessage: "Başlangıç envanteri maddeleri bulunamadı. Önce seçilen döneme sorular eklenmeli.",
    noTemplateItemsMessage: "Başlangıç envanteri maddeleri henüz tanımlanmadı.",
  },
  end_inventory: {
    title: "Bitiş Envanteri Aktarımı",
    templateUrl: "/aktarim/bitis-envanteri/sablon",
    templateFileName: "bitis-envanteri-sablonu.csv",
    noPeriodsMessage: "Bitiş envanteri dönemi yok. Önce dönem oluşturulmalı ve sorular eklenmeli.",
    noItemsMessage: "Bitiş envanteri maddeleri bulunamadı. Önce seçilen döneme sorular eklenmeli.",
    noTemplateItemsMessage: "Bitiş envanteri maddeleri henüz tanımlanmadı.",
  },
};

/** Onaylı madde listesindeki bir madde. */
export type InventoryItem = {
  /** Şablondaki sütun başlığı: "M1" ya da sorunun metni. */
  code: string;
  /** Maddenin bağlı olduğu yetkinlik (deg360.competencies.id); envanter setinden gelen soruda null. */
  competencyId: string | null;
  /** true: 1–5 ölçek sorusu; puan dosyadaki sayıdır. */
  scored: boolean;
  /**
   * Çoktan seçmeli ve doğru/yanlış sorularda seçenekler: dosyada seçeneğin adı yazılır,
   * puan seçenekten gelir (puansız seçenek hesaplamaya girmez). scored false ve
   * seçenek yoksa madde açık uçludur; cevabı metin olarak saklanır.
   */
  choices?: InventoryChoice[];
  /** Seçenekli maddede birden çok seçenek yazılabilir; puanlanmaz. */
  multiple?: boolean;
  /** Seçenekli madde boş bırakılabilir. */
  optional?: boolean;
};

export type InventoryChoice = { label: string; score: number | null };

/** Seçenekli madde mi (çoktan seçmeli, doğru/yanlış)? */
export function isChoiceItem(item: InventoryItem): item is InventoryItem & { choices: InventoryChoice[] } {
  return !item.scored && item.choices !== undefined;
}

export const BASELINE_INVENTORY_LIMITS: ImportLimits = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxRows: 5000,
};

export const EMAIL_COLUMN = { key: "email", header: "E-posta" } as const;

/** Madde sütunlarının anahtarı; "email" ile çakışmasın diye önekli. */
export function itemKey(code: string): string {
  return `item:${code}`;
}

/**
 * Sütun başlıkları birbirinden ayrılmalı. Dönemde aynı metne sahip iki soru (ya da sabit
 * sütunlardan biriyle aynı metin, ya da boş metin) varsa dosyadaki sütunun hangi soruya
 * ait olduğu bilinemez; aktarım başlamadan durdurulur. Büyük/küçük harf fark etmez.
 */
export function ambiguousHeaders(items: readonly InventoryItem[], fixedHeaders: readonly string[]): string[] {
  const seen = new Set(fixedHeaders.map(normalizeHeader));
  const ambiguous: string[] = [];
  for (const item of items) {
    const header = normalizeHeader(item.code);
    if (header === "" || seen.has(header)) ambiguous.push(item.code);
    seen.add(header);
  }
  return ambiguous;
}

export function ambiguousHeadersMessage(names: readonly string[]): string {
  return `Dönemde aynı metne sahip sorular var; dosyadaki sütunlar eşleştirilemez: ${names.join(", ")}. Soru metinleri birbirinden farklı olmalı.`;
}

/** Envanter dönemindeki sorular sütunlara ayrılamıyorsa nedeni. */
export function inventoryHeaderProblem(items: readonly InventoryItem[]): string | null {
  const ambiguous = ambiguousHeaders(items, [EMAIL_COLUMN.header]);
  return ambiguous.length > 0 ? ambiguousHeadersMessage(ambiguous) : null;
}

export function buildInventoryColumns(items: InventoryItem[]): ImportColumns<string> {
  const columns: ImportColumns<string> = {
    [EMAIL_COLUMN.key]: { header: EMAIL_COLUMN.header, required: true },
  };
  for (const item of items) {
    columns[itemKey(item.code)] = { header: item.code, required: true };
  }
  return columns;
}

/** Bir satırın doğrulanmış hâli. */
export type InventoryRow = {
  participantId: string;
  /** Puanlı maddelerin cevabı; "cannotEvaluate" hesaplamaya girmez. */
  scores: Record<string, ScoreValue>;
  /** Tek seçimli maddelerin cevabı: seçeneğin listedeki adı ya da "cannotEvaluate"; boşsa yok. */
  choices: Record<string, ChoiceValue>;
  /** Çok seçimli maddelerin cevabı: seçilen seçeneklerin listedeki adları; boşsa yok. */
  selections?: Record<string, string[]>;
  /** Açık uçlu maddelerin cevabı, olduğu gibi. */
  texts: Record<string, string>;
};

export type ChoiceValue = string;
export const CANNOT_EVALUATE_CHOICE = "cannotEvaluate";

const CANNOT_EVALUATE = "değerlendiremiyorum";

function normalizeChoice(value: string): string {
  return value.trim().toLocaleLowerCase("tr");
}

/** Seçeneğin adını (büyük-küçük harfe bakmadan) ya da "Değerlendiremiyorum"u kabul eder. */
export function choice(label: string, choices: InventoryChoice[]) {
  const byName = new Map(choices.map((option) => [normalizeChoice(option.label), option.label]));
  const required = `${label} zorunludur.`;
  return z
    .string({ error: required })
    .trim()
    .min(1, { error: required })
    .transform((value, ctx): ChoiceValue => {
      const normalized = normalizeChoice(value);
      if (normalized === CANNOT_EVALUATE) return CANNOT_EVALUATE_CHOICE;
      const match = byName.get(normalized);
      if (match !== undefined) return match;
      const names = choices.map((option) => option.label).join(", ");
      ctx.addIssue({
        code: "custom",
        message: `${label} şu seçeneklerden biri ya da "Değerlendiremiyorum" olmalıdır: ${names} (girilen: ${value}).`,
      });
      return z.NEVER;
    });
}

/** Virgülden sonraki boşluk farkı önemsizdir: "Evet,Hayır" = "Evet, Hayır". */
function selectionParts(value: string): string[] {
  return value.split(",").map(normalizeChoice);
}

/**
 * Virgülle ayrılmış seçenekleri bulur. Google Forms seçilenleri ", " ile birleştirir ve
 * seçeneğin kendi adında da virgül olabilir; bu yüzden hücre, seçenek adlarıyla baştan sona
 * kaplanacak biçimde bölünür. Bölünemiyorsa "none", birden çok yoldan bölünebiliyorsa
 * (hangi seçeneklerin seçildiği belirsiz) "ambiguous".
 */
export function parseSelections(value: string, labels: readonly string[]): string[] | "none" | "ambiguous" {
  const parts = selectionParts(value);
  const options = labels.map((label) => ({ label, parts: selectionParts(label) }));
  // ways[i]: i. parçadan sona kadar en çok iki farklı bölünme; ikincisi belirsizlik demektir.
  const ways: string[][][] = Array.from({ length: parts.length + 1 }, () => []);
  ways[parts.length] = [[]];
  for (let start = parts.length - 1; start >= 0; start--) {
    for (const option of options) {
      if (!option.parts.every((part, offset) => parts[start + offset] === part)) continue;
      for (const rest of ways[start + option.parts.length] ?? []) {
        if (ways[start].length < 2) ways[start].push([option.label, ...rest]);
      }
    }
  }
  const [first, second] = ways[0];
  if (first === undefined) return "none";
  if (second !== undefined) return "ambiguous";
  return [...new Set(first)];
}

/** Çok seçimli madde: seçenek adları virgülle ya da tek başına "Değerlendiremiyorum" (cevap yok). */
export function selections(label: string, choices: InventoryChoice[]) {
  const required = `${label} zorunludur.`;
  const labels = choices.map((option) => option.label);
  return z
    .string({ error: required })
    .trim()
    .min(1, { error: required })
    .transform((value, ctx): string[] => {
      if (normalizeChoice(value) === CANNOT_EVALUATE) return [];
      const result = parseSelections(value, labels);
      if (typeof result !== "string") return result;
      ctx.addIssue({
        code: "custom",
        message:
          result === "ambiguous"
            ? `${label} cevabındaki seçenekler ayırt edilemiyor; seçenek adları virgül içeriyor (girilen: ${value}).`
            : `${label} şu seçeneklerden bir ya da birkaçı olmalı, virgülle ayrılmalıdır: ${labels.join(" | ")} (girilen: ${value}).`,
      });
      return z.NEVER;
    });
}

export function createInventoryRowSchema(
  participants: ParticipantRef[],
  items: InventoryItem[],
): z.ZodType<InventoryRow> {
  const shape: Record<string, z.ZodType> = {
    [EMAIL_COLUMN.key]: participantEmail(participants, EMAIL_COLUMN.header),
    ...itemShape(items),
  };

  return z.object(shape).transform(
    (parsed): InventoryRow => ({ participantId: parsed[EMAIL_COLUMN.key] as string, ...pickAnswers(parsed, items) }),
  );
}

/**
 * Madde sütunlarının şeması: ölçekte puan, seçenekli maddede seçenek adı (çok seçimlide
 * adları), açık uçluda metin. İsteğe bağlı seçenekli maddede boş hücre hata değildir; sorun
 * listesinde "isteğe bağlı" notu olarak görünür.
 */
export function itemShape(items: readonly InventoryItem[]): Record<string, z.ZodType> {
  const shape: Record<string, z.ZodType> = {};
  for (const item of items) {
    shape[itemKey(item.code)] = itemSchema(item);
  }
  return shape;
}

function itemSchema(item: InventoryItem): z.ZodType {
  if (item.scored) return score(item.code);
  if (!isChoiceItem(item)) return z.string().optional();
  const schema = item.multiple ? selections(item.code, item.choices) : choice(item.code, item.choices);
  return item.optional ? schema.optional() : schema;
}

export type ItemAnswers = Pick<InventoryRow, "scores" | "choices" | "selections" | "texts">;

/** Şemadan geçen satırdaki madde cevaplarını türlerine göre ayırır. */
export function pickAnswers(parsed: Record<string, unknown>, items: readonly InventoryItem[]): ItemAnswers {
  const scores: Record<string, ScoreValue> = {};
  const choices: Record<string, ChoiceValue> = {};
  const selected: Record<string, string[]> = {};
  const texts: Record<string, string> = {};
  for (const item of items) {
    const value = parsed[itemKey(item.code)];
    if (item.scored) scores[item.code] = value as ScoreValue;
    else if (isChoiceItem(item) && item.multiple) {
      if (Array.isArray(value)) selected[item.code] = value as string[];
    } else if (isChoiceItem(item)) {
      if (typeof value === "string") choices[item.code] = value;
    }
    else if (typeof value === "string") texts[item.code] = value;
  }
  const hasMultiple = items.some((item) => item.multiple);
  return { scores, choices, ...(hasMultiple ? { selections: selected } : {}), texts };
}

/** AC4: aynı katılımcı tekrar yüklenirse ne yapılacağı. */
export const duplicateModeSchema = z.enum(["update", "skip"], {
  error: "Mevcut kayıtlar için güncelle ya da atla seçeneğini seç.",
});
export type DuplicateMode = z.infer<typeof duplicateModeSchema>;

const NO_FILE = "Yüklenecek CSV ya da XLSX dosyasını seç.";
export const NO_PERIOD = "Dosyanın ait olduğu dönemi seç.";
export const PERIOD_NOT_FOUND = "Seçilen envanter dönemi bulunamadı. Sayfayı yenileyip dönemi yeniden seç.";

export const inventoryPeriodIdSchema = z.guid({ error: NO_PERIOD });

/**
 * Önizleme isteği: dosya önce tarayıcıdan Storage'a yüklenir (ADR-0012), Server
 * Action'a yalnızca sunucunun verdiği yol gelir. Yolun bize ait olduğunu ortak
 * akış (parseImportPath) ayrıca denetler.
 */
export const inventoryPreviewSchema = z.object({
  periodId: inventoryPeriodIdSchema,
  path: z.string({ error: NO_FILE }).trim().min(1, { error: NO_FILE }),
  mode: duplicateModeSchema,
});

/** Kaydetme isteği: önizlenen dönem, dosyanın yolu, özgün adı (imports.file_name) ve seçim. */
export const inventorySaveSchema = inventoryPreviewSchema.extend({
  fileName: z.string({ error: NO_FILE }).trim().min(1, { error: NO_FILE }).max(255, { error: "Dosya adı çok uzun." }),
});
