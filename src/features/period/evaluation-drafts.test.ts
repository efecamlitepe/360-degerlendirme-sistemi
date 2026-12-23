import { describe, expect, it, vi } from "vitest";

import {
  deleteEvaluationDraft,
  DRAFT_MESSAGES,
  draftResumeHref,
  draftStepLabel,
  inventoryDraftTitle,
  parseDraftPayload,
  saveEvaluationDraft,
  sprintDraftTitle,
  standaloneDraftTitle,
  toDraftSummary,
  toOpenedDraft,
  type DraftRow,
  type SaveDraftDeps,
} from "./evaluation-drafts";

const ID = "6b1d2f3a-4c5e-4f60-8a71-92b3c4d5e6f7";
const USER = "0f9e8d7c-6b5a-4433-9221-100f0e0d0c0b";

const SPRINT_PAYLOAD = {
  sprintIds: [12],
  types: ["self", "teammate"],
  peerCount: 3,
  formChoices: { teammate: "bank" },
  schedule: { startsOn: "2026-12-20", endsOn: "2026-12-27", autoSend: true, sendReminders: true },
  scheduleTouched: false,
};

const row = (overrides: Partial<DraftRow> = {}): DraftRow => ({
  id: ID,
  kind: "sprint",
  iteration_id: 8,
  step: 3,
  payload: SPRINT_PAYLOAD,
  title: "Sprint 3",
  version: 2,
  created_by: USER,
  updated_by: USER,
  created_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T11:32:00Z",
  ...overrides,
});

describe("labels and links", () => {
  it("names the step a draft stopped at", () => {
    expect(draftStepLabel("sprint", 4)).toBe("Formlar adımında");
    expect(draftStepLabel("sprint", 1)).toBe("Ekipler adımında");
    expect(draftStepLabel("inventory", 1)).toBe("Katılımcılar adımında");
    // 072: the standalone screen has steps too.
    expect(draftStepLabel("standalone", 0)).toBe("Ad ve süre adımında");
    expect(draftStepLabel("standalone", 4)).toBe("Kontrol adımında");
    expect(draftStepLabel("sprint", 99)).toBe("Başlangıçta");
  });

  it("opens the flow on the draft, with its iteration", () => {
    expect(draftResumeHref({ id: ID, kind: "sprint", iterationId: 8 })).toBe(`/donemler/yeni?tur=sprint&donem=8&taslak=${ID}`);
    expect(draftResumeHref({ id: ID, kind: "standalone" })).toBe(`/donemler/yeni?tur=bagimsiz&taslak=${ID}`);
    expect(draftResumeHref({ id: ID, kind: "inventory", iterationId: null })).toBe(`/donemler/yeni?tur=envanter&taslak=${ID}`);
  });

  it("titles drafts from what was entered", () => {
    expect(sprintDraftTitle([])).toBe("Sprint değerlendirmesi");
    expect(sprintDraftTitle(["Sprint 3", "Sprint 4"])).toBe("Sprint 3, Sprint 4");
    expect(sprintDraftTitle(["S1", "S2", "S3", "S4", "S5"])).toBe("S1, S2, S3 +2");
    expect(standaloneDraftTitle("  ", "Ana Envanter")).toBe("Ana Envanter");
    expect(standaloneDraftTitle("Ekip anketi", null)).toBe("Ekip anketi");
    expect(standaloneDraftTitle("", null)).toBe("Sprintten bağımsız değerlendirme");
    expect(inventoryDraftTitle("end_inventory")).toBe("Bitiş envanteri");
    expect(inventoryDraftTitle(null)).toBe("Envanter testi");
  });
});

describe("rows", () => {
  it("makes a list row with the updater's name", () => {
    const summary = toDraftSummary(row(), new Map([[USER, "Ayşe Yılmaz"]]));
    expect(summary).toMatchObject({
      kindLabel: "Sprint değerlendirmesi",
      title: "Sprint 3",
      stepLabel: "Atamalar adımında",
      updatedByName: "Ayşe Yılmaz",
      href: `/donemler/yeni?tur=sprint&donem=8&taslak=${ID}`,
    });
    expect(toDraftSummary(row({ updated_by: null, title: "" }), new Map()).updatedByName).toBeNull();
    expect(toDraftSummary(row({ title: "" }), new Map()).title).toBe("Sprint değerlendirmesi");
  });

  it("opens a draft only in its own flow and only with a payload that still fits", () => {
    expect(toOpenedDraft(row(), "sprint")).toMatchObject({ id: ID, step: 3, version: 2, iterationId: 8 });
    expect(toOpenedDraft(row(), "inventory")).toBeNull();
    expect(toOpenedDraft(row({ payload: { sprintIds: "x" } }), "sprint")).toBeNull();
    expect(parseDraftPayload("inventory", { selectedIds: [], source: null, startsOn: "", endsOn: "" })).not.toBeNull();
  });
});

