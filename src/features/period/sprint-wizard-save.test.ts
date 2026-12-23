import { describe, expect, it, vi } from "vitest";

import type { WizardSprint } from "./sprint-wizard";
import {
  allPairsCreated,
  NO_QUESTIONS_TO_COPY_MESSAGE,
  pairKey,
  saveOutcomeSummary,
  saveSprintWizard,
  type SprintWizardSaveDeps,
} from "./sprint-wizard-save";

const SPRINT: WizardSprint = {
  id: 11,
  name: "Marketplace",
  code: "SPR-01",
  displayName: "Sprint 1 · Marketplace",
  startsOn: "2026-12-14",
  endsOn: "2026-12-25",
  status: "none",
  squads: [
    { teamId: 1, teamName: "A", participantCount: 5, leadCount: 0, mentorNames: [], existingCount: 0, openCount: 0, nextRound: 1 },
    { teamId: 3, teamName: "C", participantCount: 5, leadCount: 0, mentorNames: [], existingCount: 1, openCount: 1, nextRound: 2 },
  ],
};
const INPUT = {
  sprints: [SPRINT],
  types: ["self", "lead"] as ("self" | "lead")[],
  peerCount: 4,
  schedule: { startsOn: "2026-12-23", endsOn: "2026-12-25" },
};

function deps(overrides: Partial<SprintWizardSaveDeps> = {}): SprintWizardSaveDeps {
  let next = 0;
  return {
    createPeriod: vi.fn(async () => ({ ok: true as const, data: { id: `new-${++next}` } })),
    generateAssignments: vi.fn(async () => ({ ok: true as const, data: { created: 5 } })),
    startPeriod: vi.fn(async () => ({ ok: true as const, data: { notified: 5, notifyFailed: false } })),
    ...overrides,
  };
}

describe("saveSprintWizard", () => {
  it("draft: creates every squad, also one with an open evaluation (its next round), nothing else", async () => {
    const d = deps();
    const outcome = await saveSprintWizard({ ...INPUT, mode: "draft" }, d);
    expect(d.createPeriod).toHaveBeenCalledTimes(2);
    expect(d.createPeriod).toHaveBeenCalledWith(
      expect.objectContaining({ teamId: "1", relationGroups: ["self"], startsAt: "2026-12-23T09:00", endsAt: "2026-12-25T18:00" }),
    );
    expect(d.generateAssignments).not.toHaveBeenCalled();
    expect(d.startPeriod).not.toHaveBeenCalled();
    expect(outcome.created.map((item) => item.periodId)).toEqual(["new-1", "new-2"]);
    expect(saveOutcomeSummary(outcome, "draft")).toBe("2 taslak dönem oluşturuldu.");
  });

  it("send: creates, generates assignments, then starts each period", async () => {
    const calls: string[] = [];
    const d = deps({
      generateAssignments: vi.fn(async (id: string) => {
        calls.push(`generate ${id}`);
        return { ok: true as const, data: {} };
      }),
      startPeriod: vi.fn(async (id: string) => {
        calls.push(`start ${id}`);
        return id === "new-2" ? { ok: false as const, message: "Sorular hazır değil." } : { ok: true as const, data: {} };
      }),
    });
    const outcome = await saveSprintWizard({ ...INPUT, mode: "send" }, d);
    expect(calls).toEqual(["generate new-1", "start new-1", "generate new-2", "start new-2"]);
    expect(outcome.started.map((item) => item.periodId)).toEqual(["new-1"]);
    expect(outcome.problems).toEqual(["Marketplace · C: Sorular hazır değil."]);
    expect(saveOutcomeSummary(outcome, "send")).toBe("2 taslak dönem oluşturuldu. 1 dönem başlatıldı, formlar gönderildi.");
  });

  it("lists a period opened meanwhile as a conflict and other refusals as problems", async () => {
    const d = deps({
      createPeriod: vi.fn()
        .mockResolvedValueOnce({ ok: false, message: "Zaten var.", existingPeriodId: "x" })
        .mockResolvedValueOnce({ ok: false, message: "Geçersiz form." }),
    });
    const outcome = await saveSprintWizard({ ...INPUT, mode: "send" }, d);
    expect(outcome.conflicts.map((item) => item.teamId)).toEqual([1]);
    expect(outcome.problems).toEqual(["Marketplace · C: Geçersiz form."]);
    expect(d.generateAssignments).not.toHaveBeenCalled();
    expect(saveOutcomeSummary(outcome, "draft")).toBe("0 taslak dönem oluşturuldu. 1 ekibin dönemi zaten açık, atlandı.");
  });
});

