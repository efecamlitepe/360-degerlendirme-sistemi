// Sonuçlar → Genel bakış'ın "Program geneli" ve "Sprint karşılaştırması" kartları (Efe, 23 Aralık 2026). Yalnız
// gösterir; değerler load-team-results.ts'den. Çubuklar ve gösterge ilk açılışta sıfırdan dolar (globals.css,
// overview-*; hareket azaltılmışsa animasyon yok).
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type * as React from "react";

import { Gauge } from "@/components/ui-kit/gauge";
import { LineChart } from "@/components/ui-kit/line-chart";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { SectionCard } from "@/components/ui-kit/section-card";
import { formatScore } from "@/features/results/calculate-results";
import { scorePercent } from "@/features/results/result-visuals-math";
import { cn } from "@/lib/utils";

import type { TeamResultsPageData } from "./load-team-results";
import { type SprintComparisonRow, teamExtremes } from "./team-results-extras";

/** "+0,2 ↑" / "−0,1 ↓"; gösterilen fark 0,0 ise nötr. */
function ChangeBadge({ value, suffix }: { value: number; suffix?: string }) {
  const rounded = Math.round(value * 10) / 10;
  const Icon = rounded === 0 ? Minus : rounded > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--radius-button)] px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums",
        rounded === 0
          ? "bg-[var(--bg-muted)] text-[var(--text-primary)]"
          : rounded > 0
            ? "bg-[color-mix(in_srgb,var(--status-success-fg)_12%,var(--bg-surface))] text-[var(--status-success-fg)]"
            : "bg-[color-mix(in_srgb,var(--status-error-fg)_12%,var(--bg-surface))] text-[var(--status-error-fg)]",
      )}
    >
      {rounded === 0 ? "" : rounded > 0 ? "+" : "−"}
      {formatScore(Math.abs(rounded))}
      <Icon aria-hidden="true" className="size-3" />
      {suffix}
    </span>
  );
}

function Stat({ label, detail, value }: { label: string; detail?: string; value: string }) {
  return (
    <div className="flex items-baseline gap-3 border-t border-[var(--border-default)] py-2 text-sm">
      <dt className="shrink-0 text-[var(--text-secondary)]">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-baseline justify-end gap-2">
        {detail && (
          <span className="truncate" title={detail}>
            {detail}
          </span>
        )}
        <b className="tabular-nums">{value}</b>
      </dd>
    </div>
  );
}

