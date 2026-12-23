// Pure rules and loader for the "Verdiğim geri bildirimler" tab (evaluations given to others)
// on /geri-bildirimler. Self evaluations are strictly excluded. No Supabase/Next.js imports.

import { initials as initialsOf } from "@/features/evaluation/assigned-evaluations-groups";
import { evaluationFormHref } from "@/features/evaluation/form-return";
import type { ActionResult } from "@/lib/action-result";
import { isRaterType, type RaterType } from "@/lib/rater-types";
import {
  assignmentStatusLabel,
  PERIOD_STATUS_META,
  visibleAssignmentStatus,
} from "@/lib/status-labels";
import type { Database } from "@/types/database";

export type FeedbackHubTab = "verilen" | "gelen";
export type GivenTypeFilter = "all" | "teammate" | "mentor" | "program_team";
export type GivenStatusFilter = "all" | "pending" | "draft" | "completed";
export type DbAssignmentStatus = Database["deg360"]["Enums"]["assignment_status"];
export type DbPeriodStatus = Database["deg360"]["Enums"]["period_status"];

export type GivenFeedbackSearchParams = {
  gorunum?: string | string[];
  degerlendirme?: string | string[];
  tur?: string | string[];
  durum?: string | string[];
  ara?: string | string[];
  ekip?: string | string[];
};

/** `?ekip=tum`: every team of the shown sprint ("Tüm ekipler"); also the default without a chosen evaluation. */
export const TEAM_PARAM = "ekip";
export const ALL_TEAMS_VALUE = "tum";

export function parseAllTeams(raw: string | string[] | undefined, periodId: string | null): boolean {
  return periodId === null || firstParam(raw) === ALL_TEAMS_VALUE;
}

export type GivenFeedbackParams = {
  periodId: string | null;
  /** Show the tasks of every team in the selected evaluation's sprint. */
  allTeams?: boolean;
  typeFilter: GivenTypeFilter;
  statusFilter: GivenStatusFilter;
  searchQuery: string;
};

export type RawGivenAssignmentRow = {
  id: string;
  raterId: string | null;
  rateeId: string;
  rateeName: string;
  teamName: string | null;
  raterType: string;
  status: DbAssignmentStatus;
  removedAt: string | null;
  periodId: string;
  periodTitle: string;
  sprintId?: number | null;
  sprintName: string | null;
  periodStatus: DbPeriodStatus;
  periodStartsAt: string;
  periodEndsAt: string;
};

export type GivenPeriodOption = {
  id: string;
  title: string;
  sprintName: string | null;
  status: Exclude<DbPeriodStatus, "draft">;
  statusLabel: string;
  startsAt: string;
  endsAt: string;
};

export type GivenTaskActionKind = "start" | "resume" | "view" | "expired";

export type GivenFeedbackTaskItem = {
  id: string;
  rateeName: string;
  rateeInitials: string;
  teamName: string | null;
  raterType: Exclude<RaterType, "self">;
  typeCategory: Exclude<GivenTypeFilter, "all">;
  typeLabel: string;
  status: DbAssignmentStatus;
  statusLabel: string;
  actionKind: GivenTaskActionKind;
  actionLabel: string;
  href: string | null;
};

export type GivenStatusCounts = {
  total: number;
  pending: number;
  draft: number;
  completed: number;
};

export type GivenFeedbackData = {
  periods: GivenPeriodOption[];
  selectedPeriod: GivenPeriodOption | null;
  params: GivenFeedbackParams;
  counts: GivenStatusCounts;
  items: GivenFeedbackTaskItem[];
};

export type LoadGivenFeedbackDeps = {
  authorize: () => Promise<{ ok: true; userId: string } | { ok: false; message: string }>;
  fetchAssignmentsForRater: (userId: string) => Promise<RawGivenAssignmentRow[]>;
  now?: () => Date;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GIVEN_TYPE_LABELS: Record<Exclude<GivenTypeFilter, "all">, string> = {
  teammate: "Akran",
  mentor: "Mentor",
  program_team: "Yürütücü",
};

const TASK_RELATION_LABELS: Record<Exclude<RaterType, "self">, string> = {
  teammate: "Akran",
  mentor: "Mentor",
  member_to_mentor: "Mentor değerlendirmesi",
  program_team: "Yürütücü",
  member_to_program_team: "Yürütücü değerlendirmesi",
};

function firstParam(raw?: string | string[]): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value.trim() : "";
}

