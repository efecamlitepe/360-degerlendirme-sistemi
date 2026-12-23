import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/features/inventory-questions/actions", () => ({ addInventoryQuestionAction: vi.fn() }));
vi.mock("./actions", () => ({
  assignInventoryAction: vi.fn(),
  createPeriodAction: vi.fn(),
  deletePeriodAction: vi.fn(),
  startPeriodAction: vi.fn(),
  updatePeriodAction: vi.fn(),
}));

import {
  buildInventoryCreateData,
  PHASE_MESSAGES,
  type InventoryCreateState,
  type InventoryPhase,
  type InventoryQuestion,
} from "./inventory-create";
import { InventoryCreateScreen } from "./inventory-create-view";

// Text between tags (collected, not stripped: no sanitizer-like replace; CodeQL
// js/incomplete-multi-character-sanitization). Same result for markup that starts and ends with a tag.
function textOf(markup: string): string {
  return Array.from(markup.matchAll(/>([^<]*)</g), (match) => match[1]).join("");
}

const NOW = new Date("2026-12-20T10:00:00+03:00");

const SPRINT = { id: 11, label: "Sprint 1 · Marketplace", startsOn: "2026-12-21", endsOn: "2027-01-01" };
const BASELINE: InventoryPhase = { kind: "open", source: "baseline_inventory", sprint: SPRINT, questionIds: null, participantIds: null };
const END: InventoryPhase = { kind: "open", source: "end_inventory", sprint: SPRINT, questionIds: ["q2"], participantIds: ["a"] };

const question = (id: string, answerable = true): InventoryQuestion => ({
  id,
  section: "Teknik",
  body: `Soru ${id}`,
  kindLabel: "Tek seçim",
  options: ["Az", "Çok"],
  answerable,
});
const QUESTIONS = [question("q1"), question("q2"), question("q3", false)];

function render(props: { phase?: InventoryPhase; questions?: InventoryQuestion[]; state?: Partial<InventoryCreateState> } = {}) {
  const data = buildInventoryCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
    memberRows: [
      { squadId: 1, userId: "a" },
      { squadId: 1, userId: "b" },
    ],
    userRows: [
      { id: "a", name: "Ayşe", surname: "Kaya" },
      { id: "b", name: "Bora", surname: "Işık" },
    ],
    phase: props.phase ?? BASELINE,
  });
  const base: InventoryCreateState = {
    stepIndex: 0,
    selectedIds: ["a", "b"],
    questionBodies: ["Soru q1", "Soru q2"],
    startsOn: "2027-01-01",
    endsOn: "2027-01-04",
  };
  return renderToStaticMarkup(
    <InventoryCreateScreen data={data} questions={props.questions ?? QUESTIONS} initialState={{ ...base, ...props.state }} now={NOW} />,
  );
}

const buttons = (html: string) => html.match(/<button[^>]*data-slot="button"[^>]*>[\s\S]*?<\/button>/g) ?? [];

