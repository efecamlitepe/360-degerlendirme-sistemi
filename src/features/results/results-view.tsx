// Program ekibi sonuç ekranı (US 3.1.2, T3.1.2-2; onay US 3.1.5; yayın US 3.1.6; yayından kaldırma US 3.1.7). Yalnızca gösterir; veri load-results.ts'den gelir.
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import { ApproveResultsButton } from "./approve-results-button";
import { formatScore, RELATIONS } from "./calculate-results";
import { ComputeResultsButton } from "./compute-results-button";
import { PublishResultsButton } from "./publish-results-button";
import { UnpublishResultsButton } from "./unpublish-results-button";
import {
  EVALUATION_TYPE_LABELS,
  type ParticipantView,
  RELATION_LABELS,
  type RelationCell,
  type ResultsApproval,
  type ResultsPageData,
} from "./load-results";

const typeLabel = (typeId: string) => EVALUATION_TYPE_LABELS[typeId] ?? typeId;

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(
    new Date(value),
  );
}

export function ResultsView({ data }: { data: ResultsPageData }) {
  const hasResults = data.computedAt !== null;

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold">{data.period.title ?? "Değerlendirme dönemi"} · Sonuçlar</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {hasResults ? `Son hesaplama: ${formatDateTime(data.computedAt!)}` : "Sonuçlar henüz hesaplanmadı."}
        </p>
        {data.approval && <ApprovalNote approval={data.approval} />}
        {data.publishedAt && (
          <p className="text-sm text-[var(--status-success-fg)]">✓ Yayımlandı — {formatDate(data.publishedAt)}</p>
        )}
        {(data.canCompute || data.canApprove) && (
          <div className="flex flex-wrap items-start gap-3">
            {data.canCompute && <ComputeResultsButton periodId={data.period.id} hasResults={hasResults} />}
            {/* Hesaplanmamış sonuç onaylanmaz: buton sonuç varken görünür. */}
            {data.canApprove && hasResults && <ApproveResultsButton periodId={data.period.id} />}
          </div>
        )}
        {/* Yayından sonra da yerinde kalır: bildirim sonucu mesajı kaybolmasın. */}
        {(data.canPublish || data.publishedAt) && (
          <PublishResultsButton periodId={data.period.id} canPublish={data.canPublish} />
        )}
        {/* Her zaman yerinde: buton yalnızca yayımlanmış dönemde görünür, kaldırma mesajı ekran yenilendikten sonra da kalır. */}
        <UnpublishResultsButton periodId={data.period.id} canUnpublish={data.canUnpublish} />
        {data.computeBlockedReason && (
          <p className="text-sm text-[var(--status-info-fg)]">ⓘ {data.computeBlockedReason}</p>
        )}
      </div>

      {hasResults ? (
        <>
          <SprintSummary data={data} />
          {data.participants.map((participant) => (
            <ParticipantSection key={participant.id} participant={participant} />
          ))}
        </>
      ) : (
        <EmptyState
          title="Sonuç yok"
          description="Dönem kapandıktan sonra program ekibi sonuçları hesapladığında burada görünür."
        />
      )}
    </>
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "Europe/Istanbul" }).format(new Date(value));
}

/** US 3.1.5 AC3: kim ve ne zaman onayladı; ad bilinmiyorsa yalnızca tarih. */
function ApprovalNote({ approval }: { approval: ResultsApproval }) {
  const date = formatDate(approval.approvedAt);
  return (
    <p className="text-sm text-[var(--status-success-fg)]">
      ✓ Onaylandı — {approval.approverName ? `${approval.approverName} · ${date}` : date}
    </p>
  );
}

