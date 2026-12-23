import { describe, expect, it, vi } from "vitest";

import {
  createCompetency,
  deleteCompetency,
  setCompetencyActive,
  deriveCompetencyCodes,
  filterCompetencies,
  loadCompetencyDetail,
  loadCompetencyList,
  updateCompetency,
  type CompetencyRow,
  type DeleteCompetencyDeps,
} from "./competencies";
import { COMPETENCY_MESSAGES, DEFAULT_COMPETENCY_FILTER, usedInQuestionsText } from "./schemas";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

const rows: CompetencyRow[] = [
  { id: C, name: "Takım İçi İş Birliği", type: "common", description: null, isActive: false, createdAt: "2026-12-19T01:00:00Z" },
  { id: B, name: "Teknik Derinlik", type: "domain_specific", description: "Kod", isActive: true, createdAt: "2026-12-18T15:00:00Z" },
  { id: A, name: "İletişim", type: "common", description: "Açık iletişim", isActive: true, createdAt: "2026-12-18T15:00:00Z" },
];

const allowed = async () => ({ ok: true as const, userId: "u1" });
const denied = async () => ({ ok: false as const, message: "Yetkin yok." });

describe("deriveCompetencyCodes", () => {
  it("numbers by created_at, then name (Turkish), two digits", () => {
    const codes = deriveCompetencyCodes(rows);
    expect(codes.get(A)).toBe("YT-01");
    expect(codes.get(B)).toBe("YT-02");
    expect(codes.get(C)).toBe("YT-03");
  });
});

describe("filterCompetencies", () => {
  const items = [
    { name: "İletişim", code: "YT-01", isActive: true },
    { name: "Teknik Derinlik", code: "YT-02", isActive: true },
    { name: "Eski", code: "YT-03", isActive: false },
  ];

  it("shows active ones by default; passive and all on request", () => {
    expect(filterCompetencies(items, DEFAULT_COMPETENCY_FILTER).map((i) => i.code)).toEqual(["YT-01", "YT-02"]);
    expect(filterCompetencies(items, { query: "", status: "inactive" }).map((i) => i.code)).toEqual(["YT-03"]);
    expect(filterCompetencies(items, { query: "", status: "all" })).toHaveLength(3);
  });

  it("matches name or code, Turkish case-insensitive", () => {
    expect(filterCompetencies(items, { query: "İLETİ", status: "all" }).map((i) => i.code)).toEqual(["YT-01"]);
    expect(filterCompetencies(items, { query: "yt-02", status: "all" }).map((i) => i.code)).toEqual(["YT-02"]);
  });
});

