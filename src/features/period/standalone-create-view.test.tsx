import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({
  createPeriodAction: vi.fn(),
  generatePeriodAssignmentsAction: vi.fn(),
  startPeriodAction: vi.fn(),
}));
vi.mock("@/features/question-bank/actions", () => ({ addBankQuestionsToPeriodAction: vi.fn() }));
vi.mock("@/features/question-bank/question-bank-picker-actions", () => ({ loadQuestionPickerAction: vi.fn() }));
vi.mock("./sprint-wizard-forms-actions", () => ({ loadSprintWizardFormPreviewAction: vi.fn(() => new Promise(() => {})) }));
vi.mock("./standalone-form-preview-actions", () => ({ loadStandaloneFormPreviewAction: vi.fn(() => new Promise(() => {})) }));

import {
  addCustomForm,
  buildStandaloneCreateData,
  customFormId,
  INITIAL_STANDALONE_STATE,
  INVENTORY_FORM_ID,
  removeStandaloneForm,
  saveFormEdit,
  selectStandaloneForm,
  type StandaloneState,
} from "./standalone-create";
import { standaloneDraftSnapshot } from "./create-flow-drafts";
import { FormFilterNotice, FormTypeFilterButtons, StandaloneCreateView } from "./standalone-create-view";

// "Bitiş geçmişte olamaz" (068) reads the clock: the dates below are in the future of this one.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-01T09:00:00+03:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The first custom form's id (067). */
const C1 = customFormId(1);

const DATA = buildStandaloneCreateData({
  iteration: { id: 8, name: "Güz 2026 Dönemi" },
  sprintRows: [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }],
  sprintSquadIds: { 9: [1] },
  squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
  memberRows: [
    { squadId: 1, userId: "a" },
    { squadId: 1, userId: "b" },
  ],
  mentorIds: ["m1"],
  userRows: [
    { id: "a", name: "Ayşe", surname: "Kaya" },
    { id: "b", name: "Bora", surname: "Işık" },
    { id: "m1", name: "Mehmet", surname: "Mentor" },
  ],
  inventoryCount: 53,
  typeCounts: { progress_survey: 6 },
});

/** The markup of one step (072): from its `data-step` wrapper to the next step's. */
function stepHtml(html: string, stepId: string): string {
  const start = html.indexOf(`data-step="${stepId}"`);
  if (start === -1) return "";
  const next = html.indexOf("data-step=", start + 1);
  return html.slice(start, next === -1 ? undefined : next);
}

/** Opening tags of the step's buttons whose text contains `label`. */
function buttonsNamed(html: string, label: string): string[] {
  return [...html.matchAll(/(<button[^>]*>)([\s\S]*?)<\/button>/g)]
    .filter((match) => match[2].includes(label))
    .map((match) => match[1]);
}

/** "Formu gönder" and "Taslak kaydet": the save buttons of the Kontrol step (072). */
function summaryButtons(html: string): string[] {
  const review = stepHtml(html, "review");
  return [...buttonsNamed(review, "Formu gönder"), ...buttonsNamed(review, "Taslak kaydet")];
}

const Q1 = "0b6f3c2e-6d1a-4c1e-9a52-3f1d2b7c8e90";

describe("StandaloneCreateView", () => {
  it("shows the back link, heading, four cards and the summary", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} />);

    expect(html).toMatch(/<a [^>]*href="\/donemler\?donem=8"[^>]*>.*Güz 2026 Dönemi<\/a>/);
    expect(html).toMatch(/<h1[^>]*>Sprintten Bağımsız Değerlendirme<\/h1>/);
    for (const title of ["Form", "Dolduracak kişiler", "Değerlendirme ilişkisi", "Ad ve süre", "Özet"]) {
      expect(html).toMatch(new RegExp(`<h2[^>]*>${title}</h2>`));
    }
    // "Yeni form hazırla" stays on the page (053): a button, closed panel.
    expect(html).not.toContain("/soru-havuzu/yeni");
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>.*Yeni form hazırla<\/button>/);
    expect(html).not.toContain('data-slot="custom-form-panel"');
    // Groups are named by their card heading: the forms (075) and the relations (077) are check boxes.
    expect(html).not.toContain('role="radiogroup"');
    expect(html).toMatch(/role="group" aria-labelledby="[^"]+"[^>]*class="grid gap-3 sm:grid-cols-2"/);
    expect(html.match(/type="checkbox"/g)?.length).toBe(DATA.forms.length + 4);
    expect(html).toContain("Dönemin envanter soru seti · 53 soru");
    // 079: a type form counts the bank questions it is saved with (none loaded here).
    expect(html).toContain("Sprint ilerlemesini sorar · soru yok");
    expect(html).not.toContain("Sprint ilerlemesini sorar · 6 soru");
    // Four audience modes (053: no "Bütün katılımcılar"), "Sprint seç" pressed.
    for (const label of ["Sprint seç", "Ekip seç", "Kişi seç", "Mentorlar"]) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain("Bütün katılımcılar");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Sprint seç/);
    expect(html).toContain("Aynı ekipten en fazla 4 kişi");
    expect(html).toContain("0 kişi");
    expect(html).toContain("Yalnız program ekibi");
  });

  it("puts the summary in the Kontrol step like the sprint wizard, no sticky aside (072)", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} />);
    expect(html).not.toContain("<aside");
    expect(html).not.toContain("lg:sticky");
    expect(stepHtml(html, "review")).toMatch(/<h2[^>]*>Özet<\/h2>/);
  });

  it("disables both buttons and lists what is missing on an empty form", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} />);
    const buttons = summaryButtons(html);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toMatch(/ disabled=""/);
    expect(html).toContain("Eksikler");
    expect(html).toContain("Form seç.");
    expect(html).toContain("En az bir sprint seç.");
    expect(html).toContain("Açılış tarihini seç.");
  });

  it("enables only 'Taslak kaydet' for Ana envanter + Kendisi for one squad", () => {
    const html = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={{
          ...INITIAL_STANDALONE_STATE,
          formIds: [INVENTORY_FORM_ID],
          audienceMode: "squad",
          sprintIds: [9],
          squadIds: [1],
          subjects: ["self"],
          name: "Ana envanter · Güz 2026",
          startsOn: "2026-11-24",
          endsOn: "2026-11-26",
        }}
      />,
    );
    const buttons = summaryButtons(html);
    expect(buttons[0]).toMatch(/ disabled=""/);
    expect(buttons[1]).not.toMatch(/ disabled=""/);
    expect(html).not.toContain("Eksikler");
    expect(html).toContain("dönem sayfasından başlatılır");
    expect(html).toContain("24 Kas – 26 Kas");
    expect(html).toMatch(/data-checked="true"[^>]*>.*Ana envanter/);
  });

  it("explains a preview-only combination", () => {
    const html = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={{
          ...INITIAL_STANDALONE_STATE,
          formIds: ["inventory"],
          audienceMode: "mentors",
          subjects: ["program"],
          name: "Ana envanter · Güz 2026",
          startsOn: "2026-12-23",
          endsOn: "2026-12-25",
        }}
      />,
    );
    const buttons = summaryButtons(html);
    for (const button of buttons) {
      expect(button).toMatch(/ disabled=""/);
      expect(button).toContain('title="Yalnız önizleme"');
    }
    // 075 EK: ready type forms are saved now; Ana Envanter still only for "Kendisi".
    expect(html).toContain("Ana envanter yalnız “Öz değerlendirme” ilişkisiyle kaydedilir.");
    expect(html).not.toContain("kayıt sonraki sürümde");
  });
});

