import { describe, expect, it, vi } from "vitest";

import {
  activeProgramTeamIds,
  buildPeerReviewGrantsPageData,
  loadPeerReviewGrants,
  type ProgramTeamRoleRow,
} from "./load-peer-review-grants";
import { PEER_REVIEW_GRANT_MESSAGES } from "./rules";

const NOW = new Date("2026-12-15T12:00:00Z");
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const D = "00000000-0000-4000-8000-00000000000d";

describe("activeProgramTeamIds", () => {
  it("keeps only unexpired roles of open accounts", () => {
    const rows: ProgramTeamRoleRow[] = [
      { userId: A, expiresAt: null, isActive: true },
      { userId: B, expiresAt: "2027-01-01T00:00:00Z", isActive: null },
      { userId: C, expiresAt: "2026-12-01T00:00:00Z", isActive: true },
      { userId: D, expiresAt: null, isActive: false },
    ];
    expect([...activeProgramTeamIds(rows, NOW)]).toEqual([A, B]);
  });
});

describe("buildPeerReviewGrantsPageData", () => {
  const names = new Map([
    [A, "Zeynep Ak"],
    [B, "Çağrı Bal"],
    [C, "Ayşe Can"],
  ]);

  it("lists program team members by name with their active grant and marks the viewer", () => {
    const data = buildPeerReviewGrantsPageData({
      viewerId: A,
      programTeamIds: new Set([A, B]),
      grants: [
        { id: "g1", user_id: B, granted_by: A, granted_at: "2026-12-14T10:00:00Z", revoked_by: null, revoked_at: null },
      ],
      names,
    });

    expect(data.members).toEqual([
      {
        userId: B,
        fullName: "Çağrı Bal",
        isSelf: false,
        isProgramTeam: true,
        activeGrant: { grantedAt: "2026-12-14T10:00:00Z", grantedByName: "Zeynep Ak" },
      },
      { userId: A, fullName: "Zeynep Ak", isSelf: true, isProgramTeam: true, activeGrant: null },
    ]);
    expect(data.history).toEqual([]);
  });

  it("keeps a person who left the program team but still has a grant, so it can be revoked", () => {
    const data = buildPeerReviewGrantsPageData({
      viewerId: A,
      programTeamIds: new Set([A]),
      grants: [
        { id: "g1", user_id: C, granted_by: A, granted_at: "2026-12-10T10:00:00Z", revoked_by: null, revoked_at: null },
      ],
      names,
    });
    expect(data.members.find((row) => row.userId === C)).toMatchObject({ isProgramTeam: false });
  });

  it("puts revoked grants in the history, newest first, and a re-grant counts as active", () => {
    const data = buildPeerReviewGrantsPageData({
      viewerId: A,
      programTeamIds: new Set([A, B]),
      grants: [
        { id: "g1", user_id: B, granted_by: A, granted_at: "2026-12-01T10:00:00Z", revoked_by: A, revoked_at: "2026-12-02T10:00:00Z" },
        { id: "g2", user_id: B, granted_by: A, granted_at: "2026-12-03T10:00:00Z", revoked_by: B, revoked_at: "2026-12-04T10:00:00Z" },
        { id: "g3", user_id: B, granted_by: A, granted_at: "2026-12-05T10:00:00Z", revoked_by: null, revoked_at: null },
      ],
      names,
    });
    expect(data.history.map((row) => row.id)).toEqual(["g2", "g1"]);
    expect(data.history[0]).toMatchObject({ userName: "Çağrı Bal", revokedByName: "Çağrı Bal" });
    expect(data.members.find((row) => row.userId === B)?.activeGrant?.grantedAt).toBe("2026-12-05T10:00:00Z");
  });

  it("shows a dash for an unknown name", () => {
    const data = buildPeerReviewGrantsPageData({
      viewerId: A,
      programTeamIds: new Set([D]),
      grants: [],
      names,
    });
    expect(data.members[0]?.fullName).toBe("—");
  });
});

describe("loadPeerReviewGrants", () => {
  it("returns the denial without reading data", async () => {
    const listGrants = vi.fn();
    const result = await loadPeerReviewGrants({
      authorize: async () => ({ ok: false, message: "Bu işlem için yetkin yok." }),
      listProgramTeamRoleRows: vi.fn(),
      listGrants,
      listUsersByIds: vi.fn(),
    });
    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(listGrants).not.toHaveBeenCalled();
  });

  it("reads names of members, granters and revokers", async () => {
    const listUsersByIds = vi.fn<(userIds: string[]) => Promise<unknown>>(async () => [
      { id: A, name: "Zeynep", surname: "Ak" },
      { id: B, name: "Çağrı", surname: null },
    ]);
    const result = await loadPeerReviewGrants({
      authorize: async () => ({ ok: true, userId: A }),
      listProgramTeamRoleRows: async () => [{ userId: A, expiresAt: null, isActive: true }],
      listGrants: async () => [
        { id: "g1", user_id: B, granted_by: A, granted_at: "2026-12-01T10:00:00Z", revoked_by: C, revoked_at: "2026-12-02T10:00:00Z" },
      ],
      listUsersByIds,
      now: () => NOW,
    });

    expect(listUsersByIds.mock.calls[0]?.[0]).toEqual(expect.arrayContaining([A, B, C]));
    expect(result.ok && result.data.history[0]).toMatchObject({ userName: "Çağrı", revokedByName: "—" });
  });

  it("passes only names to the page: other columns of a user row never reach it (084 G2)", async () => {
    const result = await loadPeerReviewGrants({
      authorize: async () => ({ ok: true, userId: A }),
      listProgramTeamRoleRows: async () => [
        { userId: A, expiresAt: null, isActive: true },
        { userId: B, expiresAt: null, isActive: true },
      ],
      listGrants: async () => [],
      // A row with an extra contact column, as if the query still selected one.
      listUsersByIds: async () => [
        { id: A, name: "Zeynep", surname: "Ak", contact: "zeynep@ornek.test" },
        { id: B, name: null, surname: null, contact: "adsiz@ornek.test" },
      ],
      now: () => NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.members.map((member) => Object.keys(member).sort())).toEqual([
      ["activeGrant", "fullName", "isProgramTeam", "isSelf", "userId"],
      ["activeGrant", "fullName", "isProgramTeam", "isSelf", "userId"],
    ]);
    expect(JSON.stringify(result.data)).not.toContain("@");
  });

  it("logs a read failure and returns a Turkish message", async () => {
    const logError = vi.fn();
    const result = await loadPeerReviewGrants({
      authorize: async () => ({ ok: true, userId: A }),
      listProgramTeamRoleRows: async () => Promise.reject(new Error("db down")),
      listGrants: async () => [],
      listUsersByIds: vi.fn(),
      logError,
    });
    expect(result).toEqual({ ok: false, message: PEER_REVIEW_GRANT_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalledOnce();
  });
});
