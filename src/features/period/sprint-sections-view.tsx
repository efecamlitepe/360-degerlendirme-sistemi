"use client";

// The sprint page's filter and its sections: one per squad with its evaluations in order, then the
// inventories (not split by squad: one entry per kind). Everything is already on the page, so a choice
// applies at once in the browser; the address keeps it for reload, back and sharing. The choices are
// links, so they also work before the script loads.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import { ClipboardList, SearchX, ChevronDown } from "lucide-react";
import { cn } from "cn";

import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect } from "@/components/ui-kit/filter-select";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { SEGMENTED_RAIL_CLASS, segmentedButtonClass } from "@/lib/ui-kit/segmented";
import { HIT_AREA } from "@/components/ui-kit/link-button";
import { TONE_ICON_CLASSES } from "@/lib/ui-kit/tones";

import { periodDetailPath } from "./period-detail";
import { SprintSquadCards } from "./period-list";
import { completionPercent } from "./period-overview-table";
import { OverviewStatusPill } from "./period-overview-table-view";
import {
  ALL_SPRINT_EVALUATIONS,
  filterSprintSections,
  INVENTORY_EVALUATION,
  knownFilters,
  parseSprintPageFilters,
  sprintFilterHref,
  sprintFilterOptions,
  sprintViewOf,
  type SprintInventory,
  type SprintPageFilters,
  type SprintSections,
} from "./sprint-sections";

const CARD_CLASS =
  "rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]";
/** Value of each menu's "all" choice (Tüm squadlar, Tüm türler, İkisi de). */
const ALL_VALUE = "tum";
const FOCUS_CLASS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]";

export function SprintSectionsView({
  sections,
  pageHref,
  canManage,
  canDelete,
}: {
  sections: SprintSections;
  pageHref: string;
  canManage: boolean;
  canDelete: boolean;
}) {
  // The address is the only state: Next.js updates this hook on history.replaceState too.
  const filters = knownFilters(sections, parseSprintPageFilters(Object.fromEntries(useSearchParams())));
  const shown = filterSprintSections(sections, filters);
  const { filtered, clearHref } = sprintFilterState(sections, filters, pageHref);

  return (
    <>
      <SprintFilter sections={sections} filters={filters} pageHref={pageHref} />
      {/* Efe (23 Ara): a new choice redraws the sections with a short fade and slide (key = the
          choice), so the change is seen; none with prefers-reduced-motion. */}
      <div
        key={`${filters.teamId ?? ""}|${filters.evaluation ?? ""}`}
        data-filter-results=""
        className="flex flex-col gap-6 duration-200 animate-in fade-in-0 slide-in-from-bottom-1 motion-reduce:animate-none"
      >
      {shown.squads.map((squad) => {
        const headingId = `squad-${squad.teamId}`;
        return (
          <section key={squad.teamId} aria-labelledby={headingId} className="flex flex-col gap-3">
            <h2 id={headingId} className="text-h2 font-semibold text-[var(--text-primary)]">
              {squad.label} · {squad.name}
            </h2>
            {squad.cards.length > 0 ? (
              <SprintSquadCards cards={squad.cards} canManage={canManage} canDelete={canDelete} />
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">Henüz değerlendirme yok.</p>
            )}
          </section>
        );
      })}
      {shown.inventories.length > 0 && <InventorySection inventories={shown.inventories} />}
      {shown.squads.length === 0 && shown.inventories.length === 0 && (
        <EmptyState
          icon={<SearchX />}
          title="Bu filtreye uyan değerlendirme yok"
          description="Başka bir squad ya da tür seçin."
          action={filtered ? <ClearFiltersLink href={clearHref} /> : undefined}
        />
      )}
      </div>
    </>
  );
}

