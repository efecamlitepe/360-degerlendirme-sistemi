import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  buildStandaloneCreateData,
  INITIAL_STANDALONE_STATE,
  type StandaloneState,
} from "./standalone-create";
import { StandaloneRelationCard } from "./standalone-relation-card";

const DATA = buildStandaloneCreateData({
  iteration: { id: 8, name: "Güz 2026 Dönemi" },
  sprintRows: [{ id: 9, name: "Sprint 1", startsOn: "2026-11-23", endsOn: "2026-12-04" }],
  sprintSquadIds: { 9: [1] },
  squadRows: [{ id: 1, name: "Alfa" }],
  memberRows: ["a1", "a2", "a3", "a4", "a5", "a6"].map((userId) => ({ squadId: 1, userId })),
  mentorIds: [],
  userRows: [
    { id: "a1", name: "Ada", surname: "Kaya" },
    { id: "a2", name: "Bora", surname: "Işık" },
    { id: "a3", name: "Cem", surname: "Ak" },
    { id: "a4", name: "Deniz", surname: "Er" },
    { id: "a5", name: "Ece", surname: "Su" },
    { id: "a6", name: "Filiz", surname: "Tan" },
  ],
  inventoryCount: 0,
  typeCounts: {},
});

function render(patch: Partial<StandaloneState>): string {
  const state = { ...INITIAL_STANDALONE_STATE, audienceMode: "squad" as const, sprintIds: [9], squadIds: [1], ...patch };
  return renderToStaticMarkup(<StandaloneRelationCard data={DATA} state={state} onChange={() => {}} />);
}

/** Text of the HTML with tags turned into spaces (entities decoded for the quote). */
function text(html: string): string {
  return html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
}

/** The relation check boxes that are checked, in order. */
function checkedValues(html: string): string[] {
  return (html.match(/<input type="checkbox"[^>]*>/g) ?? [])
    .filter((input) => input.includes('checked=""'))
    .map((input) => /value="([^"]+)"/.exec(input)?.[1] ?? "");
}

describe("StandaloneRelationCard", () => {
  it("shows the heading, the question and the four options as check boxes in a group (077)", () => {
    const html = render({});
    expect(html).toMatch(/<h2[^>]*>Değerlendirme ilişkisi<\/h2>/);
    expect(html).toContain("Kim kimi değerlendirecek?");
    expect(html).toMatch(/role="group" aria-labelledby="[^"]+" aria-describedby="[^"]+"/);
    expect(html).not.toContain('role="radiogroup"');
    expect(html).not.toContain('type="radio"');
    expect(html.match(/<input type="checkbox"/g)).toHaveLength(4);
    const body = text(html);
    for (const [title, description] of [
      ["Öz değerlendirme", "Herkes kendini değerlendirir"],
      ["Akran değerlendirmesi", "Aynı ekipten en fazla 4 kişi"],
      ["Belirli bir kişi", "Seçtiğin kişi hakkında yanıt toplanır"],
      ["Program ya da etkinlik", "Bir kişi değil, deneyim değerlendirilir"],
    ]) {
      expect(body).toContain(`${title} ${description}`);
    }
    expect(html).not.toContain("Değerlendirme konusu");
  });

  it("has a polite live preview that waits for a choice", () => {
    const html = render({});
    expect(html).toMatch(/data-slot="relation-preview"[^>]*aria-live="polite"/);
    expect(text(html)).toContain("Önizleme");
    expect(text(html)).toContain("Bir ilişki seçince kimin kimi değerlendireceği burada görünür.");
    expect(checkedValues(html)).toEqual([]);
  });

  it("checks the chosen options, several at once, with a square tick box", () => {
    expect(checkedValues(render({ subjects: ["self"] }))).toEqual(["self"]);
    expect(checkedValues(render({ subjects: ["program"] }))).toEqual(["program"]);
    expect(render({ subjects: ["each_other"] }).match(/data-checked="true"/g)).toHaveLength(1);
    const many = render({ subjects: ["self", "each_other", "program"] });
    expect(checkedValues(many)).toEqual(["self", "each_other", "program"]);
    expect(many.match(/data-checked="true"/g)).toHaveLength(3);
    expect(many).not.toContain("rounded-full border-2");
    expect(many.match(/lucide-check\b/g)).toHaveLength(3);
  });

  it("previews every chosen relation in its own titled block and the total under them (077)", () => {
    const html = render({ subjects: ["self", "each_other"] });
    const blocks = html.match(/data-slot="relation-preview-block"/g);
    expect(blocks).toHaveLength(2);
    expect(html).toMatch(/aria-label="Öz değerlendirme"[^>]*>\s*<h3[^>]*>Öz değerlendirme<\/h3>/);
    expect(html).toMatch(/aria-label="Akran değerlendirmesi"[^>]*>\s*<h3[^>]*>Akran değerlendirmesi<\/h3>/);
    const body = text(html);
    expect(body.indexOf("Ada Kaya kendini değerlendirir.")).toBeLessThan(body.indexOf("ekibinden"));
    expect(body).toContain("6 görev");
    expect(body).toContain("24 görev");
    expect(body).toMatch(/Toplam 30 görev\s*$/);
    expect(html).toMatch(/data-slot="relation-total"[^>]*>Toplam 30 görev</);
    expect(render({})).not.toContain("Toplam");
  });

  it("keeps the person select while 'Belirli bir kişi' is one of several", () => {
    const html = render({ subjects: ["self", "person"], subjectPersonId: "a2" });
    expect(html).toContain("Değerlendirilecek kişi");
    expect(text(html)).toContain("Toplam 11 görev");
  });

  it("peer: diagram, sentence and tags", () => {
    const body = text(render({ subjects: ["each_other"] }));
    expect(body).toContain("Ada Kaya , ekibinden 4 kişiyi değerlendirir. Onu da 4 kişi değerlendirir.");
    expect(body).toContain("4 ekip arkadaşı");
    expect(body).toContain("24 görev");
    expect(body).toContain("Anonim");
    // PO, 22 Ara: no 3-person threshold tag for peers any more.
    expect(body).not.toContain("eşiği");
  });

  it("self: not anonymous", () => {
    const body = text(render({ subjects: ["self"] }));
    expect(body).toContain("Ada Kaya kendini değerlendirir.");
    expect(body).toContain("6 görev");
    expect(body).toContain("Anonim değil");
  });

  it("person: shows the person select and the chosen person", () => {
    const html = render({ subjects: ["person"], subjectPersonId: "a2" });
    expect(html).toContain("Değerlendirilecek kişi");
    expect(text(html)).toContain("5 kişi , Bora Işık hakkında yanıt verir.");
    expect(text(html)).toContain("5 görev");
    expect(text(html)).not.toContain("Anonim");
    expect(render({ subjects: ["self"] })).not.toContain("Değerlendirilecek kişi");
  });

  it("program: no anonymity tag, general sentence when nobody fills in", () => {
    const html = render({ subjects: ["program"], squadIds: [] });
    expect(text(html)).toContain("Seçilen kişiler programı ya da etkinliği değerlendirir.");
    expect(text(html)).toContain("0 görev");
    expect(text(html)).not.toContain("Anonim");
  });
});
