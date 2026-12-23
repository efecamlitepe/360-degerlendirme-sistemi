import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { EVALUATION_TYPES } from "./evaluation-types";
import type { WizardSprint } from "./sprint-wizard";
import { SprintWizardScreen } from "./sprint-wizard-screen";

// Every type has a bank question, so the Kontrol step has no question blocker (K-7).
const FULL_POOL = EVALUATION_TYPES.map((type, index) => ({ id: `p${index}`, raterTypes: [...type.raterTypes] }));

// Server Actions are not called while rendering.
vi.mock("./actions", () => ({
  createPeriodAction: vi.fn(),
  generatePeriodAssignmentsAction: vi.fn(),
  startPeriodAction: vi.fn(),
}));

function sprint(id: number, name: string, status: WizardSprint["status"], existing: string | null = null): WizardSprint {
  return {
    id,
    name,
    code: `SPR-0${id - 8}`,
    displayName: `Sprint ${id - 8} · ${name}`,
    startsOn: "2026-12-14",
    endsOn: "2026-12-25",
    status,
    squads: [
      { teamId: 1, teamName: "Divizyon Günlüğü", participantCount: 13, leadCount: 2, mentorNames: ["Demo Hesap"], ...(existing ? { existingCount: 1, openCount: 0, nextRound: 2 } : { existingCount: 0, openCount: 0, nextRound: 1 }) },
    ],
  };
}

const SPRINTS = [
  sprint(9, "Divizyon Günlüğü", "closed", "p9"),
  sprint(10, "360° Değerlendirme", "published", "p10"),
  sprint(11, "Marketplace", "active", "p11"),
  sprint(12, "Program İzleme", "none"),
];
const ITERATION = { id: 8, name: "Güz 2026 Dönemi" };

function render(props: Partial<Parameters<typeof SprintWizardScreen>[0]> = {}) {
  return renderToStaticMarkup(
    <SprintWizardScreen iteration={ITERATION} sprints={SPRINTS} questionPool={FULL_POOL} {...props} />,
  );
}

describe("SprintWizardScreen", () => {
  it("step 2 Ekipler (Efe, 22 Ara): seçili sprintin ekipleri, katılımcı sayısıyla, hepsi seçili", () => {
    const html = render({ initialStepIndex: 1, initialSprintIds: [12] });
    expect(html).toContain(">Ekipler<");
    expect(html).toContain("Değerlendirme yalnız seçili ekipler için oluşturulur.");
    const cards = html.match(/data-slot="selectable-card"[^>]*>/g) ?? [];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((card) => card.includes("data-checked"))).toBe(true);
    expect(html).toMatch(/[0-9]+ katılımcı/);
  });

  it("shows the back link, heading, iteration and the seven-part step bar", () => {
    const html = render();
    expect(html).toMatch(/<a [^>]*href="\/donemler\/yeni"[^>]*>.*Değerlendirme Oluştur<\/a>/);
    expect(html).toMatch(/<h1[^>]*>Sprint Değerlendirmesi Oluştur<\/h1>/);
    expect(html).toContain("Güz 2026 Dönemi");
    const steps = html.match(/<ol aria-label="Adımlar".*?<\/ol>/)?.[0] ?? "";
    expect(steps.match(/<li /g)).toHaveLength(7);
    for (const label of ["Sprint", "Ekipler", "Türler", "Atamalar", "Formlar", "Takvim", "Kontrol"]) expect(steps).toContain(label);
    expect(steps).toMatch(/<li aria-current="step"[^>]*>.*?Sprint</);
  });

  it("step 1: one selectable card per sprint, name and participant count (user, 20 Ara); continue disabled without a choice", () => {
    const html = render();
    expect(html).toMatch(/<h2[^>]*>Sprintler<\/h2>/);
    expect(html.match(/data-slot="selectable-card"/g)).toHaveLength(4);
    expect(html.match(/type="checkbox"/g)).toHaveLength(4);
    for (const label of ["Sonuç paylaşılmadı", "Sonuç paylaşıldı", "Dolduruluyor", "Oluşturulmadı"]) expect(html).not.toContain(label);
    expect(html).not.toContain("SPR-03");
    expect(html).toContain("13 katılımcı");
    expect(html).toContain("0 değerlendirme oluşacak");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Devam et<\/button>/);
    expect(html).not.toContain(">Geri<");
  });

  it("step 1 with a selection: card checked, count shown, continue enabled", () => {
    const html = render({ initialSprintIds: [12] });
    expect(html.match(/data-checked=""/g)).toHaveLength(1);
    expect(html.match(/checked=""/g)?.length).toBeGreaterThanOrEqual(1);
    // All six types for 13 people: 13 + 13 + 52 + 44 + 26 + 26.
    expect(html).toContain("174 değerlendirme oluşacak");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Devam et<\/button>/);
  });

  it("step 2: six type cards, all selected, with back", () => {
    const html = render({ initialStepIndex: 2, initialSprintIds: [12] });
    expect(html).toMatch(/<h2[^>]*>Değerlendirme türleri<\/h2>/);
    expect(html.match(/data-checked=""/g)).toHaveLength(6);
    for (const text of ["Katılımcı → sprint süreci", "Katılımcı → kendisi", "Katılımcı ↔ katılımcı", "Ekip lideri ↔ katılımcı", "Teknik liderlik ↔ katılımcı", "Mentor ↔ katılımcı"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain(">Geri<");
  });

  it("step 6: summary without warnings or notes, and both save buttons", () => {
    const html = render({ initialStepIndex: 6, initialSprintIds: [11, 12] });
    expect(html).toMatch(/<h2[^>]*>Özet<\/h2>/);
    for (const label of ["Dönem", "Sprintler", "Katılımcı", "Türler", "Toplam değerlendirme", "Süre"]) {
      expect(html).toContain(`<dt class="text-sm text-[var(--text-secondary)]">${label}</dt>`);
    }
    expect(html).toContain("Marketplace, Program İzleme");
    // Efe (21 Ara): no warning boxes or grey notes under the summary.
    expect(html).not.toContain('data-slot="mentor-warning"');
    expect(html).not.toContain("yalnız önizleme");
    expect(html).not.toContain("Oluşturulacak taslak dönem");
    expect(html).not.toContain("Form seçimi kaydedilmez");
    expect(html).not.toContain("bu sürümde elle yapılır");
    expect(html).toContain("Taslak kaydet");
    expect(html).toContain("Formları gönder");
    // Default dates of the selected sprints (sprint end → +3 days); saving is possible.
    expect(html).toContain("25 Ara – 28 Ara");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>.*?Formları gönder<\/button>/);
  });

  it("step 6: a squad with an evaluation gets the next one (Efe, 21 Ara), saving stays possible", () => {
    const html = render({ initialStepIndex: 6, initialSprintIds: [11] });
    expect(html).not.toContain("değerlendirme oluşturulacak");
    expect(html).not.toContain("oluşturulacak yeni dönem yok");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Taslak kaydet<\/button>/);
  });

  it("step 6: no warning even when the squad's evaluation is still open (Efe, 21 Ara)", () => {
    const open: WizardSprint = {
      ...SPRINTS[2],
      squads: SPRINTS[2].squads.map((squad) => ({ ...squad, openCount: 1 })),
    };
    const html = render({ initialStepIndex: 6, initialSprintIds: [11], sprints: [open] });
    expect(html).not.toContain('data-slot="open-evaluation-warning"');
    expect(html).not.toContain("Yeni değerlendirme onunla aynı anda açık olacak.");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Taslak kaydet<\/button>/);
  });

  it("042 EK 9: the Sprintler heading has a select-all button that follows the selection", () => {
    const none = render();
    const button = none.match(/<button[^>]*data-slot="select-all-sprints"[^>]*>[^<]*<\/button>/)?.[0] ?? "";
    expect(button).toContain(">Tümünü seç<");
    expect(button).toContain('type="button"');
    expect(button).not.toContain("aria-pressed");
    expect(button).toContain("after:h-11");
    expect(render({ initialSprintIds: [9, 10] })).toContain(">Tümünü seç<");
    expect(render({ initialSprintIds: [9, 10, 11, 12] })).toContain(">Seçimi kaldır<");
    expect(render({ initialStepIndex: 2, initialSprintIds: [9] })).not.toContain("select-all-sprints");
  });
});

