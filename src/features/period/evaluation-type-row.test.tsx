import { renderToStaticMarkup } from "react-dom/server";
import { Users } from "lucide-react";
import { describe, expect, it } from "vitest";

import { EvaluationTypeList, EvaluationTypeRow } from "./evaluation-type-row";
import { EVALUATION_TYPES } from "./evaluation-types";

describe("EvaluationTypeRow", () => {
  it("is one link with the name, direction, decorative bar and x / y", () => {
    const html = renderToStaticMarkup(
      <EvaluationTypeRow
        icon={Users}
        label="Akran"
        description="Katılımcı ↔ katılımcı"
        completed={3}
        assigned={8}
        href="/donemler/sprint/7?tur=teammate"
      />,
    );
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/donemler/sprint/7?tur=teammate"');
    expect(html).toContain("Akran");
    expect(html).toContain("Katılımcı ↔ katılımcı");
    expect(html).toContain("3 / 8");
    expect(html).toContain("tamamlandı");
    expect(html).toContain("focus-visible:outline");
    expect(html).toContain("width:38%");
    expect(html).not.toContain('role="progressbar"');
  });

  it("shows an empty bar when nothing is assigned", () => {
    const html = renderToStaticMarkup(
      <EvaluationTypeRow icon={Users} label="Öz" description="" completed={0} assigned={0} href="/x" />,
    );
    expect(html).toContain("width:0%");
  });
});

describe("EvaluationTypeList", () => {
  it("renders one row per type with its own link", () => {
    const html = renderToStaticMarkup(
      <EvaluationTypeList
        rows={[
          { key: "self", label: "Öz", description: "Katılımcı → kendisi", assigned: 2, completed: 1, percent: 50 },
          { key: "mentor", label: "Mentor", description: "Mentor ↔ katılımcı", assigned: 1, completed: 1, percent: 100 },
        ]}
        hrefFor={(key) => `/t/${key}`}
      />,
    );
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toContain('href="/t/self"');
    expect(html).toContain('href="/t/mentor"');
  });
});

describe("type colours (032 EK 2)", () => {
  const tokens = {
    progress_survey: "--type-violet",
    self: "--chart-self",
    teammate: "--chart-peer",
    lead: "--type-lead",
    technical: "--type-technical",
    mentor: "--chart-mentor",
  } as const;

  it("colours each type's icon tile with its own token, the bar only for evaluator relations, never the text", () => {
    const html = renderToStaticMarkup(
      <EvaluationTypeList
        rows={EVALUATION_TYPES.map((type) => ({
          key: type.key,
          label: type.label,
          description: type.description,
          assigned: 2,
          completed: 1,
          percent: 50,
        }))}
        hrefFor={(key) => `/t/${key}`}
      />,
    );
    const items = html.split("<li").slice(1);
    expect(items).toHaveLength(EVALUATION_TYPES.length);
    EVALUATION_TYPES.forEach((type, index) => {
      const token = tokens[type.key];
      expect(items[index]).toContain(`bg-[color-mix(in_srgb,var(${token})_16%,transparent)]`);
      expect(items[index]).toContain(`text-[var(${token})]`);
      // The tile uses the token twice (background and icon); the bar too for the evaluator relations (RATER_COLORS).
      const isRelation = token.startsWith("--chart-");
      expect(items[index].split(`var(${token})`)).toHaveLength(isRelation ? 4 : 3);
    });
  });

  it("keeps a neutral tile when no colour is given", () => {
    const html = renderToStaticMarkup(
      <EvaluationTypeRow icon={Users} label="Akran" description="" completed={0} assigned={1} href="/x" />,
    );
    expect(html).not.toContain("--type-");
    expect(html).toContain("bg-[var(--bg-page)]");
  });
});
