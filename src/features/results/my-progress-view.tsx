// Server Component for "/sonuclarim/gelisim" (US 3.3.5). Pure presentation:
// the scores and masking are done on the server (my-competency-progress.ts,
// load-my-results.ts). The selection form is a plain GET form, so it works
// without JavaScript.
import { TrendingUp } from "lucide-react";

import { BackLink } from "@/components/ui-kit/back-link";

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
import { selectClassName } from "@/features/period/form-styles";
import { SoftGetForm } from "@/components/ui-kit/soft-get-form";

import { formatScore, RELATIONS } from "./calculate-results";
import { RELATION_LABELS } from "./load-results";
import { MAX_PROGRESS_PERIODS, type MyCompetencyProgress } from "./my-competency-progress";
import { DifferenceCell } from "./my-comparison-view";
import { ChangeBars, ChangeKpis } from "./change-visuals";
import { MyProgressChart } from "./my-progress-chart";
import type { MyProgressPageData } from "./my-progress-data";

export const PROGRESS_PATH = "/sonuclarim/gelisim";
export const PROGRESS_PERIOD_PARAM = "donem";
export const PROGRESS_RELATION_PARAM = "iliski";

export const PROGRESS_MESSAGES = {
  notEnoughPeriods: "Gelişimi görmek için en az iki yayımlanmış dönem gerekir.",
  selectTwo: "Karşılaştırma için en az iki dönem seç.",
  tooMany: `En fazla ${MAX_PROGRESS_PERIODS} dönem seçebilirsin.`,
} as const;

export function MyProgressView({ data }: { data: MyProgressPageData }) {
  return (
    <section className="flex w-full flex-col gap-6" aria-labelledby="progress-heading">
      <div className="flex flex-col gap-3">
        <BackLink href="/sonuclarim">Sonuçlarıma dön</BackLink>
        <h1 id="progress-heading">
          Yetkinlik Gelişimim
        </h1>
      </div>

      {data.notEnoughPeriods ? (
        <EmptyState
          icon={<TrendingUp />}
          title={PROGRESS_MESSAGES.notEnoughPeriods}
          description="İkinci dönemin sonuçları yayımlandığında gelişimini burada görebilirsin."
        />
      ) : (
        <>
          <SelectionForm data={data} />
          {data.tooManySelected ? (
            <StatusMessage variant="info">
              {PROGRESS_MESSAGES.tooMany}
            </StatusMessage>
          ) : data.progress ? (
            <ProgressResult progress={data.progress} />
          ) : (
            <StatusMessage variant="info">
              {PROGRESS_MESSAGES.selectTwo}
            </StatusMessage>
          )}
        </>
      )}
    </section>
  );
}

function SelectionForm({ data }: { data: MyProgressPageData }) {
  const selected = new Set(data.selectedIds);
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Dönem ve ilişki seç</CardTitle>
      </CardHeader>
      <CardContent>
        {/* key: a new selection from the server resets the uncontrolled fields. */}
        <SoftGetForm
          key={`${data.selectedIds.join(",")}-${data.relation}`}
          action={PROGRESS_PATH}
          className="flex flex-col gap-4"
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-semibold">
              Dönemler (en fazla {MAX_PROGRESS_PERIODS})
            </legend>
            {data.periods.map((period) => (
              <label
                key={period.id}
                className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm"
              >
                <input
                  type="checkbox"
                  name={PROGRESS_PERIOD_PARAM}
                  value={period.id}
                  defaultChecked={selected.has(period.id)}
                  className="size-4 accent-[var(--accent-default)]"
                />
                {period.title}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field className="sm:max-w-xs sm:flex-1">
              <FieldLabel htmlFor="progress-relation">İlişki</FieldLabel>
              <select
                id="progress-relation"
                name={PROGRESS_RELATION_PARAM}
                defaultValue={data.relation}
                className={selectClassName}
              >
                {RELATIONS.map((relation) => (
                  <option key={relation} value={relation}>
                    {RELATION_LABELS[relation]}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit">Göster</Button>
          </div>
        </SoftGetForm>
      </CardContent>
    </Card>
  );
}

function ProgressResult({ progress }: { progress: MyCompetencyProgress }) {
  if (progress.rows.length === 0) {
    return (
      <EmptyState
        icon={<TrendingUp />}
        title="Gösterilecek sonuç bulunamadı"
        description="Seçilen dönemlerde yetkinlik puanı yok."
      />
    );
  }

  const titles = progress.periods.map((period) => period.title);
  const relationLabel = RELATION_LABELS[progress.relation];
  const changeItems = progress.rows.map((row) => ({ label: row.competencyName, difference: row.difference }));

  return (
    <section className="flex flex-col gap-3" aria-labelledby="progress-result-heading">
      <h2 id="progress-result-heading">
        {relationLabel}: {titles.join(" → ")}
      </h2>
      <ChangeKpis items={changeItems} />
      <ChangeBars
        title="Yetkinlik bazında değişim"
        description={`${titles[0]} → ${titles[titles.length - 1]}`}
        items={changeItems}
      />
      <MyProgressChart
        periodTitles={titles}
        rows={progress.rows.map((row) => ({
          name: row.competencyName,
          cells: row.cells.map(({ status, score }) => ({ status, score })),
        }))}
      />
      <p className="text-sm text-[var(--text-secondary)]">
        Fark = en yeni dönem − en eski dönem. Fark 0&apos;dan büyükse artış, küçükse azalış, 0
        ise değişmedi olarak gösterilir.
      </p>
      <Table>
        <TableCaption className="sr-only">
          {relationLabel} yetkinlik puanları: {titles.join(", ")}
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Yetkinlik</TableHead>
            {progress.periods.map((period) => (
              <TableHead key={period.id} scope="col">
                {period.title} (1–5)
              </TableHead>
            ))}
            <TableHead scope="col">Fark</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {progress.rows.map((row) => (
            <TableRow key={row.competencyId}>
              <TableHead scope="row">{row.competencyName}</TableHead>
              {row.cells.map((cell) => (
                <TableCell key={cell.periodId} className="tabular-nums">
                  {cell.score === null ? "—" : formatScore(cell.score)}
                </TableCell>
              ))}
              <TableCell>
                <DifferenceCell cell={row} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