describe("StandaloneCreateView · 053", () => {
  it("opens the new form panel in the Form card: name, bank picker button, Vazgeç and Formu ekle", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialFormPanel="new" />);
    expect(html).toMatch(/aria-expanded="true"[^>]*aria-controls="[^"]+"[^>]*>.*Yeni form hazırla/);
    expect(html).toContain('data-slot="custom-form-panel"');
    expect(html).toMatch(/<h3[^>]*>Yeni form<\/h3>/);
    expect(html).toMatch(/<label[^>]*>Form adı<\/label>/);
    expect(html).toContain("Henüz soru seçilmedi.");
    expect(html).toContain("Soru havuzundan seç");
    expect(html).toContain("Vazgeç");
    expect(html).toContain("Formu ekle");
    // The panel sits inside the Form card, before the next card.
    expect(html.indexOf("custom-form-panel")).toBeLessThan(html.indexOf("Dolduracak kişiler"));
  });

  it("lists the added custom form selected, shows it in the summary and offers the Düzenle · Önizle · Sil strip", () => {
    const initialState = addCustomForm(INITIAL_STANDALONE_STATE, DATA, { name: "Sunum formu", questionIds: [Q1] });
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={initialState} />);
    expect(html).toMatch(new RegExp(`data-checked="true"[^>]*>.*value="${C1}".*Sunum formu`));
    expect(html).toContain("Özel form · 1 soru");
    expect(html).toMatch(/<dt[^>]*>Form<\/dt><dd[^>]*>Sunum formu · 1 soru<\/dd>/);
    expect(html).toContain('aria-label="Sunum formu formunu düzenle"');
    expect(html).toContain('aria-label="Sunum formu formunu sil"');
    // 054: the strip is the one place; the old "Özel form: … Düzenle · Kaldır" row is gone.
    expect(html).not.toContain("Özel form: ");
    expect(html).not.toContain("Kaldır<");
    expect(html).not.toContain('data-slot="custom-form-panel"');
  });

  it("opens the edit panel with the custom form's values", () => {
    const initialState = addCustomForm(INITIAL_STANDALONE_STATE, DATA, { name: "Sunum formu", questionIds: [Q1] });
    const html = renderToStaticMarkup(
      <StandaloneCreateView data={DATA} initialState={initialState} initialFormPanel="edit" />,
    );
    expect(html).toMatch(/<h3[^>]*>Özel formu düzenle<\/h3>/);
    expect(html).toContain('value="Sunum formu"');
    expect(html).toContain("1 soru seçildi");
    expect(html).toContain("Formu güncelle");
  });

  it("enables 'Formu gönder' and 'Taslak kaydet' for a savable custom form", () => {
    const initialState = addCustomForm(
      { ...INITIAL_STANDALONE_STATE, audienceMode: "squad", sprintIds: [9], squadIds: [1], subjects: ["self"], startsOn: "2026-11-24", endsOn: "2027-11-26" },
      DATA,
      { name: "Sunum formu", questionIds: [Q1] },
    );
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={initialState} />);
    const buttons = summaryButtons(html);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).not.toMatch(/ disabled=""/);
    expect(html).toContain("1 ekip için dönem oluşturulur, özel formun 1 sorusu her birine eklenir.");
  });

  it("lists the questions the relation does not ask, and refuses a form with none (068)", () => {
    const LEAD_Q = "44444444-4444-4444-8444-444444444444";
    const banked = buildStandaloneCreateData({
      iteration: { id: 8, name: "Güz 2026 Dönemi" },
      sprintRows: [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }],
      sprintSquadIds: { 9: [1] },
      squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
      memberRows: [{ squadId: 1, userId: "a" }],
      mentorIds: [],
      userRows: [{ id: "a", name: "Ayşe", surname: "Kaya" }],
      inventoryCount: 0,
      typeCounts: {},
      formSources: {
        periodQuestions: [],
        bankQuestions: [
          { id: Q1, body: "Hedeflerimi tamamladım.", raterTypes: ["self"] },
          { id: LEAD_Q, body: "Lider yönlendirmesi", raterTypes: ["lead"] },
        ],
      },
    });
    const filled = {
      ...INITIAL_STANDALONE_STATE,
      audienceMode: "squad" as const,
      sprintIds: [9],
      squadIds: [1],
      subjects: ["self" as const],
      startsOn: "2026-11-24",
      endsOn: "2027-11-26",
    };

    const some = renderToStaticMarkup(
      <StandaloneCreateView
        data={banked}
        initialState={addCustomForm(filled, banked, { name: "Sunum formu", questionIds: [Q1, LEAD_Q] })}
      />,
    );
    // Still savable, with the warning under "Eksikler" and only the fitting question counted.
    for (const button of summaryButtons(some)) expect(button).not.toMatch(/ disabled=""/);
    expect(some).toContain("Eksikler");
    expect(some).toContain("1 soru seçilen ilişkiye uymuyor ve sorulmayacak: “Lider yönlendirmesi”.");
    expect(some).toContain("özel formun 1 sorusu her birine eklenir.");

    // Once saved (068-A lock) the screen shows the result only, not the list.
    const saved = renderToStaticMarkup(
      <StandaloneCreateView
        data={banked}
        initialState={addCustomForm(filled, banked, { name: "Sunum formu", questionIds: [Q1, LEAD_Q] })}
        initialSaved={{ type: "success", message: "1 taslak dönem oluşturuldu.", periodId: "p1" }}
      />,
    );
    expect(saved).not.toContain("sorulmayacak");
    expect(saved).not.toContain("Eksikler");

    const none = renderToStaticMarkup(
      <StandaloneCreateView
        data={banked}
        initialState={addCustomForm(filled, banked, { name: "Sunum formu", questionIds: [LEAD_Q] })}
      />,
    );
    for (const button of summaryButtons(none)) expect(button).toMatch(/ disabled=""/);
    expect(none).toContain("Seçilen ilişkiye uyan soru yok.");
  });

  it("refuses an end that is already past (068)", () => {
    // The clock of this file is 1 Kas 2026, 09:00 Turkey time.
    const html = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={{ ...INITIAL_STANDALONE_STATE, startsOn: "2026-10-20", endsOn: "2026-10-30" }}
      />,
    );
    expect(html).toContain("Bitiş geçmişte olamaz.");
  });

  it("shows 'Hepsini seç' next to the person search, and 'Seçimi kaldır' when everyone is selected", () => {
    const none = renderToStaticMarkup(
      <StandaloneCreateView data={DATA} initialState={{ ...INITIAL_STANDALONE_STATE, audienceMode: "person" }} />,
    );
    expect(none).toContain("Kişi ara");
    expect(none).toMatch(/<button[^>]*>Hepsini seç<\/button>/);
    expect(none).toContain("0 kişi seçildi");

    const all = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={{ ...INITIAL_STANDALONE_STATE, audienceMode: "person", personIds: ["a", "b"] }}
      />,
    );
    expect(all).toMatch(/<button[^>]*>Seçimi kaldır<\/button>/);
    expect(all).toContain("2 kişi seçildi");
  });
});

