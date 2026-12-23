import { describe, expect, it, vi } from "vitest";

import type { AuthResult } from "@/lib/auth/guard";

import { loadIterationLevelsPage, pickIteration, saveIterationLevels } from "./iteration-levels-load";

const pe = { ok: true, user: { id: "u1", role: "program_ekibi" }, supabase: {} } as unknown as AuthResult;
const dir = { ok: true, user: { id: "u2", role: "direktor" }, supabase: {} } as unknown as AuthResult;

const ITERATIONS = [
  { id: 96, name: "2026 Bahar", starts_on: "2026-02-01", ends_on: "2026-06-30" },
  { id: 97, name: "2026 Güz", starts_on: "2026-09-01", ends_on: "2027-01-31" },
];
const ROWS = [
  { id: "b", label: "İleri", min_score: "4.00", max_score: "5.00", position: 2, updated_at: "2026-12-21T10:00:00Z" },
  { id: "a", label: "Yetkin", min_score: 1, max_score: 3.99, position: 1, updated_at: "2026-12-21T11:00:00Z" },
];

function loadDeps(auth: AuthResult) {
  return {
    authorize: vi.fn(async () => auth),
    listIterations: vi.fn(async () => ITERATIONS),
    listLevels: vi.fn(async () => ROWS),
    today: () => "2026-12-21",
    logError: vi.fn(),
  };
}

describe("pickIteration", () => {
  const list = ITERATIONS.map((i) => ({ id: i.id, name: i.name, startsOn: i.starts_on, endsOn: i.ends_on }));
  it("geçerli parametre, yoksa bugünü kapsayan, o da yoksa en son başlayan", () => {
    expect(pickIteration(list, 96, "2026-12-21")?.id).toBe(96);
    expect(pickIteration(list, 999, "2026-12-21")?.id).toBe(97);
    expect(pickIteration(list, null, "2026-07-15")?.id).toBe(97);
    expect(pickIteration([], null, "2026-07-15")).toBeNull();
  });
});

describe("loadIterationLevelsPage", () => {
  it("seviyeleri sıraya koyar, sayıya çevirir, en son updated_at'i ve düzenleme iznini verir", async () => {
    const deps = loadDeps(pe);
    const result = await loadIterationLevelsPage(null, "program", deps);
    expect(deps.listLevels).toHaveBeenCalledWith(97, "program");
    expect(result).toEqual({
      ok: true,
      data: {
        iterations: [
          { id: 97, name: "2026 Güz", startsOn: "2026-09-01", endsOn: "2027-01-31" },
          { id: 96, name: "2026 Bahar", startsOn: "2026-02-01", endsOn: "2026-06-30" },
        ],
        iteration: { id: 97, name: "2026 Güz", startsOn: "2026-09-01", endsOn: "2027-01-31" },
        levels: [
          { id: "a", label: "Yetkin", minScore: 1, maxScore: 3.99, position: 1 },
          { id: "b", label: "İleri", minScore: 4, maxScore: 5, position: 2 },
        ],
        updatedAt: "2026-12-21T11:00:00Z",
        canEdit: true,
      },
    });
  });

  it("direktör okur ama düzenleyemez; yetkisiz çağrı veriye gitmez", async () => {
    const result = await loadIterationLevelsPage(null, "program", loadDeps(dir));
    expect(result.ok && result.data.canEdit).toBe(false);

    const denied = loadDeps({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(await loadIterationLevelsPage(null, "program", denied)).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(denied.listIterations).not.toHaveBeenCalled();
  });

  it("kişi kapsamı listeyi kişi seviyelerinden okur", async () => {
    const deps = loadDeps(pe);
    await loadIterationLevelsPage(96, "person", deps);
    expect(deps.listLevels).toHaveBeenCalledWith(96, "person");
  });

  it("okuma hatası kullanıcı mesajına döner", async () => {
    const deps = { ...loadDeps(pe), listLevels: vi.fn(async () => Promise.reject(new Error("db"))) };
    expect(await loadIterationLevelsPage(null, "program", deps)).toEqual({
      ok: false,
      message: "Seviyeler yüklenemedi. Lütfen sayfayı yenile.",
    });
    expect(deps.logError).toHaveBeenCalled();
  });
});

describe("saveIterationLevels", () => {
  const input = {
    iterationId: 97,
    levels: [
      { label: " Yetkin ", minScore: 1, maxScore: 3.99 },
      { label: "İleri", minScore: 4, maxScore: 5 },
    ],
    expectedUpdatedAt: "2026-12-21T11:00:00Z",
  };

  it("önce rol kontrolü; geçerli listeyi RPC'ye kırpılmış adlarla gönderir", async () => {
    const save = vi.fn(async () => ({ data: ROWS, error: null }));
    const result = await saveIterationLevels("program", input, { authorize: async () => pe, save, logError: vi.fn() });
    expect(save).toHaveBeenCalledWith({
      p_iteration_id: 97,
      p_levels: [
        { label: "Yetkin", min_score: 1, max_score: 3.99 },
        { label: "İleri", min_score: 4, max_score: 5 },
      ],
      p_expected_updated_at: "2026-12-21T11:00:00Z",
      p_scope: "program",
    });
    expect(result.ok && result.data.levels.map((l) => l.label)).toEqual(["Yetkin", "İleri"]);
  });

  it("kişi kapsamı RPC'ye p_scope olarak gider", async () => {
    const save = vi.fn(async () => ({ data: ROWS, error: null }));
    await saveIterationLevels("person", input, { authorize: async () => pe, save, logError: vi.fn() });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ p_iteration_id: 97, p_scope: "person" }));
  });

  it("yetkisiz çağrı, geçersiz liste ve veritabanı hatası RPC'ye gitmeden ya da mesajla döner", async () => {
    const save = vi.fn(async () => ({ data: null, error: { message: "x", code: "40001" } }));
    expect(await saveIterationLevels("program", input, { authorize: async () => ({ ok: false, message: "yok" }), save, logError: vi.fn() })).toEqual({
      ok: false,
      message: "yok",
    });
    expect(save).not.toHaveBeenCalled();

    const overlapping = { ...input, levels: [{ label: "A", minScore: 1, maxScore: 3 }, { label: "B", minScore: 3, maxScore: 5 }] };
    const invalid = await saveIterationLevels("program", overlapping, { authorize: async () => pe, save, logError: vi.fn() });
    expect(invalid.ok).toBe(false);
    expect(!invalid.ok && invalid.message).toContain("çakışamaz");
    expect(save).not.toHaveBeenCalled();

    const stale = await saveIterationLevels("program", input, { authorize: async () => pe, save, logError: vi.fn() });
    expect(!stale.ok && stale.message).toContain("başka bir oturumda");
  });
});
