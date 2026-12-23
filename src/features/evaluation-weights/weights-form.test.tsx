import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { savedFeedback, WeightsForm } from "./weights-form";

const onSave = async () => ({ ok: true as const, data: undefined });

describe("WeightsForm (Efe rev25)", () => {
  it("offers all six types, with no 'cannot be chosen' hints", () => {
    const html = renderToStaticMarkup(<WeightsForm editable onSave={onSave} />);
    for (const label of ["Öz değerlendirme", "Akran", "Mentor", "Başlangıç envanteri", "Bitiş envanteri", "Teknik değerlendirme"]) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain("genel puana dahil edilmez");
    expect(html).not.toContain("sisteme girilemiyor");
  });

  it("says next to the save button that an open period's scores are recalculated", () => {
    const html = renderToStaticMarkup(<WeightsForm editable saveRecalculates onSave={onSave} />);
    expect(html).toContain("Kaydedince bu dönemin puanları yeniden hesaplanır.");
    expect(renderToStaticMarkup(<WeightsForm editable onSave={onSave} />)).not.toContain("yeniden hesaplanır");
  });

  it("is read-only with the publishing lock message after the results are published", () => {
    const html = renderToStaticMarkup(
      <WeightsForm editable={false} lockedMessage="Sonuçlar yayımlandı, ağırlıklar kilitli." onSave={onSave} />,
    );
    expect(html).toContain("Sonuçlar yayımlandı, ağırlıklar kilitli.");
    expect(html).toMatch(/<fieldset disabled=""/);
    expect(html).not.toContain(">Kaydet<");
  });
});

describe("savedFeedback (rev25b)", () => {
  it("tells what happened to the scores", () => {
    expect(savedFeedback("done")).toEqual({ type: "success", message: "Ağırlıklar kaydedildi; dönemin puanları yeniden hesaplandı." });
    expect(savedFeedback("none")).toEqual({ type: "success", message: "Ağırlıklar kaydedildi." });
    expect(savedFeedback("failed").type).toBe("error");
  });
});

describe("WeightsForm inventory source select (karar #94)", () => {
  const options = {
    baseline_inventory: [{ id: "inv-b", label: "Başlangıç envanteri · Ekim" }],
    end_inventory: [],
  };

  it("shows a required period select under a checked inventory type, with the team's periods", () => {
    const html = renderToStaticMarkup(
      <WeightsForm
        editable
        saved={[{ evaluationType: "baseline_inventory", weight: 100, sourcePeriodId: null }]}
        inventoryOptions={options}
        onSave={onSave}
      />,
    );
    expect(html).toContain('id="weight-baseline_inventory-source"');
    expect(html).toContain("Başlangıç envanteri · Ekim");
    expect(html).toContain(">Envanter dönemi seç</option>");
    expect(html).toContain("Zorunlu:");
    // Unchecked inventory type: no select.
    expect(html).not.toContain('id="weight-end_inventory-source"');
  });

  it("disables an inventory type the team has no inventory period for, and says why", () => {
    const html = renderToStaticMarkup(<WeightsForm editable inventoryOptions={options} onSave={onSave} />);
    expect(html).toMatch(/<input id="weight-end_inventory-included" type="checkbox"[^>]*disabled=""/);
    expect(html).toContain("Bu ekibin bu türde envanter dönemi yok.");
    // The type with a period stays selectable.
    expect(html).not.toMatch(/<input id="weight-baseline_inventory-included" type="checkbox"[^>]*disabled=""/);
  });
});
