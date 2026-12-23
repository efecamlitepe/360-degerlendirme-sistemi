import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const address = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address.query),
  usePathname: () => "/donemler/sprint/3",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("./actions", () => ({}));

import type { PeriodListItem } from "./load-period-list";
import { SprintPageView } from "./sprint-page-view";
import { buildSprintSections } from "./sprint-sections";

/** Visible text of the rendered markup: tags are dropped until none is left (one pass could leave a tag behind). */
function textOf(html: string): string {
  let text = html.replace(/<!-- -->/g, "");
  let previous;
  do {
    previous = text;
    text = text.replace(/<[^>]*>/g, "");
  } while (text !== previous);
  return text;
}

function item(overrides: Partial<PeriodListItem>): PeriodListItem {
  return {
    id: "p",
    sprintId: 3,
    sprintName: "Sprint 3",
    teamName: "Squad",
    teamId: 1,
    startsAt: "2026-12-21T06:00:00Z",
    endsAt: "2026-12-25T20:59:00Z",
    originalEndsAt: "2026-12-25T20:59:00Z",
    source: "system",
    status: "active",
    ...overrides,
  };
}

const periods = [
  item({ id: "s3-gunluk", teamId: 1, teamName: "Divizyon Günlüğü" }),
  item({ id: "s3-360", teamId: 2, teamName: "360° Değerlendirme" }),
  item({ id: "s3-market", teamId: 3, teamName: "Marketplace" }),
  item({ id: "s3-pi", teamId: 4, teamName: "Program İzleme", status: "draft" }),
];
const participation = Object.fromEntries(
  periods.map((period, index) => [
    period.id,
    { assigned: 10, completed: 5, participantIds: Array.from({ length: 11 + index }, (_, n) => `${period.id}-${n}`) },
  ]),
);

function render(canManage = true) {
  return renderToStaticMarkup(
    <SprintPageView
      sprint={{ id: 3, name: "Sprint 3" }}
      iteration={{ id: 7, name: "Güz 2026 Dönemi" }}
      sections={buildSprintSections(periods, 3, participation)}
      canManage={canManage}
    />,
  );
}

