"use client";

// US 3.3.5 (AC2) – one relation's competency scores of the chosen periods in
// one chart, one look per period. The same numbers are in the table under it,
// so the chart is one image for screen readers (role="img"). Design rules
// section 7: horizontal bars, legend on top, value next to every bar, 0–5 axis,
// no tooltip (a hidden score must not appear anywhere).
// Renk kararı bekliyor: design rules section 7 fixes self/peer/lead colours to
// relations, so periods use steps of one hue (the heat scale), lighter = older;
// periods 4 and 5 also get a dashed edge.

import { Bar, BarChart, CartesianGrid, Rectangle, XAxis, YAxis } from "recharts";
import type { BarShapeProps } from "recharts";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import { formatScore } from "./calculate-results";
import type { MyRelationStatus } from "./load-my-results";

export type ProgressChartRow = {
  name: string;
  /**
   * Optional second text under the name, e.g. the change "+0,4 Artış" on the
   * comparison page. Wrapped to fit the name column, so it is never cut off.
   */
  note?: string;
  /** One per period, in legend order. */
  cells: { status: MyRelationStatus; score: number | null }[];
};

const BAR_SIZE = 12;
const BAR_RADIUS: [number, number, number, number] = [0, 4, 4, 0];
const BAR_GAP = 3;
const GROUP_GAP = 14;
const CHART_EXTRA_HEIGHT = 80;
const SCORE_TICKS = [0, 1, 2, 3, 4, 5];
/** Name column width (px). On a 360 px screen this leaves the bars ~120 px. */
const CATEGORY_WIDTH = 160;
/** Row name and note text: 12 px font, 14 px line, ~22 characters per line in 160 px. */
const TICK_FONT_SIZE = 12;
const TICK_LINE_HEIGHT = 14;
const TICK_MAX_CHARS = 22;
const PERIOD_COLOR = "var(--chart-single)";
/** Heat steps of the periods, oldest first, for 1–5 shown periods. */
const PERIOD_STEPS = [[4], [3, 6], [2, 4, 6], [2, 3, 5, 6], [2, 3, 4, 5, 6]] as const;
const periodColor = (index: number, count: number) => {
  const steps = PERIOD_STEPS[Math.min(count, PERIOD_STEPS.length) - 1] ?? PERIOD_STEPS[0];
  return `var(--heat-${steps[Math.min(index, steps.length - 1)]})`;
};
/** From this period on, the edge is dashed. */
const DASHED_FROM = 3;

const keyOf = (index: number) => `p${index}`;

function periodStyle(index: number, count: number) {
  return {
    fill: periodColor(index, count),
    stroke: PERIOD_COLOR,
    strokeWidth: 1.5,
    strokeDasharray: index >= DASHED_FROM ? "3 2" : undefined,
  };
}

/** Legend mark: the same fill and edge as the period's bars. */
function PeriodLegendIcon({ index, count }: { index: number; count: number }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className="size-3 shrink-0">
      <rect x="0.75" y="0.75" width="10.5" height="10.5" rx="2" {...periodStyle(index, count)} />
    </svg>
  );
}

const DEFAULT_ARIA_LABEL =
  "Dönemlere göre yetkinlik puanları grafiği; ayrıntılar aşağıdaki tabloda";