describe("saveSprintWizard · questions (PR #209 review 2)", () => {
  it("send: copies the questions into each new period before assignments and start", async () => {
    const calls: string[] = [];
    const ids = Array.from({ length: 60 }, (_, index) => `q${index + 1}`);
    const d = deps({
      addQuestions: vi.fn(async ({ periodId, bankQuestionIds }: { periodId: string; bankQuestionIds: string[] }) => {
        calls.push(`copy ${periodId} ${bankQuestionIds.length}`);
        return { ok: true as const, data: {} };
      }),
      generateAssignments: vi.fn(async (id: string) => {
        calls.push(`generate ${id}`);
        return { ok: true as const, data: {} };
      }),
      startPeriod: vi.fn(async (id: string) => {
        calls.push(`start ${id}`);
        return { ok: true as const, data: {} };
      }),
    });
    const outcome = await saveSprintWizard({ ...INPUT, mode: "send", questionIds: ids }, d);
    // 60 questions: two calls (50 + 10) per period, then assignments, then start.
    expect(calls).toEqual([
      "copy new-1 50", "copy new-1 10", "generate new-1", "start new-1",
      "copy new-2 50", "copy new-2 10", "generate new-2", "start new-2",
    ]);
    expect(outcome.started.map((item) => item.periodId)).toEqual(["new-1", "new-2"]);
  });

  it("a failed copy (K-2: also half way) deletes that new draft: not created, not started, listed", async () => {
    const deletePeriod = vi.fn(async () => ({ ok: true as const, data: undefined }));
    const onCreated = vi.fn();
    let calls = 0;
    const d = deps({
      // new-1: the first part is copied, the second fails.
      addQuestions: vi.fn(async ({ periodId }: { periodId: string }) => {
        if (periodId === "new-1" && ++calls === 2) return { ok: false as const, message: "Soru eklenemedi." };
        return { ok: true as const, data: {} };
      }),
      deletePeriod,
      onCreated,
    });
    const ids = Array.from({ length: 60 }, (_, index) => `q${index + 1}`);
    const outcome = await saveSprintWizard({ ...INPUT, mode: "send", questionIds: ids }, d);
    expect(deletePeriod).toHaveBeenCalledWith("new-1");
    expect(d.generateAssignments).not.toHaveBeenCalledWith("new-1");
    expect(d.startPeriod).not.toHaveBeenCalledWith("new-1");
    expect(outcome.created.map((item) => item.periodId)).toEqual(["new-2"]);
    expect(outcome.started.map((item) => item.periodId)).toEqual(["new-2"]);
    expect(outcome.problems).toEqual([
      "Marketplace · A: sorular kopyalanamadı, değerlendirme oluşturulmadı (Soru eklenemedi.)",
    ]);
    // The deleted pair is not kept as done: a retry creates it again.
    expect(onCreated.mock.calls.map(([pair]) => pair.periodId)).not.toContain("new-1");
  });

  it("says so when the undo fails too, and keeps that draft as done (no second round)", async () => {
    const onCreated = vi.fn();
    const d = deps({
      addQuestions: vi.fn(async () => ({ ok: false as const, message: "Soru eklenemedi." })),
      deletePeriod: vi.fn(async () => ({ ok: false as const, message: "Silinemedi." })),
      onCreated,
    });
    const outcome = await saveSprintWizard({ ...INPUT, mode: "draft", questionIds: ["q1"] }, d);
    expect(outcome.created).toEqual([]);
    expect(outcome.problems[0]).toBe(
      "Marketplace · A: sorular kopyalanamadı (Soru eklenemedi.); taslak dönem silinemedi, Değerlendirme dönemleri sayfasından sil.",
    );
    expect(onCreated).toHaveBeenCalledTimes(2);
  });

  it("a copy that throws is undone like a refused one; the retry makes the only period", async () => {
    const done: [string, boolean][] = [];
    const deletePeriod = vi.fn(async () => ({ ok: true as const, data: undefined }));
    const d = deps({
      addQuestions: vi.fn(async ({ periodId }: { periodId: string }) => {
        if (periodId === "new-1") throw new Error("network");
        return { ok: true as const, data: {} };
      }),
      deletePeriod,
      onCreated: (pair, isDone) => done.push([pair.periodId, isDone]),
    });
    const outcome = await saveSprintWizard({ ...INPUT, mode: "draft", questionIds: ["q1"] }, d);
    expect(deletePeriod).toHaveBeenCalledExactlyOnceWith("new-1");
    expect(outcome.problems).toEqual([
      "Marketplace · A: sorular kopyalanamadı, değerlendirme oluşturulmadı (bağlantı kurulamadı)",
    ]);
    // The other squad still goes on; the deleted one can be tried again.
    expect(outcome.created.map((item) => item.periodId)).toEqual(["new-2"]);
    expect(done).toEqual([["new-2", true]]);
  });

  it("copy and delete both throw: the period left behind is recorded, a retry makes no second one", async () => {
    const created = new Set<string>();
    const fail = async () => {
      throw new Error("network");
    };
    const d = deps({ addQuestions: vi.fn(fail), deletePeriod: vi.fn(fail), onCreated: (pair, isDone) => isDone && created.add(pairKey(pair)) });
    const outcome = await saveSprintWizard({ ...INPUT, mode: "draft", questionIds: ["q1"] }, d);
    expect(outcome.problems[0]).toContain("taslak dönem silinemedi");
    expect(created).toEqual(new Set(["11:1", "11:3"]));

    const retry = deps();
    await saveSprintWizard({ ...INPUT, mode: "draft", questionIds: ["q1"], done: created }, retry);
    expect(retry.createPeriod).not.toHaveBeenCalled();
  });

  it("draft: copies the questions too, so the saved draft can be started later", async () => {
    const d = deps({ addQuestions: vi.fn(async () => ({ ok: true as const, data: {} })) });
    await saveSprintWizard({ ...INPUT, mode: "draft", questionIds: ["q1", "q2"] }, d);
    expect(d.addQuestions).toHaveBeenCalledWith({ periodId: "new-1", bankQuestionIds: ["q1", "q2"] });
    expect(d.generateAssignments).not.toHaveBeenCalled();
  });
});

