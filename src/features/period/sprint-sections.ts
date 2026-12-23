// Sprint page content (/donemler/sprint/[sprintId]): one section per squad of the program period with
// its evaluations in order, then the inventories. Pure helpers only.
//
// An inventory is program wide for the user, but the database keeps one period per squad (its start and
// answer import work on those), so the squad periods of one kind are joined into a single entry here.

import { EVALUATION_TYPES } from "./evaluation-types";
import type { PeriodListItem, PeriodParticipation } from "./load-period-list";
import { MISSING_NAME } from "./load-period-list";
import {
  buildSquadCards,
  formatShortTurkishDateRange,
  summarizeSquadCard,
  type SquadCard,
  type SquadCardSummary,
} from "./period-groups";
import { commonStatus, periodSpan } from "./period-overview-table";
import type { SearchParams } from "./period-list-filters";
import type { PeriodListStatus } from "./period-status";
import { isPositiveIntegerText, PERIOD_SOURCE_LABELS, type InventorySource } from "./schemas";

export type SprintSquadSection = {
  teamId: number;
  /** "Squad 1": the squad's place in the program period, the same on every sprint page. */
  label: string;
  /** "Divizyon Günlüğü" (ortak.squads). */
  name: string;
  /** Empty when the squad has no evaluation in this sprint. */
  cards: SquadCard[];
};

export type SprintInventory = {
  source: InventorySource;
  title: string;
  status: PeriodListStatus;
  dateRange: string;
  /** All squads together; null when participation was not loaded. */
  summary: Pick<SquadCardSummary, "assigned" | "completed" | "participantCount"> | null;
  /** The stored periods, by squad: the way into start, import and delete. */
  periods: { id: string; name: string }[];
};

export type SprintSections = { squads: SprintSquadSection[]; inventories: SprintInventory[] };

type SectionPeriod = Pick<
  PeriodListItem,
  "id" | "sprintId" | "teamId" | "teamName" | "source" | "status" | "startsAt" | "endsAt" | "round"
>;

/** `periods`: every period of the program period, so a squad without an evaluation in this sprint is listed too. */
export function buildSprintSections(
  periods: readonly SectionPeriod[],
  sprintId: number,
  participation: Record<string, PeriodParticipation> | undefined,
): SprintSections {
  const names = new Map<number, string>();
  for (const period of periods) {
    if (period.source === "system" && period.teamId !== null) names.set(period.teamId, period.teamName);
  }
  const evaluations = periods.filter((period) => period.source === "system");
  const cards = buildSquadCards(evaluations, sprintId, participation);
  const squads = [...names]
    .sort(([a], [b]) => a - b)
    .map(([teamId, name], index): SprintSquadSection => {
      const label = `Ekip ${index + 1}`;
      return {
        teamId,
        label,
        name,
        cards: cards.filter((card) => card.teamId === teamId).map((card) => ({ ...card, code: label })),
      };
    });

  const inventories = (["baseline_inventory", "end_inventory"] as const).flatMap((source): SprintInventory[] => {
    const list = periods
      .filter((period) => period.sprintId === sprintId && period.source === source)
      .sort((a, b) => (a.teamId ?? Number.MAX_SAFE_INTEGER) - (b.teamId ?? Number.MAX_SAFE_INTEGER));
    if (list.length === 0) return [];
    const span = periodSpan(list);
    return [
      {
        source,
        title: PERIOD_SOURCE_LABELS[source],
        status: commonStatus(list.map((period) => period.status)),
        dateRange: formatShortTurkishDateRange(span.startsAt, span.endsAt),
        summary: summarizeSquadCard(list, participation),
        periods: list.map((period) => ({
          id: period.id,
          name: period.teamName === MISSING_NAME ? PERIOD_SOURCE_LABELS[source] : period.teamName,
        })),
      },
    ];
  });

  return { squads, inventories };
}

// ---------------------------------------------------------------------------
// Filters: ?squad=<id>&degerlendirme=<360 | type key | envanter | baslangic-envanteri | bitis-envanteri>

export const SQUAD_PARAM = "squad";
export const EVALUATION_PARAM = "degerlendirme";
export const ALL_SPRINT_EVALUATIONS = "360";
export const INVENTORY_EVALUATION = "envanter";
const INVENTORY_KIND_VALUES: Record<InventorySource, string> = {
  baseline_inventory: "baslangic-envanteri",
  end_inventory: "bitis-envanteri",
};

export type SprintPageFilters = { teamId?: number; evaluation?: string };

