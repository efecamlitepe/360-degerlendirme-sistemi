"use client";

// Efe (23 Ara): the results page's people, filtered and folded. Filters: name search, Durum (genel puanı
// hesaplanan / hesaplanamayan) and Değerlendirme türü (people with a score for that type), the same menus
// as the sprint page (FilterSelect). The filters live in the address (?ara=, ?durum=, ?tur=;
// history.replaceState, like the sprint page), so a reload keeps them; filtering is in the browser only.
// Each person is a folding row: closed it shows the name, the overall score (or "Hesaplanamadı") and a
// short line of the type scores; open it shows the existing detail (rendered by the server).
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type ChangeEvent, type MouseEvent, type ReactNode } from "react";
import { ChevronDown, SearchX } from "lucide-react";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect } from "@/components/ui-kit/filter-select";

export type ResultsPerson = {
  id: string;
  name: string;
  /** Genel puan hesaplandı mı? */
  scored: boolean;
  /** "3,42" or null (not scored). */
  overallText: string | null;
  /** Short type scores, e.g. [{ typeId: "self", short: "Öz", text: "3,8" }]; text null = no evaluation. */
  types: { typeId: string; short: string; text: string | null }[];
  /** The open detail (server-rendered). */
  content: ReactNode;
};

export const RESULTS_FILTER_PARAMS = { query: "ara", status: "durum", type: "tur" } as const;
const STATUS_VALUES = { scored: "hesaplanan", unscored: "hesaplanamayan" } as const;
const ALL = "tum";

type Filters = { query: string; status: string; type: string };

function readFilters(params: URLSearchParams, typeIds: readonly string[]): Filters {
  const status = params.get(RESULTS_FILTER_PARAMS.status) ?? "";
  const type = params.get(RESULTS_FILTER_PARAMS.type) ?? "";
  return {
    query: (params.get(RESULTS_FILTER_PARAMS.query) ?? "").slice(0, 100),
    status: Object.values(STATUS_VALUES).includes(status as never) ? status : ALL,
    type: typeIds.includes(type) ? type : ALL,
  };
}

/** Address with these filters, keeping every other parameter of the page. */
function filterHref(params: URLSearchParams, next: Partial<Filters>): string {
  const out = new URLSearchParams(params);
  const set = (key: string, value: string | undefined) => {
    if (value === undefined) return;
    if (value === "" || value === ALL) out.delete(key);
    else out.set(key, value);
  };
  set(RESULTS_FILTER_PARAMS.query, next.query);
  set(RESULTS_FILTER_PARAMS.status, next.status);
  set(RESULTS_FILTER_PARAMS.type, next.type);
  const query = out.toString();
  return query === "" ? "?" : `?${query}`;
}

function replaceAddress(href: string) {
  const url = href === "?" ? window.location.pathname : `${window.location.pathname}${href}`;
  window.history.replaceState(null, "", url);
}

export function matchesFilters(person: ResultsPerson, filters: Filters): boolean {
  const query = filters.query.trim().toLocaleLowerCase("tr-TR");
  if (query && !person.name.toLocaleLowerCase("tr-TR").includes(query)) return false;
  if (filters.status === STATUS_VALUES.scored && !person.scored) return false;
  if (filters.status === STATUS_VALUES.unscored && person.scored) return false;
  if (filters.type !== ALL && !person.types.some((type) => type.typeId === filters.type && type.text !== null)) return false;
  return true;
}

