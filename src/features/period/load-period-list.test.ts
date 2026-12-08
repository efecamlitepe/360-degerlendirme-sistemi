import { describe, expect, it, vi, type Mock } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  LIST_MESSAGES,
  loadPeriodList,
  type LoadPeriodListDeps,
  type PeriodRow,
} from "./load-period-list";

type Deps = Required<LoadPeriodListDeps>;
type FakeDeps = { [K in keyof Deps]: Mock<Deps[K]> };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function periodRow(overrides: Partial<PeriodRow> = {}): PeriodRow {
  return {
    id: "period-1",
    sprintId: 1,
    teamId: 10,
    title: null,
    startsAt: "2026-12-07T06:00:00+00:00",
    endsAt: "2026-12-10T20:59:00+00:00",
    status: "draft",
    resultStatus: "pending",
    ...overrides,
  };
}

/** Fake deps for a signed-in user who may read periods. */
function fakeDeps(overrides: Partial<FakeDeps> = {}): FakeDeps {
  return {
    authorize: vi.fn<Deps["authorize"]>(async () => ({
      ok: true,
      userId: "sample-user",
    })),
    listPeriods: vi.fn<Deps["listPeriods"]>(async () => [
      periodRow({ id: "old", sprintId: 1, teamId: 10, startsAt: "2026-10-05T06:00:00+00:00", status: "closed", resultStatus: "published" }),
      periodRow({ id: "new", sprintId: 2, teamId: 11, startsAt: "2026-12-07T06:00:00+00:00", status: "active" }),
      periodRow({ id: "imported", sprintId: null, teamId: null, title: "2025 envanteri", startsAt: "2025-06-01T06:00:00+00:00", status: "closed", resultStatus: "approved" }),
      periodRow({ id: "unknown-ids", sprintId: 99, teamId: 98, startsAt: "2026-11-02T06:00:00+00:00", status: "closed" }),
    ]),
    listSprints: vi.fn<Deps["listSprints"]>(async () => [
      { id: 1, name: "Sprint 1", startsOn: "2026-10-05" },
      { id: 2, name: "Sprint 2", startsOn: "2026-12-07" },
    ]),
    listTeams: vi.fn<Deps["listTeams"]>(async () => [
      { id: 11, name: "Çınar" },
      { id: 10, name: "Ceviz" },
    ]),
    canUpdatePeriods: vi.fn<Deps["canUpdatePeriods"]>(async () => true),
    logError: vi.fn<Deps["logError"]>(),
    ...overrides,
  };
}