function SprintFilter({
  sections,
  filters,
  pageHref,
}: {
  sections: SprintSections;
  filters: SprintPageFilters;
  pageHref: string;
}) {
  const state = sprintFilterState(sections, filters, pageHref);
  const { options, view, showTypes, showSquads, showKinds, link, typeChoice, typeReset, filtered, clearHref } = state;
  const { teamId, evaluation } = filters;
  if (options.views.length === 0 && !showTypes && !showSquads && !showKinds) return null;
  // How many evaluations a choice shows, together with the other filter.
  const countText = (next: SprintPageFilters) => `${countEvaluations(sections, next)} değerlendirme`;
  const total = countEvaluations(sections, { evaluation: typeReset });
  const shownCount = countEvaluations(sections, { teamId, evaluation: typeChoice ?? typeReset });
  const choiceLabels = [
    showSquads && teamId !== undefined ? options.squads.find((option) => option.value === String(teamId))?.label : null,
    showTypes && typeChoice !== undefined ? options.types.find((option) => option.value === typeChoice)?.label : null,
  ].filter((label): label is string => Boolean(label));
  return (
    <div role="group" aria-label="Değerlendirmeleri filtrele" className="flex flex-col gap-4">
      {options.views.length > 0 && (
        <nav aria-label="Değerlendirme türü" className={cn(SEGMENTED_RAIL_CLASS, "w-full sm:w-fit")}>
          {[{ value: undefined, label: "Tümü" }, ...options.views].map((option) => (
            <FilterLink
              key={option.label}
              href={link({ evaluation: option.value })}
              selected={view === (option.value ?? "all")}
              className={segmentedButtonClass(
                view === (option.value ?? "all"),
                "min-h-11 flex-1 justify-center px-2 text-center sm:min-h-9 sm:flex-none sm:px-4",
              )}
            >
              {option.label}
            </FilterLink>
          ))}
        </nav>
      )}
      {(showSquads || showTypes || showKinds) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {showSquads && (
            <FilterSelect
              label="Squad"
              selectedValue={teamId === undefined ? ALL_VALUE : String(teamId)}
              options={[
                {
                  value: ALL_VALUE,
                  label: "Tüm squadlar",
                  description: countText({ evaluation: typeChoice }),
                  href: link({ evaluation }),
                },
                ...options.squads.map((option) => ({
                  value: option.value,
                  label: option.label,
                  description: countText({ teamId: Number(option.value), evaluation: typeChoice }),
                  href: link({ teamId: Number(option.value), evaluation: evaluation ?? ALL_SPRINT_EVALUATIONS }),
                })),
              ]}
            />
          )}
          {showTypes && (
            <FilterSelect
              label="Tür"
              selectedValue={typeChoice ?? ALL_VALUE}
              options={[
                {
                  value: ALL_VALUE,
                  label: "Tüm türler",
                  description: countText({ teamId }),
                  href: link({ teamId, evaluation: typeReset }),
                },
                ...options.types.map((option) => ({
                  value: option.value,
                  label: option.label,
                  description: countText({ teamId, evaluation: option.value }),
                  href: link({ teamId, evaluation: option.value }),
                })),
              ]}
            />
          )}
          {showKinds && (
            <FilterSelect
              label="Envanter"
              selectedValue={options.inventoryKinds.some((option) => option.value === evaluation) ? evaluation! : ALL_VALUE}
              options={[
                {
                  value: ALL_VALUE,
                  label: "İkisi de",
                  href: link({ evaluation: options.views.length > 0 ? INVENTORY_EVALUATION : undefined }),
                },
                ...options.inventoryKinds.map((option) => ({
                  value: option.value,
                  label: option.label,
                  href: link({ evaluation: option.value }),
                })),
              ]}
            />
          )}
          {filtered && <ClearFiltersLink href={clearHref} />}
        </div>
      )}
      {(showSquads || showTypes) && (
        // Efe (23 Ara): the result of a choice is said in words (and read out), so a change is noticed.
        <p aria-live="polite" data-filter-summary="" className="-mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
          {filtered ? (
            <>
              <b className="font-semibold text-[var(--text-primary)]">{shownCount}</b> / {total} değerlendirme gösteriliyor
              {choiceLabels.map((label) => ` · ${label}`).join("")}
            </>
          ) : (
            `${total} değerlendirme`
          )}
        </p>
      )}
    </div>
  );
}

/** The filter's choices and addresses, shared by the filter row and the empty result. */
function sprintFilterState(sections: SprintSections, filters: SprintPageFilters, pageHref: string) {
  const options = sprintFilterOptions(sections);
  const view = sprintViewOf(filters);
  const { teamId, evaluation } = filters;
  // Without the tabs the page has one view, so its own choices are always shown.
  const showTypes = options.types.length > 1 && (view === ALL_SPRINT_EVALUATIONS || options.views.length === 0);
  const showSquads = options.squads.length > 1 && view !== INVENTORY_EVALUATION;
  const showKinds = options.inventoryKinds.length > 0 && (view === INVENTORY_EVALUATION || options.views.length === 0);
  const link = (next: SprintPageFilters) => sprintFilterHref(pageHref, next);
  // A chosen evaluation type (not a view or an inventory kind), and the "all types" address.
  const typeChoice = options.types.some((option) => option.value === evaluation) ? evaluation : undefined;
  const typeReset = options.views.length > 0 ? ALL_SPRINT_EVALUATIONS : undefined;
  const filtered = (showSquads && teamId !== undefined) || (showTypes && typeChoice !== undefined);
  const clearHref = link({ evaluation: showTypes ? typeReset : evaluation });
  return { options, view, showTypes, showSquads, showKinds, link, typeChoice, typeReset, filtered, clearHref };
}

