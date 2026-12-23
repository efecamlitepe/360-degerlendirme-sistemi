import { describe, expect, it, vi } from "vitest";

import { GROWTH_MESSAGES, loadGrowthPage, type LoadGrowthDeps } from "./load-growth-comparison";
import { ADA, CEM, sampleRows } from "./test-rows";

function makeDeps(overrides: Partial<LoadGrowthDeps> = {}) {
  return {
    authorize: vi.fn(async () => ({ ok: true as const })),
    readRows: vi.fn(async () => sampleRows()),
    readCompetencyScores: vi.fn(async () => []),
    readTypeScores: vi.fn(async () => []),
    readCompetencies: vi.fn(async () => []),
    now: () => new Date("2026-12-22T09:00:00Z"),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("loadGrowthPage", () => {
  it("reads nothing when access is denied", async () => {
    const deps = makeDeps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Erişim yetkin yok" })) });
    expect(await loadGrowthPage({ tur: "sprint" }, deps)).toEqual({ ok: false, message: "Erişim yetkin yok" });
    expect(deps.readRows).not.toHaveBeenCalled();
  });

  it("opens the landing page without a kind and does not read the competency detail", async () => {
    const deps = makeDeps();
    const result = await loadGrowthPage({}, deps);
    expect(result).toMatchObject({ ok: true, data: { view: "home", home: { activeIteration: { name: "Güz" } } } });
    expect(deps.readCompetencyScores).not.toHaveBeenCalled();
  });

  it("reads only the periods of the two sides for a sprint comparison", async () => {
    const deps = makeDeps();
    const result = await loadGrowthPage({ tur: "sprint", a: "7", aekip: "1", b: "4", bekip: "2" }, deps);
    expect(deps.readCompetencyScores).toHaveBeenCalledWith(["s1-t1", "s3-t2"], null);
    expect(deps.readTypeScores).toHaveBeenCalledWith(["s1-t1", "s3-t2"], null);
    expect(result).toMatchObject({
      ok: true,
      data: { view: "comparison", kind: "sprint", options: { people: expect.arrayContaining([{ id: ADA, name: "Ada", sprintIds: [7, 9, 4] }]) } },
    });
  });

  it("reads all sprints of the chosen people only, for the journey", async () => {
    const deps = makeDeps();
    await loadGrowthPage({ tur: "katilimci", akisi: CEM, a: "9", bkisi: CEM, b: "4" }, deps);
    expect(deps.readCompetencyScores).toHaveBeenCalledWith(["s2-t2", "s3-t2"], [CEM]);
    await loadGrowthPage({ tur: "katilimci", akisi: ADA, a: "7", bkisi: CEM, b: "4" }, deps);
    expect(deps.readCompetencyScores).toHaveBeenLastCalledWith(["s1-t1", "s2-t1", "s2-t2", "s3-t1", "s3-t2"], [ADA, CEM]);
    expect(deps.readTypeScores).toHaveBeenLastCalledWith(["s1-t1", "s3-t2"], [ADA, CEM]);
  });

  it("returns an empty comparison when nothing is published", async () => {
    const deps = makeDeps({ readRows: vi.fn(async () => sampleRows({ periods: [], overallScores: [], periodTotals: [] })) });
    expect(await loadGrowthPage({ tur: "donem" }, deps)).toMatchObject({ ok: true, data: { comparison: null } });
    expect(await loadGrowthPage({}, deps)).toMatchObject({ ok: true, data: { home: { teams: [] } } });
  });

  it("hides the technical error and logs it", async () => {
    const error = new Error("relation does not exist");
    const deps = makeDeps({ readRows: vi.fn(async () => Promise.reject(error)) });
    expect(await loadGrowthPage({}, deps)).toEqual({ ok: false, message: GROWTH_MESSAGES.loadFailed });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});
