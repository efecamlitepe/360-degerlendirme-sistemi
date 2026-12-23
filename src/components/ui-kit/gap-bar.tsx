/** Half width (0–50) of a centred difference bar; `cap` reaches the full half. */
export function gapHalfWidth(gap: number, cap = 1.5): number {
  if (!Number.isFinite(gap) || cap <= 0) return 0;
  return Math.min(Math.abs(gap) / cap, 1) * 50;
}

/**
 * Centred difference bar (prototype "Öz – diğerleri"): positive grows right in the accent colour,
 * negative grows left in the info colour. `text` is the signed, formatted value.
 */
export function GapBar({ gap, text }: { gap: number | null; text: string }) {
  if (gap === null) return <span className="text-sm text-[var(--text-secondary)]">—</span>;
  const half = gapHalfWidth(gap);
  const positive = gap >= 0;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 flex-1 rounded-full bg-[var(--bg-muted)]" aria-hidden="true">
        <div className="absolute inset-y-[-3px] left-1/2 w-px bg-[var(--border-strong)]" />
        <div
          className="absolute inset-y-0 rounded-full"
          style={
            positive
              ? { left: "50%", width: `${half}%`, background: "var(--chart-single)" }
              : { right: "50%", width: `${half}%`, background: "var(--type-progress)" }
          }
        />
      </div>
      <b className="w-10 text-right text-sm text-[var(--text-primary)] tabular-nums">
        {text}
      </b>
    </div>
  );
}
