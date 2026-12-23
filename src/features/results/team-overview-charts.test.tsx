import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RING_COLORS, TeamTasksChart, teamRings } from "./team-overview-charts";
import type { TeamBar } from "./team-overview-data";

const bar = (teamId: number, name: string, completed: number, assigned: number): TeamBar => ({
  teamId,
  name,
  completed,
  remaining: assigned - completed,
  percent: assigned === 0 ? null : Math.round((completed / assigned) * 100),
});
const BARS = [bar(1, "Divizyon Günlüğü", 396, 630), bar(3, "Marketplace", 281, 405), bar(4, "Program İzleme", 524, 630), bar(2, "360° Değerlendirme", 414, 450)];

describe("Ekiplerin görevleri: iç içe halkalar (Efe 23 Ara)", () => {
  it("puts the highest rate outermost, steps inwards, one theme colour per ring", () => {
    const rings = teamRings(BARS);
    expect(rings.map((ring) => `${ring.name} %${ring.percent}`)).toEqual([
      "360° Değerlendirme %92",
      "Program İzleme %83",
      "Marketplace %69",
      "Divizyon Günlüğü %63",
    ]);
    expect(rings.map((ring) => ring.length)).toEqual([92, 83, 69, 63]);
    for (let i = 1; i < rings.length; i += 1) {
      expect(rings[i].radius).toBeLessThan(rings[i - 1].radius - rings[i].thickness);
    }
    // The colour is the team's own (by id), not its place: another order gives the same colours.
    const colorOf = (list: typeof rings) => Object.fromEntries(list.map((ring) => [ring.name, ring.color]));
    expect(colorOf(rings)["Divizyon Günlüğü"]).toBe("var(--type-progress)");
    expect(new Set(rings.map((ring) => ring.color)).size).toBe(4);
    expect(colorOf(teamRings([bar(1, "Divizyon Günlüğü", 630, 630), ...BARS.slice(1)]))).toEqual(colorOf(rings));
    expect(new Set(RING_COLORS).size).toBe(RING_COLORS.length);
    expect(rings.map((ring) => ring.delay)).toEqual([0, 0.1, 0.2, 0.3].map((share) => `calc(var(--chart-enter-duration) * ${share})`));
  });

  it("thins the rings for many teams and keeps them inside the chart", () => {
    const many = teamRings(Array.from({ length: 8 }, (_, i) => bar(i + 1, `Ekip ${i + 1}`, i, 8)));
    const one = teamRings([bar(1, "Tek", 1, 2)]);
    expect(many[0].thickness).toBeLessThan(one[0].thickness);
    expect(many.at(-1)!.radius - many.at(-1)!.thickness / 2).toBeGreaterThan(0);
    // Nine teams: the ninth repeats the first colour.
    expect(teamRings(Array.from({ length: 9 }, (_, i) => bar(i + 1, `E${i}`, 9 - i, 10)))[8].color).toBe(RING_COLORS[0]);
    // A team without tasks has an empty ring and a dash.
    expect(teamRings([bar(1, "Boş", 0, 0)])[0]).toMatchObject({ percent: null, length: 0 });
  });

  it("draws the rate on the track, the label at the ring start, names and counts in the legend", () => {
    const html = renderToStaticMarkup(<TeamTasksChart bars={BARS} />);
    expect(html).toMatch(/stroke-dasharray="92 100"[^>]*class="overview-ring"[^>]*style="animation-delay:calc\(var\(--chart-enter-duration\) \* 0\)"/);
    expect(html).toContain("%63</text>");
    expect(html).toContain("animation-delay:calc(var(--chart-enter-duration) * 1.3)");
    expect(html).toContain("<title>Divizyon Günlüğü: 396/630 görev</title>");
    expect(html).toContain("aria-label=\"Ekiplerin tamamlanma oranı: 360° Değerlendirme %92, 414/450;");
    expect(html).toContain(">396/630</span>");
    // Legend swatch in the ring's colour; the track stays neutral.
    expect(html).toContain('style="background:var(--type-self)"');
    expect(html).toContain('stroke="var(--bg-muted)"');
    // Only theme tokens.
    expect(html).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect(renderToStaticMarkup(<TeamTasksChart bars={[]} />)).toContain("Bu seçimde ekip yok.");
  });

  it("has eight distinct ring colours, each visible on the cream and the dark card (each theme's own values)", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    const block = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("\n}", css.indexOf(`${selector} {`)));
    const dark = block(".dark");
    const root = block(":root");
    const hexOf = (scope: string, name: string) => scope.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? null;
    const darkHex = (token: string) => hexOf(dark, token) ?? hexOf(root, token);
    const channel = (hex: string, i: number) => {
      const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const lum = (hex: string) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const cream = hexOf(root, "--bg-surface")!;
    const darkCard = hexOf(dark, "--bg-surface")!;
    const lightValues = RING_COLORS.map((color) => hexOf(root, color.slice(4, -1)));
    const values = RING_COLORS.map((color) => darkHex(color.slice(4, -1)));
    expect(lightValues.every(Boolean)).toBe(true);
    expect(values).toHaveLength(8);
    expect(values.every(Boolean)).toBe(true);
    expect(new Set(values.map((v) => v!.toLowerCase())).size).toBe(8);
    // The amber is the lightest (1.9:1 on the light card); values are always written next to the shape.
    values.forEach((value, index) => {
      expect(ratio(lightValues[index]!, cream)).toBeGreaterThanOrEqual(1.9);
      expect(ratio(value!, darkCard)).toBeGreaterThanOrEqual(3);
    });
    expect(RING_COLORS).not.toContain("var(--chart-peer)");
    expect(RING_COLORS).not.toContain("var(--status-warning-fg)");
  });

  it("uses the page theme's own tones for arcs and legend squares (no dark scope)", () => {
    const html = renderToStaticMarkup(<TeamTasksChart bars={BARS} />);
    expect(html).toContain('class="overview-ring"');
    expect(html).not.toMatch(/class="[^"]*\bdark\b/);
  });

  it("shares one entry time (--chart-enter-duration) and has no animation with prefers-reduced-motion", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toContain("@keyframes overview-ring");
    expect(css).toMatch(/\.overview-ring\s*\{[^}]*overview-ring var\(--chart-enter-duration\)/);
    expect(css).toMatch(/\.overview-area-rise \.recharts-area\s*\{[^}]*var\(--chart-enter-duration\)/);
    expect(css).toMatch(/--chart-enter-duration: 2400ms;/);
    expect(css).not.toContain("overview-bar-rise");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.overview-area-rise \.recharts-area,\s*\.overview-ring,\s*\.overview-ring-label,[\s\S]*?animation: none !important;/,
    );
  });
});
