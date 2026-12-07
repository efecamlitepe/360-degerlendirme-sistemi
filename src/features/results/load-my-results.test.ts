import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import {
  loadMyPeriodResults,
  loadMyResultPeriods,
  type LoadMyPeriodResultsDeps,
  type LoadMyResultPeriodsDeps,
} from "./load-my-results";
import { RESULT_MESSAGES } from "./messages";
import { MyPeriodResultsView } from "./my-period-results-view";
import { MyResultsListView } from "./my-results-list-view";

const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";
const PERIOD_2_ID = "5eed3000-0000-4000-8000-0000000000a2";
const USER_ID = "00000000-0000-4000-8000-000000000010";
const OTHER_USER_ID = "00000000-0000-4000-8000-000000000099";
const PEER_1_ID = "00000000-0000-4000-8000-000000000021";
const PEER_2_ID = "00000000-0000-4000-8000-000000000022";
const MEMBER_ID = "00000000-0000-4000-8000-000000000031";
const MENTOR_1_ID = "00000000-0000-4000-8000-000000000041";
const MENTOR_2_ID = "00000000-0000-4000-8000-000000000042";
const PROGRAM_TEAM_ID = "00000000-0000-4000-8000-000000000051";

function makeDetailDeps(
  overrides: Partial<LoadMyPeriodResultsDeps> = {},
): LoadMyPeriodResultsDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const, userId: USER_ID })),
    getPeriod: vi.fn(async () => ({
      id: PERIOD_ID,
      title: "Sprint 4",
      sprint_id: null,
      team_id: null,
      status: "closed",
      result_status: "published",
      source: "system",
    })),
    listSprints: vi.fn(async () => []),
    listTeams: vi.fn(async () => []),
    listMyParticipantResults: vi.fn(async () => [
      {
        participant_id: USER_ID,
        competency_id: "c1",
        rater_type: "self",
        rater_id: null,
        avg_score: 4,
        rater_count: 1,
        hidden_by_threshold: false,
        level_id: "lvl-high",
      },
      {
        participant_id: USER_ID,
        competency_id: "c1",
        rater_type: "teammate",
        rater_id: null,
        avg_score: "4.33",
        rater_count: 3,
        hidden_by_threshold: false,
        level_id: "lvl-high",
      },
      {
        participant_id: USER_ID,
        competency_id: "c1",
        rater_type: "mentor",
        rater_id: null,
        avg_score: 4,
        rater_count: 2,
        hidden_by_threshold: false,
        level_id: "lvl-high",
      },
      {
        participant_id: USER_ID,
        competency_id: "c1",
        rater_type: "mentor",
        rater_id: MENTOR_1_ID,
        avg_score: 5,
        rater_count: 1,
        hidden_by_threshold: false,
        level_id: "lvl-high",
      },
      {
        participant_id: USER_ID,
        competency_id: "c1",
        rater_type: "mentor",
        rater_id: MENTOR_2_ID,
        avg_score: 3,
        rater_count: 1,
        hidden_by_threshold: false,
        level_id: null,
      },
      {
        participant_id: USER_ID,
        competency_id: "c1",
        rater_type: "program_team",
        rater_id: null,
        avg_score: 4.5,
        rater_count: 1,
        hidden_by_threshold: false,
        level_id: "lvl-high",
      },
      {
        participant_id: USER_ID,
        competency_id: "c1",
        rater_type: "program_team",
        rater_id: PROGRAM_TEAM_ID,
        avg_score: 4.5,
        rater_count: 1,
        hidden_by_threshold: false,
        level_id: "lvl-high",
      },
    ]),
    listMyComments: vi.fn(async () => [
      {
        competency_id: "c1",
        rater_type: "teammate",
        texts: ["Alfa akran yorumu", "Beta akran yorumu", "Zeta akran yorumu"],
        rater_id: null,
      },
      {
        competency_id: "c1",
        rater_type: "mentor",
        texts: ["Birinci mentor yorumu"],
        rater_id: MENTOR_1_ID,
      },
      {
        competency_id: "c1",
        rater_type: "mentor",
        texts: ["İkinci mentor yorumu"],
        rater_id: MENTOR_2_ID,
      },
      {
        competency_id: "c1",
        rater_type: "program_team",
        texts: ["Program yürütücüsü yorumu"],
        rater_id: PROGRAM_TEAM_ID,
      },
    ]),
    listScoreLevels: vi.fn(async () => [{ id: "lvl-high", label: "Güçlü" }]),
    listCompetencies: vi.fn(async () => [{ id: "c1", name: "İletişim" }]),
    listUsers: vi.fn(async () => [
      { id: MENTOR_1_ID, name: "Cem", surname: "Arslan" },
      { id: MENTOR_2_ID, name: "Deniz", surname: "Yıldız" },
      { id: PROGRAM_TEAM_ID, name: "Ece", surname: "Kaya" },
    ]),
    logError: vi.fn(),
    ...overrides,
  };
}

