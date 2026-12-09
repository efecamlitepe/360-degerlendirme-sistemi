// closePeriodAction and getCloseSummaryAction Supabase/auth wiring (US 1.4.3).
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthResult, ServerClient } from "@/lib/auth/guard";
import { AUTH_MESSAGES } from "@/lib/auth/roles";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn<
    (
      resource: string,
      action: "create" | "read" | "update" | "delete",
      options?: { supabase?: ServerClient },
    ) => Promise<AuthResult>
  >(),
  requireRole: vi.fn(),
  createClient: vi.fn<() => Promise<ServerClient>>(),
  revalidatePath: vi.fn<(path: string) => void>(),
  computeResultsAction: vi.fn<
    (periodId: string) => Promise<{ ok: true; data: unknown } | { ok: false; message: string }>
  >(),
}));

vi.mock("@/lib/auth/guard", () => ({
  requirePermission: mocks.requirePermission,
  requireRole: mocks.requireRole,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/features/results/actions", () => ({ computeResultsAction: mocks.computeResultsAction }));

import { closePeriodAction, getCloseSummaryAction } from "./actions";
import { CLOSE_MESSAGES } from "./period-messages";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const PERIOD_ID = "00000000-0000-4000-8000-000000000101";
const PT_1 = "00000000-0000-4000-8000-000000000201";
const PT_2 = "00000000-0000-4000-8000-000000000202";
const PT_INACTIVE = "00000000-0000-4000-8000-000000000203";
const PT_EXPIRED = "00000000-0000-4000-8000-000000000204";

type Call = [string, ...unknown[]];
type Response = { data: unknown; error: { message: string } | null };
type Query = { schema: string; table: string; op: string; calls: Call[] };

/**
 * Fake client: records every query (schema, table, first verb and the chain)
 * and answers it by "table.verb" (e.g. "periods.update").
 */
function fakeClient(responses: Record<string, Response>) {
  const queries: Query[] = [];
  const answer = (query: Query) => responses[`${query.table}.${query.op}`] ?? { data: null, error: null };
  const schema = vi.fn((schemaName: string) => ({
    from: (table: string) => {
      const query: Query = { schema: schemaName, table, op: "", calls: [] };
      queries.push(query);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "update", "insert", "eq", "in", "is"]) {
        builder[method] = (...args: unknown[]) => {
          if (!query.op && ["select", "update", "insert"].includes(method)) query.op = method;
          query.calls.push([method, ...args]);
          return builder;
        };
      }
      builder.maybeSingle = async () => (query.calls.push(["maybeSingle"]), answer(query));
      builder.then = (onFulfilled: (value: Response) => unknown, onRejected?: (reason: unknown) => unknown) =>
        Promise.resolve(answer(query)).then(onFulfilled, onRejected);
      return builder;
    },
  }));
  return { client: { schema } as unknown as ServerClient, schema, queries };
}

function allow(client: ServerClient) {
  mocks.requirePermission.mockResolvedValue({ ok: true, user: { id: USER_ID, role: "program_ekibi" }, supabase: client });
}

describe("closePeriodAction Supabase/auth wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.computeResultsAction.mockResolvedValue({ ok: true, data: { participantCount: 2, scoredCount: 2 } });
  });

  it("checks periods:update with the server client and changes nothing when denied", async () => {
    const { client, schema } = fakeClient({});
    mocks.createClient.mockResolvedValue(client);
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.forbidden });

    expect(await closePeriodAction(PERIOD_ID)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", { supabase: client });
    expect(schema).not.toHaveBeenCalled();
    expect(mocks.computeResultsAction).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("closes only an active period, marks unsubmitted tasks, notifies the program team, computes results and refreshes the list", async () => {
    const { client, queries } = fakeClient({
      "periods.update": { data: { id: PERIOD_ID }, error: null },
      "assignments.update": { data: [{ id: "a1" }, { id: "a2" }], error: null },
      "user_roles.select": {
        data: [
          // Embedded rows as PostgREST returns them (object for to-one relations).
          { user_id: PT_1, expires_at: null, roles: { app_id: "degerlendirme", key: "program_ekibi" }, users: { is_active: true } },
          { user_id: PT_2, expires_at: null, roles: { app_id: "degerlendirme", key: "program_ekibi" }, users: { is_active: true } },
          { user_id: PT_INACTIVE, expires_at: null, roles: { app_id: "degerlendirme", key: "program_ekibi" }, users: { is_active: false } },
          { user_id: PT_EXPIRED, expires_at: "2000-01-01T00:00:00Z", roles: { app_id: "degerlendirme", key: "program_ekibi" }, users: { is_active: true } },
        ],
        error: null,
      },
      "notifications.select": { data: [{ user_id: PT_1 }], error: null },
    });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await closePeriodAction(PERIOD_ID)).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notCompletedCount: 2, notifiedCount: 1, problems: [] },
    });

    expect(queries.map((query) => `${query.schema}.${query.table}.${query.op}`)).toEqual([
      "deg360.periods.update",
      "deg360.assignments.update",
      "ortak.user_roles.select",
      "deg360.notifications.select",
      "deg360.notifications.insert",
    ]);
    const [close, mark, roles, notified, insert] = queries;
    expect(roles.calls).toEqual([
      ["select", "user_id, expires_at, roles!inner(app_id, key), users!user_roles_user_id_fkey(is_active)"],
      ["eq", "roles.app_id", "degerlendirme"],
      ["eq", "roles.key", "program_ekibi"],
    ]);
    expect(notified.calls).toEqual([
      ["select", "user_id"],
      ["eq", "period_id", PERIOD_ID],
      ["eq", "kind", "period_closed"],
    ]);
    // Only the active, not expired member who has no period_closed notification yet.
    expect(insert.calls).toEqual([["insert", [{ user_id: PT_2, period_id: PERIOD_ID, kind: "period_closed" }]]]);
    expect(close.calls).toEqual([
      ["update", { status: "closed", closed_at: expect.any(String) }],
      ["eq", "id", PERIOD_ID],
      ["eq", "status", "active"],
      ["select", "id"],
      ["maybeSingle"],
    ]);
    const closedAt = (close.calls[0][1] as { closed_at: string }).closed_at;
    expect(Number.isNaN(Date.parse(closedAt))).toBe(false);
    expect(mark.calls).toEqual([
      ["update", { status: "not_completed" }],
      ["eq", "period_id", PERIOD_ID],
      ["in", "status", ["pending", "draft"]],
      ["is", "removed_at", null],
      ["select", "id"],
    ]);
    expect(mocks.computeResultsAction).toHaveBeenCalledWith(PERIOD_ID);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
  });

  it("refuses a period that is not active, runs no later step and refreshes the stale list", async () => {
    const { client, queries } = fakeClient({ "periods.update": { data: null, error: null } });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await closePeriodAction(PERIOD_ID)).toEqual({ ok: false, message: CLOSE_MESSAGES.notActive });
    expect(queries).toHaveLength(1);
    expect(mocks.computeResultsAction).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
  });

  it("keeps the close and reports the notification step when the notification insert fails", async () => {
    const { client } = fakeClient({
      "periods.update": { data: { id: PERIOD_ID }, error: null },
      "assignments.update": { data: [], error: null },
      "user_roles.select": {
        data: [{ user_id: PT_1, expires_at: null, roles: { app_id: "degerlendirme", key: "program_ekibi" }, users: { is_active: true } }],
        error: null,
      },
      "notifications.select": { data: [], error: null },
      "notifications.insert": { data: null, error: { message: "permission denied" } },
    });
    mocks.createClient.mockResolvedValue(client);
    allow(client);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await closePeriodAction(PERIOD_ID)).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        notCompletedCount: 0,
        notifiedCount: null,
        problems: [{ step: "notify_program_team", message: CLOSE_MESSAGES.notifyStep }],
      },
    });
    expect(consoleError).toHaveBeenCalledWith("[closePeriodAction]", expect.any(Error));
    expect(mocks.computeResultsAction).toHaveBeenCalledWith(PERIOD_ID);
    consoleError.mockRestore();
  });

  it("keeps the close and reports the steps left when marking fails and the computation refuses", async () => {
    const { client } = fakeClient({
      "periods.update": { data: { id: PERIOD_ID }, error: null },
      "assignments.update": { data: null, error: { message: "permission denied" } },
    });
    mocks.createClient.mockResolvedValue(client);
    allow(client);
    mocks.computeResultsAction.mockResolvedValue({ ok: false, message: "Ağırlıklar yok." });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await closePeriodAction(PERIOD_ID);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.notCompletedCount).toBeNull();
      expect(result.data.problems.map((problem) => problem.step)).toEqual(["mark_not_completed", "compute_results"]);
    }
    expect(consoleError).toHaveBeenCalledWith("[closePeriodAction]", expect.any(Error));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    consoleError.mockRestore();
  });
});