/** The radio card of a form: from its wrapper to the next card. */
function cardOf(html: string, formId: string): string {
  const input = html.indexOf(`value="${formId}"`);
  const start = html.lastIndexOf('data-slot="radio-card"', input);
  const next = html.indexOf('data-slot="radio-card"', input);
  return html.slice(start, next === -1 ? undefined : next);
}

describe("StandaloneCreateView · 054 form card strip", () => {
  const LEAD = selectStandaloneForm(INITIAL_STANDALONE_STATE, DATA, "lead");

  it("shows Düzenle · Önizle · Sil only on the selected card, outside its radio label", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={LEAD} />);
    expect(html.match(/data-slot="form-action-strip"/g)).toHaveLength(1);
    const lead = cardOf(html, "lead");
    expect(lead).toContain('data-checked="true"');
    expect(lead).toContain('data-slot="form-action-strip"');
    for (const label of ["Lead değerlendirmesi formunu düzenle", "Lead değerlendirmesi formunu önizle", "Lead değerlendirmesi formunu sil"]) {
      expect(lead).toContain(`aria-label="${label}"`);
    }
    for (const text of [">Düzenle</button>", ">Önizle</button>", ">Sil</button>"]) expect(lead).toContain(text);
    // The buttons are not inside the <label>: a click never changes the choice.
    const label = lead.slice(lead.indexOf("<label"), lead.indexOf("</label>"));
    expect(label).not.toContain("<button");
    expect(lead.indexOf("</label>")).toBeLessThan(lead.indexOf('data-slot="form-action-strip"'));
    // Tokens only, secondary text that turns primary on hover, a 44px hit area.
    expect(lead).toMatch(/<button[^>]*class="[^"]*text-\[var\(--text-secondary\)\][^"]*hover:text-\[var\(--text-primary\)\]/);
    expect(lead).toContain("after:h-11");
    expect(cardOf(html, "self")).not.toContain("form-action-strip");
  });

  it("applies to every form: Ana envanter, the type forms and the custom form", () => {
    const custom = addCustomForm(INITIAL_STANDALONE_STATE, DATA, { name: "Sunum formu", questionIds: [Q1] });
    for (const formId of [INVENTORY_FORM_ID, "progress_survey", "self", "teammate", "lead", "technical_lead", "mentor", C1]) {
      const html = renderToStaticMarkup(
        <StandaloneCreateView data={DATA} initialState={selectStandaloneForm(custom, DATA, formId)} />,
      );
      expect(cardOf(html, formId)).toContain('data-slot="form-action-strip"');
    }
    expect(renderToStaticMarkup(<StandaloneCreateView data={DATA} />)).not.toContain("form-action-strip");
  });

  it("'Düzenle' opens the panel filled with the ready form's name and questions", () => {
    const data = {
      ...DATA,
      forms: DATA.forms.map((form) => (form.id === "lead" ? { ...form, bankQuestionIds: [Q1] } : form)),
    };
    const html = renderToStaticMarkup(
      <StandaloneCreateView data={data} initialState={LEAD} initialFormPanel="edit" initialPanelFormId="lead" />,
    );
    expect(html).toMatch(/<h3[^>]*>Lead değerlendirmesi formunu düzenle<\/h3>/);
    expect(html).toContain("Değişiklik yalnız bu değerlendirmeye uygulanır; hazır form değişmez.");
    expect(html).toContain('value="Lead değerlendirmesi"');
    expect(html).toContain("1 soru seçildi");
    expect(html).toContain("Formu güncelle");
    expect(html).toMatch(/aria-label="Lead değerlendirmesi formunu düzenle"[^>]*aria-expanded="true"/);

    // Ana Envanter's questions are not in the bank: the panel says so.
    const inventory = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={selectStandaloneForm(INITIAL_STANDALONE_STATE, DATA, INVENTORY_FORM_ID)}
        initialFormPanel="edit"
        initialPanelFormId={INVENTORY_FORM_ID}
      />,
    );
    expect(inventory).toContain("Bu formun soruları soru havuzunda yok");
    expect(inventory).toContain("Henüz soru seçilmedi.");
  });

  it("shows the saved copy on the card, still selected, and in the summary", () => {
    const edited = saveFormEdit(LEAD, DATA, "lead", { name: "Lead · kısa", questionIds: [Q1] });
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={edited} />);
    const lead = cardOf(html, "lead");
    expect(lead).toContain('data-checked="true"');
    expect(lead).toContain("Lead · kısa");
    expect(lead).toContain("Özel form · 1 soru");
    expect(html).toMatch(/<dt[^>]*>Form<\/dt><dd[^>]*>Lead · kısa · 1 soru<\/dd>/);
  });

  it("'Önizle' opens the compact form preview in the card (057), closed by default", () => {
    const closed = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={LEAD} />);
    expect(closed).not.toContain('data-slot="standalone-form-preview"');
    expect(closed).toMatch(/aria-label="Lead değerlendirmesi formunu önizle"[^>]*aria-expanded="false"/);

    const edited = saveFormEdit(LEAD, DATA, "lead", { name: "Lead · kısa", questionIds: [Q1] });
    const open = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={edited} initialPreviewFormId="lead" />);
    expect(open).toContain('data-slot="standalone-form-preview"');
    // 057: not the sprint wizard's full preview; its questions load on open.
    expect(open).not.toContain('data-slot="form-preview"');
    expect(open).not.toContain("formu önizlemesi");
    expect(open).toContain("Önizleme yükleniyor…");
    expect(open).toMatch(/aria-label="Lead · kısa formunu önizle"[^>]*aria-expanded="true"/);
    expect(open.indexOf("standalone-form-preview")).toBeLessThan(open.indexOf("Dolduracak kişiler"));

    // Nothing to read (Ana Envanter): the card says so instead.
    const inventory = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={selectStandaloneForm(INITIAL_STANDALONE_STATE, DATA, INVENTORY_FORM_ID)}
        initialPreviewFormId={INVENTORY_FORM_ID}
      />,
    );
    expect(inventory).toContain("Ana envanter: Bu form için önizleme yok.");
  });

  it("'Önizle' of a custom form loads its picked questions (060), not 'önizleme yok'", () => {
    const custom = addCustomForm(INITIAL_STANDALONE_STATE, DATA, { name: "edcervergvrw", questionIds: [Q1] });
    const html = renderToStaticMarkup(
      <StandaloneCreateView data={DATA} initialState={custom} initialPreviewFormId={C1} />,
    );
    expect(cardOf(html, C1)).toContain("Özel form · 1 soru");
    expect(html).toContain('data-slot="standalone-form-preview"');
    expect(html).toContain("Önizleme yükleniyor…");
    expect(html).not.toContain("Bu form için önizleme yok.");
  });

  it("after 'Sil' the form is gone from the list, nothing is selected and the summary asks for a form", () => {
    const removed = removeStandaloneForm(LEAD, "lead");
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={removed} />);
    expect(html).not.toContain('value="lead"');
    expect(html).not.toContain("Lead değerlendirmesi");
    expect(html).not.toContain("form-action-strip");
    expect(html).toContain("Form seç.");
  });

  describe("Ad ve süre (055)", () => {
    const FOUR_SPRINTS = buildStandaloneCreateData({
      iteration: { id: 8, name: "Güz 2026 Dönemi" },
      sprintRows: [
        { id: 12, name: "Marketplace", startsOn: "2026-12-21", endsOn: "2027-01-01" },
        { id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" },
        { id: 13, name: "Program İzleme", startsOn: "2027-01-04", endsOn: "2027-01-15" },
        { id: 10, name: "360° Değerlendirme", startsOn: "2026-12-07", endsOn: "2026-12-18" },
      ],
      sprintSquadIds: {},
      squadRows: [],
      memberRows: [],
      mentorIds: [],
      userRows: [],
      inventoryCount: 0,
      typeCounts: {},
    });

    /** The "Ad ve süre" card's markup (no section inside it). */
    function nameCard(html: string): string {
      const start = html.lastIndexOf("<section", html.indexOf(">Ad ve süre</h2>"));
      return html.slice(start, html.indexOf("</section>", start) + "</section>".length);
    }

    it("is the first card of the page, so it comes first in the focus order (061)", () => {
      const html = renderToStaticMarkup(<StandaloneCreateView data={FOUR_SPRINTS} />);
      const titles = [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((match) => match[1]);
      expect(titles).toEqual(["Ad ve süre", "Form", "Dolduracak kişiler", "Değerlendirme ilişkisi", "Özet"]);
    });

    function render(patch: Partial<typeof INITIAL_STANDALONE_STATE> = {}) {
      return nameCard(
        renderToStaticMarkup(<StandaloneCreateView data={FOUR_SPRINTS} initialState={{ ...INITIAL_STANDALONE_STATE, ...patch }} />),
      );
    }

    it("shows the heading with its icon and description, and the name counter", () => {
      const card = render({ name: "Ana envanter · Güz 2026" });
      expect(card).toMatch(/<h2[^>]*>Ad ve süre<\/h2>/);
      expect(card).toContain("Değerlendirmenin adı ve açık kalacağı tarihler");
      expect(card).toContain("lucide-calendar-days");
      expect(card).toMatch(/data-slot="name-counter"[^>]*>23 \/ 60</);
      expect(card).toMatch(/<input[^>]*maxLength="60"/);
      // The counter describes the name field.
      const counterId = /id="([^"]+)" data-slot="name-counter"/.exec(card)?.[1];
      expect(card).toMatch(new RegExp(`aria-describedby="${counterId}"`));
    });

    it("offers '+ Başlangıç', '+ Bitiş' and the program's sprints; a word already in the name is disabled", () => {
      const card = render({ name: "Ana envanter · Güz 2026 · Başlangıç", startsOn: "2026-12-08" });
      expect(card).toContain("Öneri:");
      expect(card).toMatch(/<button[^>]*aria-label="Ada “Başlangıç” ekle"[^>]*disabled=""/);
      expect(card).toMatch(/<button[^>]*aria-label="Ada “Bitiş” ekle"(?![^>]*disabled)[^>]*>/);
      // The pill shows the sprint holding the opening date; the list has the four sprints in order.
      expect(card).toMatch(/data-slot="sprint-suggestion".*<span aria-hidden="true">Sprint 2 · 360°<\/span>.*lucide-chevron-down/);
      const options = [...card.matchAll(/<option value="(\d+)">([^<]+)<\/option>/g)].map((match) => [match[1], match[2]]);
      expect(options).toEqual([
        ["9", "Sprint 1 · Günlük"],
        ["10", "Sprint 2 · 360°"],
        ["12", "Sprint 3 · Marketplace"],
        ["13", "Sprint 4 · Program İzleme"],
      ]);
      expect(card).toMatch(/<label[^>]*class="sr-only"[^>]*>Ada sprint ekle<\/label>/);
    });

    it("selects the sprint already in the name", () => {
      const card = render({ name: "Ana envanter · Sprint 3 · Marketplace" });
      expect(card).toMatch(/<span aria-hidden="true">Sprint 3 · Marketplace<\/span>/);
      expect(card).toMatch(/<option value="12" selected="">/);
    });

    it("has the quick durations and the opening → end boxes with date and time (09:00, 18:00)", () => {
      const card = render();
      for (const label of ["3 gün", "5 gün", "1 hafta", "2 hafta"]) expect(card).toMatch(new RegExp(`<button[^>]*>${label}</button>`));
      expect(card.match(/data-slot="date-time-box"/g)).toHaveLength(2);
      expect(card).toContain("lucide-play");
      expect(card).toContain("lucide-flag");
      expect(card).toContain("lucide-arrow-right");
      expect(card).toMatch(/<input[^>]*type="time"[^>]*value="09:00"/);
      expect(card).toMatch(/<input[^>]*type="time"[^>]*value="18:00"/);
      // Every field has its label.
      for (const input of card.match(/<input[^>]*type="(date|time)"[^>]*>/g) ?? []) {
        const id = /id="([^"]+)"/.exec(input)?.[1];
        expect(card).toContain(`for="${id}"`);
      }
      expect(card).toContain(">Açılış saati</label>");
      expect(card).toContain(">Bitiş saati</label>");
    });

    it("shows the end error with date and time", () => {
      expect(render({ startsOn: "2026-12-22", endsOn: "2026-12-22" })).not.toContain("Bitiş, açılıştan sonra olmalı.");
      const card = render({ startsOn: "2026-12-22", endsOn: "2026-12-22", startsTime: "18:00", endsTime: "09:00" });
      expect(card).toContain("Bitiş, açılıştan sonra olmalı.");
      expect(card).toMatch(/<input[^>]*type="time"[^>]*value="09:00"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*value="09:00"/);
    });

    it("shows a name over 60 from an older draft as an error", () => {
      const card = render({ name: "a".repeat(61) });
      expect(card).toContain("Değerlendirme adı en fazla 60 karakter olabilir.");
      expect(card).toMatch(/data-slot="name-counter"[^>]*>61 \/ 60</);
    });
  });
});

