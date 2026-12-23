"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatScoreValue, formatSignedDelta } from "@/features/results/comparison-shared";

import type { CompetencyComparison } from "./comparison";
import { Delta, SectionNote, SideLegend, sideValueText } from "./parts";
import { BOTH_SIDES, changeLineColor, formatScaleTick, pairLefts, scoreScale, SIDE_COLORS, type ScoreScale } from "./side-style";
import { tip, TipArea } from "./tip-area";

type CompetencyCardProps = {
  rows: readonly CompetencyComparison[];
  firstLabel: string;
  secondLabel: string;
  /** Same person or squad on both sides: the difference is progress, so it gets a colour. */
  judged: boolean;
};

/**
 * Label sides so that the two numbers never sit on each other: the lower score on the left.
 * Efe (23 Ara): one zoomed axis for all rows (scoreScale), the dots at least 24px apart, the line between
 * them thick and coloured by the direction of the change when it is progress (same person or squad).
 */
function Dumbbell({
  row,
  firstLabel,
  secondLabel,
  scale,
  judged,
}: {
  row: CompetencyComparison;
  firstLabel: string;
  secondLabel: string;
  scale: ScoreScale;
  judged: boolean;
}) {
  const points = [
    { score: row.first.score, color: SIDE_COLORS.first },
    { score: row.second.score, color: SIDE_COLORS.second },
  ].flatMap((point) => (point.score === null ? [] : [{ ...point, score: point.score }]));
  const low = Math.min(...points.map((point) => point.score));
  const high = Math.max(...points.map((point) => point.score));
  const pair = points.length === 2 && low !== high;
  const lefts = pair ? pairLefts(scale, low, high) : { low: `${scale.percent(low)}%`, high: `${scale.percent(high)}%` };
  return (
    <div
      className="relative mx-12 h-11 xl:mx-9"
      {...tip(row.name, `${firstLabel}: ${sideValueText(row.first)}`, `${secondLabel}: ${sideValueText(row.second)}`, `Fark: ${formatSignedDelta(row.delta)}`)}
    >
      {scale.ticks.map((tick) => (
        <span key={tick} className="absolute inset-y-0 w-px bg-[var(--border-default)]" style={{ left: `${scale.percent(tick)}%` }} />
      ))}
      {pair ? (
        <span
          data-slot="change-line"
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full"
          style={{ left: lefts.low, right: `calc(100% - ${lefts.high})`, background: changeLineColor(row.first.score, row.second.score, judged) }}
        />
      ) : null}
      {(points.length === 2 && low === high ? [{ score: low, color: BOTH_SIDES }] : points).map((point) => (
        <span
          key={point.color}
          className="absolute top-1/2 size-4 -translate-1/2 rounded-full border-2 border-[var(--bg-surface)]"
          style={{ left: !pair ? `${scale.percent(point.score)}%` : point.score === low ? lefts.low : lefts.high, background: point.color }}
        />
      ))}
      <span
        className="absolute top-1/2 -translate-y-1/2 pr-3 text-sm font-semibold tabular-nums"
        style={{ right: `calc(100% - ${lefts.low})` }}
      >
        {formatScoreValue(low)}
      </span>
      {pair ? (
        <span
          className="absolute top-1/2 -translate-y-1/2 pl-3 text-sm font-semibold tabular-nums"
          style={{ left: lefts.high }}
        >
          {formatScoreValue(high)}
        </span>
      ) : null}
    </div>
  );
}

export function CompetencyCard({ rows, firstLabel, secondLabel, judged }: CompetencyCardProps) {
  const [asTable, setAsTable] = useState(false);
  // One axis for every row, so the rows stay comparable.
  const scale = scoreScale(rows.flatMap((row) => [row.first.score, row.second.score]));

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Yetkinlikler</CardTitle>
        <CardDescription>
          {judged ? "Değişime" : "Farka"} göre sıralı · {scale.zoomed ? `ölçek ${scale.label} (yakınlaştırılmış)` : "puan 0–5"}
        </CardDescription>
        {rows.length > 0 ? (
          <CardAction>
            <Button variant="ghost" size="sm" onClick={() => setAsTable((current) => !current)}>
              {asTable ? "Grafik olarak göster" : "Tablo olarak göster"}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 ? (
          <SectionNote>Bu seçimde yetkinlik puanı yok.</SectionNote>
        ) : asTable ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Yetkinlik</TableHead>
                <TableHead className="text-right">{firstLabel}</TableHead>
                <TableHead className="text-right">{secondLabel}</TableHead>
                <TableHead className="text-right">Fark</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{sideValueText(row.first)}</TableCell>
                  <TableCell className="text-right tabular-nums">{sideValueText(row.second)}</TableCell>
                  <TableCell className="text-right">
                    <Delta value={row.delta} judged={judged} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <>
            <SideLegend first={firstLabel} second={secondLabel} />
            <TipArea>
              <ul>
                {rows.map((row) => (
                  <li
                    key={row.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t border-[var(--border-default)] pt-2 sm:grid-cols-[8.5rem_minmax(0,1fr)_4.75rem] sm:border-0 sm:pt-0"
                  >
                    <span className="text-sm font-semibold">{row.name}</span>
                    <span className="sr-only">
                      {firstLabel}: {sideValueText(row.first)}, {secondLabel}: {sideValueText(row.second)}
                    </span>
                    <div aria-hidden="true" className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                      <Dumbbell row={row} firstLabel={firstLabel} secondLabel={secondLabel} scale={scale} judged={judged} />
                    </div>
                    <Delta value={row.delta} judged={judged} className="justify-self-end" />
                  </li>
                ))}
              </ul>
              <div aria-hidden="true" className="sm:grid sm:grid-cols-[8.5rem_minmax(0,1fr)_4.75rem] sm:gap-x-3">
                <div className="relative mx-12 h-5 sm:col-start-2 xl:mx-9">
                  {scale.ticks.map((tick) => (
                    <span
                      key={tick}
                      className="absolute -translate-x-1/2 text-xs text-[var(--text-secondary)] tabular-nums"
                      style={{ left: `${scale.percent(tick)}%` }}
                    >
                      {formatScaleTick(tick)}
                    </span>
                  ))}
                </div>
              </div>
            </TipArea>
          </>
        )}
      </CardContent>
    </Card>
  );
}
