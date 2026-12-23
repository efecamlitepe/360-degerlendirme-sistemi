import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/donemler",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("./actions", () => ({}));

import type { PeriodList as PeriodListData, PeriodListItem } from "./load-period-list";
import { buildSquadCards } from "./period-groups";
import {
  averageParticipationPercent,
  PeriodList,
  PeriodListHeaderActions,
  searchPeriods,
  SprintSquadCards,
} from "./period-list";

// 18 Dec 2026, 10:00 in Turkey.
const NOW = new Date("2026-12-18T07:00:00Z");

function item(overrides: Partial<PeriodListItem>): PeriodListItem {
  return {
    id: "p",
    sprintId: 3,
    sprintName: "Sprint 3",
    teamName: "Çınar",
    teamId: 11,
    startsAt: "2026-12-14T07:00:00Z",
    endsAt: "2026-12-21T15:00:00Z",
    originalEndsAt: "2026-12-21T15:00:00Z",
    source: "system",
    status: "active",
    ...overrides,
  };
}

function data(periods: PeriodListItem[], overrides: Partial<PeriodListData> = {}): PeriodListData {
  return {
    periods,
    appliedFilters: {},
    sprints: [{ id: "3", name: "Sprint 3" }],
    teams: [{ id: "11", name: "Çınar" }],
    canUpdatePeriods: false,
    canClosePeriods: false,
    iterations: [],
    selectedIterationId: null,
    iterationSprints: [],
    ...overrides,
  };
}

const PERIODS = [
  item({ id: "active-1", sprintId: 3 }),
  item({ id: "draft-1", status: "draft", sprintId: 4, sprintName: "Sprint 4", startsAt: "2026-12-22T07:00:00Z", endsAt: "2026-12-29T15:00:00Z" }),
  item({ id: "closed-1", status: "closed", sprintId: 2, sprintName: "Sprint 2", startsAt: "2026-12-01T07:00:00Z", endsAt: "2026-12-08T15:00:00Z" }),
];

describe("averageParticipationPercent", () => {
  it("averages open and closed periods with tasks", () => {
    expect(
      averageParticipationPercent(PERIODS, {
        "active-1": { assigned: 4, completed: 2 },
        "closed-1": { assigned: 2, completed: 2 },
        "draft-1": { assigned: 5, completed: 0 },
      }),
    ).toBe(75);
    expect(averageParticipationPercent(PERIODS, undefined)).toBeNull();
    expect(averageParticipationPercent(PERIODS, {})).toBeNull();
  });
});