describe("StandaloneCreateView · 067 several custom forms", () => {
  const made = addCustomForm(
    addCustomForm(addCustomForm(INITIAL_STANDALONE_STATE, DATA, { name: "vffutn", questionIds: [Q1] }), DATA, {
      name: "örnek 1",
      questionIds: [Q1],
    }),
    DATA,
    { name: "örnek 2", questionIds: [Q1] },
  );

  it("lists every custom form as its own card after the ready forms, the strip on each selected one", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={made} />);
    const order = ["mentor", "custom:1", "custom:2", "custom:3"].map((id) => html.indexOf(`value="${id}"`));
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(cardOf(html, "custom:1")).toContain("vffutn");
    expect(cardOf(html, "custom:2")).toContain("örnek 1");
    expect(cardOf(html, "custom:3")).toContain('data-slot="form-action-strip"');
    expect(cardOf(html, "custom:3")).toContain('aria-label="örnek 2 formunu sil"');
    // 075: each new form joined the selection; each selected card has its own strip.
    expect(cardOf(html, "custom:1")).toContain('aria-label="vffutn formunu sil"');
    expect(cardOf(html, "self")).not.toContain("form-action-strip");
    expect(html.match(/data-slot="form-action-strip"/g)).toHaveLength(3);
  });

  it("'Düzenle' and 'Önizle' of one custom form open that form", () => {
    const second = selectStandaloneForm(made, DATA, "custom:2");
    const edit = renderToStaticMarkup(
      <StandaloneCreateView data={DATA} initialState={second} initialFormPanel="edit" initialPanelFormId="custom:2" />,
    );
    expect(edit).toMatch(/<h3[^>]*>Özel formu düzenle<\/h3>/);
    expect(edit).toContain('value="örnek 1"');
    expect(edit).not.toContain("hazır form değişmez");
    expect(edit).toMatch(/aria-label="örnek 1 formunu düzenle"[^>]*aria-expanded="true"/);

    const first = selectStandaloneForm(made, DATA, "custom:1");
    const preview = renderToStaticMarkup(
      <StandaloneCreateView data={DATA} initialState={first} initialPreviewFormId="custom:1" />,
    );
    expect(preview).toContain('data-slot="standalone-form-preview"');
    expect(preview).toMatch(/aria-label="vffutn formunu önizle"[^>]*aria-expanded="true"/);
  });
});

