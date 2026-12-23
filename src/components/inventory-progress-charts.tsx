"use client";

// US 9.2.2: envanter gelişimi grafikleri.
// US 9.2.1 ile ortak; katılımcı ve mentor ekranı kullanır. Aynı sayılar her grafiğin altındaki
// tabloda da var, bu yüzden grafik ekran okuyucuya tek bir görsel olarak sunulur.
// Tasarım kuralları §7: yatay sütun, legend üstte, her sütunun yanında değer,
// 0–5 ekseni, ipucu (tooltip) yok.
// Efe (23 Ara, rol revizesi): başlangıç ve bitiş, Gelişim karşılaştırmasındaki iki dönem renkleri
// (COMPARE_COLORS.first / .second, lib/ui-kit/chart-colors.ts); her çubuğun yanında değeri yazar.
// Dar ekran (US 9.2.1, PR #189): grafik kendi genişliğini ölçer. Ad sütunu çubuklara
// yeterli yer bırakmıyorsa (chartLayout) bölüm adı çubuğun üstüne yazılır ve yan
// boşluklar küçülür; geniş ekranda görünüm eskisiyle aynıdır.
// Genişlik ölçülene kadar grafik çizilmez (aynı yükseklikte boş yer tutucu); ölçülen
// genişlik Recharts'a ilk boyut olarak verilir, böylece ilk çizim de doğru düzende olur.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Bar, BarChart, CartesianGrid, Rectangle, ReferenceLine, XAxis, YAxis } from "recharts";
import type { BarShapeProps } from "recharts";

import { ChartContainer, ChartLegend, ChartLegendContent, type ChartConfig } from "@/components/ui/chart";
import { formatScore } from "@/features/results/calculate-results";

import { formatGap, gapDirection } from "@/features/mentor-inventory-progress/inventory-progress";
import { COMPARE_COLORS, DELTA_COLORS, DELTA_FILLS } from "@/lib/ui-kit/chart-colors";

const BAR_SIZE = 12;
const BAR_GAP = 3;
const GROUP_GAP = 14;
const SCORE_TICKS = [0, 1, 2, 3, 4, 5];
const COLOR = "var(--chart-single)";

/** Çubuk alanı (eksen) bundan darsa dar düzene geçilir: ±2 eksende +1,0 ≥ 40 px. */
export const MIN_PLOT_WIDTH = 160;
/** Dar düzende bölüm adı satırının yüksekliği (çubuğun üstünde). */
const NAME_LINE = 18;
/** 12 px yazıda bir karakterin yaklaşık genişliği; ad kısaltmada kullanılır. */
const CHAR_WIDTH = 7;

export type ChartLayout = {
  /** Ad sütunu genişliği; dar düzende 0 (ad çubuğun üstünde). */
  categoryWidth: number;
  marginLeft: number;
  marginRight: number;
  /** Bölüm adı çubuğun üstüne yazılır mı? */
  namesAbove: boolean;
};

/**
 * Grafik düzeni: geniş düzende çubuk alanı (genişlik − ad sütunu − yan boşluklar)
 * MIN_PLOT_WIDTH'ten azsa dar düzen. Genişlik bilinmiyorsa (ilk çizim) geniş düzen.
 */
export function chartLayout(
  width: number | null,
  wide: Omit<ChartLayout, "namesAbove">,
  narrow: { marginLeft: number; marginRight: number },
): ChartLayout {
  const plot = width === null ? Infinity : width - wide.categoryWidth - wide.marginLeft - wide.marginRight;
  if (plot >= MIN_PLOT_WIDTH) return { ...wide, namesAbove: false };
  return { categoryWidth: 0, ...narrow, namesAbove: true };
}

/** GapChart: geniş 150 + 64 + 64; dar ad üstte, iki yanda 48 (−2,0 ↓ / +2,0 ↑ etiketi sığar). */
export function gapChartLayout(width: number | null): ChartLayout {
  return chartLayout(
    width,
    { categoryWidth: 150, marginLeft: 64, marginRight: 64 },
    { marginLeft: 48, marginRight: 48 },
  );
}

