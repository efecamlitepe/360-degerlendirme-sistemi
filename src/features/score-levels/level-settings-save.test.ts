import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import { LEVEL_SETTINGS_LOCKED_MESSAGE, LEVEL_SETTINGS_MESSAGES } from "./level-settings-rules";
import { saveLevelSettings, type SaveLevelSettingsDeps } from "./level-settings-save";

const PERIOD_ID = "00000000-0000-4000-8000-000000000101";
const L1 = "00000000-0000-4000-8000-000000000201";
const L2 = "00000000-0000-4000-8000-000000000202";
const L3 = "00000000-0000-4000-8000-000000000203";

function makeDeps(overrides: Partial<SaveLevelSettingsDeps> = {}): SaveLevelSettingsDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const, data: undefined })),
    getPeriod: vi.fn(async (): Promise<unknown> => ({ status: "draft", result_status: "pending" })),
    listScoreLevels: vi.fn(async (): Promise<unknown> => [
      { id: L1, label: "Gelişmeli", min_score: 1, max_score: 2.99, rater_type: null },
      { id: L2, label: "Güçlü", min_score: 3, max_score: 5, rater_type: null },
    ]),
    applyDiff: vi.fn(async () => {}),
    hasComputedResults: vi.fn(async () => false),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("saveLevelSettings", () => {
  it("checks authorization before validation or database reads", async () => {
    const deps = makeDeps({
      authorize: vi.fn(async () => ({ ok: false as const, message: AUTH_MESSAGES.forbidden })),
    });

    expect(await saveLevelSettings(PERIOD_ID, { loadedIds: [], levels: [] }, deps)).toEqual({
      ok: false,
      message: AUTH_MESSAGES.forbidden,
    });
    expect(deps.getPeriod).not.toHaveBeenCalled();
    expect(deps.applyDiff).not.toHaveBeenCalled();
  });

  it("validates the whole list with Zod before reading or writing", async () => {
    const deps = makeDeps();
    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [],
        levels: [
          { raterType: "self", label: "Gelişmeli", minScore: 1, maxScore: 3 },
          { raterType: "self", label: "Orta", minScore: 2.5, maxScore: 4 },
        ],
      },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      message: "Bu aralık 'Gelişmeli' seviyesiyle çakışıyor.",
    });
    expect(deps.getPeriod).not.toHaveBeenCalled();
    expect(deps.applyDiff).not.toHaveBeenCalled();
  });

  it.each(["approved", "published"])("rejects %s periods with the locked message before writing", async (resultStatus) => {
    const deps = makeDeps({
      getPeriod: vi.fn(async () => ({ status: "closed", result_status: resultStatus })),
    });

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [{ id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 }],
      },
      deps,
    );

    expect(result).toEqual({ ok: false, message: LEVEL_SETTINGS_LOCKED_MESSAGE });
    expect(deps.applyDiff).not.toHaveBeenCalled();
  });

  it("rejects with staleList and writes nothing when another session added a row after page load", async () => {
    const deps = makeDeps({
      listScoreLevels: vi.fn(async (): Promise<unknown> => [
        { id: L1, label: "Gelişmeli", min_score: 1, max_score: 2.99, rater_type: null },
        { id: L2, label: "Güçlü", min_score: 3, max_score: 5, rater_type: null },
        { id: L3, label: "Diğer Oturum", min_score: 1, max_score: 5, rater_type: "mentor" },
      ]),
    });

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [
          { id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 },
          { id: L2, raterType: null, label: "Güçlü", minScore: 3, maxScore: 5 },
        ],
      },
      deps,
    );

    expect(result).toEqual({ ok: false, message: LEVEL_SETTINGS_MESSAGES.staleList });
    expect(deps.applyDiff).not.toHaveBeenCalled();
  });

  it("rejects with staleList and writes nothing when raterType of an existing row is changed", async () => {
    const deps = makeDeps();

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [
          { id: L1, raterType: "self", label: "Gelişmeli", minScore: 1, maxScore: 2.99 },
          { id: L2, raterType: null, label: "Güçlü", minScore: 3, maxScore: 5 },
        ],
      },
      deps,
    );

    expect(result).toEqual({ ok: false, message: LEVEL_SETTINGS_MESSAGES.staleList });
    expect(deps.applyDiff).not.toHaveBeenCalled();
  });

  it("applies only the diff (update by id, insert new, delete only removed) and flags needsRecompute for closed pending with results", async () => {
    const applyDiff = vi.fn<SaveLevelSettingsDeps["applyDiff"]>(async () => {});
    const listScoreLevels = vi
      .fn<SaveLevelSettingsDeps["listScoreLevels"]>()
      .mockResolvedValueOnce([
        { id: L1, label: "Gelişmeli", min_score: 1, max_score: 2.99, rater_type: null },
        { id: L2, label: "Güçlü", min_score: 3, max_score: 5, rater_type: null },
      ])
      .mockResolvedValueOnce([
        { id: L1, label: "Gelişmeli", min_score: 1, max_score: 2.49, rater_type: null },
        { id: "new-1", label: "Akran Yüksek", min_score: 4, max_score: 5, rater_type: "teammate" },
      ]);

    const deps = makeDeps({
      getPeriod: vi.fn(async () => ({ status: "closed", result_status: "pending" })),
      listScoreLevels,
      applyDiff,
      hasComputedResults: vi.fn(async () => true),
    });

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [
          { id: L1, raterType: null, label: "Gelişmeli", minScore: "1", maxScore: "2,49" },
          { raterType: "teammate", label: "Akran Yüksek", minScore: "4", maxScore: "5" },
        ],
      },
      deps,
    );

    expect(applyDiff).toHaveBeenCalledExactlyOnceWith(PERIOD_ID, {
      toUpdate: [{ id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.49 }],
      toInsert: [{ raterType: "teammate", label: "Akran Yüksek", minScore: 4, maxScore: 5 }],
      toDeleteIds: [L2],
    });
    expect(result).toEqual({
      ok: true,
      data: {
        levels: [
          { id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.49 },
          { id: "new-1", raterType: "teammate", label: "Akran Yüksek", minScore: 4, maxScore: 5 },
        ],
        needsRecompute: true,
      },
    });
  });

  it("allows normal deletion when row was in loadedIds and removed by the user", async () => {
    const applyDiff = vi.fn<SaveLevelSettingsDeps["applyDiff"]>(async () => {});
    const listScoreLevels = vi
      .fn<SaveLevelSettingsDeps["listScoreLevels"]>()
      .mockResolvedValueOnce([
        { id: L1, label: "Gelişmeli", min_score: 1, max_score: 2.99, rater_type: null },
        { id: L2, label: "Güçlü", min_score: 3, max_score: 5, rater_type: null },
      ])
      .mockResolvedValueOnce([
        { id: L1, label: "Gelişmeli", min_score: 1, max_score: 2.99, rater_type: null },
      ]);

    const deps = makeDeps({ listScoreLevels, applyDiff });

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [{ id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 }],
      },
      deps,
    );

    expect(result.ok).toBe(true);
    expect(applyDiff).toHaveBeenCalledExactlyOnceWith(PERIOD_ID, {
      toUpdate: [],
      toInsert: [],
      toDeleteIds: [L2],
    });
  });

  it("does not flag needsRecompute when period is closed+pending without results or when draft/active", async () => {
    const closedNoResults = makeDeps({
      getPeriod: vi.fn(async () => ({ status: "closed", result_status: "pending" })),
      hasComputedResults: vi.fn(async () => false),
    });
    const res1 = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [
          { id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 },
          { id: L2, raterType: null, label: "Güçlü", minScore: 3, maxScore: 5 },
        ],
      },
      closedNoResults,
    );
    expect(res1.ok && res1.data.needsRecompute).toBe(false);

    const activePeriod = makeDeps({
      getPeriod: vi.fn(async () => ({ status: "active", result_status: "pending" })),
    });
    const res2 = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [{ id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 }],
      },
      activePeriod,
    );
    expect(res2.ok && res2.data.needsRecompute).toBe(false);
    expect(activePeriod.hasComputedResults).not.toHaveBeenCalled();
  });

  it("logs unexpected errors and returns saveFailed", async () => {
    const error = new Error("db error");
    const deps = makeDeps({
      applyDiff: vi.fn(async () => Promise.reject(error)),
    });

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [{ id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 }],
      },
      deps,
    );
    expect(result).toEqual({ ok: false, message: LEVEL_SETTINGS_MESSAGES.saveFailed });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });

  it("returns levelUsedByProgram when deleting a level chosen as program level (23503)", async () => {
    const error = Object.assign(new Error("violates foreign key constraint"), { code: "23503" });
    const deps = makeDeps({
      applyDiff: vi.fn(async () => Promise.reject(error)),
    });

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [{ id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 }],
      },
      deps,
    );

    expect(result).toEqual({ ok: false, message: LEVEL_SETTINGS_MESSAGES.levelUsedByProgram });
    expect(LEVEL_SETTINGS_MESSAGES.levelUsedByProgram).toBe(
      "Bu seviye program seviyesi olarak seçilmiş. Önce Program seviyesi sayfasından değiştir.",
    );
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it("keeps the generic saveFailed message for other database error codes", async () => {
    const error = Object.assign(new Error("permission denied"), { code: "42501" });
    const deps = makeDeps({
      applyDiff: vi.fn(async () => Promise.reject(error)),
    });

    const result = await saveLevelSettings(
      PERIOD_ID,
      {
        loadedIds: [L1, L2],
        levels: [{ id: L1, raterType: null, label: "Gelişmeli", minScore: 1, maxScore: 2.99 }],
      },
      deps,
    );

    expect(result).toEqual({ ok: false, message: LEVEL_SETTINGS_MESSAGES.saveFailed });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});