export function ProgramCard({
  data,
  levelDistribution,
}: {
  data: TeamResultsPageData;
  /** Kişilerin seviyelere dağılımı; yalnız program ekibine sayfada üretilir. */
  levelDistribution?: React.ReactNode;
}) {
  const overview = data.programOverview;
  const average = overview?.overall.average ?? null;
  const delta = data.previousSprintDelta ?? null;
  const percent = data.sprintComparison?.rows.find((row) => row.sprintId === data.selectedSprint?.id)?.percent ?? null;
  const extremes = teamExtremes(data.teams);
  return (
    <SectionCard
      title="Program geneli"
      description={
        overview ? (
          <>
            {overview.publishedTeamCount} / {overview.teamCount} ekip yayımlandı
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-center">
        {average === null ? (
          <p className="font-heading text-display font-semibold text-[var(--text-secondary)]">—</p>
        ) : (
          <>
            <Gauge value={average} label="Program genel puanı (1–5)" valueText={formatScore(average)} rise className="max-w-[240px]" />
            <p className="-mt-3 font-heading text-display leading-none font-semibold tabular-nums">
              {formatScore(average)}
              <span className="text-base font-semibold text-[var(--text-secondary)]"> / 5</span>
            </p>
          </>
        )}
        {delta === null ? (
          <p className="text-sm text-[var(--text-secondary)]">Önceki sprintle karşılaştırma yok</p>
        ) : (
          <p className="flex justify-center">
            <ChangeBadge value={delta} suffix="önceki sprinte göre" />
          </p>
        )}
      </div>
      {(percent !== null || extremes) && (
        <dl className="border-b border-[var(--border-default)]">
          {percent !== null && <Stat label="Katılım" value={`%${percent}`} />}
          {extremes && (
            <>
              <Stat label="En yüksek ekip" detail={extremes.highest.name} value={formatScore(extremes.highest.score)} />
              <Stat label="En düşük ekip" detail={extremes.lowest.name} value={formatScore(extremes.lowest.score)} />
            </>
          )}
        </dl>
      )}
      {levelDistribution}
    </SectionCard>
  );
}

function SprintRow({
  row,
  previousAverage,
  programAverage,
  color,
}: {
  row: SprintComparisonRow;
  previousAverage: number | null;
  programAverage: number | null;
  color: string;
}) {
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold">{row.name}</span>
        {row.average !== null ? (
          <span className="ml-auto inline-flex items-center gap-2 tabular-nums">
            {row.percent !== null && <span className="text-[var(--text-secondary)]">%{row.percent} katılım</span>}
            {previousAverage !== null && <ChangeBadge value={row.average - previousAverage} />}
            <b className="text-base">{formatScore(row.average)}</b>
          </span>
        ) : (
          <span className="text-[var(--text-secondary)]">{row.published ? "Puan yok" : "Henüz yayımlanmadı"}</span>
        )}
      </div>
      {row.average !== null ? (
        <div className="relative">
          <MeterBar percent={scorePercent(row.average)} size="lg" color={color} className="overview-meter-rise" />
          {programAverage !== null && (
            <span
              aria-hidden="true"
              title={`Program ortalaması: ${formatScore(programAverage)}`}
              className="absolute -inset-y-1 border-l-2 border-dashed border-[var(--border-strong)]"
              style={{ left: `${scorePercent(programAverage)}%` }}
            />
          )}
        </div>
      ) : (
        !row.published &&
        row.endsLabel && <p className="text-xs text-[var(--text-secondary)]">Sprint bitişi: {row.endsLabel}</p>
      )}
    </li>
  );
}

/**
 * "Sprint karşılaştırması" (Efe, 21 ve 23 Ara): iterasyonun her sprinti bir satır (puan, katılım, bir önceki puanlı
 * sprinte göre fark). En az iki sprintin puanı varsa üstte trend çizgisi. Kesikli çizgi bu sprintlerin ortalaması. Puan
 * sprintin bütün değerlendirmelerinin (turlar dahil) dönem ağırlıklarıyla hesaplanmış genel ortalaması (sprintScore).
 */
export function SprintComparison({ data }: { data: TeamResultsPageData }) {
  const rows = data.sprintComparison?.rows ?? [];
  const average = data.sprintComparison?.programAverage ?? null;
  if (rows.length === 0) return null;
  const scored = rows.filter((row) => row.average !== null);
  return (
    <SectionCard title="Sprint karşılaştırması" description="Sprint genel puanı · kesikli çizgi program ortalaması">
      {scored.length >= 2 && (
        <LineChart
          label="Sprint puan trendi (0–5)"
          labels={scored.map((row) => row.name)}
          min={0}
          height={150}
          className="overview-trend-rise overflow-visible"
          series={[
            ...(average === null
              ? []
              : [{ name: "Program ortalaması", color: "var(--border-strong)", dashed: true, dots: false, values: scored.map(() => average) }]),
            { name: "Sprint puanı", color: "var(--chart-single)", values: scored.map((row) => row.average) },
          ]}
        />
      )}
      <ul className="flex flex-col gap-4">
        {rows.map((row, index) => (
          <SprintRow
            key={row.sprintId}
            row={row}
            previousAverage={rows.slice(0, index).findLast((item) => item.average !== null)?.average ?? null}
            programAverage={average}
            color="var(--chart-single)"
          />
        ))}
      </ul>
    </SectionCard>
  );
}
