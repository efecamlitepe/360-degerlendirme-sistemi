import { describe, expect, it, vi } from "vitest";

import {
  addPeriodParticipant,
  type ManageScopeDeps,
  removePeriodParticipant,
  type ScopePeriodState,
  type ScopeRowState,
} from "./manage-scope";
import { PERIOD_SCOPE_MESSAGES } from "./rules";

const PERIOD = "00000000-0000-4000-8000-000000000001";
const PARTICIPANT = "00000000-0000-4000-8000-000000000002";
const INPUT = { periodId: PERIOD, participantId: PARTICIPANT };

const ACTIVE: ScopePeriodState = { source: "system", teamId: 1, status: "active" };
const dbError = (code: string) => Object.assign(new Error("secret database text"), { code });

function makeDeps(overrides: Partial<ManageScopeDeps> & { period?: ScopePeriodState | null; row?: ScopeRowState | null } = {}) {
  const { period = ACTIVE, row = null, ...rest } = overrides;
  const deps = {
    authorize: vi.fn(async () => ({ ok: true as const, userId: "viewer" })),
    getPeriod: vi.fn(async () => period),
    getScopeRow: vi.fn(async () => row),
    add: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    logError: vi.fn(),
    ...rest,
  } satisfies ManageScopeDeps;
  return deps;
}

describe("addPeriodParticipant", () => {
  it("adds a new participant to an active period", async () => {
    const deps = makeDeps();
    const result = await addPeriodParticipant(INPUT, deps);
    expect(result).toEqual({ ok: true, data: { periodId: PERIOD, participantId: PARTICIPANT, readded: false } });
    expect(deps.authorize).toHaveBeenCalledWith("create", INPUT);
    expect(deps.add).toHaveBeenCalledWith(PERIOD, PARTICIPANT);
  });

  it("re-adds a participant who was removed before (AC6)", async () => {
    const deps = makeDeps({ row: { removedAt: "2026-12-10T10:00:00Z" } });
    const result = await addPeriodParticipant(INPUT, deps);
    expect(result).toEqual({ ok: true, data: { periodId: PERIOD, participantId: PARTICIPANT, readded: true } });
    expect(deps.add).toHaveBeenCalled();
  });

  it("refuses a participant who is already in scope with the AC7 message", async () => {
    const deps = makeDeps({ row: { removedAt: null } });
    const result = await addPeriodParticipant(INPUT, deps);
    expect(result).toEqual({ ok: false, message: "Bu katılımcı bu dönem kapsamında zaten var." });
    expect(deps.add).not.toHaveBeenCalled();
  });

  it("checks permission before it reads anything else", async () => {
    const deps = makeDeps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." })) });
    const result = await addPeriodParticipant({ periodId: "bad" }, deps);
    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(deps.getPeriod).not.toHaveBeenCalled();
    expect(deps.add).not.toHaveBeenCalled();
  });

  it("returns the schema message for invalid input", async () => {
    const deps = makeDeps();
    const result = await addPeriodParticipant({ periodId: PERIOD, participantId: "" }, deps);
    expect(result).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.participantRequired });
    expect(deps.add).not.toHaveBeenCalled();
  });

  it.each([
    ["draft", "henüz açılmadı"],
    ["closed", "kapandı"],
  ] as const)("blocks a %s period", async (status, text) => {
    const deps = makeDeps({ period: { ...ACTIVE, status } });
    const result = await addPeriodParticipant(INPUT, deps);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(text);
    expect(deps.add).not.toHaveBeenCalled();
  });

  it("blocks periods that have no scope", async () => {
    const deps = makeDeps({ period: { source: "baseline_inventory", teamId: 1, status: "active" } });
    const result = await addPeriodParticipant(INPUT, deps);
    expect(result.ok).toBe(false);
    expect(deps.add).not.toHaveBeenCalled();
  });

  it("reports a missing period", async () => {
    const deps = makeDeps({ period: null });
    expect(await addPeriodParticipant(INPUT, deps)).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.periodNotFound });
  });

  it.each([
    ["42501", PERIOD_SCOPE_MESSAGES.forbidden],
    ["P0001", PERIOD_SCOPE_MESSAGES.rejected],
    ["P0002", PERIOD_SCOPE_MESSAGES.notFoundInDb],
  ])("maps database error %s without logging it or showing its text", async (code, message) => {
    const deps = makeDeps({ add: vi.fn(async () => Promise.reject(dbError(code))) });
    const result = await addPeriodParticipant(INPUT, deps);
    expect(result).toEqual({ ok: false, message });
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it("logs an unexpected error and shows a generic message", async () => {
    const deps = makeDeps({ add: vi.fn(async () => Promise.reject(new Error("network down"))) });
    const result = await addPeriodParticipant(INPUT, deps);
    expect(result).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.addFailed });
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});

describe("removePeriodParticipant", () => {
  const row: ScopeRowState = { removedAt: null };

  it("removes a participant who is in scope and passes the reason", async () => {
    const deps = makeDeps({ row });
    const result = await removePeriodParticipant({ ...INPUT, reason: " Ekipten ayrıldı " }, deps);
    expect(result).toEqual({ ok: true, data: { periodId: PERIOD, participantId: PARTICIPANT } });
    expect(deps.authorize).toHaveBeenCalledWith("update", expect.anything());
    expect(deps.remove).toHaveBeenCalledWith(PERIOD, PARTICIPANT, "Ekipten ayrıldı");
  });

  it("passes no reason when it is empty", async () => {
    const deps = makeDeps({ row });
    await removePeriodParticipant({ ...INPUT, reason: "" }, deps);
    expect(deps.remove).toHaveBeenCalledWith(PERIOD, PARTICIPANT, undefined);
  });

  it("checks permission first", async () => {
    const deps = makeDeps({ row, authorize: vi.fn(async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." })) });
    const result = await removePeriodParticipant(INPUT, deps);
    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(deps.remove).not.toHaveBeenCalled();
  });

  it.each(["draft", "closed"] as const)("blocks a %s period", async (status) => {
    const deps = makeDeps({ row, period: { ...ACTIVE, status } });
    const result = await removePeriodParticipant(INPUT, deps);
    expect(result.ok).toBe(false);
    expect(deps.remove).not.toHaveBeenCalled();
  });

  it("refuses someone who is not in scope or was already removed", async () => {
    for (const missing of [null, { removedAt: "2026-12-10T10:00:00Z" }]) {
      const deps = makeDeps({ row: missing });
      expect(await removePeriodParticipant(INPUT, deps)).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.notInScope });
      expect(deps.remove).not.toHaveBeenCalled();
    }
  });

  it("rejects a reason that is too long", async () => {
    const deps = makeDeps({ row });
    const result = await removePeriodParticipant({ ...INPUT, reason: "a".repeat(501) }, deps);
    expect(result).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.reasonTooLong });
    expect(deps.remove).not.toHaveBeenCalled();
  });

  it("maps a database permission error and logs an unexpected one", async () => {
    const denied = makeDeps({ row, remove: vi.fn(async () => Promise.reject(dbError("42501"))) });
    expect(await removePeriodParticipant(INPUT, denied)).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.forbidden });
    expect(denied.logError).not.toHaveBeenCalled();

    const broken = makeDeps({ row, remove: vi.fn(async () => Promise.reject(new Error("timeout"))) });
    expect(await removePeriodParticipant(INPUT, broken)).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.removeFailed });
    expect(broken.logError).toHaveBeenCalledOnce();
  });
});
