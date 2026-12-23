import { describe, expect, it, vi } from "vitest";

import {
  loadMentorTeamResults,
  type LoadMentorTeamResultsDeps,
  MENTOR_TEAM_RESULTS_MESSAGES,
  parsePeriodParam,
} from "./load-mentor-team-results";

const PERIOD_1 = "11111111-1111-4111-8111-111111111111";
const PERIOD_2 = "22222222-2222-4222-8222-222222222222";
const OTHER_PERIOD = "99999999-9999-4999-8999-999999999999";

function makeDeps(overrides: Partial<LoadMentorTeamResultsDeps> = {}): LoadMentorTeamResultsDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const })),
    recordScopeDenied: vi.fn(async () => {}),
    listMentorTeamPeriods: vi.fn(async () => [
      { period_id: PERIOD_1, sprint_id: 1, team_id: 10, published_at: "2026-12-01T10:00:00Z" },
      { period_id: PERIOD_2, sprint_id: 2, team_id: 10, published_at: "2026-12-10T10:00:00Z" },
    ]),
    listSprints: vi.fn(async () => [
      { id: 1, name: "Sprint 1", starts_on: "2026-11-01" },
      { id: 2, name: "Sprint 2", starts_on: "2026-11-15" },
    ]),
    listTeams: vi.fn(async () => [{ id: 10, name: "Squad Alfa" }]),
    getMentorTeamScores: vi.fn(async () => [
      { competency_id: null, rater_type: null, score: "4.15", participant_count: 5 },
      { competency_id: null, rater_type: "self", score: 4.3, participant_count: 5 },
      { competency_id: null, rater_type: "teammate", score: 3.9, participant_count: 4 },
      { competency_id: null, rater_type: "mentor", score: 4.2, participant_count: 5 },
      { competency_id: "c2", rater_type: null, score: 4.4, participant_count: 5 },
      { competency_id: "c2", rater_type: "self", score: 4.5, participant_count: 5 },
      { competency_id: "c2", rater_type: "teammate", score: 4.1, participant_count: 4 },
      { competency_id: "c2", rater_type: "mentor", score: 4.6, participant_count: 5 },
      { competency_id: "c1", rater_type: null, score: null, participant_count: 0 },
      { competency_id: "c1", rater_type: "teammate", score: null, participant_count: 0 },
    ]),
    listCompetencies: vi.fn(async () => [
      { id: "c1", name: "İletişim" },
      { id: "c2", name: "Geri bildirim" },
    ]),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("parsePeriodParam", () => {
  it("returns trimmed string or null", () => {
    expect(parsePeriodParam(undefined)).toBeNull();
    expect(parsePeriodParam("")).toBeNull();
    expect(parsePeriodParam("   ")).toBeNull();
    expect(parsePeriodParam([PERIOD_1])).toBeNull();
    expect(parsePeriodParam(` ${PERIOD_1} `)).toBe(PERIOD_1);
  });
});

