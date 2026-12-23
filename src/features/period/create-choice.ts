// "Değerlendirme oluştur" choice screen (042): /donemler/yeni first asks which
// kind of evaluation to create, then opens the wizard on that kind.
// Pure rules only; the database comes in through `deps` (create-choice-data.ts).

import type { ActionResult } from "@/lib/action-result";

import { pickSelectedIteration, type IterationRow } from "./load-period-list";
import type { PeriodAuthorization } from "./period-access";
import { NEW_PERIOD_SOURCE_PARAM, parseInitialPeriodSource } from "./period-create-wizard-steps";
import {
  NEW_PERIOD_PATH,
  parsePeriodListFilters,
  periodListHref,
  type SearchParams,
} from "./period-list-filters";
import type { PeriodFormSource } from "./schemas";

/**
 * "sprint": Sprint değerlendirmesi · "standalone": Sprintten bağımsız değerlendirme ·
 * "inventory": Envanter testi (042 EK 7; its page is task 047).
 */
export type CreateChoice = "sprint" | "standalone" | "inventory";

/** Address bar parameter of the choice: `/donemler/yeni?tur=sprint|bagimsiz|envanter`. */
export const CREATE_CHOICE_PARAM = "tur";

const CHOICE_PARAM_VALUES: Readonly<Record<string, CreateChoice>> = {
  sprint: "sprint",
  bagimsiz: "standalone",
  envanter: "inventory",
};

export const SPRINT_CREATE_HREF = `${NEW_PERIOD_PATH}?${CREATE_CHOICE_PARAM}=sprint`;
export const STANDALONE_CREATE_HREF = `${NEW_PERIOD_PATH}?${CREATE_CHOICE_PARAM}=bagimsiz`;
export const INVENTORY_CREATE_HREF = `${NEW_PERIOD_PATH}?${CREATE_CHOICE_PARAM}=envanter`;

/**
 * Which wizard to open, or null for the choice screen. `?tur=` wins; the older
 * `?kaynak=bagimsiz` links (026 EK 4) still open the standalone wizard.
 */
export function createChoiceFromSearchParams(params: SearchParams): CreateChoice | null {
  const tur = first(params[CREATE_CHOICE_PARAM]);
  if (typeof tur === "string" && Object.hasOwn(CHOICE_PARAM_VALUES, tur)) {
    return CHOICE_PARAM_VALUES[tur];
  }
  if (parseInitialPeriodSource(params[NEW_PERIOD_SOURCE_PARAM]) !== undefined) return "standalone";
  return null;
}

/**
 * Source preselected on the old wizard's first step for each choice. The
 * inventory choice gets its own page (task 047); until then the old wizard
 * opens on the baseline inventory.
 */
export function initialSourceForChoice(choice: CreateChoice): PeriodFormSource {
  return choice === "sprint" ? "system" : "baseline_inventory";
}

export type CreateChoiceCard = {
  key: CreateChoice;
  title: string;
  description: string;
  href: string;
};

export const CREATE_CHOICE_CARDS: readonly CreateChoiceCard[] = [
  {
    key: "sprint",
    title: "Sprint değerlendirmesi",
    description:
      "Öz, akran, lead, teknik ve mentor değerlendirmelerini bir sprint için birlikte kurar. Atamalar ekipten gelir.",
    href: SPRINT_CREATE_HREF,
  },
  {
    key: "standalone",
    title: "Sprintten bağımsız değerlendirme",
    description: "Seçtiğin formu dönem içinde istediğin kişilere gönderir.",
    href: STANDALONE_CREATE_HREF,
  },
  {
    // 042 EK 7 (final decision): the page behind it is written in task 047.
    key: "inventory",
    title: "Envanter testi",
    description: "Başlangıç ya da bitiş envanterini program geneline gönderir. Yetkinliklere genel bakış.",
    href: INVENTORY_CREATE_HREF,
  },
];

export const CREATE_CHOICE_TITLE = "Değerlendirme Oluştur";

/** Back link of the wizard screen: to the choice screen. */
export const WIZARD_BACK_LINK = { href: NEW_PERIOD_PATH, label: CREATE_CHOICE_TITLE } as const;

/** Back link of the choice screen: the iteration's name → its period list. */
export function createChoiceBackLink(iteration: Pick<IterationRow, "id" | "name"> | null): {
  href: string;
  label: string;
} {
  if (iteration === null) return { href: periodListHref({}), label: "Değerlendirme dönemleri" };
  return {
    href: periodListHref({ iterationId: iteration.id }),
    label: iteration.name.trim() || "Değerlendirme dönemleri",
  };
}

/** `?donem=` on /donemler/yeni names the iteration to show; otherwise the current one. */
export function requestedIterationId(params: SearchParams): number | undefined {
  return parsePeriodListFilters(params).iterationId;
}

export const CREATE_CHOICE_MESSAGES = {
  unexpected: "Dönem bilgisi yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export interface LoadCreateChoiceDeps {
  /** Same check as the wizard: session, role and `periods:create` permission. */
  authorize(): Promise<PeriodAuthorization>;
  listIterations(): Promise<IterationRow[]>;
  logError?(error: unknown): void;
}

export type CreateChoiceData = { iteration: IterationRow | null };

export async function loadCreateChoice(
  deps: LoadCreateChoiceDeps,
  requestedId: number | undefined,
  now: Date = new Date(),
): Promise<ActionResult<CreateChoiceData>> {
  try {
    // 1. Permission before any data.
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. The requested iteration, else the one covering today, else the newest.
    const iterations = await deps.listIterations();
    return { ok: true, data: { iteration: pickSelectedIteration(iterations, requestedId, now) } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: CREATE_CHOICE_MESSAGES.unexpected };
  }
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