describe("StandaloneCreateView · 068 save lock and open evaluation warning", () => {
  const SAVABLE = addCustomForm(
    { ...INITIAL_STANDALONE_STATE, audienceMode: "squad", sprintIds: [9], squadIds: [1], subjects: ["self"], startsOn: "2026-11-24", endsOn: "2027-11-26" },
    DATA,
    { name: "Sunum formu", questionIds: [Q1] },
  );

  it("after a save that made periods: both buttons off, the result and the lock note stay", () => {
    const html = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={SAVABLE}
        initialSaved={{ type: "success", message: "1 taslak dönem oluşturuldu. 1 dönem başlatıldı, formlar gönderildi.", periodId: "p1" }}
      />,
    );
    const buttons = summaryButtons(html);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button).toMatch(/ disabled=""/);
      // Not a preview: no "Yalnız önizleme" title on a locked screen.
      expect(button).not.toContain('title="Yalnız önizleme"');
    }
    expect(html).toContain("1 dönem başlatıldı, formlar gönderildi.");
    expect(html).toContain('href="/donemler/p1"');
    expect(html).toContain("bu ekrandan yeniden kaydedilemez");
    expect(html).not.toContain("1 ekip için dönem oluşturulur");
  });

  it("shows no open-evaluation warning, like the sprint wizard since d7ef0f9", () => {
    // A chosen squad with an open evaluation in the sprint: saving goes on, nothing is shown.
    const withOpen = { ...DATA, sprintSquadRounds: { 9: { 1: { existingCount: 1, openCount: 1, nextRound: 2 } } } };
    const html = renderToStaticMarkup(<StandaloneCreateView data={withOpen} initialState={SAVABLE} />);
    expect(html).not.toContain("Açık (taslak ya da devam eden)");
    expect(html).not.toMatch(/data-variant="warning"/);
    for (const button of summaryButtons(html)) expect(button).not.toMatch(/ disabled=""/);
  });
});

describe("StandaloneCreateView · 071 question type filter", () => {
  type Props = { onClick?: () => void; children?: ReactNode; "aria-pressed"?: boolean };
  /** The elements under a node (props.children only: enough for these small parts). */
  function elements(node: ReactNode): ReactElement<Props>[] {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!isValidElement<Props>(node)) return [];
    return [node, ...elements(node.props.children)];
  }

  it("puts Tüm sorular · 1–5 ölçeklendirme · Çoktan seçmeli · Açık uçlu between the title and Yeni form hazırla", () => {
    // 072: on the Form step (the second), shown; the filter sits in its card.
    const page = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialStepIndex={1} />);
    const step = page.slice(page.indexOf('data-step="form"'), page.indexOf('data-step="audience"'));
    expect(step).toMatch(/^data-step="form"(?![^>]*hidden="")[^>]*>/);
    const html = step;
    const group = html.slice(html.indexOf('data-slot="form-type-filter"'));
    const labels = [...group.matchAll(/aria-pressed="(true|false)"[^>]*>([^<]+)<\/button>/g)]
      .slice(0, 4)
      .map((match) => [match[2], match[1]]);
    expect(labels).toEqual([
      ["Tüm sorular", "true"],
      ["1–5 ölçeklendirme", "false"],
      ["Çoktan seçmeli", "false"],
      ["Açık uçlu", "false"],
    ]);
    expect(html).toMatch(/role="group" aria-label="Formları soru tipine göre süz"/);
    expect(html).not.toContain("Doğru / yanlış</button>");
    const title = html.indexOf(">Form</h2>");
    expect(title).toBeLessThan(html.indexOf('data-slot="form-type-filter"'));
    expect(html.indexOf('data-slot="form-type-filter"')).toBeLessThan(html.indexOf("Yeni form hazırla"));
    // 44px hit area; wraps under the title on a narrow screen.
    expect(group).toMatch(/^data-slot="form-type-filter" class="[^"]*order-last[^"]*basis-full[^"]*sm:order-none/);
    expect(group.slice(0, 2000)).toContain("after:h-11");
    // By default every form shows and nothing is hidden.
    expect(html).not.toContain("Bu tipte sorusu olan form yok.");
    expect(html).not.toContain("hidden-selected-form");
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });

  it("presses one filter at a time and reports the click", () => {
    const onChange = vi.fn();
    const html = renderToStaticMarkup(<FormTypeFilterButtons value="multiple_choice" onChange={onChange} />);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Çoktan seçmeli<\/button>/);
    const buttons = elements(FormTypeFilterButtons({ value: "all", onChange })).filter(
      (element) => element.props["aria-pressed"] !== undefined,
    );
    buttons[3]?.props.onClick?.();
    expect(onChange).toHaveBeenCalledWith("open_ended");
  });

  it("says when no form has the type, in the secondary colour", () => {
    const html = renderToStaticMarkup(<FormFilterNotice empty hiddenSelectionNames={[]} onShowAll={() => {}} />);
    expect(html).toBe('<p role="status" class="text-sm text-[var(--text-secondary)]">Bu tipte sorusu olan form yok.</p>');
  });

  it("keeps a hidden selected form in view with a way back to every form", () => {
    const onShowAll = vi.fn();
    const html = renderToStaticMarkup(
      <FormFilterNotice empty={false} hiddenSelectionNames={["Akran değerlendirmesi"]} onShowAll={onShowAll} />,
    );
    expect(html).toContain("Seçili form: <span");
    expect(html).toContain("Akran değerlendirmesi</span> (bu filtrede gizli)");
    expect(html).toContain(">Tüm soruları göster</button>");
    const showAll = elements(FormFilterNotice({ empty: false, hiddenSelectionNames: ["A"], onShowAll })).find(
      (element) => element.props.onClick !== undefined,
    );
    showAll?.props.onClick?.();
    expect(onShowAll).toHaveBeenCalled();
  });
});

