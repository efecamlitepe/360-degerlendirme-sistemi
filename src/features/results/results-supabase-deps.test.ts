// Sonuç Server Action'larının Supabase ve yetki bağlantısı (US 3.1.5, 3.1.6, 3.1.7); period-supabase-deps.test.ts düzeninde.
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
  createClient: vi.fn<() => Promise<ServerClient>>(),
  revalidatePath: vi.fn<(path: string) => void>(),
}));

vi.mock("@/lib/auth/guard", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  approveResultsAction,
  computeResultsAction,
  publishResultsAction,
  unpublishResultsAction,
} from "./actions";
import { RESULT_MESSAGES } from "./messages";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const PERIOD_ID = "00000000-0000-4000-8000-000000000101";

/**
 * Sahte client'ların deg360 rpc çağrıları (US 3.2.3: log_access_denied). Her sahte client kurulurken sıfırlanır;
 * `error` verilirse rpc bu hatayı döndürür.
 */
const rpc = { calls: [] as [string, unknown][], error: null as { message: string } | null };

function resetRpc() {
  rpc.calls = [];
  rpc.error = null;
}

async function recordRpc(fn: string, args: unknown) {
  rpc.calls.push([fn, args]);
  return { data: null, error: rpc.error };
}

/** Reddin beklenen kaydı: deg360.log_access_denied(p_resource, p_detail). */
function deniedLog(resource: string, reason: "forbidden" | "no_role", periodId: string | null = PERIOD_ID) {
  return [
    "log_access_denied",
    { p_resource: resource, p_detail: periodId ? { reason, period_id: periodId } : { reason } },
  ];
}

/**
 * Sahte client: sonuç tablolarındaki okumaları ve update çağrısını kaydeder.
 * `computed`: satırı olan sonuç tabloları (yoksa sonuç hesaplanmamış sayılır).
 */
function fakeClient(row: { id: string } | null, computed: string[] = ["period_results"]) {
  resetRpc();
  const calls = {
    resultReads: [] as { table: string; eq: [string, unknown] }[],
    schemas: [] as string[],
    tables: [] as string[],
    payloads: [] as Record<string, unknown>[],
    eq: [] as [string, unknown][],
    selects: [] as string[],
  };
  const updateChain = {
    eq: (col: string, val: unknown) => {
      calls.eq.push([col, val]);
      return updateChain;
    },
    select: (columns: string) => {
      calls.selects.push(columns);
      return { maybeSingle: async () => ({ data: row, error: null }) };
    },
  };
  const schema = vi.fn((name: string) => {
    calls.schemas.push(name);
    return {
      rpc: recordRpc,
      from: (table: string) => {
        calls.tables.push(table);
        return {
          select: () => ({
            eq: (col: string, val: unknown) => ({
              limit: async () => {
                calls.resultReads.push({ table, eq: [col, val] });
                return { data: computed.includes(table) ? [{ period_id: val }] : [], error: null };
              },
            }),
          }),
          update: (changes: Record<string, unknown>) => {
            calls.payloads.push(changes);
            return updateChain;
          },
        };
      },
    };
  });
  return { client: { schema } as unknown as ServerClient, schema, calls };
}

function allow(client: ServerClient) {
  mocks.requirePermission.mockResolvedValue({
    ok: true,
    user: { id: USER_ID, role: "program_ekibi" },
    supabase: client,
  });
}