/**
 * The evaluations a choice shows: one per type row of each shown card (a type filter keeps only that
 * row on each card, so counting cards would not change). A card without rows counts once.
 */
function countEvaluations(sections: SprintSections, filters: SprintPageFilters): number {
  return filterSprintSections(sections, filters).squads.reduce(
    (sum, squad) => sum + squad.cards.reduce((cards, card) => cards + Math.max(card.summary?.rows.length ?? 0, 1), 0),
    0,
  );
}

/** "Filtreleri temizle" as a small outline button (Efe 23 Ara), like the page's other buttons. */
function ClearFiltersLink({ href }: { href: string }) {
  return (
    <FilterLink href={href} selected={false} className={buttonVariants({ variant: "outline", size: "sm" })}>
      Filtreleri temizle
    </FilterLink>
  );
}

function FilterLink({
  href,
  selected,
  className,
  children,
}: {
  href: string;
  selected: boolean;
  className: string;
  children: ReactNode;
}) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    // A new tab or window keeps the browser's own behaviour.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.history.replaceState(null, "", href);
  }
  return (
    <a href={href} aria-current={selected ? "true" : undefined} onClick={onClick} className={className}>
      {children}
    </a>
  );
}

function InventorySection({ inventories }: { inventories: readonly SprintInventory[] }) {
  return (
    <section aria-labelledby="sprint-inventories" className="flex flex-col gap-3">
      <h2 id="sprint-inventories" className="text-h2 font-semibold text-[var(--text-primary)]">
        Envanter testleri
      </h2>
      {inventories.map((inventory) => (
        <InventoryCard key={inventory.source} inventory={inventory} />
      ))}
    </section>
  );
}

/** One inventory for the whole program period; the stored squad periods are behind "Kayıtları yönet". */
function InventoryCard({ inventory }: { inventory: SprintInventory }) {
  const { summary, periods } = inventory;
  const meta = [
    summary && summary.participantCount !== null ? `${summary.participantCount} katılımcı` : null,
    inventory.dateRange || null,
    summary && summary.assigned > 0 ? `${summary.completed} / ${summary.assigned} tamamlandı` : "Henüz atama yok",
  ].filter((part): part is string => part !== null);

  return (
    <article className={cn(CARD_CLASS, "flex flex-col gap-4 p-5")}>
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-[var(--radius-card)] [&_svg]:size-4",
            TONE_ICON_CLASSES.accent,
          )}
        >
          <ClipboardList />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-h3 font-semibold text-[var(--text-primary)]">{inventory.title}</h3>
          <p className="text-sm text-[var(--text-secondary)] tabular-nums">{meta.join(" · ")}</p>
        </div>
        <OverviewStatusPill status={inventory.status} />
      </div>
      {summary && summary.assigned > 0 && (
        <MeterBar
          size="sm"
          percent={completionPercent(summary.completed, summary.assigned)}
          label={`${inventory.title} tamamlanma oranı`}
        />
      )}
      {periods.length === 1 ? (
        <Link href={periodDetailPath(periods[0]!.id)} className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
          Envanteri yönet
        </Link>
      ) : (
        <details className="group">
          <summary
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), HIT_AREA, "w-fit list-none [&::-webkit-details-marker]:hidden")}
          >
            Kayıtları yönet ({periods.length})
            <ChevronDown aria-hidden="true" className="transition-transform group-open:rotate-180" />
          </summary>
          <ul className="flex flex-col divide-y divide-[var(--border-default)]">
            {periods.map((period) => (
              <li key={period.id}>
                <Link
                  href={periodDetailPath(period.id)}
                  className={cn("flex min-h-11 items-center text-sm transition-colors hover:text-[var(--accent-text)]", FOCUS_CLASS)}
                >
                  {period.name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