export function parseFeedbackHubTab(raw?: string | string[]): FeedbackHubTab {
  return firstParam(raw) === "verilen"
    ? "verilen"
    : "gelen";
}

export function parseGivenFeedbackParams(
  params: GivenFeedbackSearchParams,
): GivenFeedbackParams {
  const rawPeriod = firstParam(params.degerlendirme);
  const periodId = rawPeriod && UUID_PATTERN.test(rawPeriod) ? rawPeriod : null;

  const rawType = firstParam(params.tur);
  const typeFilter: GivenTypeFilter =
    rawType === "teammate" || rawType === "mentor" || rawType === "program_team"
      ? rawType
      : "all";

  const rawStatus = firstParam(params.durum);
  const statusFilter: GivenStatusFilter =
    rawStatus === "pending" || rawStatus === "draft" || rawStatus === "completed"
      ? rawStatus
      : "all";

  return {
    periodId,
    allTeams: parseAllTeams(params.ekip, periodId),
    typeFilter,
    statusFilter,
    searchQuery: firstParam(params.ara),
  };
}

export function buildGivenFeedbackHref(params: Partial<GivenFeedbackParams>): string {
  const qs = new URLSearchParams({ gorunum: "verilen" });
  if (params.periodId) qs.set("degerlendirme", params.periodId);
  if (params.periodId && params.allTeams) qs.set(TEAM_PARAM, ALL_TEAMS_VALUE);
  if (params.typeFilter && params.typeFilter !== "all") qs.set("tur", params.typeFilter);
  if (params.statusFilter && params.statusFilter !== "all") {
    qs.set("durum", params.statusFilter);
  }
  if (params.searchQuery) qs.set("ara", params.searchQuery);
  return `/geri-bildirimler?${qs.toString()}`;
}

function mapTypeCategory(
  raterType: Exclude<RaterType, "self">,
): Exclude<GivenTypeFilter, "all"> {
  if (raterType === "teammate") return "teammate";
  if (raterType === "mentor" || raterType === "member_to_mentor") return "mentor";
  return "program_team";
}

function resolveAction(
  assignmentId: string,
  status: DbAssignmentStatus,
  returnPath: string,
): Pick<GivenFeedbackTaskItem, "actionKind" | "actionLabel" | "href"> {
  if (status === "completed") {
    return {
      actionKind: "view",
      actionLabel: "Gönderdiğimi gör →",
      href: evaluationFormHref(assignmentId, returnPath),
    };
  }
  if (status === "not_completed") {
    return {
      actionKind: "expired",
      actionLabel: "Süresi geçti",
      href: null,
    };
  }
  if (status === "draft") {
    return {
      actionKind: "resume",
      actionLabel: "Devam et →",
      href: evaluationFormHref(assignmentId, returnPath),
    };
  }
  return {
    actionKind: "start",
    actionLabel: "Değerlendir →",
    href: evaluationFormHref(assignmentId, returnPath),
  };
}

function pickDefaultGivenPeriod(
  periods: readonly GivenPeriodOption[],
  requestedId: string | null,
): GivenPeriodOption | null {
  if (periods.length === 0) return null;
  if (requestedId) {
    const match = periods.find(
      (period) => period.id.toLowerCase() === requestedId.toLowerCase(),
    );
    if (match) return match;
  }
  const active = periods.filter((period) => period.status === "active");
  return active[0] ?? periods[0] ?? null;
}

/** The card of "Tüm ekipler": open while one team's evaluation is open, until the last one ends. */
function asWholeSprint(period: GivenPeriodOption, rows: readonly RawGivenAssignmentRow[]): GivenPeriodOption {
  const status = rows.some((row) => row.periodStatus === "active") ? "active" : "closed";
  const last = rows.reduce((a, b) => (Date.parse(b.periodEndsAt) > Date.parse(a.periodEndsAt) ? b : a));
  return {
    ...period,
    title: "Tüm ekipler",
    status,
    statusLabel: PERIOD_STATUS_META[status].label,
    endsAt: last.periodEndsAt,
  };
}

