import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  createClient: vi.fn<() => Promise<ServerClient>>(),
  revalidatePath: vi.fn<(path: string) => void>(),
  connection: vi.fn<() => Promise<void>>(),
}));

vi.mock("@/lib/auth/guard", () => ({
  requirePermission: mocks.requirePermission,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

import {
  createPeriodAction,
  deletePeriodAction,
  extendPeriodAction,
  updatePeriodAction,
} from "./actions";
import { EXTEND_PERIOD_MESSAGES } from "./extend-period";
import { getPeriodForEdit } from "./period-edit-data";
import { getPeriodFormOptions } from "./period-form-options";
import { getPeriodList } from "./period-list-data";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const PERIOD_ID = "00000000-0000-4000-8000-000000000101";

const validInput = {
  sprintId: "12",
  teamId: "34",
  startsAt: "2099-12-07T09:00",
  endsAt: "2099-12-10T23:59",
};

describe("period Supabase/auth wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
    // Fixed clock: the extension rule refuses a new end that is not after now.
    // Wednesday 09.12.2026 12:00 Turkey time, before the period ends used below.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T09:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("createPeriodAction checks periods:create with the server client and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.forbidden,
    });

    const result = await createPeriodAction({});

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "create", {
      supabase: fakeSupabase,
    });
    expect(schema).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("getPeriodFormOptions checks periods:create with the server client and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.notSignedIn,
    });

    const result = await getPeriodFormOptions();

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "create", {
      supabase: fakeSupabase,
    });
    expect(schema).not.toHaveBeenCalled();
  });

  it("getPeriodList checks periods:read with the server client and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.noRole,
    });

    const result = await getPeriodList({});

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "read", {
      supabase: fakeSupabase,
    });
    expect(schema).not.toHaveBeenCalled();
  });

  it("updatePeriodAction checks periods:update with the server client and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.forbidden,
    });

    const result = await updatePeriodAction(PERIOD_ID, validInput);

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", {
      supabase: fakeSupabase,
    });
    expect(schema).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("deletePeriodAction checks periods:delete with the server client and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.forbidden,
    });

    const result = await deletePeriodAction(PERIOD_ID);

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "delete", {
      supabase: fakeSupabase,
    });
    expect(schema).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("getPeriodForEdit calls connection(), checks periods:update, and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.notSignedIn,
    });

    const result = await getPeriodForEdit(PERIOD_ID);

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", {
      supabase: fakeSupabase,
    });
    expect(schema).not.toHaveBeenCalled();
  });

  it("createPeriodAction inserts with created_by from authorize and revalidates /donemler", async () => {
    const schemas: string[] = [];
    const tables: string[] = [];
    const openPeriodEq: [string, unknown][] = [];
    const insertedRows: unknown[] = [];

    const selectChain = {
      eq: (col: string, val: unknown) => {
        openPeriodEq.push([col, val]);
        return selectChain;
      },
      in: () => selectChain,
      limit: () => selectChain,
      maybeSingle: async () => ({ data: null, error: null }),
    };

    const schema = vi.fn((name: string) => {
      schemas.push(name);
      return {
        from: (table: string) => {
          tables.push(table);
          return {
            select: () => selectChain,
            insert: (row: unknown) => {
              insertedRows.push(row);
              return {
                select: () => ({
                  single: async () => ({ data: { id: PERIOD_ID }, error: null }),
                }),
              };
            },
          };
        },
      };
    });

    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "program_ekibi" },
      supabase: fakeSupabase,
    });

    const result = await createPeriodAction(validInput);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID } });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(schemas).toEqual(["deg360", "deg360"]);
    expect(tables).toEqual(["periods", "periods"]);
    expect(openPeriodEq).toEqual([
      ["sprint_id", 12],
      ["team_id", 34],
    ]);
    expect(insertedRows).toStrictEqual([
      {
        sprint_id: 12,
        team_id: 34,
        starts_at: "2099-12-07T06:00:00.000Z",
        ends_at: "2099-12-10T20:59:00.000Z",
        created_by: USER_ID,
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
  });

  it("updatePeriodAction checks open period filters, sends update payload, and enforces eq(status, 'draft')", async () => {
    const schemas: string[] = [];
    const tables: string[] = [];
    const openPeriodEq: [string, unknown][] = [];
    const openPeriodNeq: [string, unknown][] = [];
    const updatePayloads: unknown[] = [];
    const updateEq: [string, unknown][] = [];

    const selectChain = {
      eq: (col: string, val: unknown) => {
        openPeriodEq.push([col, val]);
        return selectChain;
      },
      in: () => selectChain,
      neq: (col: string, val: unknown) => {
        openPeriodNeq.push([col, val]);
        return selectChain;
      },
      limit: () => selectChain,
      maybeSingle: async () => ({ data: null, error: null }),
    };

    const updateChain = {
      eq: (col: string, val: unknown) => {
        updateEq.push([col, val]);
        return updateChain;
      },
      select: () => ({
        maybeSingle: async () => ({ data: { id: PERIOD_ID }, error: null }),
      }),
    };

    const schema = vi.fn((name: string) => {
      schemas.push(name);
      return {
        from: (table: string) => {
          tables.push(table);
          return {
            select: () => selectChain,
            update: (changes: unknown) => {
              updatePayloads.push(changes);
              return updateChain;
            },
          };
        },
      };
    });

    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "program_ekibi" },
      supabase: fakeSupabase,
    });

    const result = await updatePeriodAction(PERIOD_ID, validInput);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID } });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(schemas).toEqual(["deg360", "deg360"]);
    expect(tables).toEqual(["periods", "periods"]);
    expect(openPeriodEq).toEqual([
      ["sprint_id", 12],
      ["team_id", 34],
    ]);
    expect(openPeriodNeq).toEqual([["id", PERIOD_ID]]);
    expect(updatePayloads).toStrictEqual([
      {
        sprint_id: 12,
        team_id: 34,
        starts_at: "2099-12-07T06:00:00.000Z",
        ends_at: "2099-12-10T20:59:00.000Z",
      },
    ]);
    expect(updateEq).toEqual([
      ["id", PERIOD_ID],
      ["status", "draft"],
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
  });

  it("deletePeriodAction filters delete by eq(id) and eq(status, 'draft')", async () => {
    const schemas: string[] = [];
    const tables: string[] = [];
    const deleteEq: [string, unknown][] = [];

    const deleteChain = {
      eq: (col: string, val: unknown) => {
        deleteEq.push([col, val]);
        return deleteChain;
      },
      select: async () => ({ data: [{ id: PERIOD_ID }], error: null }),
    };

    const schema = vi.fn((name: string) => {
      schemas.push(name);
      return {
        from: (table: string) => {
          tables.push(table);
          return {
            delete: () => deleteChain,
          };
        },
      };
    });

    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "program_ekibi" },
      supabase: fakeSupabase,
    });

    const result = await deletePeriodAction(PERIOD_ID);

    expect(result).toEqual({ ok: true, data: undefined });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(schemas).toEqual(["deg360"]);
    expect(tables).toEqual(["periods"]);
    expect(deleteEq).toEqual([
      ["id", PERIOD_ID],
      ["status", "draft"],
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
  });

  it("reuses the same lazily-created Supabase client for permission check and queries", async () => {
    const schema = vi.fn(() => ({
      from: () => ({
        select: () => ({
          order: async () => ({ data: [], error: null }),
        }),
      }),
    }));
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "program_ekibi" },
      supabase: fakeSupabase,
    });

    const result = await getPeriodFormOptions();

    expect(result).toEqual({ ok: true, data: { sprints: [], teams: [] } });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "create", {
      supabase: fakeSupabase,
    });
    expect(schema).toHaveBeenCalledTimes(2);
  });

  it("extendPeriodAction checks periods:update with the server client and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.forbidden,
    });

    const result = await extendPeriodAction(PERIOD_ID, {
      endsAt: "2099-12-15T18:00",
    });

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", {
      supabase: fakeSupabase,
    });
    expect(schema).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("extendPeriodAction enforces active status and old ends_at on update, writes extend audit log, notifies incomplete raters, and revalidates paths", async () => {
    const oldEndsAt = "2026-12-11T15:00:00.000Z"; // Friday 18:00 Istanbul
    const newEndsAtLocal = "2026-12-15T18:00"; // Tuesday 18:00 Istanbul (+2 business days)
    const newEndsAtIso = "2026-12-15T15:00:00.000Z";
    const raterOne = "00000000-0000-4000-8000-000000000301";
    const raterTwo = "00000000-0000-4000-8000-000000000302";

    const updatePayloads: unknown[] = [];
    const updateEq: [string, unknown][] = [];
    const auditInserts: unknown[] = [];
    const assignmentsEq: [string, unknown][] = [];
    const assignmentsIs: [string, unknown][] = [];
    const assignmentsIn: [string, unknown][] = [];
    const notificationInserts: unknown[] = [];

    const schema = vi.fn((schemaName: string) => {
      expect(schemaName).toBe("deg360");
      return {
        from: (table: string) => {
          if (table === "periods") {
            return {
              select: (cols: string) => {
                expect(cols).toBe("id, status, ends_at, original_ends_at");
                return {
                  eq: (col: string, val: unknown) => {
                    expect([col, val]).toEqual(["id", PERIOD_ID]);
                    return {
                      maybeSingle: async () => ({
                        data: {
                          id: PERIOD_ID,
                          status: "active",
                          ends_at: oldEndsAt,
                          original_ends_at: oldEndsAt,
                        },
                        error: null,
                      }),
                    };
                  },
                };
              },
              update: (changes: unknown) => {
                updatePayloads.push(changes);
                const chain = {
                  eq: (col: string, val: unknown) => {
                    updateEq.push([col, val]);
                    return chain;
                  },
                  select: () => ({
                    maybeSingle: async () => ({
                      data: { id: PERIOD_ID },
                      error: null,
                    }),
                  }),
                };
                return chain;
              },
            };
          }

          if (table === "audit_log") {
            return {
              insert: async (row: unknown) => {
                auditInserts.push(row);
                return { error: null };
              },
            };
          }

          if (table === "assignments") {
            return {
              select: (cols: string) => {
                expect(cols).toBe("rater_id");
                const chain = {
                  eq: (col: string, val: unknown) => {
                    assignmentsEq.push([col, val]);
                    return chain;
                  },
                  is: (col: string, val: unknown) => {
                    assignmentsIs.push([col, val]);
                    return chain;
                  },
                  in: async (col: string, val: unknown) => {
                    assignmentsIn.push([col, val]);
                    return {
                      data: [
                        { rater_id: raterOne },
                        { rater_id: raterTwo },
                        { rater_id: raterOne },
                        { rater_id: null },
                      ],
                      error: null,
                    };
                  },
                };
                return chain;
              },
            };
          }

          if (table === "notifications") {
            return {
              insert: async (rows: unknown) => {
                notificationInserts.push(rows);
                return { error: null };
              },
            };
          }

          throw new Error(`Unexpected table: ${table}`);
        },
      };
    });

    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "program_ekibi" },
      supabase: fakeSupabase,
    });

    const result = await extendPeriodAction(PERIOD_ID, {
      endsAt: newEndsAtLocal,
    });

    expect(result).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        endsAt: newEndsAtIso,
        notifiedCount: 2,
        warning: null,
      },
    });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", {
      supabase: fakeSupabase,
    });
    expect(updatePayloads).toStrictEqual([{ ends_at: newEndsAtIso }]);
    expect(updateEq).toEqual([
      ["id", PERIOD_ID],
      ["status", "active"],
      ["ends_at", oldEndsAt],
    ]);
    expect(auditInserts).toStrictEqual([
      {
        period_id: PERIOD_ID,
        entity: "periods",
        entity_id: PERIOD_ID,
        action: "extend",
        old_value: { ends_at: oldEndsAt },
        new_value: { ends_at: newEndsAtIso },
        actor_id: USER_ID,
      },
    ]);
    expect(assignmentsEq).toEqual([["period_id", PERIOD_ID]]);
    expect(assignmentsIs).toEqual([["removed_at", null]]);
    expect(assignmentsIn).toEqual([["status", ["pending", "draft"]]]);
    expect(notificationInserts).toStrictEqual([
      [
        { user_id: raterOne, period_id: PERIOD_ID, kind: "period_extended" },
        { user_id: raterTwo, period_id: PERIOD_ID, kind: "period_extended" },
      ],
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/degerlendirmelerim");
  });

  it("extendPeriodAction revalidates paths when the period changed concurrently, without audit or notifications", async () => {
    const oldEndsAt = "2026-12-11T15:00:00.000Z"; // Friday 18:00 Istanbul
    const tables: string[] = [];

    const schema = vi.fn(() => ({
      from: (table: string) => {
        tables.push(table);
        if (table !== "periods") throw new Error(`Unexpected table: ${table}`);
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: PERIOD_ID,
                  status: "active",
                  ends_at: oldEndsAt,
                  original_ends_at: oldEndsAt,
                },
                error: null,
              }),
            }),
          }),
          // Another admin extended or closed it first: the conditional update matches no row.
          update: () => {
            const chain = {
              eq: () => chain,
              select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            };
            return chain;
          },
        };
      },
    }));

    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requirePermission.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "program_ekibi" },
      supabase: fakeSupabase,
    });

    const result = await extendPeriodAction(PERIOD_ID, { endsAt: "2026-12-15T18:00" });

    expect(result).toEqual({ ok: false, message: EXTEND_PERIOD_MESSAGES.changedConcurrently });
    expect(tables).toEqual(["periods", "periods"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/degerlendirmelerim");
  });
});
