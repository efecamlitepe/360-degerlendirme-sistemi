// Program ekibi sonuç ekranı (US 3.1.2, T3.1.2-2; düzeltme sonrası güncelleme US 3.1.4; onay US 3.1.5; yayın US 3.1.6; yayından kaldırma US 3.1.7). Yalnızca gösterir; veri load-results.ts'den gelir.
import { ChartColumn, Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import { ApproveResultsButton } from "./approve-results-button";
import { AutoComputeResults } from "./auto-compute-results";
import { formatScore, RELATIONS } from "./calculate-results";
import { HEAT_CHIP_CLASS, heatStyle } from "@/components/ui-kit/heat-cell";
import { RATER_COLORS } from "@/lib/ui-kit/chart-colors";
import { ComputeResultsButton } from "./compute-results-button";
import { MyCommentTabs, type MyCommentItem } from "./my-comment-tabs";
import { focusParticipants } from "./participant-focus";
import { ParticipantFocusBar } from "./participant-focus-bar";
import { PublishResultsButton } from "./publish-results-button";
import { ResultsPeopleList, type ResultsPerson } from "./results-people-list";
import { ResultsStatusStepper, type ResultStep } from "./results-status-stepper";
import { SelfGapBadge } from "./result-pieces";
import { formatSelfGap, type SelfGap } from "./self-gap";
import { UnpublishResultsButton } from "./unpublish-results-button";
import {
  EVALUATION_TYPE_LABELS,
  type ParticipantView,
  RELATION_LABELS,
  type RelationCell,
  type ResultsApproval,
  type ResultsPageData,
  type TypeScoreView,
} from "./load-results";

const typeLabel = (typeId: string) => EVALUATION_TYPE_LABELS[typeId] ?? typeId;

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(
    new Date(value),
  );
}

export function ResultsView({
  data,
  focusParticipantId = null,
  returnPath = null,
}: {
  data: ResultsPageData;
  /** `?kisi=`: only this participant is shown (no team summary, no period actions). */
  focusParticipantId?: string | null;
  /** `?geri=`: page the single-participant view links back to. */
  returnPath?: string | null;
}) {
  const hasResults = data.computedAt !== null;
  const { participants, focused } = focusParticipants(data.participants, focusParticipantId);

  if (focused) {
    return (
      <>
        <div className="flex flex-col gap-3">
          <ParticipantFocusBar periodId={data.period.id} name={focused.name} returnPath={returnPath} />
          <h1>{data.period.title ?? "Değerlendirme Dönemi"} · Sonuçlar</h1>
          {hasResults && (
            <p className="text-sm text-[var(--text-secondary)]">Son hesaplama: {formatDateTime(data.computedAt!)}</p>
          )}
          {data.publishedAt && (
            <StatusMessage variant="success">Yayımlandı — {formatDate(data.publishedAt)}</StatusMessage>
          )}
        </div>
        {participants.map((participant) => (
          <ParticipantSection key={participant.id} participant={participant} />
        ))}
      </>
    );
  }

  // Efe (23 Ara): the status as one stepper with the valid actions next to it, and one short helper line.
  const helper = [
    data.resultsUpdatedAt ? `Düzeltme sonrası güncellendi: ${formatDateTime(data.resultsUpdatedAt)}` : null,
    data.publishedAt ? "Katılımcılara bildirim gönderildi." : null,
    data.computeBlockedReason,
  ].filter((part): part is string => Boolean(part));

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1>{data.period.title ?? "Değerlendirme Dönemi"} · Sonuçlar</h1>
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <ResultsStatusStepper steps={resultSteps(data)} />
          <div data-results-actions="" className="flex flex-wrap items-start gap-3">
            {data.canCompute && data.autoCompute === null && (
              <ComputeResultsButton periodId={data.period.id} hasResults={hasResults} />
            )}
            {/* Hesaplanmamış sonuç onaylanmaz: buton sonuç varken görünür. */}
            {data.canApprove && hasResults && <ApproveResultsButton periodId={data.period.id} />}
            {/* Yayından sonra da yerinde kalır: yayın sonucu mesajı kaybolmasın. */}
            {(data.canPublish || data.publishedAt) && (
              <PublishResultsButton periodId={data.period.id} canPublish={data.canPublish} />
            )}
            {/* Her zaman yerinde: buton yalnızca yayımlanmış dönemde görünür, kaldırma mesajı ekran yenilendikten sonra da kalır. */}
            <UnpublishResultsButton periodId={data.period.id} canUnpublish={data.canUnpublish} />
          </div>
        </div>
        {data.autoCompute && (
          <AutoComputeResults
            periodId={data.period.id}
            initialState={data.autoCompute}
            canCompute={data.canCompute}
            hasResults={hasResults}
          />
        )}
        {helper.length > 0 && (
          <p data-results-helper="" className="flex items-start gap-1.5 text-sm text-[var(--text-secondary)]">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {helper.join(" · ")}
          </p>
        )}
      </div>

      {hasResults ? (
        <>
          <SprintSummary data={data} />
          <ResultsPeopleList people={data.participants.map(toResultsPerson)} typeOptions={typeOptions(data.participants)} />
        </>
      ) : (
        <EmptyState
          icon={<ChartColumn />}
          title="Sonuç yok"
          description="Dönem kapandıktan sonra program ekibi sonuçları hesapladığında burada görünür."
        />
      )}
    </>
  );
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "Europe/Istanbul" }).format(new Date(value));
}