describe("getCloseSummaryAction Supabase/auth wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads the period status, then the unsubmitted tasks of the period", async () => {
    const { client, queries } = fakeClient({
      "periods.select": { data: { status: "active" }, error: null },
      "assignments.select": {
        data: [{ rater_type: "teammate" }, { rater_type: "self" }, { rater_type: "teammate" }],
        error: null,
      },
    });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await getCloseSummaryAction(PERIOD_ID)).toEqual({
      ok: true,
      data: {
        total: 3,
        byRaterType: [
          { raterType: "self", count: 1 },
          { raterType: "teammate", count: 2 },
        ],
      },
    });
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", { supabase: client });
    expect(queries[0].calls).toEqual([
      ["select", "status"],
      ["eq", "id", PERIOD_ID],
      ["maybeSingle"],
    ]);
    expect(queries[1].calls).toEqual([
      ["select", "rater_type"],
      ["eq", "period_id", PERIOD_ID],
      ["in", "status", ["pending", "draft"]],
      ["is", "removed_at", null],
    ]);
    // Reading only: nothing is written and no page is refreshed.
    expect(queries.every((query) => query.op === "select")).toBe(true);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("reads nothing when denied", async () => {
    const { client, schema } = fakeClient({});
    mocks.createClient.mockResolvedValue(client);
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.forbidden });

    expect(await getCloseSummaryAction(PERIOD_ID)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(schema).not.toHaveBeenCalled();
  });
});
