// Envanter döneminin sonuç ekranı (CU-z8r3fecdtp): program ekibi onaydan önce bölüm puanlarını ve gelişim
// farkını görür. Yalnızca gösterir; veri inventory-results.ts'den gelir.
import { ClipboardList } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LongText } from "@/components/ui-kit/long-text";

import { ApproveResultsButton } from "./approve-results-button";
import { formatScore } from "./calculate-results";
import type {
  InventoryAnswerView,
  InventoryParticipantView,
  InventoryResultsData,
  InventorySectionView,
} from "./inventory-results";
import { RESULT_MESSAGES } from "./messages";
import { focusParticipants } from "./participant-focus";
import { ParticipantFocusBar } from "./participant-focus-bar";
import { PublishResultsButton } from "./publish-results-button";
import { ApprovalNote, formatDate } from "./results-view";
import { formatSelfGap } from "./self-gap";
import { UnpublishResultsButton } from "./unpublish-results-button";

export function InventoryResultsView({
  data,
  focusParticipantId = null,
  returnPath = null,
}: {
  data: InventoryResultsData;
  /** `?kisi=`: only this participant is shown (and the period actions are hidden). */
  focusParticipantId?: string | null;
  /** `?geri=`: page the single-participant view links back to. */
  returnPath?: string | null;
}) {
  const { participants, focused } = focusParticipants(data.participants, focusParticipantId);

  return (
    <>
      <div className="flex flex-col gap-3">
        {focused && <ParticipantFocusBar periodId={data.period.id} name={focused.name} returnPath={returnPath} />}
        <h1>{data.period.title ?? "Envanter dönemi"} · Sonuçlar</h1>
        <p className="max-w-[65ch] text-sm text-[var(--text-secondary)]">
          Puanlar envanter formunun bölümlerine göre, cevaplardan hesaplanır. Fark, yalnızca iki envanterde de puanlanan
          sorulardan bulunur. Envanterler genel puana girmez.
        </p>
        {data.approval && <ApprovalNote approval={data.approval} />}
        {data.publishedAt && (
          <StatusMessage variant="success">Yayımlandı — {formatDate(data.publishedAt)}</StatusMessage>
        )}
        {/* Onay ve yayın bütün ekibin işidir: tek kişi gösterilirken butonlar yoktur. */}
        {!focused && data.canApprove && (
          <ApproveResultsButton
            periodId={data.period.id}
            description="Dönemin envanter sonuçları onaylanacak. Onaydan sonra yayımlayabilirsiniz."
          />
        )}
        {/* Yayından sonra da yerinde kalır: bildirim sonucu mesajı kaybolmasın (results-view.tsx ile aynı). */}
        {!focused && (data.canPublish || data.publishedAt) && (
          <PublishResultsButton periodId={data.period.id} canPublish={data.canPublish} />
        )}
        {!focused && <UnpublishResultsButton periodId={data.period.id} canUnpublish={data.canUnpublish} />}
      </div>

      {participants.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="Sonuç yok"
          description={data.isClosed ? RESULT_MESSAGES.noInventoryAnswers : RESULT_MESSAGES.inventoryNotClosed}
        />
      ) : (
        participants.map((participant) => <ParticipantSection key={participant.id} participant={participant} />)
      )}
    </>
  );
}

function ParticipantSection({ participant }: { participant: InventoryParticipantView }) {
  const isEmpty = participant.sections.length === 0 && participant.answers.length === 0;

  return (
    <section className="flex flex-col gap-3" aria-labelledby={`participant-${participant.id}`}>
      <h2 id={`participant-${participant.id}`} className="text-lg font-medium">
        {participant.name}
      </h2>
      {isEmpty && (
        // Aynı iterasyonda aynı türden daha yeni bir dönem varsa sonuçta o kullanılır.
        <p className="text-sm">Bu dönemden gösterilecek cevap yok; katılımcının daha yeni bir envanteri olabilir.</p>
      )}
      {participant.sections.length > 0 && <SectionTable sections={participant.sections} />}
      {participant.answers.length > 0 && <AnswerTable answers={participant.answers} />}
    </section>
  );
}

function SectionTable({ sections }: { sections: InventorySectionView[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Bölüm</TableHead>
          <TableHead className="text-right">Başlangıç (1–5)</TableHead>
          <TableHead className="text-right">Bitiş (1–5)</TableHead>
          <TableHead className="text-right">Fark</TableHead>
          <TableHead className="text-right">Karşılaştırılan soru</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sections.map((row) => (
          <TableRow key={row.section}>
            <TableCell className="font-medium">{row.section}</TableCell>
            <TableCell className="text-right tabular-nums">{scoreText(row.baselineScore)}</TableCell>
            <TableCell className="text-right tabular-nums">{scoreText(row.endScore)}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">
              {row.gap === null ? "—" : formatSelfGap(row.gap)}
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.comparedQuestionCount}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Puanlanmayan sorular: puan yerine iki cevap yan yana. */
function AnswerTable({ answers }: { answers: InventoryAnswerView[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-medium">Puanlanmayan sorular</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Soru</TableHead>
            <TableHead>Başlangıç cevabı</TableHead>
            <TableHead>Bitiş cevabı</TableHead>
            <TableHead>Değişim</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {answers.map((row) => (
            <TableRow key={row.questionId} className="h-auto align-top">
              <TableCell className="min-w-52 py-2 whitespace-normal">
                <LongText text={row.questionText} className="font-medium" />
              </TableCell>
              <TableCell className="min-w-36 py-2 whitespace-normal wrap-anywhere">{answerText(row.baselineAnswers)}</TableCell>
              <TableCell className="min-w-36 py-2 whitespace-normal wrap-anywhere">{answerText(row.endAnswers)}</TableCell>
              <TableCell className="py-2">
                {row.isChanged === null ? (
                  "—"
                ) : (
                  <Badge variant={row.isChanged ? "info" : "neutral"}>{row.isChanged ? "Değişti" : "Aynı"}</Badge>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const scoreText = (score: number | null) => (score === null ? "—" : formatScore(score));

function answerText(answers: string[] | null) {
  if (answers === null || answers.length === 0) return "—";
  if (answers.length === 1) return answers[0];
  return (
    <ul className="list-disc pl-5">
      {answers.map((answer) => (
        <li key={answer}>{answer}</li>
      ))}
    </ul>
  );
}
