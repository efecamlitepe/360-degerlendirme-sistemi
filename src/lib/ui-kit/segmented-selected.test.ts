import { describe, expect, it } from "vitest";

import { segmentedButtonClass } from "./segmented";

describe("segmentedButtonClass (Efe 23 Ara: seçili segment sarı)", () => {
  it("paints the selected button amber with the on-accent text, bold; the others stay plain", () => {
    const selected = segmentedButtonClass(true);
    expect(selected).toContain("bg-[var(--accent-default)]");
    expect(selected).toContain("text-[var(--text-on-accent)]");
    expect(selected).toContain("font-semibold");
    const plain = segmentedButtonClass(false);
    expect(plain).not.toContain("bg-[var(--accent-default)]");
    expect(plain).toContain("text-[var(--text-secondary)]");
  });
});
