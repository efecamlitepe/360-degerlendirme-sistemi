// "Özet" tab: the selected period's overall score on the left, the way there on the right.

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { Gauge } from "@/components/ui-kit/gauge";
import { LinkButton } from "@/components/ui-kit/link-button";
import { scoreScale } from "@/features/growth-comparison/side-style";

import { formatScore } from "./calculate-results";
import { JourneyCard } from "./journey-cards";
import { RESULT_MESSAGES } from "./messages";
import {
  competencyChanges,
  type JourneyPeriod,
  type PeriodScoreSummary,
  scoreChange,
} from "./my-journey";
import type { LoadedPeriod } from "./my-journey-data";
import { MY_PERIOD_SCORE_MESSAGES } from "./my-period-scores";
import { formatUpdatedAt, RatersRadarCard } from "./my-period-results-view";
import {
  ChangeRow,
  ChangeRowAxis,
  ChangeRowLegend,
  DeltaOrDash,
  ScoreLine,
  SelfGapBadge,
} from "./result-pieces";
import { formatWeight, type WeightBreakdown } from "./weight-breakdown-rows";
import { typeColor, WEIGHT_BREAKDOWN_TEXT } from "./weight-breakdown";

export function MySummaryView({
  selected,
  previous,
  journey,
}: {
  selected: LoadedPeriod;
  /** The period that ended just before the selected one. */
  previous: JourneyPeriod | null;
  /** Oldest first. */
  journey: readonly JourneyPeriod[];
}) {
  const { view } = selected;
  const changes = previous
    ? competencyChanges(previous, selected.journey)
        // Only what this period measured.
        .filter((item) =>
          selected.journey.competencies.some(({ id }) => id === item.id),
        )
    : [];
  // Efe (23 Ara): one zoomed axis for all the rows (scoreScale), as on Gelişim karşılaştırması.
  const scale = scoreScale(
    changes.flatMap((item) => [item.first, item.second]),
  );
  return (
    <div className="flex flex-col gap-4">
      {view.period.updatedAt && (
        <p className="text-sm text-[var(--text-secondary)]">
          Güncellendi: {formatUpdatedAt(view.period.updatedAt)}
        </p>
      )}
      {/* items-stretch: both cards the same height (Efe 23 Ara); the left one keeps its button at the bottom. */}
      <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <OverallCard
          scores={selected.scores}
          previous={previous}
          detailsHref={`/sonuclarim/${view.period.id}`}
        />
        {journey.length > 1 ? (
          <JourneyCard
            periods={journey}
            marks={{ [view.period.id]: "var(--chart-single)" }}
            description="Büyük nokta seçili sprint · puan 0–5"
          >
            {previous ? (
              <section
                aria-labelledby="competency-change-heading"
                className="flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id="competency-change-heading">
                    Önceki döneme göre yetkinliklerin
                  </h3>
                  <ChangeRowLegend first="Önceki" second="Bu dönem" />
                </div>
                <ul>
                  {changes.map((item) => (
                    <ChangeRow
                      key={item.id}
                      {...item}
                      delta
                      scale={scale}
                      note={
                        <SelfGapBadge
                          label={
                            selected.journey.competencies.find(
                              ({ id }) => id === item.id,
                            )?.selfGapLabel ?? null
                          }
                        />
                      }
                    />
                  ))}
                </ul>
                <ChangeRowAxis scale={scale} />
              </section>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                Bu ilk dönemin, karşılaştıracak önceki dönem yok.
              </p>
            )}
          </JourneyCard>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-[var(--text-secondary)]">
              İkinci sprintin yayımlanınca burada yolculuk grafiğin olacak.
            </p>
            {view.competencies.length > 0 && <RatersRadarCard data={view} />}
          </div>
        )}
      </div>
    </div>
  );
}