describe("approveResultsAction Supabase/auth wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("checks periods:update with the server client, writes nothing and logs the denial (US 3.2.3 AC3)", async () => {
    const { client, calls } = fakeClient(null);
    mocks.createClient.mockResolvedValue(client);
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.forbidden });

    const result = await approveResultsAction(PERIOD_ID);

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", { supabase: client });
    expect(calls.tables).toEqual([]);
    expect(calls.schemas).toEqual(["deg360"]);
    expect(rpc.calls).toEqual([deniedLog("approve_results", "forbidden")]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("logs a no-role denial with its reason, and does not log a signed-out request", async () => {
    const { client } = fakeClient(null);
    mocks.createClient.mockResolvedValue(client);

    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(await approveResultsAction(PERIOD_ID)).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(rpc.calls).toEqual([deniedLog("approve_results", "no_role")]);

    resetRpc();
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(await approveResultsAction(PERIOD_ID)).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(rpc.calls).toEqual([]);
  });

  it("keeps the denial when writing the log fails, and logs the error to the server", async () => {
    const { client } = fakeClient(null);
    mocks.createClient.mockResolvedValue(client);
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.forbidden });
    rpc.error = { message: "audit down" };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await approveResultsAction(PERIOD_ID)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(rpc.calls).toHaveLength(1);
    expect(consoleError).toHaveBeenCalledWith("[approveResultsAction]", expect.any(Error));
    consoleError.mockRestore();
  });

  it("logs a denied request with an invalid id without the id", async () => {
    const { client } = fakeClient(null);
    mocks.createClient.mockResolvedValue(client);
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.forbidden });

    expect(await approveResultsAction("../baska-donem")).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(rpc.calls).toEqual([deniedLog("approve_results", "forbidden", null)]);
  });

  it("updates only a closed, pending period with approved_by and approved_at, then revalidates", async () => {
    const { client, calls } = fakeClient({ id: PERIOD_ID });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await approveResultsAction(PERIOD_ID);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID } });
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(calls.resultReads).toEqual([{ table: "period_results", eq: ["period_id", PERIOD_ID] }]);
    expect(calls.tables).toEqual(["period_results", "periods"]);
    expect(calls.payloads).toHaveLength(1);
    expect(calls.payloads[0]).toStrictEqual({
      result_status: "approved",
      approved_by: USER_ID,
      approved_at: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(calls.payloads[0].approved_at as string))).toBe(false);
    expect(calls.eq).toEqual([
      ["id", PERIOD_ID],
      ["status", "closed"],
      ["result_status", "pending"],
    ]);
    expect(calls.selects).toEqual(["id"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    // Yetkili kullanıcıda red kaydı yok.
    expect(rpc.calls).toEqual([]);
  });

  it("accepts results saved before period_results existed (participant_results only)", async () => {
    const { client, calls } = fakeClient({ id: PERIOD_ID }, ["participant_results"]);
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await approveResultsAction(PERIOD_ID)).toEqual({ ok: true, data: { id: PERIOD_ID } });
    expect(calls.resultReads.map((r) => r.table)).toEqual([
      "period_results",
      "participant_type_scores",
      "participant_results",
    ]);
  });

  it("refuses a never-computed period without updating, and refreshes the page", async () => {
    const { client, calls } = fakeClient({ id: PERIOD_ID }, []);
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await approveResultsAction(PERIOD_ID);

    expect(result).toEqual({ ok: false, message: RESULT_MESSAGES.resultsNotComputed });
    expect(calls.payloads).toEqual([]);
    expect(calls.tables).not.toContain("periods");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
  });

  it("refreshes the stale page when no row matched (not closed or already approved)", async () => {
    const { client } = fakeClient(null);
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await approveResultsAction(PERIOD_ID);

    expect(result).toEqual({ ok: false, message: RESULT_MESSAGES.approveNotAllowed });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    // Yetkili kullanıcıda red kaydı yok.
    expect(rpc.calls).toEqual([]);
  });

  it("does not revalidate for an invalid id", async () => {
    const { client } = fakeClient(null);
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await approveResultsAction("not-a-uuid")).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

/**
 * Yayın için sahte client: periods update'i, atama okumasını, mevcut bildirim okumasını ve bildirim eklemesini kaydeder.
 * `notified`: bu dönem için `results_published` bildirimi zaten olan kullanıcılar.
 */
function fakePublishClient(options: {
  row: { id: string } | null;
  ratees?: string[];
  notified?: string[];
  notifiedReadError?: { message: string } | null;
  insertError?: { message: string } | null;
}) {
  resetRpc();
  const calls = {
    tables: [] as string[],
    payloads: [] as Record<string, unknown>[],
    updateEq: [] as [string, unknown][],
    assignmentFilters: [] as [string, string, unknown][],
    notificationSelects: [] as string[],
    notificationFilters: [] as [string, unknown][],
    inserted: [] as unknown[],
  };
  // notifications okuması: select("user_id").eq("period_id", …).eq("kind", …)
  const notificationChain = {
    eq: (col: string, val: unknown) => {
      calls.notificationFilters.push([col, val]);
      return {
        eq: async (col2: string, val2: unknown) => {
          calls.notificationFilters.push([col2, val2]);
          if (options.notifiedReadError) return { data: null, error: options.notifiedReadError };
          return { data: (options.notified ?? []).map((id) => ({ user_id: id })), error: null };
        },
      };
    },
  };
  const updateChain = {
    eq: (col: string, val: unknown) => {
      calls.updateEq.push([col, val]);
      return updateChain;
    },
    select: () => ({ maybeSingle: async () => ({ data: options.row, error: null }) }),
  };
  const assignmentChain = {
    eq: (col: string, val: unknown) => {
      calls.assignmentFilters.push(["eq", col, val]);
      return assignmentChain;
    },
    is: (col: string, val: unknown) => {
      calls.assignmentFilters.push(["is", col, val]);
      return assignmentChain;
    },
    in: async (col: string, val: unknown) => {
      calls.assignmentFilters.push(["in", col, val]);
      return { data: (options.ratees ?? []).map((id) => ({ ratee_id: id })), error: null };
    },
  };
  const schema = vi.fn(() => ({
    rpc: recordRpc,
    from: (table: string) => {
      calls.tables.push(table);
      return {
        update: (changes: Record<string, unknown>) => {
          calls.payloads.push(changes);
          return updateChain;
        },
        select: (columns: string) => {
          if (table !== "notifications") return assignmentChain;
          calls.notificationSelects.push(columns);
          return notificationChain;
        },
        insert: async (rows: unknown) => {
          calls.inserted.push(rows);
          return { data: null, error: options.insertError ?? null };
        },
      };
    },
  }));
  return { client: { schema } as unknown as ServerClient, schema, calls };
}

describe("publishResultsAction Supabase/auth wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("checks periods:update with the server client and writes nothing when denied", async () => {
    const { client, calls } = fakePublishClient({ row: null });
    mocks.createClient.mockResolvedValue(client);
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.forbidden });

    expect(await publishResultsAction(PERIOD_ID)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", { supabase: client });
    expect(calls.tables).toEqual([]);
    expect(calls.inserted).toEqual([]);
    expect(rpc.calls).toEqual([deniedLog("publish_results", "forbidden")]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("publishes only a closed, approved period, notifies each participant once and revalidates", async () => {
    const { client, calls } = fakePublishClient({ row: { id: PERIOD_ID }, ratees: ["p1", "p2", "p1"] });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await publishResultsAction(PERIOD_ID);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID, notifiedCount: 2, warning: null } });
    expect(calls.tables).toEqual(["periods", "assignments", "notifications", "notifications"]);
    expect(calls.notificationSelects).toEqual(["user_id"]);
    expect(calls.notificationFilters).toEqual([
      ["period_id", PERIOD_ID],
      ["kind", "results_published"],
    ]);
    expect(calls.payloads).toStrictEqual([{ result_status: "published", published_at: expect.any(String) }]);
    expect(Number.isNaN(Date.parse(calls.payloads[0].published_at as string))).toBe(false);
    expect(calls.updateEq).toEqual([
      ["id", PERIOD_ID],
      ["status", "closed"],
      ["result_status", "approved"],
    ]);
    expect(calls.assignmentFilters).toEqual([
      ["eq", "period_id", PERIOD_ID],
      ["is", "removed_at", null],
      ["in", "rater_type", ["self", "teammate", "mentor", "program_team"]],
    ]);
    expect(calls.inserted).toEqual([
      [
        { user_id: "p1", period_id: PERIOD_ID, kind: "results_published" },
        { user_id: "p2", period_id: PERIOD_ID, kind: "results_published" },
      ],
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    // Yetkili kullanıcıda red kaydı yok.
    expect(rpc.calls).toEqual([]);
  });

  it("inserts notifications only for participants who do not have one yet", async () => {
    const { client, calls } = fakePublishClient({
      row: { id: PERIOD_ID },
      ratees: ["p1", "p2", "p3"],
      notified: ["p2", "p2"],
    });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await publishResultsAction(PERIOD_ID);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID, notifiedCount: 2, warning: null } });
    expect(calls.inserted).toEqual([
      [
        { user_id: "p1", period_id: PERIOD_ID, kind: "results_published" },
        { user_id: "p3", period_id: PERIOD_ID, kind: "results_published" },
      ],
    ]);
  });

  it("does not insert when every participant already has a notification", async () => {
    const { client, calls } = fakePublishClient({ row: { id: PERIOD_ID }, ratees: ["p1", "p2"], notified: ["p1", "p2"] });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await publishResultsAction(PERIOD_ID);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID, notifiedCount: 0, warning: null } });
    expect(calls.tables).toEqual(["periods", "assignments", "notifications"]);
    expect(calls.inserted).toEqual([]);
  });

  it("keeps the publication, warns and inserts nothing when reading existing notifications fails", async () => {
    const { client, calls } = fakePublishClient({
      row: { id: PERIOD_ID },
      ratees: ["p1"],
      notifiedReadError: { message: "rls" },
    });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await publishResultsAction(PERIOD_ID);

    expect(result).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notifiedCount: null, warning: RESULT_MESSAGES.notificationsFailed },
    });
    expect(calls.inserted).toEqual([]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
  });

  it("keeps the publication and warns when the notification insert fails", async () => {
    const { client, calls } = fakePublishClient({
      row: { id: PERIOD_ID },
      ratees: ["p1"],
      insertError: { message: "rls" },
    });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    const result = await publishResultsAction(PERIOD_ID);

    expect(result).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notifiedCount: null, warning: RESULT_MESSAGES.notificationsFailed },
    });
    expect(calls.payloads).toHaveLength(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
  });

  it("refuses without notifying when the period is not approved, and refreshes the stale page", async () => {
    const { client, calls } = fakePublishClient({ row: null, ratees: ["p1"] });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await publishResultsAction(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.publishNotAllowed });
    expect(calls.tables).toEqual(["periods"]);
    expect(calls.inserted).toEqual([]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
  });
});