describe("PeriodList table view (KPI, timeline, pills, search: EK 5)", () => {
  it("shows KPI cards counted over every status", () => {
    const html = renderToStaticMarkup(<PeriodList {...data(PERIODS)} view="tablo" now={NOW} />);

    expect(html).toContain('aria-label="Dönem özeti"');
    // 038: the program period summary card leads the table view too.
    expect(html).toContain('aria-label="Program dönemi özeti"');
    expect(html.indexOf('aria-label="Program dönemi özeti"')).toBeLessThan(html.indexOf('aria-label="Dönem özeti"'));
    expect(html).toMatch(/>Aktif dönem<\/dt><dd[^>]*>1<\/dd>/);
    expect(html).toMatch(/>Taslak<\/dt><dd[^>]*>1<\/dd>/);
    // active ends 21 Dec, closed ends 8 Dec; the draft does not count.
    expect(html).toMatch(/>Bu ay biten<\/dt><dd[^>]*>2<\/dd>/);
    expect(html).toContain("Aralık 2026");
    expect(html).toMatch(/>Ortalama katılım<\/dt><dd[^>]*>—<\/dd>/);
  });

  it("filters the table by the status pill but keeps all counts on the pills", () => {
    const html = renderToStaticMarkup(
      <PeriodList {...data(PERIODS, { appliedFilters: { teamId: 11 } })} statusFilter="draft" view="tablo" now={NOW} />,
    );

    expect(html).toContain("Sprint 4");
    expect(html).not.toContain("Sprint 2 döneminin");
    expect(html).toMatch(/<a aria-current="page"[^>]*href="\/donemler\?team=11&amp;status=draft&amp;gorunum=tablo"/);
    expect(html).toContain('href="/donemler?team=11&amp;gorunum=tablo"');
    expect(html).toContain('<input type="hidden" name="status" value="draft"/>');
    // The KPI cards still count the active period.
    expect(html).toMatch(/>Aktif dönem<\/dt><dd[^>]*>1<\/dd>/);
  });

  it("draws the two-week timeline with periods that overlap it", () => {
    const html = renderToStaticMarkup(<PeriodList {...data(PERIODS)} view="tablo" now={NOW} />);

    expect(html).toContain("12 – 25 Aralık 2026");
    expect(html).toContain("grid-column:4 / 12"); // active: 14–21 Dec
    expect(html).toContain("grid-column:12 / 16"); // draft: 22 Dec – clipped at 25 Dec
    expect(html).not.toContain("Sprint 2 <span"); // closed on 8 Dec, outside the window
  });

  it("keeps frequent links in the row and moves the others to the ⋯ menu", () => {
    const html = renderToStaticMarkup(<PeriodList {...data([item({ id: "a" })])} view="tablo" now={NOW} />);

    expect(html).toContain('aria-label="Sprint 3 – Çınar döneminin soruları"');
    expect(html).toContain('aria-label="Sprint 3 – Çınar döneminin atamaları"');
    expect(html).toContain('aria-label="Sprint 3 – Çınar döneminin diğer işlemleri"');
    // The menu popup is closed, so its links are not in the page yet.
    expect(html).not.toContain("döneminin soru puanlaması");
  });

  it("moves Sil of a draft into the ⋯ menu (no delete button in the row)", () => {
    const html = renderToStaticMarkup(
      <PeriodList {...data([item({ id: "d", status: "draft" })])} view="tablo" now={NOW} />,
    );

    expect(html).toContain('aria-label="Sprint 3 – Çınar döneminin diğer işlemleri"');
    // Menu and dialog are closed, so neither the menu item nor a row button is rendered.
    expect(html).not.toContain("dönemini sil");
    expect(html).not.toContain(">Sil<");
  });

  it("moves Dönemi kapat of an active period into the ⋯ menu and keeps row buttons on one line", () => {
    const html = renderToStaticMarkup(
      <PeriodList {...data([item({ id: "a", status: "active" })], { canClosePeriods: true })} view="tablo" now={NOW} />,
    );

    expect(html).toContain('aria-label="Sprint 3 – Çınar döneminin diğer işlemleri"');
    expect(html).toContain("flex-nowrap");
    // Menu and dialog are closed, so Dönemi kapat is not rendered inline in the row.
    expect(html).not.toContain("Dönemi kapat");
    expect(html).not.toContain("dönemini kapat");
  });

  it("still shows the empty message when there are no periods at all, under the summary card (038)", () => {
    const html = renderToStaticMarkup(<PeriodList {...data([])} now={NOW} />);
    expect(html).toContain("Henüz değerlendirme dönemi yok");
    // The card's "Program dönemi" filter is the only iteration picker, so it stays.
    expect(html).toContain('aria-label="Program dönemi özeti"');
    expect(html).toContain('name="donem"');
    expect(html).not.toContain('aria-label="Dönem özeti"');
  });

  it("has no Envanter soruları link (user, 20 Ara)", () => {
    const html = renderToStaticMarkup(<PeriodList {...data(PERIODS)} view="tablo" now={NOW} />);
    expect(html).not.toContain('href="/envanter-sorulari"');
  });

  it("shows the no-match message when the status pill leaves nothing", () => {
    const html = renderToStaticMarkup(
      <PeriodList {...data([item({ id: "a" })])} statusFilter="published" view="tablo" now={NOW} />,
    );
    expect(html).toContain("Bu filtrelere uygun dönem yok.");
  });
});

describe("search and Yayımla (tur 3)", () => {
  it("searches sprint and team names, Turkish case-insensitive", () => {
    expect(searchPeriods(PERIODS, "sprint 4").map((p) => p.id)).toEqual(["draft-1"]);
    expect(searchPeriods(PERIODS, "ÇINAR")).toHaveLength(3);
    expect(searchPeriods(PERIODS, "  ")).toHaveLength(3);
  });

  it("filters the table by q and offers Yayımla on drafts", () => {
    const html = renderToStaticMarkup(<PeriodList {...data(PERIODS)} query="sprint 4" view="tablo" now={NOW} />);
    expect(html).toContain('placeholder="Sprint ya da ekip ara…"');
    expect(html).toContain('value="sprint 4"');
    expect(html).toContain(">Yayımla</a>");
    expect(html).not.toContain("Sprint 3 – Çınar döneminin soruları");
  });
});