function formatShortDateTime(value: string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(new Date(value));
}

function formatShortDate(value: string): string {
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" }).format(new Date(value));
}

/** Hesaplandı → Onaylandı → Yayımlandı, with the same data the page had (Efe 23 Ara). */
export function resultSteps(data: Pick<ResultsPageData, "computedAt" | "approval" | "publishedAt">): ResultStep[] {
  const approvedDate = data.approval ? formatShortDate(data.approval.approvedAt) : null;
  return [
    { key: "computed", label: "Hesaplandı", done: data.computedAt !== null, detail: data.computedAt ? formatShortDateTime(data.computedAt) : null },
    {
      key: "approved",
      label: "Onaylandı",
      done: data.approval !== null,
      detail: data.approval ? (data.approval.approverName ? `${data.approval.approverName} · ${approvedDate}` : approvedDate) : null,
    },
    { key: "published", label: "Yayımlandı", done: data.publishedAt !== null, detail: data.publishedAt ? formatShortDate(data.publishedAt) : null },
  ];
}

const TYPE_SHORT_LABELS: Record<string, string> = { self: "Öz", teammate: "Akran", mentor: "Mentor" };
const typeShort = (typeId: string) => TYPE_SHORT_LABELS[typeId] ?? typeLabel(typeId);

/** The folding row of one person: name, overall score, short type scores, and the detail as content. */
function toResultsPerson(participant: ParticipantView): ResultsPerson {
  return {
    id: participant.id,
    name: participant.name,
    scored: participant.overall.status === "scored",
    overallText: participant.overall.status === "scored" ? formatScore(participant.overall.score) : null,
    types: participant.typeScores.map((type) => ({
      typeId: type.typeId,
      short: typeShort(type.typeId),
      text: type.score === null ? null : formatScore(type.score),
    })),
    content: <ParticipantDetail participant={participant} />,
  };
}

/** The types of this period's people, for the Değerlendirme türü menu (in their first order). */
function typeOptions(participants: readonly ParticipantView[]): { value: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const participant of participants) {
    for (const type of participant.typeScores) if (!seen.has(type.typeId)) seen.set(type.typeId, typeShort(type.typeId));
  }
  return [...seen].map(([value, label]) => ({ value, label }));
}

/** US 3.1.5 AC3: kim ve ne zaman onayladı; ad bilinmiyorsa yalnızca tarih. */
export function ApprovalNote({ approval }: { approval: ResultsApproval }) {
  const date = formatDate(approval.approvedAt);
  return (
    <StatusMessage variant="success">
      Onaylandı — {approval.approverName ? `${approval.approverName} · ${date}` : date}
    </StatusMessage>
  );
}

/** Sprint toplamı ve ortalaması, ayrı etiketlerle ve katılımcı sayılarıyla (AC8). */
function SprintSummary({ data }: { data: ResultsPageData }) {
  const { sprint, typeWeights } = data;

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Sprint özeti</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {sprint === null ? (
          // Bu özellikten önce hesaplanmış dönemlerde kayıt yoktur.
          <p>Sprint özeti kaydedilmemiş. Görmek için sonuçları yeniden hesapla.</p>
        ) : sprint.total === null || sprint.average === null ? (
          <p>Hiçbir katılımcının genel puanı hesaplanamadığı için sprint toplamı ve ortalaması gösterilemiyor.</p>
        ) : (
          <dl className="grid grid-cols-2 gap-4">
            <div>
              <dt className="text-sm text-[var(--text-secondary)]">Sprint toplam puanı</dt>
              <dd className="font-heading text-display font-semibold tabular-nums">{formatScore(sprint.total)}</dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--text-secondary)]">Sprint ortalaması (1–5)</dt>
              <dd className="font-heading text-display font-semibold tabular-nums">{formatScore(sprint.average)}</dd>
            </div>
          </dl>
        )}
        {sprint && (
          <p className="text-sm">
            Sprint toplamına giren: {sprint.scoredCount} katılımcı · Girmeyen: {sprint.unscoredCount} katılımcı
            (genel puanı hesaplanamayan)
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
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`participant-${participant.id}`}>
      <h2 id={`participant-${participant.id}`}>
        {participant.name}
      </h2>
      <ParticipantDetail participant={participant} />
    </section>
  );
}