describe("StandaloneCreateView · 072 steps", () => {
  const SAVABLE = addCustomForm(
    { ...INITIAL_STANDALONE_STATE, audienceMode: "squad", sprintIds: [9], squadIds: [1], subjects: ["self"], startsOn: "2026-11-24", endsOn: "2027-11-26" },
    DATA,
    { name: "Sunum formu", questionIds: [Q1] },
  );
  const STEP_IDS = ["details", "form", "audience", "relation", "review"];

  /** The `<li>` of the step bar, in order. */
  function stepBarItems(html: string): string[] {
    const bar = /<ol aria-label="Adımlar"[\s\S]*?<\/ol>/.exec(html)?.[0] ?? "";
    return bar.match(/<li[\s\S]*?<\/li>/g) ?? [];
  }

  /** The step whose wrapper is not hidden. */
  function shownStep(html: string): string | null {
    const shown = STEP_IDS.filter((id) => !/^data-step="[a-z]+"[^>]*hidden=""/.test(stepHtml(html, id)));
    return shown.length === 1 ? shown[0] : null;
  }

  it("shows the five steps in order with the sprint wizard's step bar, the first current", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} />);
    const items = stepBarItems(html);
    expect(items).toHaveLength(5);
    ["Ad ve süre", "Form", "Kişiler", "İlişki", "Kontrol"].forEach((label, index) => {
      expect(items[index]).toContain(label);
    });
    expect(items[0]).toContain('aria-current="step"');
    for (const item of items.slice(1)) expect(item).not.toContain("aria-current");
    expect(html).toMatch(/<ol aria-label="Adımlar" class="[^"]*grid-cols-5/);
    // Step order on the page: the cards one by one.
    const order = STEP_IDS.map((id) => html.indexOf(`data-step="${id}"`));
    expect(order.every((position, index) => position > (order[index - 1] ?? -1))).toBe(true);
    expect(shownStep(html)).toBe("details");
  });

  it("each step holds its card under the right heading", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} />);
    const titles: Record<string, string> = {
      details: "Ad ve süre",
      form: "Form",
      audience: "Dolduracak kişiler",
      relation: "Değerlendirme ilişkisi",
      review: "Özet",
    };
    for (const [id, title] of Object.entries(titles)) {
      expect(stepHtml(html, id)).toMatch(new RegExp(`<h2[^>]*>${title}</h2>`));
    }
    // A step is a focus target for the heading after a step change.
    expect(html).toMatch(/tabindex="-1" data-step="details"/);
  });

  it("'Geri' on every step but the first, 'Devam et' on every step but Kontrol", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={SAVABLE} />);
    expect(buttonsNamed(stepHtml(html, "details"), "Geri")).toHaveLength(0);
    for (const id of ["form", "audience", "relation", "review"]) {
      const back = buttonsNamed(stepHtml(html, id), "Geri");
      expect(back).toHaveLength(1);
      expect(back[0]).not.toMatch(/ disabled=""/);
    }
    for (const id of ["details", "form", "audience", "relation"]) {
      expect(buttonsNamed(stepHtml(html, id), "Devam et")).toHaveLength(1);
      expect(buttonsNamed(stepHtml(html, id), "Formu gönder")).toHaveLength(0);
      expect(buttonsNamed(stepHtml(html, id), "Taslak kaydet")).toHaveLength(0);
    }
    expect(buttonsNamed(stepHtml(html, "review"), "Devam et")).toHaveLength(0);
  });

  it("keeps 'Devam et' off while a selection step is missing something, open on Ad ve süre", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} />);
    // Ad ve süre shows its missing fields on click (the wizard's Takvim).
    expect(buttonsNamed(stepHtml(html, "details"), "Devam et")[0]).not.toMatch(/ disabled=""/);
    for (const id of ["form", "audience", "relation"]) {
      expect(buttonsNamed(stepHtml(html, id), "Devam et")[0]).toMatch(/ disabled=""/);
    }
    expect(stepHtml(html, "form")).toContain("Form seç.");
    expect(stepHtml(html, "relation")).toContain("Değerlendirme ilişkisini seç.");

    const complete = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={SAVABLE} />);
    for (const id of ["form", "audience", "relation"]) {
      expect(buttonsNamed(stepHtml(complete, id), "Devam et")[0]).not.toMatch(/ disabled=""/);
    }
  });

  it("opens on the given step with the state of the earlier steps kept", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={SAVABLE} initialStepIndex={4} />);
    expect(shownStep(html)).toBe("review");
    expect(stepBarItems(html)[4]).toContain('aria-current="step"');
    expect(stepBarItems(html)[0]).toContain("(tamamlandı)");
    // Every step stays mounted: the name typed on step 1 and the chosen form are still there.
    expect(stepHtml(html, "details")).toContain(`value="${SAVABLE.name}"`);
    expect(stepHtml(html, "form")).toMatch(new RegExp(`data-checked="true"[^>]*>.*value="${C1}"`));
    for (const button of summaryButtons(html)) expect(button).not.toMatch(/ disabled=""/);
  });

  it("puts the save buttons on Kontrol only, 'Taslak kaydet' before 'Formu gönder' like the wizard", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={SAVABLE} />);
    const review = stepHtml(html, "review");
    const footer = review.slice(review.indexOf('data-slot="wizard-footer"'));
    expect(footer.indexOf("Taslak kaydet<")).toBeGreaterThan(-1);
    expect(footer.indexOf("Taslak kaydet<")).toBeLessThan(footer.indexOf("Formu gönder<"));
    expect(html.match(/Formu gönder</g)).toHaveLength(1);
    expect(html.match(/Taslak kaydet</g)).toHaveLength(1);
  });

  it("opens a draft on its saved step, not past the first incomplete one", () => {
    const draftOf = (state: typeof SAVABLE, step: number) => ({
      id: "d1",
      kind: "standalone" as const,
      step,
      version: 1,
      iterationId: 8,
      payload: standaloneDraftSnapshot(state, DATA, step).payload as never,
    });
    const atRelation = renderToStaticMarkup(<StandaloneCreateView data={DATA} draft={draftOf(SAVABLE, 3)} />);
    expect(shownStep(atRelation)).toBe("relation");
    // The saved form is gone (name and dates still fine): the draft opens on Form.
    const noForm = { ...removeStandaloneForm(SAVABLE, C1), name: "Sunum değerlendirmesi" };
    const atForm = renderToStaticMarkup(<StandaloneCreateView data={DATA} draft={draftOf(noForm, 4)} />);
    expect(shownStep(atForm)).toBe("form");
  });
});

