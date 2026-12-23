import { describe, expect, it } from "vitest";

import { changeLineColor, FULL_SCORE_SCALE, pairLefts, scoreScale } from "./side-style";

describe("scoreScale (Efe 23 Ara: the axis zooms in to the data)", () => {
  it("zooms the summary pair to 3,4–3,6 with 0,1 ticks", () => {
    const scale = scoreScale([3.44, 3.5]);
    expect(scale).toMatchObject({ min: 3.4, max: 3.6, zoomed: true, label: "3,4–3,6" });
    expect(scale.ticks).toEqual([3.4, 3.5, 3.6]);
    expect(Math.round(scale.percent(3.44))).toBe(20);
    expect(Math.round(scale.percent(3.5))).toBe(50);
  });

  it("gives the competency rows one shared 3,3–3,6 axis", () => {
    const scale = scoreScale([3.37, 3.51, 3.41, 3.44, 3.48, 3.5, 3.49, 3.5]);
    expect(scale.label).toBe("3,3–3,6");
    expect(scale.ticks).toEqual([3.3, 3.4, 3.5, 3.6]);
  });

  it("uses a wider step for a wider spread and the full 0–5 for a very wide one or no data", () => {
    expect(scoreScale([2.9, 3.6]).ticks).toEqual([2.75, 3, 3.25, 3.5, 3.75]);
    expect(scoreScale([1.2, 4.6])).toBe(FULL_SCORE_SCALE);
    expect(scoreScale([null, undefined])).toBe(FULL_SCORE_SCALE);
    expect(FULL_SCORE_SCALE.label).toBe("0–5");
    // Never outside 0–5.
    expect(scoreScale([4.95, 5]).max).toBe(5);
  });

  it("keeps two close dots at least 24px apart and colours the line by direction", () => {
    const scale = scoreScale([3.49, 3.5]);
    const lefts = pairLefts(scale, 3.49, 3.5);
    expect(lefts.low).toMatch(/^min\([\d.]+%, calc\([\d.]+% - 12px\)\)$/);
    expect(lefts.high).toMatch(/^max\([\d.]+%, calc\([\d.]+% \+ 12px\)\)$/);
    expect(changeLineColor(3.44, 3.5, true)).toContain("--status-success-fg");
    expect(changeLineColor(3.5, 3.44, true)).toContain("--status-error-fg");
    expect(changeLineColor(3.44, 3.5, false)).toBe("var(--text-secondary)");
  });
});