/** Yayından kaldırma için sahte client: periods update'ini ve diğer tablolara erişimi kaydeder. */
function fakeUnpublishClient(row: { id: string } | null) {
  resetRpc();
  const calls = {
    schemas: [] as string[],
    tables: [] as string[],
    payloads: [] as Record<string, unknown>[],
    eq: [] as [string, unknown][],
    selects: [] as string[],
  };
  const updateChain = {
    eq: (col: string, val: unknown) => {
      calls.eq.push([col, val]);
      return updateChain;
    },
    select: (columns: string) => {
      calls.selects.push(columns);
      return { maybeSingle: async () => ({ data: row, error: null }) };
    },
  };
  const schema = vi.fn((name: string) => {
    calls.schemas.push(name);
    return {
      rpc: recordRpc,
      from: (table: string) => {
        calls.tables.push(table);
        return {
          update: (changes: Record<string, unknown>) => {
            calls.payloads.push(changes);
            return updateChain;
          },
        };
      },
    };
  });
  return { client: { schema } as unknown as ServerClient, schema, calls };
}

describe("unpublishResultsAction Supabase/auth wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("checks periods:update with the server client and writes nothing when denied", async () => {
    const { client, calls } = fakeUnpublishClient(null);
    mocks.createClient.mockResolvedValue(client);
    mocks.requirePermission.mockResolvedValue({ ok: false, message: AUTH_MESSAGES.forbidden });

    expect(await unpublishResultsAction(PERIOD_ID)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.requirePermission).toHaveBeenCalledWith("periods", "update", { supabase: client });
    expect(calls.tables).toEqual([]);
    expect(calls.payloads).toEqual([]);
    expect(rpc.calls).toEqual([deniedLog("unpublish_results", "forbidden")]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("unpublishes only a closed, published period, keeps the approval, sends nothing and revalidates", async () => {
    const { client, calls } = fakeUnpublishClient({ id: PERIOD_ID });
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await unpublishResultsAction(PERIOD_ID)).toEqual({ ok: true, data: { id: PERIOD_ID } });
    expect(calls.schemas).toEqual(["deg360"]);
    // Yalnızca periods güncellenir: bildirim eklenmez ve silinmez.
    expect(calls.tables).toEqual(["periods"]);
    // approved_by ve approved_at payload'da yok: onay bilgisi korunur (AC4).
    expect(calls.payloads).toStrictEqual([{ result_status: "approved", published_at: null }]);
    expect(calls.eq).toEqual([
      ["id", PERIOD_ID],
      ["status", "closed"],
      ["result_status", "published"],
    ]);
    expect(calls.selects).toEqual(["id"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    // Yetkili kullanıcıda red kaydı yok.
    expect(rpc.calls).toEqual([]);
  });

  it("refuses when the period is not published and refreshes the stale page", async () => {
    const { client } = fakeUnpublishClient(null);
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await unpublishResultsAction(PERIOD_ID)).toEqual({
      ok: false,
      message: RESULT_MESSAGES.unpublishNotAllowed,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/donemler/${PERIOD_ID}/sonuclar`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/donemler");
    // Yetkili kullanıcıda red kaydı yok.
    expect(rpc.calls).toEqual([]);
  });

  it("does not revalidate for an invalid id", async () => {
    const { client, schema } = fakeUnpublishClient(null);
    mocks.createClient.mockResolvedValue(client);
    allow(client);

    expect(await unpublishResultsAction("not-a-uuid")).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
    expect(schema).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

/**
 * Hesaplama için sahte client: oturum (getClaims) ve ortak.has_permission sessionDeps üzerinden okunur.
 * `permitted`: participant_results:create izni. Okunan dönem yoktur (getPeriod null döner).
 */
function fakeComputeClient({ signedIn = true, permitted }: { signedIn?: boolean; permitted: boolean }) {
  resetRpc();
  const calls = { permissions: [] as [string, unknown][], tables: [] as string[] };
  const client = {
    auth: {
      getClaims: async () =>
        signedIn ? { data: { claims: { sub: USER_ID } }, error: null } : { data: null, error: null },
    },
    schema: (name: string) => {
      if (name === "ortak") {
        return {
          rpc: async (fn: string, args: unknown) => {
            calls.permissions.push([fn, args]);
            return { data: permitted, error: null };
          },
        };
      }
      return {
        rpc: recordRpc,
        from: (table: string) => {
          calls.tables.push(table);
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        },
      };
    },
  } as unknown as ServerClient;
  return { client, calls };
}

describe("computeResultsAction Supabase/auth wiring (US 3.2.3 AC3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("checks participant_results:create, reads nothing and logs the denial", async () => {
    const { client, calls } = fakeComputeClient({ permitted: false });
    mocks.createClient.mockResolvedValue(client);

    expect(await computeResultsAction(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(calls.permissions).toEqual([
      ["has_permission", { p_app: "degerlendirme", p_resource: "participant_results", p_action: "create" }],
    ]);
    expect(calls.tables).toEqual([]);
    expect(rpc.calls).toEqual([deniedLog("compute_results", "forbidden")]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("logs a denied request with an invalid id without the id", async () => {
    const { client } = fakeComputeClient({ permitted: false });
    mocks.createClient.mockResolvedValue(client);

    expect(await computeResultsAction("../baska-donem")).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(rpc.calls).toEqual([deniedLog("compute_results", "forbidden", null)]);
  });

  it("does not log a signed-out request or an allowed request", async () => {
    const signedOut = fakeComputeClient({ signedIn: false, permitted: false });
    mocks.createClient.mockResolvedValue(signedOut.client);
    expect(await computeResultsAction(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.notSignedIn });
    expect(rpc.calls).toEqual([]);

    const allowed = fakeComputeClient({ permitted: true });
    mocks.createClient.mockResolvedValue(allowed.client);
    expect(await computeResultsAction(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
    expect(allowed.calls.tables).toEqual(["periods"]);
    expect(rpc.calls).toEqual([]);
  });

  it("keeps the denial when writing the log fails, and logs the error to the server", async () => {
    const { client } = fakeComputeClient({ permitted: false });
    mocks.createClient.mockResolvedValue(client);
    rpc.error = { message: "audit down" };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await computeResultsAction(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(rpc.calls).toHaveLength(1);
    expect(consoleError).toHaveBeenCalledWith("[computeResultsAction]", expect.any(Error));
    consoleError.mockRestore();
  });
});
