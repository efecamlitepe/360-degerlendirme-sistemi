import type * as React from "react";
import { cn } from "cn";
import { DELTA_FILLS } from "@/lib/ui-kit/chart-colors";
import { heatBand, heatBandStyle } from "@/lib/ui-kit/heat-band";

/** Change cell in the shared soft tone (Efe, 23 Ara): the size of the change is the number, the colour its direction. */
export function changeSolid(value: number | null): { background: string; color?: string } {
  if (value === null || value === 0) return { background: "var(--bg-card)" };
  return { background: value > 0 ? DELTA_FILLS.up : DELTA_FILLS.down, color: "var(--text-primary)" };
}

/** Background and text colour of a 1–5 score cell: the shared heat scale. */
export function scoreTint(value: number | null): { background: string; color?: string } {
  return value === null ? { background: "var(--bg-card)" } : heatBandStyle(heatBand(value));
}

export type HeatmapRow = {
  key: string;
  label: React.ReactNode;
  /** One cell per column: text shown, background and, on a full tone, the text colour. */
  cells: readonly { text: React.ReactNode; background: string; color?: string; title?: string }[];
};

/** Grid of coloured cells with row and column headers (prototype `.heat`), as a real table. */
export function Heatmap({
  columns,
  rows,
  caption,
  className,
}: {
  columns: readonly React.ReactNode[];
  rows: readonly HeatmapRow[];
  caption: string;
  className?: string;
}) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[560px] border-separate border-spacing-1 text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <td />
            {columns.map((column, index) => (
              <th key={index} scope="col" className="p-1.5 text-center text-xs font-semibold text-[var(--text-secondary)]">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="pr-2 text-left font-semibold whitespace-nowrap">
                {row.label}
              </th>
              {row.cells.map((cell, index) => (
                <td
                  key={index}
                  title={cell.title}
                  className="rounded-lg p-2.5 text-center font-semibold tabular-nums"
                  style={{ background: cell.background, color: cell.color }}
                >
                  {cell.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
