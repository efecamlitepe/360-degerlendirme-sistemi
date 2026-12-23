import { describe, expect, it, vi } from "vitest";

import { buildWizardSprints, loadSprintWizard, SPRINT_WIZARD_MESSAGES, type LoadSprintWizardDeps } from "./sprint-wizard-load";

const SPRINTS = [
  { id: 12, name: "Program İzleme", startsOn: "2026-12-28", endsOn: "2027-01-08" },
  { id: 11, name: "Marketplace", startsOn: "2026-12-14", endsOn: "2026-12-25" },
  { id: 13, name: "Yeni Sprint", startsOn: "2027-01-11", endsOn: "2027-01-22" },
];
const PERIODS = [
  { id: "p-11-0", sprintId: 11, teamId: 1, status: "closed", resultStatus: "published", round: 1 },
  { id: "p-11-1", sprintId: 11, teamId: 1, status: "active", resultStatus: "pending", round: 2 },
  { id: "p-11-2", sprintId: 11, teamId: 2, status: "closed", resultStatus: "pending", round: 1 },
  { id: "p-12-1", sprintId: 12, teamId: 1, status: "draft", resultStatus: "pending", round: 1 },
];
const SQUADS = [
  { id: 1, name: "Divizyon Günlüğü" },
  { id: 2, name: "360° Değerlendirme" },
  { id: 9, name: "Seed Ekip" },
];
const MEMBERS = [
  { squadId: 1, userId: "u1", memberRole: "uye" },
  { squadId: 1, userId: "u2", memberRole: "uye" },
  { squadId: 1, userId: "u3", memberRole: "uye" },
  { squadId: 2, userId: "u4", memberRole: "uye" },
  { squadId: 2, userId: "m2", memberRole: "mentor" },
];
const RATERS = [
  { periodId: "p-11-1", raterType: "mentor", raterId: "m1" },
  { periodId: "p-11-1", raterType: "mentor", raterId: "m1" },
  { periodId: "p-11-1", raterType: "lead", raterId: "u1" },
];
const USERS = [
  { id: "m1", name: "Demo", surname: "Hesap" },
  { id: "m2", name: "Ayşe", surname: "Kaya" },
];

describe("buildWizardSprints", () => {
  const sprints = buildWizardSprints({ sprints: SPRINTS, periods: PERIODS, squads: SQUADS, members: MEMBERS, raters: RATERS, users: USERS });

  it("orders the sprints by start and numbers them", () => {
    expect(sprints.map((s) => [s.id, s.code])).toEqual([
      [11, "SPR-01"],
      [12, "SPR-02"],
      [13, "SPR-03"],
    ]);
  });

  it("050 EK 1: adds the squad named like the sprint even without a period, so its participants count", async () => {
    const { sprintOwnParticipantCount } = await import("./sprint-wizard");
    const withOwnSquad = buildWizardSprints({
      sprints: SPRINTS,
      periods: PERIODS,
      squads: [...SQUADS, { id: 30, name: "Yeni Sprint" }],
      members: [...MEMBERS, { squadId: 30, userId: "u7", memberRole: "uye" }, { squadId: 30, userId: "u8", memberRole: "uye" }],
      raters: RATERS,
      users: USERS,
    });
    const fresh = withOwnSquad.find((sprint) => sprint.id === 13)!;
    expect(fresh.squads.map((squad) => squad.teamId)).toContain(30);
    expect(sprintOwnParticipantCount(fresh)).toBe(2);
  });

  it("gives each sprint its shared status", () => {
    expect(sprints.map((s) => s.status)).toEqual(["active", "draft", "none"]);
  });

  it("takes leads and mentors from the existing period, else from squad members", () => {
    const [marketplace] = sprints;
    expect(marketplace.squads).toEqual([
      {
        teamId: 1,
        teamName: "Divizyon Günlüğü",
        participantCount: 3,
        leadCount: 1,
        mentorNames: ["Demo Hesap"],
        // Two evaluations (one still active): the new one is the 3rd, leads from the latest.
        existingCount: 2,
        openCount: 1,
        nextRound: 3,
      },
      {
        teamId: 2,
        teamName: "360° Değerlendirme",
        participantCount: 1,
        leadCount: 0,
        mentorNames: ["Ayşe Kaya"],
        existingCount: 1,
        openCount: 0,
        nextRound: 2,
      },
    ]);
  });

  it("uses the program period's squads for a sprint without periods", () => {
    const fresh = sprints[2];
    expect(fresh.squads.map((s) => [s.teamId, s.existingCount, s.nextRound])).toEqual([
      [1, 0, 1],
      [2, 0, 1],
    ]);
  });

  it("falls back to squads with members when the program period has no period yet", () => {
    const [only] = buildWizardSprints({ sprints: [SPRINTS[2]], periods: [], squads: SQUADS, members: MEMBERS, raters: [], users: [] });
    expect(only.squads.map((s) => s.teamId)).toEqual([1, 2]);
  });
});

function deps(overrides: Partial<LoadSprintWizardDeps> = {}): LoadSprintWizardDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const, userId: "u" })),
    listIterations: vi.fn(async () => [{ id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-09-01", endsOn: "2027-01-31" }]),
    listSprints: vi.fn(async () => SPRINTS),
    listPeriods: vi.fn(async () => PERIODS),
    listSquads: vi.fn(async () => SQUADS),
    listActiveMembers: vi.fn(async () => MEMBERS),
    listLeadAndMentorRaters: vi.fn(async () => RATERS),
    listUsers: vi.fn(async () => USERS),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("loadSprintWizard", () => {
  const NOW = new Date("2026-12-20T09:00:00.000Z");

  it("checks permission before any data", async () => {
    const d = deps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Yetkin yok." })) });
    expect(await loadSprintWizard(d, undefined, NOW)).toEqual({ ok: false, message: "Yetkin yok." });
    expect(d.listIterations).not.toHaveBeenCalled();
    expect(d.listSprints).not.toHaveBeenCalled();
  });

  it("returns the iteration and its sprints", async () => {
    const d = deps();
    const result = await loadSprintWizard(d, undefined, NOW);
    expect(result.ok && result.data.iteration).toEqual({ id: 8, name: "Güz 2026 Dönemi" });
    expect(result.ok && result.data.sprints).toHaveLength(3);
    expect(d.listSprints).toHaveBeenCalledWith(8);
    expect(d.listUsers).toHaveBeenCalledWith(expect.arrayContaining(["m1", "m2"]));
  });

  it("returns no sprints without an iteration", async () => {
    const result = await loadSprintWizard(deps({ listIterations: async () => [] }), undefined, NOW);
    expect(result).toEqual({ ok: true, data: { iteration: null, sprints: [] } });
  });

  it("logs an unexpected error and shows a generic message", async () => {
    const error = new Error("db");
    const d = deps({ listPeriods: async () => Promise.reject(error) });
    expect(await loadSprintWizard(d, undefined, NOW)).toEqual({ ok: false, message: SPRINT_WIZARD_MESSAGES.unexpected });
    expect(d.logError).toHaveBeenCalledWith(error);
  });
});
