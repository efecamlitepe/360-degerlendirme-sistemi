"use client";

import { ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { PeriodSelect } from "@/components/ui-kit/period-select";
import { cn } from "@/lib/utils";

import type { GrowthOptions } from "./load-growth-comparison";
import { SideDot } from "./parts";
import { PersonCombobox } from "./person-combobox";
import { quickPicks } from "./quick-picks";
import { buildGrowthHref, type ComparisonSide, type Selection } from "./selection";
import { SIDE_COLORS } from "./side-style";

type PickerProps = { selection: Selection; options: GrowthOptions };

/** One row: a fixed label column and the select filling the rest, so the rows of a side line up. */
const ROW_CLASS = "w-full flex-nowrap [&>button]:min-w-0 [&>button]:flex-1 [&>span]:w-20 [&>span]:shrink-0";

function SideFields({
  side,
  options,
  hrefFor,
  onChange,
}: {
  side: ComparisonSide;
  options: GrowthOptions;
  /** Address of the comparison with this side changed: the shared selects are links. */
  hrefFor: (side: ComparisonSide) => string;
  onChange: (side: ComparisonSide) => void;
}) {
  if (side.kind === "donem") {
    return (
      <PeriodSelect
        label="Dönem"
        className={ROW_CLASS}
        selectedId={String(side.iterationId)}
        options={options.iterations.map((iteration) => ({
          id: String(iteration.id),
          label: iteration.name,
          href: hrefFor({ ...side, iterationId: iteration.id }),
        }))}
      />
    );
  }

  const person = side.kind === "katilimci" ? options.people.find((row) => row.id === side.participantId) : undefined;
  const sprintField = (
    <PeriodSelect
      label="Sprint"
      className={ROW_CLASS}
      selectedId={String(side.sprintId)}
      options={options.iterations.flatMap((iteration) =>
        options.sprints
          .filter((sprint) => sprint.iterationId === iteration.id)
          .map((sprint) => {
            const missing = person !== undefined && !person.sprintIds.includes(sprint.id);
            return {
              id: String(sprint.id),
              label: sprint.name,
              description: missing ? `${iteration.name} · sonuç yok` : iteration.name,
              href: hrefFor({ ...side, sprintId: sprint.id }),
              disabled: missing,
            };
          }),
      )}
    />
  );

  if (side.kind === "sprint") {
    return (
      <>
        {sprintField}
        <PeriodSelect
          label="Ekip"
          className={ROW_CLASS}
          selectedId={side.teamId === null ? null : String(side.teamId)}
          options={options.teams.map((team) => ({
            id: String(team.id),
            label: team.name,
            href: hrefFor({ ...side, teamId: team.id }),
          }))}
        />
      </>
    );
  }

  return (
    <>
      <PersonCombobox
        label="Katılımcı"
        people={options.people}
        value={side.participantId}
        onSelect={(participantId) => {
          const sprintIds = options.people.find((row) => row.id === participantId)?.sprintIds ?? [];
          // Keep the sprint when the new person has a result in it; otherwise their latest one.
          const sprintId = sprintIds.includes(side.sprintId) ? side.sprintId : (sprintIds.at(-1) ?? side.sprintId);
          onChange({ ...side, participantId, sprintId });
        }}
      />
      {sprintField}
    </>
  );
}

/** The two sides, chosen independently. The choice lives in the URL, so a comparison can be shared. */
export function ComparisonPicker({ selection, options }: PickerProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (next: Selection) => startTransition(() => router.push(buildGrowthHref(next), { scroll: false }));
  const picks = quickPicks(selection, options);

  const panel = (key: "first" | "second", title: string) => (
    <fieldset
      className="min-w-0 rounded-[var(--radius-card)] border border-l-[3px] border-[var(--border-card)] bg-[var(--bg-surface)] p-4"
      style={{ borderLeftColor: SIDE_COLORS[key] }}
    >
      <legend className="sr-only">{title} taraf</legend>
      <p aria-hidden="true" className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]">
        <SideDot side={key} />
        {title}
      </p>
      <div className="flex flex-col gap-2.5">
        <SideFields
          side={selection[key]}
          options={options}
          hrefFor={(side) => buildGrowthHref({ ...selection, [key]: side })}
          onChange={(side) => go({ ...selection, [key]: side })}
        />
      </div>
    </fieldset>
  );

  return (
    <div className="space-y-4" aria-busy={pending}>
      {picks.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-[var(--text-secondary)]">Hızlı seçim:</span>
          {picks.map((pick) => (
            <Link
              key={pick.label}
              href={buildGrowthHref(pick.selection)}
              scroll={false}
              className="relative inline-flex h-[34px] items-center rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-3 text-sm font-semibold outline-none after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 hover:bg-[color-mix(in_srgb,var(--bg-muted),black_6%)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
            >
              {pick.label}
            </Link>
          ))}
        </div>
      ) : null}
      <div className="grid items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {panel("first", "Birinci")}
        <button
          type="button"
          aria-label="Tarafları değiştir"
          title="Tarafları değiştir"
          onClick={() => go({ ...selection, first: selection.second, second: selection.first })}
          className="mx-auto flex size-11 cursor-pointer items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-muted)] transition-colors outline-none hover:bg-[var(--accent-default)] hover:text-[var(--text-on-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
        >
          <ArrowLeftRight aria-hidden="true" className="size-5" />
        </button>
        {panel("second", "İkinci")}
      </div>
      <p role="status" className={cn("text-sm text-[var(--text-secondary)]", !pending && "sr-only")}>
        {pending ? "Karşılaştırma güncelleniyor…" : ""}
      </p>
    </div>
  );
}