describe("loadPeriodList", () => {
  it.each([
    AUTH_MESSAGES.notSignedIn,
    AUTH_MESSAGES.noRole,
    AUTH_MESSAGES.forbidden,
  ])(
    "returns the authorization denial message as-is (%s) and reads nothing",
    async (message) => {
      const deps = fakeDeps({
        authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message })),
      });

      const result = await loadPeriodList({}, deps);

      expect(result).toEqual({ ok: false, message });
      expect(deps.listPeriods).not.toHaveBeenCalled();
      expect(deps.listSprints).not.toHaveBeenCalled();
      expect(deps.listTeams).not.toHaveBeenCalled();
      expect(deps.logError).not.toHaveBeenCalled();
    },
  );

  it("hides unexpected errors thrown by authorize behind a generic message and logs them", async () => {
    const error = new Error("auth down");
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => {
        throw error;
      }),
    });

    const result = await loadPeriodList({}, deps);

    expect(result).toEqual({ ok: false, message: LIST_MESSAGES.unexpected });
    expect(deps.listPeriods).not.toHaveBeenCalled();
    expect(deps.listSprints).not.toHaveBeenCalled();
    expect(deps.listTeams).not.toHaveBeenCalled();
    expect(deps.logError).toHaveBeenCalledWith(error);
  });

  it("passes known filters to the database query and returns appliedFilters", async () => {
    const deps = fakeDeps();
    const filters = { sprintId: 2, teamId: 11, status: "active" as const };

    const result = await loadPeriodList(filters, deps);

    expect(deps.listPeriods).toHaveBeenCalledWith(filters);
    expect(result).toMatchObject({ ok: true, data: { appliedFilters: filters } });
  });

  it("ignores sprint and team filter ids that are not in the option lists", async () => {
    const deps = fakeDeps();

    const partial = await loadPeriodList(
      { sprintId: 999, teamId: 11, status: "active" },
      deps,
    );
    expect(deps.listPeriods).toHaveBeenLastCalledWith({
      teamId: 11,
      status: "active",
    });
    expect(partial).toMatchObject({
      ok: true,
      data: { appliedFilters: { teamId: 11, status: "active" } },
    });

    const none = await loadPeriodList({ sprintId: 999, teamId: 888 }, deps);
    expect(deps.listPeriods).toHaveBeenLastCalledWith({});
    expect(none).toMatchObject({
      ok: true,
      data: { appliedFilters: {} },
    });
  });

  it.each([{}, { status: "active" as const }])(
    "reads periods, sprints and teams in parallel when no sprint or team filter is set: %j",
    async (filters) => {
      const periods = deferred<PeriodRow[]>();
      const sprints = deferred<Awaited<ReturnType<Deps["listSprints"]>>>();
      const teams = deferred<Awaited<ReturnType<Deps["listTeams"]>>>();
      const firstQueryStarted = deferred<void>();
      const deps = fakeDeps({
        listPeriods: vi.fn<Deps["listPeriods"]>(() => {
          firstQueryStarted.resolve();
          return periods.promise;
        }),
        listSprints: vi.fn<Deps["listSprints"]>(() => {
          firstQueryStarted.resolve();
          return sprints.promise;
        }),
        listTeams: vi.fn<Deps["listTeams"]>(() => {
          firstQueryStarted.resolve();
          return teams.promise;
        }),
      });

      const pending = loadPeriodList(filters, deps);
      await firstQueryStarted.promise;

      // All three queries are in flight at once before any of them resolves.
      expect(deps.listPeriods).toHaveBeenCalledWith(filters);
      expect(deps.listSprints).toHaveBeenCalledTimes(1);
      expect(deps.listTeams).toHaveBeenCalledTimes(1);
      expect(deps.listPeriods.mock.invocationCallOrder[0]).toBeLessThanOrEqual(
        deps.listSprints.mock.invocationCallOrder[0]!,
      );

      periods.resolve([
        periodRow({ id: "new", sprintId: 2, teamId: 11, status: "active" }),
      ]);
      sprints.resolve([{ id: 2, name: "Sprint 2", startsOn: "2026-12-07" }]);
      teams.resolve([{ id: 11, name: "Çınar" }]);

      const result = await pending;
      expect(result).toMatchObject({
        ok: true,
        data: {
          appliedFilters: filters,
          periods: [{ id: "new", sprintName: "Sprint 2", teamName: "Çınar" }],
        },
      });
    },
  );

  it.each([
    {
      filters: { sprintId: 999, status: "active" as const },
      expected: { status: "active" as const },
    },
    {
      filters: { teamId: 888 },
      expected: {},
    },
    {
      filters: { sprintId: 999, teamId: 11, status: "active" as const },
      expected: { teamId: 11, status: "active" as const },
    },
  ])(
    "waits for sprint/team lists and cleans filters before calling listPeriods: %j",
    async ({ filters, expected }) => {
      const sprints = deferred<Awaited<ReturnType<Deps["listSprints"]>>>();
      const teams = deferred<Awaited<ReturnType<Deps["listTeams"]>>>();
      const listsStarted = deferred<void>();
      const deps = fakeDeps({
        listSprints: vi.fn<Deps["listSprints"]>(() => {
          listsStarted.resolve();
          return sprints.promise;
        }),
        listTeams: vi.fn<Deps["listTeams"]>(() => teams.promise),
      });

      const pending = loadPeriodList(filters, deps);
      await listsStarted.promise;

      expect(deps.listPeriods).not.toHaveBeenCalled();

      sprints.resolve([{ id: 1, name: "Sprint 1", startsOn: "2026-10-05" }]);
      teams.resolve([{ id: 11, name: "Çınar" }]);

      const result = await pending;
      expect(deps.listPeriods).toHaveBeenCalledWith(expected);
      expect(result).toMatchObject({
        ok: true,
        data: { appliedFilters: expected },
      });
    },
  );

  it("returns periods newest first with names and screen statuses", async () => {
    const result = await loadPeriodList({}, fakeDeps());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.periods).toEqual([
      {
        id: "new",
        sprintName: "Sprint 2",
        teamName: "Çınar",
        startsAt: "2026-12-07T06:00:00+00:00",
        endsAt: "2026-12-10T20:59:00+00:00",
        status: "active",
      },
      {
        id: "unknown-ids",
        sprintName: "—",
        teamName: "—",
        startsAt: "2026-11-02T06:00:00+00:00",
        endsAt: "2026-12-10T20:59:00+00:00",
        status: "closed",
      },
      {
        id: "old",
        sprintName: "Sprint 1",
        teamName: "Ceviz",
        startsAt: "2026-10-05T06:00:00+00:00",
        endsAt: "2026-12-10T20:59:00+00:00",
        status: "published",
      },
      {
        id: "imported",
        sprintName: "2025 envanteri",
        teamName: "—",
        startsAt: "2025-06-01T06:00:00+00:00",
        endsAt: "2026-12-10T20:59:00+00:00",
        status: "approved",
      },
    ]);
  });

  it("shows title in the Sprint column only when sprintId is null and title is non-empty", async () => {
    const deps = fakeDeps({
      listPeriods: vi.fn<Deps["listPeriods"]>(async () => [
        periodRow({
          id: "imported-with-title",
          sprintId: null,
          teamId: null,
          title: "2025 envanteri",
          startsAt: "2026-04-01T06:00:00+00:00",
        }),
        periodRow({
          id: "imported-blank-title",
          sprintId: null,
          teamId: null,
          title: "   ",
          startsAt: "2026-03-01T06:00:00+00:00",
        }),
        periodRow({
          id: "imported-no-title",
          sprintId: null,
          teamId: null,
          title: null,
          startsAt: "2026-02-01T06:00:00+00:00",
        }),
        periodRow({
          id: "sprint-known-with-title",
          sprintId: 1,
          teamId: 10,
          title: "Eski başlık",
          startsAt: "2026-01-15T06:00:00+00:00",
        }),
        periodRow({
          id: "sprint-unknown-with-title",
          sprintId: 99,
          teamId: 10,
          title: "Eski başlık",
          startsAt: "2026-01-01T06:00:00+00:00",
        }),
      ]),
    });

    const result = await loadPeriodList({}, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      result.data.periods.map(({ id, sprintName, teamName }) => ({
        id,
        sprintName,
        teamName,
      })),
    ).toEqual([
      { id: "imported-with-title", sprintName: "2025 envanteri", teamName: "—" },
      { id: "imported-blank-title", sprintName: "—", teamName: "—" },
      { id: "imported-no-title", sprintName: "—", teamName: "—" },
      { id: "sprint-known-with-title", sprintName: "Sprint 1", teamName: "Ceviz" },
      { id: "sprint-unknown-with-title", sprintName: "—", teamName: "Ceviz" },
    ]);
  });

  it("returns sorted sprint and team options for the filters", async () => {
    const result = await loadPeriodList({}, fakeDeps());

    expect(result).toMatchObject({
      ok: true,
      data: {
        sprints: [
          { id: "2", name: "Sprint 2" },
          { id: "1", name: "Sprint 1" },
        ],
        teams: [
          { id: "10", name: "Ceviz" },
          { id: "11", name: "Çınar" },
        ],
      },
    });
  });

  it("returns an empty list as it is (the page shows its own message)", async () => {
    const result = await loadPeriodList(
      {},
      fakeDeps({ listPeriods: vi.fn<Deps["listPeriods"]>(async () => []) }),
    );

    expect(result).toMatchObject({ ok: true, data: { periods: [] } });
  });

  it("hides unexpected errors behind a generic message and logs them", async () => {
    const error = new Error("relation does not exist");
    const deps = fakeDeps({
      listPeriods: vi.fn<Deps["listPeriods"]>(async () => {
        throw error;
      }),
    });

    const result = await loadPeriodList({}, deps);

    expect(result).toEqual({ ok: false, message: LIST_MESSAGES.unexpected });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });

  it("shows a bad status combination as unknown, logs it, and keeps the rest of the list", async () => {
    const deps = fakeDeps({
      listPeriods: vi.fn<Deps["listPeriods"]>(async () => [
        periodRow({ id: "ok", startsAt: "2026-12-07T06:00:00+00:00", status: "active" }),
        periodRow({
          id: "bad",
          startsAt: "2026-11-01T06:00:00+00:00",
          status: "draft",
          resultStatus: "published",
        }),
      ]),
    });

    const result = await loadPeriodList({}, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.periods.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: "ok", status: "active" },
      { id: "bad", status: "unknown" },
    ]);
    expect(deps.logError).toHaveBeenCalledTimes(1);
    const logged = (deps.logError as Mock).mock.calls[0][0] as Error;
    expect(logged.message).toContain("bad");
    expect(logged.message).toContain("status=draft");
    expect(logged.message).toContain("result_status=published");
  });

  it.each([
    { status: "active", resultStatus: "approved" },
    { status: "archived", resultStatus: "pending" },
    { status: "closed", resultStatus: "rejected" },
  ])(
    "shows $status + $resultStatus as unknown without failing the list",
    async ({ status, resultStatus }) => {
      const deps = fakeDeps({
        listPeriods: vi.fn<Deps["listPeriods"]>(async () => [
          periodRow({ status, resultStatus }),
        ]),
      });

      const result = await loadPeriodList({}, deps);

      expect(result).toMatchObject({ ok: true, data: { periods: [{ status: "unknown" }] } });
      expect(deps.logError).toHaveBeenCalledTimes(1);
    },
  );
});

describe("loadPeriodList close permission (US 1.4.3)", () => {
  it("tells the list whether the person may close active periods", async () => {
    expect(await loadPeriodList({}, fakeDeps())).toMatchObject({ ok: true, data: { canClosePeriods: true } });

    const noUpdate = fakeDeps({ canUpdatePeriods: vi.fn<Deps["canUpdatePeriods"]>(async () => false) });
    expect(await loadPeriodList({}, noUpdate)).toMatchObject({ ok: true, data: { canClosePeriods: false } });
  });

  it("does not check the close permission when reading is denied", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });

    expect((await loadPeriodList({}, deps)).ok).toBe(false);
    expect(deps.canUpdatePeriods).not.toHaveBeenCalled();
  });

  it("shows the generic message when the permission check fails", async () => {
    const error = new Error("rpc down");
    const deps = fakeDeps({ canUpdatePeriods: vi.fn<Deps["canUpdatePeriods"]>(async () => Promise.reject(error)) });

    expect(await loadPeriodList({}, deps)).toEqual({ ok: false, message: LIST_MESSAGES.unexpected });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});