describe("saveEvaluationDraft", () => {
  function deps(overrides: Partial<SaveDraftDeps> = {}): SaveDraftDeps {
    return {
      authorize: async () => ({ ok: true, userId: USER }),
      insert: vi.fn(async () => row({ version: 1 })),
      update: vi.fn(async () => row({ version: 3 })),
      exists: vi.fn(async () => true),
      ...overrides,
    };
  }
  const input = { kind: "sprint", step: 3, iterationId: 8, title: "Sprint 3", payload: SPRINT_PAYLOAD };

  it("inserts a new draft as the signed-in user", async () => {
    const d = deps();
    expect(await saveEvaluationDraft(input, d)).toEqual({
      ok: true,
      data: { id: ID, version: 1, updatedAt: "2026-12-21T11:32:00Z" },
    });
    expect(d.insert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "sprint", step: 3, iteration_id: 8, created_by: USER, updated_by: USER }),
    );
  });

  it("updates from the version it was read at and moves the version on", async () => {
    const d = deps();
    const result = await saveEvaluationDraft({ ...input, id: ID, version: 2 }, d);
    expect(result).toMatchObject({ ok: true, data: { version: 3 } });
    expect(d.update).toHaveBeenCalledWith(ID, 2, expect.objectContaining({ version: 3, updated_by: USER }));
  });

  it("reports a conflict when someone else saved, and notFound when it was deleted", async () => {
    expect(await saveEvaluationDraft({ ...input, id: ID, version: 2 }, deps({ update: async () => null }))).toEqual({
      ok: false,
      reason: "conflict",
      message: DRAFT_MESSAGES.conflict,
    });
    expect(
      await saveEvaluationDraft({ ...input, id: ID, version: 2 }, deps({ update: async () => null, exists: async () => false })),
    ).toEqual({ ok: false, reason: "notFound", message: DRAFT_MESSAGES.notFound });
  });

  it("checks the permission before anything and refuses a bad payload", async () => {
    const d = deps({ authorize: async () => ({ ok: false, message: "Yetkin yok." }) });
    expect(await saveEvaluationDraft(input, d)).toEqual({ ok: false, reason: "denied", message: "Yetkin yok." });
    expect(d.insert).not.toHaveBeenCalled();

    const bad = deps();
    expect(await saveEvaluationDraft({ ...input, payload: { ...SPRINT_PAYLOAD, types: ["nope"] } }, bad)).toMatchObject({
      reason: "invalid",
    });
    expect(await saveEvaluationDraft({ ...input, id: ID }, bad)).toMatchObject({ reason: "invalid" });
    expect(bad.insert).not.toHaveBeenCalled();
  });

  it("saves a standalone custom form but no longer takes 'Bütün katılımcılar' (053), while still reading it", async () => {
    const payload = {
      formId: "custom",
      audienceMode: "person",
      sprintIds: [],
      squadIds: [],
      personIds: ["c"],
      subject: "self",
      subjectPersonId: null,
      name: "Sunum formu · Güz 2026",
      nameEdited: false,
      startsOn: "",
      endsOn: "",
      customForm: { name: "Sunum formu", questionIds: ["0b6f3c2e-6d1a-4c1e-9a52-3f1d2b7c8e90"] },
    };
    const standalone = { kind: "standalone", step: 0, iterationId: 8, title: "Sunum formu", payload };
    const d = deps();
    expect(await saveEvaluationDraft(standalone, d)).toMatchObject({ ok: true });
    expect(d.insert).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ customForm: payload.customForm }) }));

    const old = deps();
    expect(
      await saveEvaluationDraft({ ...standalone, payload: { ...payload, audienceMode: "all" } }, old),
    ).toMatchObject({ ok: false, reason: "invalid" });
    expect(old.insert).not.toHaveBeenCalled();
    // An older stored draft with "all" still opens (restore turns it into Kişi seç).
    expect(parseDraftPayload("standalone", { ...payload, audienceMode: "all", customForm: undefined })).not.toBeNull();
  });

  it("saves a standalone screen's form copies and removed forms (054), and caps them", async () => {
    const payload = {
      formId: "lead",
      audienceMode: "squad",
      sprintIds: [],
      squadIds: [1],
      personIds: [],
      subject: "self",
      subjectPersonId: null,
      name: "Lead · kısa · Güz 2026",
      nameEdited: false,
      startsOn: "",
      endsOn: "",
      customForm: null,
      formEdits: { lead: { name: "Lead · kısa", questionIds: ["0b6f3c2e-6d1a-4c1e-9a52-3f1d2b7c8e90"] } },
      hiddenFormIds: ["mentor"],
    };
    const standalone = { kind: "standalone", step: 0, iterationId: 8, title: "Lead · kısa", payload };
    const d = deps();
    expect(await saveEvaluationDraft(standalone, d)).toMatchObject({ ok: true });
    expect(d.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ formEdits: payload.formEdits, hiddenFormIds: ["mentor"] }),
      }),
    );
    const tooMany = deps();
    const hiddenFormIds = Array.from({ length: 21 }, (_, index) => `form-${index}`);
    expect(await saveEvaluationDraft({ ...standalone, payload: { ...payload, hiddenFormIds } }, tooMany)).toMatchObject({
      ok: false,
      reason: "invalid",
    });
  });

  it("turns a database error into a message without details", async () => {
    const logError = vi.fn();
    const result = await saveEvaluationDraft(
      input,
      deps({
        insert: async () => {
          throw new Error("db");
        },
        logError,
      }),
    );
    expect(result).toEqual({ ok: false, reason: "error", message: DRAFT_MESSAGES.unexpected });
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe("deleteEvaluationDraft", () => {
  it("deletes after the permission check; a bad id deletes nothing", async () => {
    const remove = vi.fn(async () => {});
    expect(await deleteEvaluationDraft({ id: ID }, { authorize: async () => ({ ok: true }), remove })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(remove).toHaveBeenCalledWith(ID);
    expect(await deleteEvaluationDraft({ id: "x" }, { authorize: async () => ({ ok: true }), remove })).toEqual({
      ok: false,
      message: DRAFT_MESSAGES.deleteFailed,
    });
    const denied = vi.fn();
    expect(
      await deleteEvaluationDraft({ id: ID }, { authorize: async () => ({ ok: false, message: "Yetkin yok." }), remove: denied }),
    ).toEqual({ ok: false, message: "Yetkin yok." });
    expect(denied).not.toHaveBeenCalled();
  });
});