describe("StandaloneCreateView · 075 several forms selected", () => {
  const TWO = { ...INITIAL_STANDALONE_STATE, formIds: ["self", "teammate"] };

  it("draws check boxes in the cards' place: a square with a tick when selected", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={TWO} initialStepIndex={1} />);
    const self = cardOf(html, "self");
    expect(self).toMatch(/<input type="checkbox"[^>]*checked=""[^>]*value="self"/);
    expect(self).toMatch(/absolute top-4 right-4 grid size-5 place-items-center border-2 rounded-\[var\(--radius-button\)\]/);
    expect(self).toContain('data-slot="check-mark"');
    const mentor = cardOf(html, "mentor");
    expect(mentor).toMatch(/<input type="checkbox"(?![^>]*checked)[^>]*value="mentor"/);
    expect(mentor).not.toContain("check-mark");
    // The relation card's "Kendisi" is a radio button with the same value; the form card is not.
    expect(self).not.toContain('type="radio"');
  });

  it("shows Düzenle · Önizle · Sil on every selected card, and both names in the summary", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={TWO} />);
    expect(html.match(/data-slot="form-action-strip"/g)).toHaveLength(2);
    expect(cardOf(html, "self")).toContain('aria-label="Öz değerlendirme formunu önizle"');
    expect(cardOf(html, "teammate")).toContain('aria-label="Akran değerlendirmesi formunu önizle"');
    expect(html).toMatch(/<dt[^>]*>Form<\/dt><dd[^>]*>Öz değerlendirme, Akran değerlendirmesi · /);
  });

  it("'Önizle' of one selected card shows only that form", () => {
    const html = renderToStaticMarkup(
      <StandaloneCreateView data={DATA} initialState={TWO} initialPreviewFormId="teammate" />,
    );
    expect(html).toMatch(/aria-label="Akran değerlendirmesi formunu önizle"[^>]*aria-expanded="true"/);
    expect(html).toMatch(/aria-label="Öz değerlendirme formunu önizle"[^>]*aria-expanded="false"/);
  });

  it("names every selected form the filter hides", () => {
    const one = renderToStaticMarkup(<FormFilterNotice empty={false} hiddenSelectionNames={["A"]} onShowAll={() => {}} />);
    expect(one).toContain("Seçili form: <span");
    const two = renderToStaticMarkup(
      <FormFilterNotice empty={false} hiddenSelectionNames={["A", "B"]} onShowAll={() => {}} />,
    );
    expect(two).toContain("Seçili formlar: <span");
    expect(two).toContain("A, B</span> (bu filtrede gizli)");
  });
});

describe("StandaloneCreateView · 079 review fixes", () => {
  const LEAD_Q = "44444444-4444-4444-8444-444444444444";
  const banked = buildStandaloneCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    sprintRows: [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }],
    sprintSquadIds: { 9: [1] },
    squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
    memberRows: [{ squadId: 1, userId: "a" }],
    mentorIds: [],
    userRows: [{ id: "a", name: "Ayşe", surname: "Kaya" }],
    inventoryCount: 5,
    typeCounts: { lead: 6 },
    formSources: {
      periodQuestions: [],
      bankQuestions: [
        { id: Q1, body: "Hedeflerimi tamamladım.", raterTypes: ["self"] },
        { id: LEAD_Q, body: "Lider yönlendirmesi", raterTypes: ["lead"] },
      ],
    },
  });
  const filled = {
    ...INITIAL_STANDALONE_STATE,
    name: "Değerlendirme · Güz 2026",
    nameEdited: true,
    audienceMode: "squad" as const,
    sprintIds: [9],
    squadIds: [1],
    subjects: ["self" as const],
    startsOn: "2026-11-24",
    endsOn: "2027-11-26",
  };
  /** One step's markup (all steps are rendered, the others hidden). */
  function stepOf(html: string, id: string): string {
    const start = html.indexOf(`data-step="${id}"`);
    const next = html.indexOf("data-step=", start + 10);
    return html.slice(start, next === -1 ? undefined : next);
  }

  it("names the form the relation does not ask on the İlişki step and in Kontrol; the summary counts what is saved", () => {
    const html = renderToStaticMarkup(
      <StandaloneCreateView data={banked} initialState={{ ...filled, formIds: ["self", "lead"] }} />,
    );
    const warning = "Lead değerlendirmesi formunun soruları seçilen ilişkiye uymuyor; sorulmayacak.";
    expect(stepOf(html, "relation")).toContain(warning);
    expect(stepOf(html, "relation")).toContain('data-variant="warning"');
    expect(stepOf(html, "review")).toContain(warning);
    expect(stepOf(html, "review")).toContain("1 soru seçilen ilişkiye uymuyor ve sorulmayacak: “Lider yönlendirmesi”.");
    expect(html).toMatch(/<dt[^>]*>Form<\/dt><dd[^>]*>Öz değerlendirme, Lead değerlendirmesi · 1 soru<\/dd>/);
    for (const button of summaryButtons(html)) expect(button).not.toMatch(/ disabled=""/);
  });

  it("keeps 'Devam et' off on the İlişki step when no question is asked in the relation", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={banked} initialState={{ ...filled, formIds: ["lead"] }} />);
    const relation = stepOf(html, "relation");
    expect(relation).toMatch(/<button[^>]*disabled=""[^>]*>Devam et<\/button>/);
    expect(relation).toContain("Seçilen ilişkiye uyan soru yok.");
    expect(relation).not.toContain("formunun soruları seçilen ilişkiye uymuyor");
    expect(stepOf(html, "form")).not.toMatch(/<button[^>]*disabled=""[^>]*>Devam et<\/button>/);
  });

  it("counts a type form's card by its bank questions; Ana envanter's card says it is selected alone (080)", () => {
    const html = renderToStaticMarkup(
      <StandaloneCreateView data={banked} initialState={{ ...filled, formIds: ["inventory"] }} />,
    );
    expect(cardOf(html, "lead")).toContain("· 1 soru");
    expect(cardOf(html, "mentor")).toContain("· soru yok");
    expect(cardOf(html, "inventory")).toContain("Dönemin envanter soru seti · 5 soru · tek başına seçilir");
    expect(cardOf(html, "self")).not.toContain("tek başına");
    expect(stepOf(html, "form")).not.toMatch(/<button[^>]*disabled=""[^>]*>Devam et<\/button>/);
    // 080: the summary and the notes use the relation card's names.
    expect(html).toMatch(/<dt[^>]*>İlişki<\/dt><dd[^>]*>Öz değerlendirme<\/dd>/);
    expect(html).not.toMatch(/>[^<]*(Kendisi|Birbirleri)[^<]*</);
  });
});