function OverallCard({
  scores,
  previous,
  detailsHref,
}: {
  scores: PeriodScoreSummary | null;
  previous: JourneyPeriod | null;
  detailsHref: string;
}) {
  const score =
    scores?.overall.status === "scored" ? scores.overall.score : null;
  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle as="h2">Genel dönem puanı</CardTitle>
        <CardDescription>
          Değerlendirme türlerinin ağırlıklı ortalaması
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {score !== null ? (
          <div className="flex flex-col items-center gap-2">
            <Gauge
              value={score}
              label="Genel dönem puanı"
              valueText={`${formatScore(score)} / 5`}
              className="w-full max-w-[260px]"
            />
            <p className="-mt-5 font-heading text-display font-semibold tabular-nums">
              {formatScore(score)}
              <span className="ml-1 text-base font-normal text-[var(--text-secondary)]">
                / 5
              </span>
            </p>
            <p className="flex items-center gap-2 text-sm">
              {!previous ? (
                <span className="text-[var(--text-secondary)]">
                  Bu ilk dönemin
                </span>
              ) : previous.overall === null ? (
                <span className="text-[var(--text-secondary)]">
                  Önceki dönemin puanı yok
                </span>
              ) : (
                <>
                  <span className="text-[var(--text-secondary)]">
                    Önceki dönem
                  </span>
                  <b className="tabular-nums">
                    {formatScore(previous.overall)}
                  </b>
                  {/* UI/UX review (23 Ara): the change with its arrow (↑ / ↓, DELTA_COLORS), not a bare "+0,3". */}
                  <DeltaOrDash
                    difference={scoreChange(previous.overall, score)}
                  />
                </>
              )}
            </p>
          </div>
        ) : scores ? (
          <p className="text-sm text-[var(--text-secondary)]">
            {scores.overall.status === "hidden"
              ? MY_PERIOD_SCORE_MESSAGES.overallHidden
              : MY_PERIOD_SCORE_MESSAGES.overallNotComputed}
          </p>
        ) : (
          <StatusMessage variant="error">
            {RESULT_MESSAGES.loadFailed}
          </StatusMessage>
        )}
        {scores?.weightBreakdown && (
          <TypeScores breakdown={scores.weightBreakdown} />
        )}
      </CardContent>
      {/* Efe (23 Ara): the way to the details is the card's footer, not a button left alone under the cards. */}
      <CardFooter className="mt-auto">
        <LinkButton href={detailsHref} arrow>
          Soru bazında ayrıntılar
        </LinkButton>
      </CardFooter>
    </Card>
  );
}

/** Each counted type with its score and its share; the others are named under them. */
function TypeScores({ breakdown }: { breakdown: WeightBreakdown }) {
  const excluded = breakdown.rows.filter((row) => row.kind === "excluded");
  const withScore = excluded.flatMap((row) =>
    row.score === null ? [] : [`${row.label} ${formatScore(row.score)}`],
  );
  return (
    <div className="flex flex-col gap-4 border-t border-[var(--border-default)] pt-5">
      <ul className="flex flex-col gap-4">
        {breakdown.rows.map((row) =>
          row.kind === "included" ? (
            <li key={row.type} className="flex flex-col gap-1.5">
              <span className="font-semibold">{row.label}</span>
              <ScoreLine
                score={row.score.status === "scored" ? row.score.value : null}
                color={typeColor(row.type)}
              />
              <span className="text-sm text-[var(--text-secondary)]">
                Genel puandaki payı {formatWeight(row.weight)}
              </span>
            </li>
          ) : null,
        )}
      </ul>
      {breakdown.hasMissing && (
        <p className="text-sm text-[var(--text-secondary)]">
          {WEIGHT_BREAKDOWN_TEXT.missingNote}
        </p>
      )}
      {excluded.length > 0 && (
        <p className="text-sm text-[var(--text-secondary)]">
          Genel puana katılmaz:{" "}
          {(withScore.length > 0
            ? withScore
            : excluded.map((row) => row.label)
          ).join(", ")}
          .
        </p>
      )}
    </div>
  );
}
