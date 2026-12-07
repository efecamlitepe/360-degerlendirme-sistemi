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
  result: { data?: unknown; count?: number | null; error: null },
  calls: RecordedCall[],
) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "neq", "is", "order"]) {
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

  it("filters both total and completed assignment counts with removed_at IS NULL", async () => {
    const queryCalls: { table: string; calls: RecordedCall[] }[] = [];
    let assignmentQueryIndex = 0;

    const fakeSupabase = {
      schema: (schemaName: string) => {
        expect(schemaName).toBe("deg360");
        return {
          from: (table: string) => {
            const calls: RecordedCall[] = [];
            queryCalls.push({ table, calls });

            if (table === "periods") {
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

            if (table === "assignments") {
              assignmentQueryIndex += 1;
              return createQueryStub(
                {
                  count: assignmentQueryIndex === 1 ? 10 : 4,
                  error: null,
                },
                calls,
              );
            }

            throw new Error(`Unexpected table: ${table}`);
          },
        };
      },
    } as unknown as ServerClient;

    mocks.createClient.mockResolvedValue(fakeSupabase);

    const result = await getOverallCompletion("p-1");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.completion).toEqual({
        assigned: 10,
        completed: 4,
        remaining: 6,
        percent: 40,
      });
    }

    const assignmentQueries = queryCalls.filter((q) => q.table === "assignments");
    expect(assignmentQueries).toHaveLength(2);

    // Total assigned count query
    expect(assignmentQueries[0].calls).toContainEqual(["eq", "period_id", "p-1"]);
    expect(assignmentQueries[0].calls).toContainEqual(["is", "removed_at", null]);

    // Completed count query
    expect(assignmentQueries[1].calls).toContainEqual(["eq", "period_id", "p-1"]);
    expect(assignmentQueries[1].calls).toContainEqual(["eq", "status", "completed"]);
    expect(assignmentQueries[1].calls).toContainEqual(["is", "removed_at", null]);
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