describe("InventoryCreateScreen", () => {
  it("step 1 names the kind and sprint and lets the baseline's questions be picked", () => {
    const html = render({ state: { questionBodies: ["Soru q1"] } });
    expect(html).toMatch(/<a [^>]*href="\/donemler\?donem=8"[^>]*>.*Güz 2026 Dönemi<\/a>/);
    expect(html).toMatch(/<h1[^>]*>Envanter Testi Oluştur<\/h1>/);
    expect(html).toContain("Başlangıç envanteri · Sprint 1 · Marketplace");
    expect(html).toMatch(/aria-current="step"[^>]*>[\s\S]*?Sorular/);
    expect(textOf(html)).toContain("1 / 2 soru seçildi");
    expect(html.match(/<input[^>]*type="checkbox"[^>]*>/g)?.map((tag) => [tag.includes("checked"), tag.includes("disabled")])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
    const labels = buttons(html).map((button) => textOf(button).trim());
    expect(labels).toEqual(["Yeni soru ekle", "Tümünü seç", "İleri"]);
    expect(buttons(html)[2]).not.toMatch(/ disabled=""/);
  });

  it("step 1 turns İleri off without a picked question", () => {
    const html = render({ state: { questionBodies: [] } });
    expect(buttons(html).at(-1)).toMatch(/ disabled=""/);
    expect(html).toContain("En az bir soru seç.");
    expect(render({ questions: [] })).toContain("Envanter sorusu yok");
  });

  it("step 1 of an end inventory only shows the baseline's questions", () => {
    const html = render({ phase: END, state: { questionBodies: [] } });
    expect(html).toContain("Bitiş envanteri · Sprint 1 · Marketplace");
    expect(textOf(html)).toContain("Soru q2");
    expect(textOf(html)).not.toContain("Soru q1");
    expect(html).not.toContain('type="checkbox"');
    expect(buttons(html).map((button) => textOf(button).trim())).toEqual(["İleri"]);
  });

  it("says which squad's draft is not used and lets it be deleted", () => {
    const phase = { ...BASELINE, drafts: [{ squadId: 1, periodId: "p1" }] } as InventoryPhase;
    const html = render({ phase, state: { stepIndex: 2, selectedIds: [] } });
    expect(textOf(html)).toContain("taslakları kullanılmayacak");
    expect(html).toContain('aria-label="Divizyon Günlüğü başlangıç envanteri taslağını sil"');
    expect(textOf(render({ phase, state: { stepIndex: 2 } }))).not.toContain("taslakları kullanılmayacak");
  });

  it("finishes a left over draft with fixed questions", () => {
    const phase = { ...BASELINE, questionIds: ["q2"], drafts: [{ squadId: 1, periodId: "p1" }], leftOver: true } as InventoryPhase;
    const html = render({ phase, state: { questionBodies: [] } });
    expect(textOf(html)).toContain("taslak kaldı");
    expect(html).toContain('aria-label="Divizyon Günlüğü başlangıç envanteri taslağını sil"');
    expect(textOf(html)).toContain("1 soru · Sorular, bu sprintte başlangıç envanteri gönderilen ekip");
    expect(html).not.toContain('type="checkbox"');
  });

  it("step 2 lists squads with checkboxes and the count, without a kind or sprint choice", () => {
    const html = render({ state: { stepIndex: 1 } });
    expect(html).toContain("2 / 2 katılımcı");
    expect(html).toMatch(/<legend[^>]*>Divizyon Günlüğü/);
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain("<select");
    expect(buttons(html).map((button) => textOf(button).trim())).toEqual(["Tümünü kaldır", "Geri", "İleri"]);
  });

  it("step 3 shows the summary rows, dates and the two save buttons", () => {
    const html = render({ state: { stepIndex: 2 } });
    for (const text of [
      "Tür",
      "Başlangıç envanteri",
      "2 soru",
      "2 kişi",
      "2 atama (her katılımcı kendini)",
      "4 yanıt (2 × 2)",
      "Divizyon Günlüğü: 2 kişi",
      "1 Oca – 4 Oca",
      "Taslak değerlendirmeler",
      "seçili katılımcılara bildirim gönderir",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toMatch(/<legend[^>]*>Süre<\/legend>/);
    const [, save, send] = buttons(html);
    expect(save).toContain("Taslak kaydet");
    expect(save).not.toMatch(/ disabled=""/);
    expect(send).toContain("Formu gönder");
    expect(send).not.toMatch(/ disabled=""/);
  });

  it("shows only the reason and the sprint page when nothing can be opened", () => {
    for (const reason of [PHASE_MESSAGES.baselineOpen, PHASE_MESSAGES.both]) {
      const html = render({ phase: { kind: "blocked", reason, sprint: SPRINT } });
      expect(html).toContain(reason);
      expect(html).toContain('href="/donemler/sprint/11?donem=8"');
      expect(buttons(html)).toEqual([]);
      expect(html).not.toContain("Adımlar");
    }
  });

  it("does not send an end inventory with a several-answers question", () => {
    const html = render({ phase: { ...END, questionIds: ["q3"] }, state: { stepIndex: 2 } });
    expect(html).toContain("birden çok seçenek");
    expect(buttons(html)[1]).not.toMatch(/ disabled=""/);
    expect(buttons(html)[2]).toMatch(/ disabled=""/);
  });
});
