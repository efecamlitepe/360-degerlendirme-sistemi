import { describe, expect, it, vi } from "vitest";

import { grantPeerReview, revokePeerReview } from "./grant-peer-review";
import { PEER_REVIEW_GRANT_MESSAGES } from "./rules";

const VIEWER = "00000000-0000-4000-8000-0000000000aa";
const OTHER = "00000000-0000-4000-8000-0000000000bb";

const allow = async () => ({ ok: true as const, userId: VIEWER });
const deny = async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." });
const dbError = (code: string) => Object.assign(new Error("db"), { code });

describe("grantPeerReview", () => {
  it("grants to another program team member", async () => {
    const grant = vi.fn(async () => {});
    const result = await grantPeerReview({ userId: OTHER }, { authorize: allow, grant });
    expect(result).toEqual({ ok: true, data: { userId: OTHER } });
    expect(grant).toHaveBeenCalledWith(OTHER);
  });

  it("checks permission before reading the input", async () => {
    const grant = vi.fn(async () => {});
    const result = await grantPeerReview({ userId: "abc" }, { authorize: deny, grant });
    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(grant).not.toHaveBeenCalled();
  });

  it("refuses granting to oneself on the server (AC6)", async () => {
    const grant = vi.fn(async () => {});
    const result = await grantPeerReview({ userId: VIEWER }, { authorize: allow, grant });
    expect(result).toEqual({ ok: false, message: PEER_REVIEW_GRANT_MESSAGES.selfGrant });
    expect(grant).not.toHaveBeenCalled();
  });

  it("returns the schema message for an invalid id", async () => {
    const grant = vi.fn(async () => {});
    const result = await grantPeerReview({ userId: "abc" }, { authorize: allow, grant });
    expect(result).toEqual({ ok: false, message: PEER_REVIEW_GRANT_MESSAGES.userInvalid });
    expect(grant).not.toHaveBeenCalled();
  });

  it.each([
    ["42501", PEER_REVIEW_GRANT_MESSAGES.forbidden],
    ["P0001", PEER_REVIEW_GRANT_MESSAGES.grantRejected],
  ])("maps the expected database error %s without logging it", async (code, message) => {
    const logError = vi.fn();
    const result = await grantPeerReview(
      { userId: OTHER },
      { authorize: allow, grant: async () => Promise.reject(dbError(code)), logError },
    );
    expect(result).toEqual({ ok: false, message });
    expect(logError).not.toHaveBeenCalled();
  });

  it("logs an unexpected error and shows a generic message", async () => {
    const logError = vi.fn();
    const result = await grantPeerReview(
      { userId: OTHER },
      { authorize: allow, grant: async () => Promise.reject(new Error("network")), logError },
    );
    expect(result).toEqual({ ok: false, message: PEER_REVIEW_GRANT_MESSAGES.grantFailed });
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe("revokePeerReview", () => {
  it("revokes with a trimmed reason", async () => {
    const revoke = vi.fn(async () => {});
    const result = await revokePeerReview({ userId: OTHER, reason: "  ayrıldı " }, { authorize: allow, revoke });
    expect(result).toEqual({ ok: true, data: { userId: OTHER } });
    expect(revoke).toHaveBeenCalledWith(OTHER, "ayrıldı");
  });

  it("lets a person revoke their own grant", async () => {
    const revoke = vi.fn(async () => {});
    const result = await revokePeerReview({ userId: VIEWER }, { authorize: allow, revoke });
    expect(result.ok).toBe(true);
    expect(revoke).toHaveBeenCalledWith(VIEWER, undefined);
  });

  it("does not revoke without permission", async () => {
    const revoke = vi.fn(async () => {});
    const result = await revokePeerReview({ userId: OTHER }, { authorize: deny, revoke });
    expect(result.ok).toBe(false);
    expect(revoke).not.toHaveBeenCalled();
  });

  it("maps a missing active grant (P0002)", async () => {
    const result = await revokePeerReview(
      { userId: OTHER },
      { authorize: allow, revoke: async () => Promise.reject(dbError("P0002")) },
    );
    expect(result).toEqual({ ok: false, message: PEER_REVIEW_GRANT_MESSAGES.noActiveGrant });
  });
});
