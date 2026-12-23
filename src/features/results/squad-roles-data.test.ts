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

import { getSquadRoles } from "./squad-roles-data";

/** A client whose `ortak.users` select answers with `response`; records the call. */
function fakeClient(response: { data: unknown; error: { message: string; code?: string } | null }) {
  const calls: { schema?: string; table?: string; columns?: string; ids?: readonly string[] } = {};
  const client = {
    schema(name: string) {
      calls.schema = name;
      return {
        from(table: string) {
          calls.table = table;
          return {
            select(columns: string) {
              calls.columns = columns;
              return {
                in(_column: string, ids: readonly string[]) {
                  calls.ids = ids;
                  return Promise.resolve(response);
                },
              };
            },
          };
        },
      };
    },
  };
  return { client: client as unknown as ServerClient, calls };
}

function signedIn(client: ServerClient) {
  mocks.requireRole.mockResolvedValue({ ok: true, user: { id: "pe", role: "program_ekibi" }, supabase: client });
}

describe("getSquadRoles (Efe rev41)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("reads id and squad_role of the given participants from ortak.users (local database)", async () => {
    const { client, calls } = fakeClient({
      data: [
        { id: "u1", squad_role: "product_owner" },
        { id: "u2", squad_role: null },
      ],
      error: null,
    });
    signedIn(client);

    await expect(getSquadRoles(["u1", "u2"])).resolves.toEqual({ u1: "product_owner" });
    expect(calls).toEqual({ schema: "ortak", table: "users", columns: "id, squad_role", ids: ["u1", "u2"] });
    expect(mocks.requireRole).toHaveBeenCalledWith(["program_ekibi"]);
  });

  it("does not break when the column does not exist (shared/dev database): no roles, no error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = fakeClient({
      data: null,
      error: { code: "42703", message: "column users.squad_role does not exist" },
    });
    signedIn(client);

    await expect(getSquadRoles(["u1"])).resolves.toEqual({});
  });

  it("returns no roles when the query throws or the user is not program team", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.requireRole.mockRejectedValueOnce(new Error("network"));
    await expect(getSquadRoles(["u1"])).resolves.toEqual({});

    mocks.requireRole.mockResolvedValueOnce({ ok: false, message: "Yetkin yok" } as AuthResult);
    await expect(getSquadRoles(["u1"])).resolves.toEqual({});
  });

  it("does not query without participants", async () => {
    await expect(getSquadRoles([])).resolves.toEqual({});
    expect(mocks.requireRole).not.toHaveBeenCalled();
  });
});
