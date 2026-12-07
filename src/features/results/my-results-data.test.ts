import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthResult, ServerClient } from "@/lib/auth/guard";
import { AUTH_MESSAGES, type Role } from "@/lib/auth/roles";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn<
    (allowed: readonly Role[], options?: { supabase?: ServerClient }) => Promise<AuthResult>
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

import { getMyPeriodResultsData, getMyResultPeriodsData } from "./my-results-data";

const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";
const USER_ID = "00000000-0000-4000-8000-000000000010";
const MENTOR_ID = "00000000-0000-4000-8000-000000000041";

describe("my-results-data Supabase wiring (US 3.2.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
  });

  it("awaits connection(), enforces requireRole, and queries nothing when denied", async () => {
    const schema = vi.fn();
    const fakeSupabase = { schema } as unknown as ServerClient;
    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requireRole.mockResolvedValue({
      ok: false,
      message: AUTH_MESSAGES.forbidden,
    });

    const listResult = await getMyResultPeriodsData();
    const detailResult = await getMyPeriodResultsData(PERIOD_ID);

    expect(listResult).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(detailResult).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(mocks.connection).toHaveBeenCalledTimes(2);
    expect(mocks.requireRole).toHaveBeenCalledWith(
      ["katilimci", "mentor", "program_ekibi"],
      { supabase: fakeSupabase },
    );
    expect(schema).not.toHaveBeenCalled();
  });

  it("getMyResultPeriodsData filters participant_results by session userId and periods by result_status = published", async () => {
    const participantEq: [string, unknown][] = [];
    const periodsEq: [string, unknown][] = [];

    const fakeSupabase = {
      schema: (schemaName: string) => {
        if (schemaName === "ortak") {
          return {
            from: () => ({
              select: () => ({
                in: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }

        return {
          from: (table: string) => ({
            select: () => {
              if (table === "participant_results") {
                return {
                  eq: async (col: string, val: unknown) => {
                    participantEq.push([col, val]);
                    return {
                      data: [{ period_id: PERIOD_ID, participant_id: USER_ID }],
                      error: null,
                    };
                  },
                };
              }
              if (table === "periods") {
                return {
                  in: () => ({
                    eq: async (col: string, val: unknown) => {
                      periodsEq.push([col, val]);
                      return {
                        data: [
                          {
                            id: PERIOD_ID,
                            title: "Sprint 4",
                            sprint_id: null,
                            team_id: null,
                            ends_at: "2026-12-01T20:59:00Z",
                            published_at: "2026-12-03T10:00:00Z",
                            status: "closed",
                            result_status: "published",
                          },
                        ],
                        error: null,
                      };
                    },
                  }),
                };
              }
              throw new Error(`Unexpected table: ${table}`);
            },
          }),
        };
      },
    } as unknown as ServerClient;

    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requireRole.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "katilimci" },
      supabase: fakeSupabase,
    });

    const res = await getMyResultPeriodsData();
    expect(res).toEqual({
      ok: true,
      data: [{ id: PERIOD_ID, title: "Sprint 4" }],
    });
    expect(participantEq).toEqual([["participant_id", USER_ID]]);
    expect(periodsEq).toEqual([["result_status", "published"]]);
  });

  it("getMyPeriodResultsData filters participant_results by (period_id, userId), calls get_my_comments, and selects only id, name, surname from ortak.users", async () => {
    const selectedColumns = new Map<string, string>();
    const participantResultsEq: [string, unknown][] = [];
    const rpcCalls: [string, unknown][] = [];

    const fakeSupabase = {
      schema: (schemaName: string) => {
        if (schemaName === "ortak") {
          return {
            from: (table: string) => ({
              select: (columns: string) => {
                selectedColumns.set(`ortak.${table}`, columns);
                return {
                  in: async () => ({
                    data: [{ id: MENTOR_ID, name: "Cem", surname: "Arslan" }],
                    error: null,
                  }),
                };
              },
            }),
          };
        }

        return {
          rpc: async (fn: string, args: unknown) => {
            rpcCalls.push([fn, args]);
            return {
              data: [
                {
                  competency_id: "c1",
                  rater_type: "mentor",
                  texts: ["Mentor yorumu"],
                  rater_id: MENTOR_ID,
                },
              ],
              error: null,
            };
          },
          from: (table: string) => ({
            select: (columns: string) => {
              selectedColumns.set(`deg360.${table}`, columns);
              if (table === "periods") {
                return {
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: PERIOD_ID,
                        title: "Sprint 4",
                        sprint_id: null,
                        team_id: null,
                        status: "closed",
                        result_status: "published",
                        source: "system",
                      },
                      error: null,
                    }),
                  }),
                };
              }
              if (table === "participant_results") {
                const chain = {
                  eq: (col: string, val: unknown) => {
                    participantResultsEq.push([col, val]);
                    return chain;
                  },
                  then: (
                    resolve: (val: { data: unknown[]; error: null }) => unknown,
                  ) =>
                    Promise.resolve({
                      data: [
                        {
                          participant_id: USER_ID,
                          competency_id: "c1",
                          rater_type: "teammate",
                          rater_id: null,
                          avg_score: 4.2,
                          rater_count: 3,
                          hidden_by_threshold: false,
                          level_id: "lvl-1",
                        },
                        {
                          participant_id: USER_ID,
                          competency_id: "c1",
                          rater_type: "mentor",
                          rater_id: null,
                          avg_score: 4.5,
                          rater_count: 1,
                          hidden_by_threshold: false,
                          level_id: "lvl-1",
                        },
                        {
                          participant_id: USER_ID,
                          competency_id: "c1",
                          rater_type: "mentor",
                          rater_id: MENTOR_ID,
                          avg_score: 4.5,
                          rater_count: 1,
                          hidden_by_threshold: false,
                          level_id: "lvl-1",
                        },
                      ],
                      error: null,
                    }).then(resolve),
                };
                return chain;
              }
              if (table === "score_levels") {
                return {
                  eq: async () => ({
                    data: [{ id: "lvl-1", label: "Güçlü" }],
                    error: null,
                  }),
                };
              }
              if (table === "competencies") {
                return {
                  in: async () => ({
                    data: [{ id: "c1", name: "İletişim" }],
                    error: null,
                  }),
                };
              }
              throw new Error(`Unexpected table: ${table}`);
            },
          }),
        };
      },
    } as unknown as ServerClient;

    mocks.createClient.mockResolvedValue(fakeSupabase);
    mocks.requireRole.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "katilimci" },
      supabase: fakeSupabase,
    });

    const res = await getMyPeriodResultsData(PERIOD_ID);
    expect(res.ok).toBe(true);
    expect(participantResultsEq).toEqual([
      ["period_id", PERIOD_ID],
      ["participant_id", USER_ID],
    ]);
    expect(rpcCalls).toEqual([["get_my_comments", { p_period_id: PERIOD_ID }]]);
    expect(selectedColumns.get("ortak.users")).toBe("id, name, surname");
    expect(selectedColumns.get("deg360.participant_results")).not.toContain(
      "computed_at",
    );
  });
});
