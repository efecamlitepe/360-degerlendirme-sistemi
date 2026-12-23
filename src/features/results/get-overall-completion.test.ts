import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthResult, ServerClient } from "@/lib/auth/guard";
import type { Role } from "@/lib/auth/roles";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn<
    (
      allowed: readonly Role[],
      options?: { supabase?: ServerClient; audit?: { resource?: string; periodId?: unknown } },
    ) => Promise<AuthResult>
  >(),
  createClient: vi.fn<() => Promise<ServerClient>>(),
  connection: vi.fn<() => Promise<void>>(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

vi.mock("@/lib/auth/guard", () => ({
  requireRole: mocks.requireRole,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import { getOverallCompletion } from "./get-overall-completion";

type RecordedCall = [string, ...unknown[]];

// Acts like PostgREST: `.range(from, to)` returns only that slice of the rows,
// and a server cap (`maxRows`, Supabase's default 1000) cuts each answer.
function createQueryStub(
  result: { data?: unknown; error: null },
  calls: RecordedCall[],
  maxRows = 1000,
) {
  const builder: Record<string, unknown> = {};
  let range: [number, number] | null = null;
  for (const method of ["select", "eq", "neq", "is", "in", "order"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.range = (from: number, to: number) => {
    calls.push(["range", from, to]);
    range = [from, to];
    return builder;
  };
  builder.then = (onFulfilled: (value: typeof result) => unknown) => {
    const rows = Array.isArray(result.data) ? result.data : [];
    const [from, to] = range ?? [0, rows.length - 1];
    const page = rows.slice(from, Math.min(to + 1, from + maxRows));
    return Promise.resolve({ ...result, data: page }).then(onFulfilled);
  };
  return builder;
}

describe("getOverallCompletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
    mocks.requireRole.mockResolvedValue({
      ok: true,
      user: { id: "team-1", role: "program_ekibi" },
      supabase: {} as ServerClient,
    });
  });

  it("queries active assignments with removed_at IS NULL and computes overall, team, and per-person lists by relation", async () => {
    const queryCalls: { schema: string; table: string; calls: RecordedCall[] }[] = [];

    const fakeSupabase = {
      schema: (schema: string) => ({
        from: (table: string) => {
          const calls: RecordedCall[] = [];
          queryCalls.push({ schema, table, calls });

          if (schema === "deg360" && table === "periods") {
            return createQueryStub(
              {
                data: [
                  {
                    id: "p-1",
                    title: "Sprint 14",
                    status: "active",
                    starts_at: "2026-12-01T09:00:00.000Z",
                  },
                ],
                error: null,
              },
              calls,
            );
          }

          if (schema === "deg360" && table === "assignments") {
            return createQueryStub(
              {
                data: [
                  {
                    rater_id: "u-1",
                    rater_team_id: 1,
                    status: "completed",
                    rater_type: "self",
                    removed_at: null,
                    last_reminded_at: null,
                  },
                  {
                    rater_id: "u-1",
                    rater_team_id: 1,
                    status: "pending",
                    rater_type: "teammate",
                    removed_at: null,
                    last_reminded_at: "2026-12-06T09:00:00.000Z",
                  },
                  {
                    rater_id: "u-2",
                    rater_team_id: 1,
                    status: "completed",
                    rater_type: "self",
                    removed_at: null,
                    last_reminded_at: null,
                  },
                ],
                error: null,
              },
              calls,
            );
          }

          if (schema === "deg360" && table === "notifications") {
            return createQueryStub(
              {
                data: [
                  {
                    user_id: "u-1",
                    created_at: "2026-12-07T10:30:00.000Z",
                  },
                ],
                error: null,
              },
              calls,
            );
          }

          if (schema === "ortak" && table === "squads") {
            return createQueryStub(
              {
                data: [
                  { id: 1, name: "Squad 02" },
                  { id: 2, name: "Squad 03" },
                ],
                error: null,
              },
              calls,
            );
          }

          if (schema === "ortak" && table === "users") {
            return createQueryStub(
              {
                data: [
                  { id: "u-1", name: "Ada", surname: "Yılmaz" },
                  { id: "u-2", name: "Deniz", surname: "Kaya" },
                ],
                error: null,
              },
              calls,
            );
          }

          throw new Error(`Unexpected query: ${schema}.${table}`);
        },
      }),
    } as unknown as ServerClient;

    mocks.createClient.mockResolvedValue(fakeSupabase);

    const result = await getOverallCompletion("p-1");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.completion).toEqual({
        assigned: 3,
        completed: 2,
        remaining: 1,
        percent: 67,
      });
      expect(result.data.teamCompletions).toEqual([
        {
          teamId: 1,
          teamName: "Squad 02",
          completion: { assigned: 3, completed: 2, remaining: 1, percent: 67 },
        },
        {
          teamId: 2,
          teamName: "Squad 03",
          completion: { assigned: 0, completed: 0, remaining: 0, percent: null },
        },
      ]);
      expect(result.data.participantsByTeam).toEqual([
        {
          teamId: 1,
          teamName: "Squad 02",
          completion: { assigned: 3, completed: 2, remaining: 1, percent: 67 },
          participants: [
            {
              userId: "u-1",
              userName: "Ada Yılmaz",
              completed: 1,
              total: 2,
              byRaterType: [
                { raterType: "self", label: "Öz", completed: 1, total: 1 },
                { raterType: "teammate", label: "Akran", completed: 0, total: 1 },
              ],
              lastRemindedAt: "2026-12-07T10:30:00.000Z",
            },
            {
              userId: "u-2",
              userName: "Deniz Kaya",
              completed: 1,
              total: 1,
              byRaterType: [{ raterType: "self", label: "Öz", completed: 1, total: 1 }],
              lastRemindedAt: null,
            },
          ],
        },
      ]);
    }

    const assignmentQuery = queryCalls.find(
      (q) => q.schema === "deg360" && q.table === "assignments",
    );
    expect(assignmentQuery).toBeDefined();
    expect(assignmentQuery?.calls).toContainEqual(["eq", "period_id", "p-1"]);
    expect(assignmentQuery?.calls).toContainEqual(["is", "removed_at", null]);
    expect(assignmentQuery?.calls).toContainEqual([
      "select",
      "rater_id, rater_team_id, status, rater_type, removed_at, last_reminded_at, completed_at",
    ]);
  });
});

describe("getOverallCompletion with more than 1000 rows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
    mocks.requireRole.mockResolvedValue({
      ok: true,
      user: { id: "team-1", role: "program_ekibi" },
      supabase: {} as ServerClient,
    });
  });

  it("reads every assignment page by page instead of stopping at Supabase's 1000-row cap", async () => {
    const assignmentRows = Array.from({ length: 2500 }, (_, index) => ({
      rater_id: `u-${index % 50}`,
      rater_team_id: 1,
      status: index < 2000 ? "completed" : "pending",
      rater_type: "teammate",
      removed_at: null,
      last_reminded_at: null,
    }));
    const assignmentCalls: RecordedCall[] = [];

    const fakeSupabase = {
      schema: (schema: string) => ({
        from: (table: string) => {
          const calls: RecordedCall[] = [];
          if (table === "periods") {
            return createQueryStub(
              {
                data: [{ id: "p-1", title: "Sprint 14", status: "active", starts_at: "2026-12-01T09:00:00.000Z" }],
                error: null,
              },
              calls,
            );
          }
          if (table === "assignments") {
            return createQueryStub({ data: assignmentRows, error: null }, assignmentCalls);
          }
          if (table === "notifications") return createQueryStub({ data: [], error: null }, calls);
          if (table === "squads") return createQueryStub({ data: [{ id: 1, name: "Squad 02" }], error: null }, calls);
          if (table === "users") return createQueryStub({ data: [], error: null }, calls);
          throw new Error(`Unexpected query: ${schema}.${table}`);
        },
      }),
    } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);

    const result = await getOverallCompletion("p-1");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.completion).toEqual({
        assigned: 2500,
        completed: 2000,
        remaining: 500,
        percent: 80,
      });
      expect(result.data.participantsByTeam[0].participants).toHaveLength(50);
    }
    expect(assignmentCalls).toContainEqual(["order", "id"]);
    expect(assignmentCalls.filter((call) => call[0] === "range")).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
      ["range", 2000, 2999],
      ["range", 2500, 3499],
    ]);
  });
});

describe("getOverallCompletion access denial log (US 3.2.3 AC3)", () => {
  const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";

  function fakeRpcClient(error: { message: string } | null = null) {
    const schemas: string[] = [];
    const rpc = vi.fn<(fn: string, args: unknown) => Promise<{ data: null; error: typeof error }>>(async () => ({
      data: null,
      error,
    }));
    const from = vi.fn();
    const client = {
      schema: (name: string) => {
        schemas.push(name);
        return { rpc, from };
      },
    } as unknown as ServerClient;
    return { client, schemas, rpc, from };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
  });

  it("gates with requireRole('program_ekibi') using audit resource completion_page and reads no data on denial", async () => {
    const { client, from } = fakeRpcClient();
    mocks.createClient.mockResolvedValue(client);
    mocks.requireRole.mockResolvedValue({ ok: false, message: "Bu işlem için yetkin yok." });

    expect(await getOverallCompletion(PERIOD_ID)).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(mocks.requireRole).toHaveBeenCalledExactlyOnceWith(["program_ekibi"], {
      supabase: client,
      audit: { resource: "completion_page", periodId: PERIOD_ID },
    });
    expect(from).not.toHaveBeenCalled();
  });
});
