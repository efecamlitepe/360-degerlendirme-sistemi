// Server Component for "/sonuclarim/envanter-gelisimi" (US 7.2.1 + US 9.2.1).
// The participant's own version of the mentor's member detail (US 9.2.2):
// no team average, no member switcher, no mentor links. Pure presentation; the
// numbers come from the database and my-inventory-progress.ts. The group
// selection is a plain GET form, so it works without JavaScript.
import { ArrowDown, ArrowUp, ClipboardList } from "lucide-react";

import { BackLink } from "@/components/ui-kit/back-link";

import { GapChart, ScorePairChart } from "@/components/inventory-progress-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FieldLabel } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  AnswerChange,
  MemberSectionCell,
} from "@/features/mentor-inventory-progress/inventory-progress";
import { formatGap, gapDirection } from "@/features/mentor-inventory-progress/inventory-progress";
import { selectClassName } from "@/features/period/form-styles";
import { SoftGetForm } from "@/components/ui-kit/soft-get-form";

import { formatScore } from "./calculate-results";
import {
  inventoryChangeLabel,
  MY_INVENTORY_MESSAGES,
  MY_INVENTORY_STATUS_NOTES,
  type MyInventoryPageData,
  type MyInventoryProgress,
} from "./my-inventory-progress";

export const INVENTORY_PROGRESS_PATH = "/sonuclarim/envanter-gelisimi";
export const INVENTORY_GROUP_PARAM = "grup";

const EMPTY_CELL = "—";

export function MyInventoryProgressView({ data }: { data: MyInventoryPageData }) {
  const progress = data.progress;
  return (
    <section className="flex w-full flex-col gap-6" aria-labelledby="inventory-progress-heading">
      <div className="flex flex-col gap-3">
        <BackLink href="/sonuclarim">Sonuçlarıma dön</BackLink>
        <h1 id="inventory-progress-heading">Envanter gelişimi</h1>
        {progress ? (
          <p className="text-sm text-[var(--text-secondary)]">{progress.group.label}</p>
        ) : null}
      </div>

      {data.groups.length > 1 && progress ? <GroupForm data={data} selectedKey={progress.group.key} /> : null}

      {/* AC5: inventory scores are separate from the sprint score. */}
      <StatusMessage variant="info">{MY_INVENTORY_MESSAGES.scoreNote}</StatusMessage>

      {progress === null ? (
        <EmptyState
          icon={<ClipboardList />}
          title={MY_INVENTORY_MESSAGES.noResults}
          description="Başlangıç ve bitiş envanterinin sonucu yayımlandığında gelişimini burada görebilirsin."
        />
      ) : (
        <ProgressContent progress={progress} />
      )}
    </section>
  );
}

function GroupForm({ data, selectedKey }: { data: MyInventoryPageData; selectedKey: string }) {
  return (
    <SoftGetForm
      action={INVENTORY_PROGRESS_PATH}
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <Field className="sm:max-w-xs sm:flex-1">
        <FieldLabel htmlFor="inventory-group">İterasyon</FieldLabel>
        {/* key: a new selection from the server resets the uncontrolled select. */}
        <select
          key={selectedKey}
          id="inventory-group"
          name={INVENTORY_GROUP_PARAM}
          defaultValue={selectedKey}
          className={selectClassName}
        >
          {data.groups.map((group) => (
            <option key={group.key} value={group.key}>
              {group.label}
            </option>
          ))}
        </select>
      </Field>
      <Button type="submit">Göster</Button>
    </SoftGetForm>
  );
}

function ProgressContent({ progress }: { progress: MyInventoryProgress }) {
  const gapRows = progress.sections.flatMap((cell) =>
    cell.gap === null ? [] : [{ name: cell.section, gap: cell.gap }],
  );

  return (
    <>
      {progress.status !== "compared" ? (
        <StatusMessage variant="warning">{MY_INVENTORY_STATUS_NOTES[progress.status]}</StatusMessage>
      ) : null}

      <div className="grid gap-5 md:grid-cols-2">
        <HighlightCard label="En çok gelişen bölüm" cells={progress.highlights.mostImproved} />
        <HighlightCard label="En çok gerileyen bölüm" cells={progress.highlights.mostDeclined} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Bölüm puanları</CardTitle>
        </CardHeader>
        <CardContent>
          <ScorePairChart
            label="Bölüm bazında başlangıç ve bitiş envanteri puanlarınız; ayrıntılar aşağıdaki tabloda"
            rows={progress.sections.map((cell) => ({
              name: cell.section,
              baseline: cell.baseline,
              end: cell.end,
            }))}
          />
        </CardContent>
      </Card>

      {gapRows.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Bölüm farkları</CardTitle>
          </CardHeader>
          <CardContent>
            <GapChart
              label="Bölüm bazında bitiş ile başlangıç envanteri arasındaki fark; ayrıntılar aşağıdaki tabloda"
              rows={gapRows}
            />
          </CardContent>
        </Card>
      ) : null}

      <SectionTable sections={progress.sections} />
      <AnswerChanges answers={progress.answers} />
    </>
  );
}

