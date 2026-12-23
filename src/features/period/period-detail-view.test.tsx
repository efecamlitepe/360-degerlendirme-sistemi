import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { MAX_EXTENSION_BUSINESS_DAYS } from "./extend-period";
import { squadCode } from "./evaluation-types";
import type { PeriodDetailData } from "./period-detail-data";
import { PeriodDetailView } from "./period-detail-view";

// The dialog buttons are client components with router hooks; their own tests cover them.
// The mocks show the trigger text the page passes, or the button's usual text.
type TriggerProps = { trigger?: { label: string } };
vi.mock("./extend-period-button", () => ({
  ExtendPeriodButton: ({ trigger }: TriggerProps) => <button>{trigger?.label ?? "Süreyi uzat"}</button>,
}));
vi.mock("./close-period-button", () => ({
  ClosePeriodButton: ({ trigger }: TriggerProps) => <button>{trigger?.label ?? "Dönemi kapat"}</button>,
}));

function data(status: PeriodDetailData["period"]["status"], canUpdatePeriods = true): PeriodDetailData {
  return {
    period: {
      id: "p1",
      title: null,
      sprintId: 3,
      sprintName: "Sprint 3",
      teamName: "Mobil",
      teamId: 9,
      iteration: { id: 5, name: "Güz 2026 Dönemi" },
      startsAt: "2026-12-01T06:00:00Z",
      endsAt: "2026-12-05T14:00:00Z",
      originalEndsAt: "2026-12-05T14:00:00Z",
      source: "system",
      status,
    },
    assignments: [
      { id: "a1", raterId: "u1", raterName: "Ali Can", rateeId: "u1", rateeName: "Ali Can", raterType: "self", status: "completed", displayStatus: "completed", durationMs: null },
      { id: "a2", raterId: "u2", raterName: "Cem Su", rateeId: "u1", rateeName: "Ali Can", raterType: "teammate", status: "pending", displayStatus: "pending", durationMs: null },
    ],
    canUpdatePeriods,
  };
}

