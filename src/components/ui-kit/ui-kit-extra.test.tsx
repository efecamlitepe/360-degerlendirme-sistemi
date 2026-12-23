import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ChangeBars, formatSignedOne } from "./change-bars";
import { changeSolid, Heatmap, scoreTint } from "./heatmap";
import { ScoreBar } from "./score-bar";

describe("formatSignedOne", () => {
  it("işaretli bir ondalık yazar", () => {
    expect(formatSignedOne(0.44)).toBe("+0,4");
    expect(formatSignedOne(-0.26)).toBe("−0,3");
    expect(formatSignedOne(0)).toBe("0,0");
  });
});

describe("tints", () => {
  it("boş değeri nötr, artışı yeşil, düşüşü kırmızı boyar", () => {
    expect(changeSolid(0.3).background).toContain("--status-success-fg");
    expect(changeSolid(-0.3)).toEqual({ background: expect.stringContaining("--status-error-fg"), color: "var(--text-primary)" });
    expect(changeSolid(0)).toEqual({ background: "var(--bg-card)" });
    expect(scoreTint(null)).toEqual({ background: "var(--bg-card)" });
    expect(scoreTint(4)).toEqual({ background: "var(--heat-6)", color: "var(--heat-6-text)" });
  });
});

describe("bileşenler", () => {
  it("ScoreBar puansızda — yazar, çubuk çizmez", () => {
    const html = renderToStaticMarkup(<ScoreBar label="İletişim" score={null} />);
    expect(html).toContain("—");
    expect(html).not.toContain("width:");
  });

  it("ScoreBar ortalama işaretini ve farkı yalnız ortalama verilince gösterir", () => {
    const reference = { value: 3.2, label: "Yetkinlik ortalaması" };
    const above = renderToStaticMarkup(<ScoreBar label="İletişim" score={3.4} reference={reference} layout="stacked" rise />);
    expect(above).toContain("+0,2");
    expect(above).toContain('title="Yetkinlik ortalaması: 3,2"');
    expect(above).toContain("overview-meter-rise");
    expect(renderToStaticMarkup(<ScoreBar label="İletişim" score={3} reference={reference} />)).toContain("−0,2");
    expect(renderToStaticMarkup(<ScoreBar label="İletişim" score={3.21} reference={reference} />)).toContain(">0,0<");
    const plain = renderToStaticMarkup(<ScoreBar label="İletişim" score={3.4} />);
    expect(plain).not.toContain("ile fark");
    expect(plain).not.toContain("overview-meter-rise");
    expect(plain).toContain('title="İletişim"');
  });

  it("ChangeBars farkı olmayanı atlar", () => {
    const html = renderToStaticMarkup(
      <ChangeBars items={[{ label: "A", difference: 0.5 }, { label: "B", difference: null }]} />,
    );
    expect(html).toContain("+0,5");
    expect(html).not.toContain(">B<");
  });

  it("Heatmap tablo olarak çizer", () => {
    const html = renderToStaticMarkup(
      <Heatmap caption="t" columns={["X"]} rows={[{ key: "r", label: "Satır", cells: [{ text: "+0,2", background: "red" }] }]} />,
    );
    expect(html).toContain("<table");
    expect(html).toContain("+0,2");
  });
});
