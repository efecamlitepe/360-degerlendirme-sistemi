import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { EVALUATION_TYPES } from "./evaluation-types";
import type { SprintWizardSprint } from "./sprint-wizard-assignments";
import {
  SprintWizardAssignmentsStep,
  type SprintWizardAssignmentsStepProps,
} from "./sprint-wizard-assignments-step";

// Text between tags (collected, not stripped: no sanitizer-like replace; CodeQL
// js/incomplete-multi-character-sanitization). Same result for markup that starts and ends with a tag.
function textOf(markup: string): string {
  return Array.from(markup.matchAll(/>([^<]*)</g), (match) => match[1]).join("");
}

const ALL_TYPES = EVALUATION_TYPES.map((type) => type.key);

const SPRINTS: SprintWizardSprint[] = [
  { id: 9, name: "Divizyon Günlüğü", participantCount: 13, leadCount: 2, mentorCount: 2 },
  { id: 10, name: "360° Değerlendirme", participantCount: 10, leadCount: 1, mentorCount: 1 },
];

function props(overrides: Partial<SprintWizardAssignmentsStepProps> = {}): SprintWizardAssignmentsStepProps {
  return {
    sprints: SPRINTS,
    types: ALL_TYPES,
    peerCount: 4,
    peerCountText: "4",
    onPeerCountTextChange: () => {},
    ...overrides,
  };
}

const render = (overrides?: Partial<SprintWizardAssignmentsStepProps>) =>
  renderToStaticMarkup(<SprintWizardAssignmentsStep {...props(overrides)} />);

// The step has no hooks, so its element tree can be walked to reach the peer count field.
type InputProps = { id?: string; onChange?: (event: { target: { value: string } }) => void; children?: ReactNode };
function findPeerInput(node: ReactNode): ReactElement<InputProps> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findPeerInput(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<InputProps>(node)) return null;
  if (node.props.id === "sprint-wizard-peer-count") return node;
  return findPeerInput(node.props.children);
}

describe("SprintWizardAssignmentsStep", () => {
  it("shows the title, description and one rule row per type", () => {
    const html = render();
    expect(html).toMatch(/<h2[^>]*>Atamalar<\/h2>/);
    expect(html).toContain("Atamalar ekip üyeliğinden oluşur. Kişi bazında değişikliği taslakta yaparsın.");
    expect(html.match(/data-slot="assignment-rule"/g)).toHaveLength(6);
    expect(html.match(/Her katılımcı bir kez/g)).toHaveLength(2);
    expect(html).toContain("Kişi başına ekip arkadaşı");
    expect(html).toContain("Tech Lead ile ekip üyeleri, iki yönlü");
    expect(html).toContain("Teknik liderlik ile herkes, iki yönlü");
    expect(html).toContain("Sprint mentoru ile herkes, iki yönlü");
    // No Back / Continue row: the wizard renders it.
    expect(html).not.toContain("Devam et");
  });

  // Efe (21 Ara): the count is typed freely (1..20) instead of the 2 | 3 | 4 segment.
  it("shows a number field with the typed count instead of the segment", () => {
    const html = render({ peerCount: 7, peerCountText: "7" });
    const input = html.match(/<input[^>]*id="sprint-wizard-peer-count"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('type="number"');
    expect(input).toContain('min="1"');
    expect(input).toContain('max="20"');
    expect(input).toContain('value="7"');
    expect(input).toContain('aria-label="Kişi başına ekip arkadaşı sayısı"');
    expect(input).not.toContain('aria-invalid="true"');
    expect(html).not.toContain('role="group"');
  });

  it("passes the typed text to onPeerCountTextChange", () => {
    const onPeerCountTextChange = vi.fn();
    const input = findPeerInput(SprintWizardAssignmentsStep(props({ onPeerCountTextChange })));
    input?.props.onChange?.({ target: { value: "12" } });
    expect(onPeerCountTextChange).toHaveBeenCalledWith("12");
  });

  it("shows the field error above 20 (the database limit), linked to the field", () => {
    const html = render({ peerCountText: "21" });
    expect(html).toContain("Akran sayısı en fazla 20 olabilir.");
    expect(html).toMatch(/<input[^>]*aria-invalid="true"[^>]*>/);
    expect(html).toContain('aria-describedby="sprint-wizard-peer-count-error"');
    expect(html).not.toContain('data-slot="peer-count-warning"');
  });

  it("warns, naming the squad, when the count is larger than a squad allows (no blocker)", () => {
    const html = render({ peerCount: 12, peerCountText: "12" });
    // Divizyon Günlüğü has 13 people (12 peers fit); 360° has 10.
    expect(textOf(html)).toContain(
      "360° Değerlendirme ekibinde 10 kişi var; kişi başına 12 ekip arkadaşı sağlanamaz. Bu ekipte herkes herkesi değerlendirir.",
    );
    expect(html).toContain('data-slot="peer-count-warning"');
  });

  it("lists every squad that does not fit when several do not", () => {
    const html = render({ peerCount: 15, peerCountText: "15" });
    expect(textOf(html).replaceAll("&#x27;", "'")).toContain(
      "Kişi başına 15 ekip arkadaşı şu ekiplerde ekip büyüklüğünü aşıyor: Divizyon Günlüğü (13 kişi), 360° Değerlendirme (10 kişi). Bu ekiplerde herkes herkesi değerlendirir.",
    );
  });

  it("does not warn when every squad fits", () => {
    expect(render({ peerCount: 9, peerCountText: "9" })).not.toContain("peer-count-warning");
  });

  it("shows the summary table: one row per sprint, selected type columns, total", () => {
    const html = render({ types: ["self", "teammate", "mentor"], peerCount: 2 });
    const headers = (html.match(/<th[^>]*scope="col"[^>]*>[^<]*<\/th>/g) ?? []).map((cell) =>
      textOf(cell),
    );
    expect(headers).toEqual(["Sprint", "Öz", "Akran", "Mentor", "Toplam"]);

    const rows = (html.match(/<tbody[^>]*>.*<\/tbody>/)?.[0].match(/<tr[^>]*>.*?<\/tr>/g) ?? []).map((row) =>
      (row.match(/<t[hd][^>]*>[^<]*<\/t[hd]>/g) ?? []).map((cell) => textOf(cell)),
    );
    // Divizyon Günlüğü: 13 + 13×2 + 2×13×2 = 91; 360°: 10 + 10×2 + 2×10×1 = 50.
    expect(rows).toEqual([
      ["Divizyon Günlüğü", "13", "26", "52", "91"],
      ["360° Değerlendirme", "10", "20", "20", "50"],
    ]);
    expect(html).toMatch(/<th[^>]*font-semibold[^>]*scope="row"[^>]*>Divizyon Günlüğü<\/th>/);
  });

  it("shows only the selected types, without the peer field or warning when peer is off", () => {
    const html = render({ types: ["lead"], peerCount: 15, peerCountText: "15" });
    expect(html.match(/data-slot="assignment-rule"/g)).toHaveLength(1);
    expect(html).not.toContain("<input");
    expect(html).not.toContain("peer-count-warning");
  });

  it("shows no rows or table without types", () => {
    const html = render({ types: [] });
    expect(html).not.toContain("assignment-rule");
    expect(html).not.toContain("<table");
  });
});
