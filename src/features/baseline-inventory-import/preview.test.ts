import { describe, expect, it, vi } from "vitest";

import { checkImportFile } from "@/lib/import/check-file";

import {
  type PrepareDeps,
  prepareInventoryUpload,
  type PreviewDeps,
  previewInventoryUpload,
} from "./preview";

// Örnek veri; gerçek kişi değildir.
const context = {
  periodId: "00000000-0000-4000-8000-0000000000a1",
  participants: [{ id: "p-ayse", email: "ayse@example.com" }],
  items: [{ code: "M1", competencyId: "c-a", scored: true }],
  existingParticipantIds: [],
};

const PERIOD_ID = "00000000-0000-4000-8000-0000000000a1";
const PATH = "baseline_inventory/00000000-0000-4000-8000-000000000001.csv";

/** Storage yerine: yoldaki dosyayı ortak kontrolden geçirir (previewImport gibi). */
function fakePreview(lines: string[], alreadyImported = false): PreviewDeps["previewFile"] {
  return async (path, spec) => ({
    check: await checkImportFile({ name: path, bytes: new TextEncoder().encode(lines.join("\r\n")) }, spec),
    alreadyImported,
  });
}

function deps(lines: string[], overrides: Partial<PreviewDeps> = {}): PreviewDeps {
  return {
    authorize: async () => ({ ok: true }),
    loadContext: async () => context,
    previewFile: fakePreview(lines),
    logError: vi.fn(),
    ...overrides,
  };
}

function form(path: string | null = PATH, mode: string | null = "skip", periodId: string | null = PERIOD_ID) {
  const data = new FormData();
  if (periodId !== null) data.set("periodId", periodId);
  if (path !== null) data.set("path", path);
  if (mode !== null) data.set("mode", mode);
  return data;
}

describe("previewInventoryUpload", () => {
  it("checks the permission before anything else", async () => {
    const loadContext = vi.fn();
    const result = await previewInventoryUpload(
      form(),
      deps(["E-posta;M1"], { authorize: async () => ({ ok: false, message: "Yetkin yok." }), loadContext }),
    );

    expect(result).toEqual({ status: "error", message: "Yetkin yok.", issueList: null });
    expect(loadContext).not.toHaveBeenCalled();
  });

  it("asks for an uploaded file and a duplicate choice", async () => {
    const noFile = await previewInventoryUpload(form(null), deps([]));
    expect(noFile).toMatchObject({ status: "error", message: "Yüklenecek CSV ya da XLSX dosyasını seç." });

    const noMode = await previewInventoryUpload(form(PATH, null), deps([]));
    expect(noMode).toMatchObject({
      status: "error",
      message: "Mevcut kayıtlar için güncelle ya da atla seçeneğini seç.",
    });
  });

  it("asks for a period and loads the lists of the chosen one", async () => {
    const loadContext = vi.fn(async () => context);
    const missing = await previewInventoryUpload(form(PATH, "skip", null), deps([], { loadContext }));
    expect(missing).toMatchObject({ status: "error", message: "Dosyanın ait olduğu dönemi seç." });
    expect(loadContext).not.toHaveBeenCalled();

    await previewInventoryUpload(form(), deps(["E-posta;M1", "ayse@example.com;4"], { loadContext }));
    expect(loadContext).toHaveBeenCalledWith(PERIOD_ID);
  });

  it("does not read the file when the period is not found for this inventory kind", async () => {
    const previewFile = vi.fn(fakePreview([]));
    const result = await previewInventoryUpload(form(), deps([], { loadContext: async () => null, previewFile }));
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("dönemi bulunamadı") });
    expect(previewFile).not.toHaveBeenCalled();
  });

  it("reads the uploaded file for the inventory period", async () => {
    const previewFile = vi.fn(fakePreview(["E-posta;M1", "ayse@example.com;4"]));
    await previewInventoryUpload(form(), deps([], { previewFile }));

    expect(previewFile).toHaveBeenCalledWith(PATH, expect.anything(), PERIOD_ID);
  });

  it("returns counts and the issue list", async () => {
    const result = await previewInventoryUpload(
      form(),
      deps(["E-posta;M1", "ayse@example.com;4", "yok@example.com;3"]),
    );

    expect(result).toMatchObject({
      status: "done",
      summary: { totalRows: 2, created: 1, updated: 0, skipped: 0, failed: 1 },
      issueList: {
        totalCount: 1,
        rows: [expect.objectContaining({ rowNumber: 3, column: "E-posta", severity: "error" })],
      },
      duplicateMessage: null,
    });
    if (result.status !== "done") return;
    expect(result.issueList.csv).toContain("yok@example.com");
  });

  it("says so when the same file was already imported", async () => {
    const result = await previewInventoryUpload(
      form(),
      deps([], { previewFile: fakePreview(["E-posta;M1", "ayse@example.com;4"], true) }),
    );

    expect(result).toMatchObject({ status: "done", duplicateMessage: expect.any(String) });
  });

  it("rejects the file when a template column is missing", async () => {
    const result = await previewInventoryUpload(form(), deps(["E-posta", "ayse@example.com"]));

    expect(result).toMatchObject({
      status: "error",
      issueList: { rows: [expect.objectContaining({ rowNumber: 1, column: "M1" })] },
    });
  });

  it("lists an empty unscored item without failing the row", async () => {
    const result = await previewInventoryUpload(
      form(),
      deps(["E-posta;M1;M2", "ayse@example.com;4;"], {
        loadContext: async () => ({
          ...context,
          items: [...context.items, { code: "M2", competencyId: "c-a", scored: false }],
        }),
      }),
    );

    expect(result).toMatchObject({
      status: "done",
      summary: { created: 1, failed: 0 },
      issueList: { rows: [expect.objectContaining({ rowNumber: 2, column: "M2", severity: "info" })] },
    });
  });

  it("blocks saving up front when the period is not a draft and a new assignment is needed", async () => {
    const lines = ["E-posta;M1", "ayse@example.com;4"];
    const blocked = await previewInventoryUpload(
      form(),
      deps(lines, { loadContext: async () => ({ ...context, periodStatus: "active", assignedParticipantIds: [] }) }),
    );
    expect(blocked).toMatchObject({ status: "error", message: expect.stringContaining("taslak") });

    const assigned = await previewInventoryUpload(
      form(),
      deps(lines, {
        loadContext: async () => ({ ...context, periodStatus: "active", assignedParticipantIds: ["p-ayse"] }),
      }),
    );
    expect(assigned).toMatchObject({ status: "done" });
  });

  it("blocks saving when the period's results are published", async () => {
    const result = await previewInventoryUpload(
      form(),
      deps(["E-posta;M1", "ayse@example.com;4"], {
        loadContext: async () => ({ ...context, periodStatus: "draft", resultsPublished: true }),
      }),
    );
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("yayımlanmış") });
  });

  it("explains when there are no inventory items yet", async () => {
    const result = await previewInventoryUpload(
      form(),
      deps([], { loadContext: async () => ({ ...context, items: [] }) }),
    );
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("maddeleri bulunamadı") });
  });

  it("hides unexpected errors behind a generic message", async () => {
    const logError = vi.fn();
    const result = await previewInventoryUpload(
      form(),
      deps([], {
        previewFile: async () => {
          throw new Error("storage unavailable");
        },
        logError,
      }),
    );

    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("beklenmeyen") });
    expect(logError).toHaveBeenCalledOnce();
  });

  it("previews an end inventory file using the same flow and shows kind-specific missing-items message", async () => {
    const endPath = "end_inventory/00000000-0000-4000-8000-000000000002.csv";
    const endContext = { ...context, periodId: PERIOD_ID };
    const previewFile = vi.fn(fakePreview(["E-posta;M1", "ayse@example.com;5"]));

    const ok = await previewInventoryUpload(
      form(endPath),
      deps([], { loadContext: async () => endContext, previewFile }),
      "end_inventory",
    );
    expect(previewFile).toHaveBeenCalledWith(endPath, expect.anything(), PERIOD_ID);
    expect(ok).toMatchObject({
      status: "done",
      summary: { totalRows: 1, created: 1, updated: 0, skipped: 0, failed: 0 },
      duplicateMessage: null,
    });

    const missing = await previewInventoryUpload(
      form(endPath),
      deps([], { loadContext: async () => ({ ...endContext, items: [] }) }),
      "end_inventory",
    );
    expect(missing).toMatchObject({
      status: "error",
      message: expect.stringContaining("Bitiş envanteri maddeleri bulunamadı"),
    });
  });
});

