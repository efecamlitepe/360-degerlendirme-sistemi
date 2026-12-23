"use client";

// Efe (22 Ara, UI/UX revizesi "Genel bakış"): the overview's charts. Recharts through the
// project's ChartContainer, colours from the theme tokens (lib/ui-kit/chart-colors.ts). No tooltip: every value the chart shows is also written as text or in the table.
// Efe (23 Ara): on first load the areas rise from their base and the team rings fill from 0, one
// team a little after the other (CSS animations in globals.css, `overview-*`; none with
// prefers-reduced-motion). The DOM and the accessible names always hold the final values.
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, type ChartConfig } from "@/components/ui/chart";

import { enterDelay } from "@/lib/ui-kit/chart-enter";
import { AREA_OPACITY, SERIES_COLORS, teamColors } from "@/lib/ui-kit/chart-colors";

import type { CumulativePoint, TeamBar } from "./team-overview-data";

const config = {
  total: { label: "Tamamlanan", color: "var(--chart-single)" },
} satisfies ChartConfig;

/** Small decorative trend in the "Tamamlanan görev" card; the numbers are next to it. */
export function CompletedSparkline({ points }: { points: readonly CumulativePoint[] }) {
  if (points.length < 2) return null;
  return (
    <ChartContainer config={config} aria-hidden="true" className="overview-area-rise aspect-auto h-14 w-full">
      <AreaChart data={[...points]} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} accessibilityLayer={false}>
        <Area
          type="monotone"
          dataKey="total"
          stroke="var(--color-total)"
          strokeWidth={2}
          fill="var(--color-total)"
          fillOpacity={AREA_OPACITY}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}

/** "Tamamlanan görevler": completed tasks to date at the end of each of the last seven days. */
export function CompletedTrendChart({ points }: { points: readonly CumulativePoint[] }) {
  const description = points.map((point) => `${point.day} ${point.total}`).join(", ");
  return (
    <ChartContainer
      config={config}
      role="img"
      aria-label={`Son 7 günde tamamlanan görevler, birikimli: ${description}`}
      className="overview-area-rise aspect-auto h-60 w-full"
    >
      <AreaChart data={[...points]} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer={false}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} interval={0} tickMargin={8} />
        <YAxis allowDecimals={false} width={40} tickLine={false} axisLine={false} />
        <Area
          type="monotone"
          dataKey="total"
          stroke="var(--color-total)"
          strokeWidth={2}
          fill="var(--color-total)"
          fillOpacity={AREA_OPACITY}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}

/** Delay between two teams' rings as they fill, as a share of one ring's fill time. */
export const RING_STAGGER = 0.1;

const VIEW = 240;
const CENTER = VIEW / 2;
const OUTER = 112;
const INNER = 34;
/** Three quarters of a circle: from 12 o'clock clockwise to 9 o'clock; the top-left quarter holds the labels. */
const SWEEP = 270;

/** The shared category palette (lib/ui-kit/chart-colors.ts). */
export const RING_COLORS = SERIES_COLORS;

export type Ring = {
  name: string;
  completed: number;
  assigned: number;
  percent: number | null;
  radius: number;
  thickness: number;
  color: string;
  /** Rate on the 0–100 path length; 0 when the team has no tasks. */
  length: number;
  /** CSS animation delay. */
  delay: string;
};

/**
 * "Ekiplerin görevleri" as nested rings (Efe, 23 Ara): one ring per team, highest rate outermost so
 * the rings step inwards; the colour belongs to the team, not to its place (teamColors); the rest of each ring is a neutral track. Thickness adapts to 1–8 teams.
 */
export function teamRings(bars: readonly TeamBar[]): Ring[] {
  const sorted = [...bars].sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name, "tr"));
  const colors = teamColors(bars.map((bar) => bar.teamId));
  const count = Math.max(1, sorted.length);
  const step = Math.min(22, (OUTER - INNER) / count);
  const thickness = Math.max(4, Math.round(step * 0.72));
  return sorted.map((bar, index) => ({
    name: bar.name,
    completed: bar.completed,
    assigned: bar.completed + bar.remaining,
    percent: bar.percent,
    radius: OUTER - thickness / 2 - index * step,
    thickness,
    color: colors.get(bar.teamId) ?? RING_COLORS[0],
    length: Math.max(0, Math.min(100, bar.percent ?? 0)),
    delay: enterDelay(index * RING_STAGGER),
  }));
}

/** SVG path of the three-quarter arc of radius r (pathLength 100 gives the rate as dash length). */
function arcPath(radius: number): string {
  const end = ((SWEEP - 90) * Math.PI) / 180;
  const x = CENTER + radius * Math.cos(end);
  const y = CENTER + radius * Math.sin(end);
  return `M ${CENTER} ${CENTER - radius} A ${radius} ${radius} 0 1 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
}

/** "Ekiplerin görevleri": each team's completion rate as a ring, names and counts in the legend. */
export function TeamTasksChart({ bars }: { bars: readonly TeamBar[] }) {
  if (bars.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Bu seçimde ekip yok.</p>;
  }
  const rings = teamRings(bars);
  const labelsAt = enterDelay(1 + (rings.length - 1) * RING_STAGGER);
  const fontSize = Math.min(12, Math.max(8, rings[0].thickness + 2));
  const description = rings
    .map((ring) => `${ring.name} ${ring.percent === null ? "görev yok" : `%${ring.percent}`}, ${ring.completed}/${ring.assigned}`)
    .join("; ");
  return (
    <div className="flex flex-col items-center gap-4">
      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        role="img"
        aria-label={`Ekiplerin tamamlanma oranı: ${description}`}
        className="w-full max-w-[17rem]"
      >
        {rings.map((ring) => (
          <g key={ring.name}>
            <title>{`${ring.name}: ${ring.completed}/${ring.assigned} görev`}</title>
            <path
              d={arcPath(ring.radius)}
              pathLength={100}
              fill="none"
              stroke="var(--bg-muted)"
              strokeWidth={ring.thickness}
              strokeLinecap="round"
            />
            {ring.length > 0 && (
              <path
                d={arcPath(ring.radius)}
                pathLength={100}
                fill="none"
                stroke={ring.color}
                strokeWidth={ring.thickness}
                strokeLinecap="round"
                strokeDasharray={`${ring.length} 100`}
                className="overview-ring"
                data-ring=""
                style={{ animationDelay: ring.delay }}
              />
            )}
            <text
              x={CENTER - ring.thickness}
              y={CENTER - ring.radius}
              textAnchor="end"
              dominantBaseline="central"
              fontSize={fontSize}
              className="overview-ring-label fill-[var(--text-primary)] font-semibold tabular-nums"
              style={{ animationDelay: labelsAt }}
            >
              {ring.percent === null ? "—" : `%${ring.percent}`}
            </text>
          </g>
        ))}
      </svg>
      <ul className="grid w-full max-w-sm gap-1.5 text-sm" aria-hidden="true">
        {rings.map((ring) => (
          <li key={ring.name} className="flex min-w-0 items-center gap-2">
            <span className="size-3 shrink-0 rounded-sm" style={{ background: ring.color }} />
            <span className="min-w-0 truncate">{ring.name}</span>
            <span className="ml-auto shrink-0 text-[var(--text-secondary)] tabular-nums">
              {ring.completed}/{ring.assigned}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
