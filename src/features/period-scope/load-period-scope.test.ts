import { describe, expect, it, vi } from "vitest";

import { type LoadPeriodScopeDeps, loadPeriodScope } from "./load-period-scope";
import { PERIOD_SCOPE_MESSAGES } from "./rules";

const PERIOD = "00000000-0000-4000-8000-000000000001";
const ANA = "00000000-0000-4000-8000-0000000000a1";
const CEM = "00000000-0000-4000-8000-0000000000a2";
const ELIF = "00000000-0000-4000-8000-0000000000a3";
const OLD = "00000000-0000-4000-8000-0000000000a4";
const OFF = "00000000-0000-4000-8000-0000000000a5";
const MENTOR = "00000000-0000-4000-8000-0000000000a6";
const EXPIRED = "00000000-0000-4000-8000-0000000000a7";
const NOW = new Date("2026-12-18T12:00:00Z");

const ALL_USERS = [
  { id: CEM, name: "Cem", surname: "Yıldız", is_active: true },
  { id: ANA, name: "Ana", surname: "Kaya", is_active: true },
  { id: ELIF, name: "Elif", surname: "Demir", is_active: true },
  { id: OLD, name: "Oya", surname: "Eski", is_active: true },
  { id: OFF, name: "Devre", surname: "Dışı", is_active: false },
  { id: MENTOR, name: "Mert", surname: "Mentor", is_active: true },
  { id: EXPIRED, name: "Sema", surname: "Süresiz", is_active: true },
];

const roleRow = (userId: string, name: string, surname: string, overrides: Record<string, unknown> = {}) => ({
  userId,
  expiresAt: null,
  name,
  surname,
  isActive: true,
  ...overrides,
});

// Yalnızca `katilimci` rolü olanlar gelir; MENTOR bilerek yok (mentor rolü sorguda elenir).
const PARTICIPANT_ROLE_ROWS = [
  roleRow(ANA, "Ana", "Kaya"),
  roleRow(CEM, "Cem", "Yıldız"),
  roleRow(ELIF, "Elif", "Demir"),
  roleRow(OLD, "Oya", "Eski"),
  roleRow(OFF, "Devre", "Dışı", { isActive: false }),
  roleRow(EXPIRED, "Sema", "Süresiz", { expiresAt: "2026-12-01T00:00:00Z" }),
];

const periodRow = (overrides: Record<string, unknown> = {}) => ({
  id: PERIOD,
  title: null,
  source: "system",
  sprint_id: 7,
  team_id: 1,
  status: "active",
  result_status: "pending",
  ...overrides,
});

function makeDeps(overrides: Partial<LoadPeriodScopeDeps> & { period?: unknown } = {}) {
  const { period = periodRow(), ...rest } = overrides;
  const deps = {
    authorize: vi.fn(async () => ({ ok: true as const, userId: "viewer" })),
    canAdd: vi.fn(async () => true),
    canRemove: vi.fn(async () => true),
    getPeriod: vi.fn(async () => period),
    listScopeRows: vi.fn(async () => [
      { participant_id: CEM, added_at: "2026-12-01T09:00:00Z", removed_at: null },
      { participant_id: ANA, added_at: "2026-12-01T09:00:00Z", removed_at: null },
      { participant_id: OLD, added_at: "2026-12-01T09:00:00Z", removed_at: "2026-12-05T09:00:00Z" },
    ]),
    listUsers: vi.fn(async (ids: string[]) => ALL_USERS.filter((user) => ids.includes(user.id))),
    listParticipantRoleRows: vi.fn(async () => PARTICIPANT_ROLE_ROWS),
    now: () => NOW,
    listCurrentMemberships: vi.fn(async () => [
      { user_id: ANA, squad_id: 1 },
      { user_id: CEM, squad_id: 1 },
      { user_id: ELIF, squad_id: 2 },
    ]),
    listTeams: vi.fn(async () => [
      { id: 1, name: "Alfa" },
      { id: 2, name: "Beta" },
    ]),
    listSprints: vi.fn(async () => [{ id: 7, name: "Sprint 7" }]),
    logError: vi.fn(),
    ...rest,
  } satisfies LoadPeriodScopeDeps;
  return deps;
}

