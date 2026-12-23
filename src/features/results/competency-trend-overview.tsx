// Prototip PAGES.gelisim kartları: 3 KPI, önce/sonra radarı, değişim çubukları, ısı haritası.
// Seriler seçili yetkinliğin ilişki kaynaklarıdır (öz, akran, mentor, program yürütücüsü); sayılar
// competency-trend.ts'den gelir, burada hesap yalnız ilk → son farkıdır (competency-trend-change.ts).
import { Sprout, Target, TrendingUp } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChangeBars, Delta } from "@/components/ui-kit/change-bars";
import { Heatmap, scoreTint } from "@/components/ui-kit/heatmap";
import { KpiCard } from "@/components/ui-kit/kpi-card";
import { Radar, RadarLegend } from "@/components/ui-kit/radar";
import { COMPARE_COLORS, RATER_COLORS } from "@/lib/ui-kit/chart-colors";

import { formatScore } from "./calculate-results";
import { summarizeChanges } from "./change-summary";
import type { CompetencyTrendData } from "./competency-trend";
import { seriesChange, type TrendSeriesKey } from "./competency-trend-change";

export const TREND_SERIES: readonly { key: TrendSeriesKey; label: string; color: string }[] = [
  { key: "self", label: "Öz değerlendirme", color: RATER_COLORS.self },
  { key: "peer", label: "Akran", color: RATER_COLORS.teammate },
  { key: "mentor", label: "Mentor", color: RATER_COLORS.mentor },
  { key: "programTeam", label: "Program ekibi", color: RATER_COLORS.program_team },
];

type Points = CompetencyTrendData["points"];

function formatOne(value: number | null): string {
  return value === null ? "—" : formatScore(value);
}

/** Kaynak başına ilk → son karşılaştırılabilir fark; hesaplanamayan kaynakta null. */
export function trendChangeItems(points: Points): { label: string; difference: number | null }[] {
  return TREND_SERIES.map((series) => ({
    label: series.label,
    difference: seriesChange(points, series.key)?.delta ?? null,
  }));
}

export function TrendKpis({ points }: { points: Points }) {
  const summary = summarizeChanges(trendChangeItems(points));
  const empty = "—";
  return (
    <section className="grid gap-5 md:grid-cols-3" aria-label="Değişim özeti">
      <KpiCard
        icon={<TrendingUp />}
        tone="success"
        label="En çok gelişen"
        value={summary.best?.label ?? empty}
        hint={summary.best ? <Delta value={summary.best.difference ?? 0} /> : "Karşılaştırılabilir iki dönem yok"}
      />
      <KpiCard
        icon={<Sprout />}
        tone="accent"
        label="En yavaş ilerleyen"
        value={summary.worst?.label ?? empty}
        hint={summary.worst ? <Delta value={summary.worst.difference ?? 0} /> : undefined}
      />
      <KpiCard
        icon={<Target />}
        tone="info"
        label="Genel değişim"
        value={summary.average === null ? empty : <Delta value={summary.average} className="text-2xl" />}
        hint={summary.average === null ? undefined : "Kaynakların ortalama değişimi"}
      />
    </section>
  );
}

/**
 * `pair`: the periods compared in the radar and change bars (competency-trend-pairs.ts);
 * the heat map always shows every period. Defaults to every period (first ↔ last).
 */
export function TrendDetailCards({ points, pair = points }: { points: Points; pair?: Points }) {
  if (points.length === 0 || pair.length === 0) return null;
  const first = pair[0];
  const last = pair[pair.length - 1];
  const radarSeries = [
    { name: first.periodTitle, color: COMPARE_COLORS.first, values: TREND_SERIES.map((s) => first[s.key].score), dashed: true },
    { name: last.periodTitle, color: COMPARE_COLORS.second, values: TREND_SERIES.map((s) => last[s.key].score) },
  ];

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle as="h2">Önce / sonra</CardTitle>
          <p className="text-sm text-[var(--text-secondary)]">
            {first.periodTitle} ve {last.periodTitle}
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Radar
            axes={TREND_SERIES.map((s) => s.label)}
            series={radarSeries}
            label={`${first.periodTitle} ile ${last.periodTitle} kaynak puanları; değerler ısı haritasında`}
          />
          <RadarLegend series={radarSeries} className="justify-center" />
        </CardContent>
      </Card>

      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader>
            <CardTitle as="h2">Değişim</CardTitle>
            <p className="text-sm text-[var(--text-secondary)]">
              {first.periodTitle} → {last.periodTitle} (karşılaştırılabilir dönemler)
            </p>
          </CardHeader>
          <CardContent>
            {trendChangeItems(pair).some((item) => item.difference !== null) ? (
              <ChangeBars items={trendChangeItems(pair)} full={1.3} />
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">Karşılaştırılabilir iki dönem yok.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">Isı haritası</CardTitle>
          </CardHeader>
          <CardContent>
            <Heatmap
              caption="Kaynak ve dönem bazında puanlar"
              columns={points.map((point) => point.periodTitle)}
              rows={seriesWithData(points).map((series) => ({
                key: series.key,
                label: series.label,
                cells: points.map((point) => ({
                  text: formatOne(point[series.key].score),
                  ...scoreTint(point[series.key].score),
                  title: `${series.label} · ${point.periodTitle}: ${formatOne(point[series.key].score)}`,
                })),
              }))}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Kaynaklar içinden en az bir dönemde puanı olanlar (TV3 E3a: hiç verisi olmayan satır "—" dolu görünmesin). */
export function seriesWithData(points: Points): typeof TREND_SERIES {
  const withData = TREND_SERIES.filter((series) => points.some((point) => point[series.key].score !== null));
  return withData.length > 0 ? withData : TREND_SERIES;
}
