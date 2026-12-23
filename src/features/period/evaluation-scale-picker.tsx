"use client";

import { useRef, type FocusEvent, type KeyboardEvent } from "react";
import { cn } from "cn";

import { SCALE_MAX, SCALE_MIN } from "./evaluation-form-types";

export const SCALE_OPTIONS = [
  { score: 1, label: "Hiç katılmıyorum" },
  { score: 2, label: "Katılmıyorum" },
  { score: 3, label: "Kararsızım" },
  { score: 4, label: "Katılıyorum" },
  { score: 5, label: "Tamamen katılıyorum" },
] as const;

type EvaluationScalePickerProps = {
  value: number | null;
  onChange: (score: number) => void;
  onBlur?: () => void;
  readOnly?: boolean;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  ariaInvalid?: boolean;
  ariaRequired?: boolean;
};

/**
 * 1–5 Likert scale picker with 5 equal buttons and keyboard navigation.
 * Efe (23 Ara, form görünümü): the chosen answer is amber like every selection in the project; on a phone
 * the options are rows (number + label side by side) so labels never break inside a word. Same radio
 * group, same keys (arrows, 1–5, Home/End).
 */
export function EvaluationScalePicker({
  value,
  onChange,
  onBlur,
  readOnly = false,
  ariaLabelledBy,
  ariaDescribedBy,
  ariaInvalid,
  ariaRequired,
}: EvaluationScalePickerProps) {
  const groupRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusableScore = value ?? SCALE_MIN;

  function selectAndFocus(score: number) {
    if (readOnly) return;
    onChange(score);
    buttonRefs.current[score - SCALE_MIN]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (readOnly) return;

    if (!event.ctrlKey && !event.metaKey && !event.altKey && /^[1-5]$/.test(event.key)) {
      event.preventDefault();
      selectAndFocus(Number(event.key));
      return;
    }

    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown": {
        event.preventDefault();
        const next = value === null ? SCALE_MIN : value >= SCALE_MAX ? SCALE_MIN : value + 1;
        selectAndFocus(next);
        break;
      }
      case "ArrowLeft":
      case "ArrowUp": {
        event.preventDefault();
        const prev = value === null ? SCALE_MAX : value <= SCALE_MIN ? SCALE_MAX : value - 1;
        selectAndFocus(prev);
        break;
      }
      case "Home": {
        event.preventDefault();
        selectAndFocus(SCALE_MIN);
        break;
      }
      case "End": {
        event.preventDefault();
        selectAndFocus(SCALE_MAX);
        break;
      }
    }
  }

  function handleGroupBlur(event: FocusEvent<HTMLDivElement>) {
    if (!onBlur) return;
    const nextTarget = event.relatedTarget as Node | null;
    if (!groupRef.current?.contains(nextTarget)) {
      onBlur();
    }
  }

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      aria-required={ariaRequired}
      aria-readonly={readOnly || undefined}
      onKeyDown={handleKeyDown}
      onBlur={handleGroupBlur}
      className="grid grid-cols-1 gap-2 sm:grid-cols-5 sm:gap-2.5"
    >
      {SCALE_OPTIONS.map((option, index) => {
        const selected = value === option.score;
        return (
          <button
            key={option.score}
            ref={(element) => {
              buttonRefs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-disabled={readOnly || undefined}
            disabled={readOnly}
            tabIndex={readOnly ? -1 : option.score === focusableScore ? 0 : -1}
            onClick={() => {
              if (!readOnly) onChange(option.score);
            }}
            className={cn(
              "flex min-h-12 min-w-0 flex-row items-center justify-start gap-3 rounded-sm border px-4 py-2 text-left transition-colors outline-none select-none",
              "sm:min-h-24 sm:flex-col sm:justify-center sm:gap-1.5 sm:px-2 sm:py-3 sm:text-center",
              "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
              readOnly && selected && "cursor-default border-[var(--accent-default)] bg-[var(--accent-default)] text-[var(--text-on-accent)]",
              readOnly && !selected && "cursor-default border-transparent bg-muted text-muted-foreground",
              !readOnly && selected && "cursor-pointer border-[var(--accent-default)] bg-[var(--accent-default)] text-[var(--text-on-accent)]",
              !readOnly &&
                !selected &&
                "cursor-pointer border-transparent bg-[var(--bg-card)] text-foreground hover:bg-muted",
              ariaInvalid && !selected && !readOnly && "border-destructive",
            )}
          >
            <span className="w-6 shrink-0 text-center text-[1.5em] leading-none font-semibold tabular-nums sm:w-auto sm:text-[1.5em]">
              {option.score}
            </span>
            <span className="text-sm leading-tight font-medium sm:text-[0.75em] sm:hyphens-auto">
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
