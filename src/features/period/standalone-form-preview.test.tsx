import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  clipOpenText,
  CompactPreviewView,
  InteractiveCompactPreview,
  NoCompactPreview,
  openCounterLabel,
  StandaloneFormPreview,
  type CompactPreviewViewProps,
} from "./standalone-form-preview";

const CATEGORIES = [
  {
    name: "İletişim",
    questions: [
      { id: "q1", body: "Fikirlerini açıkça ifade eder.", kind: "scale" as const },
      { id: "q2", body: "Geri bildirimi dinler.", kind: "scale" as const },
    ],
  },
  { name: "Sorumluluk", questions: [{ id: "q3", body: "İşini zamanında bitirir.", kind: "scale" as const }] },
];

function props(overrides: Partial<CompactPreviewViewProps> = {}): CompactPreviewViewProps {
  return {
    baseId: "p",
    label: "Öz değerlendirme",
    categories: CATEGORIES,
    active: 0,
    answers: {},
    collapsed: [],
    onTab: vi.fn(),
    onAnswer: vi.fn(),
    onToggle: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}

const render = (overrides?: Partial<CompactPreviewViewProps>) =>
  renderToStaticMarkup(<CompactPreviewView {...props(overrides)} />);

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** The elements of the view, our own row components expanded (they use no hooks). */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  if (typeof node.type === "function" && ["QuestionRow", "ChoiceRow", "OpenRow", "RowHeading"].includes(node.type.name)) {
    return elements((node.type as (p: AnyProps) => ReactNode)(node.props));
  }
  return [node, ...elements(node.props.children)];
}

const tree = (p: CompactPreviewViewProps) => elements(CompactPreviewView(p));

