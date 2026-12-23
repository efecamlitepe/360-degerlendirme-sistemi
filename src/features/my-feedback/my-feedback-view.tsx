// Mentor ve program yürütücüsünün kendi aldığı anonim geri bildirim ekranı (US 6.2.1).
// Prototip: PAGES.msonuc (puan özeti) + PAGES.mgeri (yorumlar) tek sayfada.
// Server Component: dönem seçimi düz bir GET formundaki çiplerle yapılır (?donem=<id>).
import { MessageSquare } from "lucide-react";

import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatScore } from "@/features/results/calculate-results";
import { Delta } from "@/components/ui-kit/change-bars";
import { Gauge } from "@/components/ui-kit/gauge";
import { PageHeader } from "@/components/ui-kit/page-header";
import { PeriodSelect } from "@/components/ui-kit/period-select";

import { FeedbackComments } from "./feedback-comments";
import { topWords } from "./word-cloud";
import { scoreDelta, type ScoreLike } from "./feedback-deltas";
import { MY_FEEDBACK_MESSAGES, type MyFeedbackPageData } from "./load-my-feedback";

export const PERIOD_PARAM = "donem";

const EMPTY_CELL = "—";
const DESCRIPTION = "Seninle ilgili yayımlanmış değerlendirme sonuçları ve anonim yorumlar";

/** Önceki yayımlanmış dönemin puanları (fark için); yoksa null. */
export type PreviousFeedback = { overallScore: number | null; competencies: readonly ScoreLike[] } | null;

export function MyFeedbackView({
  data,
  previous = null,
  embedded = false,
}: {
  data: MyFeedbackPageData;
  previous?: PreviousFeedback;
  embedded?: boolean;
}) {
  if (data.selectedPeriod === null) {
    return (
      <div className="flex flex-col gap-6">
        {/* Embedded in Geri bildirimler: the "Gelen geri bildirimler" tab names it (Efe 23 Ara). */}
        {!embedded && <PageHeader title="Geri bildirimlerim" description={DESCRIPTION} />}
        <EmptyState
          icon={<MessageSquare />}
          role="status"
          title={MY_FEEDBACK_MESSAGES.noFeedback}
          description={MY_FEEDBACK_MESSAGES.anonymityNote}
        />
      </div>
    );
  }

  const selectedId = data.selectedPeriod.id;
  const overallDelta = scoreDelta(data.overallScore, previous?.overallScore);
  const buildPeriodHref = (periodId: string) =>
    `?${new URLSearchParams({ [PERIOD_PARAM]: periodId })}`;
  const periodSelect = (
    <PeriodSelect
      label="Değerlendirme dönemi"
      hideLabel
      selectedId={selectedId}
      options={data.periods.map((period) => ({
        id: period.id,
        label: period.label,
        description: "Yayımlandı",
        href: buildPeriodHref(period.id),
      }))}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Embedded in Geri bildirimler: the tab and the Dönem → Sprint → Ekip toolbar say what is shown (Efe 23 Ara). */}
      {!embedded && (
        <PageHeader
          title="Geri bildirimlerim"
          description={`${DESCRIPTION} · ${data.selectedPeriod.label}`}
          actions={periodSelect}
        />
      )}

      {/* Efe (23 Ara): no separate anonymity box; the "Yorumlar anonimdir" badge of the comments says it. */}
      {!data.hasFeedback ? (
        <EmptyState
          icon={<MessageSquare />}
          role="status"
          title={MY_FEEDBACK_MESSAGES.noFeedback}
          description="Bu dönem için gönderilmiş bir geri bildirim bulunmuyor."
        />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="items-center p-[22px] text-center">
              <div className="w-full text-left">
                <CardTitle>Nasıl görünüyorsun?</CardTitle>
                <p className="text-sm text-[var(--text-secondary)]">Genel puan · diğerlerinin anonim değerlendirmesi</p>
              </div>
              {data.overallScore === null ? (
                <p className="py-6 text-[var(--text-secondary)]">{EMPTY_CELL}</p>
              ) : (
                <>
                  <Gauge value={data.overallScore} label="Genel puan" valueText={formatScore(data.overallScore)} />
                  <p className="-mt-3 font-heading text-display leading-none font-semibold tabular-nums">
                    {formatScore(data.overallScore)}
                    <span className="text-base font-semibold text-[var(--text-secondary)]"> / 5</span>
                  </p>
                </>
              )}
              {overallDelta !== null ? <Delta value={overallDelta} suffix="önceki döneme göre" /> : null}
              <div className="flex items-center justify-center gap-2" aria-hidden="true">
                <div className="flex">
                  {[0, 1, 2, 3, 4].map((index) => (
                    <span
                      key={index}
                      className="-ml-2 grid size-7 place-items-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--bg-muted)] text-xs font-semibold text-[var(--text-secondary)] first:ml-0"
                    >
                      ?
                    </span>
                  ))}
                </div>
                <span className="text-sm text-[var(--text-secondary)]">Değerlendirenler anonim</span>
              </div>
            </Card>

            <WordCloudCard comments={data.comments.map((comment) => comment.text)} />
          </div>

          <FeedbackComments comments={data.comments} />
        </>
      )}
    </div>
  );
}

function WordCloudCard({ comments }: { comments: readonly string[] }) {
  const words = topWords(comments);
  if (words.length === 0) return null;
  const max = Math.max(1, ...words.map((word) => word.count));
  return (
    <Card className="p-[22px] lg:col-span-2">
      <div>
        <CardTitle as="h2">Seni anlatan kelimeler</CardTitle>
        <p className="text-sm text-[var(--text-secondary)]">Yorumlarda en sık geçenler</p>
      </div>
      <ul className="flex min-h-[200px] flex-wrap content-center items-center justify-center gap-x-3 gap-y-1">
        {/* Efe (23 Ara): one colour (--text-primary); colours suggested evaluator types. Frequency = size and weight only. */}
        {words.map((word) => (
          <li
            key={word.word}
            title={`${word.count} kez`}
            className="font-heading text-[var(--text-primary)]"
            style={{
              fontSize: `${13 + (word.count / max) * 20}px`,
              fontWeight: word.count / max >= 0.5 ? 600 : 500,
            }}
          >
            {word.word}
          </li>
        ))}
      </ul>
    </Card>
  );
}
