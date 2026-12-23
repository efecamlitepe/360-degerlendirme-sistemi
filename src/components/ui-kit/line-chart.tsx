import { cn } from "cn";

export type LineSeries = {
  name: string;
  /** CSS colour (token). */
  color: string;
  /** One value per label; null breaks the line (missing data is not drawn as 0). */
  values: readonly (number | null)[];
  dashed?: boolean;
  /** false: a reference line without point markers. */
  dots?: boolean;
};

type LineChartProps = {
  labels: readonly string[];
  series: readonly LineSeries[];
  /** Accessible name of the chart. */
  label: string;
  min?: number;
  max?: number;
  width?: number;
  height?: number;
  className?: string;
};

const PAD = { top: 16, right: 16, bottom: 28, left: 32 };

/** Small multi-series SVG line chart (prototype `lineChart`). Server-safe, no JavaScript. */
export function LineChart({
  labels,
  series,
  label,
  min = 1,
  max = 5,
  width = 340,
  height = 190,
  className,
}: LineChartProps) {
  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const x = (index: number) => PAD.left + (labels.length <= 1 ? innerW / 2 : (index / (labels.length - 1)) * innerW);
  const y = (value: number) => PAD.top + (1 - (Math.min(max, Math.max(min, value)) - min) / (max - min)) * innerH;
  const ticks = Array.from({ length: Math.floor(max - min) + 1 }, (_, index) => min + index);

  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} className={cn("w-full", className)}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--border-default)" />
          <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={12} fill="var(--text-secondary)">
            {tick}
          </text>
        </g>
      ))}
      {labels.map((text, index) => (
        <text key={text + index} x={x(index)} y={height - 8} textAnchor="middle" fontSize={12} fill="var(--text-secondary)">
          {text}
        </text>
      ))}
      {series.map((line) => {
        // Split into runs of consecutive values so a null breaks the line.
        const runs: { index: number; value: number }[][] = [];
        let run: { index: number; value: number }[] = [];
        line.values.forEach((value, index) => {
          if (value === null || !Number.isFinite(value)) {
            if (run.length) runs.push(run);
            run = [];
          } else run.push({ index, value });
        });
        if (run.length) runs.push(run);
        return (
          <g key={line.name}>
            {runs.map((points, runIndex) => (
              <polyline
                key={runIndex}
                fill="none"
                stroke={line.color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeDasharray={line.dashed ? "5 4" : undefined}
                points={points.map((p) => `${x(p.index)},${y(p.value)}`).join(" ")}
              />
            ))}
            {line.dots !== false && runs.flat().map((p) => (
              <circle key={p.index} cx={x(p.index)} cy={y(p.value)} r={4} fill="var(--bg-surface)" stroke={line.color} strokeWidth={2}>
                <title>{`${line.name} · ${labels[p.index]}: ${p.value.toFixed(1).replace(".", ",")}`}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