describe("loadMentorTeamResults", () => {
  it("rol reddinde hiçbir RPC çağırmaz", async () => {
    const deps = makeDeps({
      authorize: vi.fn(async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." })),
    });

    const result = await loadMentorTeamResults(null, deps);

    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(deps.listMentorTeamPeriods).not.toHaveBeenCalled();
    expect(deps.getMentorTeamScores).not.toHaveBeenCalled();
    expect(deps.recordScopeDenied).not.toHaveBeenCalled();
  });

  it("geçersiz uuid dönem parametresinde tek ret kaydı yazar ve veri okumaz", async () => {
    const deps = makeDeps();

    const result = await loadMentorTeamResults("gecersiz-id", deps);

    expect(result).toEqual({ ok: false, message: MENTOR_TEAM_RESULTS_MESSAGES.forbidden });
    expect(deps.recordScopeDenied).toHaveBeenCalledTimes(1);
    expect(deps.recordScopeDenied).toHaveBeenCalledWith("gecersiz-id");
    expect(deps.listMentorTeamPeriods).not.toHaveBeenCalled();
    expect(deps.getMentorTeamScores).not.toHaveBeenCalled();
  });

  it("listede olmayan (başka ekibin veya yayımsız) dönem istendiğinde tek ret kaydı yazar ve puan okumaz", async () => {
    const deps = makeDeps();

    const result = await loadMentorTeamResults(OTHER_PERIOD, deps);

    expect(result).toEqual({ ok: false, message: MENTOR_TEAM_RESULTS_MESSAGES.forbidden });
    expect(deps.recordScopeDenied).toHaveBeenCalledTimes(1);
    expect(deps.recordScopeDenied).toHaveBeenCalledWith(OTHER_PERIOD);
    expect(deps.getMentorTeamScores).not.toHaveBeenCalled();
  });

  it("yayımlanmış dönem yoksa boş durum döner", async () => {
    const deps = makeDeps({
      listMentorTeamPeriods: vi.fn(async () => []),
    });

    const result = await loadMentorTeamResults(null, deps);

    expect(result).toEqual({
      ok: true,
      data: {
        periods: [],
        selectedPeriod: null,
        view: null,
      },
    });
    expect(deps.recordScopeDenied).not.toHaveBeenCalled();
    expect(deps.getMentorTeamScores).not.toHaveBeenCalled();
  });

  it("parametre yokken en yeni yayımlanmış dönemi seçer ve null puanları sıfıra çevirmeden korur", async () => {
    const deps = makeDeps();

    const result = await loadMentorTeamResults(null, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.periods.map((p) => p.id)).toEqual([PERIOD_2, PERIOD_1]);
    expect(result.data.selectedPeriod).toMatchObject({ id: PERIOD_2, label: "Sprint 2 · Squad Alfa", teamName: "Squad Alfa" });
    expect(result.data.view?.overall).toEqual({ score: 4.15, participantCount: 5 });
    expect(result.data.view?.byType).toEqual({
      self: { score: 4.3, participantCount: 5 },
      teammate: { score: 3.9, participantCount: 4 },
      mentor: { score: 4.2, participantCount: 5 },
    });
    expect(result.data.view?.competencies).toEqual([
      {
        id: "c2",
        name: "Geri bildirim",
        score: { score: 4.4, participantCount: 5 },
        self: { score: 4.5, participantCount: 5 },
        teammate: { score: 4.1, participantCount: 4 },
        mentor: { score: 4.6, participantCount: 5 },
      },
      {
        id: "c1",
        name: "İletişim",
        score: { score: null, participantCount: 0 },
        self: { score: null, participantCount: 0 },
        teammate: { score: null, participantCount: 0 },
        mentor: { score: null, participantCount: 0 },
      },
    ]);
  });

  it("beklenmeyen hatada sunucu günlüğüne yazar ve genel Türkçe hata döner", async () => {
    const logError = vi.fn();
    const deps = makeDeps({
      listMentorTeamPeriods: vi.fn(async () => {
        throw new Error("db unreachable");
      }),
      logError,
    });

    const result = await loadMentorTeamResults(null, deps);

    expect(result).toEqual({ ok: false, message: MENTOR_TEAM_RESULTS_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalledTimes(1);
  });
});

describe("loadMentorTeamResults — üye satırları (US 7.3.1)", () => {
  const MEMBER = "33333333-3333-4333-8333-333333333333";
  const memberDeps = (overrides: Partial<LoadMentorTeamResultsDeps> = {}) =>
    makeDeps({
      listMentorMembers: vi.fn(async () => [
        { participant_id: MEMBER, period_id: PERIOD_2 },
        { participant_id: "44444444-4444-4444-8444-444444444444", period_id: PERIOD_1 },
      ]),
      getMemberScores: vi.fn(async () => [
        { evaluation_type: null, score: "3.9", hidden: false },
        { evaluation_type: "teammate", score: 3.8, hidden: false },
      ]),
      getMemberResults: vi.fn(async () => [
        { competency_id: "c3", rater_type: "teammate", avg_score: 3.8, rater_count: 3, hidden_by_threshold: false },
      ]),
      listUsers: vi.fn(async () => [{ id: MEMBER, name: "Ada", surname: "Yıldız" }]),
      listCompetencies: vi.fn(async (ids: string[]) =>
        [
          { id: "c1", name: "İletişim" },
          { id: "c2", name: "Geri bildirim" },
          { id: "c3", name: "Sahiplik" },
        ].filter((c) => ids.includes(c.id)),
      ),
      ...overrides,
    });

  it("reads only the selected period's members and names them", async () => {
    const deps = memberDeps();
    const result = await loadMentorTeamResults(null, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.members?.map((m) => m.name)).toEqual(["Ada Yıldız"]);
    expect(result.data.members?.[0]).toMatchObject({ overall: 3.9, competencies: [{ name: "Sahiplik" }] });
    expect(deps.getMemberScores).toHaveBeenCalledWith(MEMBER, PERIOD_2);
    expect(deps.getMemberScores).toHaveBeenCalledTimes(1);
  });

  it("reads the period weights once and passes them to every member (REV23)", async () => {
    const getPeriodWeights = vi.fn(async () => [
      { evaluation_type: "teammate", weight: "50" },
      { evaluation_type: "mentor", weight: 50 },
    ]);
    const deps = memberDeps({ getPeriodWeights });
    const result = await loadMentorTeamResults(null, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(getPeriodWeights).toHaveBeenCalledWith(PERIOD_2);
    expect(getPeriodWeights).toHaveBeenCalledTimes(1);
    expect(result.data.members?.[0].weightBreakdown?.rows[0]).toMatchObject({ type: "teammate", weight: 50 });
  });

  it("keeps the members when the weights fail (breakdown null, error logged)", async () => {
    const deps = memberDeps({ getPeriodWeights: vi.fn(async () => Promise.reject(new Error("izin yok"))) });
    const result = await loadMentorTeamResults(null, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.members?.[0]).toMatchObject({ name: "Ada Yıldız", weightBreakdown: null });
    expect(deps.logError).toHaveBeenCalled();
  });

  it("keeps the team page when the member reads fail (members null, error logged)", async () => {
    const deps = memberDeps({ listMentorMembers: vi.fn(async () => Promise.reject(new Error("rpc yok"))) });
    const result = await loadMentorTeamResults(null, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.members).toBeNull();
    expect(result.data.view).not.toBeNull();
    expect(deps.logError).toHaveBeenCalled();
  });
});

describe("several evaluations of one sprint and squad (Efe, 21 Ara)", () => {
  const siblings = [
    { id: PERIOD_1, sprint_id: 1, team_id: 10, source: "system", round: 1 },
    { id: PERIOD_2, sprint_id: 1, team_id: 10, source: "system", round: 2 },
  ];

  it("adds the round to the label when the sprint and squad has two evaluations", async () => {
    const deps = makeDeps({
      listMentorTeamPeriods: vi.fn(async () => [
        { period_id: PERIOD_1, sprint_id: 1, team_id: 10, published_at: "2026-12-01T10:00:00Z" },
        { period_id: PERIOD_2, sprint_id: 1, team_id: 10, published_at: "2026-12-10T10:00:00Z" },
      ]),
      listRoundSiblings: vi.fn(async () => siblings),
    });
    const result = await loadMentorTeamResults(null, deps);
    if (!result.ok) throw new Error(result.message);
    const labels = new Map(result.data.periods.map((p) => [p.id, p.label]));
    expect(labels.get(PERIOD_1)).toMatch(/ · 1\. değerlendirme$/);
    expect(labels.get(PERIOD_2)).toMatch(/ · 2\. değerlendirme$/);
    expect(deps.listRoundSiblings).toHaveBeenCalledWith([1]);
  });

  it("one evaluation per sprint (the default fixture): no round in the labels", async () => {
    const result = await loadMentorTeamResults(null, makeDeps({ listRoundSiblings: vi.fn(async () => [siblings[0]]) }));
    if (!result.ok) throw new Error(result.message);
    expect(result.data.periods.every((p) => !p.label.includes("değerlendirme"))).toBe(true);
  });
});
