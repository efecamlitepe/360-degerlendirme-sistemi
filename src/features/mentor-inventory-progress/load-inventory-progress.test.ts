import { describe, expect, it, vi } from "vitest";

import {
  INVENTORY_PROGRESS_MESSAGES,
  loadInventoryProgress,
  loadMemberInventoryDetail,
  parseParam,
  type LoadInventoryProgressDeps,
} from "./load-inventory-progress";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const OTHER = "00000000-0000-4000-8000-0000000000ff";

function section(participant: string, iteration: number, team: number, baseline: number, end: number | null) {
  return {
    participant_id: participant,
    iteration_id: iteration,
    team_id: team,
    section: "İletişim",
    section_position: 1,
    baseline_score: baseline,
    end_score: end,
    inventory_gap: end === null ? null : end - baseline,
    compared_question_count: end === null ? 0 : 3,
    iteration_extra: "ignored",
  };
}

function makeDeps(overrides: Partial<LoadInventoryProgressDeps> = {}): LoadInventoryProgressDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const })),
    recordScopeDenied: vi.fn(async () => {}),
    listSectionProgress: vi.fn(async () => [
      section(A, 1, 10, 3, 4),
      section(B, 1, 10, 3, null),
      section(A, 2, 10, 3.5, 3.9),
    ]),
    listAnswerChanges: vi.fn(async () => [
      {
        participant_id: A,
        iteration_id: 2,
        section: "Teknik",
        position: 1,
        inventory_question_id: "q1",
        question_text: "Alan?",
        baseline_answers: ["Frontend"],
        end_answers: ["Mobil"],
        is_changed: true,
      },
      {
        participant_id: A,
        iteration_id: 1,
        section: "Teknik",
        position: 1,
        inventory_question_id: "q1",
        question_text: "Alan?",
        baseline_answers: ["Web"],
        end_answers: ["Web"],
        is_changed: false,
      },
    ]),
    listUsers: vi.fn(async () => [
      { id: A, name: "Ayşe", surname: "Kara" },
      { id: B, name: "Barış", surname: "Ak" },
    ]),
    listIterations: vi.fn(async () => [
      { id: 1, name: "2026 Bahar" },
      { id: 2, name: "2026 Güz" },
    ]),
    listTeams: vi.fn(async () => [{ id: 10, name: "Mobil ekip" }]),
    listPeriodSprints: vi.fn(async () => []),
    ...overrides,
  };
}

describe("parseParam", () => {
  it("reads a single non-empty value", () => {
    expect(parseParam(" 2-10 ")).toBe("2-10");
    expect(parseParam("")).toBeNull();
    expect(parseParam(["a"])).toBeNull();
    expect(parseParam(undefined)).toBeNull();
  });
});

