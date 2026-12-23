import { describe, expect, it, vi } from "vitest";

import {
  loadBell,
  loadNotificationsPage,
  loadPreferences,
  loadUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  savePreferences,
} from "./notification-service";
import { BELL_LIMIT, NOTIFICATION_MESSAGES as M, PAGE_LIMIT } from "./notifications";

const ID = "11111111-1111-4111-8111-111111111111";
const allow = vi.fn(async () => ({ ok: true as const, userId: "u1" }));
const deny = vi.fn(async () => ({ ok: false as const, message: "Oturum açman gerekiyor." }));

const rows = [
  {
    id: ID,
    kind: "reminder",
    period_id: "p1",
    period_title: "Sprint 5",
    remaining_count: 2,
    payload: null,
    created_at: "2026-12-18T10:00:00Z",
    read_at: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    kind: "results_published",
    period_id: "p1",
    period_title: "Sprint 5",
    remaining_count: null,
    payload: null,
    created_at: "2026-12-17T10:00:00Z",
    read_at: "2026-12-17T11:00:00Z",
  },
];

const prefsRow = { notify_reminder: true, notify_period: true, notify_results: false, notify_access: true, theme: "light" };

describe("loadBell", () => {
  it("does not read when the session check fails", async () => {
    const list = vi.fn();
    expect(await loadBell({ authorize: deny, countUnread: vi.fn(), list })).toEqual({
      ok: false,
      message: "Oturum açman gerekiyor.",
    });
    expect(list).not.toHaveBeenCalled();
  });

  it("returns the unread count and the latest items", async () => {
    const list = vi.fn(async () => rows);
    const result = await loadBell({ authorize: allow, countUnread: async () => 5, list });
    expect(list).toHaveBeenCalledWith(BELL_LIMIT);
    expect(result.ok && result.data.unreadCount).toBe(5);
    expect(result.ok && result.data.items.map((item) => item.kind)).toEqual(["reminder", "results_published"]);
  });

  it("hides technical errors", async () => {
    const logError = vi.fn();
    const result = await loadBell({
      authorize: allow,
      countUnread: async () => {
        throw new Error("permission denied for function");
      },
      list: async () => rows,
      logError,
    });
    expect(result).toEqual({ ok: false, message: M.loadFailed });
    expect(logError).toHaveBeenCalled();
  });
});

describe("loadUnreadCount", () => {
  it("does not read when the session check fails", async () => {
    const countUnread = vi.fn();
    expect(await loadUnreadCount({ authorize: deny, countUnread })).toEqual({
      ok: false,
      message: "Oturum açman gerekiyor.",
    });
    expect(countUnread).not.toHaveBeenCalled();
  });

  it("returns the non-negative unread count", async () => {
    const result = await loadUnreadCount({ authorize: allow, countUnread: async () => 7 });
    expect(result).toEqual({ ok: true, data: 7 });
  });

  it("hides technical errors", async () => {
    const logError = vi.fn();
    const result = await loadUnreadCount({
      authorize: allow,
      countUnread: async () => {
        throw new Error("rpc failed");
      },
      logError,
    });
    expect(result).toEqual({ ok: false, message: M.loadFailed });
    expect(logError).toHaveBeenCalled();
  });
});

describe("loadNotificationsPage", () => {
  it("filters but counts all notifications", async () => {
    const list = vi.fn(async () => rows);
    const result = await loadNotificationsPage("unread", { authorize: allow, list });
    expect(list).toHaveBeenCalledWith(PAGE_LIMIT);
    expect(result).toMatchObject({ ok: true, data: { filter: "unread", totalCount: 2, unreadCount: 1 } });
    expect(result.ok && result.data.items.map((item) => item.id)).toEqual([ID]);
  });
});

describe("markNotificationRead", () => {
  it("rejects an invalid id without calling the database", async () => {
    const markRead = vi.fn();
    expect(await markNotificationRead("abc", { authorize: allow, markRead })).toEqual({ ok: false, message: M.invalidId });
    expect(markRead).not.toHaveBeenCalled();
  });

  it("checks the session before validating", async () => {
    const markRead = vi.fn();
    expect((await markNotificationRead(ID, { authorize: deny, markRead })).ok).toBe(false);
    expect(markRead).not.toHaveBeenCalled();
  });

  it("marks the notification read", async () => {
    const markRead = vi.fn(async () => true);
    expect(await markNotificationRead(ID, { authorize: allow, markRead })).toEqual({ ok: true, data: null });
    expect(markRead).toHaveBeenCalledWith(ID);
  });
});

describe("markAllNotificationsRead", () => {
  it("returns how many were marked", async () => {
    expect(await markAllNotificationsRead({ authorize: allow, markAllRead: async () => 3 })).toEqual({
      ok: true,
      data: { count: 3 },
    });
  });

  it("maps a database error to a message", async () => {
    const result = await markAllNotificationsRead({
      authorize: allow,
      markAllRead: async () => {
        throw new Error("boom");
      },
    });
    expect(result).toEqual({ ok: false, message: M.markFailed });
  });
});

describe("preferences", () => {
  it("loads the current preferences", async () => {
    expect(await loadPreferences({ authorize: allow, get: async () => [prefsRow] })).toEqual({
      ok: true,
      data: { notifyReminder: true, notifyPeriod: true, notifyResults: false, notifyAccess: true },
    });
  });

  it("validates before saving and returns the saved state", async () => {
    const set = vi.fn(async () => ({ ...prefsRow, notify_results: true }));
    expect(await savePreferences({ notifyReminder: true }, { authorize: allow, set })).toEqual({
      ok: false,
      message: M.preferencesSaveFailed,
    });
    expect(set).not.toHaveBeenCalled();

    const result = await savePreferences(
      { notifyReminder: true, notifyPeriod: true, notifyResults: true, notifyAccess: true },
      { authorize: allow, set },
    );
    expect(set).toHaveBeenCalledWith({
      p_notify_reminder: true,
      p_notify_period: true,
      p_notify_results: true,
      p_notify_access: true,
    });
    expect(result).toEqual({
      ok: true,
      data: { notifyReminder: true, notifyPeriod: true, notifyResults: true, notifyAccess: true },
    });
  });
});
