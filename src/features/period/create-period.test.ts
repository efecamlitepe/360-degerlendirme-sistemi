import { describe, expect, it, vi, type Mock } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  createPeriod,
  MESSAGES,
  type CreatePeriodDeps,
} from "./create-period";
import { RATER_TYPES } from "@/lib/rater-types";

// Fixed "now": 5 December 2026, 12:00 Turkey time.
const NOW = new Date("2026-12-05T09:00:00Z");
const USER_ID = "00000000-0000-4000-8000-000000000001";

const validInput = {
  sprintId: "12",
  teamId: "34",
  startsAt: "2026-12-07T09:00",
  endsAt: "2026-12-10T23:59",
};

function uniqueViolation() {
  return Object.assign(new Error("duplicate key value"), { code: "23505" });
}

type Deps = Required<CreatePeriodDeps>;
type FakeDeps = {
  authorize: Mock<Deps["authorize"]>;
  findOpenPeriod: Mock<Deps["findOpenPeriod"]>;
  hasOpenBaseline: Mock<Deps["hasOpenBaseline"]>;
  insertPeriod: Mock<Deps["insertPeriod"]>;
  now: Deps["now"];
  logError: Mock<Deps["logError"]>;
};

/** Fake deps for a signed-in user with permission and no open period. */
function fakeDeps(overrides: Partial<FakeDeps> = {}): FakeDeps {
  return {
    authorize: vi.fn<Deps["authorize"]>(async () => ({
      ok: true,
      userId: USER_ID,
    })),
    findOpenPeriod: vi.fn<Deps["findOpenPeriod"]>(async () => null),
    hasOpenBaseline: vi.fn<Deps["hasOpenBaseline"]>(async () => false),
    insertPeriod: vi.fn<Deps["insertPeriod"]>(async () => ({
      id: "new-period-id",
    })),
    now: () => NOW,
    logError: vi.fn<Deps["logError"]>(),
    ...overrides,
  };
}