describe("saveSprintWizard · retry after a partial failure (PR #209 review 3)", () => {
  it("reports each created pair at once, also when a later call throws", async () => {
    const created: string[] = [];
    let call = 0;
    const d = deps({
      createPeriod: vi.fn(async () => {
        call += 1;
        if (call === 2) throw new Error("network");
        return { ok: true as const, data: { id: `new-${call}` } };
      }),
      onCreated: (pair) => created.push(pairKey(pair)),
    });
    await expect(saveSprintWizard({ ...INPUT, mode: "draft" }, d)).rejects.toThrow("network");
    expect(created).toEqual(["11:1"]);
  });

  it("skips the pairs an earlier try created: no second round for them", async () => {
    const d = deps();
    const outcome = await saveSprintWizard({ ...INPUT, mode: "draft", done: new Set(["11:1"]) }, d);
    expect(d.createPeriod).toHaveBeenCalledTimes(1);
    expect(d.createPeriod).toHaveBeenCalledWith(expect.objectContaining({ teamId: "3" }));
    expect(outcome.created.map((item) => item.teamId)).toEqual([3]);
  });

  it("closes the save buttons once every planned pair exists", () => {
    expect(allPairsCreated([SPRINT], new Set())).toBe(false);
    expect(allPairsCreated([SPRINT], new Set(["11:1"]))).toBe(false);
    expect(allPairsCreated([SPRINT], new Set(["11:1", "11:3"]))).toBe(true);
    expect(allPairsCreated([], new Set())).toBe(false);
  });
});

describe("saveSprintWizard · no questions (PR #209 review K-7)", () => {
  it("creates nothing when there is no question to copy", async () => {
    const d = deps({ addQuestions: vi.fn(async () => ({ ok: true as const, data: {} })) });
    const outcome = await saveSprintWizard({ ...INPUT, mode: "send", questionIds: [] }, d);
    expect(d.createPeriod).not.toHaveBeenCalled();
    expect(outcome.created).toEqual([]);
    expect(outcome.problems).toEqual([NO_QUESTIONS_TO_COPY_MESSAGE]);
  });
});

