// "Genel ortalama" of the chosen iteration and team (Efe, 23 Ara): gauge, best and weakest competency, how many
// evaluations it rests on. Server Component.
import { Card, CardTitle } from "@/components/ui/card";
import { DELTA_FILLS } from "@/lib/ui-kit/chart-colors";
import { Gauge } from "@/components/ui-kit/gauge";
import { formatScore } from "@/features/results/calculate-results";

import { type CompetencyAverage, type MentorJourney, shortSprintLabels, summarizeJourney } from "./mentor-journey";

export function MentorAverageCard({ journey }: { journey: MentorJourney }) {
  const { average, highest, lowest, scoredCount, evaluationCount } = summarizeJourney(journey);
  const labels = shortSprintLabels(journey.points.map((point) => point.label));
  const scored = labels.filter((_, index) => journey.points[index]!.overall !== null);
  return (
    <Card className="flex h-full flex-col gap-4 p-[22px]">
      <div>
        <CardTitle as="h2">Genel ortalama</CardTitle>
        <p className="text-sm text-[var(--text-secondary)]">Bütün sprintlerin ortalaması</p>
      </div>
      {average === null ? (
        <p className="py-6 text-sm text-[var(--text-secondary)]">Henüz puanlı değerlendirme yok.</p>
      ) : (
        <>
          <div className="text-center">
            <Gauge rise value={average} label="Genel ortalama" valueText={formatScore(average)} />
            <p className="-mt-3 font-heading text-display leading-none font-semibold tabular-nums">{formatScore(average)}</p>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">5 üzerinden</p>
          </div>
          {highest && (
            <dl className="grid grid-cols-2 gap-3">
              <Extreme label="En yüksek" item={highest} color={DELTA_FILLS.up} />
              {lowest && <Extreme label="En düşük" item={lowest} color="var(--chart-single)" />}
            </dl>
          )}
          <p className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-[var(--border-default)] pt-3.5 text-sm tabular-nums">
            <b className="font-semibold">
              {evaluationCount === null ? `${scoredCount} dönem` : `${scoredCount} dönemde ${evaluationCount} değerlendirme`}
            </b>
            <span className="text-[var(--text-secondary)]">
              {scored.length > 1 ? `${scored[0]} – ${scored[scored.length - 1]}` : scored[0]}
            </span>
          </p>
        </>
      )}
    </Card>
  );
}

function Extreme({ label, item, color }: { label: string; item: CompetencyAverage; color: string }) {
  return (
    <div className="min-w-0 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3.5">
      <dt className="flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color }} />
        {label}
      </dt>
      <dd>
        <span className="block font-heading text-2xl font-semibold tabular-nums">{formatScore(item.score)}</span>
        <span className="block text-sm font-semibold wrap-anywhere">{item.name}</span>
      </dd>
    </div>
  );
}
