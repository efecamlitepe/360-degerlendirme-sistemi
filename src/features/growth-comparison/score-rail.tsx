// The two-dot score line of a comparison (Efe, 23 Ara): the axis zooms in to the scores (scoreScale, with a
// "Ölçek: x–y" note), close dots stay at least 24px apart (pairLefts) and the line between them is thick and,
// for the same subject, coloured by the change's direction. Shared by Gelişim karşılaştırması and the
// participant's Karşılaştırma.
import { formatScoreValue } from "@/features/results/comparison-shared";

import { BOTH_SIDES, changeLineColor, formatScaleTick, pairLefts, scoreScale, SIDE_COLORS, type ScoreScale } from "./side-style";

export function ScoreRail({ first, second, judged }: { first: number | null; second: number | null; judged: boolean }) {
  const scores = [first, second].filter((score) => score !== null);
  const [low, high] = [Math.min(...scores), Math.max(...scores)];
  // Efe (23 Ara): the axis zooms in to the two scores (scoreScale); close dots stay >= 24px apart.
  const scale = scoreScale(scores);
  const lefts = pairLefts(scale, low, high);
  const sameScore = scores.length === 2 && low === high;
  const leftOf = (score: number) =>
    scores.length < 2 || sameScore ? `${scale.percent(score)}%` : score === low ? lefts.low : lefts.high;
  return (
    <div aria-hidden="true" className="mx-2.5">
      <div className="relative h-2 rounded-[var(--radius-card)] bg-[var(--bg-muted)]">
        {scores.length === 2 && !sameScore ? (
          <span
            data-slot="change-line"
            className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full"
            style={{ left: lefts.low, right: `calc(100% - ${lefts.high})`, background: changeLineColor(first, second, judged) }}
          />
        ) : null}
        {(["first", "second"] as const).map((side) => {
          const score = side === "first" ? first : second;
          return score === null ? null : (
            <span
              key={side}
              className="absolute top-1/2 size-5 -translate-1/2 rounded-full border-2 border-[var(--bg-surface)]"
              style={{ left: leftOf(score), background: sameScore ? BOTH_SIDES : SIDE_COLORS[side] }}
            />
          );
        })}
      </div>
      <div className="relative mt-3 h-5 text-xs text-[var(--text-secondary)] tabular-nums">
        {scale.ticks.map((tick) => (
          <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${scale.percent(tick)}%` }}>
            {formatScaleTick(tick)}
          </span>
        ))}
      </div>
      {scale.zoomed ? <p className="mt-1 text-center text-xs text-[var(--text-secondary)]">Ölçek: {scale.label}</p> : null}
    </div>
  );
}

/**
 * One row's dumbbell on a shared axis (all rows use the same `scale`, so they stay comparable): the two
 * dots at least 24px apart, the values on their outer sides, the line coloured by the change when it is
 * progress. A missing side leaves one dot.
 */
export function ScoreDumbbell({
  first,
  second,
  scale,
  judged,
  format = formatScoreValue,
  values = true,
}: {
  first: number | null;
  second: number | null;
  scale: ScoreScale;
  judged: boolean;
  /** How the values are written (default two decimals, as on Gelişim karşılaştırması). */
  format?: (score: number) => string;
  /** False when the row writes the two values elsewhere: no numbers beside the dots, smaller side margins. */
  values?: boolean;
}) {
  const points = [
    { score: first, color: SIDE_COLORS.first },
    { score: second, color: SIDE_COLORS.second },
  ].flatMap((point) => (point.score === null ? [] : [{ ...point, score: point.score }]));
  if (points.length === 0) return <div className={values ? "mx-10 h-9" : "mx-2 h-9"} />;
  const low = Math.min(...points.map((point) => point.score));
  const high = Math.max(...points.map((point) => point.score));
  const pair = points.length === 2 && low !== high;
  const lefts = pair ? pairLefts(scale, low, high) : { low: `${scale.percent(low)}%`, high: `${scale.percent(high)}%` };
  return (
    <div aria-hidden="true" className={values ? "relative mx-10 h-9" : "relative mx-2 h-9"}>
      {scale.ticks.map((tick) => (
        <span key={tick} className="absolute inset-y-1 w-px bg-[var(--border-default)]" style={{ left: `${scale.percent(tick)}%` }} />
      ))}
      {pair ? (
        <span
          data-slot="change-line"
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full"
          style={{ left: lefts.low, right: `calc(100% - ${lefts.high})`, background: changeLineColor(first, second, judged) }}
        />
      ) : null}
      {(points.length === 2 && low === high ? [{ score: low, color: BOTH_SIDES }] : points).map((point) => (
        <span
          key={point.color}
          className="absolute top-1/2 size-4 -translate-1/2 rounded-full border-2 border-[var(--bg-surface)]"
          style={{ left: !pair ? `${scale.percent(point.score)}%` : point.score === low ? lefts.low : lefts.high, background: point.color }}
        />
      ))}
      {values ? (
        <span className="absolute top-1/2 -translate-y-1/2 pr-3 text-sm font-semibold tabular-nums" style={{ right: `calc(100% - ${lefts.low})` }}>
          {format(low)}
        </span>
      ) : null}
      {values && pair ? (
        <span className="absolute top-1/2 -translate-y-1/2 pl-3 text-sm font-semibold tabular-nums" style={{ left: lefts.high }}>
          {format(high)}
        </span>
      ) : null}
    </div>
  );
}

/** The shared axis's tick numbers, under a list of ScoreDumbbell rows (same side margins). */
export function ScoreAxis({ scale, values = true }: { scale: ScoreScale; values?: boolean }) {
  return (
    <div aria-hidden="true" className={values ? "relative mx-10 h-5" : "relative mx-2 h-5"}>
      {scale.ticks.map((tick) => (
        <span key={tick} className="absolute -translate-x-1/2 text-xs text-[var(--text-secondary)] tabular-nums" style={{ left: `${scale.percent(tick)}%` }}>
          {formatScaleTick(tick)}
        </span>
      ))}
    </div>
  );
}
