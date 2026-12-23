import { COMPARE_COLORS, DELTA_FILLS } from "@/lib/ui-kit/chart-colors";

/** Colours of the two sides: "first" and "second" choice, not an evaluator type. Every mark also has a label or a legend. */
export const SIDE_COLORS = COMPARE_COLORS;

/** Position on the 0–5 score axis; the axis is never cropped (design-rules §7). */
export function scorePercent(score: number): number {
  return Math.min(100, Math.max(0, (score / 5) * 100));
}
export const SCORE_TICKS = [0, 1, 2, 3, 4, 5] as const;

/**
 * Efe (23 Ara): the two dots of a comparison sat on each other on the full 0–5 axis (3,44 vs 3,50).
 * The axis now zooms in to the data: a 0,1 / 0,25 / 0,5 step, the range rounded outwards with some room
 * on both ends ("3,3–3,6"); a wide spread falls back to the full 0–5. The view writes the scale note.
 */
export type ScoreScale = {
  min: number;
  max: number;
  ticks: number[];
  /** False on the full 0–5 axis. */
  zoomed: boolean;
  /** Position on this axis, 0–100. */
  percent: (score: number) => number;
  /** "3,3–3,6" (or "0–5"). */
  label: string;
};

const SCALE_STEPS = [0.1, 0.25, 0.5] as const;
const round2 = (value: number) => Math.round(value * 100) / 100;
const scaleNumber = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 2, minimumFractionDigits: value % 1 === 0 ? 0 : 1 });

function scaleOf(min: number, max: number, step: number, zoomed: boolean): ScoreScale {
  const ticks: number[] = [];
  for (let tick = min; tick <= max + 1e-9; tick += step) ticks.push(round2(tick));
  return {
    min,
    max,
    ticks,
    zoomed,
    percent: (score) => Math.min(100, Math.max(0, ((score - min) / (max - min)) * 100)),
    label: `${scaleNumber(min)}–${scaleNumber(max)}`,
  };
}

export const FULL_SCORE_SCALE = scaleOf(0, 5, 1, false);

/** A tick label: "3,4", "3,25", "4". */
export function formatScaleTick(tick: number): string {
  return tick.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

export function scoreScale(values: readonly (number | null | undefined)[]): ScoreScale {
  const known = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (known.length === 0) return FULL_SCORE_SCALE;
  const low = Math.min(...known);
  const high = Math.max(...known);
  const span = high - low;
  const step = SCALE_STEPS.find((candidate) => span / candidate <= 3) ?? 1;
  let min = Math.floor(round2(low / step)) * step;
  let max = Math.ceil(round2(high / step)) * step;
  // Room around the dots: at least ~0,3 of a step on each side.
  if (low - min < step * 0.3) min -= step;
  if (max - high < step * 0.3) max += step;
  min = Math.max(0, round2(min));
  max = Math.min(5, round2(max));
  if (max - min >= 3) return FULL_SCORE_SCALE;
  return scaleOf(min, max, step, true);
}

/**
 * CSS left positions of a pair of dots: their true places, but at least ~24px apart around their
 * middle, so two close scores never sit on each other (the labels still say the true values).
 */
export function pairLefts(scale: ScoreScale, low: number, high: number): { low: string; high: string } {
  const lowAt = scale.percent(low);
  const highAt = scale.percent(high);
  const middle = (lowAt + highAt) / 2;
  return {
    low: `min(${lowAt}%, calc(${middle}% - 12px))`,
    high: `max(${highAt}%, calc(${middle}% + 12px))`,
  };
}

/** Colour of the line between the dots when the change is progress (same subject): up green, down red. */
export function changeLineColor(first: number | null, second: number | null, judged: boolean): string {
  if (!judged || first === null || second === null || first === second) return DELTA_FILLS.same;
  return second > first ? DELTA_FILLS.up : DELTA_FILLS.down;
}

/** Both sides at the same score: one dot, half and half, instead of one hiding the other. */
export const BOTH_SIDES = `linear-gradient(90deg, ${SIDE_COLORS.first} 50%, ${SIDE_COLORS.second} 50%)`;