const FALL_SPRINTS = [
  { id: 1, name: "Sprint 1", startsOn: "2026-11-23", endsOn: "2026-11-27" },
  { id: 2, name: "Sprint 2", startsOn: "2026-12-07", endsOn: "2026-12-11" },
  { id: 3, name: "Sprint 3", startsOn: "2026-12-14", endsOn: "2026-12-25" },
  { id: 4, name: "Sprint 4", startsOn: "2027-01-04", endsOn: "2027-01-15" },
];

const SQUAD_PERIODS = [
  item({ id: "s3-pi", sprintId: 3, teamId: 4, teamName: "Program İzleme", status: "draft" }),
  item({ id: "s3-gunluk", sprintId: 3, teamId: 1, teamName: "Divizyon Günlüğü", status: "active", startsAt: "2026-12-18T07:00:00Z", endsAt: "2026-12-24T15:00:00Z" }),
  item({ id: "s3-360", sprintId: 3, teamId: 2, teamName: "360° Değerlendirme", status: "active" }),
  item({ id: "s3-market", sprintId: 3, teamId: 3, teamName: "Marketplace", status: "active" }),
  item({ id: "s2-gunluk", sprintId: 2, teamId: 1, teamName: "Divizyon Günlüğü", status: "closed", startsAt: "2026-12-07T07:00:00Z", endsAt: "2026-12-11T15:00:00Z" }),
];

/** Squad cards of one sprint, as the sprint page draws them (038 EK 2). */
function sprintCardsHtml(
  periods: readonly PeriodListItem[],
  sprintId: number,
  participation?: PeriodListData["participationByPeriodId"],
  canManage = true,
): string {
  return renderToStaticMarkup(
    <SprintSquadCards cards={buildSquadCards(periods, sprintId, participation)} canManage={canManage} />,
  );
}

describe("card view of /donemler (038 EK 2: squad cards moved to the sprint page)", () => {
  it("shows the summary card, then the standalone section, and no squad cards", () => {
    const html = renderToStaticMarkup(
      <PeriodList {...data(SQUAD_PERIODS, { selectedIterationId: 2, iterationSprints: FALL_SPRINTS })} now={NOW} />,
    );
    expect(html).not.toContain("Sprint değerlendirmeleri");
    expect(html).not.toContain("SPR-01");
    expect(html).not.toContain("Sprinti yönet");
    // 038 EK 3: the summary is a timeline, not a table.
    expect(html).not.toContain("<table");
    const overviewAt = html.indexOf('aria-label="Program dönemi özeti"');
    expect(overviewAt).toBeGreaterThan(-1);
    expect(overviewAt).toBeLessThan(html.indexOf("Sprintten bağımsız değerlendirmeler"));
    // A sprint row's link opens the sprint page with the program period.
    expect(html).toContain('href="/donemler/sprint/3?donem=2"');
    expect(html).not.toContain('aria-label="Sprint seçici"');
    expect(html).not.toContain('aria-label="Görünüm seçici"');
    expect(html).not.toContain('aria-label="Dönem özeti"');
    expect(html).not.toContain('name="q"');
  });
});

