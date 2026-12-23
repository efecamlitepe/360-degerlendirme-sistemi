// Kişi sayfası "Puanlar" sekmesi (Efe, 22 Aralık 2026; revize: tek kart, seçili değerlendirme).
// Server Component; puanlar kayıtlıdır (person-scores.ts). Başlıkta değerlendirme, sağda genel puan ve seviye;
// altında tür özeti çipleri ve yetkinlik × ilişki tablosu. Seviye, Sonuçlar'daki "Program seviyesi" kartıyla aynı
// kuralla seçilir: genel puan 2 ondalığa yuvarlanır, iteration_levels'ta alt ≤ puan ≤ üst olan seviye.

import { HeatCell } from "@/components/ui-kit/heat-cell";
import { formatBound, levelStars } from "@/features/program-levels/iteration-level-card";
import {
  ITERATION_LEVEL_MESSAGES,
  pickIterationLevel,
  roundScore,
  type IterationLevel,
} from "@/features/program-levels/iteration-levels-rules";
import { EVALUATION_TYPE_LABELS } from "@/features/results/load-results";
import { participantResultsHref } from "@/features/results/participant-focus";
import { LinkButton } from "@/components/ui-kit/link-button";
import { RATER_TYPE_LABELS, type RaterType } from "@/lib/rater-types";

import type { PersonPeriod } from "./data";
import type { ScoreCell } from "./person-scores";
import { evaluationLabel } from "./person-view-state";

export const HIDDEN_SCORE_TEXT = "Eşik altında";

function formatScore(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

function levelText(score: number | null, levels: readonly IterationLevel[] | null): string {
  if (levels === null) return "Seviye okunamadı";
  const pick = pickIterationLevel(score, levels);
  if (pick.status === "ok") return `${pick.level.label} ${levelStars(pick.index + 1, levels.length)}`;
  if (pick.status === "out-of-range") return ITERATION_LEVEL_MESSAGES.outOfRange;
  if (pick.status === "no-levels") return "Seviye tanımlı değil";
  return "Henüz puan yok";
}

function Cell({ cell }: { cell: ScoreCell | undefined }) {
  if (!cell) return <span className="text-[var(--text-secondary)]">—</span>;
  if (cell.hidden) return <span className="text-xs text-[var(--text-secondary)]">{HIDDEN_SCORE_TEXT}</span>;
  return <HeatCell score={cell.score} text={cell.score === null ? "" : formatScore(cell.score)} empty="—" />;
}

export function PersonScoresSection({
  period,
  levels,
  participantId,
}: {
  period: PersonPeriod;
  levels: readonly IterationLevel[] | null;
  participantId: string;
}) {
  const { scores } = period;
  const relations = [...new Set(scores.competencies.flatMap((c) => c.byRelation.map((r) => r.raterType)))];
  return (
    <section
      aria-labelledby="person-scores-heading"
      className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="person-scores-heading" className="text-h3">
            {evaluationLabel(period.title, period.teamName)}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {period.teamName} · {period.round}. değerlendirme
          </p>
          <LinkButton
            href={participantResultsHref(`/donemler/${encodeURIComponent(period.periodId)}`, participantId)}
            className="mt-2.5"
            arrow
          >
            Dönem sonuçlarında gör
          </LinkButton>
        </div>
        <div className="flex flex-col items-end gap-0.5" data-slot="person-overall">
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {scores.overall === null ? "—" : formatBound(roundScore(scores.overall))}
          </span>
          <span className="text-sm font-semibold text-[var(--accent-text)]">{levelText(scores.overall, levels)}</span>
        </div>
      </div>

      {scores.types.length > 0 && (
        <ul aria-label="Tür puanları" className="flex flex-wrap gap-2">
          {scores.types.map((t) => (
            <li
              key={t.evaluationType}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-3 text-sm"
            >
              <span className="text-[var(--text-secondary)]">{EVALUATION_TYPE_LABELS[t.evaluationType] ?? t.evaluationType}</span>
              <b className="tabular-nums">{t.score === null ? "—" : formatScore(t.score)}</b>
            </li>
          ))}
        </ul>
      )}

      {scores.competencies.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Yetkinlik puanı yok.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <caption className="sr-only">{period.title}: yetkinlik bazında puanlar (1–5)</caption>
            <thead>
              <tr className="text-left text-xs text-[var(--text-secondary)]">
                <th scope="col" className="py-1.5 pr-3 font-medium">Yetkinlik</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">Genel</th>
                {relations.map((relation) => (
                  <th key={relation} scope="col" className="py-1.5 pr-3 font-medium">
                    {RATER_TYPE_LABELS[relation as RaterType] ?? relation}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scores.competencies.map((competency) => (
                <tr key={competency.competencyId} className="border-t border-[var(--border-default)]">
                  <th scope="row" className="py-1.5 pr-3 text-left font-normal">{competency.name}</th>
                  <td className="py-1.5 pr-3"><Cell cell={competency.overall} /></td>
                  {relations.map((relation) => (
                    <td key={relation} className="py-1.5 pr-3">
                      <Cell cell={competency.byRelation.find((r) => r.raterType === relation)?.cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
