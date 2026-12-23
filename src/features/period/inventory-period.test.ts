import { describe, expect, it } from "vitest";

import {
  inventoryBackHref,
  inventoryPeriodAction,
  inventoryPeriodSubtitle,
  inventoryPeriodTitle,
  inventoryRecordsHref,
  inventoryScopeCount,
  splitIstanbulDateTime,
} from "./inventory-period";

const ID = "5eed3000-0000-4000-8000-0000000000a1";

describe("inventoryPeriodTitle / inventoryPeriodSubtitle", () => {
  it("names the start and end inventory", () => {
    expect(inventoryPeriodTitle("baseline_inventory")).toBe("Program geneli • Başlangıç envanteri");
    expect(inventoryPeriodTitle("end_inventory")).toBe("Program geneli • Bitiş envanteri");
    expect(inventoryPeriodSubtitle("baseline_inventory")).toBe("Program başı envanteri");
    expect(inventoryPeriodSubtitle("end_inventory")).toBe("Program sonu envanteri");
  });
});

describe("inventoryBackHref", () => {
  it("goes to the period list of the iteration", () => {
    expect(inventoryBackHref(7)).toBe("/donemler?donem=7");
    expect(inventoryBackHref(null)).toBe("/donemler");
  });
});

describe("splitIstanbulDateTime", () => {
  it("splits a moment into Turkey date and time", () => {
    expect(splitIstanbulDateTime("2026-11-16T06:00:00.000Z")).toEqual({ date: "16.11.2026", time: "09:00" });
  });

  it("gives dashes for an invalid value", () => {
    expect(splitIstanbulDateTime("not a date")).toEqual({ date: "—", time: "—" });
  });
});

describe("inventoryScopeCount", () => {
  const self = (id: string) => ({ status: "pending", raterType: "self", raterId: id, rateeId: id });

  it("counts the inventory's own distinct participants", () => {
    expect(inventoryScopeCount([self("a"), self("b"), self("a")], [self("x")])).toBe(2);
  });

  it("falls back to the distinct participants of the squad periods", () => {
    const squadRows = [
      { status: "completed", raterType: "teammate", raterId: "a", rateeId: "b" },
      { status: "pending", raterType: "self", raterId: "a", rateeId: "a" },
      // Member-to-X: the participant is the rater (same rule as the period list).
      { status: "pending", raterType: "member_to_mentor", raterId: "c", rateeId: "mentor-1" },
      { status: "pending", raterType: "mentor", raterId: "mentor-1", rateeId: "b" },
    ];
    expect(inventoryScopeCount([], squadRows)).toBe(3);
  });

  it("is zero without any task", () => {
    expect(inventoryScopeCount([], [])).toBe(0);
  });
});

describe("inventoryPeriodAction", () => {
  it("edits a draft", () => {
    expect(inventoryPeriodAction(ID, "draft", false)).toEqual({
      kind: "edit",
      href: `/donemler/${ID}/duzenle`,
      label: "Düzenle",
    });
  });

  it("closes an open period only with permission", () => {
    expect(inventoryPeriodAction(ID, "active", true)).toEqual({ kind: "close" });
    expect(inventoryPeriodAction(ID, "active", false)).toBeNull();
  });

  it("opens the results of a closed or approved period", () => {
    for (const status of ["closed", "approved"] as const) {
      expect(inventoryPeriodAction(ID, status, true)).toEqual({
        kind: "results",
        href: `/donemler/${ID}/sonuclar`,
        label: "Sonuçları gör",
      });
    }
  });

  it("unpublishes a published period with permission, else shows its results", () => {
    expect(inventoryPeriodAction(ID, "published", true)).toEqual({ kind: "unpublish" });
    expect(inventoryPeriodAction(ID, "published", false)?.kind).toBe("results");
  });

  it("has no action for an unknown status", () => {
    expect(inventoryPeriodAction(ID, "unknown", true)).toBeNull();
  });
});

describe("inventoryRecordsHref", () => {
  it("opens the inventory answers page", () => {
    expect(inventoryRecordsHref(ID)).toBe(`/donemler/${ID}/cevaplar`);
  });
});
