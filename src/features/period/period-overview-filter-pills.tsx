"use client";

// Filters of the "Dönem özeti" as pills (038 EK 3, item 1):
// [📅 Program dönemi **Güz 2026** ˅] [Sprint **Tümü** ˅] [Durum **Tümü** ˅].
// Each pill is a real <select> with its <label>: the select lies transparent over
// the whole pill, so a click or the keyboard opens the native list, and the pill
// shows the label and the chosen value. Same GET form and behaviour as
// period-overview-table-filters.tsx: a change sends the form at once through
// SoftGetForm (no full reload, focus stays on the select); without JavaScript
// the <noscript> button sends it.
import type * as React from "react";
import { useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";

import { SoftGetForm } from "@/components/ui-kit/soft-get-form";

import { cn } from "cn";

import { PERIOD_LIST_PATH } from "./period-list-filters";

export type OverviewFilterPill = {
  /** Element id of the select (label htmlFor). */
  id: string;
  /** Query parameter name: "donem", "sprint", "status" on /donemler. */
  name: string;
  label: string;
  /** Selected value; "" is the "all" option. */
  value: string;
  /** Shown first with an empty value ("Tümü"); none for the program period. */
  allLabel?: string;
  options: readonly { id: string | number; name: string }[];
  /** Calendar icon before the label (the program period pill). */
  withCalendarIcon?: boolean;
};

/** Text shown as the pill's value: the chosen option, else the "all" text, else "—". */
export function filterPillValueText(pill: Pick<OverviewFilterPill, "value" | "allLabel" | "options">): string {
  if (pill.value !== "") {
    const option = pill.options.find((item) => String(item.id) === pill.value);
    if (option) return option.name;
  }
  return pill.allLabel ?? pill.options[0]?.name ?? "—";
}

export function PeriodOverviewFilterPills({
  pills,
  hidden,
  className,
}: {
  pills: readonly OverviewFilterPill[];
  /** Other page parameters to keep (search text, team, view). */
  hidden: Readonly<Record<string, string>>;
  className?: string;
}) {
  return (
    <SoftGetForm
      action={PERIOD_LIST_PATH}
      className={cn("flex flex-wrap items-center gap-3", className)}
      onChange={(event: React.FormEvent<HTMLFormElement>) => event.currentTarget.requestSubmit()}
    >
      {pills.map((pill) => (
        // Stable key: the pill stays mounted, so the changed select keeps focus.
        <FilterPill key={pill.id} pill={pill} />
      ))}
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <noscript>
        <button type="submit" className="text-sm font-medium">
          Uygula
        </button>
      </noscript>
    </SoftGetForm>
  );
}

function FilterPill({ pill }: { pill: OverviewFilterPill }) {
  // The shown value follows the select at once, before the new page data arrives.
  const [current, setCurrent] = useState(pill.value);
  // A new value from the server (after the address changed) replaces the local one.
  const [serverValue, setServerValue] = useState(pill.value);
  if (pill.value !== serverValue) {
    setServerValue(pill.value);
    setCurrent(pill.value);
  }
  return (
    <div
      data-slot="filter-pill"
      className={cn(
        "relative inline-flex h-11 items-center gap-2 rounded-full bg-[var(--bg-muted)] pr-3 pl-4 text-sm",
        "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--accent-default)]",
      )}
    >
      {pill.withCalendarIcon && (
        <CalendarDays aria-hidden="true" className="size-4 text-[var(--text-secondary)]" />
      )}
      <label htmlFor={pill.id} className="text-[var(--text-secondary)]">
        {pill.label}
      </label>
      <span aria-hidden="true" className="font-semibold text-[var(--text-primary)]">
        {filterPillValueText({ ...pill, value: current })}
      </span>
      <ChevronDown aria-hidden="true" className="size-4 text-[var(--text-secondary)]" />
      {/* The real control, transparent over the whole pill (screen readers read the label and value). */}
      <select
        id={pill.id}
        name={pill.name}
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
      >
        {pill.allLabel !== undefined && <option value="">{pill.allLabel}</option>}
        {pill.options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}