describe("squad cards of a sprint (026 EK 1, on the sprint page since 038 EK 2)", () => {
  it("shows the squad periods of the sprint as SPR-01..04 cards with shared type rows", () => {
    const html = sprintCardsHtml(SQUAD_PERIODS, 3, {
            "s3-gunluk": {
              assigned: 47,
              completed: 27,
              participantIds: Array.from({ length: 14 }, (_, index) => `u${index}`),
              byRaterType: {
                self: { assigned: 14, completed: 8 },
                teammate: { assigned: 10, completed: 3 },
                mentor: { assigned: 4, completed: 1 },
                member_to_mentor: { assigned: 2, completed: 0 },
                progress_survey: { assigned: 14, completed: 14 },
                lead: { assigned: 2, completed: 1 },
                program_team: { assigned: 1, completed: 0 },
              },
            },
    });

    expect(html).not.toContain("<table");
    expect(html).not.toContain("Ekipler:");
    // Efe (23 Ara): as many columns as fit, filling the content's width.
    expect(html).toContain("grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]");

    // Sprint 3: its four squads, in squad order; Sprint 2's period is not shown.
    const order = ["Divizyon Günlüğü", "360° Değerlendirme", "Marketplace", "Program İzleme"].map((name) =>
      html.indexOf(`>${name}</a></h3>`),
    );
    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect(html).not.toContain("s2-gunluk");
    for (const code of ["SPR-01", "SPR-02", "SPR-03", "SPR-04"]) expect(html).toContain(code);

    // Card title links to the period page; subtitle says "katılımcı".
    expect(html).toMatch(/href="\/donemler\/s3-gunluk"[^>]*>Divizyon Günlüğü<\/a>/);
    expect(html).toContain("14 katılımcı · 18–24 Ara · 27 / 47 tamamlandı");
    // The cards say "katılımcı", not "kişi".
    expect(html).not.toContain("14 kişi");

    // Type rows: shared component and list (evaluation-types.ts), prototype order,
    // each opening the type page of the period; no Program ekibi row (026 EK 2).
    for (const key of ["progress_survey", "self", "teammate", "lead", "mentor"]) {
      expect(html).toContain(`href="/donemler/s3-gunluk/tur/${key}"`);
    }
    expect(html).toContain("Katılımcı → sprint süreci");
    expect(html).toContain("8 / 14");
    // Mentor row holds both directions: 1 / 4 + 0 / 2.
    expect(html).toContain("1 / 6");
    const rowOrder = ["İlerleme anketi", "Katılımcı → kendisi", "Katılımcı ↔ katılımcı", "Ekip lideri ↔ katılımcı", "Mentor ↔ katılımcı"].map(
      (text) => html.indexOf(text),
    );
    expect(rowOrder.every((index) => index > -1)).toBe(true);
    expect([...rowOrder].sort((x, y) => x - y)).toEqual(rowOrder);
    expect(html).not.toContain("Program ekibi");
    expect(html).not.toContain("/tur/technical");
    // Squads without tasks say so.
    expect(html).toContain("Henüz atama yok.");
  });

  it("ends every squad card with Sprinti yönet to its period page, for the program team only (033)", () => {
    const html = sprintCardsHtml(SQUAD_PERIODS, 3);

    const links = [...html.matchAll(/<a [^>]*aria-label="Sprinti yönet: ([^"]+)"[^>]*>/g)].map((match) => [
      match[0].match(/href="([^"]+)"/)?.[1],
      match[1],
    ]);
    expect(html.match(/>Sprinti yönet<\/a>/g)).toHaveLength(4);
    expect(links).toEqual([
      ["/donemler/s3-gunluk", "Divizyon Günlüğü"],
      ["/donemler/s3-360", "360° Değerlendirme"],
      ["/donemler/s3-market", "Marketplace"],
      ["/donemler/s3-pi", "Program İzleme"],
    ]);
    // At the bottom of the card, after its type rows / empty note.
    const firstCard = html.slice(html.indexOf("SPR-01"), html.indexOf("SPR-02"));
    expect(firstCard.indexOf("Sprinti yönet")).toBeGreaterThan(firstCard.indexOf("Henüz atama yok."));
    expect(html).toContain("min-h-11");

    const denied = sprintCardsHtml(SQUAD_PERIODS, 3, undefined, false);
    expect(denied).not.toContain("Sprinti yönet");
  });

  it("shows only the chosen sprint's squads", () => {
    const html = sprintCardsHtml(SQUAD_PERIODS, 2);
    expect(html).toContain('href="/donemler/s2-gunluk"');
    expect(html).not.toContain("s3-pi");
  });

  it("invites to create an evaluation when the sprint has no squad periods yet", () => {
    const html = sprintCardsHtml([], 3);
    expect(html).toContain("Bu sprintte henüz değerlendirme oluşturulmadı.");
    expect(html).toContain('href="/donemler/yeni"');
  });

  it("renders table view when view=tablo, preserves gorunum=tablo in filters, and includes Sprinti yönet", () => {
    const html = renderToStaticMarkup(
      <PeriodList
        {...data(PERIODS, { appliedFilters: { teamId: 11 } })}
        statusFilter="draft"
        query="sprint"
        view="tablo"
        now={NOW}
      />,
    );

    expect(html).toContain("<table");
    expect(html).toMatch(/<a aria-current="page"[^>]*href="\/donemler\?team=11&amp;status=draft&amp;q=sprint&amp;gorunum=tablo"[^>]*>.*Tablo<\/a>/);
    expect(html).toContain('<input type="hidden" name="gorunum" value="tablo"/>');
    expect(html).toContain('href="/donemler/draft-1"');
    expect(html).toContain("Sprinti yönet");
  });

  it("renders only Değerlendirme oluştur: program periods come from Program İzleme (Efe, 21 Ara)", () => {
    const html = renderToStaticMarkup(<PeriodListHeaderActions />);
    expect(html).toContain('href="/donemler/yeni"');
    expect(html).toContain("Değerlendirme oluştur");
    expect(html).not.toContain("/donemler/yeni-donem");
    expect(html).not.toContain("Dönem oluştur");
  });

  it("lists inventories without a sprint below the summary card (024, 038 EK 2)", () => {
    const html = renderToStaticMarkup(
      <PeriodList
        {...data(
          [
            item({ id: "s3", sprintId: 3 }),
            item({
              id: "inv-end",
              sprintId: null,
              sprintName: "Ana Envanter · dönem sonu",
              teamId: null,
              teamName: "—",
              source: "end_inventory",
              status: "draft",
              startsAt: "2027-01-10T07:00:00Z",
              endsAt: "2027-01-20T15:00:00Z",
            }),
            item({
              id: "inv-base",
              sprintId: null,
              sprintName: "Ana Envanter · dönem başı",
              teamId: null,
              teamName: "—",
              source: "baseline_inventory",
              status: "closed",
              startsAt: "2026-09-14T07:00:00Z",
              endsAt: "2026-09-21T15:00:00Z",
            }),
            item({ id: "import", sprintId: null, sprintName: "2025 akran", teamName: "—", teamId: null, source: "peer_import" }),
          ],
          {
            iterationSprints: [{ id: 3, name: "Sprint 3", startsOn: "2026-12-14", endsOn: "2026-12-21" }],
            participationByPeriodId: { "inv-base": { assigned: 12, completed: 9 } },
          },
        )}
        now={NOW}
      />,
    );

    const section = html.slice(html.indexOf("Sprintten bağımsız değerlendirmeler"));
    expect(html.indexOf('aria-label="Program dönemi özeti"')).toBeLessThan(
      html.indexOf("Sprintten bağımsız değerlendirmeler"),
    );
    expect(section).not.toContain('href="/envanter-sorulari"');
    // Oldest first, linked to the period page, with source, short dates and progress.
    expect(section.indexOf("Ana Envanter · dönem başı")).toBeLessThan(section.indexOf("Ana Envanter · dönem sonu"));
    expect(section).toContain('href="/donemler/inv-base"');
    expect(section).toContain("Kaynak: Başlangıç envanteri · 14–21 Eyl");
    expect(section).toContain("9 / 12 görev");
    expect(section).toContain("Henüz atama yok");
    // Peer imports without a sprint are listed here too (PR #209 review 4); inventories are not squad cards.
    expect(section).toContain("2025 akran");
    expect(section).toContain('href="/donemler/import"');
    expect(html).not.toContain("Ana Envanter · dönem başı</a></h3>");
  });

  it("has no Sprintten bağımsız form gönder button (user, 20 Ara)", () => {
    const props = data([item({ id: "s3", sprintId: 3 })], { iterationSprints: [{ id: 3, name: "Sprint 3", startsOn: "2026-12-14", endsOn: "2026-12-21" }] });
    const html = renderToStaticMarkup(<PeriodList {...props} canUpdatePeriods now={NOW} />);
    expect(html).not.toContain("Sprintten bağımsız form gönder");
  });

  it("says so when the iteration has no standalone evaluation", () => {
    const html = renderToStaticMarkup(
      <PeriodList
        {...data([item({ id: "s3", sprintId: 3 })], {
          iterationSprints: [{ id: 3, name: "Sprint 3", startsOn: "2026-12-14", endsOn: "2026-12-21" }],
        })}
        now={NOW}
      />,
    );
    expect(html).toContain("Bu dönemde sprintten bağımsız değerlendirme yok.");
  });

  it("does not show the standalone section in the table view", () => {
    const html = renderToStaticMarkup(<PeriodList {...data(PERIODS)} view="tablo" now={NOW} />);
    expect(html).not.toContain("Sprintten bağımsız değerlendirmeler");
  });
});
