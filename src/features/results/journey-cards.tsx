"use client";

// The two line charts with a "Puan" choice (overall or one competency). The choice only picks from the
// numbers already on the page.
import type * as React from "react";
import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FilterSelect } from "@/components/ui-kit/filter-select";
import { RATER_COLORS } from "@/lib/ui-kit/chart-colors";

import { JourneyLineChart } from "./journey-line-chart";
import { journeyCompetencies, type JourneyPeriod, metricOf, OVERALL_METRIC, shortPeriodLabels } from "./my-journey";
import { journeySentence, selfOthersSentence } from "./my-result-sentences";
import { compactPeriodLabels } from "./period-axis-labels";
import { Insight, Legend } from "./result-pieces";

/** The "Puan" choice: inline label and menu (FilterSelect), only picks from the numbers on the page. */
function MetricSelect({
  periods,
  value,
  onChange,
}: {
  periods: readonly JourneyPeriod[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <FilterSelect
      label="Puan"
      selectedValue={value}
      onSelect={onChange}
      options={[
        { value: OVERALL_METRIC, label: "Genel puan", href: "#" },
        ...journeyCompetencies(periods).map((item) => ({ value: item.id, label: item.name, href: "#" })),
      ]}
    />
  );
}

function ChartHeader({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <CardHeader className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex flex-col gap-1">
        <CardTitle as="h2">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </div>
      {children}
    </CardHeader>
  );
}

/** "Bütün sprintlerdeki yolculuğun". `marks`: period id → colour of its larger dot. */
export function JourneyCard({
  periods,
  marks,
  description,
  children,
}: {
  periods: readonly JourneyPeriod[];
  marks: Readonly<Record<string, string>>;
  description: string;
  children?: React.ReactNode;
}) {
  const [metric, setMetric] = useState(OVERALL_METRIC);
  const labels = shortPeriodLabels(periods.map((period) => period.title));
  const values = periods.map((period) => metricOf(period, metric)?.overall ?? null);
  return (
    <Card className="min-w-0">
      <ChartHeader title="Bütün sprintlerdeki yolculuğun" description={description}>
        <MetricSelect periods={periods} value={metric} onChange={setMetric} />
      </ChartHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <JourneyLineChart
          labels={labels}
          series={[{ key: "score", name: "Puan", color: "var(--chart-single)", values }]}
          highlights={Object.fromEntries(
            periods.flatMap((period, index) => (marks[period.id] ? [[index, marks[period.id]]] : [])),
          )}
          ariaLabel="Sprintlere göre puan"
        />
        {/* Efe (23 Ara): the sentence names sprints as on the axis ("S1 sonu"), not the long titles. */}
        <Insight>{journeySentence(compactPeriodLabels(labels), values)}</Insight>
        {children}
      </CardContent>
    </Card>
  );
}

const SELF_LABEL = "Kendine verdiğin";
const OTHERS_LABEL = "Akran ve mentor ortalaması";

/** "Kendini görüşün ve çevrenin görüşü" */
export function SelfOthersCard({ periods }: { periods: readonly JourneyPeriod[] }) {
  const [metric, setMetric] = useState(OVERALL_METRIC);
  const labels = shortPeriodLabels(periods.map((period) => period.title));
  const points = periods.map((period) => {
    const item = metricOf(period, metric);
    return { self: item?.scores.self ?? null, others: item?.others ?? null };
  });
  return (
    <Card className="min-w-0">
      <ChartHeader
        title="Kendini görüş ve çevrenin görüşü"
        description="Çizgiler yaklaştıkça kendini çevrenin gördüğü gibi görüyorsun."
      >
        <MetricSelect periods={periods} value={metric} onChange={setMetric} />
      </ChartHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <Legend
          items={[
            { label: SELF_LABEL, color: RATER_COLORS.self },
            { label: OTHERS_LABEL, color: RATER_COLORS.teammate },
          ]}
        />
        <JourneyLineChart
          labels={labels}
          series={[
            { key: "self", name: SELF_LABEL, color: RATER_COLORS.self, dashed: true, values: points.map((point) => point.self) },
            { key: "others", name: OTHERS_LABEL, color: RATER_COLORS.teammate, values: points.map((point) => point.others) },
          ]}
          ariaLabel="Sprintlere göre kendi puanın ve çevrenin puanı"
          height={280}
        />
        <Insight>{selfOthersSentence(points)}</Insight>
      </CardContent>
    </Card>
  );
}
