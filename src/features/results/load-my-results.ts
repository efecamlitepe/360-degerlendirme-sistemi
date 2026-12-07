// Pure business rules for a signed-in participant's published results ("Sonuçlarım", US 3.2.2).
// Everything touching Supabase is injected via `deps`; real wiring lives in my-results-data.ts.
// Reuses rater-identity.ts (US 3.2.1) and result-rows.ts without redefining shared constants.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { RATER_TYPES } from "@/lib/rater-types";

import { RELATIONS, type Relation } from "./calculate-results";
import { RESULT_MESSAGES } from "./messages";
import { isParticipantRelation } from "./period-scores";
import {
  isIdentifiedRaterType,
  shuffleComments,
  stripAnonymousRaterId,
} from "./rater-identity";
import { ANONYMOUS_RELATIONS, MIN_ANONYMOUS_RATER_COUNT } from "./result-rows";

export type MyResultsAuthorization =
  | { ok: true; userId: string }
  | { ok: false; message: string };

export type MyResultPeriodListItem = {
  id: string;
  title: string;
};

export type MyRelationStatus = "scored" | "no_evaluation" | "insufficient_responses";

export type MyNamedRaterScore = {
  raterName: string;
  score: number | null;
};

export type MyRelationCell = {
  relation: Relation;
  status: MyRelationStatus;
  /** Stored average from `deg360.participant_results` (AC1, AC4); null unless `status === "scored"`. */
  score: number | null;
  levelLabel: string | null;
  raterCount: number | null;
  /** Individual named scores only for `mentor` and `program_team`; always empty for `teammate` and `self` (AC1, AC3). */
  raters: MyNamedRaterScore[];
};

export type MyCommentGroup = {
  relation: Relation;
  /** Populated only for `mentor` and `program_team`; always null for `teammate` and `self`. */
  raterName: string | null;
  texts: string[];
};

export type MyCompetencyResultView = {
  id: string;
  name: string;
  relations: MyRelationCell[];
  comments: MyCommentGroup[];
};

export type MyPeriodResultView = {
  period: {
    id: string;
    title: string;
  };
  competencies: MyCompetencyResultView[];
};

export interface LoadMyResultPeriodsDeps {
  authorize(): Promise<MyResultsAuthorization>;
  /** `deg360.participant_results` rows (`period_id`, `participant_id`) for the signed-in user. */
  listMyResultPeriodRows(userId: string): Promise<unknown>;
  /** `deg360.periods` rows for `periodIds` where `result_status = 'published'`. */
  listPublishedPeriods(periodIds: string[]): Promise<unknown>;
  listSprints(ids: number[]): Promise<unknown>;
  listTeams(ids: number[]): Promise<unknown>;
  logError?(error: unknown): void;
}

export interface LoadMyPeriodResultsDeps {
  authorize(): Promise<MyResultsAuthorization>;
  getPeriod(periodId: string): Promise<unknown>;
  listSprints(ids: number[]): Promise<unknown>;
  listTeams(ids: number[]): Promise<unknown>;
  /** `deg360.participant_results` rows for `(periodId, userId)`. */
  listMyParticipantResults(periodId: string, userId: string): Promise<unknown>;
  /** `deg360.get_my_comments` rows for `periodId`. */
  listMyComments(periodId: string): Promise<unknown>;
  /** `deg360.score_levels` rows for `periodId`. */
  listScoreLevels(periodId: string): Promise<unknown>;
  listCompetencies(ids: string[]): Promise<unknown>;
  /** Looks up `id, name, surname` from `ortak.users` (called only for `mentor` and `program_team`). */
  listUsers(ids: string[]): Promise<unknown>;
  logError?(error: unknown): void;
}

const UNKNOWN_NAME = "Adı bilinmeyen kişi";
const DEFAULT_PERIOD_TITLE = "Değerlendirme dönemi";

const periodIdSchema = z.guid();
const raterTypeSchema = z.enum(RATER_TYPES);

const myPeriodIdRowsSchema = z.array(
  z.object({
    period_id: z.string(),
    participant_id: z.string(),
  }),
);

const publishedPeriodRowsSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string().nullable(),
    sprint_id: z.number().nullable(),
    team_id: z.number().nullable(),
    ends_at: z.string(),
    published_at: z.string().nullish(),
    status: z.enum(["draft", "active", "closed"]),
    result_status: z.enum(["pending", "approved", "published"]),
  }),
);

const periodDetailSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  sprint_id: z.number().nullish(),
  team_id: z.number().nullish(),
  status: z.enum(["draft", "active", "closed"]),
  result_status: z.enum(["pending", "approved", "published"]),
  source: z
    .enum(["system", "baseline_inventory", "peer_import", "end_inventory"])
    .optional(),
});

const namedIdRowsSchema = z.array(
  z.object({
    id: z.number(),
    name: z.string(),
  }),
);

const resultRowsSchema = z.array(
  z.object({
    participant_id: z.string(),
    competency_id: z.string().nullable(),
    rater_type: raterTypeSchema.nullable(),
    rater_id: z.string().nullish(),
    avg_score: z.coerce.number().nullable(),
    rater_count: z.number(),
    hidden_by_threshold: z.boolean().optional().default(false),
    level_id: z.string().nullish(),
  }),
);

const commentRowsSchema = z.array(
  z.object({
    competency_id: z.string(),
    rater_type: raterTypeSchema,
    texts: z.array(z.string()),
    // `get_my_comments` returns null for anonymous types and `self`, even though
    // generated Supabase types declare `rater_id: string`.
    rater_id: z.string().nullish(),
  }),
);

const scoreLevelRowsSchema = z.array(
  z.object({
    id: z.string(),
    label: z.string(),
  }),
);

const competencyRowsSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
  }),
);

const userRowsSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    surname: z.string(),
  }),
);

function formatPeriodTitle(
  title: string | null,
  sprintName: string | undefined,
  teamName: string | undefined,
): string {
  const explicit = title?.trim();
  if (explicit) return explicit;

  const parts = [sprintName?.trim(), teamName?.trim()].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(" – ") : DEFAULT_PERIOD_TITLE;
}

function formatUserName(user: { name: string; surname: string } | undefined): string {
  if (!user) return UNKNOWN_NAME;
  const fullName = `${user.name} ${user.surname}`.trim();
  return fullName || UNKNOWN_NAME;
}

export async function loadMyResultPeriods(
  deps: LoadMyResultPeriodsDeps,
): Promise<ActionResult<MyResultPeriodListItem[]>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const myRows = myPeriodIdRowsSchema
      .parse(await deps.listMyResultPeriodRows(auth.userId))
      .filter((row) => row.participant_id === auth.userId);

    const periodIds = [...new Set(myRows.map((row) => row.period_id))];
    if (periodIds.length === 0) {
      return { ok: true, data: [] };
    }

    const publishedPeriods = publishedPeriodRowsSchema
      .parse(await deps.listPublishedPeriods(periodIds))
      .filter((period) => period.result_status === "published");

    if (publishedPeriods.length === 0) {
      return { ok: true, data: [] };
    }

    const sprintIds = [
      ...new Set(
        publishedPeriods.flatMap((p) => (p.sprint_id !== null ? [p.sprint_id] : [])),
      ),
    ];
    const teamIds = [
      ...new Set(
        publishedPeriods.flatMap((p) => (p.team_id !== null ? [p.team_id] : [])),
      ),
    ];

    const [rawSprints, rawTeams] = await Promise.all([
      sprintIds.length > 0 ? deps.listSprints(sprintIds) : [],
      teamIds.length > 0 ? deps.listTeams(teamIds) : [],
    ]);

    const sprintNames = new Map(
      namedIdRowsSchema.parse(rawSprints).map((s) => [s.id, s.name]),
    );
    const teamNames = new Map(
      namedIdRowsSchema.parse(rawTeams).map((t) => [t.id, t.name]),
    );

    const items: MyResultPeriodListItem[] = publishedPeriods
      .toSorted((a, b) =>
        (b.published_at ?? b.ends_at).localeCompare(a.published_at ?? a.ends_at),
      )
      .map((period) => ({
        id: period.id,
        title: formatPeriodTitle(
          period.title,
          period.sprint_id !== null ? sprintNames.get(period.sprint_id) : undefined,
          period.team_id !== null ? teamNames.get(period.team_id) : undefined,
        ),
      }));

    return { ok: true, data: items };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: RESULT_MESSAGES.loadFailed };
  }
}