/** Filters and counts non-self evaluations given to others. */
export function buildGivenFeedbackData(
  rows: readonly RawGivenAssignmentRow[],
  currentUserId: string,
  params: GivenFeedbackParams,
  now: Date = new Date(),
): GivenFeedbackData {
  // Defense in depth: only caller's own non-self, non-removed, non-draft rows.
  const eligible = rows.filter((row) => {
    if (row.raterId !== currentUserId) return false;
    if (row.removedAt != null) return false;
    if (row.periodStatus === "draft") return false;
    if (!isRaterType(row.raterType)) return false;
    return row.raterType !== "self";
  });

  const periodsMap = new Map<string, GivenPeriodOption>();
  for (const row of eligible) {
    if (periodsMap.has(row.periodId)) continue;
    const status = row.periodStatus as Exclude<DbPeriodStatus, "draft">;
    periodsMap.set(row.periodId, {
      id: row.periodId,
      title: row.periodTitle.trim() || "Değerlendirme dönemi",
      sprintName: row.sprintName,
      status,
      statusLabel: PERIOD_STATUS_META[status].label,
      startsAt: row.periodStartsAt,
      endsAt: row.periodEndsAt,
    });
  }

  const periods = [...periodsMap.values()].sort(
    (a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt),
  );
  const selectedPeriod = pickDefaultGivenPeriod(periods, params.periodId);

  if (!selectedPeriod) {
    return {
      periods: [],
      selectedPeriod: null,
      params,
      counts: { total: 0, pending: 0, draft: 0, completed: 0 },
      items: [],
    };
  }

  const selectedSprintId = eligible.find((row) => row.periodId === selectedPeriod.id)?.sprintId ?? null;
  const allTeams = params.allTeams === true && selectedSprintId !== null;
  // The form comes back to this list, with the same period, filters and team choice as shown.
  const returnPath = buildGivenFeedbackHref({ ...params, periodId: selectedPeriod.id, allTeams });
  const shownRows = eligible.filter((row) =>
    allTeams ? row.sprintId === selectedSprintId : row.periodId === selectedPeriod.id,
  );
  const inPeriod = shownRows
    .map((row): GivenFeedbackTaskItem => {
      const raterType = row.raterType as Exclude<RaterType, "self">;
      const shownStatus = visibleAssignmentStatus(
        row.status,
        { status: row.periodStatus, endsAt: row.periodEndsAt },
        now,
      );
      const rateeName = row.rateeName.trim() || "Katılımcı";
      const action = resolveAction(row.id, shownStatus, returnPath);
      return {
        id: row.id,
        rateeName,
        rateeInitials: initialsOf(rateeName),
        teamName: row.teamName,
        raterType,
        typeCategory: mapTypeCategory(raterType),
        typeLabel: TASK_RELATION_LABELS[raterType],
        status: shownStatus,
        statusLabel: assignmentStatusLabel(shownStatus),
        ...action,
      };
    });

  const normalizedQuery = params.searchQuery.trim().toLocaleLowerCase("tr");
  const afterTypeAndSearch = inPeriod.filter((item) => {
    if (params.typeFilter !== "all" && item.typeCategory !== params.typeFilter) {
      return false;
    }
    if (
      normalizedQuery &&
      !item.rateeName.toLocaleLowerCase("tr").includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  const counts: GivenStatusCounts = {
    total: afterTypeAndSearch.length,
    pending: afterTypeAndSearch.filter((item) => item.status === "pending").length,
    draft: afterTypeAndSearch.filter((item) => item.status === "draft").length,
    completed: afterTypeAndSearch.filter((item) => item.status === "completed").length,
  };

  const items = afterTypeAndSearch
    .filter((item) => {
      if (params.statusFilter === "all") return true;
      return item.status === params.statusFilter;
    })
    .sort((a, b) => a.rateeName.localeCompare(b.rateeName, "tr"));

  return {
    periods,
    selectedPeriod: allTeams ? asWholeSprint(selectedPeriod, shownRows) : selectedPeriod,
    params: { ...params, allTeams },
    counts,
    items,
  };
}

export async function loadGivenFeedback(
  params: GivenFeedbackParams,
  deps: LoadGivenFeedbackDeps,
): Promise<ActionResult<GivenFeedbackData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const rows = await deps.fetchAssignmentsForRater(auth.userId);
    const now = deps.now?.() ?? new Date();
    return {
      ok: true,
      data: buildGivenFeedbackData(rows, auth.userId, params, now),
    };
  } catch (error) {
    console.error("Failed to load given feedback tasks", error);
    return {
      ok: false,
      message: "Görevler yüklenemedi. Lütfen tekrar dene.",
    };
  }
}