describe("loadInventoryProgress", () => {
  it("returns the guard's message when the role check fails", async () => {
    const deps = makeDeps({ authorize: async () => ({ ok: false, message: "Erişim yetkin yok" }) });
    expect(await loadInventoryProgress(null, deps)).toEqual({ ok: false, message: "Erişim yetkin yok" });
    expect(deps.listSectionProgress).not.toHaveBeenCalled();
  });

  it("selects the newest iteration by default", async () => {
    const result = await loadInventoryProgress(null, makeDeps());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.groups.map((group) => group.label)).toEqual(["2026 Güz", "2026 Bahar"]);
    expect(result.data.selected).toEqual({
      key: "2-10",
      label: "2026 Güz",
      iterationName: "2026 Güz",
      teamName: "Mobil ekip",
    });
    expect(result.data.progress?.members.map((m) => m.name)).toEqual(["Ayşe Kara"]);
  });

  it("selects the group in the URL and falls back to the newest for an unknown one", async () => {
    const chosen = await loadInventoryProgress("1-10", makeDeps());
    expect(chosen.ok && chosen.data.progress?.members.map((m) => m.name)).toEqual(["Ayşe Kara", "Barış Ak"]);
    const unknown = await loadInventoryProgress("9-9", makeDeps());
    expect(unknown.ok && unknown.data.selected?.key).toBe("2-10");
  });

  it("adds the team name to the label when the mentor has more than one team", async () => {
    const deps = makeDeps({
      listSectionProgress: async () => [section(A, 1, 10, 3, 4), section(B, 1, 11, 3, 4)],
      listTeams: async () => [
        { id: 10, name: "Mobil ekip" },
        { id: 11, name: "Web ekip" },
      ],
    });
    const result = await loadInventoryProgress(null, deps);
    expect(result.ok && result.data.groups.map((group) => group.label)).toEqual([
      "2026 Bahar · Mobil ekip",
      "2026 Bahar · Web ekip",
    ]);
  });

  it("returns an empty page when nothing is published", async () => {
    const deps = makeDeps({ listSectionProgress: async () => [] });
    expect(await loadInventoryProgress(null, deps)).toEqual({
      ok: true,
      data: { groups: [], selected: null, progress: null },
    });
    expect(deps.listUsers).not.toHaveBeenCalled();
  });

  it("logs an unexpected error and shows a plain message", async () => {
    const logError = vi.fn();
    const deps = makeDeps({
      listSectionProgress: async () => {
        throw new Error("db down");
      },
      logError,
    });
    expect(await loadInventoryProgress(null, deps)).toEqual({
      ok: false,
      message: INVENTORY_PROGRESS_MESSAGES.loadFailed,
    });
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe("loadMemberInventoryDetail", () => {
  it("returns the member, the team averages and only that iteration's answers", async () => {
    const result = await loadMemberInventoryDetail(A, null, makeDeps());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.group.key).toBe("2-10");
    expect(result.data.member.name).toBe("Ayşe Kara");
    expect(result.data.members).toEqual([{ participantId: A, name: "Ayşe Kara" }]);
    expect(result.data.answers).toEqual([
      { questionId: "q1", section: "Teknik", question: "Alan?", before: "Frontend", after: "Mobil", changed: true },
    ]);
  });

  it("uses the group in the URL when the member is in it", async () => {
    const result = await loadMemberInventoryDetail(A, "1-10", makeDeps());
    expect(result.ok && result.data.group.key).toBe("1-10");
    expect(result.ok && result.data.answers[0].changed).toBe(false);
    expect(result.ok && result.data.members.map((m) => m.name)).toEqual(["Ayşe Kara", "Barış Ak"]);
  });

  it("picks the member's own group when the URL names another one", async () => {
    const result = await loadMemberInventoryDetail(B, "2-10", makeDeps());
    expect(result.ok && result.data.group.key).toBe("1-10");
  });

  it("denies and logs a member outside the mentor's teams", async () => {
    const deps = makeDeps();
    expect(await loadMemberInventoryDetail(OTHER, null, deps)).toEqual({
      ok: false,
      message: INVENTORY_PROGRESS_MESSAGES.memberForbidden,
    });
    expect(deps.recordScopeDenied).toHaveBeenCalledOnce();
    expect(deps.listAnswerChanges).not.toHaveBeenCalled();
  });

  it("denies an id that is not a uuid without reading data", async () => {
    const deps = makeDeps();
    const result = await loadMemberInventoryDetail("abc", null, deps);
    expect(result).toEqual({ ok: false, message: INVENTORY_PROGRESS_MESSAGES.memberForbidden });
    expect(deps.listSectionProgress).not.toHaveBeenCalled();
    expect(deps.recordScopeDenied).toHaveBeenCalledOnce();
  });

  it("does not read anything when the role check fails", async () => {
    const deps = makeDeps({ authorize: async () => ({ ok: false, message: "Erişim yetkin yok" }) });
    expect(await loadMemberInventoryDetail(A, null, deps)).toEqual({ ok: false, message: "Erişim yetkin yok" });
    expect(deps.listSectionProgress).not.toHaveBeenCalled();
    expect(deps.recordScopeDenied).not.toHaveBeenCalled();
  });
});

describe("several sprints with their own inventories", () => {
  const pair = (participant: string, b: string | null, e: string | null, baseline: number, end: number | null) => ({
    ...section(participant, 1, 10, baseline, end),
    baseline_period_id: b,
    end_period_id: e,
  });
  const answer = (b: string, text: string) => ({
    participant_id: A,
    iteration_id: 1,
    baseline_period_id: b,
    end_period_id: null,
    section: "Teknik",
    position: 1,
    inventory_question_id: "q1",
    question_text: "Alan?",
    baseline_answers: [text],
    end_answers: null,
    is_changed: null,
  });
  const deps = () =>
    makeDeps({
      // B has only the first sprint's baseline: same group as A's first pair.
      listSectionProgress: vi.fn(async () => [pair(A, "b1", "e1", 3, 4), pair(B, "b1", null, 2, null), pair(A, "b2", null, 4, null)]),
      listAnswerChanges: vi.fn(async () => [answer("b1", "Web"), answer("b2", "Mobil")]),
      listPeriodSprints: vi.fn(async () => [
        { period_id: "b1", sprint_name: "Sprint 1", starts_on: "2026-11-25" },
        { period_id: "b2", sprint_name: "Sprint 2", starts_on: "2026-12-04" },
      ]),
    });

  it("lists each sprint on its own, newest first, and does not mix their members", async () => {
    const result = await loadInventoryProgress(null, deps());
    if (!result.ok) throw new Error(result.message);
    expect(result.data.groups.map((group) => group.label)).toEqual(["2026 Bahar · Sprint 2", "2026 Bahar · Sprint 1"]);
    expect(result.data.progress?.members.map((member) => member.name)).toEqual(["Ayşe Kara"]);

    const first = await loadInventoryProgress(result.data.groups[1].key, deps());
    if (!first.ok) throw new Error(first.message);
    expect(first.data.progress?.members.map((member) => [member.name, member.averageGap])).toEqual([
      ["Ayşe Kara", 1],
      ["Barış Ak", null],
    ]);
  });

  it("keeps the member's answers to the chosen sprint", async () => {
    const result = await loadMemberInventoryDetail(A, "1-10-b1", deps());
    if (!result.ok) throw new Error(result.message);
    expect(result.data.answers.map((item) => item.before)).toEqual(["Web"]);
  });

  it("still tells the inventories apart when the sprint names cannot be read", async () => {
    const result = await loadInventoryProgress(null, { ...deps(), listPeriodSprints: async () => [] });
    expect(result.ok && result.data.groups.map((group) => group.label)).toEqual(["2026 Bahar · Envanter 2", "2026 Bahar · Envanter 1"]);
  });
});
