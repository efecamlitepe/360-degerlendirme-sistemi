import { describe, expect, it } from "vitest";

import {
  createdPeriodFeedback,
  periodErrorFeedback,
  serverFieldErrors,
} from "./period-form-result";
import { EDIT_MESSAGES, MESSAGES } from "./period-messages";

describe("createdPeriodFeedback", () => {
  it("links a system period to its questions, then to the list", () => {
    expect(createdPeriodFeedback("system", "p1")).toEqual({
      type: "success",
      message: "Dönem taslak olarak oluşturuldu.",
      links: [
        { href: "/donemler/p1/sorular", label: "Soruları ekle" },
        { href: "/donemler", label: "Dönemleri gör" },
      ],
    });
  });

  it("links an inventory period to its answer import", () => {
    const feedback = createdPeriodFeedback("baseline_inventory", "p2");
    expect(feedback.links?.[0]?.label).toBe("Cevapları aktar");
    expect(feedback.links?.[0]?.href).toContain("donem=p2");
  });
});

describe("serverFieldErrors", () => {
  it("keeps only form fields, in screen order, joining messages", () => {
    expect(
      serverFieldErrors({
        endsAt: ["Bitiş tarihi geçmişte olamaz."],
        other: ["x"],
        sprintId: ["Sprint seçimi zorunludur.", "Tekrar seç."],
        teamId: [],
      }),
    ).toEqual([
      { field: "sprintId", message: "Sprint seçimi zorunludur. Tekrar seç." },
      { field: "endsAt", message: "Bitiş tarihi geçmişte olamaz." },
    ]);
  });

  it("returns nothing without field errors", () => {
    expect(serverFieldErrors(undefined)).toEqual([]);
  });
});

describe("periodErrorFeedback", () => {
  const values = { sprintId: "7", teamId: "3" };

  it("links a conflict to the filtered list", () => {
    const feedback = periodErrorFeedback({ message: MESSAGES.conflict }, values, { isEdit: false });
    expect(feedback.type).toBe("error");
    expect(feedback.links?.[0]?.label).toBe("Mevcut dönemi gör");
    expect(feedback.links?.[0]?.href).toContain("/donemler");
  });

  it("treats a result with an existing period id as a conflict", () => {
    const feedback = periodErrorFeedback(
      { message: "Başka bir mesaj", existingPeriodId: "p9" },
      values,
      { isEdit: false },
    );
    expect(feedback.links?.[0]?.label).toBe("Mevcut dönemi gör");
  });

  it("links a gone draft back to the list only when editing", () => {
    expect(
      periodErrorFeedback({ message: EDIT_MESSAGES.notFound }, values, { isEdit: true }).links,
    ).toEqual([{ href: "/donemler", label: "Dönemlere dön" }]);
    expect(
      periodErrorFeedback({ message: EDIT_MESSAGES.notFound }, values, { isEdit: false }).links,
    ).toBeUndefined();
  });

  it("has no link for other errors", () => {
    expect(
      periodErrorFeedback({ message: MESSAGES.unexpected }, values, { isEdit: false }).links,
    ).toBeUndefined();
  });
});