// Efe (21 Ara): the Formlar step has no form select and no "Önizle"; types ask the bank by default.
describe("SprintWizardScreen Formlar step", () => {
  it("shows each type's bank questions and 'Soru seç', without a select, a preview or a link away", () => {
    const questionPool = [{ id: "t1", raterTypes: ["teammate"] }];
    const html = render({ initialStepIndex: 4, initialSprintIds: [12], questionPool });
    expect(html).toMatch(/<h2[^>]*>Formlar<\/h2>/);
    expect(html).toContain(">1 soru · Soru havuzu<");
    expect(html).toContain(">Soru seç<span class=\"sr-only\">: Akran</span>");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("Önizle");
    expect(html).not.toContain("target=\"_blank\"");
    expect(html).not.toContain("/soru-havuzu");
  });
});

describe("SprintWizardScreen · types nothing can be picked for", () => {
  it("offers 'Soru seç' only for Öz, Akran and Mentor", () => {
    const html = render({ initialStepIndex: 4, initialSprintIds: [12] });
    expect([...html.matchAll(/>Soru seç<span class="sr-only">: ([^<]+)</g)].map((match) => match[1])).toEqual(["Öz", "Akran", "Mentor"]);
    expect(html.match(/Bu tür için soru havuzundan soru seçilemez\./g)).toHaveLength(3);
  });

  it("a draft that picked an Öz question for Lead no longer gets past the no-question blocker", () => {
    const html = render({
      questionPool: [{ id: "s1", raterTypes: ["self"] }],
      draft: {
        id: "6b1d2f3a-4c5e-4f60-8a71-92b3c4d5e6f7",
        kind: "sprint",
        step: 5,
        version: 1,
        iterationId: 8,
        payload: {
          sprintIds: [11],
          types: ["self", "lead"],
          peerCount: 4,
          schedule: { startsOn: "2099-12-22", endsOn: "2099-12-29", autoSend: true, sendReminders: true },
          scheduleTouched: true,
          selectedQuestionIds: { lead: ["s1"] },
        },
      },
    });
    expect(html).toContain("Soru havuzunda aktif sorusu olmayan tür: Lead.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Taslak kaydet/);
  });
});

describe("SprintWizardScreen · types without questions (PR #209 review K-7)", () => {
  it("Kontrol names them and keeps both save buttons closed", () => {
    const html = render({ initialStepIndex: 6, initialSprintIds: [11], questionPool: [] });
    expect(html).toContain("Soru havuzunda aktif sorusu olmayan tür:");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Taslak kaydet/);
  });
});
