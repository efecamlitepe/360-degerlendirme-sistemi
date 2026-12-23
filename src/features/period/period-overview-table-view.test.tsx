import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/donemler",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import type { PeriodListItem } from "./load-period-list";
import { PeriodOverviewTable } from "./period-overview-table-view";

const periods: PeriodListItem[] = [
  {
    id: "s1a",
    sprintId: 11,
    sprintName: "Sprint 1",
    teamName: "Divizyon Günlüğü",
    teamId: 1,
    startsAt: "2026-12-21T06:00:00Z",
    endsAt: "2026-12-25T20:59:00Z",
    originalEndsAt: "2026-12-25T20:59:00Z",
    source: "system",
    status: "active",
  },
  {
    id: "inv",
    sprintId: null,
    sprintName: "Ana envanter · dönem başı",
    teamName: "—",
    teamId: null,
    startsAt: "2026-12-14T06:00:00Z",
    endsAt: "2026-12-18T20:59:00Z",
    originalEndsAt: "2026-12-18T20:59:00Z",
    source: "peer_import",
    status: "closed",
  },
];

const base = {
  periods,
  iterations: [
    { id: "7", name: "Güz 2026 Dönemi", startsOn: "2026-09-01", endsOn: "2027-01-31" },
    { id: "6", name: "Bahar 2026 Dönemi", startsOn: "2026-02-01", endsOn: "2026-06-30" },
  ],
  selectedIterationId: 7,
  iterationSprints: [{ id: 11, name: "Sprint 1", startsOn: "2026-12-21", endsOn: "2026-12-25" }],
  participationByPeriodId: {
    s1a: { assigned: 3, completed: 1, participantIds: ["u1", "u2", "u3"] },
    inv: { assigned: 4, completed: 4, participantIds: ["u1", "u2", "u3", "u4"] },
  },
};

const NOW = new Date("2026-12-22T09:00:00Z");

