import { describe, expect, it } from "vitest";

import type { FormAssignmentRow, FormPeriodRow } from "./evaluation-form-data";
import {
  failedBecausePeriodClosed,
  isPeriodClosedDbError,
  isPeriodClosedFailure,
  isPeriodClosedReason,
  PERIOD_CLOSED_MESSAGE,
  readLockReason,
} from "./evaluation-period-closed";

const assignmentId = "00000000-0000-4000-8000-000000000001";
const periodId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const now = new Date("2026-12-06T12:00:00.000Z");

const assignment: FormAssignmentRow = {
  id: assignmentId,
  rater_id: userId,
  ratee_id: "00000000-0000-4000-8000-000000000004",
  rater_type: "teammate",
  status: "pending",
  period_id: periodId,
  removed_at: null,
};
const openPeriod: FormPeriodRow = { title: "Sprint 12", status: "active", ends_at: "2026-12-20T15:00:00.000Z" };

const dbError = (code: string, message: string) => Object.assign(new Error(message), { code });

describe("readLockReason / isPeriodClosedReason", () => {
  it.each([
    { name: "open period", period: openPeriod, status: "pending" as const, reason: null, closed: false },
    { name: "closed period", period: { ...openPeriod, status: "closed" as const }, status: "pending" as const, reason: "periodClosed", closed: true },
    {
      name: "active period past its end time",
      period: { ...openPeriod, ends_at: "2026-12-06T11:59:59.999Z" },
      status: "draft" as const,
      reason: "periodClosed",
      closed: true,
    },
    { name: "task closed without being sent", period: openPeriod, status: "not_completed" as const, reason: "notCompleted", closed: true },
    { name: "sent form", period: openPeriod, status: "completed" as const, reason: "submitted", closed: false },
  ])("$name", ({ period, status, reason, closed }) => {
    const lockReason = readLockReason({ assignment: { ...assignment, status }, period }, now);
    expect(lockReason).toBe(reason);
    expect(isPeriodClosedReason(lockReason)).toBe(closed);
  });
});

describe("isPeriodClosedDbError", () => {
  it.each([
    { error: dbError("P0001", "Dönem kapandı."), expected: true },
    { error: dbError("P0001", "Form gönderildi ya da dönem kapandı; cevap değiştirilemez."), expected: true },
    { error: dbError("P0001", "Bu form zaten gönderildi."), expected: false },
    { error: dbError("42501", "Dönem kapandı."), expected: false },
    { error: { code: "P0001", message: "Dönem kapandı." }, expected: false },
    { error: new Error("Dönem kapandı."), expected: false },
    { error: null, expected: false },
  ])("$error.message ($error.code) -> $expected", ({ error, expected }) => {
    expect(isPeriodClosedDbError(error)).toBe(expected);
  });
});

describe("failedBecausePeriodClosed", () => {
  const deps = (period: FormPeriodRow | null) => ({
    fetchAssignment: async () => assignment,
    fetchPeriod: async () => period,
    now: () => now,
  });

  it("is true for the P0001 period-closed errors without reading again", async () => {
    const result = await failedBecausePeriodClosed(dbError("P0001", "Dönem kapandı."), assignmentId, userId, {
      fetchAssignment: async () => { throw new Error("not called"); },
      fetchPeriod: async () => { throw new Error("not called"); },
      now: () => now,
    });
    expect(result).toBe(true);
  });

  it("is true for 42501 when the period is closed now", async () => {
    const error = dbError("42501", "yanıt yazma izni yok");
    expect(await failedBecausePeriodClosed(error, assignmentId, userId, deps({ ...openPeriod, status: "closed" }))).toBe(true);
  });

  it("is false for 42501 when the period is still open or not readable", async () => {
    const error = dbError("42501", "yanıt yazma izni yok");
    expect(await failedBecausePeriodClosed(error, assignmentId, userId, deps(openPeriod))).toBe(false);
    expect(await failedBecausePeriodClosed(error, assignmentId, userId, deps(null))).toBe(false);
  });

  it("is false for other errors", async () => {
    expect(await failedBecausePeriodClosed(new Error("network"), assignmentId, userId, deps(openPeriod))).toBe(false);
    expect(await failedBecausePeriodClosed(dbError("23505", "duplicate"), assignmentId, userId, deps(openPeriod))).toBe(false);
  });
});

describe("isPeriodClosedFailure", () => {
  it("recognises the message the form receives from the action", () => {
    expect(PERIOD_CLOSED_MESSAGE).toBe("Dönem kapandı.");
    expect(isPeriodClosedFailure(new Error(PERIOD_CLOSED_MESSAGE))).toBe(true);
    expect(isPeriodClosedFailure(new Error("Cevabın kaydedilemedi. Lütfen tekrar dene."))).toBe(false);
    expect(isPeriodClosedFailure(PERIOD_CLOSED_MESSAGE)).toBe(false);
  });
});
