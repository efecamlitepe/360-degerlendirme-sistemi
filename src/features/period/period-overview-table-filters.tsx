"use client";

// Filter row of the "Dönem özeti" card (035; pill dropdowns since 038 EK 3):
// "[📅 Program dönemi Güz 2026 ˅] [Sprint Tümü ˅] [Durum Tümü ˅]". Each pill is
// a real <select> laid over the pill, invisible but clickable and focusable,
// with its own <label>, so keyboard and screen readers get the native control.
// A change sends the GET form at once; without JavaScript the <noscript> button
// sends it. SoftGetForm replaces the address without a full reload, so this
// form stays mounted and the changed select keeps focus (035 EK 2).
import { useState } from "react";
import type * as React from "react";
import { CalendarDays, ChevronDown } from "lucide-react";

import { SoftGetForm } from "@/components/ui-kit/soft-get-form";

import { PERIOD_LIST_PATH } from "./period-list-filters";

export type OverviewSelect = {
  id: string;
  name: string;
  label: string;
  value: string;
  /** Shown first with an empty value ("Tümü"); none for the program period. */
  allLabel?: string;
  /** Calendar icon before the label (the program period pill). */
  withIcon?: boolean;
  options: readonly { id: string | number; name: string }[];
};

export function PeriodOverviewFilters({
  selects,
  hidden,
}: {
  selects: readonly OverviewSelect[];
  /** Other page parameters to keep (search text, team, view). */
  hidden: Readonly<Record<string, string>>;
}) {
  return (
    <SoftGetForm
      action={PERIOD_LIST_PATH}
      className="flex flex-wrap items-center gap-3"
      onChange={(event: React.FormEvent<HTMLFormElement>) => event.currentTarget.requestSubmit()}
    >
      {selects.map((select) => (
        <FilterPill key={select.id} select={select} />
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

function optionName(select: OverviewSelect, value: string): string {
  const option = select.options.find((item) => String(item.id) === value);
  return option?.name ?? select.allLabel ?? "";
}

function FilterPill({ select }: { select: OverviewSelect }) {
  // The pill shows the chosen value at once; a new value from the server (back
  // button, another link) replaces it ("previous prop" pattern, no effect).
  const [value, setValue] = useState(select.value);
  const [serverValue, setServerValue] = useState(select.value);
  if (serverValue !== select.value) {
    setServerValue(select.value);
    setValue(select.value);
  }

  return (
    <div className="relative inline-flex h-11 items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-card)] px-4 text-sm has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-2 has-[select:focus-visible]:outline-[var(--accent-default)]">
      {select.withIcon && <CalendarDays aria-hidden="true" className="size-4 text-[var(--text-secondary)]" />}
      <label htmlFor={select.id} className="text-[var(--text-secondary)]">
        {select.label}
      </label>
      <span aria-hidden="true" className="font-semibold text-[var(--text-primary)]">
        {optionName(select, value)}
      </span>
      <ChevronDown aria-hidden="true" className="size-4 text-[var(--text-secondary)]" />
      <select
        id={select.id}
        name={select.name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
      >
        {select.allLabel !== undefined && <option value="">{select.allLabel}</option>}
        {select.options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}
