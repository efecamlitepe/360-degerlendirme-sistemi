import { describe, expect, it, vi } from "vitest";

import {
  loadMyFeedback,
  type LoadMyFeedbackDeps,
  MY_FEEDBACK_MESSAGES,
  parsePeriodParam,
} from "./load-my-feedback";

const PERIOD_1 = "11111111-1111-4111-8111-111111111111";
const PERIOD_2 = "22222222-2222-4222-8222-222222222222";
const OTHER_PERIOD = "99999999-9999-4999-8999-999999999999";

function makeDeps(overrides: Partial<LoadMyFeedbackDeps> = {}): LoadMyFeedbackDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const })),
    recordScopeDenied: vi.fn(async () => {}),
    listFeedbackPeriods: vi.fn(async () => [
      { period_id: PERIOD_1, rater_type: "member_to_mentor" },
      { period_id: PERIOD_2, rater_type: "member_to_mentor" },
    ]),
    listPeriodMeta: vi.fn(async () => [
      { id: PERIOD_1, sprint_id: 1, team_id: 10, published_at: "2026-12-01T10:00:00Z" },
      { id: PERIOD_2, sprint_id: 2, team_id: 10, published_at: "2026-12-10T10:00:00Z" },
    ]),
    listSprints: vi.fn(async () => [
      { id: 1, name: "Sprint 1", starts_on: "2026-11-01" },
      { id: 2, name: "Sprint 2", starts_on: "2026-11-15" },
    ]),
    listTeams: vi.fn(async () => [{ id: 10, name: "Squad Alfa" }]),
    getFeedbackSummary: vi.fn(async () => [{ rater_type: "member_to_mentor", has_feedback: true }]),
    getFeedbackScores: vi.fn(async () => [
      { competency_id: null, avg_score: "4.25" },
      { competency_id: "c2", avg_score: 4.5 },
      { competency_id: "c1", avg_score: null },
    ]),
    getFeedbackComments: vi.fn(async () => [
      { comment_kind: "strength", text_answer: "İkinci gelen ama karışık ilk yorum" },
      { comment_kind: "unspecified", text_answer: "   " },
      { comment_kind: "unspecified", text_answer: "Birinci gelen ama karışık ikinci yorum" },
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

describe("loadMyFeedback", () => {
  it("rol reddinde hiçbir RPC çağırmaz", async () => {
    const deps = makeDeps({
      authorize: vi.fn(async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." })),
    });

    const result = await loadMyFeedback(null, deps);

    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(deps.listFeedbackPeriods).not.toHaveBeenCalled();
    expect(deps.getFeedbackSummary).not.toHaveBeenCalled();
    expect(deps.recordScopeDenied).not.toHaveBeenCalled();
  });

  it("geçersiz uuid dönem parametresinde tek ret kaydı yazar ve veri okumaz", async () => {
    const deps = makeDeps();

    const result = await loadMyFeedback("gecersiz-id", deps);

    expect(result).toEqual({ ok: false, message: MY_FEEDBACK_MESSAGES.forbidden });
    expect(deps.recordScopeDenied).toHaveBeenCalledTimes(1);
    expect(deps.recordScopeDenied).toHaveBeenCalledWith("gecersiz-id");
    expect(deps.listFeedbackPeriods).not.toHaveBeenCalled();
    expect(deps.getFeedbackSummary).not.toHaveBeenCalled();
  });

  it("listede olmayan (başkasının veya yayımsız) dönem istendiğinde tek ret kaydı yazar ve veri okumaz", async () => {
    const deps = makeDeps();

    const result = await loadMyFeedback(OTHER_PERIOD, deps);

    expect(result).toEqual({ ok: false, message: MY_FEEDBACK_MESSAGES.forbidden });
    expect(deps.recordScopeDenied).toHaveBeenCalledTimes(1);
    expect(deps.recordScopeDenied).toHaveBeenCalledWith(OTHER_PERIOD);
    expect(deps.getFeedbackSummary).not.toHaveBeenCalled();
    expect(deps.getFeedbackScores).not.toHaveBeenCalled();
    expect(deps.getFeedbackComments).not.toHaveBeenCalled();
  });

  it("summary boş dönerse kapsam reddi kaydeder", async () => {
    const deps = makeDeps({
      getFeedbackSummary: vi.fn(async () => []),
    });

    const result = await loadMyFeedback(PERIOD_2, deps);

    expect(result).toEqual({ ok: false, message: MY_FEEDBACK_MESSAGES.forbidden });
    expect(deps.recordScopeDenied).toHaveBeenCalledTimes(1);
    expect(deps.recordScopeDenied).toHaveBeenCalledWith(PERIOD_2);
    expect(deps.getFeedbackScores).not.toHaveBeenCalled();
    expect(deps.getFeedbackComments).not.toHaveBeenCalled();
  });

  it("yayımlanmış dönem yoksa boş durum döner", async () => {
    const deps = makeDeps({
      listFeedbackPeriods: vi.fn(async () => []),
    });

    const result = await loadMyFeedback(null, deps);

    expect(result).toEqual({
      ok: true,
      data: {
        periods: [],
        selectedPeriod: null,
        hasFeedback: false,
        overallScore: null,
        competencies: [],
        comments: [],
      },
    });
    expect(deps.recordScopeDenied).not.toHaveBeenCalled();
  });

  it("has_feedback false ise puan ve yorum RPC'lerini çağırmaz", async () => {
    const deps = makeDeps({
      getFeedbackSummary: vi.fn(async () => [{ rater_type: "member_to_program_team", has_feedback: false }]),
    });

    const result = await loadMyFeedback(PERIOD_1, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.hasFeedback).toBe(false);
    expect(result.data.selectedPeriod?.id).toBe(PERIOD_1);
    expect(result.data.competencies).toEqual([]);
    expect(result.data.comments).toEqual([]);
    expect(deps.getFeedbackScores).not.toHaveBeenCalled();
    expect(deps.getFeedbackComments).not.toHaveBeenCalled();
  });

  it("parametre yokken en yeni yayımlanmış dönemi seçer, puansız yetkinliği null bırakır ve yorum sırasını korur", async () => {
    const deps = makeDeps();

    const result = await loadMyFeedback(null, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.periods.map((p) => p.id)).toEqual([PERIOD_2, PERIOD_1]);
    expect(result.data.selectedPeriod).toEqual({ id: PERIOD_2, label: "Sprint 2 · Squad Alfa" });
    expect(result.data.hasFeedback).toBe(true);
    expect(result.data.overallScore).toBe(4.25);
    expect(result.data.competencies).toEqual([
      { competencyId: "c2", name: "Geri bildirim", score: 4.5 },
      { competencyId: "c1", name: "İletişim", score: null },
    ]);
    // Yorum sırası RPC'den geldiği gibi korunur, boşluk satırı atılır.
    expect(result.data.comments).toEqual([
      { text: "İkinci gelen ama karışık ilk yorum", kind: "strength" },
      { text: "Birinci gelen ama karışık ikinci yorum", kind: "unspecified" },
    ]);
  });

  it("RPC satırlarındaki fazladan kimlik ve tarih alanlarını modele taşımaz (AC2, AC3)", async () => {
    const LEAKED_RATER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const LEAKED_EMAIL = "gizli.uye@example.com";
    const LEAKED_NAME = "Gizli Üye";
    const LEAKED_DATE = "2026-12-11T14:22:00Z";

    const deps = makeDeps({
      listFeedbackPeriods: vi.fn(async () => [
        {
          period_id: PERIOD_2,
          rater_type: "member_to_mentor",
          rater_id: LEAKED_RATER_ID,
          user_id: LEAKED_RATER_ID,
          email: LEAKED_EMAIL,
        },
      ]),
      getFeedbackSummary: vi.fn(async () => [
        {
          rater_type: "member_to_mentor",
          has_feedback: true,
          rater_count: 1,
          rater_id: LEAKED_RATER_ID,
        },
      ]),
      getFeedbackScores: vi.fn(async () => [
        {
          competency_id: null,
          avg_score: 4.0,
          rater_id: LEAKED_RATER_ID,
          completed_at: LEAKED_DATE,
        },
        {
          competency_id: "c1",
          avg_score: 4.0,
          user_id: LEAKED_RATER_ID,
          name: LEAKED_NAME,
          email: LEAKED_EMAIL,
        },
      ]),
      getFeedbackComments: vi.fn(async () => [
        {
          comment_kind: "improvement",
          text_answer: "Faydalı yönlendirme",
          rater_id: LEAKED_RATER_ID,
          user_id: LEAKED_RATER_ID,
          email: LEAKED_EMAIL,
          name: LEAKED_NAME,
          created_at: LEAKED_DATE,
          completed_at: LEAKED_DATE,
        },
      ]),
    });

    const result = await loadMyFeedback(PERIOD_2, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const serialized = JSON.stringify(result.data);
    expect(serialized).not.toContain(LEAKED_RATER_ID);
    expect(serialized).not.toContain(LEAKED_EMAIL);
    expect(serialized).not.toContain(LEAKED_NAME);
    expect(serialized).not.toContain(LEAKED_DATE);
    expect(serialized).not.toContain("rater_id");
    expect(serialized).not.toContain("user_id");
    expect(serialized).not.toContain("email");
    expect(serialized).not.toContain("created_at");
    expect(serialized).not.toContain("completed_at");
    expect(serialized).not.toContain("rater_count");
  });

  it("beklenmeyen hatada sunucu günlüğüne yazar ve genel Türkçe hata döner", async () => {
    const logError = vi.fn();
    const deps = makeDeps({
      listFeedbackPeriods: vi.fn(async () => {
        throw new Error("db unreachable");
      }),
      logError,
    });

    const result = await loadMyFeedback(null, deps);

    expect(result).toEqual({ ok: false, message: MY_FEEDBACK_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalledTimes(1);
  });
});

describe("several evaluations of one sprint and squad (Efe, 21 Ara)", () => {
  const siblings = [
    { id: PERIOD_1, sprint_id: 1, team_id: 10, source: "system", round: 1 },
    { id: PERIOD_2, sprint_id: 1, team_id: 10, source: "system", round: 2 },
  ];

  it("adds the round to the label when the sprint and squad has two evaluations", async () => {
    const deps = makeDeps({
      listPeriodMeta: vi.fn(async () => [
        { id: PERIOD_1, sprint_id: 1, team_id: 10, published_at: "2026-12-01T10:00:00Z" },
        { id: PERIOD_2, sprint_id: 1, team_id: 10, published_at: "2026-12-10T10:00:00Z" },
      ]),
      listRoundSiblings: vi.fn(async () => siblings),
    });
    const result = await loadMyFeedback(null, deps);
    if (!result.ok) throw new Error(result.message);
    const labels = new Map(result.data.periods.map((p) => [p.id, p.label]));
    expect(labels.get(PERIOD_1)).toMatch(/ · 1\. değerlendirme$/);
    expect(labels.get(PERIOD_2)).toMatch(/ · 2\. değerlendirme$/);
    expect(deps.listRoundSiblings).toHaveBeenCalledWith([1]);
  });

  it("one evaluation per sprint (the default fixture): no round in the labels", async () => {
    const result = await loadMyFeedback(null, makeDeps({ listRoundSiblings: vi.fn(async () => [siblings[0]]) }));
    if (!result.ok) throw new Error(result.message);
    expect(result.data.periods.every((p) => !p.label.includes("değerlendirme"))).toBe(true);
  });
});