export function MyProgressChart({
  periodTitles,
  rows,
  ariaLabel = DEFAULT_ARIA_LABEL,
}: {
  periodTitles: readonly string[];
  rows: readonly ProgressChartRow[];
  /** The chart's accessible name (role="img"); say what it shows. */
  ariaLabel?: string;
}) {
  const config: ChartConfig = Object.fromEntries(
    periodTitles.map((title, index) => [
      keyOf(index),
      { label: title, color: PERIOD_COLOR, icon: () => <PeriodLegendIcon index={index} count={periodTitles.length} /> },
    ]),
  );

  const data = rows.map((row) => ({
    name: row.name,
    row,
    ...Object.fromEntries(
      row.cells.map((cell, index) => [
        keyOf(index),
        // A hidden cell gets a zero-length bar, only so the note has a place.
        cell.status === "insufficient_responses" ? 0 : cell.score,
      ]),
    ),
  }));

  // Rows with a note get a wrapped, multi line name; each row is then at least
  // as tall as its text. Without notes (progress page) nothing changes.
  const hasNotes = rows.some((row) => row.note);
  const tickLines = rows.map((row) => tickLinesOf(row));
  const barsHeight =
    periodTitles.length * BAR_SIZE + (periodTitles.length - 1) * BAR_GAP + GROUP_GAP;
  const groupHeight = hasNotes
    ? Math.max(barsHeight, Math.max(...tickLines.map((lines) => lines.length)) * TICK_LINE_HEIGHT + GROUP_GAP)
    : barsHeight;

  return (
    <ChartContainer
      config={config}
      role="img"
      aria-label={ariaLabel}
      className="aspect-auto w-full"
      style={{ height: rows.length * groupHeight + CHART_EXTRA_HEIGHT }}
    >
      <BarChart
        data={data}
        layout="vertical"
        barGap={BAR_GAP}
        barCategoryGap={GROUP_GAP}
        margin={{ top: 0, right: 48, bottom: 0, left: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid horizontal={false} />
        <XAxis type="number" domain={[0, 5]} ticks={SCORE_TICKS} allowDataOverflow={false} />
        <YAxis
          type="category"
          dataKey="name"
          width={CATEGORY_WIDTH}
          tickLine={false}
          axisLine={false}
          {...(hasNotes
            ? {
                tick: (props: TickProps) => (
                  <WrappedTick {...props} lines={tickLines[props.index ?? -1] ?? []} />
                ),
              }
            : {})}
        />
        <ChartLegend
          verticalAlign="top"
          // Period order (oldest first); recharts sorts by name by default.
          itemSorter={(item) => Number(String(item.dataKey).slice(1))}
          content={<ChartLegendContent verticalAlign="top" />}
        />
        {periodTitles.map((_, index) => (
          <Bar
            key={keyOf(index)}
            dataKey={keyOf(index)}
            name={keyOf(index)}
            fill={PERIOD_COLOR}
            barSize={BAR_SIZE}
            isAnimationActive={false}
            shape={(props: BarShapeProps) => <PeriodBar {...props} periodIndex={index} />}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

type TickProps = { x?: number | string; y?: number | string; index?: number };

/** Name and note lines of a row, each at most TICK_MAX_CHARS long (word wrap). */
function tickLinesOf(row: ProgressChartRow): string[] {
  return [row.name, row.note]
    .filter((text): text is string => Boolean(text))
    .flatMap((text) => wrapWords(text, TICK_MAX_CHARS));
}

function wrapWords(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= maxChars) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

/** Row name tick on several lines, right aligned and centred on the row. */
function WrappedTick({ x, y, lines }: TickProps & { lines: readonly string[] }) {
  const left = Number(x ?? 0);
  const middle = Number(y ?? 0);
  const top = middle - ((lines.length - 1) * TICK_LINE_HEIGHT) / 2;
  return (
    <text
      x={left}
      y={top}
      textAnchor="end"
      fontSize={TICK_FONT_SIZE}
      dominantBaseline="central"
      fill="var(--text-secondary)"
    >
      {lines.map((line, index) => (
        <tspan key={index} x={left - 4} dy={index === 0 ? 0 : TICK_LINE_HEIGHT}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** One bar with its value next to it, or the "Yeterli yanıt yok" note. */
function PeriodBar({ periodIndex, ...props }: BarShapeProps & { periodIndex: number }) {
  const row = (props.payload as { row?: ProgressChartRow } | undefined)?.row;
  const cell = row?.cells[periodIndex];
  if (!row || !cell) return null;

  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  const width = Number(props.width ?? 0);
  const height = Number(props.height ?? 0);
  const textY = y + height / 2;

  if (cell.status === "insufficient_responses") {
    return (
      <text x={x + 4} y={textY} dominantBaseline="central" fontSize={12} fill="var(--text-secondary)">
        {SYSTEM_MESSAGES.insufficientResponses}
      </text>
    );
  }
  if (cell.score === null) return null;

  return (
    <g>
      <Rectangle
        x={x}
        y={y}
        width={width}
        height={height}
        radius={BAR_RADIUS}
        {...periodStyle(periodIndex, row.cells.length)}
      />
      <text
        x={x + width + 6}
        y={textY}
        dominantBaseline="central"
        fontSize={12}
        fill="var(--text-primary)"
        className="tabular-nums"
      >
        {formatScore(cell.score)}
      </text>
    </g>
  );
}