describe("loadCompetencyList", () => {
  it("checks access before reading anything", async () => {
    const listCompetencies = vi.fn(async () => rows);
    const result = await loadCompetencyList(DEFAULT_COMPETENCY_FILTER, {
      authorize: denied,
      canCreate: async () => true,
      listCompetencies,
      listLinks: async () => [],
    });
    expect(result).toEqual({ ok: false, message: "Yetkin yok." });
    expect(listCompetencies).not.toHaveBeenCalled();
  });

  it("counts not-archived questions, bank questions, period/result usage and the active total", async () => {
    const result = await loadCompetencyList(
      { query: "", status: "all" },
      {
        authorize: allowed,
        canCreate: async () => false,
        canDelete: async () => true,
        listCompetencies: async () => rows,
        listLinks: async () => [
          { competencyId: A, kind: "bank_question" },
          { competencyId: A, kind: "bank_question" },
          { competencyId: B, kind: "bank_question" },
          { competencyId: C, kind: "archived_bank_question" },
          { competencyId: C, kind: "period_question" },
          { competencyId: C, kind: "result" },
          { competencyId: B, kind: "result" },
        ],
        canDeleteQuestions: async () => true,
      },
    );
    expect(
      result.ok &&
        result.data.items.map((i) => [i.code, i.name, i.questionCount, i.bankQuestionCount, i.periodUsageCount]),
    ).toEqual([
      ["YT-01", "İletişim", 2, 2, 0],
      ["YT-02", "Teknik Derinlik", 1, 1, 1],
      ["YT-03", "Takım İçi İş Birliği", 0, 1, 2],
    ]);
    expect(result.ok && [result.data.canEdit, result.data.canDelete, result.data.canDeleteQuestions]).toEqual([
      false,
      true,
      true,
    ]);
    expect(result.ok && result.data.activeCount).toBe(2);
    expect(result.ok && result.data.canCreate).toBe(false);
  });

  it("returns the generic message when a read fails", async () => {
    const logError = vi.fn();
    const result = await loadCompetencyList(DEFAULT_COMPETENCY_FILTER, {
      authorize: allowed,
      canCreate: async () => true,
      listCompetencies: async () => {
        throw new Error("db");
      },
      listLinks: async () => [],
      logError,
    });
    expect(result).toEqual({ ok: false, message: COMPETENCY_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalled();
  });
});

describe("loadCompetencyDetail", () => {
  const deps = {
    authorize: allowed,
    canEdit: async () => true,
    listCompetencies: async () => rows,
    listLinkedQuestions: async () => [{ id: "q1", body: "Soru", questionType: "scale" }],
  };

  it("returns the competency with its code, questions and count", async () => {
    const result = await loadCompetencyDetail(B, deps);
    expect(result.ok && result.data.competency).toMatchObject({ code: "YT-02", questionCount: 1 });
    expect(result.ok && result.data.questions).toHaveLength(1);
  });

  it("is not found for a bad or unknown id", async () => {
    expect(await loadCompetencyDetail("x", deps)).toEqual({ ok: false, message: COMPETENCY_MESSAGES.notFound });
    expect(await loadCompetencyDetail("44444444-4444-4444-8444-444444444444", deps)).toEqual({
      ok: false,
      message: COMPETENCY_MESSAGES.notFound,
    });
  });
});

describe("createCompetency / updateCompetency", () => {
  const valid = { name: "  Liderlik ", type: "common", description: "  ", isActive: true };

  it("checks access first and does not write without it", async () => {
    const insertCompetency = vi.fn(async () => ({ id: A }));
    const result = await createCompetency(valid, { authorize: denied, insertCompetency });
    expect(result.ok).toBe(false);
    expect(insertCompetency).not.toHaveBeenCalled();
  });

  it("saves trimmed values; an empty description is null", async () => {
    const insertCompetency = vi.fn(async () => ({ id: A }));
    const result = await createCompetency(valid, { authorize: allowed, insertCompetency });
    expect(result).toEqual({ ok: true, data: { id: A } });
    expect(insertCompetency).toHaveBeenCalledWith({
      name: "Liderlik",
      type: "common",
      description: null,
      is_active: true,
    });
  });

  it("returns field errors for an invalid form", async () => {
    const result = await createCompetency(
      { name: "", type: "x", description: "", isActive: true },
      { authorize: allowed, insertCompetency: vi.fn() },
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && result.fieldErrors?.name).toEqual([COMPETENCY_MESSAGES.nameRequired]);
    expect(!result.ok && result.fieldErrors?.type).toEqual([COMPETENCY_MESSAGES.typeRequired]);
  });

  it("turns a taken name into a field error", async () => {
    const result = await createCompetency(valid, {
      authorize: allowed,
      insertCompetency: async () => {
        throw { code: "23505" };
      },
    });
    expect(!result.ok && result.fieldErrors?.name).toEqual([COMPETENCY_MESSAGES.duplicateName]);
  });

  it("updates by id; an unknown id is not found", async () => {
    const updateFn = vi.fn(async (id: string) => id === B);
    expect(await updateCompetency(B, { ...valid, isActive: false }, { authorize: allowed, updateCompetency: updateFn })).toEqual({
      ok: true,
      data: { id: B },
    });
    expect(updateFn).toHaveBeenCalledWith(B, expect.objectContaining({ is_active: false }));
    expect(await updateCompetency(A, valid, { authorize: allowed, updateCompetency: updateFn })).toEqual({
      ok: false,
      message: COMPETENCY_MESSAGES.notFound,
    });
    expect(await updateCompetency("bad", valid, { authorize: allowed, updateCompetency: updateFn })).toEqual({
      ok: false,
      message: COMPETENCY_MESSAGES.notFound,
    });
  });
});

describe("setCompetencyActive", () => {
  it("checks access first, then switches the status", async () => {
    const setActive = vi.fn(async () => true);
    expect(await setCompetencyActive({ id: A, isActive: false }, { authorize: denied, setActive })).toEqual({
      ok: false,
      message: "Yetkin yok.",
    });
    expect(setActive).not.toHaveBeenCalled();
    expect(await setCompetencyActive({ id: A, isActive: false }, { authorize: allowed, setActive })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(setActive).toHaveBeenCalledWith(A, false);
  });

  it("is not found for a bad id or a missing row; maps an RLS denial", async () => {
    expect(await setCompetencyActive({ id: "x", isActive: true }, { authorize: allowed, setActive: vi.fn() })).toEqual({
      ok: false,
      message: COMPETENCY_MESSAGES.notFound,
    });
    expect(await setCompetencyActive({ id: A, isActive: true }, { authorize: allowed, setActive: async () => false })).toEqual({
      ok: false,
      message: COMPETENCY_MESSAGES.notFound,
    });
    const denial = await setCompetencyActive(
      { id: A, isActive: true },
      {
        authorize: allowed,
        setActive: async () => {
          throw { code: "42501" };
        },
        logError: vi.fn(),
      },
    );
    expect(denial).toEqual({ ok: false, message: COMPETENCY_MESSAGES.forbidden });
  });
});

describe("deleteCompetency", () => {
  /** Fakes for the delete; the counts decide which path runs. */
  function makeDeps(
    usage: { bankQuestions: number; periodQuestions?: number; periodUsage: number },
    overrides: Partial<DeleteCompetencyDeps> = {},
  ) {
    const steps: string[] = [];
    const deps = {
      authorize: allowed,
      authorizeQuestionDelete: vi.fn(async () => ({ ok: true as const })),
      countUsage: vi.fn(async () => usage),
      deleteBankQuestions: vi.fn(async () => {
        steps.push("questions");
        return usage.bankQuestions;
      }),
      deleteCompetency: vi.fn(async () => {
        steps.push("competency");
        return true;
      }),
      logError: vi.fn(),
      ...overrides,
    };
    return { deps, steps };
  }

  it("checks access first and deletes an unlinked competency", async () => {
    const { deps: denyDeps } = makeDeps({ bankQuestions: 0, periodUsage: 0 }, { authorize: denied });
    expect((await deleteCompetency({ id: A }, denyDeps)).ok).toBe(false);
    expect(denyDeps.countUsage).not.toHaveBeenCalled();
    expect(denyDeps.deleteCompetency).not.toHaveBeenCalled();

    const { deps, steps } = makeDeps({ bankQuestions: 0, periodUsage: 0 });
    expect(await deleteCompetency({ id: A }, deps)).toEqual({ ok: true, data: undefined });
    expect(steps).toEqual(["competency"]);
    expect(deps.authorizeQuestionDelete).not.toHaveBeenCalled();
  });

  it("blocks deletion when used in bank questions, period questions, or results", async () => {
    const bankOnly = makeDeps({ bankQuestions: 2, periodQuestions: 0, periodUsage: 0 });
    expect(await deleteCompetency({ id: A, withQuestions: true }, bankOnly.deps)).toEqual({
      ok: false,
      message: usedInQuestionsText(2),
    });
    expect(bankOnly.steps).toEqual([]);
    expect(usedInQuestionsText(2)).toBe("2 soruda kullanılıyor, silmek yerine pasif yapabilirsin.");

    const bothQuestions = makeDeps({ bankQuestions: 2, periodQuestions: 3, periodUsage: 3 });
    expect(await deleteCompetency({ id: A }, bothQuestions.deps)).toEqual({
      ok: false,
      message: "5 soruda kullanılıyor, silmek yerine pasif yapabilirsin.",
    });
    expect(bothQuestions.steps).toEqual([]);

    const periodOnly = makeDeps({ bankQuestions: 0, periodQuestions: 1, periodUsage: 1 });
    expect(await deleteCompetency({ id: A }, periodOnly.deps)).toEqual({
      ok: false,
      message: "1 soruda kullanılıyor, silmek yerine pasif yapabilirsin.",
    });
    expect(periodOnly.steps).toEqual([]);

    const resultsOnly = makeDeps({ bankQuestions: 0, periodQuestions: 0, periodUsage: 2 });
    expect(await deleteCompetency({ id: A }, resultsOnly.deps)).toEqual({
      ok: false,
      message: COMPETENCY_MESSAGES.usedInResults,
    });
    expect(resultsOnly.steps).toEqual([]);
  });

  it("maps a late 23503 (use added after the check), a missing row and other errors", async () => {
    const late = makeDeps({ bankQuestions: 0, periodUsage: 0 }, {
      deleteCompetency: vi.fn(async () => {
        throw { code: "23503" };
      }),
    });
    expect(await deleteCompetency({ id: A }, late.deps)).toEqual({ ok: false, message: COMPETENCY_MESSAGES.usedInResults });

    const missing = makeDeps({ bankQuestions: 0, periodUsage: 0 }, { deleteCompetency: vi.fn(async () => false) });
    expect(await deleteCompetency({ id: A }, missing.deps)).toEqual({ ok: false, message: COMPETENCY_MESSAGES.notFound });

    const broken = makeDeps({ bankQuestions: 0, periodUsage: 0 }, {
      countUsage: vi.fn(async () => {
        throw new Error("db");
      }),
    });
    expect(await deleteCompetency({ id: A }, broken.deps)).toEqual({ ok: false, message: COMPETENCY_MESSAGES.deleteFailed });
  });
});
