"use client";

import Link from "next/link";
import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { ChevronDown, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";

import { filterPeople, personInitials } from "./people";

export type PickerPerson = {
  id: string;
  name: string;
  completed: boolean;
  href: string;
};

/** Badge of a person: sent the baseline form or not (prototype "✓ Envanter" / "Bekliyor"). */
export function InventoryStatusBadge({ completed }: { completed: boolean }) {
  return completed ? <Badge variant="success">✓ Envanter</Badge> : <Badge variant="neutral">Bekliyor</Badge>;
}

/** Searchable person picker (prototype `personPicker`): each row is a link to the person's result. */
export function ParticipantPicker({
  people,
  selectedId,
}: {
  people: readonly PickerPerson[];
  selectedId: string | null;
}) {
  const [query, setQuery] = useState("");
  const selected = people.find((person) => person.id === selectedId) ?? null;
  const shown = filterPeople(people, query);

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Katılımcı seç"
        disabled={people.length === 0}
        className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-[var(--radius-field)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-default)] hover:bg-[var(--accent-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] disabled:cursor-not-allowed disabled:opacity-60 sm:w-[340px]"
      >
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--bg-card)] text-xs font-semibold"
        >
          {selected ? personInitials(selected.name) : <Search className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">
            {selected ? selected.name : people.length === 0 ? "Katılımcı yok" : "Katılımcı seç"}
          </span>
          <span className="block text-xs text-[var(--text-secondary)]">{people.length} katılımcı</span>
        </span>
        <ChevronDown className="size-4 text-[var(--text-secondary)]" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Popover.Popup className="w-[340px] max-w-[92vw] rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-2 text-[var(--text-primary)] shadow-lg outline-none">
            <input
              type="search"
              aria-label="Katılımcı ara"
              placeholder="İsimle ara…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="mb-1.5 w-full rounded-[var(--radius-field)] border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm outline-none focus:border-[var(--accent-default)]"
            />
            <ul className="max-h-72 overflow-y-auto">
              {shown.length === 0 ? (
                <li className="px-2.5 py-2 text-sm text-[var(--text-secondary)]">Eşleşen katılımcı yok.</li>
              ) : (
                shown.map((person) => (
                  <li key={person.id}>
                    <Link
                      href={person.href}
                      aria-current={person.id === selectedId ? "page" : undefined}
                      className="flex items-center gap-2.5 rounded-[var(--radius-button)] px-2.5 py-2 text-sm transition-colors hover:bg-[var(--accent-subtle)] aria-[current=page]:font-semibold"
                    >
                      <span
                        aria-hidden="true"
                        className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--bg-card)] text-[11px] font-semibold"
                      >
                        {personInitials(person.name)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{person.name}</span>
                      <InventoryStatusBadge completed={person.completed} />
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