function HighlightCard({ label, cells }: { label: string; cells: readonly MemberSectionCell[] }) {
  return (
    <Card className="gap-2 px-5">
      <p className="text-sm text-[var(--text-secondary)]">{label}</p>
      <p className="font-heading text-h3 font-semibold">
        {cells.length === 0 ? EMPTY_CELL : cells.map((cell) => cell.section).join(", ")}
      </p>
      {cells.length === 1 ? (
        <ScoreChange cell={cells[0]} />
      ) : cells.length > 1 ? (
        // A tie: every section with its own scores (PR #189 review), not the first one's.
        <ul className="flex flex-col gap-1">
          {cells.map((cell) => (
            <li key={cell.section}>
              <ScoreChange cell={cell} showSection />
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

/** "2,0 → 3,0 +1,0 Artış"; with `showSection`, the section name first. */
function ScoreChange({ cell, showSection = false }: { cell: MemberSectionCell; showSection?: boolean }) {
  if (cell.baseline === null || cell.end === null) return null;
  return (
    <p className="inline-flex flex-wrap items-center gap-2 text-sm text-[var(--text-secondary)] tabular-nums">
      {showSection ? <span className="text-[var(--text-primary)]">{cell.section}:</span> : null}
      <span>
        {formatScore(cell.baseline)} → {formatScore(cell.end)}
      </span>
      <GapText gap={cell.gap} />
    </p>
  );
}

function SectionTable({ sections }: { sections: readonly MemberSectionCell[] }) {
  return (
    <section aria-labelledby="inventory-section-table" className="flex flex-col gap-3">
      <h2 id="inventory-section-table">Bölüm tablosu</h2>
      <p className="text-sm text-[var(--text-secondary)]">
        Fark = bitiş − başlangıç. Fark 0&apos;dan büyükse artış, küçükse azalış, 0 ise değişmedi
        olarak gösterilir. Eksik ya da karşılaştırılamayan bölümde fark hesaplanmaz.
      </p>
      <Table>
        <TableCaption className="sr-only">Bölüm bazında envanter puanlarınız ve farkları</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Bölüm</TableHead>
            <TableHead scope="col" className="text-right">
              Başlangıç (1–5)
            </TableHead>
            <TableHead scope="col" className="text-right">
              Bitiş (1–5)
            </TableHead>
            <TableHead scope="col" className="text-right">
              Fark
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sections.map((cell) => (
            <TableRow key={cell.section}>
              <TableHead scope="row" className="font-normal">
                {cell.section}
              </TableHead>
              <TableCell className="text-right tabular-nums">
                {cell.baseline === null ? EMPTY_CELL : formatScore(cell.baseline)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {cell.end === null ? EMPTY_CELL : formatScore(cell.end)}
              </TableCell>
              <TableCell className="text-right">
                <GapText gap={cell.gap} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

/**
 * "+0,4 Artış" / "−0,3 Azalış" / "0,0 Değişmedi" (Kararlar 5). The text
 * carries the meaning; arrow and colour only support it (design rules §7).
 */
function GapText({ gap }: { gap: number | null }) {
  if (gap === null) return <span className="text-[var(--text-secondary)]">{EMPTY_CELL}</span>;
  const direction = gapDirection(gap);
  const text = `${formatGap(gap)} ${inventoryChangeLabel(gap)}`;
  if (direction === "up") {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-[var(--status-success-fg)] tabular-nums">
        <ArrowUp className="size-4 shrink-0" aria-hidden="true" />
        {text}
      </span>
    );
  }
  if (direction === "down") {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-[var(--status-error-fg)] tabular-nums">
        <ArrowDown className="size-4 shrink-0" aria-hidden="true" />
        {text}
      </span>
    );
  }
  return <span className="tabular-nums">{text}</span>;
}

const ANSWER_BADGES = {
  changed: { label: "Değişti", variant: "info" },
  same: { label: "Değişmedi", variant: "neutral" },
  unknown: { label: "Karşılaştırılamaz", variant: "warning" },
} as const;

function AnswerChanges({ answers }: { answers: readonly AnswerChange[] }) {
  return (
    <section aria-labelledby="inventory-answer-changes" className="flex flex-col gap-3">
      <h2 id="inventory-answer-changes">Cevap değişimleri</h2>
      <p className="text-sm text-[var(--text-secondary)]">
        Puanlanmayan envanter sorularında başlangıç ve bitiş cevabınız. Bu cevaplar puana girmez.
      </p>
      {answers.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Bu envanterde puanlanmayan soru yok.</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">Puanlanmayan soruların cevap değişimleri</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Soru</TableHead>
              <TableHead scope="col">Başlangıç</TableHead>
              <TableHead scope="col">Bitiş</TableHead>
              <TableHead scope="col">Durum</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {answers.map((answer) => {
              const badge =
                answer.changed === true
                  ? ANSWER_BADGES.changed
                  : answer.changed === false
                    ? ANSWER_BADGES.same
                    : ANSWER_BADGES.unknown;
              return (
                <TableRow key={answer.questionId}>
                  <TableHead scope="row" className="font-normal whitespace-normal">
                    <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                      {answer.section}
                    </span>
                    {answer.question}
                  </TableHead>
                  <TableCell className="whitespace-normal">{answer.before ?? EMPTY_CELL}</TableCell>
                  <TableCell className="whitespace-normal">{answer.after ?? EMPTY_CELL}</TableCell>
                  <TableCell>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
