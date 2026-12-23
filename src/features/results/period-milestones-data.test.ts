import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthResult, ServerClient } from "@/lib/auth/guard";
import type { Role } from "@/lib/auth/roles";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn<(allowed: readonly Role[]) => Promise<AuthResult>>(),
  connection: vi.fn<() => Promise<void>>(async () => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/lib/auth/guard", () => ({ requireRole: mocks.requireRole }));

import { getIterationMilestones } from "./period-milestones-data";

type Response = { data: unknown; error: { message: string } | null };

/** Answers per "schema.table"; records the filters. A thenable query that also has the filter methods. */
function fakeClient(responses: Record<string, Response>) {
  const calls: Record<string, string[]> = {};
  const client = {
    schema(schema: string) {
      return {
        from(table: string) {
          const key = `${schema}.${table}`;
          const log = (calls[key] = [] as string[]);
          const response = responses[key] ?? { data: [], error: null };
          const query = {
            select: (columns: string) => (log.push(`select ${columns}`), query),
            eq: (column: string, value: unknown) => (log.push(`eq ${column} ${String(value)}`), query),
            in: (column: string, values: unknown[]) => (log.push(`in ${column} ${values.join(",")}`), query),
            maybeSingle: () => Promise.resolve(response),
            then: (resolve: (value: Response) => unknown) => Promise.resolve(response).then(resolve),
          };
          return query;
        },
      };
    },
  };
  return { client: client as unknown as ServerClient, calls };
}

function signedIn(client: ServerClient) {
  mocks.requireRole.mockResolvedValue({ ok: true, user: { id: "pe", role: "program_ekibi" }, supabase: client });
}

const RESPONSES: Record<string, Response> = {
  "ortak.iterations": { data: { starts_on: "2026-12-01", ends_on: "2027-01-10" }, error: null },
  "ortak.sprints": {
    data: [
      { id: 1, starts_on: "2026-12-03", ends_on: "2026-12-17" },
      { id: 2, starts_on: "2026-12-05", ends_on: "2026-12-24" },
    ],
    error: null,
  },
  "deg360.periods": {
    data: [
      { id: "p1", sprint_id: 1, team_id: 10, source: "system", starts_at: "2026-11-30T21:00:00+00:00", ends_at: "2026-12-20T20:59:00+00:00" },
      { id: "p2", sprint_id: 2, team_id: 20, source: "system", starts_at: "2026-12-04T21:00:00+00:00", ends_at: "2027-01-10T20:59:00+00:00" },
    ],
    error: null,
  },
};

describe("getIterationMilestones (Efe, 21 Ara)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("computes the stages from the program period, its sprints and the given evaluations", async () => {
    const { client, calls } = fakeClient(RESPONSES);
    signedIn(client);

    const stages = await getIterationMilestones(97, ["p1", "p2"]);
    expect(stages.map((stage) => [stage.title, stage.startsOn, stage.endsOn])).toEqual([
      ["Ana envanter", "2026-12-01", null],
      ["1. iterasyon", "2026-12-01", "2026-12-03"],
      ["Sprint geliştirme", "2026-12-03", "2026-12-24"],
      ["Showcase", "2026-12-25", null],
      ["Değerlendirmeler", "2026-12-01", "2027-01-10"],
      ["Ana envanter", "2027-01-10", null],
    ]);
    expect(calls["ortak.iterations"]).toContain("eq id 97");
    expect(calls["ortak.sprints"]).toContain("eq iteration_id 97");
    expect(calls["deg360.periods"]).toContain("in id p1,p2");
    expect(calls["deg360.periods"]).toContain("eq source system");
    expect(calls["deg360.periods"]?.[0]).toContain("source");
    expect(mocks.requireRole).toHaveBeenCalledWith(["program_ekibi"]);
  });

  it("does not stretch Değerlendirmeler over inventories or imports of the same program period (O-1)", async () => {
    const withOthers: Record<string, Response> = {
      ...RESPONSES,
      "deg360.periods": {
        data: [
          ...(RESPONSES["deg360.periods"]!.data as unknown[]),
          // Start-of-term inventory before the program period, end-of-term inventory and an import after it.
          { id: "inv1", sprint_id: null, team_id: null, source: "baseline_inventory", starts_at: "2026-11-18T21:00:00+00:00", ends_at: "2026-11-25T20:59:00+00:00" },
          { id: "inv2", sprint_id: null, team_id: null, source: "end_inventory", starts_at: "2027-01-10T21:00:00+00:00", ends_at: "2027-01-20T20:59:00+00:00" },
          { id: "imp1", sprint_id: 2, team_id: 20, source: "peer_import", starts_at: "2026-11-01T21:00:00+00:00", ends_at: "2027-02-01T20:59:00+00:00" },
        ],
        error: null,
      },
    };
    const { client } = fakeClient(withOthers);
    signedIn(client);

    const stages = await getIterationMilestones(97, ["p1", "p2", "inv1", "inv2", "imp1"]);
    expect(stages.find((stage) => stage.title === "Değerlendirmeler")).toMatchObject({
      startsOn: "2026-12-01",
      endsOn: "2027-01-10",
    });
    // The program-start stage stays the only stage on its day: nothing begins before it.
    expect(stages.every((stage) => (stage.startsOn ?? "9999") >= "2026-12-01")).toBe(true);
  });

  it("returns no stages on a read error, without the program period or for another role", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn(fakeClient({ ...RESPONSES, "ortak.sprints": { data: null, error: { message: "boom" } } }).client);
    await expect(getIterationMilestones(97, ["p1"])).resolves.toEqual([]);

    signedIn(fakeClient({ ...RESPONSES, "ortak.iterations": { data: null, error: null } }).client);
    await expect(getIterationMilestones(97, ["p1"])).resolves.toEqual([]);

    mocks.requireRole.mockResolvedValueOnce({ ok: false, message: "Yetkin yok" } as AuthResult);
    await expect(getIterationMilestones(97, ["p1"])).resolves.toEqual([]);
  });

  it("does not query without a program period", async () => {
    await expect(getIterationMilestones(null, [])).resolves.toEqual([]);
    expect(mocks.requireRole).not.toHaveBeenCalled();
  });
});
