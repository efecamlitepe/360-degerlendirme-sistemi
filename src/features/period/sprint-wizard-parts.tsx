// Presentational parts of the sprint wizard (042 EK 1, EK 4): step bar,
// selectable cards, the bodies of the Sprint, Türler and Kontrol (Özet) steps,
// and the Geri / Devam footer under each step's card. No state here;
// sprint-wizard-screen.tsx owns it.
import type * as React from "react";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { EVALUATION_TYPES, type EvaluationTypeKey } from "./evaluation-types";
import {
  evaluationCountText,
  SPRINT_WIZARD_STEPS,
  sprintOwnParticipantCount,
  sprintStatusPill,
  type ReviewRow,
  type SprintCardStatus,
  type WizardSprint,
} from "./sprint-wizard";

// ---------------------------------------------------------------- step bar

/** Grid columns per step count (static class names for Tailwind). */
const STEP_BAR_COLUMNS: Readonly<Record<number, string>> = { 5: "grid-cols-5", 6: "grid-cols-6", 7: "grid-cols-7" };

/**
 * Equal parts (seven for the sprint wizard): a thin line on top, the name below; done and current lines are filled.
 * `steps`: another flow's steps in the same look (072: the standalone screen's five).
 */
export function SprintWizardStepBar({
  currentIndex,
  steps = SPRINT_WIZARD_STEPS,
}: {
  currentIndex: number;
  steps?: readonly { id: string; label: string }[];
}) {
  return (
    <ol aria-label="Adımlar" className={cn("grid gap-2 sm:gap-3", STEP_BAR_COLUMNS[steps.length] ?? "grid-cols-6")}>
      {steps.map((step, index) => {
        const active = index === currentIndex;
        const reached = index <= currentIndex;
        return (
          <li key={step.id} aria-current={active ? "step" : undefined} className="flex min-w-0 flex-col gap-2">
            <span
              aria-hidden="true"
              className={cn(
                "h-1 rounded-[var(--radius-card)]",
                reached ? "bg-[var(--text-primary)]" : "bg-[var(--bg-muted)]",
              )}
            />
            <span
              className={cn(
                "truncate text-xs sm:text-sm",
                active ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]",
              )}
            >
              {step.label}
              {index < currentIndex && <span className="sr-only"> (tamamlandı)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- footer

/**
 * "← Geri" on the left; the count and the step's buttons on the right.
 * `statusText` replaces the count text (072: the standalone screen's "N kişi").
 */
export function WizardFooter({
  onBack,
  backDisabled,
  count = 0,
  statusText,
  children,
}: {
  onBack?: () => void;
  backDisabled?: boolean;
  count?: number;
  statusText?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="wizard-footer" className="flex flex-wrap items-center gap-3">
      {onBack ? (
        <Button type="button" variant="outline" onClick={onBack} disabled={backDisabled}>
          <ArrowLeft aria-hidden="true" />
          Geri
        </Button>
      ) : null}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
        <p role="status" className="text-sm text-[var(--text-secondary)] tabular-nums">
          {statusText ?? evaluationCountText(count)}
        </p>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- selectable card

/** A whole card as a checkbox label; the box sits top right. */
export function SelectableCard({
  checked,
  onToggle,
  name,
  value,
  children,
  className,
}: {
  checked: boolean;
  onToggle: () => void;
  name: string;
  value: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label
      data-slot="selectable-card"
      data-checked={checked ? "" : undefined}
      className={cn(
        "relative flex min-h-11 cursor-pointer flex-col gap-3 rounded-[var(--radius-card)] border p-4 pr-12 transition-colors motion-reduce:transition-none",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent-default)]",
        checked
          ? "border-[var(--text-primary)] bg-[color-mix(in_srgb,var(--text-primary)_6%,var(--bg-surface))]"
          : "border-[var(--border-card)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]",
        className,
      )}
    >
      <input
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        onChange={onToggle}
        className="absolute top-4 right-4 size-4 cursor-pointer accent-[var(--text-primary)]"
      />
      {children}
    </label>
  );
}

// ---------------------------------------------------------------- status pill

const PILL_TONE_CLASS: Record<"light" | "dark" | "outline", string> = {
  light: "bg-[var(--bg-inverse)] text-[var(--text-on-inverse)]",
  dark: "bg-[var(--bg-muted)] text-[var(--text-primary)]",
  outline: "border border-[var(--border-strong)] text-[var(--text-secondary)]",
};

export function SprintStatusPillView({ status }: { status: SprintCardStatus }) {
  const pill = sprintStatusPill(status);
  const Icon = pill.icon;
  return (
    <span
      data-slot="sprint-status-pill"
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        PILL_TONE_CLASS[pill.tone],
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {pill.label}
    </span>
  );
}

// ---------------------------------------------------------------- step 1

export function SprintsStepBody({
  sprints,
  selectedIds,
  onToggle,
}: {
  sprints: readonly WizardSprint[];
  selectedIds: readonly number[];
  onToggle: (sprintId: number) => void;
}) {
  if (sprints.length === 0) {
    return (
      <p className="text-sm text-[var(--text-secondary)]">
        Bu program döneminde sprint yok. Önce sprint tanımlanmalı.
      </p>
    );
  }
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Değerlendirilecek sprintler (birden çok seçilebilir)</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sprints.map((sprint) => (
          <SelectableCard
            key={sprint.id}
            name="sprint"
            value={String(sprint.id)}
            checked={selectedIds.includes(sprint.id)}
            onToggle={() => onToggle(sprint.id)}
          >
            {/* User (20 Ara): the sprint name and its participant count only. */}
            <span className="flex flex-col gap-1">
              <span className="font-semibold text-[var(--text-primary)]">{sprint.name}</span>
              <span className="text-sm text-[var(--text-secondary)]">
                {sprintOwnParticipantCount(sprint)} katılımcı
              </span>
            </span>
          </SelectableCard>
        ))}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------- step 2

export function TypesStepBody({
  selected,
  onToggle,
}: {
  selected: readonly EvaluationTypeKey[];
  onToggle: (key: EvaluationTypeKey) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Bu sprintte olacak değerlendirme türleri (birden çok seçilebilir)</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {EVALUATION_TYPES.map((type) => {
          const Icon = type.icon;
          return (
            <SelectableCard
              key={type.key}
              name="type"
              value={type.key}
              checked={selected.includes(type.key)}
              onToggle={() => onToggle(type.key)}
              className="flex-row items-center"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-[var(--radius-card)] [&_svg]:size-5",
                  type.iconClass,
                )}
              >
                <Icon />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold text-[var(--text-primary)]">{type.label}</span>
                <span className="text-sm text-[var(--text-secondary)]">{type.description}</span>
              </span>
            </SelectableCard>
          );
        })}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------- step 6

export function ReviewStepBody({
  rows,
  blockers,
}: {
  rows: readonly ReviewRow[];
  blockers: readonly string[];
}) {
  return (
    <div className="flex flex-col gap-5">
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-[var(--border-card)] py-3 last:border-b-0"
          >
            <dt className="text-sm text-[var(--text-secondary)]">{row.label}</dt>
            <dd className="text-right font-semibold text-[var(--text-primary)]">{row.value}</dd>
          </div>
        ))}
      </dl>

      {blockers.length > 0 && (
        <div role="alert" className="flex flex-col gap-1 text-sm text-[var(--status-error-fg)]">
          {blockers.map((blocker) => (
            <p key={blocker}>{blocker}</p>
          ))}
        </div>
      )}
    </div>
  );
}