describe("PeriodOverviewTable (038 EK 3: timeline)", () => {
  it("shows pill filters with a real select and label each", () => {
    const html = renderToStaticMarkup(<PeriodOverviewTable {...base} now={NOW} />);
    // 038: a card without its own heading; named for screen readers only.
    expect(html).toContain('aria-label="Program dönemi özeti"');
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("<table");
    // User (20 Ara): only the program period pill is left; Sprint and Durum were removed.
    expect(html).not.toContain('id="overview-sprint"');
    expect(html).not.toContain('id="overview-status"');
    for (const [id, label] of [["overview-iteration", "Program dönemi"]]) {
      expect(html).toContain(`<label for="${id}"`);
      expect(html).toContain(`>${label}</label>`);
      expect(html).toContain(`id="${id}"`);
    }
    // The pill shows the chosen value: short program period name, "Tümü" otherwise.
    expect(html).toContain('<option value="7" selected="">Güz 2026</option>');
    expect(html).toMatch(/font-semibold[^"]*">Güz 2026<\/span>/);
    expect(html).toContain("rounded-full");
    expect(html).toContain("opacity-0");
  });

  it("shows the summary line and the timeline cards in start order", () => {
    const html = renderToStaticMarkup(<PeriodOverviewTable {...base} now={NOW} />);
    expect(html).toContain("2 değerlendirme · 1 kapandı · 1 açık");
    expect(html).toContain("<ol");
    const inventoryAt = html.indexOf(">Geçmiş akran aktarımı<");
    expect(inventoryAt).toBeGreaterThan(-1);
    expect(inventoryAt).toBeLessThan(html.indexOf(">Sprint 1</span>"));
    expect(html).not.toContain("Ana envanter · dönem başı");

    // Closed import: program wide, days + hours, participants, "Detay".
    expect(html).toContain("Program geneli · sprintten bağımsız");
    expect(html).toContain("14 – 18 Ara 2026");
    expect(html).toContain("09:00 – 23:59");
    expect(html).toContain("4 katılımcı");
    expect(html).toContain("Durum: Kapandı");
    expect(html).toMatch(/aria-label="Geçmiş akran aktarımı: Detay"[^>]*href="\/donemler\/inv"/);
    expect(html).toContain('data-tone="done"');

    // Open sprint: accent card and pill, days to close, completion with a bar; the card opens the sprint page.
    expect(html).toContain("360° değerlendirme · kapanışa 3 gün");
    expect(html).toContain("%33 tamamlandı");
    expect(html).toContain("width:33%");
    expect(html).toContain("1 ekip · 3 kişi");
    expect(html).toMatch(/aria-label="Sprint 1: Takip et"[^>]*href="\/donemler\/sprint\/11\?donem=7"/);
    expect(html).toContain('data-tone="open"');
    expect(html).toContain("border-[var(--accent-default)]");
    expect(html).toMatch(/accent-text[^"]*"><span aria-hidden="true">●<\/span>Açık<\/span>/);
  });

  /** The card markup of each timeline item, in order. */
  function cardsOf(html: string): string[] {
    return html
      .split('data-slot="timeline-card"')
      .slice(1)
      .map((card) => card.slice(0, card.indexOf("</li>")));
  }
  // User (20 Ara): the amber frame is hover-only; selection no longer paints it.
  const AMBER_FRAME = "border-[var(--accent-default)] bg-[color-mix(in_srgb,var(--accent-default)_8%,var(--bg-surface))]";
  const HOVER_FRAME = "hover:border-[var(--accent-default)] hover:bg-[color-mix(in_srgb,var(--accent-default)_8%,var(--bg-surface))]";

  it("selects the card covering today by default (038 EK 5)", () => {
    const [inventory, sprint] = cardsOf(renderToStaticMarkup(<PeriodOverviewTable {...base} now={NOW} />));
    expect(sprint).toContain('data-selected="true"');
    expect(sprint).not.toContain(` ${AMBER_FRAME}`);
    expect(sprint).toContain(HOVER_FRAME);
    expect(inventory).toContain(HOVER_FRAME);
    expect(inventory).not.toContain("data-selected");
  });

  it("selects the card named in ?secim= and keeps the node colours from the status", () => {
    const html = renderToStaticMarkup(<PeriodOverviewTable {...base} now={NOW} selection="donem:inv" />);
    const [inventory, sprint] = cardsOf(html);
    expect(inventory).toContain('data-selected="true"');
    expect(inventory).not.toContain(` ${AMBER_FRAME}`);
    expect(sprint).toContain(HOVER_FRAME);
    // Nodes: closed import green, open sprint accent, whatever is selected.
    const tones = [...html.matchAll(/<span role="img" aria-label="Durum: [^"]+" data-tone="(\w+)"/g)].map(
      (match) => match[1],
    );
    expect(tones).toEqual(["done", "open"]);
    // The open status stays on the open row: pill and completion.
    expect(sprint).toContain("●");
    expect(sprint).toContain("%33 tamamlandı");
  });

  // Efe (23 Ara): "direk basınca içine girsin, takip et butonunu kaldır".
  it("makes the whole card one stretched link to where Takip et / Detay went; no separate action link", () => {
    const html = renderToStaticMarkup(
      <PeriodOverviewTable {...base} status={undefined} query="x" now={NOW} />,
    );
    const cards = cardsOf(html);
    for (const card of cards) {
      expect(card.match(/<a /g)).toHaveLength(1);
      expect(card).toMatch(/<a [^>]*data-slot="row-link"[^>]*class="absolute inset-0 z-0/);
      expect(card).toContain("cursor-pointer");
      expect(card).not.toMatch(/>Takip et|>Detay|>Düzenle/);
    }
    expect(cards[1]).toMatch(/<a data-slot="row-link" aria-label="Sprint 1: Takip et"[^>]*href="\/donemler\/sprint\/11\?donem=7"/);
    expect(cards[0]).toMatch(/<a data-slot="row-link" aria-label="Geçmiş akran aktarımı: Detay"[^>]*href="\/donemler\/inv"/);
    // The scope pill stays.
    expect(cards[1]).toContain("1 ekip · 3 kişi");
  });

  it("colours the line after a closed item and names each node's status (Efe 23 Ara)", () => {
    const html = renderToStaticMarkup(<PeriodOverviewTable {...base} now={NOW} />);
    // Two items: the closed import first; its line to the open sprint is green, the last has none.
    const lines = [...html.matchAll(/data-slot="timeline-line" class="([^"]*)"/g)].map((match) => match[1]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("bg-[var(--status-success-fg)]");
    expect(html).toContain('aria-label="Durum: Kapandı"');
    expect(html).toContain('aria-label="Durum: Açık"');
  });

  it("offers Düzenle on a draft import, to its edit page", () => {
    const html = renderToStaticMarkup(
      <PeriodOverviewTable {...base} periods={[{ ...periods[1]!, status: "draft" }]} now={NOW} />,
    );
    expect(html).toMatch(/aria-label="[^"]*: Düzenle"[^>]*href="\/donemler\/inv\/duzenle"/);
    expect(html).toContain('data-tone="draft"');
  });

  it("places the legend under the timeline; info cards removed (user, 20 Ara)", () => {
    const html = renderToStaticMarkup(<PeriodOverviewTable {...base} now={NOW} />);
    const legend = html.slice(html.indexOf('aria-label="Durum renkleri"'));
    expect(legend.indexOf("Kapandı")).toBeLessThan(legend.indexOf("Açık"));
    expect(legend.indexOf("Açık")).toBeLessThan(legend.indexOf("Taslak"));
    for (const title of ["360° modeli", "İsimlendirme", "Kavramlar"]) {
      expect(html).not.toContain(`>${title}</p>`);
    }
    expect(html).not.toContain("Program ekibi");
  });

  it("applies the sprint and status filters and keeps the other parameters", () => {
    const html = renderToStaticMarkup(
      <PeriodOverviewTable {...base} status="closed" teamId={3} query="mobil" view="kart" now={NOW} />,
    );
    expect(html).toContain("Geçmiş akran aktarımı");
    expect(html).not.toContain(">Sprint 1</span>");
    expect(html).toContain("1 değerlendirme · 1 kapandı");
    expect(html).toContain('name="team" value="3"');
    expect(html).toContain('name="q" value="mobil"');
    expect(html).not.toContain('name="gorunum"');
  });

  it("leaves out the old peer import and keeps Uygula inside noscript only", () => {
    const html = renderToStaticMarkup(
      <PeriodOverviewTable
        {...base}
        periods={[
          ...periods,
          { ...periods[1]!, id: "imp", sprintName: "Akran değerlendirmesi aktarımı (CSV)", source: "peer_import" },
        ]}
        now={NOW}
      />,
    );
    expect(html).not.toContain("Akran değerlendirmesi aktarımı (CSV)");
    expect(html).toMatch(/<noscript>[^]*Uygula[^]*<\/noscript>/);
  });

  it("says so when nothing matches", () => {
    const html = renderToStaticMarkup(<PeriodOverviewTable {...base} status="draft" now={NOW} />);
    expect(html).toContain("Bu seçimde değerlendirme yok.");
    expect(html).toContain("0 değerlendirme");
  });
});

describe("sprint names (038 EK 6)", () => {
  it("shows Sprint N with the sprint name below", () => {
    const html = renderToStaticMarkup(
      <PeriodOverviewTable
        {...base}
        iterationSprints={[{ id: 11, name: "Marketplace", startsOn: "2026-12-21", endsOn: "2026-12-25" }]}
        now={NOW}
      />,
    );
    expect(html).toContain(">Sprint 1</span>");
    expect(html).toContain("Marketplace · kapanışa 3 gün");
    expect(html).not.toContain("360° değerlendirme · kapanışa");
  });

  it("050 EK 1: shows a sprint without evaluations (link to its sprint page) without counting it", () => {
    const html = renderToStaticMarkup(
      <PeriodOverviewTable
        {...base}
        iterationSprints={[
          ...base.iterationSprints,
          { id: 21, name: "360 deneme", startsOn: "2027-01-04", endsOn: "2027-01-08" },
        ]}
        now={NOW}
      />,
    );
    expect(html).toContain(">Sprint 2</span>");
    expect(html).toContain("360 deneme");
    expect(html).toContain("Henüz değerlendirme yok");
    expect(html).toContain('href="/donemler/sprint/21?donem=7"');
    // The summary card is the same as without the new sprint.
    expect(html).toContain("2 değerlendirme · 1 kapandı · 1 açık");
    expect(html).not.toContain("taslak");
  });
});