/** One person's detail: overall score, type scores, competency table and comments. */
function ParticipantDetail({ participant }: { participant: ParticipantView }) {
  const { overall } = participant;

  return (
    <div className="flex flex-col gap-3">
      {/* AC7, AC8: genel puan; hesaplanamazsa sıfır yerine açıklama. */}
      {overall.status === "scored" ? (
        <p>
          Genel dönem puanı: <strong className="tabular-nums">{formatScore(overall.score)}</strong>
        </p>
      ) : (
        <StatusMessage variant="warning" className="text-base">
          Genel puan hesaplanamadı
          {overall.missingTypeIds.length > 0 &&
            `: ${overall.missingTypeIds.map(typeLabel).join(", ")} puanı yok`}
          .
        </StatusMessage>
      )}

      {participant.typeScores.length > 0 && <TypeScores typeScores={participant.typeScores} />}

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
                <TableHead>Öz farkı</TableHead>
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
                  <TableCell>
                    <SelfGapCell selfGap={competency.selfGap} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Comments participant={participant} />
        </>
      )}
    </div>
  );
}

/**
 * US 3.1.1 (T3.1.1-1): değerlendirme türlerine göre puanlar.
 * Puan bir ondalıkla (AC5), değerlendirme yoksa "Değerlendirme yok" (AC3);
 * ağırlıklar sprint özetinde (Efe 23 Ara: satırlardaki rozetler kaldırıldı).
 */
function TypeScores({ typeScores }: { typeScores: TypeScoreView[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Değerlendirme türü</TableHead>
          <TableHead>Puan (1–5)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {typeScores.map((type) => (
          <TableRow key={type.typeId}>
            <TableCell>
              {/* Efe (23 Ara): no "Genel puana dahil · Ağırlık" badges on each row; the weights are in the sprint summary. */}
              <span className="font-medium">{typeLabel(type.typeId)}</span>
            </TableCell>
            <TableCell>
              {type.score === null ? (
                <span className="text-sm">{SYSTEM_MESSAGES.noEvaluation}</span>
              ) : (
                <span className={HEAT_CHIP_CLASS} style={heatStyle(type.score)}>{formatScore(type.score)}</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/**
 * US 3.1.3: öz puan ile akran ve mentorun ağırlıklı ortalaması arasındaki fark ve etiket.
 * Program ekibi farkı akran sayısından bağımsız görür (AC3).
 */
function SelfGapCell({ selfGap }: { selfGap: SelfGap | null }) {
  if (selfGap === null) return <span className="text-sm text-[var(--text-secondary)]">—</span>;

  return (
    <div className="flex flex-col items-start gap-1 py-2">
      <span className="font-semibold tabular-nums">{formatSelfGap(selfGap.gap)}</span>
      {selfGap.label && (
        <SelfGapBadge label={selfGap.label} />
      )}
    </div>
  );
}

/** AC4, AC5: ilişkinin puanı; mentor ve program yürütücüsünde her değerlendiricinin puanı adıyla. */
function RelationScore({ cell }: { cell: RelationCell }) {
  if (cell.score === null) return <span className="text-sm">{SYSTEM_MESSAGES.noEvaluation}</span>;

  return (
    <div className="flex flex-col gap-1 py-2">
      <span className={`${HEAT_CHIP_CLASS} w-fit`} style={heatStyle(cell.score)}>{formatScore(cell.score)}</span>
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

/** AC6: açık uçlu cevaplar ve yorumlar tür sekmeleri ve yetkinlik etiketiyle. */
function Comments({ participant }: { participant: ParticipantView }) {
  const withComments = participant.competencies.filter((c) => c.comments.length > 0);
  if (withComments.length === 0 && participant.inventoryTexts.length === 0) return null;

  const items: MyCommentItem[] = withComments.flatMap((competency) =>
    competency.comments.flatMap((group, groupIndex) =>
      group.texts.map((text, textIndex) => ({
        key: `${competency.id}-${group.relation}-${groupIndex}-${textIndex}`,
        text,
        kind: group.kind,
        source: group.raterName ? `${RELATION_LABELS[group.relation]} · ${group.raterName}` : RELATION_LABELS[group.relation],
        competencyName: competency.name,
        borderColor: RATER_COLORS[group.relation],
      })),
    ),
  );

  return (
    <div className="flex flex-col gap-3">
      <h3>Açık uçlu cevaplar ve yorumlar</h3>
      {items.length > 0 && <MyCommentTabs items={items} />}
      {participant.inventoryTexts.length > 0 && (
        <div className="flex flex-col gap-2 text-sm">
          <h4 className="font-semibold">Envanter soruları</h4>
          <ul className="list-disc pl-5">
            {participant.inventoryTexts.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