describe("loadPeriodScope", () => {
  it("lists only people in scope, sorted by name, with their team (AC5 view side)", async () => {
    const result = await loadPeriodScope(PERIOD, makeDeps());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.members.map((m) => [m.fullName, m.teamName])).toEqual([
      ["Ana Kaya", "Alfa"],
      ["Cem Yıldız", "Alfa"],
    ]);
    expect(result.data.availability).toEqual({ kind: "editable" });
    expect(result.data.period.title).toBe("Sprint 7 – Alfa");
  });

  it("offers only active people with the participant role who are outside the scope, and marks the ones removed before (AC6)", async () => {
    const result = await loadPeriodScope(PERIOD, makeDeps());
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.candidates.map((c) => [c.fullName, c.previouslyRemoved])).toEqual([
      ["Elif Demir", false],
      ["Oya Eski", true],
    ]);
  });

  it("never offers a mentor or anyone without the participant role", async () => {
    const result = await loadPeriodScope(PERIOD, makeDeps());
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.candidates.map((c) => c.participantId)).not.toContain(MENTOR);
  });

  it("does not offer a person whose participant role has expired or whose account is closed", async () => {
    const result = await loadPeriodScope(PERIOD, makeDeps());
    if (!result.ok) throw new Error("expected ok");
    const ids = result.data.candidates.map((c) => c.participantId);
    expect(ids).not.toContain(EXPIRED);
    expect(ids).not.toContain(OFF);
  });

  it("lists each person once even when they have several role rows", async () => {
    const deps = makeDeps({
      listParticipantRoleRows: vi.fn(async () => [
        roleRow(ELIF, "Elif", "Demir"),
        roleRow(ELIF, "Elif", "Demir", { expiresAt: "2027-01-01T00:00:00Z" }),
      ]),
    });
    const result = await loadPeriodScope(PERIOD, deps);
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.candidates.map((c) => c.participantId)).toEqual([ELIF]);
  });

  it("uses the period title when there is one", async () => {
    const result = await loadPeriodScope(PERIOD, makeDeps({ period: periodRow({ title: "Güz dönemi" }) }));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.period.title).toBe("Güz dönemi");
  });

  it("is read-only without candidates when the period is not active", async () => {
    const deps = makeDeps({ period: periodRow({ status: "closed" }) });
    const result = await loadPeriodScope(PERIOD, deps);
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.availability.kind).toBe("read-only");
    expect(result.data.candidates).toEqual([]);
    // Only the people in scope are read; the participant list is not carried to the page.
    expect(deps.listUsers).toHaveBeenCalledWith(expect.arrayContaining([ANA, CEM]));
    expect(deps.listParticipantRoleRows).not.toHaveBeenCalled();
  });

  it("does not read the participant list when the viewer cannot add", async () => {
    const deps = makeDeps({ canAdd: vi.fn(async () => false) });
    const result = await loadPeriodScope(PERIOD, deps);
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.candidates).toEqual([]);
    expect(result.data.canAdd).toBe(false);
    expect(deps.listParticipantRoleRows).not.toHaveBeenCalled();
  });

  it("returns an unsupported state for periods without scope and reads no scope rows", async () => {
    const deps = makeDeps({ period: periodRow({ source: "baseline_inventory" }) });
    const result = await loadPeriodScope(PERIOD, deps);
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.availability.kind).toBe("unsupported");
    expect(result.data.members).toEqual([]);
    expect(deps.listScopeRows).not.toHaveBeenCalled();
  });

  it("denies the page without read permission before touching data", async () => {
    const deps = makeDeps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." })) });
    const result = await loadPeriodScope(PERIOD, deps);
    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(deps.getPeriod).not.toHaveBeenCalled();
  });

  it("reports a missing or malformed period id as not found", async () => {
    expect(await loadPeriodScope("abc", makeDeps())).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.periodNotFound });
    expect(await loadPeriodScope(PERIOD, makeDeps({ period: null }))).toEqual({
      ok: false,
      message: PERIOD_SCOPE_MESSAGES.periodNotFound,
    });
  });

  it("logs unexpected errors and shows a generic message", async () => {
    const deps = makeDeps({ listScopeRows: vi.fn(async () => Promise.reject(new Error("db down"))) });
    const result = await loadPeriodScope(PERIOD, deps);
    expect(result).toEqual({ ok: false, message: PERIOD_SCOPE_MESSAGES.loadFailed });
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});