describe("StandaloneCreateView · 076 sprint before squad", () => {
  // Two sprints: 9 has squad 1, 10 has squad 2.
  const TWO_SPRINTS = buildStandaloneCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    sprintRows: [
      { id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" },
      { id: 10, name: "360° Değerlendirme", startsOn: "2026-12-07", endsOn: "2026-12-18" },
    ],
    sprintSquadIds: { 9: [1], 10: [2] },
    squadRows: [
      { id: 1, name: "Divizyon Günlüğü" },
      { id: 2, name: "Marketplace" },
    ],
    memberRows: [
      { squadId: 1, userId: "a" },
      { squadId: 2, userId: "b" },
    ],
    mentorIds: [],
    userRows: [
      { id: "a", name: "Ayşe", surname: "Kaya" },
      { id: "b", name: "Bora", surname: "Işık" },
    ],
    inventoryCount: 53,
    typeCounts: {},
  });
  const audience = (patch: Partial<StandaloneState>) =>
    stepHtml(
      renderToStaticMarkup(
        <StandaloneCreateView
          data={TWO_SPRINTS}
          initialState={{ ...INITIAL_STANDALONE_STATE, audienceMode: "squad", ...patch }}
        />,
      ),
      "audience",
    );
  const group = (html: string, label: string) => {
    const start = html.indexOf(`role="group" aria-label="${label}"`);
    return start === -1 ? "" : html.slice(start, html.indexOf("</div>", start));
  };

  it("shows the sprint chips first and keeps the squads off until a sprint is chosen", () => {
    const html = audience({});
    expect(html).toContain(">Sprint</p>");
    expect(html).toContain(">Ekip</p>");
    expect(html.indexOf('aria-label="Sprint"')).toBeLessThan(html.indexOf('aria-label="Ekip"'));
    const squads = buttonsNamed(group(html, "Ekip"), "·");
    expect(squads).toHaveLength(2);
    for (const chip of squads) expect(chip).toMatch(/ disabled=""/);
    expect(html).toContain("Önce bir sprint seç.");
    expect(buttonsNamed(html, "Devam et")[0]).toMatch(/ disabled=""/);
  });

  it("lists only the chosen sprints' squads, on", () => {
    const html = audience({ sprintIds: [10] });
    const squads = group(html, "Ekip");
    expect(squads).toContain("Marketplace · 1");
    expect(squads).not.toContain("Divizyon Günlüğü · 1");
    for (const chip of buttonsNamed(squads, "·")) expect(chip).not.toMatch(/ disabled=""/);
    expect(html).not.toContain("Önce bir sprint seç.");
    expect(html).toContain("En az bir squad seç.");
  });

  it("keeps an older draft's squads shown but asks for a sprint", () => {
    const html = audience({ squadIds: [1] });
    expect(group(html, "Ekip")).toMatch(/aria-pressed="true"[^>]*disabled=""|disabled=""[^>]*aria-pressed="true"/);
    expect(html).toContain("Önce bir sprint seç.");
  });
});

describe("StandaloneCreateView · 082 step missing above 'Devam et'", () => {
  /** One step's markup (all steps are rendered, the others hidden). */
  function stepOf(html: string, id: string): string {
    const start = html.indexOf(`data-step="${id}"`);
    const next = html.indexOf("data-step=", start + 10);
    return html.slice(start, next === -1 ? undefined : next);
  }
  /** The step's "Devam etmek için:" box, or null. */
  function missingBox(step: string): string | null {
    const start = step.indexOf('data-slot="step-missing"');
    if (start === -1) return null;
    return step.slice(start, step.indexOf("</ul>", start));
  }

  it("lists the İlişki step's missing person in a warning box above the footer", () => {
    const html = renderToStaticMarkup(
      <StandaloneCreateView
        data={DATA}
        initialState={{ ...INITIAL_STANDALONE_STATE, subjects: ["person"], subjectPersonId: null }}
        initialStepIndex={3}
      />,
    );
    const relation = stepOf(html, "relation");
    const box = missingBox(relation);
    expect(box).not.toBeNull();
    expect(box).toContain('data-variant="warning"');
    expect(box).toContain("Devam etmek için:");
    expect(box).toContain("<li>Değerlendirilecek kişiyi seç.</li>");
    // Under the card, above the footer's "Devam et" (still off, its small hint kept).
    const boxAt = relation.indexOf('data-slot="step-missing"');
    expect(boxAt).toBeGreaterThan(relation.indexOf("Değerlendirme ilişkisi"));
    expect(boxAt).toBeLessThan(relation.indexOf(">Devam et</button>"));
    expect(relation).toMatch(/<button[^>]*disabled=""[^>]*>Devam et<\/button>/);
  });

  it("shows a box on each step with something missing, every line listed; none when complete or on Ad ve süre", () => {
    const html = renderToStaticMarkup(<StandaloneCreateView data={DATA} initialState={INITIAL_STANDALONE_STATE} />);
    expect(missingBox(stepOf(html, "form"))).toContain("<li>Form seç.</li>");
    expect(missingBox(stepOf(html, "relation"))).toContain("<li>Değerlendirme ilişkisini seç.</li>");
    // Ad ve süre keeps "Devam et" on and lists its fields after a click (055); Kontrol has its own list.
    expect(missingBox(stepOf(html, "details"))).toBeNull();
    expect(missingBox(stepOf(html, "review"))).toBeNull();

    const done = renderToStaticMarkup(
      <StandaloneCreateView data={DATA} initialState={{ ...INITIAL_STANDALONE_STATE, formIds: ["inventory"] }} />,
    );
    expect(missingBox(stepOf(done, "form"))).toBeNull();
    expect(stepOf(done, "form")).not.toMatch(/<button[^>]*disabled=""[^>]*>Devam et<\/button>/);
  });
});

describe("StandaloneCreateView · 083 Ana envanter for several squads", () => {
  const TWO_SQUADS = buildStandaloneCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    sprintRows: [
      { id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" },
      { id: 10, name: "360° Değerlendirme", startsOn: "2026-12-07", endsOn: "2026-12-18" },
    ],
    sprintSquadIds: { 9: [1, 2], 10: [2] },
    squadRows: [
      { id: 1, name: "Divizyon Günlüğü" },
      { id: 2, name: "Marketplace" },
    ],
    memberRows: [
      { squadId: 1, userId: "a" },
      { squadId: 2, userId: "b" },
    ],
    mentorIds: ["m1"],
    userRows: [
      { id: "a", name: "Ayşe", surname: "Kaya" },
      { id: "b", name: "Bora", surname: "Işık" },
      { id: "m1", name: "Mehmet", surname: "Mentor" },
    ],
    inventoryCount: 53,
    typeCounts: {},
  });
  const inventory = (patch: Partial<StandaloneState>) =>
    renderToStaticMarkup(
      <StandaloneCreateView
        data={TWO_SQUADS}
        initialState={{
          ...INITIAL_STANDALONE_STATE,
          formIds: [INVENTORY_FORM_ID],
          subjects: ["self"],
          name: "Ana envanter · Güz 2026",
          startsOn: "2026-11-24",
          endsOn: "2026-11-26",
          ...patch,
        }}
      />,
    );

  it("saves a draft per sprint × squad from Sprint seç; 'Formu gönder' stays off", () => {
    const html = inventory({ audienceMode: "sprint", sprintIds: [9, 10] });
    const [send, draft] = summaryButtons(html);
    expect(send).toMatch(/ disabled=""/);
    expect(draft).not.toMatch(/ disabled=""/);
    expect(html).toContain("3 ekip için envanter dönemi oluşturulur.");
    expect(html).toContain("dönem sayfasından başlatılır");
    expect(html).not.toContain("Yalnız önizleme. Envanter");
  });

  it("saves the chosen squads from Squad seç", () => {
    const html = inventory({ audienceMode: "squad", sprintIds: [9], squadIds: [1, 2] });
    expect(summaryButtons(html)[1]).not.toMatch(/ disabled=""/);
    expect(html).toContain("2 ekip için envanter dönemi oluşturulur.");
  });

  it("stays a preview for Kişi seç and Mentorlar", () => {
    for (const patch of [{ audienceMode: "person" as const, personIds: ["a"] }, { audienceMode: "mentors" as const }]) {
      const html = inventory(patch);
      for (const button of summaryButtons(html)) expect(button).toMatch(/ disabled=""/);
      expect(html).toContain("Envanter dönemi sprint ya da ekip seçimiyle kaydedilir.");
    }
  });
});
