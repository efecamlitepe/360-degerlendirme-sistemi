import { describe, expect, it, vi } from "vitest";

import type { BankQuestionRow } from "@/features/question-bank/question-bank";
import { QUESTION_TYPE_LABELS, RELATION_LABELS } from "@/features/question-bank/schemas";

import {
  FRAMEWORK_MESSAGES,
  loadFrameworkPicker,
  type FrameworkCompetencyRow,
  type LoadFrameworkPickerDeps,
} from "./framework";

const PERIOD_ID = "99999999-9999-4999-8999-999999999999";
const COMMON_ID = "11111111-1111-4111-8111-111111111111";
const DOMAIN_ID = "22222222-2222-4222-8222-222222222222";
const INACTIVE_ID = "33333333-3333-4333-8333-333333333333";
const EMPTY_ID = "44444444-4444-4444-8444-444444444444";

const allow = async () => ({ ok: true as const, userId: "66666666-6666-4666-8666-666666666666" });

const behaviorOptions = [
  { label: "Hiç göstermez", score: 1 },
  { label: "Nadiren gösterir", score: 2 },
  { label: "Bazen gösterir", score: 3 },
  { label: "Çoğunlukla gösterir", score: 4 },
  { label: "Her zaman gösterir", score: 5 },
];

const scaleRow: BankQuestionRow = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  body: "Görüşünü açık ve saygılı biçimde ifade eder.",
  competencyId: COMMON_ID,
  questionType: "scale",
  raterTypes: ["self", "teammate"],
  options: behaviorOptions,
  archivedAt: null,
};
const mcRow: BankQuestionRow = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  body: "Kod incelemesine katılır.",
  competencyId: DOMAIN_ID,
  questionType: "multiple_choice",
  raterTypes: ["mentor"],
  options: [
    { label: "Her zaman", score: 5 },
    { label: "Bazen", score: 3 },
  ],
  archivedAt: null,
};
const noRelationRow: BankQuestionRow = {
  ...scaleRow,
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  body: "İlişkisi olmayan ölçüt.",
  raterTypes: [],
  options: [],
};

const competencies: FrameworkCompetencyRow[] = [
  { id: DOMAIN_ID, name: "Yazılım geliştirme", type: "domain_specific", isActive: true },
  { id: COMMON_ID, name: "İletişim", type: "common", isActive: true },
  { id: INACTIVE_ID, name: "Eski yetkinlik", type: "common", isActive: false },
  { id: EMPTY_ID, name: "Ölçütsüz yetkinlik", type: "common", isActive: true },
];

function makeDeps(overrides: Partial<LoadFrameworkPickerDeps> = {}): LoadFrameworkPickerDeps {
  return {
    authorize: allow,
    listFrameworkQuestions: async () => [
      scaleRow,
      mcRow,
      noRelationRow,
      { ...scaleRow, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", competencyId: INACTIVE_ID },
      { ...mcRow, id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", archivedAt: "2026-12-01T10:00:00Z" },
    ],
    listCompetencies: async () => competencies,
    listLinkedBankQuestionIds: async () => [mcRow.id],
    ...overrides,
  };
}

describe("loadFrameworkPicker", () => {
  it("stops at the permission check before reading anything", async () => {
    const listFrameworkQuestions = vi.fn();
    const result = await loadFrameworkPicker(
      PERIOD_ID,
      makeDeps({
        authorize: async () => ({ ok: false, message: "Bu işlem için yetkin yok." }),
        listFrameworkQuestions,
      }),
    );
    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(listFrameworkQuestions).not.toHaveBeenCalled();
  });

  it("lists active competencies with criteria, common ones first (AC1)", async () => {
    const result = await loadFrameworkPicker(PERIOD_ID, makeDeps());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.competencies.map(({ name, typeLabel }) => ({ name, typeLabel }))).toEqual([
      { name: "İletişim", typeLabel: "Ortak yetkinlik" },
      { name: "Yazılım geliştirme", typeLabel: "Alana özgü yetkinlik" },
    ]);
  });

  it("shows each criterion with its type, scores and behavior definitions (AC2)", async () => {
    const result = await loadFrameworkPicker(PERIOD_ID, makeDeps());
    if (!result.ok) throw new Error(result.message);
    const [common, domain] = result.data.competencies;

    expect(common?.criteria[0]).toEqual({
      id: scaleRow.id,
      body: scaleRow.body,
      questionTypeLabel: QUESTION_TYPE_LABELS.scale,
      relationLabels: [RELATION_LABELS.self, RELATION_LABELS.teammate],
      behaviorLevels: behaviorOptions,
      isAdded: false,
      problem: null,
    });
    expect(domain?.criteria[0]?.questionTypeLabel).toBe(QUESTION_TYPE_LABELS.multiple_choice);
  });

  it("marks criteria already in the period (AC3) and those without relations", async () => {
    const result = await loadFrameworkPicker(PERIOD_ID, makeDeps());
    if (!result.ok) throw new Error(result.message);
    const [common, domain] = result.data.competencies;

    expect(domain?.criteria.map(({ id, isAdded }) => ({ id, isAdded }))).toEqual([
      { id: mcRow.id, isAdded: true },
    ]);
    expect(common?.criteria.find((criterion) => criterion.id === noRelationRow.id)?.problem).toBe(
      FRAMEWORK_MESSAGES.noRelations,
    );
  });

  it("returns a generic message and logs when a query fails", async () => {
    const logError = vi.fn();
    const result = await loadFrameworkPicker(
      PERIOD_ID,
      makeDeps({
        listCompetencies: async () => {
          throw new Error("boom");
        },
        logError,
      }),
    );
    expect(result).toEqual({ ok: false, message: FRAMEWORK_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalledOnce();
  });
});
