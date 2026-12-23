import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { InventoryPeriodView, type InventoryPeriodViewProps } from "./inventory-period-view";

// Server Actions are not called while rendering.
vi.mock("./actions", () => ({}));

const ID = "5eed3000-0000-4000-8000-0000000000a1";

function render(overrides: Partial<InventoryPeriodViewProps> = {}, period: Partial<InventoryPeriodViewProps["period"]> = {}) {
  return renderToStaticMarkup(
    <InventoryPeriodView
      period={{
        id: ID,
        source: "baseline_inventory",
        status: "closed",
        startsAt: "2026-11-16T06:00:00.000Z",
        endsAt: "2026-11-23T20:59:00.000Z",
        iteration: { id: 7, name: "Güz 2026" },
        ...period,
      }}
      participantCount={42}
      canUpdatePeriods
      {...overrides}
    />,
  );
}

describe("InventoryPeriodView", () => {
  it("shows the back link, title, subtitle, status pill and stat cards", () => {
    const html = render();
    expect(html).toContain('href="/donemler?donem=7"');
    expect(html).toContain("Değerlendirme dönemleri");
    expect(html).toMatch(/<h1[^>]*>.*Program geneli • Başlangıç envanteri.*<\/h1>/);
    expect(html).toContain("Program başı envanteri");
    expect(html).toContain('data-slot="inventory-status-pill"');
    expect(html).toContain("Kapandı");
    for (const label of ["Başlangıç", "Bitiş", "Kapsam"]) {
      expect(html).toContain(`>${label}</dt>`);
    }
    expect(html).toContain(">16.11.2026<");
    expect(html).toContain(">09:00<");
    expect(html).toContain(">23.11.2026<");
    expect(html).toContain(">23:59<");
    expect(html).toContain(">42<");
    expect(html).toContain("program katılımcısı");
    // Efe (23 Ara): no "Form sürümü" card; the three cards fill one row.
    expect(html).not.toContain("Form sürümü</dt>");
    expect(html).not.toContain(">v1<");
    expect(html).toMatch(/<dl class="grid gap-4 sm:grid-cols-3">/);
  });

  it("shows the inventory record card with its link", () => {
    const html = render();
    expect(html).toContain("Envanter kaydı");
    expect(html).toContain("Başlangıç ve bitiş envanteri aynı form sürümünü kullanır.");
    expect(html).toContain(`href="/donemler/${ID}/cevaplar"`);
    expect(html).toContain("Envanter kayıtlarını aç");
  });

  it("names the end inventory", () => {
    const html = render({}, { source: "end_inventory" });
    expect(html).toContain("Program geneli • Bitiş envanteri");
    expect(html).toContain("Program sonu envanteri");
  });

  it("shows one action for the status", () => {
    expect(render()).toContain(`href="/donemler/${ID}/sonuclar"`);
    const draft = render({}, { status: "draft" });
    expect(draft).toContain(`href="/donemler/${ID}/duzenle"`);
    expect(draft).not.toContain("/sonuclar");
    expect(render({}, { status: "active" })).toContain("Doldurmayı kapat");
    expect(render({ canUpdatePeriods: false }, { status: "active" })).not.toContain("Doldurmayı kapat");
    const published = render({ unpublishButton: <button type="button">Yayından kaldır</button> }, { status: "published" });
    expect(published).toContain("Yayından kaldır");
    expect(published).toContain("Yayımlandı");
    expect(published).not.toContain("/sonuclar\"");
  });
});