export async function loadMyPeriodResults(
  periodId: unknown,
  deps: LoadMyPeriodResultsDeps,
): Promise<ActionResult<MyPeriodResultView>> {
  try {
    // 1. Session and role check first (ADR-0005, ADR-0013).
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. Validate period ID before touching the database.
    const parsedId = periodIdSchema.safeParse(periodId);
    if (!parsedId.success) {
      return { ok: false, message: RESULT_MESSAGES.periodNotFound };
    }

    // 3. Period must exist and have published results.
    const rawPeriod = await deps.getPeriod(parsedId.data);
    if (rawPeriod === null) {
      return { ok: false, message: RESULT_MESSAGES.periodNotFound };
    }
    const period = periodDetailSchema.parse(rawPeriod);
    if (period.result_status !== "published") {
      return { ok: false, message: RESULT_MESSAGES.notPublished };
    }

    // 4. Load the signed-in user's own stored results, comments, levels, and sprint/team labels.
    const sprintIds = period.sprint_id != null ? [period.sprint_id] : [];
    const teamIds = period.team_id != null ? [period.team_id] : [];

    const [rawResultRows, rawCommentRows, rawScoreLevels, rawSprints, rawTeams] =
      await Promise.all([
        deps.listMyParticipantResults(period.id, auth.userId),
        deps.listMyComments(period.id),
        deps.listScoreLevels(period.id),
        sprintIds.length > 0 ? deps.listSprints(sprintIds) : [],
        teamIds.length > 0 ? deps.listTeams(teamIds) : [],
      ]);

    // Defense in depth: strictly keep only the signed-in participant's rows and the 4 participant relations.
    // `member_to_*` evaluations are excluded from both scores and comments so neither appears inconsistently.
    const ownResults = resultRowsSchema
      .parse(rawResultRows)
      .filter(
        (row) =>
          row.participant_id === auth.userId &&
          row.rater_type !== null &&
          isParticipantRelation(row.rater_type),
      );

    const ownComments = commentRowsSchema
      .parse(rawCommentRows)
      .filter((row) => isParticipantRelation(row.rater_type));

    const scoreLevels = scoreLevelRowsSchema.parse(rawScoreLevels);
    const sprintNames = new Map(
      namedIdRowsSchema.parse(rawSprints).map((s) => [s.id, s.name]),
    );
    const teamNames = new Map(
      namedIdRowsSchema.parse(rawTeams).map((t) => [t.id, t.name]),
    );

    const competencyIds = [
      ...new Set([
        ...ownResults.flatMap((row) => (row.competency_id ? [row.competency_id] : [])),
        ...ownComments.map((row) => row.competency_id),
      ]),
    ];

    // Collect evaluator user IDs strictly for `mentor` and `program_team` (AC2, AC3).
    const identifiedRaterIds = [
      ...new Set([
        ...ownResults.flatMap((row) => {
          const safeId = stripAnonymousRaterId(row.rater_type, row.rater_id);
          return safeId ? [safeId] : [];
        }),
        ...ownComments.flatMap((row) => {
          const safeId = stripAnonymousRaterId(row.rater_type, row.rater_id);
          return safeId ? [safeId] : [];
        }),
      ]),
    ];

    const [rawCompetencies, rawUsers] = await Promise.all([
      competencyIds.length > 0 ? deps.listCompetencies(competencyIds) : [],
      identifiedRaterIds.length > 0 ? deps.listUsers(identifiedRaterIds) : [],
    ]);

    const competencyNames = new Map(
      competencyRowsSchema.parse(rawCompetencies).map((c) => [c.id, c.name]),
    );
    const levelLabels = new Map(scoreLevels.map((l) => [l.id, l.label]));
    const usersById = new Map(
      userRowsSchema
        .parse(rawUsers)
        .map((u) => [u.id, { name: u.name, surname: u.surname }]),
    );
    const nameOf = (userId: string) => formatUserName(usersById.get(userId));

    const competencies: MyCompetencyResultView[] = competencyIds
      .map((competencyId): MyCompetencyResultView => {
        const competencyResults = ownResults.filter(
          (row) => row.competency_id === competencyId,
        );

        // Group raw comments by `(relation, safeRaterId)` before building cells so an
        // open-ended-only competency with < 3 peer comments is also treated as below threshold.
        const commentBuckets = new Map<
          string,
          { relation: Relation; safeRaterId: string | null; rawTexts: string[] }
        >();

        for (const row of ownComments) {
          if (row.competency_id !== competencyId) continue;
          if (!isParticipantRelation(row.rater_type)) continue;
          const safeRaterId = stripAnonymousRaterId(row.rater_type, row.rater_id);
          const key = `${row.rater_type}\u0000${safeRaterId ?? ""}`;
          const existing = commentBuckets.get(key) ?? {
            relation: row.rater_type,
            safeRaterId,
            rawTexts: [],
          };
          existing.rawTexts.push(...row.texts);
          commentBuckets.set(key, existing);
        }

        const peerCommentCount =
          commentBuckets
            .get("teammate\u0000")
            ?.rawTexts.filter((t) => t.trim().length > 0).length ?? 0;

        const relations: MyRelationCell[] = RELATIONS.map((relation): MyRelationCell => {
          const combined = competencyResults.find(
            (row) => row.rater_type === relation && !row.rater_id?.trim(),
          );

          // AC2: Threshold (< 3 evaluators) applies ONLY to `ANONYMOUS_RELATIONS` (`teammate`).
          // Never hides `self`, `mentor`, or `program_team`.
          const belowThreshold =
            ANONYMOUS_RELATIONS.has(relation) &&
            (combined?.hidden_by_threshold === true ||
              (combined?.avg_score != null &&
                combined.rater_count < MIN_ANONYMOUS_RATER_COUNT) ||
              (peerCommentCount > 0 &&
                (combined?.rater_count ?? 0) < MIN_ANONYMOUS_RATER_COUNT &&
                peerCommentCount < MIN_ANONYMOUS_RATER_COUNT));

          if (belowThreshold) {
            return {
              relation,
              status: "insufficient_responses",
              score: null,
              levelLabel: null,
              raterCount: null,
              raters: [],
            };
          }

          if (!combined || combined.avg_score === null) {
            return {
              relation,
              status: "no_evaluation",
              score: null,
              levelLabel: null,
              raterCount: null,
              raters: [],
            };
          }

          const raters: MyNamedRaterScore[] = isIdentifiedRaterType(relation)
            ? competencyResults
                .flatMap((row) => {
                  if (row.rater_type !== relation) return [];
                  const safeRaterId = stripAnonymousRaterId(relation, row.rater_id);
                  if (!safeRaterId) return [];
                  return [{ raterName: nameOf(safeRaterId), score: row.avg_score }];
                })
                .toSorted((a, b) => a.raterName.localeCompare(b.raterName, "tr"))
            : [];

          return {
            relation,
            status: "scored",
            // AC4: Use the exact stored average from `deg360.participant_results` without recalculation.
            score: combined.avg_score,
            levelLabel: combined.level_id
              ? (levelLabels.get(combined.level_id) ?? null)
              : null,
            raterCount: combined.rater_count,
            raters,
          };
        });

        const peerCell = relations.find((r) => r.relation === "teammate")!;
        const combinedPeer = competencyResults.find(
          (row) => row.rater_type === "teammate" && !row.rater_id?.trim(),
        );
        // AC2 + Review Finding 1: Hide `teammate` comments whenever the competency's peer result
        // is below the 3-evaluator threshold.
        const hidePeerComments =
          peerCell.status === "insufficient_responses" ||
          (combinedPeer !== undefined &&
            combinedPeer.rater_count < MIN_ANONYMOUS_RATER_COUNT);

        const comments: MyCommentGroup[] = [...commentBuckets.values()]
          .flatMap((bucket): MyCommentGroup[] => {
            if (ANONYMOUS_RELATIONS.has(bucket.relation) && hidePeerComments) {
              return [];
            }

            const seed = [
              period.id,
              auth.userId,
              competencyId,
              bucket.relation,
              bucket.safeRaterId ?? "",
            ].join("\u0000");
            const shuffled = shuffleComments(bucket.rawTexts, seed);
            if (shuffled.length === 0) return [];

            return [
              {
                relation: bucket.relation,
                raterName: bucket.safeRaterId ? nameOf(bucket.safeRaterId) : null,
                texts: shuffled,
              },
            ];
          })
          .toSorted(
            (a, b) =>
              RELATIONS.indexOf(a.relation) - RELATIONS.indexOf(b.relation) ||
              (a.raterName ?? "").localeCompare(b.raterName ?? "", "tr"),
          );

        return {
          id: competencyId,
          name: competencyNames.get(competencyId) ?? "Adı bilinmeyen yetkinlik",
          relations,
          comments,
        };
      })
      .toSorted((a, b) => a.name.localeCompare(b.name, "tr"));

    return {
      ok: true,
      data: {
        period: {
          id: period.id,
          title: formatPeriodTitle(
            period.title,
            period.sprint_id != null ? sprintNames.get(period.sprint_id) : undefined,
            period.team_id != null ? teamNames.get(period.team_id) : undefined,
          ),
        },
        competencies,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: RESULT_MESSAGES.loadFailed };
  }
}