describe("CompactPreviewView", () => {
  it("shows category tabs with their real counts, the chosen one with an accent count", () => {
    const html = render();
    expect(html).toMatch(/role="tablist"[^>]*aria-label="Soru kategorileri"/);
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>İletişim<span[^>]*bg-\[var\(--accent-default\)\][^>]*>2<\/span>/);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="false"[^>]*>Sorumluluk<span[^>]*bg-\[var\(--bg-muted\)\][^>]*>1<\/span>/);
    expect(html).toMatch(/role="tabpanel"[^>]*aria-labelledby="p-tab-0"/);
  });

  it("lists the chosen category's questions with 1–5 and Değerlendiremiyorum, and a 0 / N counter", () => {
    const html = render();
    expect(html).toContain("Fikirlerini açıkça ifade eder.");
    expect(html).toContain("Geri bildirimi dinler.");
    expect(html).not.toContain("İşini zamanında bitirir.");
    expect(html).toMatch(/aria-expanded="true"[^>]*>.*lucide-chevron-down.*<span[^>]*>İletişim<\/span>/);
    expect(html).toMatch(/data-slot="answered-count"[^>]*>0 \/ 2</);
    expect(html.match(/role="radiogroup"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="1. soru: Fikirlerini açıkça ifade eder."');
    expect(html.match(/role="radio"/g)).toHaveLength(12);
    for (const score of [1, 2, 3, 4, 5]) expect(html).toContain(`aria-label="${score} puan"`);
    expect(html).toContain(">Değerlendiremiyorum</button>");
    // 070: the long label wraps to its own line on a narrow screen instead of squeezing the text.
    expect(html).toMatch(/role="radiogroup"[^>]*class="[^"]*flex-wrap[^"]*sm:max-w-\[60%\]/);
    expect(html).toMatch(/class="[^"]*whitespace-nowrap[^"]*"[^>]*>Değerlendiremiyorum<\/button>/);
    // Small boxes, a 44px clickable area; tokens only.
    expect(html).toContain("after:h-11");
    expect(html).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("has the legend, 'Önizlemeyi bitir' and none of the wizard's full form parts", () => {
    const html = render();
    expect(html).toContain("Hiç katılmıyorum");
    expect(html).toContain("Kararsızım");
    expect(html).toContain("Tamamen katılıyorum");
    expect(html).toMatch(/lucide-check.*Önizlemeyi bitir<\/button>/);
    for (const text of ["anonim", "Gönder", "Seed", "Bilmiyorum", "Katılıyorum<"]) expect(html).not.toContain(text);
  });

  it("shows another category's questions when another tab is chosen", () => {
    const html = render({ active: 1 });
    expect(html).toContain("İşini zamanında bitirir.");
    expect(html).not.toContain("Fikirlerini açıkça ifade eder.");
    expect(html).toMatch(/data-slot="answered-count"[^>]*>0 \/ 1</);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Sorumluluk/);
  });

  it("marks the clicked answers and counts them", () => {
    const html = render({ answers: { q1: 4, q2: "unknown" } });
    expect(html).toMatch(/data-slot="answered-count"[^>]*>2 \/ 2</);
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="4 puan"/);
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="Değerlendiremiyorum"/);
    expect(html.match(/aria-checked="true"/g)).toHaveLength(2);
  });

  it("hides the questions of a collapsed category", () => {
    const html = render({ collapsed: ["İletişim"] });
    expect(html).toMatch(/aria-expanded="false"/);
    expect(html).not.toContain("Fikirlerini açıkça ifade eder.");
    expect(html).toContain("-rotate-90");
    expect(html).toMatch(/data-slot="answered-count"[^>]*>0 \/ 2</);
  });

  it("reports tab, answer, collapse and finish clicks", () => {
    const p = props();
    const all = tree(p);
    const tab = all.find((el) => el.props.role === "tab" && el.props.id === "p-tab-1");
    (tab?.props.onClick as () => void)();
    expect(p.onTab).toHaveBeenCalledWith(1);

    const three = all.find((el) => el.props.role === "radio" && el.props["aria-label"] === "3 puan");
    (three?.props.onClick as () => void)();
    expect(p.onAnswer).toHaveBeenCalledWith("q1", 3);
    const unknown = all.filter((el) => el.props.role === "radio" && el.props["aria-label"] === "Değerlendiremiyorum")[1];
    (unknown?.props.onClick as () => void)();
    expect(p.onAnswer).toHaveBeenCalledWith("q2", "unknown");

    const toggle = all.find((el) => el.props["aria-expanded"] !== undefined);
    (toggle?.props.onClick as () => void)();
    expect(p.onToggle).toHaveBeenCalledWith("İletişim");

    const finish = all.find((el) => el.props.onClick === p.onClose);
    expect(finish).toBeDefined();
    (finish?.props.onClick as () => void)();
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it("chooses the next tab and answer with the arrow keys", () => {
    const p = props();
    const all = tree(p);
    const event = (key: string) => ({ key, preventDefault: vi.fn(), currentTarget: { parentElement: null } });
    const tab = all.find((el) => el.props.id === "p-tab-1");
    (tab?.props.onKeyDown as (e: unknown) => void)(event("ArrowRight"));
    expect(p.onTab).toHaveBeenCalledWith(0);
    const five = all.find((el) => el.props["aria-label"] === "5 puan");
    (five?.props.onKeyDown as (e: unknown) => void)(event("ArrowRight"));
    expect(p.onAnswer).toHaveBeenCalledWith("q1", "unknown");
  });
});

describe("StandaloneFormPreview", () => {
  it("loads the questions on open (nothing yet on the server render)", () => {
    const load = vi.fn(() => new Promise<never>(() => {}));
    const html = renderToStaticMarkup(
      <StandaloneFormPreview
        typeKey="self"
        questionIds={["7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"]}
        label="Öz değerlendirme"
        load={load}
        onClose={() => {}}
      />,
    );
    expect(html).toContain("Önizleme yükleniyor…");
  });

  it("starts on the first tab, nothing answered", () => {
    const html = renderToStaticMarkup(
      <InteractiveCompactPreview label="Öz değerlendirme" categories={CATEGORIES} onClose={() => {}} />,
    );
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>İletişim/);
    expect(html).not.toContain('aria-checked="true"');
  });

  it("keeps the 054 text for a form without a compact preview", () => {
    const html = renderToStaticMarkup(<NoCompactPreview label="Ana Envanter" onClose={() => {}} />);
    expect(html).toContain("Ana Envanter: Bu form için önizleme yok.");
    expect(html).toContain("Geri dön");
  });
});

describe("multiple choice rows (060)", () => {
  const CHOICE = {
    name: "İletişim",
    questions: [
      { id: "s1", body: "Toplantılara hazırlıklı gelir.", kind: "scale" as const },
      {
        id: "c1",
        body: "Ekip içinde fikirlerini açıkça paylaşır.",
        kind: "choice" as const,
        options: [
          { id: "o1", label: "Her zaman" },
          { id: "o2", label: "Çoğu zaman" },
          { id: "o3", label: "Bazen" },
          { id: "o4", label: "Nadiren" },
        ],
      },
    ],
  };
  const renderChoice = (overrides?: Partial<CompactPreviewViewProps>) =>
    renderToStaticMarkup(<CompactPreviewView {...props({ categories: [CHOICE], ...overrides })} />);
  const choiceRow = (html: string) => html.slice(html.indexOf('data-slot="choice-question"'));

  it("shows the number, the text, a 'Çoktan seçmeli' label and the real options as A–D in two columns", () => {
    const html = renderChoice();
    const row = choiceRow(html);
    expect(row).toMatch(/<span[^>]*>2<\/span><span[^>]*>Ekip içinde fikirlerini açıkça paylaşır.<\/span><span[^>]*>Çoktan seçmeli<\/span>/);
    expect(row).toMatch(/role="radiogroup" aria-label="2. soru: Ekip içinde fikirlerini açıkça paylaşır."[^>]*class="[^"]*grid-cols-1[^"]*sm:grid-cols-2/);
    const letters = [...row.matchAll(/aria-hidden="true"[^>]*>([A-Z])<\/span><span[^>]*>([^<]+)<\/span>/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(letters).toEqual(["A Her zaman", "B Çoğu zaman", "C Bazen", "D Nadiren"]);
    for (const name of ["A: Her zaman", "B: Çoğu zaman", "C: Bazen", "D: Nadiren"]) expect(row).toContain(`aria-label="${name}"`);
    expect(row).toContain("min-h-11");
    expect(row).not.toContain("Değerlendiremiyorum");
    // The scale question keeps its 1–5 and Değerlendiremiyorum row; the sum counts both.
    expect(html.match(/aria-label="\d puan"/g)).toHaveLength(5);
    expect(html).toMatch(/data-slot="answered-count"[^>]*>0 \/ 2</);
    expect(html).toMatch(/data-slot="tab-count"[^>]*>2</);
    expect(html).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("marks one chosen option and counts it", () => {
    const html = renderChoice({ answers: { c1: { optionId: "o3" } } });
    const row = choiceRow(html);
    expect(row.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(row).toMatch(/aria-checked="true"[^>]*aria-label="C: Bazen"/);
    expect(html).toMatch(/data-slot="answered-count"[^>]*>1 \/ 2</);
  });

  it("reports the clicked option and moves with the arrow keys", () => {
    const p = props({ categories: [CHOICE] });
    const all = tree(p);
    const b = all.find((el) => el.props["aria-label"] === "B: Çoğu zaman");
    (b?.props.onClick as () => void)();
    expect(p.onAnswer).toHaveBeenCalledWith("c1", { optionId: "o2" });
    const d = all.find((el) => el.props["aria-label"] === "D: Nadiren");
    (d?.props.onKeyDown as (e: unknown) => void)({ key: "ArrowRight", preventDefault: vi.fn(), currentTarget: { parentElement: null } });
    expect(p.onAnswer).toHaveBeenCalledWith("c1", { optionId: "o1" });
  });

  it("leaves out the 1–5 legend when the form has no scale question", () => {
    const only = { name: "İletişim", questions: [CHOICE.questions[1]!] };
    const html = renderToStaticMarkup(<CompactPreviewView {...props({ categories: [only] })} />);
    expect(html).not.toContain("Hiç katılmıyorum");
    expect(html).toContain("Önizlemeyi bitir");
  });
});

describe("true/false and open ended rows (062)", () => {
  const MIXED = {
    name: "İletişim",
    questions: [
      { id: "s1", body: "Toplantılara hazırlıklı gelir.", kind: "scale" as const },
      {
        id: "tf",
        body: "Sprint hedeflerini biliyor.",
        kind: "true_false" as const,
        options: [
          { id: "t", label: "Doğru" },
          { id: "f", label: "Yanlış" },
        ],
      },
      { id: "o1", body: "Ekibe ne önerirsin?", kind: "open" as const },
    ],
  };
  const renderMixed = (overrides?: Partial<CompactPreviewViewProps>) =>
    renderToStaticMarkup(<CompactPreviewView {...props({ categories: [MIXED], ...overrides })} />);
  const tfRow = (html: string) => html.slice(html.indexOf('data-slot="choice-question"'), html.indexOf('data-slot="open-question"'));
  const openRow = (html: string) => html.slice(html.indexOf('data-slot="open-question"'));

  it("shows a true/false row like multiple choice: label, A/B options in two columns", () => {
    const row = tfRow(renderMixed());
    expect(row).toMatch(/<span[^>]*>2<\/span><span[^>]*>Sprint hedeflerini biliyor.<\/span><span[^>]*>Doğru \/ Yanlış<\/span>/);
    expect(row).toMatch(/role="radiogroup" aria-label="2. soru: Sprint hedeflerini biliyor."[^>]*class="[^"]*sm:grid-cols-2/);
    expect(row).toContain('aria-label="A: Doğru"');
    expect(row).toContain('aria-label="B: Yanlış"');
    expect(row.match(/role="radio"/g)).toHaveLength(2);
    expect(row).toContain("min-h-11");
    expect(row).not.toContain("Değerlendiremiyorum");
  });

  it("marks one true/false answer and reports clicks", () => {
    const html = renderMixed({ answers: { tf: { optionId: "f" } } });
    expect(tfRow(html).match(/aria-checked="true"/g)).toHaveLength(1);
    expect(tfRow(html)).toMatch(/aria-checked="true"[^>]*aria-label="B: Yanlış"/);
    expect(html).toMatch(/data-slot="answered-count"[^>]*>1 \/ 3</);

    const p = props({ categories: [MIXED] });
    const a = tree(p).find((el) => el.props["aria-label"] === "A: Doğru");
    (a?.props.onClick as () => void)();
    expect(p.onAnswer).toHaveBeenCalledWith("tf", { optionId: "t" });
  });

  it("shows an open ended row: label and a short text box, empty at first", () => {
    const row = openRow(renderMixed());
    expect(row).toMatch(/<span[^>]*>3<\/span><span[^>]*>Ekibe ne önerirsin\?<\/span><span[^>]*>Açık uçlu<\/span>/);
    expect(row).toMatch(/<textarea[^>]*rows="3"/);
    expect(row).toContain('aria-label="3. soru: Ekibe ne önerirsin?"');
    expect(row).toContain('placeholder="Yanıtını yaz"');
    expect(row).toMatch(/<textarea[^>]*><\/textarea>/);
    expect(row).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("keeps the typed text, counts it and reports typing", () => {
    const html = renderMixed({ answers: { o1: { text: "Daha sık demo" } } });
    expect(openRow(html)).toContain(">Daha sık demo</textarea>");
    expect(html).toMatch(/data-slot="answered-count"[^>]*>1 \/ 3</);
    expect(renderMixed({ answers: { o1: { text: "  " } } })).toMatch(/data-slot="answered-count"[^>]*>0 \/ 3</);

    const p = props({ categories: [MIXED] });
    const box = tree(p).find((el) => el.type === "textarea");
    (box?.props.onChange as (e: unknown) => void)({ target: { value: "Yeni" } });
    expect(p.onAnswer).toHaveBeenCalledWith("o1", { text: "Yeni" });
  });

  it("counts every type in the tab and keeps the scale row and legend", () => {
    const html = renderMixed();
    expect(html).toMatch(/data-slot="tab-count"[^>]*>3</);
    expect(html).toMatch(/data-slot="answered-count"[^>]*>0 \/ 3</);
    expect(html.match(/aria-label="\d puan"/g)).toHaveLength(5);
    expect(html).toContain("Hiç katılmıyorum");
  });
});

describe("open ended counter (065)", () => {
  const OPEN = { name: "Öneriler", questions: [{ id: "o1", body: "Ekibe ne önerirsin?", kind: "open" as const }] };
  const renderOpen = (overrides?: Partial<CompactPreviewViewProps>) =>
    renderToStaticMarkup(<CompactPreviewView {...props({ categories: [OPEN], ...overrides })} />);

  it("starts at 0 / 600, under the box on the right, linked to the box and read politely", () => {
    const html = renderOpen();
    expect(html).toMatch(/<p id="p-count-o1" data-slot="open-counter" aria-live="polite" class="[^"]*text-right[^"]*text-\[var\(--text-secondary\)\][^"]*">0 \/ 600<\/p>/);
    expect(html).toMatch(/<textarea[^>]*maxLength="600"[^>]*aria-describedby="p-count-o1"/);
  });

  it("goes up as text is typed (counted like the server)", () => {
    expect(renderOpen({ answers: { o1: { text: "Daha sık demo" } } })).toContain(">13 / 600</p>");
    expect(openCounterLabel("")).toBe("0 / 600");
    expect(openCounterLabel("çğ😀")).toBe("3 / 600");
  });

  it("takes no more than 600 characters", () => {
    expect(clipOpenText("a".repeat(600))).toHaveLength(600);
    expect(clipOpenText("a".repeat(601))).toBe("a".repeat(600));
    expect(clipOpenText("😀".repeat(601))).toBe("😀".repeat(600));
    const p = props({ categories: [OPEN] });
    const box = tree(p).find((el) => el.type === "textarea");
    expect(box?.props.maxLength).toBe(600);
    (box?.props.onChange as (e: unknown) => void)({ target: { value: "b".repeat(700) } });
    expect(p.onAnswer).toHaveBeenCalledWith("o1", { text: "b".repeat(600) });
    expect(renderOpen({ answers: { o1: { text: "b".repeat(600) } } })).toContain(">600 / 600</p>");
  });
});