describe("createPeriod", () => {
  it.each([
    AUTH_MESSAGES.notSignedIn,
    AUTH_MESSAGES.noRole,
    AUTH_MESSAGES.forbidden,
  ])(
    "returns the authorization denial message as-is (%s) and touches no period data",
    async (message) => {
      const deps = fakeDeps({
        authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message })),
      });

      const result = await createPeriod(validInput, deps);

      expect(result).toEqual({ ok: false, message });
      expect(deps.findOpenPeriod).not.toHaveBeenCalled();
      expect(deps.insertPeriod).not.toHaveBeenCalled();
      expect(deps.logError).not.toHaveBeenCalled();
    },
  );

  it("checks authorization before validating the input", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({
        ok: false,
        message: AUTH_MESSAGES.forbidden,
      })),
    });

    const result = await createPeriod({}, deps);

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(deps.findOpenPeriod).not.toHaveBeenCalled();
    expect(deps.insertPeriod).not.toHaveBeenCalled();
  });

  it("returns field errors for an invalid form", async () => {
    const deps = fakeDeps();

    const result = await createPeriod(
      { ...validInput, sprintId: "", endsAt: "2026-12-06T09:00" },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      message: MESSAGES.invalidForm,
      fieldErrors: {
        sprintId: ["Sprint seçimi zorunludur."],
        endsAt: ["Bitiş, başlangıçtan sonra olmalıdır."],
      },
    });
    expect(deps.findOpenPeriod).not.toHaveBeenCalled();
    expect(deps.insertPeriod).not.toHaveBeenCalled();
  });

  it("rejects sprint and team ids that are not positive whole numbers", async () => {
    const deps = fakeDeps();

    const result = await createPeriod(
      { ...validInput, sprintId: "sample-sprint-1", teamId: "0" },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      message: MESSAGES.invalidForm,
      fieldErrors: {
        sprintId: ["Geçerli bir sprint seç."],
        teamId: ["Geçerli bir ekip seç."],
      },
    });
    expect(deps.findOpenPeriod).not.toHaveBeenCalled();
    expect(deps.insertPeriod).not.toHaveBeenCalled();
  });

  it("uses the injected now for the past end date rule", async () => {
    const deps = fakeDeps();

    const result = await createPeriod(
      { ...validInput, startsAt: "2026-12-01T09:00", endsAt: "2026-12-05T11:59" },
      deps,
    );

    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { endsAt: ["Bitiş tarihi geçmişte olamaz."] },
    });
  });

  it("opens another evaluation while one is open: no open-period check, the database numbers it (Efe, 21 Ara)", async () => {
    const deps = fakeDeps({
      findOpenPeriod: vi.fn<Deps["findOpenPeriod"]>(async () => ({ id: "existing-period-id" })),
    });

    const result = await createPeriod(validInput, deps);

    expect(result).toEqual({ ok: true, data: { id: "new-period-id" } });
    expect(deps.findOpenPeriod).not.toHaveBeenCalled();
    expect(deps.insertPeriod.mock.calls[0][0]).not.toHaveProperty("round");
  });

  it("saves an import period without sprint, team or the one-open-period check (US 2.2.1)", async () => {
    const deps = fakeDeps();

    const result = await createPeriod(
      { ...validInput, source: "peer_import", title: " 2025 Güz akran ", sprintId: "", teamId: "" },
      deps,
    );

    expect(result).toEqual({ ok: true, data: { id: "new-period-id" } });
    expect(deps.findOpenPeriod).not.toHaveBeenCalled();
    expect(deps.insertPeriod.mock.calls[0][0]).toStrictEqual({
      source: "peer_import",
      sprint_id: null,
      team_id: null,
      title: "2025 Güz akran",
      starts_at: "2026-12-07T06:00:00.000Z",
      ends_at: "2026-12-10T20:59:00.000Z",
      created_by: USER_ID,
    });
  });

  it("saves the optional title of a system period (sprint wizard, 042 EK 8)", async () => {
    const deps = fakeDeps();

    const result = await createPeriod({ ...validInput, title: " Sprint 1 · Divizyon Günlüğü " }, deps);

    expect(result).toEqual({ ok: true, data: { id: "new-period-id" } });
    expect(deps.insertPeriod.mock.calls[0][0].title).toBe("Sprint 1 · Divizyon Günlüğü");
  });

  it("keeps a system period's title empty without one, and limits its length", async () => {
    const empty = fakeDeps();
    await createPeriod({ ...validInput, title: "" }, empty);
    expect(empty.insertPeriod.mock.calls[0][0].title).toBeNull();

    const long = fakeDeps();
    const result = await createPeriod({ ...validInput, title: "x".repeat(121) }, long);
    expect(result).toMatchObject({ ok: false, fieldErrors: { title: [expect.any(String)] } });
    expect(long.insertPeriod).not.toHaveBeenCalled();
  });

  it.each(["baseline_inventory", "end_inventory"] as const)(
    "saves an inventory period with self assignments only (%s)",
    async (source) => {
      const deps = fakeDeps();

      const result = await createPeriod({ ...validInput, source, relationGroups: [], peerCount: "" }, deps);

      expect(result).toEqual({ ok: true, data: { id: "new-period-id" } });
      expect(deps.findOpenPeriod).toHaveBeenCalledWith(12, 34, source);
      expect(deps.insertPeriod.mock.calls[0][0]).toStrictEqual({
        source,
        sprint_id: 12,
        team_id: 34,
        title: null,
        starts_at: "2026-12-07T06:00:00.000Z",
        ends_at: "2026-12-10T20:59:00.000Z",
        assignment_rater_types: ["self"],
        created_by: USER_ID,
      });
    },
  );

  it("opens the end inventory only after the sprint's baseline is closed", async () => {
    const hasOpenBaseline = vi.fn<Deps["hasOpenBaseline"]>(async () => true);
    const deps = fakeDeps({ hasOpenBaseline });
    expect(await createPeriod({ ...validInput, source: "end_inventory" }, deps)).toEqual({ ok: false, message: MESSAGES.baselineOpen });
    expect(hasOpenBaseline).toHaveBeenCalledWith(12);
    expect(deps.insertPeriod).not.toHaveBeenCalled();
    // Another squad's open baseline does not stop a baseline.
    expect((await createPeriod({ ...validInput, source: "baseline_inventory" }, deps)).ok).toBe(true);
  });

  it("rejects a second inventory of the same kind, found first or stopped by the index (AC5)", async () => {
    const expected = { ok: false, message: MESSAGES.inventoryConflict, existingPeriodId: "other" };
    const input = { ...validInput, source: "end_inventory" };

    const found = fakeDeps({ findOpenPeriod: vi.fn<Deps["findOpenPeriod"]>(async () => ({ id: "other" })) });
    expect(await createPeriod(input, found)).toEqual(expected);
    expect(found.insertPeriod).not.toHaveBeenCalled();

    const raced = fakeDeps({
      findOpenPeriod: vi
        .fn<Deps["findOpenPeriod"]>()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: "other" }),
      insertPeriod: vi.fn<Deps["insertPeriod"]>(async () => {
        throw uniqueViolation();
      }),
    });
    expect(await createPeriod(input, raced)).toEqual(expected);
  });

  it("saves the period with userId from authorize and returns its id", async () => {
    const authorizedUserId = "00000000-0000-4000-8000-000000000099";
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({
        ok: true,
        userId: authorizedUserId,
      })),
    });

    const result = await createPeriod(validInput, deps);

    expect(result).toEqual({ ok: true, data: { id: "new-period-id" } });
    expect(deps.insertPeriod).toHaveBeenCalledTimes(1);
    // Turkey time (UTC+3) is stored as UTC; ids are numbers; no status.
    expect(deps.insertPeriod.mock.calls[0][0]).toStrictEqual({
      source: "system",
      sprint_id: 12,
      team_id: 34,
      title: null,
      starts_at: "2026-12-07T06:00:00.000Z",
      ends_at: "2026-12-10T20:59:00.000Z",
      assignment_rater_types: [...RATER_TYPES],
      peer_count: 4,
      created_by: authorizedUserId,
    });
  });

  it("maps chosen relation groups and peerCount for system periods", async () => {
    const deps = fakeDeps();

    const result = await createPeriod(
      {
        ...validInput,
        relationGroups: ["self", "mentor", "program_team"],
        peerCount: "5",
      },
      deps,
    );

    expect(result).toEqual({ ok: true, data: { id: "new-period-id" } });
    expect(deps.insertPeriod.mock.calls[0][0]).toMatchObject({
      assignment_rater_types: [
        "self",
        "mentor",
        "member_to_mentor",
        "program_team",
        "member_to_program_team",
      ],
      peer_count: 5,
    });
  });

  it("rejects system period when no relation group is selected or peerCount is out of 1..20", async () => {
    const deps = fakeDeps();

    const emptyRelations = await createPeriod(
      { ...validInput, relationGroups: [] },
      deps,
    );
    expect(emptyRelations).toEqual({
      ok: false,
      message: MESSAGES.invalidForm,
      fieldErrors: {
        relationGroups: ["En az bir değerlendirme ilişkisi seç."],
      },
    });

    const lowPeerCount = await createPeriod(
      { ...validInput, relationGroups: ["peer"], peerCount: "0" },
      deps,
    );
    expect(lowPeerCount).toEqual({
      ok: false,
      message: MESSAGES.invalidForm,
      fieldErrors: {
        peerCount: ["Akran sayısı en az 1 olmalıdır."],
      },
    });
    expect(deps.insertPeriod).not.toHaveBeenCalled();
  });

  it("saves trimmed sprint and team ids as numbers", async () => {
    const deps = fakeDeps();

    await createPeriod({ ...validInput, sprintId: "  12 ", teamId: " 34" }, deps);

    expect(deps.insertPeriod.mock.calls[0][0]).toMatchObject({ sprint_id: 12, team_id: 34 });
  });

  it("a 23505 on a system period (should not happen: the database numbers rounds) is a try-again message", async () => {
    const deps = fakeDeps({
      insertPeriod: vi.fn<Deps["insertPeriod"]>(async () => {
        throw Object.assign(new Error("duplicate key value"), { code: "23505" });
      }),
    });

    const result = await createPeriod(validInput, deps);

    expect(result).toEqual({ ok: false, message: MESSAGES.conflict });
    expect(deps.insertPeriod).toHaveBeenCalledTimes(1);
  });

  it("hides unexpected insert errors behind a generic message and logs them", async () => {
    const error = Object.assign(new Error("relation does not exist"), {
      code: "42P01",
    });
    const deps = fakeDeps({
      insertPeriod: vi.fn<Deps["insertPeriod"]>(async () => {
        throw error;
      }),
    });

    const result = await createPeriod(validInput, deps);

    expect(result).toEqual({ ok: false, message: MESSAGES.unexpected });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });

  it("hides unexpected errors thrown by authorize behind a generic message and logs them", async () => {
    const error = new Error("auth down");
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => {
        throw error;
      }),
    });

    expect(await createPeriod(validInput, deps)).toEqual({
      ok: false,
      message: MESSAGES.unexpected,
    });
    expect(deps.logError).toHaveBeenCalledWith(error);
    expect(deps.findOpenPeriod).not.toHaveBeenCalled();
    expect(deps.insertPeriod).not.toHaveBeenCalled();
  });
});
