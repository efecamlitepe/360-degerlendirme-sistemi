// "Sonuçlarım" ekranında son dönemin yetkinlikleri: katılımcının kendine verdiği puan ile çevresinin verdiği puanlar.
// En az 3 yetkinlik varsa harita, yoksa çubuklar gösterilir. Yeni hesap yapmaz: puanlar, gizlenen akran ve
// "Kör nokta" / "Gizli güç" etiketi dönem sonuç sayfasındakilerle aynıdır (load-my-results.ts). Fark değeri ve
// sıralama gösterilmez (US 3.1.3 AC4).
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

import { RELATIONS } from "./calculate-results";
import { MIN_MAP_COMPETENCIES } from "./competency-map";
import type { MyPeriodResultView } from "./load-my-results";
import { buildCompetencyChartData } from "./my-competency-chart-data";
import { MyCompetencyMap } from "./my-competency-map";
import { PERSPECTIVE_LABELS, type PerspectiveRow, PerspectiveScore, RELATION_COLOR } from "./perspective-shared";
import { SelfGapBadge } from "./result-pieces";
import { SELF_GAP_LABELS, type SelfGapLabel } from "./self-gap";

const SELF_GAP_HELP: Record<SelfGapLabel, string> = {
  blindSpot: "kendine, akranlarının ve mentorunun verdiğinden belirgin biçimde yüksek puan verdin.",
  hiddenStrength: "akranların ve mentorun size, kendine verdiğinden belirgin biçimde yüksek puan verdi.",
};

export function MyPerspectivesCard({ data }: { data: MyPeriodResultView }) {
  const gapLabels = new Map(data.competencies.map((item) => [item.id, item.selfGapLabel ?? null]));
  const rows: PerspectiveRow[] = buildCompetencyChartData(data)
    // Yalnızca yorumu olan yetkinliğin puanı yoktur; burada satırı da olmaz.
    .filter((row) => RELATIONS.some((relation) => row.statuses[relation] !== "no_evaluation"))
    .map((row) => ({ ...row, selfGapLabel: gapLabels.get(row.competencyId) ?? null }));
  if (rows.length === 0) return null;

  const hasMap = rows.length >= MIN_MAP_COMPETENCIES;
  const usedLabels = (Object.keys(SELF_GAP_HELP) as SelfGapLabel[]).filter((label) =>
    rows.some((row) => row.selfGapLabel === label),
  );

  return (
    <section aria-labelledby="my-perspectives-heading" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="my-perspectives-heading">Senin gözünden, çevrenin gözünden</h2>
          <p className="max-w-[65ch] text-sm text-[var(--text-secondary)]">
            {data.period.title} yetkinlik puanların.
            {hasMap && " Alan dışa doğru genişledikçe puan yükselir. Kendini kiminle karşılaştıracağını seç."}
          </p>
        </div>
        <Link href={`/sonuclarim/${data.period.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Yorumlar ve ayrıntılar
        </Link>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-5">
          {hasMap ? <MyCompetencyMap rows={rows} /> : <PerspectiveBars rows={rows} />}
          {usedLabels.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-[var(--border-default)] pt-5 text-sm">
              {usedLabels.map((label) => (
                <p key={label}>
                  <strong className="font-semibold">{SELF_GAP_LABELS[label]}:</strong> {SELF_GAP_HELP[label]}
                </p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function PerspectiveBars({ rows }: { rows: readonly PerspectiveRow[] }) {
  return (
    <ul className="grid gap-8 lg:grid-cols-2">
      {rows.map((row) => (
        <li key={row.competencyId} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3>{row.name}</h3>
            {row.selfGapLabel && (
              <SelfGapBadge label={row.selfGapLabel} />
            )}
          </div>
          <dl className="flex flex-col gap-3">
            {RELATIONS.map((relation) => (
              <div key={relation} className="grid grid-cols-[7rem_1fr] items-center gap-3">
                <dt className="text-sm">{PERSPECTIVE_LABELS[relation]}</dt>
                <dd className="flex items-center gap-3 font-semibold tabular-nums">
                  {row.scores[relation] !== null && (
                    <span aria-hidden="true" className="h-3 flex-1 rounded-[var(--radius-card)] bg-[var(--bg-card)]">
                      <span
                        className="block h-full rounded-[var(--radius-card)]"
                        style={{ width: `${(row.scores[relation] / 5) * 100}%`, background: RELATION_COLOR[relation] }}
                      />
                    </span>
                  )}
                  <PerspectiveScore row={row} relation={relation} />
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}