describe("saveSprintWizard · only full successes are done (PR #209 review K-5)", () => {
  it("a pair that did not start is not done; the retry goes on with its period, no new one", async () => {
    const reports: [string, boolean][] = [];
    const first = deps({
      startPeriod: vi.fn(async (id: string) =>
        id === "new-1" ? { ok: false as const, message: "Başlatılamadı." } : { ok: true as const, data: {} },
      ),
      onCreated: (pair, done) => reports.push([pair.periodId, done]),
    });
    await saveSprintWizard({ ...INPUT, mode: "send", questionIds: ["q1"] }, first);
    expect(reports).toEqual([
      ["new-1", false],
      ["new-2", false],
      ["new-2", true],
    ]);

    const retry = deps({ onCreated: (pair, done) => reports.push([pair.periodId, done]) });
    const outcome = await saveSprintWizard(
      { ...INPUT, mode: "send", questionIds: ["q1"], done: new Set(["11:3"]), resume: new Map([["11:1", "new-1"]]) },
      retry,
    );
    expect(retry.createPeriod).not.toHaveBeenCalled();
    expect(retry.generateAssignments).toHaveBeenCalledWith("new-1");
    expect(retry.startPeriod).toHaveBeenCalledWith("new-1");
    expect(outcome.started.map((item) => item.periodId)).toEqual(["new-1"]);
    expect(reports.at(-1)).toEqual(["new-1", true]);
  });

  it("draft: a pair made with its questions is done", async () => {
    const reports: boolean[] = [];
    await saveSprintWizard(
      { ...INPUT, mode: "draft", questionIds: ["q1"] },
      deps({ onCreated: (_pair, done) => reports.push(done) }),
    );
    expect(reports).toEqual([true, true]);
  });

  describe("weights (Efe, 21 Ara)", () => {
    const WEIGHTS = { typeWeights: [{ evaluationType: "self" as const, weight: 100 }], competencyWeights: [] };

    it("writes the weights into every new period after its questions, before assignments", async () => {
      const calls: string[] = [];
      const d = deps({
        addQuestions: vi.fn(async ({ periodId }) => (calls.push(`copy ${periodId}`), { ok: true as const, data: {} })),
        saveWeights: vi.fn(async (periodId) => (calls.push(`weights ${periodId}`), { ok: true as const, data: undefined })),
        generateAssignments: vi.fn(async (periodId) => (calls.push(`assign ${periodId}`), { ok: true as const, data: {} })),
      });
      await saveSprintWizard({ ...INPUT, mode: "send", questionIds: ["q1"], weights: WEIGHTS }, d);
      expect(d.saveWeights).toHaveBeenCalledWith("new-1", WEIGHTS);
      expect(calls).toEqual(["copy new-1", "weights new-1", "assign new-1", "copy new-2", "weights new-2", "assign new-2"]);
    });

    it("undoes the new draft when saving the weights throws", async () => {
      const deletePeriod = vi.fn(async () => ({ ok: true as const, data: undefined }));
      const d = deps({
        saveWeights: vi.fn(async () => {
          throw new Error("network");
        }),
        deletePeriod,
      });
      const outcome = await saveSprintWizard({ ...INPUT, mode: "send", weights: WEIGHTS }, d);
      expect(deletePeriod).toHaveBeenCalledWith("new-1");
      expect(outcome.created).toEqual([]);
      expect(outcome.problems[0]).toContain("puan ağırlıkları kaydedilemedi, değerlendirme oluşturulmadı");
    });

    it("deletes that new draft again when the weights fail (as a failed copy, K-2)", async () => {
      const deletePeriod = vi.fn(async () => ({ ok: true as const, data: undefined }));
      const d = deps({
        saveWeights: vi.fn(async () => ({ ok: false as const, message: "Kaydedilemedi." })),
        deletePeriod,
      });
      const outcome = await saveSprintWizard({ ...INPUT, mode: "send", weights: WEIGHTS }, d);
      expect(deletePeriod).toHaveBeenCalledWith("new-1");
      expect(outcome.created).toHaveLength(0);
      expect(outcome.started).toHaveLength(0);
      expect(d.generateAssignments).not.toHaveBeenCalled();
      expect(outcome.problems[0]).toBe(
        "Marketplace · A: puan ağırlıkları kaydedilemedi, değerlendirme oluşturulmadı (Kaydedilemedi.)",
      );
    });
  });
});