function makeListDeps(
  overrides: Partial<LoadMyResultPeriodsDeps> = {},
): LoadMyResultPeriodsDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const, userId: USER_ID })),
    listMyResultPeriodRows: vi.fn(async () => [
      { period_id: PERIOD_ID, participant_id: USER_ID },
      { period_id: PERIOD_2_ID, participant_id: USER_ID },
      { period_id: "other-period", participant_id: OTHER_USER_ID },
    ]),
    listPublishedPeriods: vi.fn(async () => [
      {
        id: PERIOD_ID,
        title: null,
        sprint_id: 1,
        team_id: 2,
        ends_at: "2026-11-15T20:59:00Z",
        published_at: "2026-11-18T10:00:00Z",
        status: "closed",
        result_status: "published",
      },
      {
        id: PERIOD_2_ID,
        title: "Sprint 5",
        sprint_id: null,
        team_id: null,
        ends_at: "2026-12-01T20:59:00Z",
        published_at: "2026-12-03T10:00:00Z",
        status: "closed",
        result_status: "published",
      },
    ]),
    listSprints: vi.fn(async () => [{ id: 1, name: "Sprint 4" }]),
    listTeams: vi.fn(async () => [{ id: 2, name: "Alfa Ekibi" }]),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("loadMyPeriodResults (US 3.2.2)", () => {
  it("shows peer score as a single stored average per competency when >= 3 raters exist (AC1, AC3, AC4)", async () => {
    const deps = makeDetailDeps({
      listMyParticipantResults: vi.fn(async () => [
        // Accidental per-peer row must never leak or override the stored combined average
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "teammate",
          rater_id: PEER_1_ID,
          avg_score: 1,
          rater_count: 1,
          hidden_by_threshold: false,
        },
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "teammate",
          rater_id: null,
          avg_score: "4.33",
          rater_count: 3,
          hidden_by_threshold: false,
          level_id: "lvl-high",
        },
      ]),
    });

    const res = await loadMyPeriodResults(PERIOD_ID, deps);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const peerCell = res.data.competencies[0].relations.find(
      (r) => r.relation === "teammate",
    )!;
    expect(peerCell).toEqual({
      relation: "teammate",
      status: "scored",
      score: 4.33,
      levelLabel: "Güçlü",
      raterCount: 3,
      raters: [],
    });

    const html = renderToStaticMarkup(
      createElement(MyPeriodResultsView, { data: res.data }),
    );
    expect(html).toContain("4,3");
    expect(html).toContain("Güçlü");
    expect(html).not.toContain(PEER_1_ID);
  });

  it("masks peer score/level/count as 'Yeterli yanıt yok' and hides peer comments when hidden_by_threshold is true (AC2)", async () => {
    const deps = makeDetailDeps({
      listMyParticipantResults: vi.fn(async () => [
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "teammate",
          rater_id: null,
          avg_score: 4.5,
          rater_count: 2,
          hidden_by_threshold: true,
          level_id: "lvl-high",
        },
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "mentor",
          rater_id: null,
          avg_score: 4,
          rater_count: 1,
          hidden_by_threshold: false,
          level_id: "lvl-high",
        },
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "mentor",
          rater_id: MENTOR_1_ID,
          avg_score: 4,
          rater_count: 1,
          hidden_by_threshold: false,
        },
      ]),
      listMyComments: vi.fn(async () => [
        {
          competency_id: "c1",
          rater_type: "teammate",
          texts: ["Tek akranın tahmin edilebilir yorumu"],
          rater_id: null,
        },
        {
          competency_id: "c1",
          rater_type: "mentor",
          texts: ["Mentorun açık yorumu"],
          rater_id: MENTOR_1_ID,
        },
      ]),
    });

    const res = await loadMyPeriodResults(PERIOD_ID, deps);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const competency = res.data.competencies[0];
    const peerCell = competency.relations.find((r) => r.relation === "teammate")!;
    expect(peerCell).toEqual({
      relation: "teammate",
      status: "insufficient_responses",
      score: null,
      levelLabel: null,
      raterCount: null,
      raters: [],
    });

    // Peer comments are completely removed when threshold is not met, while mentor comment stays.
    expect(competency.comments).toEqual([
      { relation: "mentor", raterName: "Cem Arslan", texts: ["Mentorun açık yorumu"] },
    ]);

    const html = renderToStaticMarkup(
      createElement(MyPeriodResultsView, { data: res.data }),
    );
    expect(html).toContain(SYSTEM_MESSAGES.insufficientResponses);
    expect(html).not.toContain("4,5");
    expect(html).not.toContain("Tek akranın tahmin edilebilir yorumu");
    expect(html).toContain("Mentorun açık yorumu");
  });

  it("does not apply the 3-evaluator threshold to self, mentor, or program_team even with 1 evaluator (AC2)", async () => {
    const deps = makeDetailDeps({
      listMyParticipantResults: vi.fn(async () => [
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "self",
          rater_id: null,
          avg_score: 3,
          rater_count: 1,
          hidden_by_threshold: true, // Rogue flag on non-peer must still not hide
        },
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "mentor",
          rater_id: null,
          avg_score: 5,
          rater_count: 1,
          hidden_by_threshold: false,
        },
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "mentor",
          rater_id: MENTOR_1_ID,
          avg_score: 5,
          rater_count: 1,
          hidden_by_threshold: false,
        },
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "program_team",
          rater_id: null,
          avg_score: 4,
          rater_count: 1,
          hidden_by_threshold: false,
        },
        {
          participant_id: USER_ID,
          competency_id: "c1",
          rater_type: "program_team",
          rater_id: PROGRAM_TEAM_ID,
          avg_score: 4,
          rater_count: 1,
          hidden_by_threshold: false,
        },
      ]),
      listMyComments: vi.fn(async () => [
        { competency_id: "c1", rater_type: "self", texts: ["Öz yorum"], rater_id: null },
        {
          competency_id: "c1",
          rater_type: "mentor",
          texts: ["Tek mentor yorumu"],
          rater_id: MENTOR_1_ID,
        },
        {
          competency_id: "c1",
          rater_type: "program_team",
          texts: ["Tek yürütücü yorumu"],
          rater_id: PROGRAM_TEAM_ID,
        },
      ]),
    });

    const res = await loadMyPeriodResults(PERIOD_ID, deps);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const cells = res.data.competencies[0].relations;
    expect(cells.find((c) => c.relation === "self")).toMatchObject({
      status: "scored",
      score: 3,
      raterCount: 1,
    });
    expect(cells.find((c) => c.relation === "mentor")).toMatchObject({
      status: "scored",
      score: 5,
      raterCount: 1,
      raters: [{ raterName: "Cem Arslan", score: 5 }],
    });
    expect(cells.find((c) => c.relation === "program_team")).toMatchObject({
      status: "scored",
      score: 4,
      raterCount: 1,
      raters: [{ raterName: "Ece Kaya", score: 4 }],
    });
    expect(res.data.competencies[0].comments).toHaveLength(3);
  });

  it("never leaks rater_id, timestamps, or member_to_* rows into the client payload (AC3, Bulgu 4)", async () => {
    const deps = makeDetailDeps({
      listMyComments: vi.fn(async () => [
        {
          competency_id: "c1",
          rater_type: "teammate",
          texts: ["Akran 1"],
          rater_id: PEER_1_ID,
        },
        {
          competency_id: "c1",
          rater_type: "teammate",
          texts: ["Akran 2"],
          rater_id: PEER_2_ID,
        },
        {
          competency_id: "c1",
          rater_type: "member_to_mentor",
          texts: ["Mentora yazılan geri bildirim"],
          rater_id: MEMBER_ID,
        },
        {
          competency_id: "c1",
          rater_type: "member_to_program_team",
          texts: ["Program ekibine yazılan geri bildirim"],
          rater_id: MEMBER_ID,
        },
        {
          competency_id: "c1",
          rater_type: "mentor",
          texts: ["Mentor 1"],
          rater_id: MENTOR_1_ID,
        },
      ]),
    });

    const res = await loadMyPeriodResults(PERIOD_ID, deps);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Anonymous and member_to_* IDs are never even looked up in ortak.users
    expect(deps.listUsers).toHaveBeenCalledWith([
      MENTOR_1_ID,
      MENTOR_2_ID,
      PROGRAM_TEAM_ID,
    ]);

    const serialized = JSON.stringify(res.data);
    expect(serialized).not.toContain(PEER_1_ID);
    expect(serialized).not.toContain(PEER_2_ID);
    expect(serialized).not.toContain(MEMBER_ID);
    expect(serialized).not.toContain(MENTOR_1_ID);
    expect(serialized).not.toContain(MENTOR_2_ID);
    expect(serialized).not.toContain(PROGRAM_TEAM_ID);
    expect(serialized).not.toContain("raterId");
    expect(serialized).not.toContain("rater_id");
    expect(serialized).not.toContain("Mentora yazılan geri bildirim");
    expect(serialized).not.toContain("Program ekibine yazılan geri bildirim");
  });

  it("excludes rows belonging to another participant_id (defense in depth)", async () => {
    const deps = makeDetailDeps({
      listMyParticipantResults: vi.fn(async () => [
        {
          participant_id: OTHER_USER_ID,
          competency_id: "c1",
          rater_type: "teammate",
          rater_id: null,
          avg_score: 4.8,
          rater_count: 5,
          hidden_by_threshold: false,
        },
      ]),
      listMyComments: vi.fn(async () => []),
    });

    const res = await loadMyPeriodResults(PERIOD_ID, deps);
    expect(res).toEqual({
      ok: true,
      data: {
        period: { id: PERIOD_ID, title: "Sprint 4" },
        competencies: [],
      },
    });
  });

  it.each(["pending", "approved"] as const)(
    "rejects unpublished periods (result_status = %s) without querying scores or comments",
    async (resultStatus) => {
      const deps = makeDetailDeps({
        getPeriod: vi.fn(async () => ({
          id: PERIOD_ID,
          title: "Sprint 4",
          status: "closed",
          result_status: resultStatus,
        })),
      });

      expect(await loadMyPeriodResults(PERIOD_ID, deps)).toEqual({
        ok: false,
        message: RESULT_MESSAGES.notPublished,
      });
      expect(deps.listMyParticipantResults).not.toHaveBeenCalled();
      expect(deps.listMyComments).not.toHaveBeenCalled();
    },
  );

  it("checks authorization first, validates period UUID, and logs unexpected errors", async () => {
    const denied = makeDetailDeps({
      authorize: vi.fn(async () => ({
        ok: false as const,
        message: AUTH_MESSAGES.notSignedIn,
      })),
    });
    expect(await loadMyPeriodResults(PERIOD_ID, denied)).toEqual({
      ok: false,
      message: AUTH_MESSAGES.notSignedIn,
    });
    expect(denied.getPeriod).not.toHaveBeenCalled();

    const invalidId = makeDetailDeps();
    expect(await loadMyPeriodResults("bad-id", invalidId)).toEqual({
      ok: false,
      message: RESULT_MESSAGES.periodNotFound,
    });

    const boom = new Error("db timeout");
    const failing = makeDetailDeps({
      listMyComments: vi.fn(async () => Promise.reject(boom)),
    });
    expect(await loadMyPeriodResults(PERIOD_ID, failing)).toEqual({
      ok: false,
      message: RESULT_MESSAGES.loadFailed,
    });
    expect(failing.logError).toHaveBeenCalledWith(boom);
  });
});

describe("loadMyResultPeriods (US 3.2.2)", () => {
  it("lists only the signed-in user's published periods sorted newest first with fallback sprint/team title", async () => {
    const deps = makeListDeps();
    const res = await loadMyResultPeriods(deps);

    expect(res).toEqual({
      ok: true,
      data: [
        { id: PERIOD_2_ID, title: "Sprint 5" },
        { id: PERIOD_ID, title: "Sprint 4 – Alfa Ekibi" },
      ],
    });
    expect(deps.listPublishedPeriods).toHaveBeenCalledWith([PERIOD_ID, PERIOD_2_ID]);
  });

  it("renders the empty state message when no published periods exist yet", async () => {
    const deps = makeListDeps({
      listMyResultPeriodRows: vi.fn(async () => []),
    });
    const res = await loadMyResultPeriods(deps);
    expect(res).toEqual({ ok: true, data: [] });
    expect(deps.listPublishedPeriods).not.toHaveBeenCalled();

    const html = renderToStaticMarkup(
      createElement(MyResultsListView, { periods: [] }),
    );
    expect(html).toContain(SYSTEM_MESSAGES.resultsVisibleWhenPublished);
  });
});
