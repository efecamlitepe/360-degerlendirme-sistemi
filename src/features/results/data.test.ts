// Sonuç ekranının Supabase bağlantısı: reddedilen erişimin kaydı (US 3.2.3 AC3); get-overall-completion.test.ts düzeninde.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerClient } from "@/lib/auth/guard";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn<() => Promise<ServerClient>>(),
  connection: vi.fn<() => Promise<void>>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));

import { getResultsPageData } from "./data";
import { RESULT_MESSAGES } from "./messages";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";

/**
 * Sahte client: oturum (getClaims), ortak.has_permission ve deg360 çağrılarını kaydeder.
 * `permitted`: participant_results:read izni. Okunan dönem yoktur (getPeriod null döner).
 */
function fakeClient({
  signedIn = true,
  permitted,
  rpcError = null,
}: {
  signedIn?: boolean;
  permitted: boolean;
  rpcError?: { message: string } | null;
}) {
  const calls = {
    permissions: [] as [string, unknown][],
    deg360Rpc: [] as [string, unknown][],
    tables: [] as string[],
  };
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
          from: (table: string) => {
            throw new Error(`Unexpected ortak table: ${table}`);
          },
        };
      }
      return {
        rpc: async (fn: string, args: unknown) => {
          calls.deg360Rpc.push([fn, args]);
          return { data: null, error: rpcError };
        },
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

describe("getResultsPageData access denial log (US 3.2.3 AC2, AC3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
  });

  it("calls deg360.log_access_denied for a user without participant_results:read and reads no data", async () => {
    const { client, calls } = fakeClient({ permitted: false });
    mocks.createClient.mockResolvedValue(client);

    expect(await getResultsPageData(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(calls.permissions).toEqual([
      ["has_permission", { p_app: "degerlendirme", p_resource: "participant_results", p_action: "read" }],
    ]);
    expect(calls.deg360Rpc).toEqual([
      ["log_access_denied", { p_resource: "results_page", p_detail: { reason: "forbidden", period_id: PERIOD_ID } }],
    ]);
    expect(calls.tables).toEqual([]);
  });

  it("logs a denied request with an invalid id without the id", async () => {
    const { client, calls } = fakeClient({ permitted: false });
    mocks.createClient.mockResolvedValue(client);

    expect(await getResultsPageData("../baska-donem")).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(calls.deg360Rpc).toEqual([
      ["log_access_denied", { p_resource: "results_page", p_detail: { reason: "forbidden" } }],
    ]);
  });

  it("does not call log_access_denied for an allowed user", async () => {
    const { client, calls } = fakeClient({ permitted: true });
    mocks.createClient.mockResolvedValue(client);

    expect(await getResultsPageData(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
    expect(calls.tables).toEqual(["periods"]);
    expect(calls.deg360Rpc).toEqual([]);
  });

  it("does not call log_access_denied for a signed-out request", async () => {
    const { client, calls } = fakeClient({ signedIn: false, permitted: false });
    mocks.createClient.mockResolvedValue(client);

    expect(await getResultsPageData(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.notSignedIn });
    expect(calls.permissions).toEqual([]);
    expect(calls.deg360Rpc).toEqual([]);
  });

  it("keeps the denial when writing the log fails, and logs the error to the server", async () => {
    const { client, calls } = fakeClient({ permitted: false, rpcError: { message: "audit down" } });
    mocks.createClient.mockResolvedValue(client);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await getResultsPageData(PERIOD_ID)).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(calls.deg360Rpc).toHaveLength(1);
    expect(consoleError).toHaveBeenCalledWith("[getResultsPageData]", expect.any(Error));
    consoleError.mockRestore();
  });
});
