import { describe, expect, it, vi } from "vitest";

import {
  createChoiceBackLink,
  createChoiceFromSearchParams,
  CREATE_CHOICE_CARDS,
  CREATE_CHOICE_MESSAGES,
  initialSourceForChoice,
  loadCreateChoice,
  requestedIterationId,
  SPRINT_CREATE_HREF,
  STANDALONE_CREATE_HREF,
  WIZARD_BACK_LINK,
  type LoadCreateChoiceDeps,
} from "./create-choice";
import type { IterationRow } from "./load-period-list";

describe("createChoiceFromSearchParams", () => {
  it("shows the choice screen without a parameter", () => {
    expect(createChoiceFromSearchParams({})).toBeNull();
  });

  it("reads ?tur=sprint, ?tur=bagimsiz and ?tur=envanter", () => {
    expect(createChoiceFromSearchParams({ tur: "sprint" })).toBe("sprint");
    expect(createChoiceFromSearchParams({ tur: "bagimsiz" })).toBe("standalone");
    expect(createChoiceFromSearchParams({ tur: "envanter" })).toBe("inventory");
  });

  it("uses the first value of a repeated parameter", () => {
    expect(createChoiceFromSearchParams({ tur: ["bagimsiz", "sprint"] })).toBe("standalone");
  });

  it("maps the older ?kaynak=bagimsiz links to standalone", () => {
    expect(createChoiceFromSearchParams({ kaynak: "bagimsiz" })).toBe("standalone");
  });

  it("prefers ?tur= over ?kaynak=", () => {
    expect(createChoiceFromSearchParams({ tur: "sprint", kaynak: "bagimsiz" })).toBe("sprint");
  });

  it("ignores unknown values", () => {
    expect(createChoiceFromSearchParams({ tur: "baska" })).toBeNull();
    expect(createChoiceFromSearchParams({ tur: "toString" })).toBeNull();
    expect(createChoiceFromSearchParams({ kaynak: "sistem" })).toBeNull();
    expect(createChoiceFromSearchParams({ tur: "baska", kaynak: "bagimsiz" })).toBe("standalone");
  });
});

describe("initialSourceForChoice", () => {
  it("preselects the system source for sprint and the inventory for standalone", () => {
    expect(initialSourceForChoice("sprint")).toBe("system");
    expect(initialSourceForChoice("standalone")).toBe("baseline_inventory");
    expect(initialSourceForChoice("inventory")).toBe("baseline_inventory");
  });
});

describe("links", () => {
  it("the three cards point to their pages, in order", () => {
    expect(SPRINT_CREATE_HREF).toBe("/donemler/yeni?tur=sprint");
    expect(STANDALONE_CREATE_HREF).toBe("/donemler/yeni?tur=bagimsiz");
    expect(CREATE_CHOICE_CARDS.map((card) => [card.title, card.href])).toEqual([
      ["Sprint değerlendirmesi", "/donemler/yeni?tur=sprint"],
      ["Sprintten bağımsız değerlendirme", "/donemler/yeni?tur=bagimsiz"],
      ["Envanter testi", "/donemler/yeni?tur=envanter"],
    ]);
  });

  it("the wizard goes back to the choice screen", () => {
    expect(WIZARD_BACK_LINK).toEqual({ href: "/donemler/yeni", label: "Değerlendirme Oluştur" });
  });

  it("the choice screen goes back to the iteration's list", () => {
    expect(createChoiceBackLink({ id: 8, name: " Güz 2026 Dönemi " })).toEqual({
      href: "/donemler?donem=8",
      label: "Güz 2026 Dönemi",
    });
    expect(createChoiceBackLink(null)).toEqual({ href: "/donemler", label: "Değerlendirme dönemleri" });
  });

  it("reads ?donem= as the requested iteration", () => {
    expect(requestedIterationId({ donem: "8" })).toBe(8);
    expect(requestedIterationId({ donem: "x" })).toBeUndefined();
    expect(requestedIterationId({})).toBeUndefined();
  });
});

const ITERATIONS: IterationRow[] = [
  { id: 7, name: "Bahar 2026 Dönemi", startsOn: "2026-02-01", endsOn: "2026-06-30" },
  { id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-09-01", endsOn: "2027-01-31" },
];
const NOW = new Date("2026-12-20T09:00:00.000Z");

function deps(overrides: Partial<LoadCreateChoiceDeps> = {}): LoadCreateChoiceDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const, userId: "u1" })),
    listIterations: vi.fn(async () => ITERATIONS),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("loadCreateChoice", () => {
  it("returns the iteration covering today by default", async () => {
    const result = await loadCreateChoice(deps(), undefined, NOW);
    expect(result).toEqual({ ok: true, data: { iteration: ITERATIONS[1] } });
  });

  it("returns the requested iteration when it exists", async () => {
    const result = await loadCreateChoice(deps(), 7, NOW);
    expect(result).toEqual({ ok: true, data: { iteration: ITERATIONS[0] } });
  });

  it("returns null when there is no iteration", async () => {
    const result = await loadCreateChoice(deps({ listIterations: async () => [] }), undefined, NOW);
    expect(result).toEqual({ ok: true, data: { iteration: null } });
  });

  it("checks permission before reading any data", async () => {
    const d = deps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Bu sayfaya erişim yetkin yok." })) });
    const result = await loadCreateChoice(d, undefined, NOW);
    expect(result).toEqual({ ok: false, message: "Bu sayfaya erişim yetkin yok." });
    expect(d.listIterations).not.toHaveBeenCalled();
  });

  it("logs an unexpected error and shows a generic message", async () => {
    const error = new Error("db down");
    const d = deps({ listIterations: async () => Promise.reject(error) });
    const result = await loadCreateChoice(d, undefined, NOW);
    expect(result).toEqual({ ok: false, message: CREATE_CHOICE_MESSAGES.unexpected });
    expect(d.logError).toHaveBeenCalledWith(error);
  });
});