/** ScorePairChart: geniş ad sütunu + sağda 56 (değer); dar ad üstte, solda 4. */
export function pairChartLayout(width: number | null, categoryWidth = 150): ChartLayout {
  return chartLayout(
    width,
    { categoryWidth, marginLeft: 0, marginRight: 56 },
    { marginLeft: 4, marginRight: 56 },
  );
}

/** Ad grafiğin genişliğine sığmıyorsa "…" ile kısaltılır; tam ad altındaki tabloda. */
export function fitLabel(name: string, width: number): string {
  const maxChars = Math.max(8, Math.floor((width - 8) / CHAR_WIDTH));
  return name.length <= maxChars ? name : `${name.slice(0, maxChars - 1).trimEnd()}…`;
}

/** Tarayıcıda boyamadan önce (useLayoutEffect), sunucuda uyarısız (useEffect). */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Kapsayıcının genişliği. Sunucuda null; tarayıcıda ilk boyamadan önce ölçülür
 * (getBoundingClientRect), sonra ResizeObserver ile güncellenir.
 */
function useElementWidth(): [RefObject<HTMLDivElement | null>, number | null] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const first = Math.round(element.getBoundingClientRect().width);
    if (first > 0) setWidth(first);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next !== undefined) setWidth(Math.round(next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Dar düzende çubuğun üstündeki bölüm adı. */
function NameAbove({ name, y, chartWidth }: { name: string; y: number; chartWidth: number }) {
  return (
    <text x={4} y={y - 5} fontSize={12} fill="var(--text-primary)">
      {fitLabel(name, chartWidth)}
    </text>
  );
}

/** ScorePairChart yüksekliği: satır başına iki çubuk (+ dar düzende ad satırı), legend ve eksen. */
export function pairChartHeight(rowCount: number, layout: ChartLayout): number {
  const groupHeight = 2 * BAR_SIZE + BAR_GAP + GROUP_GAP + (layout.namesAbove ? NAME_LINE : 0);
  return rowCount * groupHeight + 72;
}

/** GapChart yüksekliği: satır başına bir çubuk (+ dar düzende ad satırı) ve eksen. */
export function gapChartHeight(rowCount: number, layout: ChartLayout): number {
  return rowCount * (BAR_SIZE + 2 * GROUP_GAP + (layout.namesAbove ? NAME_LINE : 0)) + 48;
}

/**
 * Ölçülene kadar grafiğin yeri: geniş düzen yüksekliğinde boş kutu (sunucu çıktısı
 * ve ilk istemci çizimi aynı, hydration uyuşmazlığı olmaz).
 */
function ChartPlaceholder({ height }: { height: number }) {
  return <div aria-hidden="true" className="w-full" style={{ height }} />;
}

const PAIR_STYLE = {
  baseline: { fill: COMPARE_COLORS.first, fillOpacity: 1, stroke: COMPARE_COLORS.first, strokeWidth: 1.5 },
  end: { fill: COMPARE_COLORS.second, fillOpacity: 1, stroke: COMPARE_COLORS.second, strokeWidth: 1.5 },
} as const;

type PairKey = keyof typeof PAIR_STYLE;

function LegendIcon({ kind }: { kind: PairKey }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className="size-3 shrink-0">
      <rect x="0.75" y="0.75" width="10.5" height="10.5" rx="2" {...PAIR_STYLE[kind]} />
    </svg>
  );
}

const PAIR_CONFIG: ChartConfig = {
  baseline: { label: "Başlangıç", color: COMPARE_COLORS.first, icon: () => <LegendIcon kind="baseline" /> },
  end: { label: "Bitiş", color: COMPARE_COLORS.second, icon: () => <LegendIcon kind="end" /> },
};

export type PairChartRow = { name: string; baseline: number | null; end: number | null };

type PairChartProps = { rows: readonly PairChartRow[]; label: string; categoryWidth?: number };

/** Bölüm başına başlangıç ve bitiş puanı. Puanı olmayan sütun "Sonuç yok" yazar. */
export function ScorePairChart(props: PairChartProps) {
  const [ref, width] = useElementWidth();
  return (
    <div ref={ref} className="w-full">
      {width === null ? (
        <ChartPlaceholder
          height={pairChartHeight(props.rows.length, pairChartLayout(null, props.categoryWidth))}
        />
      ) : (
        <ScorePairChartBody {...props} width={width} />
      )}
    </div>
  );
}

/**
 * Ölçülmüş genişlikle grafik. Hook yok: düzen (pairChartLayout) burada uygulanır,
 * bu yüzden testte doğrudan çağrılıp öğe ağacı incelenebilir.
 */
export function ScorePairChartBody({
  rows,
  label,
  categoryWidth = 150,
  width,
}: PairChartProps & { width: number }) {
  const layout = pairChartLayout(width, categoryWidth);
  const data = rows.map((row) => ({ name: row.name, row, baseline: row.baseline ?? 0, end: row.end ?? 0 }));
  const height = pairChartHeight(rows.length, layout);

  return (
    <ChartContainer
      config={PAIR_CONFIG}
      role="img"
      aria-label={label}
      className="aspect-auto w-full"
      style={{ height }}
      initialDimension={{ width, height }}
    >
      <BarChart
        data={data}
        layout="vertical"
        barGap={BAR_GAP}
        barCategoryGap={GROUP_GAP}
        margin={{ top: 0, right: layout.marginRight, bottom: 0, left: layout.marginLeft }}
        accessibilityLayer={false}
      >
        <CartesianGrid horizontal={false} />
        <XAxis type="number" domain={[0, 5]} ticks={SCORE_TICKS} allowDataOverflow={false} />
        <YAxis
          type="category"
          dataKey="name"
          width={layout.categoryWidth}
          hide={layout.namesAbove}
          tickLine={false}
          axisLine={false}
        />
        <ChartLegend
          verticalAlign="top"
          itemSorter={(item) => (item.dataKey === "baseline" ? 0 : 1)}
          content={<ChartLegendContent verticalAlign="top" />}
        />
        {(["baseline", "end"] as const).map((kind) => (
          <Bar
            key={kind}
            dataKey={kind}
            name={kind}
            fill={PAIR_STYLE[kind].fill}
            barSize={BAR_SIZE}
            isAnimationActive={false}
            shape={(props: BarShapeProps) => (
              <PairBar
                {...props}
                kind={kind}
                nameAbove={layout.namesAbove && kind === "baseline" ? width : null}
              />
            )}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

/** `nameAbove`: dar düzende grafiğin genişliği (adı ilk çubuk çizer); yoksa null. */
function PairBar({ kind, nameAbove, ...props }: BarShapeProps & { kind: PairKey; nameAbove: number | null }) {
  const row = (props.payload as { row?: PairChartRow } | undefined)?.row;
  if (!row) return null;
  const score = row[kind];
  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  const width = Number(props.width ?? 0);
  const height = Number(props.height ?? 0);
  const textY = y + height / 2;
  const name = nameAbove === null ? null : <NameAbove name={row.name} y={y} chartWidth={nameAbove} />;

  if (score === null) {
    return (
      <g>
        {name}
        <text x={x + 4} y={textY} dominantBaseline="central" fontSize={12} fill="var(--text-secondary)">
          Sonuç yok
        </text>
      </g>
    );
  }

  return (
    <g>
      {name}
      <Rectangle x={x} y={y} width={width} height={height} radius={[0, 4, 4, 0]} {...PAIR_STYLE[kind]} />
      <text
        x={x + width + 6}
        y={textY}
        dominantBaseline="central"
        fontSize={12}
        fontWeight={kind === "end" ? 600 : 400}
        fill={kind === "end" ? "var(--text-primary)" : "var(--text-secondary)"}
        className="tabular-nums"
      >
        {formatScore(score)}
      </text>
    </g>
  );
}

const GAP_CONFIG: ChartConfig = { gap: { label: "Fark (bitiş − başlangıç)", color: COLOR } };

export type GapChartRow = { name: string; gap: number };

/** Fark ekseninin yarı genişliği: ±2, aşan fark varsa ±4. */
export function gapAxisLimit(rows: readonly GapChartRow[]): number {
  return rows.some((row) => Math.abs(row.gap) > 2) ? 4 : 2;
}

type GapChartProps = { rows: readonly GapChartRow[]; label: string };

/** Üyelerin bir bölümdeki farkı; sıfır ortada, artış sağa, düşüş sola. */
export function GapChart(props: GapChartProps) {
  const [ref, width] = useElementWidth();
  return (
    <div ref={ref} className="w-full">
      {width === null ? (
        <ChartPlaceholder height={gapChartHeight(props.rows.length, gapChartLayout(null))} />
      ) : (
        <GapChartBody {...props} width={width} />
      )}
    </div>
  );
}

/**
 * Ölçülmüş genişlikle fark grafiği. Hook yok: düzen (gapChartLayout) burada
 * uygulanır, bu yüzden testte doğrudan çağrılıp öğe ağacı incelenebilir.
 */
export function GapChartBody({ rows, label, width }: GapChartProps & { width: number }) {
  const limit = gapAxisLimit(rows);
  const ticks = limit === 2 ? [-2, -1, 0, 1, 2] : [-4, -2, 0, 2, 4];
  const layout = gapChartLayout(width);
  const data = rows.map((row) => ({ name: row.name, gap: row.gap }));
  const height = gapChartHeight(rows.length, layout);

  return (
    <ChartContainer
      config={GAP_CONFIG}
      role="img"
      aria-label={label}
      className="aspect-auto w-full"
      style={{ height }}
      initialDimension={{ width, height }}
    >
      <BarChart
        data={data}
        layout="vertical"
        barCategoryGap={GROUP_GAP}
        margin={{ top: 8, right: layout.marginRight, bottom: 0, left: layout.marginLeft }}
        accessibilityLayer={false}
      >
        <CartesianGrid horizontal={false} />
        <XAxis
          type="number"
          domain={[-limit, limit]}
          ticks={ticks}
          tickFormatter={(value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0")}
          allowDataOverflow={false}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={layout.categoryWidth}
          hide={layout.namesAbove}
          tickLine={false}
          axisLine={false}
        />
        <ReferenceLine x={0} stroke="var(--border-strong)" />
        <Bar
          dataKey="gap"
          barSize={BAR_SIZE}
          isAnimationActive={false}
          shape={(props: BarShapeProps) => (
            <GapBar {...props} nameAbove={layout.namesAbove ? width : null} />
          )}
        />
      </BarChart>
    </ChartContainer>
  );
}

const DIRECTION_ARROW = { up: " ↑", down: " ↓", same: "" } as const;

/** `nameAbove`: dar düzende grafiğin genişliği (bölüm adı çubuğun üstüne); yoksa null. */
function GapBar({ nameAbove, ...props }: BarShapeProps & { nameAbove: number | null }) {
  const payload = props.payload as { gap?: number; name?: string } | undefined;
  const gap = Number(payload?.gap ?? 0);
  const direction = gapDirection(gap);
  // recharts gives a negative width for bars left of zero.
  const rawX = Number(props.x ?? 0);
  const rawWidth = Number(props.width ?? 0);
  const x = rawWidth < 0 ? rawX + rawWidth : rawX;
  const width = Math.abs(rawWidth);
  const y = Number(props.y ?? 0);
  const height = Number(props.height ?? 0);
  const isNegative = gap < 0;
  const radius: [number, number, number, number] = isNegative ? [4, 0, 0, 4] : [0, 4, 4, 0];

  return (
    <g>
      {nameAbove !== null ? <NameAbove name={payload?.name ?? ""} y={y} chartWidth={nameAbove} /> : null}
      {width > 0 && (
        <Rectangle x={x} y={y} width={width} height={height} radius={radius} fill={DELTA_FILLS[direction]} />
      )}
      <text
        x={isNegative ? x - 6 : x + width + 6}
        y={y + height / 2}
        dominantBaseline="central"
        textAnchor={isNegative ? "end" : "start"}
        fontSize={12}
        fontWeight={600}
        fill={DELTA_COLORS[direction]}
        className="tabular-nums"
      >
        {formatGap(gap)}
        {DIRECTION_ARROW[direction]}
      </text>
    </g>
  );
}