export function ResultsPeopleList({
  people,
  typeOptions,
}: {
  people: readonly ResultsPerson[];
  /** Değerlendirme türü menu: the types of this period, e.g. [{ value: "self", label: "Öz" }]. */
  typeOptions: readonly { value: string; label: string }[];
}) {
  const params = new URLSearchParams(useSearchParams()?.toString() ?? "");
  const filters = readFilters(params, typeOptions.map((option) => option.value));
  const shown = useMemo(() => people.filter((person) => matchesFilters(person, filters)), [people, filters.query, filters.status, filters.type]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const filtered = filters.query.trim() !== "" || filters.status !== ALL || filters.type !== ALL;
  const clearHref = filterHref(params, { query: "", status: ALL, type: ALL });
  const allOpen = shown.length > 0 && shown.every((person) => open.has(person.id));

  function toggle(id: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function onSearch(event: ChangeEvent<HTMLInputElement>) {
    replaceAddress(filterHref(params, { query: event.target.value }));
  }

  return (
    <section aria-labelledby="results-people-heading" className="flex flex-col gap-4">
      <h2 id="results-people-heading" className="sr-only">
        Katılımcılar
      </h2>
      <div role="group" aria-label="Katılımcıları filtrele" className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--text-secondary)]">Kişi</span>
          <input
            type="search"
            data-results-search=""
            defaultValue={filters.query}
            onChange={onSearch}
            placeholder="İsimle ara"
            maxLength={100}
            className="min-h-11 w-56 max-w-full rounded-[var(--radius-field)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm shadow-[var(--shadow-rest)] outline-none placeholder:text-[var(--text-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] sm:min-h-10"
          />
        </label>
        <FilterSelect
          label="Durum"
          selectedValue={filters.status}
          options={[
            { value: ALL, label: "Tümü", href: filterHref(params, { status: ALL }) },
            { value: STATUS_VALUES.scored, label: "Genel puanı hesaplanan", href: filterHref(params, { status: STATUS_VALUES.scored }) },
            { value: STATUS_VALUES.unscored, label: "Hesaplanamayan", href: filterHref(params, { status: STATUS_VALUES.unscored }) },
          ]}
        />
        {typeOptions.length > 0 && (
          <FilterSelect
            label="Değerlendirme türü"
            selectedValue={filters.type}
            options={[
              { value: ALL, label: "Tümü", href: filterHref(params, { type: ALL }) },
              ...typeOptions.map((option) => ({ ...option, href: filterHref(params, { type: option.value }) })),
            ]}
          />
        )}
        {filtered && <ClearLink href={clearHref} />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" data-results-summary="" className="text-sm text-[var(--text-secondary)] tabular-nums">
          {filtered ? (
            <>
              <b className="font-semibold text-[var(--text-primary)]">{shown.length}</b> / {people.length} kişi gösteriliyor
            </>
          ) : (
            `${people.length} kişi`
          )}
        </p>
        {shown.length > 0 && (
          <button
            type="button"
            data-results-toggle-all=""
            onClick={() => setOpen(allOpen ? new Set() : new Set(shown.map((person) => person.id)))}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {allOpen ? "Tümünü kapat" : "Tümünü aç"}
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          titleAs="h3"
          title="Bu filtreye uyan kişi yok"
          description="Başka bir isim, durum ya da tür dene."
          action={<ClearLink href={clearHref} />}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((person) => {
            const isOpen = open.has(person.id);
            const panelId = `results-person-${person.id}`;
            return (
              <li
                key={person.id}
                data-person-row=""
                className="rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)]"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggle(person.id)}
                  className="flex min-h-14 w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--radius-card)] px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
                >
                  <span className="min-w-0 flex-1 truncate font-heading text-base font-semibold text-[var(--text-primary)]">
                    {person.name}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--text-secondary)] tabular-nums">
                    {person.types.map((type) => (
                      <span key={type.typeId} data-type={type.typeId}>
                        {type.short} <b className="font-semibold text-[var(--text-primary)]">{type.text ?? "—"}</b>
                      </span>
                    ))}
                  </span>
                  {person.overallText !== null ? (
                    <span className="font-heading text-lg font-semibold text-[var(--text-primary)] tabular-nums">
                      <span className="sr-only">Genel puan </span>
                      {person.overallText}
                    </span>
                  ) : (
                    <Badge variant="warning">Hesaplanamadı</Badge>
                  )}
                  <ChevronDown
                    aria-hidden="true"
                    className={cn("size-4 shrink-0 text-[var(--text-secondary)] transition-transform", isOpen && "rotate-180")}
                  />
                </button>
                <div id={panelId} hidden={!isOpen} className="border-t border-[var(--border-default)] p-4">
                  {person.content}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ClearLink({ href }: { href: string }) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    replaceAddress(href);
    // The search box is uncontrolled: empty it too.
    const box = document.querySelector<HTMLInputElement>("[data-results-search]");
    if (box) box.value = "";
  }
  return (
    <a href={href} onClick={onClick} className={buttonVariants({ variant: "outline", size: "sm" })}>
      Filtreleri temizle
    </a>
  );
}
