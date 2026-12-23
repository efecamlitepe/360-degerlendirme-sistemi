"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";

import { selectClassName } from "./form-styles";
import type { IterationOption } from "./load-period-list";
import {
  PERIOD_LIST_PATH,
  periodListHref,
  type PeriodListFilters,
  type PeriodListView,
} from "./period-list-filters";

type PeriodIterationSelectProps = {
  iterations: readonly IterationOption[];
  selectedIterationId: number | null;
  filters: PeriodListFilters;
  query: string;
  view: PeriodListView;
};

/**
 * Iteration picker (`?donem=<id>`) for the top-right header bar of `/donemler`.
 * Changing it keeps the team, status, search and view; the sprint filter is
 * dropped because sprints belong to one iteration. Without JavaScript the form
 * is sent with the button in <noscript>.
 */
export function PeriodIterationSelect({
  iterations,
  selectedIterationId,
  filters,
  query,
  view,
}: PeriodIterationSelectProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (iterations.length === 0) return null;

  return (
    <form
      method="get"
      action={PERIOD_LIST_PATH}
      aria-busy={pending || undefined}
      className="inline-flex items-center"
    >
      <select
        id="donem-secici"
        name="donem"
        aria-label="Dönem"
        value={selectedIterationId !== null ? String(selectedIterationId) : ""}
        onChange={(event) => {
          const nextId = Number(event.target.value);
          if (!Number.isSafeInteger(nextId)) return;
          const href = periodListHref({
            iterationId: nextId,
            teamId: filters.teamId,
            status: filters.status,
            query,
            view,
          });
          startTransition(() => router.replace(href, { scroll: false }));
        }}
        className={cn(selectClassName, "w-auto min-w-48")}
      >
        {iterations.map((iteration) => (
          <option key={iteration.id} value={iteration.id}>
            {iteration.name}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="ml-2 text-sm font-medium">
          Göster
        </button>
      </noscript>
    </form>
  );
}