describe("PeriodDetailView", () => {
  it("shows the back link, squad heading, subtitle, status, tabs and type rows", () => {
    const html = renderToStaticMarkup(<PeriodDetailView {...data("active")} tab="degerlendirmeler" />);
    expect(html).toContain('href="/donemler?donem=5"');
    expect(html).toContain("Güz 2026 Dönemi");
    expect(html).toContain(`${squadCode(9)} · Güz 2026 · 1–5 Ara`);
    expect(html).not.toContain("Sprint 3");
    // Header pill (032): page-specific wording, inverse colours, round, lock icon.
    expect(html).toMatch(/data-slot="period-status-pill"[^>]*rounded-full[^>]*bg-\[var\(--bg-inverse\)\][^>]*text-\[var\(--text-on-inverse\)\]/);
    expect(html).toContain("lucide-lock-open");
    expect(html).toContain("Dolduruluyor");
    expect(html).toMatch(/<h1[^>]*><span class="font-semibold">Mobil<\/span><\/h1>/);
    expect(html).toMatch(/aria-current="page"[^>]*font-semibold/);
    expect(html.match(/aria-current="page"[^>]*>Değerlendirmeler</)).not.toBeNull();
    expect(html).toContain('href="/donemler/p1?sekme=tamamlanma"');
    expect(html).toContain("Bu sprintin değerlendirmeleri");
    expect(html).toContain('href="/donemler/p1/tur/self"');
    expect(html).toContain('href="/donemler/p1/tur/teammate"');
    expect(html).toContain("Katılımcı → kendisi");
    expect(html).toContain("1 / 1");
    expect(html).toContain("0 / 1");
    expect(html).toContain("Sprint bilgisi");
    expect(html).toContain(`${squadCode(9)} · Mobil`);
    // Sprint bilgisi (032 EK 1): label on the left, value on the right, one line each.
    expect(html).toMatch(/<dt[^>]*>Süre<\/dt><dd[^>]*>1–5 Ara · 4 iş günü<\/dd>/);
    expect(html).toMatch(/<dt[^>]*>Katılımcı<\/dt><dd[^>]*>1<\/dd>/);
    expect(html).toMatch(/<dt[^>]*>Toplam değerlendirme<\/dt><dd[^>]*>2<\/dd>/);
    // 3:2 on wide screens; minmax(0, …) so a phone never overflows (Efe, 23 Ara).
    expect(html).toContain("grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]");
    expect(html).not.toContain("Lead");
  });

  it("fills Lead, Teknik liderlik and Mentor from the tasks and shows prototype rows in order", () => {
    // Prototype relations of the local database (task 028); the generated type may not list them yet.
    const asType = (value: string) => value as PeriodDetailData["assignments"][number]["raterType"];
    const full = data("active");
    full.assignments.push(
      { id: "a3", raterId: "m1", raterName: "Mert Ay", rateeId: "u1", rateeName: "Ali Can", raterType: "mentor", status: "pending", displayStatus: "pending", durationMs: null },
      { id: "a4", raterId: "l1", raterName: "Leyla Er", rateeId: "u1", rateeName: "Ali Can", raterType: asType("lead"), status: "completed", displayStatus: "completed", durationMs: null },
      { id: "a5", raterId: "u1", raterName: "Ali Can", rateeId: "t1", rateeName: "Tolga Uz", raterType: asType("member_to_technical_lead"), status: "pending", displayStatus: "pending", durationMs: null },
      { id: "a6", raterId: "u1", raterName: "Ali Can", rateeId: "u1", rateeName: "Ali Can", raterType: asType("progress_survey"), status: "pending", displayStatus: "pending", durationMs: null },
    );
    const html = renderToStaticMarkup(<PeriodDetailView {...full} tab="degerlendirmeler" />);
    expect(html).toContain(">Lead<");
    expect(html).toContain("Leyla Er");
    expect(html).toContain("Teknik liderlik");
    expect(html).toContain("Tolga Uz");
    expect(html).toContain("Mert Ay");
    const order = ["İlerleme anketi", "Katılımcı → kendisi", "Katılımcı ↔ katılımcı", "Ekip lideri ↔ katılımcı", "Teknik liderlik ↔ katılımcı", "Mentor ↔ katılımcı"].map((text) => html.indexOf(text));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain("Program ekibi");
  });

  it("leaves Lead and Teknik liderlik out without such tasks", () => {
    const html = renderToStaticMarkup(<PeriodDetailView {...data("active")} tab="degerlendirmeler" />);
    expect(html).not.toContain(">Lead<");
    expect(html).not.toContain("Teknik liderlik");
  });


  it("offers edit and publish for a draft, extend and close for an active period, results after closing", () => {
    const draft = renderToStaticMarkup(<PeriodDetailView {...data("draft")} tab="degerlendirmeler" />);
    expect(draft).toContain('href="/donemler/p1/duzenle"');
    expect(draft).toContain("Yayımla");
    expect(draft).not.toContain("Süreyi uzat");

    const active = renderToStaticMarkup(
      <PeriodDetailView {...data("active")} tab="degerlendirmeler" reminderButton={<button>Toplu hatırlat</button>} />,
    );
    expect(active).toContain("Süreyi uzat");
    // Prototype wording for an open period (032 EK 1).
    expect(active).toContain("Doldurmayı kapat");
    expect(active).not.toContain("Dönemi kapat");
    expect(active).toContain("Toplu hatırlat");
    expect(active).not.toContain('href="/donemler/p1/sonuclar"');

    const noPermission = renderToStaticMarkup(<PeriodDetailView {...data("active", false)} tab="degerlendirmeler" />);
    expect(noPermission).not.toContain("Süreyi uzat");
    expect(noPermission).not.toContain("Doldurmayı kapat");

    const closed = renderToStaticMarkup(<PeriodDetailView {...data("closed")} tab="degerlendirmeler" />);
    expect(closed).toContain('href="/donemler/p1/sonuclar"');
    expect(closed).not.toContain("Dönemi kapat");
  });

  it("shows results for approved and published periods and no action for unknown status", () => {
    for (const status of ["approved", "published"] as const) {
      const html = renderToStaticMarkup(<PeriodDetailView {...data(status)} tab="degerlendirmeler" />);
      expect(html).toContain('href="/donemler/p1/sonuclar"');
      expect(html).not.toContain("Düzenle");
      expect(html).not.toContain('href="/donemler/p1/sorular"');
    }

    const unknown = renderToStaticMarkup(
      <PeriodDetailView {...data("unknown" as PeriodDetailData["period"]["status"])} tab="degerlendirmeler" />,
    );
    expect(unknown).toContain("Bilinmiyor");
    expect(unknown).not.toContain('href="/donemler/p1/sonuclar"');
    expect(unknown).not.toContain("Dönemi kapat");
  });

  it("allows closing an import draft only with update permission and hides edit for peer imports", () => {
    const importDraft = data("draft");
    importDraft.period.source = "baseline_inventory";
    const allowed = renderToStaticMarkup(
      <PeriodDetailView {...importDraft} tab="degerlendirmeler" />,
    );
    expect(allowed).toContain("Dönemi kapat");

    const denied = renderToStaticMarkup(
      <PeriodDetailView {...importDraft} canUpdatePeriods={false} tab="degerlendirmeler" />,
    );
    expect(denied).not.toContain("Dönemi kapat");

    const peerDraft = data("draft");
    peerDraft.period.source = "peer_import";
    const peer = renderToStaticMarkup(<PeriodDetailView {...peerDraft} tab="degerlendirmeler" />);
    expect(peer).not.toContain('href="/donemler/p1/duzenle"');
    expect(peer).toContain('href="/donemler/p1/sorular"');
  });

  it("uses the inventory answers route instead of assignment management", () => {
    const inventory = data("active");
    inventory.period.source = "end_inventory";
    const html = renderToStaticMarkup(<PeriodDetailView {...inventory} tab="atamalar" />);
    expect(html).toContain('href="/donemler/p1/cevaplar"');
    expect(html).toContain("Cevapları görüntüle");
    expect(html).not.toContain("Atamaları yönet");
  });

  it("shows empty states when there are no assignments", () => {
    const empty = data("draft");
    empty.assignments = [];
    const evaluations = renderToStaticMarkup(
      <PeriodDetailView {...empty} tab="degerlendirmeler" />,
    );
    expect(evaluations).toContain("Henüz atama yok");

    const completion = renderToStaticMarkup(<PeriodDetailView {...empty} tab="tamamlanma" />);
    expect(completion).toContain("Henüz atama yok");
    expect(completion).toContain('href="/donemler/p1/atamalar"');
  });

  // Efe (23 Ara): Atamalar tab revised: big total, relation cards with share, completion and pairs.
  it("shows the assignment total and one card per relation group, with the manage button", () => {
    const full = data("active");
    full.assignments = [
      ...full.assignments,
      { id: "a3", raterId: "m1", raterName: "Mentor", rateeId: "u1", rateeName: "Ali Can", raterType: "mentor", status: "completed", displayStatus: "completed", durationMs: null },
      { id: "a4", raterId: "u1", raterName: "Ali Can", rateeId: "m1", rateeName: "Mentor", raterType: "member_to_mentor", status: "pending", displayStatus: "pending", durationMs: null },
    ];
    const html = renderToStaticMarkup(<PeriodDetailView {...full} tab="atamalar" />);
    const shown = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(shown).toContain("4 etkin atama");
    expect(shown).toContain("2/4 tamamlandı · %50");
    expect([...html.matchAll(/data-group="(\w+)"/g)].map((match) => match[1])).toEqual(["self", "teammate", "mentor"]);
    expect(shown).toContain("Mentor ↔ Üye Toplam içinde %50 1 / 1");
    expect(shown).toContain("Mentor → Üye 1");
    expect(shown).toContain("Üye → Mentor 1");
    expect(shown).toContain("Tamamlanan 1/2 · %50");
    expect(html).toContain('aria-label="Öz tamamlanan"');
    expect(html).toMatch(/href="\/donemler\/p1\/atamalar"[^>]*>Atamaları yönet/);
    expect(html).not.toMatch(/#[0-9a-f]{3,6}/i);
  });

  it("shows a clear empty state with the manage button when the period has no assignments", () => {
    const empty = data("active");
    empty.assignments = [];
    const html = renderToStaticMarkup(<PeriodDetailView {...empty} tab="atamalar" />);
    expect(html).toContain("Henüz atama yok");
    expect(html).toContain("Bu dönemde etkin atama yok.");
    expect(html).toMatch(/href="\/donemler\/p1\/atamalar"[^>]*>Atamaları yönet/);
  });

  it("lists people with missing forms first on the completion tab", () => {
    const html = renderToStaticMarkup(<PeriodDetailView {...data("active")} tab="tamamlanma" />);
    expect(html.indexOf("Cem Su")).toBeLessThan(html.indexOf("Ali Can"));
  });

  it("writes the rules from the code constants", () => {
    const html = renderToStaticMarkup(<PeriodDetailView {...data("active")} tab="kurallar" />);
    expect(html).toContain(`en fazla ${MAX_EXTENSION_BUSINESS_DAYS} iş günü`);
    // Değerlendirici sayısı şartı kalktı (PO, 22 Aralık 2026); kimlik gizliliği kuralı yazılır.
    expect(html).not.toMatch(/en az \d+ farklı kişi/);
    expect(html).toContain("değerlendirici sayısı şartı yoktur");
  });

  it("shows the question count and the questions link on the forms tab", () => {
    const html = renderToStaticMarkup(<PeriodDetailView {...data("draft")} tab="formlar" questionCount={12} />);
    expect(html).toContain("12 soru");
    expect(html).toContain('href="/donemler/p1/sorular"');
  });
});
