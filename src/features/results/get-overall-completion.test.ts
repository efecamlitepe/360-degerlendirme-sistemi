import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser, ServerClient } from "@/lib/auth/guard";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn<() => Promise<CurrentUser>>(),
  createClient: vi.fn<() => Promise<ServerClient>>(),
  connection: vi.fn<() => Promise<void>>(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

vi.mock("@/lib/auth/guard", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import { getOverallCompletion } from "./get-overall-completion";

type RecordedCall = [string, ...unknown[]];

function createQueryStub(
  result: { data?: unknown; error: null },
  calls: RecordedCall[],
) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "neq", "is", "in", "order"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (onFulfilled: (value: typeof result) => unknown) =>
    Promise.resolve(result).then(onFulfilled);
  return builder;
}

describe("getOverallCompletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
    mocks.getCurrentUser.mockResolvedValue({
      status: "ok",
      user: { id: "team-1", role: "program_ekibi" },
    });
  });

  it("queries active assignments with removed_at IS NULL and computes overall, team, and incomplete lists", async () => {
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
                    removed_at: null,
                  },
                  {
                    rater_id: "u-1",
                    rater_team_id: 1,
                    status: "pending",
                    removed_at: null,
                  },
                  {
                    rater_id: "u-2",
                    rater_team_id: 1,
                    status: "completed",
                    removed_at: null,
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
                data: [{ id: 1, name: "Squad 02" }],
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
      ]);
      expect(result.data.incompleteByTeam).toEqual([
        {
          teamId: 1,
          teamName: "Squad 02",
          completion: { assigned: 3, completed: 2, remaining: 1, percent: 67 },
          participants: [
            { userId: "u-1", userName: "Ada Yılmaz", completed: 1, total: 2 },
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

  it("calls deg360.log_access_denied for a participant and reads no data", async () => {
    const { client, schemas, rpc, from } = fakeRpcClient();
    mocks.createClient.mockResolvedValue(client);
    mocks.getCurrentUser.mockResolvedValue({ status: "ok", user: { id: "u1", role: "katilimci" } });

    expect(await getOverallCompletion(PERIOD_ID)).toEqual({ ok: false, message: "Bu işlem için yetkiniz yok." });
    expect(schemas).toEqual(["deg360"]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("log_access_denied", {
      p_resource: "completion_page",
      p_detail: { reason: "forbidden", period_id: PERIOD_ID },
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("keeps the denial when the log write fails", async () => {
    const { client, rpc } = fakeRpcClient({ message: "audit down" });
    mocks.createClient.mockResolvedValue(client);
    mocks.getCurrentUser.mockResolvedValue({ status: "no-role", id: "u1" });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await getOverallCompletion();

    expect(result.ok).toBe(false);
    expect(rpc).toHaveBeenCalledWith("log_access_denied", { p_resource: "completion_page", p_detail: { reason: "no_role" } });
    expect(consoleError).toHaveBeenCalledWith("[getOverallCompletion]", expect.any(Error));
    consoleError.mockRestore();
  });
});