export function parseSprintPageFilters(params: SearchParams): SprintPageFilters {
  const read = (name: string) => {
    const raw = params[name];
    return (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  };
  const squad = read(SQUAD_PARAM);
  const evaluation = read(EVALUATION_PARAM);
  return {
    ...(isPositiveIntegerText(squad) ? { teamId: Number(squad) } : {}),
    ...(evaluation === "" ? {} : { evaluation }),
  };
}

export type FilterOption = { value: string; label: string };

export type SprintFilterOptions = {
  /** 360 or inventories; empty when the sprint has only one of them (nothing to choose). */
  views: FilterOption[];
  squads: FilterOption[];
  types: FilterOption[];
  /** One kind on its own is only a choice when the sprint has both. */
  inventoryKinds: FilterOption[];
};

/** Only what this sprint has. */
export function sprintFilterOptions({ squads, inventories }: SprintSections): SprintFilterOptions {
  const cards = squads.flatMap((squad) => squad.cards);
  const present = new Set<string>(cards.flatMap((card) => card.summary?.rows.map((row) => row.key) ?? []));
  return {
    views:
      cards.length > 0 && inventories.length > 0
        ? [
            { value: ALL_SPRINT_EVALUATIONS, label: "360° değerlendirme" },
            { value: INVENTORY_EVALUATION, label: "Envanter testi" },
          ]
        : [],
    squads:
      cards.length > 0
        ? squads.map((squad) => ({ value: String(squad.teamId), label: `${squad.label} · ${squad.name}` }))
        : [],
    types: EVALUATION_TYPES.filter((type) => present.has(type.key)).map((type) => ({ value: type.key, label: type.label })),
    inventoryKinds:
      inventories.length > 1
        ? inventories.map(({ source, title }) => ({ value: INVENTORY_KIND_VALUES[source], label: title }))
        : [],
  };
}

export type SprintView = "all" | typeof ALL_SPRINT_EVALUATIONS | typeof INVENTORY_EVALUATION;

/** Which view the filters are in: a type belongs to 360, an inventory kind to the inventories. */
export function sprintViewOf({ evaluation }: SprintPageFilters): SprintView {
  if (evaluation === undefined) return "all";
  return evaluation === INVENTORY_EVALUATION || Object.values(INVENTORY_KIND_VALUES).includes(evaluation)
    ? INVENTORY_EVALUATION
    : ALL_SPRINT_EVALUATIONS;
}

/**
 * Leaves out values this sprint does not have (an old or edited address) and combinations that show
 * nothing: a squad belongs to the 360 view, so it opens that view and is dropped with the inventories.
 */
export function knownFilters(sections: SprintSections, filters: SprintPageFilters): SprintPageFilters {
  const options = sprintFilterOptions(sections);
  const has = (list: readonly FilterOption[], value: string | undefined) => list.some((option) => option.value === value);
  const evaluation = [...options.views, ...options.types, ...options.inventoryKinds].some(
    (option) => option.value === filters.evaluation,
  )
    ? filters.evaluation
    : undefined;
  const teamId =
    has(options.squads, String(filters.teamId)) && sprintViewOf({ evaluation }) !== INVENTORY_EVALUATION
      ? filters.teamId
      : undefined;
  if (teamId !== undefined) return { teamId, evaluation: evaluation ?? ALL_SPRINT_EVALUATIONS };
  return evaluation === undefined ? {} : { evaluation };
}

/** The sprint page's address with these filters; `pageHref` may already carry `?donem=`. */
export function sprintFilterHref(pageHref: string, { teamId, evaluation }: SprintPageFilters): string {
  const params = new URLSearchParams();
  if (teamId !== undefined) params.set(SQUAD_PARAM, String(teamId));
  if (evaluation !== undefined) params.set(EVALUATION_PARAM, evaluation);
  const query = params.toString();
  return query === "" ? pageHref : `${pageHref}${pageHref.includes("?") ? "&" : "?"}${query}`;
}

/**
 * The shown sections. A squad hides the inventories (they belong to no squad). An evaluation type keeps
 * only its row on each card, with the card's counts for that type, and drops squads without it.
 */
export function filterSprintSections(sections: SprintSections, filters: SprintPageFilters): SprintSections {
  const { teamId, evaluation } = filters;
  const squads = sections.squads.filter((squad) => teamId === undefined || squad.teamId === teamId);
  const inventories = teamId === undefined ? sections.inventories : [];
  if (evaluation === undefined) return { squads, inventories };
  if (evaluation === INVENTORY_EVALUATION) return { squads: [], inventories };
  const ofKind = sections.inventories.find(({ source }) => INVENTORY_KIND_VALUES[source] === evaluation);
  if (ofKind) return { squads: [], inventories: inventories.filter((inventory) => inventory === ofKind) };
  if (evaluation === ALL_SPRINT_EVALUATIONS) return { squads, inventories: [] };
  return {
    squads: squads
      .map((squad) => ({ ...squad, cards: squad.cards.flatMap((card) => onlyType(card, evaluation)) }))
      .filter((squad) => squad.cards.length > 0),
    inventories: [],
  };
}

function onlyType(card: SquadCard, key: string): SquadCard[] {
  const rows = card.summary?.rows.filter((row) => row.key === key) ?? [];
  const row = rows[0];
  if (!row) return [];
  // The people of a single type are not known here, so the participant count is left out.
  return [{ ...card, summary: { assigned: row.assigned, completed: row.completed, participantCount: null, rows } }];
}