describe("prepareInventoryUpload", () => {
  function prepareDeps(overrides: Partial<PrepareDeps> = {}): PrepareDeps {
    return {
      authorize: async () => ({ ok: true }),
      prepare: async () => ({ ok: true, path: PATH, token: "token" }),
      logError: vi.fn(),
      ...overrides,
    };
  }

  it("checks the permission before asking for an upload path", async () => {
    const prepare = vi.fn();
    const result = await prepareInventoryUpload(
      { fileName: "envanter.csv", sizeBytes: 10 },
      prepareDeps({ authorize: async () => ({ ok: false, message: "Yetkin yok." }), prepare }),
    );

    expect(result).toEqual({ ok: false, message: "Yetkin yok." });
    expect(prepare).not.toHaveBeenCalled();
  });

  it("asks for an upload path as a baseline inventory import", async () => {
    const prepare = vi.fn(prepareDeps().prepare);
    const result = await prepareInventoryUpload({ fileName: "envanter.csv", sizeBytes: 10 }, prepareDeps({ prepare }));

    expect(prepare).toHaveBeenCalledWith({ kind: "baseline_inventory", fileName: "envanter.csv", sizeBytes: 10 });
    expect(result).toEqual({ ok: true, path: PATH, token: "token" });
  });

  it("asks for an upload path as an end inventory import when kind is end_inventory", async () => {
    const endPath = "end_inventory/00000000-0000-4000-8000-000000000002.csv";
    const prepare = vi.fn(async () => ({ ok: true as const, path: endPath, token: "end-token" }));
    const result = await prepareInventoryUpload(
      { fileName: "bitis.csv", sizeBytes: 10 },
      prepareDeps({ prepare }),
      "end_inventory",
    );

    expect(prepare).toHaveBeenCalledWith({ kind: "end_inventory", fileName: "bitis.csv", sizeBytes: 10 });
    expect(result).toEqual({ ok: true, path: endPath, token: "end-token" });
  });

  it("returns the first field error as the message", async () => {
    const result = await prepareInventoryUpload(
      { fileName: "envanter.pdf", sizeBytes: 10 },
      prepareDeps({
        prepare: async () => ({ ok: false, fieldErrors: { fileName: ["Yalnızca .csv ve .xlsx dosyaları yüklenebilir."] } }),
      }),
    );

    expect(result).toEqual({ ok: false, message: "Yalnızca .csv ve .xlsx dosyaları yüklenebilir." });
  });
});
