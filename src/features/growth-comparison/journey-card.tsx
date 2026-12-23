"use client";

import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FilterSelect } from "@/components/ui-kit/filter-select";
import { formatScoreValue } from "@/features/results/comparison-shared";

import type { Journey } from "./comparison";
import { SectionNote, SideLegend } from "./parts";
import { SCORE_TICKS, SIDE_COLORS } from "./side-style";
import { tip, TipArea } from "./tip-area";

type JourneyCardProps = {
  journey: Journey;
  competencies: readonly { id: string; name: string }[];
  /** Sprint of each side: drawn as the big dots. */
  firstSprintId: number;
  secondSprintId: number;
};

const OVERALL = "overall";
const TOP = 14;
const PLOT_HEIGHT = 190;
const LEFT = 60;
const TERM_GAP = 24;

/** The person's (or two people's) score in every sprint: overall, or one competency. */
export function JourneyCard({ journey, competencies, firstSprintId, secondSprintId }: JourneyCardProps) {
  const [measure, setMeasure] = useState(OVERALL);
  const shown = competencies.some((row) => row.id === measure) ? measure : OVERALL;
  const { sprints, people } = journey;
  const same = people.length === 1;

  // Sprints are evenly spaced, with a wider step where a new term starts.
  const step = Math.max(90, 620 / Math.max(1, sprints.length - 1));
  const xs: number[] = [];
  sprints.forEach((sprint, i) => {
    xs.push(i === 0 ? LEFT + 20 : xs[i - 1] + step + (sprint.iterationName !== sprints[i - 1].iterationName ? TERM_GAP : 0));
  });
  const width = Math.max(740, (xs.at(-1) ?? 0) + 60);
  const height = TOP + PLOT_HEIGHT + 48;
  const toY = (score: number) => TOP + PLOT_HEIGHT - (score / 5) * PLOT_HEIGHT;

  const lines = people.map((person, index) => ({
    ...person,
    color: same ? "var(--text-secondary)" : index === 0 ? SIDE_COLORS.first : SIDE_COLORS.second,
    points: person.points.flatMap((point, i) => {
      const score = shown === OVERALL ? point.overall : (point.competencies[shown] ?? null);
      return score === null ? [] : [{ i, sprintId: point.sprintId, score }];
    }),
  }));
  const [firstLine, secondLine] = [lines[0], lines[lines.length - 1]];
  const highlights = [
    { line: firstLine, other: secondLine, sprintId: firstSprintId, color: SIDE_COLORS.first },
    { line: secondLine, other: firstLine, sprintId: secondSprintId, color: SIDE_COLORS.second },
  ].flatMap(({ line, other, sprintId, color }) => {
    const point = line.points.find((row) => row.sprintId === sprintId);
    if (!point) return [];
    const above = same ? undefined : other.points.find((row) => row.sprintId === sprintId)?.score;
    // The other line runs just above this dot: put the number below it.
    const below = above !== undefined && above > point.score && above - point.score < 1.2;
    return [{ ...point, color, below }];
  });
  const terms = [...new Set(sprints.map((sprint) => sprint.iterationName))].map((name) => {
    const inTerm = xs.filter((_, i) => sprints[i].iterationName === name);
    return { name, x: (inTerm[0] + inTerm[inTerm.length - 1]) / 2 };
  });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <CardTitle as="h2">Bütün sprintlerdeki yolculuk</CardTitle>
          <CardDescription>Büyük noktalar karşılaştırılan sprintler</CardDescription>
        </div>
        {/* Only picks from the numbers already on the page, so the address does not change. */}
        <FilterSelect
          label="Puan"
          selectedValue={shown}
          onSelect={setMeasure}
          options={[
            { value: OVERALL, label: "Genel puan", href: "#" },
            ...competencies.map((row) => ({ value: row.id, label: row.name, href: "#" })),
          ]}
        />
      </CardHeader>
      <CardContent className="space-y-3">
        {same ? null : <SideLegend first={people[0].name} second={people[1].name} />}
        {sprints.length < 2 ? (
          <SectionNote>Yolculuk, ikinci sprintin sonucu yayımlanınca çizilir.</SectionNote>
        ) : lines.every((line) => line.points.length === 0) ? (
          <SectionNote>Bu yetkinlikte gösterilecek puan yok.</SectionNote>
        ) : (
          <TipArea className="overflow-x-auto">
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Sprint bazında puanlar" className="w-full min-w-[520px]">
              {SCORE_TICKS.map((tick) => (
                <g key={tick}>
                  <line x1={40} x2={width - 10} y1={toY(tick)} y2={toY(tick)} stroke="var(--border-default)" />
                  <text x={28} y={toY(tick) + 4} textAnchor="end" fontSize={12} fill="var(--text-secondary)">
                    {tick}
                  </text>
                </g>
              ))}
              {sprints.map((sprint, i) => (
                <text key={sprint.id} x={xs[i]} y={TOP + PLOT_HEIGHT + 22} textAnchor="middle" fontSize={12} fill="var(--text-secondary)">
                  {sprint.name}
                </text>
              ))}
              {terms.map((term) => (
                <text key={term.name} x={term.x} y={height - 6} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--text-primary)">
                  {term.name}
                </text>
              ))}
              {lines.map((line) => (
                <g key={line.id}>
                  <polyline
                    points={line.points.map((point) => `${xs[point.i]},${toY(point.score)}`).join(" ")}
                    fill="none"
                    stroke={line.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                  {line.points.map((point) => (
                    <circle
                      key={point.sprintId}
                      cx={xs[point.i]}
                      cy={toY(point.score)}
                      r={5}
                      fill={line.color}
                      stroke="var(--bg-surface)"
                      strokeWidth={2}
                      {...tip(line.name, `${sprints[point.i].iterationName} · ${sprints[point.i].name}: ${formatScoreValue(point.score)}`)}
                    />
                  ))}
                </g>
              ))}
              {highlights.map((point, index) => (
                <g key={index} className="pointer-events-none">
                  <circle cx={xs[point.i]} cy={toY(point.score)} r={9} fill={point.color} stroke="var(--bg-surface)" strokeWidth={2} />
                  <text
                    x={xs[point.i]}
                    y={toY(point.score) + (point.below ? 26 : -15)}
                    textAnchor="middle"
                    fontSize={14}
                    fontWeight={600}
                    fill="var(--text-primary)"
                  >
                    {formatScoreValue(point.score)}
                  </text>
                </g>
              ))}
            </svg>
          </TipArea>
        )}
      </CardContent>
    </Card>
  );
}