/** Sprint toplamı ve ortalaması, ayrı etiketlerle ve katılımcı sayılarıyla (AC8). */
function SprintSummary({ data }: { data: ResultsPageData }) {
  const { sprint, typeWeights } = data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sprint özeti</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {sprint === null ? (
          // Bu özellikten önce hesaplanmış dönemlerde kayıt yoktur.
          <p>Sprint özeti kaydedilmemiş. Görmek için sonuçları yeniden hesaplayın.</p>
        ) : sprint.total === null || sprint.average === null ? (
          <p>Hiçbir katılımcının genel puanı hesaplanamadığı için sprint toplamı ve ortalaması gösterilemiyor.</p>
        ) : (
          <dl className="grid grid-cols-2 gap-4">
            <div>
              <dt className="text-sm text-[var(--text-secondary)]">Sprint toplam puanı</dt>
              <dd className="text-2xl font-semibold tabular-nums">{formatScore(sprint.total)}</dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--text-secondary)]">Sprint ortalaması (1–5)</dt>
              <dd className="text-2xl font-semibold tabular-nums">{formatScore(sprint.average)}</dd>
            </div>
          </dl>
        )}
        {sprint && (
          <p className="text-sm">
            Genel puanı hesaplanan: {sprint.scoredCount} katılımcı · Hesaplanamayan: {sprint.unscoredCount} katılımcı
          </p>
        )}
        {typeWeights.length > 0 && (
          <p className="text-sm text-[var(--text-secondary)]">
            Genel puan ağırlıkları:{" "}
            {typeWeights.map((w) => `${typeLabel(w.typeId)} %${w.weight.toLocaleString("tr-TR")}`).join(" · ")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ParticipantSection({ participant }: { participant: ParticipantView }) {
  const { overall } = participant;

  return (
    <section className="flex flex-col gap-3" aria-labelledby={`participant-${participant.id}`}>
      <h2 id={`participant-${participant.id}`} className="text-lg font-medium">
        {participant.name}
      </h2>

      {/* AC7, AC8: genel puan; hesaplanamazsa sıfır yerine açıklama. */}
      {overall.status === "scored" ? (
        <p>
          Genel dönem puanı: <strong className="tabular-nums">{formatScore(overall.score)}</strong>
        </p>
      ) : (
        <p className="text-[var(--status-warning-fg)]">
          ! Genel puan hesaplanamadı
          {overall.missingTypeIds.length > 0 &&
            `: ${overall.missingTypeIds.map(typeLabel).join(", ")} puanı yok`}
          .
        </p>
      )}

      {participant.typeScores.length > 0 && (
        <p className="text-sm text-[var(--text-secondary)]">
          {participant.typeScores
            .map((t) => `${typeLabel(t.typeId)}: ${t.score === null ? "—" : formatScore(t.score)}`)
            .join(" · ")}
        </p>
      )}

      {participant.competencies.length === 0 ? (
        <p className="text-sm">{SYSTEM_MESSAGES.noEvaluation}</p>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Yetkinlik</TableHead>
                {RELATIONS.map((relation) => (
                  <TableHead key={relation}>{RELATION_LABELS[relation]} (1–5)</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {participant.competencies.map((competency) => (
                <TableRow key={competency.id} className="h-auto align-top">
                  <TableCell className="font-medium">{competency.name}</TableCell>
                  {competency.relations.map((cell) => (
                    <TableCell key={cell.relation}>
                      <RelationScore cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Comments participant={participant} />
        </>
      )}
    </section>
  );
}

/** AC4, AC5: ilişkinin puanı; mentor ve program yürütücüsünde her değerlendiricinin puanı adıyla. */
function RelationScore({ cell }: { cell: RelationCell }) {
  if (cell.score === null) return <span className="text-sm">{SYSTEM_MESSAGES.noEvaluation}</span>;

  return (
    <div className="flex flex-col gap-1 py-2">
      <span className="font-semibold tabular-nums">{formatScore(cell.score)}</span>
      <span className="text-xs text-[var(--text-secondary)]">{cell.raterCount} değerlendirici</span>
      {cell.raters.length > 0 && (
        <ul className="text-xs">
          {cell.raters.map((rater) => (
            <li key={rater.raterId}>
              {rater.name}: {rater.score === null ? "—" : formatScore(rater.score)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** AC6: açık uçlu cevaplar ve yorumlar yetkinlik ve ilişkiye göre gruplu. */
function Comments({ participant }: { participant: ParticipantView }) {
  const withComments = participant.competencies.filter((c) => c.comments.length > 0);
  if (withComments.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-medium">Açık uçlu cevaplar ve yorumlar</h3>
      {withComments.map((competency) => (
        <div key={competency.id} className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold">{competency.name}</h4>
          {competency.comments.map((group) => (
            <div key={`${group.relation}-${group.raterName ?? ""}`} className="text-sm">
              <p className="text-[var(--text-secondary)]">
                {RELATION_LABELS[group.relation]}
                {group.raterName && ` · ${group.raterName}`}
              </p>
              <ul className="list-disc pl-5">
                {group.texts.map((text, index) => (
                  <li key={index}>{text}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
