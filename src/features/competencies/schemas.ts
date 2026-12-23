// Competencies page (Efe, 21 Ara): the form schema, filters and messages.
// The same schema runs in the form and in the Server Action (AGENTS.md §5).
import { z } from "zod";

import { COMPETENCY_TYPE_LABELS, type CompetencyType } from "@/features/competency-framework/framework";

export { COMPETENCY_TYPE_LABELS, type CompetencyType };

export const COMPETENCY_TYPES = ["common", "domain_specific"] as const satisfies readonly CompetencyType[];

export const COMPETENCY_NAME_MAX = 120;
export const COMPETENCY_DESCRIPTION_MAX = 1000;

export const COMPETENCY_MESSAGES = {
  loadFailed: "Yetkinlikler yüklenemedi. Lütfen sayfayı yenile.",
  notFound: "Yetkinlik bulunamadı.",
  invalidForm: "Formda düzeltilmesi gereken alanlar var.",
  nameRequired: "Yetkinlik adını yaz.",
  nameTooLong: `Yetkinlik adı en fazla ${COMPETENCY_NAME_MAX} karakter olabilir.`,
  typeRequired: "Yetkinlik türünü seç.",
  descriptionTooLong: `Açıklama en fazla ${COMPETENCY_DESCRIPTION_MAX} karakter olabilir.`,
  duplicateName: "Bu adda bir yetkinlik zaten var.",
  forbidden: "Bu işlem için yetkin yok.",
  saveFailed: "Yetkinlik kaydedilemedi. Lütfen tekrar dene.",
  statusFailed: "Yetkinliğin durumu değiştirilemedi. Lütfen tekrar dene.",
  deleteFailed: "Yetkinlik silinemedi. Lütfen tekrar dene.",
  usedInPeriods: "Bu yetkinlik geçmiş değerlendirmelerde kullanıldı; silinemez. Bunun yerine pasif yapabilirsin.",
  usedInResults: "Geçmiş sonuçlarda kullanılıyor, silmek yerine pasif yapabilirsin.",
  questionDeleteForbidden:
    "Bu yetkinliğe bağlı sorular var ve soruları silme yetkin yok; silinemez. Bunun yerine pasif yapabilirsin.",
  partialDelete:
    "Sorular silindi ancak yetkinlik silinemedi. Lütfen tekrar dene ya da yetkinliği pasif yap.",
} as const;

export const competencyFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, COMPETENCY_MESSAGES.nameRequired)
    .max(COMPETENCY_NAME_MAX, COMPETENCY_MESSAGES.nameTooLong),
  type: z.enum(COMPETENCY_TYPES, { error: COMPETENCY_MESSAGES.typeRequired }),
  description: z.string().trim().max(COMPETENCY_DESCRIPTION_MAX, COMPETENCY_MESSAGES.descriptionTooLong),
  isActive: z.boolean(),
});

export type CompetencyFormInput = z.input<typeof competencyFormSchema>;
export type CompetencyInput = z.output<typeof competencyFormSchema>;

// ------------------------------------------------------------------ filters

export const COMPETENCY_STATUS_FILTERS = ["active", "inactive", "all"] as const;
export type CompetencyStatusFilter = (typeof COMPETENCY_STATUS_FILTERS)[number];

export const COMPETENCY_STATUS_FILTER_LABELS: Record<CompetencyStatusFilter, string> = {
  active: "Aktif",
  inactive: "Pasif",
  all: "Tümü",
};

/** URL parameters (Turkish, the URL is visible). */
export const COMPETENCY_FILTER_PARAMS = { query: "q", status: "durum" } as const;

/** Status values in the URL; "active" is the default and is not written. */
const STATUS_PARAM_VALUES: Record<CompetencyStatusFilter, string> = {
  active: "aktif",
  inactive: "pasif",
  all: "tumu",
};

export type CompetencyFilter = { query: string; status: CompetencyStatusFilter };

export const DEFAULT_COMPETENCY_FILTER: CompetencyFilter = { query: "", status: "active" };

type SearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Address bar → filter; an unknown value falls back to the default. */
export function parseCompetencyFilter(params: SearchParams): CompetencyFilter {
  const query = (single(params[COMPETENCY_FILTER_PARAMS.query]) ?? "").trim().slice(0, 100);
  const statusParam = single(params[COMPETENCY_FILTER_PARAMS.status]);
  const status =
    COMPETENCY_STATUS_FILTERS.find((value) => STATUS_PARAM_VALUES[value] === statusParam) ?? "active";
  return { query, status };
}

/** Filter → "?q=...&durum=..." (empty for the default). */
export function competencyFilterQuery(filter: CompetencyFilter): string {
  const params = new URLSearchParams();
  if (filter.query) params.set(COMPETENCY_FILTER_PARAMS.query, filter.query);
  if (filter.status !== "active") params.set(COMPETENCY_FILTER_PARAMS.status, STATUS_PARAM_VALUES[filter.status]);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function usedInQuestionsText(count: number): string {
  return `${count} soruda kullanılıyor, silmek yerine pasif yapabilirsin.`;
}

export function statusParamValue(status: CompetencyStatusFilter): string {
  return STATUS_PARAM_VALUES[status];
}
