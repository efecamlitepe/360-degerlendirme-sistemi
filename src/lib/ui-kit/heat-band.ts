// Colour step of a 1–5 score, the one heat scale of the project. Scores gather between 3 and 4,5, so half point
// steps are told apart more easily than one smooth scale. Colours: `--heat-1…7` in globals.css.

/** Lowest score of each step; the last step includes 5. */
export const HEAT_BANDS = [
  { from: 1, label: "1–1,9" },
  { from: 2, label: "2–2,4" },
  { from: 2.5, label: "2,5–2,9" },
  { from: 3, label: "3–3,4" },
  { from: 3.5, label: "3,5–3,9" },
  { from: 4, label: "4–4,4" },
  { from: 4.5, label: "4,5–5" },
] as const;

/** 1–7, from the shown one decimal score, so two equal numbers never have different colours. */
export function heatBand(score: number): number {
  const shown = Math.round(score * 10) / 10;
  return Math.max(1, HEAT_BANDS.filter((band) => shown >= band.from).length);
}

export function heatBandStyle(band: number): { background: string; color: string } {
  return { background: `var(--heat-${band})`, color: `var(--heat-${band}-text)` };
}
