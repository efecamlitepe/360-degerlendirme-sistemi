// "Sonuçlarım" ekranındaki koyu özet (design-rules §2 --bg-inverse): solda son dönemin puanı ve tek cümlelik yorumu,
// sağda dönemden döneme gelişim çizgisi. Çizgideki her dönem kendi sonuç sayfasına gider.
import { TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";

import { formatScore } from "./calculate-results";
import type { MyResultsSummary } from "./my-results-summary";

const MAX_SCORE = 5;
const GRID_SCORES = [0, 1, 2, 3, 4, 5];
/** Çizgide en fazla bu kadar (en yeni) dönem gösterilir; mobilde sütunlar okunur kalır. */
export const MAX_GROWTH_PERIODS = 6;

export type GrowthPoint = {
  periodId: string;
  title: string;
  /** Puanı gösterilmeyen dönemde null; çizgi o dönemde kesilir. */
  score: number | null;
};

export function MyResultsSummaryCard({
  summary,
  latestTitle,
  points,
}: {
  summary: MyResultsSummary;
  latestTitle: string;
  /** Eskiden yeniye. */
  points: readonly GrowthPoint[];
}) {
  const shownPoints = points.slice(-MAX_GROWTH_PERIODS);
  // Tek puanla çizgi olmaz.
  const hasChart = shownPoints.filter((point) => point.score !== null).length >= 2;

  return (
    <section
      aria-labelledby="my-summary-heading"
      className={`grid gap-8 rounded-[var(--radius-card)] bg-[var(--bg-dark-card)] p-5 text-[var(--text-on-dark-card)] sm:p-8 ${hasChart ? "lg:grid-cols-[1fr_1.5fr]" : ""}`}
    >
      <div className="flex flex-col justify-between gap-6">
        <div className="flex flex-col gap-3">
          <h2 id="my-summary-heading" className="text-h2">
            {latestTitle} puanınız
          </h2>
          {summary.latest === null ? (
            <p>Bu dönemin genel puanı gösterilmiyor. Ayrıntıyı dönemin sonuç sayfasında görebilirsiniz.</p>
          ) : (
            <>
              <p className="flex items-baseline gap-2">
                <span className="font-heading text-display leading-none font-semibold tabular-nums">
                  {formatScore(summary.latest)}
                </span>
                <span className="text-[var(--text-on-dark-card)]/70">/ 5</span>
              </p>
              {summary.change !== null && <Change value={summary.change} />}
            </>
          )}
        </div>
        {summary.scoredCount >= 2 && (
          <p className="text-sm text-[var(--text-on-dark-card)]/70">
            Puanı gösterilen {summary.scoredCount} dönemin ortalaması{" "}
            <span className="font-semibold text-[var(--text-on-dark-card)] tabular-nums">
              {formatScore(summary.average)}
            </span>
            , en yükseği{" "}
            <span className="font-semibold text-[var(--text-on-dark-card)] tabular-nums">
              {formatScore(summary.highest)}
            </span>
          </p>
        )}
      </div>
      {hasChart && <GrowthLine points={shownPoints} />}
    </section>
  );
}

function Change({ value }: { value: number }) {
  if (value === 0) return <p>Önceki döneminizle aynı.</p>;
  const Icon = value > 0 ? TrendingUp : TrendingDown;
  return (
    <p className="flex items-center gap-2">
      <Icon className="size-5 shrink-0 text-[var(--accent-on-inverse)]" aria-hidden="true" />
      <span>
        Önceki döneminizden{" "}
        <strong className="font-semibold tabular-nums">{formatScore(Math.abs(value))} puan</strong>{" "}
        {value > 0 ? "yüksek." : "düşük."}
      </span>
    </p>
  );
}

const fromTop = (score: number) => 100 - (score / MAX_SCORE) * 100;

/** Puanı olan ardışık dönemleri birleştiren çizgiler; gizli dönemde çizgi kesilir. */
function lineSegments(points: readonly GrowthPoint[]) {
  const x = (index: number) => ((index + 0.5) / points.length) * 100;
  return points.flatMap((point, index) => {
    const next = points[index + 1];
    if (!next || point.score === null || next.score === null) return [];
    return [{ key: point.periodId, x1: x(index), y1: fromTop(point.score), x2: x(index + 1), y2: fromTop(next.score) }];
  });
}

function GrowthLine({ points }: { points: readonly GrowthPoint[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-h3">Gelişim çizginiz</h3>
      <div className="relative pl-6">
        {/* Çizim alanı: üstte puan yazısı, altta dönem adı için yer kalır. */}
        <div aria-hidden="true" className="absolute top-8 right-0 bottom-8 left-6">
          {GRID_SCORES.map((score) => (
            <div
              key={score}
              className="absolute inset-x-0 border-t border-[var(--text-on-dark-card)]/15"
              style={{ top: `${fromTop(score)}%` }}
            >
              <span className="absolute -top-2.5 -left-6 text-xs leading-5 text-[var(--text-on-dark-card)]/70 tabular-nums">
                {score}
              </span>
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {lineSegments(points).map(({ key, ...line }) => (
              <line
                key={key}
                {...line}
                stroke="var(--accent-on-inverse)"
                strokeWidth={3}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </div>
        <ol className="relative flex h-60">
          {points.map((point) => (
            <li key={point.periodId} className="min-w-0 flex-1">
              <Link
                href={`/sonuclarim/${point.periodId}`}
                title={point.title}
                className="relative block h-full rounded-[var(--radius-button)] outline-none hover:bg-[var(--text-on-dark-card)]/10 focus-visible:outline-2 focus-visible:outline-[var(--accent-on-inverse)]"
              >
                <span className="absolute inset-x-0 top-8 bottom-8">
                  {point.score === null ? (
                    <span className="absolute inset-x-1 top-1/2 text-center text-xs">Puan gösterilmiyor</span>
                  ) : (
                    <span className="absolute inset-x-0" style={{ top: `${fromTop(point.score)}%` }}>
                      <span className="absolute inset-x-0 bottom-3 text-center font-semibold tabular-nums">
                        {formatScore(point.score)}
                      </span>
                      <span
                        aria-hidden="true"
                        className="absolute left-1/2 size-3.5 -translate-1/2 rounded-full border-[3px] border-[var(--accent-on-inverse)] bg-[var(--bg-dark-card)]"
                      />
                    </span>
                  )}
                </span>
                <span className="absolute inset-x-1 bottom-0 truncate text-center text-sm">{point.title}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