describe("SprintPageView", () => {
  it("shows the back link and the sprint heading, without the program period / dates / scope / status line (Efe 23 Ara)", () => {
    const html = render();
    expect(html).toMatch(/href="\/donemler\?donem=7"[^>]*>.*Değerlendirme dönemleri<\/a>/);
    expect(html).toContain("<h1>Sprint 3</h1>");
    expect(html).not.toContain("Güz 2026 Dönemi ·");
    expect(html).not.toContain("squad · ");
    expect(html).not.toContain(" kişi");
    expect(html).not.toMatch(/rounded-full[^"]*">Açık</);
  });

  it("shows the four squad cards with Sprinti yönet", () => {
    const html = render();
    expect([...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((match) => match[1])).toEqual([
      "Ekip 1 · Divizyon Günlüğü",
      "Ekip 2 · 360° Değerlendirme",
      "Ekip 3 · Marketplace",
      "Ekip 4 · Program İzleme",
    ]);
    expect(html.match(/>Sprinti yönet<\/a>/g)).toHaveLength(4);
    expect(html).toContain('href="/donemler/s3-gunluk"');
  });

  it("hides Sprinti yönet without the permission", () => {
    expect(render(false)).not.toContain("Sprinti yönet");
  });
});

describe("SprintPageView with inventories", () => {
  const withInventory = [
    ...periods,
    item({ id: "inv-gunluk", teamId: 1, teamName: "Divizyon Günlüğü", source: "baseline_inventory" }),
    item({ id: "inv-360", teamId: 2, teamName: "360° Değerlendirme", source: "baseline_inventory" }),
  ];
  const view = (query = "") => {
    address.query = query;
    const html = renderToStaticMarkup(
      <SprintPageView
        sprint={{ id: 3, name: "Sprint 3" }}
        iteration={{ id: 7, name: "Güz 2026 Dönemi" }}
        sections={buildSprintSections(withInventory, 3, participation)}
        canManage
      />,
    );
    address.query = "";
    return html;
  };
  const selected = (html: string) =>
    [...html.matchAll(/aria-current="true"[^>]*>([^<]*)</g)].map((match) => match[1]);

  it("shows an inventory once, after the squads, with a way into its records", () => {
    const html = view();
    expect(html.match(/>Başlangıç envanteri<\/h3>/g)).toHaveLength(1);
    expect(html.indexOf(">Envanter testleri</h2>")).toBeGreaterThan(html.indexOf("Ekip 4 · Program İzleme</h2>"));
    expect(html).toContain("Kayıtları yönet (2)");
    expect(html).toContain('href="/donemler/inv-360"');
  });

  it("shows the tabs and the squads first; types only in the 360 view", () => {
    const html = view();
    expect(selected(html)).toEqual(["Tümü", "Tüm ekipler"]);
    expect(html).toContain('href="/donemler/sprint/3?donem=7&amp;degerlendirme=envanter"');
    expect(html).not.toContain("Filtrele</button>");
  });

  it("filters by squad inside the 360 view", () => {
    const html = view("donem=7&squad=1");
    expect(selected(html)).toEqual(["360° değerlendirme", "Ekip 1 · Divizyon Günlüğü"]);
    expect(html).toContain("Ekip 1 · Divizyon Günlüğü</h2>");
    expect(html).not.toContain("Ekip 2 · 360° Değerlendirme</h2>");
    expect(html).not.toContain(">Envanter testleri</h2>");
  });

  it("shows Squad as a drop-down menu with the choice on its button, and Filtreleri temizle only with a choice (Efe 23 Ara)", () => {
    const trigger = (html: string) =>
      [...html.matchAll(/data-filter-trigger=""[^>]*>[\s\S]*?<span class="truncate[^"]*">([^<]*)</g)].map((m) => m[1]);
    const plain = view();
    expect(trigger(plain)).toEqual(["Tüm ekipler"]);
    expect(plain).not.toContain("Filtreleri temizle");
    // No row of squad buttons any more: the squad links are only the no-script fallback.
    expect(plain).not.toMatch(/<a[^>]*rounded-full[^>]*>Ekip 1 · Divizyon Günlüğü<\/a>/);

    const one = view("donem=7&squad=1");
    expect(trigger(one)).toEqual(["Ekip 1 · Divizyon Günlüğü"]);
    const clear = one.match(/<a href="([^"]*)"[^>]*>Filtreleri temizle<\/a>/);
    expect(clear?.[1]).toBeDefined();
    expect(clear?.[1]).not.toContain("squad=");
    expect(clear?.[1]).toContain("donem=7");
  });

  it("makes a filter change visible: highlighted menu, result line, redrawn sections (Efe 23 Ara)", () => {
    const summaryHtml = (html: string) =>
      html.match(/<p aria-live="polite" data-filter-summary=""[^>]*>([\s\S]*?)<\/p>/)?.[1];
    const summary = (html: string) => {
      const raw = summaryHtml(html);
      return raw === undefined ? undefined : textOf(raw);
    };
    const plain = view();
    expect(plain).not.toContain('data-active="true"');
    expect(summary(plain)).toMatch(/^\d+ değerlendirme$/);

    const one = view("donem=7&squad=1");
    // The chosen squad's button is highlighted with the accent.
    expect(one).toMatch(/data-filter-trigger="" data-active="true"[^>]*border-\[var\(--accent-default\)\] bg-\[var\(--accent-subtle\)\]/);
    expect(summary(one)).toMatch(/^\d+ \/ \d+ değerlendirme gösteriliyor · Ekip 1 · Divizyon Günlüğü$/);
    // "Filtreleri temizle" looks like the page's small outline buttons.
    expect(one).toMatch(/<a href="[^"]*" class="[^"]*h-9[^"]*">Filtreleri temizle<\/a>/);
    // The sections are redrawn for each choice (keyed wrapper with a short fade).
    expect(one).toMatch(/data-filter-results="" class="[^"]*animate-in fade-in-0[^"]*motion-reduce:animate-none/);
  });

  it("the inventory view has no squads, also with a squad in the address", () => {
    const html = view("squad=1&degerlendirme=envanter");
    expect(selected(html)).toEqual(["Envanter testi"]);
    expect(html).toContain(">Envanter testleri</h2>");
    expect(html).not.toContain("Tüm ekipler");
    expect(html).not.toContain("Ekip 1 · Divizyon Günlüğü</h2>");
  });
});
