import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthResult, ServerClient } from "@/lib/auth/guard";
import type { Role } from "@/lib/auth/roles";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn<(allowed: readonly Role[], options?: unknown) => Promise<AuthResult>>(),
  connection: vi.fn<() => Promise<void>>(async () => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/lib/auth/guard", () => ({ requireRole: mocks.requireRole }));

import { getRaterTasks } from "./rater-tasks-data";

type Response = { data: unknown; error: { message: string } | null };

/** Chainable fake: every filter returns itself; awaiting it gives the table's response. */
function fakeClient(responses: Record<string, Response>) {
  const selects: Record<string, string> = {};
  const client = {
    schema: () => ({
      from(table: string) {
        const query = {
          select(columns: string) {
            selects[table] = columns;
            return query;
          },
          eq: () => query,
          in: () => query,
          is: () => query,
          order: () => query,
          range: () => query,
          then(resolve: (value: Response) => unknown, reject: (reason: unknown) => unknown) {
            // Second page of a paged read is empty.
            const response = responses[table]!;
            responses[table] = { data: [], error: null };
            return Promise.resolve(response).then(resolve, reject);
          },
        };
        return query;
      },
    }),
  };
  return { client: client as unknown as ServerClient, selects };
}

function signedIn(client: ServerClient) {
  mocks.requireRole.mockResolvedValue({ ok: true, user: { id: "pe", role: "program_ekibi" }, supabase: client });
}

describe("getRaterTasks (Efe rev43)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("reads only task status (no responses or scores) and names the ratees", async () => {
    const { client, selects } = fakeClient({
      assignments: {
        data: [
          { rater_id: "u1", ratee_id: "u2", rater_type: "teammate", status: "pending" },
          { rater_id: "u1", ratee_id: "m1", rater_type: "member_to_mentor", status: "completed" },
        ],
        error: null,
      },
      users: {
        data: [
          { id: "u2", name: "Ali", surname: "Demir" },
          { id: "m1", name: "Burak", surname: "Aydın" },
        ],
        error: null,
      },
    });
    signedIn(client);

    await expect(getRaterTasks("p1", ["u1"])).resolves.toEqual({
      u1: [
        { rateeId: "u2", rateeName: "Ali Demir", raterType: "teammate", status: "pending" },
        { rateeId: "m1", rateeName: "Burak Aydın", raterType: "member_to_mentor", status: "completed" },
      ],
    });
    expect(selects).toEqual({ assignments: "rater_id, ratee_id, rater_type, status", users: "id, name, surname" });
    expect(mocks.requireRole.mock.calls[0]?.[0]).toEqual(["program_ekibi"]);
  });

  it("returns no tasks on a read error, so the detail shows counts only", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = fakeClient({ assignments: { data: null, error: { message: "permission denied" } } });
    signedIn(client);

    await expect(getRaterTasks("p1", ["u1"])).resolves.toEqual({});
  });

  it("returns no tasks without permission or without participants", async () => {
    mocks.requireRole.mockResolvedValueOnce({ ok: false, message: "Yetkin yok" } as AuthResult);
    await expect(getRaterTasks("p1", ["u1"])).resolves.toEqual({});
    await expect(getRaterTasks("p1", [])).resolves.toEqual({});
    expect(mocks.requireRole).toHaveBeenCalledTimes(1);
  });
});
