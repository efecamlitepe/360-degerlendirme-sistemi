"use client";

// Compact form preview in the standalone screen's Form card (057): category tabs,
// one framed section with the chosen category's questions (1–5 and "Değerlendiremiyorum"),
// and "Önizlemeyi bitir". The sprint wizard has its own preview (Kontrol step, #212).
// The questions come from the wizard's preview loader (read only, on open: the bank
// questions by id, in order); the clicked answers live only on the screen and are never saved.
// 060: multiple choice rows (the question's bank options as A, B, C… in two columns),
// and a form's picked questions read with every relation (standalone-form-preview-actions.ts).
// 062: every question type: true/false rows like multiple choice (A/B), open ended rows
// with a short text box (kept on the screen only).
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Check, ChevronDown } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";
import { countCharacters } from "@/lib/answer-rules";

import { TEXT_MAX_LENGTH } from "./evaluation-answer-schemas";
import type { EvaluationTypeKey } from "./evaluation-types";
import type { SprintWizardFormPreviewInput, SprintWizardPreviewQuestion } from "./sprint-wizard-forms";
import { PREVIEW_LOADING_LABEL } from "./sprint-wizard-forms-step";
import type { PreviewLoader } from "./sprint-wizard-review-questions";
import {
  answeredLabel,
  answerQuestion,
  arrowTarget,
  CHOICE_QUESTION_LABEL,
  compactPreviewCategories,
  FINISH_PREVIEW_LABEL,
  isOptionAnswer,
  OPEN_ANSWER_PLACEHOLDER,
  OPEN_QUESTION_LABEL,
  optionLetter,
  SCALE_LEGEND,
  SCALE_SCORES,
  textAnswer,
  toggleCollapsed,
  TRUE_FALSE_QUESTION_LABEL,
  UNKNOWN_ANSWER_LABEL,
  type CompactAnswer,
  type CompactAnswers,
  type CompactPreviewCategory,
  type CompactPreviewOption,
  type CompactPreviewScope,
} from "./standalone-form-preview-rules";

export const NO_COMPACT_PREVIEW_LABEL = "Bu form için önizleme yok.";
const PREVIEW_FAILED_MESSAGE = "Önizleme yüklenemedi. Lütfen tekrar dene.";

/** Visible box stays small; the clickable area is 44px high (design rules §5, Dokunma hedefi). */
const HIT_AREA = "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2";
const FOCUS_RING =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; questions: SprintWizardPreviewQuestion[] };

/** Loads the form's questions when opened, then shows the compact preview. */
export function StandaloneFormPreview({
  typeKey,
  questionIds,
  picked = null,
  label,
  load,
  onClose,
}: {
  typeKey: EvaluationTypeKey;
  /** Bank questions of the form, in order (at least one). */
  questionIds: readonly string[];
  /** A form's picked questions (060): loaded with every relation, shown for this one (null: all). */
  picked?: { relation: string | null } | null;
  /** The form's name. */
  label: string;
  load: PreviewLoader;
  onClose(): void;
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // The request as text: a changed copy loads again.
  const input: SprintWizardFormPreviewInput = { typeKey, questionIds: [...questionIds] };
  const inputKey = JSON.stringify(input);

  useEffect(() => {
    let current = true;
    load(JSON.parse(inputKey)).then(
      (result) => {
        if (!current) return;
        setState(result.ok ? { status: "ready", questions: result.data } : { status: "error", message: result.message });
      },
      () => {
        if (current) setState({ status: "error", message: PREVIEW_FAILED_MESSAGE });
      },
    );
    return () => {
      current = false;
    };
  }, [load, inputKey, attempt]);

  if (state.status === "loading") {
    return (
      <p role="status" className="text-sm text-[var(--text-secondary)]">
        {PREVIEW_LOADING_LABEL}
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <StatusMessage variant="error">{state.message}</StatusMessage>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setState({ status: "loading" });
            setAttempt((value) => value + 1);
          }}
        >
          Tekrar dene
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Kapat
        </Button>
      </div>
    );
  }
  const scope: CompactPreviewScope = picked ? { kind: "picked", relation: picked.relation } : { kind: "type", typeKey };
  const categories = compactPreviewCategories(scope, state.questions);
  if (categories.length === 0) return <NoCompactPreview label={label} onClose={onClose} />;
  return <InteractiveCompactPreview label={label} categories={categories} onClose={onClose} />;
}

/** Ana Envanter, or a form with no question to show: the 054 text. */
export function NoCompactPreview({ label, onClose }: { label: string; onClose(): void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" onClick={onClose} autoFocus>
        <ArrowLeft aria-hidden="true" />
        Geri dön
      </Button>
      <p className="text-sm text-[var(--text-secondary)]">
        {label}: {NO_COMPACT_PREVIEW_LABEL}
      </p>
    </div>
  );
}

/** The state of the compact preview: chosen tab, clicked answers, collapsed categories. */
export function InteractiveCompactPreview({
  label,
  categories,
  onClose,
}: {
  label: string;
  categories: readonly CompactPreviewCategory[];
  onClose(): void;
}) {
  const baseId = useId();
  const [active, setActive] = useState(0);
  const [answers, setAnswers] = useState<CompactAnswers>({});
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return (
    <CompactPreviewView
      baseId={baseId}
      label={label}
      categories={categories}
      active={Math.min(active, categories.length - 1)}
      answers={answers}
      collapsed={collapsed}
      onTab={setActive}
      onAnswer={(questionId, answer) => setAnswers((current) => answerQuestion(current, questionId, answer))}
      onToggle={(name) => setCollapsed((current) => toggleCollapsed(current, name))}
      onClose={onClose}
    />
  );
}

export type CompactPreviewViewProps = {
  /** Prefix of the element ids (tabs, panel, list). */
  baseId: string;
  label: string;
  categories: readonly CompactPreviewCategory[];
  active: number;
  answers: CompactAnswers;
  collapsed: readonly string[];
  onTab(index: number): void;
  onAnswer(questionId: string, answer: CompactAnswer): void;
  onToggle(name: string): void;
  onClose(): void;
};

/** Moves focus to the sibling `selector` element at `index` inside the same parent. */
function focusSibling(event: KeyboardEvent<HTMLElement>, selector: string, index: number) {
  const items = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(selector);
  items?.[index]?.focus();
}

/** The compact preview itself, without state (rendered from props). */
export function CompactPreviewView({
  baseId,
  label,
  categories,
  active,
  answers,
  collapsed,
  onTab,
  onAnswer,
  onToggle,
  onClose,
}: CompactPreviewViewProps) {
  const category = categories[active];
  if (!category) return null;
  const tabId = (index: number) => `${baseId}-tab-${index}`;
  const panelId = `${baseId}-panel`;
  const listId = `${baseId}-list`;
  const open = !collapsed.includes(category.name);

  return (
    <section data-slot="compact-form-preview" aria-label={`${label} önizlemesi`} className="flex flex-col gap-3">
      <div role="tablist" aria-label="Soru kategorileri" className="flex flex-wrap gap-2">
        {categories.map((item, index) => {
          const selected = index === active;
          return (
            <button
              key={item.name}
              type="button"
              role="tab"
              id={tabId(index)}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTab(index)}
              onKeyDown={(event) => {
                const next = arrowTarget(event.key, index, categories.length);
                if (next === null) return;
                event.preventDefault();
                onTab(next);
                focusSibling(event, '[role="tab"]', next);
              }}
              className={cn(
                HIT_AREA,
                FOCUS_RING,
                "inline-flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-button)] border px-3 text-sm font-semibold transition-colors",
                selected
                  ? "border-[var(--bg-inverse)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  : "border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              {item.name}
              <span
                data-slot="tab-count"
                className={cn(
                  "min-w-5 rounded-[var(--radius-button)] px-1.5 text-xs leading-5 font-semibold tabular-nums",
                  selected
                    ? "bg-[var(--accent-default)] text-[var(--text-on-accent)]"
                    : "bg-[var(--bg-muted)] text-[var(--text-secondary)]",
                )}
              >
                {item.questions.length}
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(active)}
        className="rounded-[var(--radius-card)] border border-[var(--border-card)]"
      >
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            onClick={() => onToggle(category.name)}
            className={cn(
              HIT_AREA,
              FOCUS_RING,
              "inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-[var(--radius-button)] text-left font-semibold text-[var(--text-primary)]",
            )}
          >
            <ChevronDown
              aria-hidden="true"
              className={cn("size-4 shrink-0 transition-transform", !open && "-rotate-90")}
            />
            <span className="truncate">{category.name}</span>
          </button>
          <span
            data-slot="answered-count"
            className="shrink-0 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2 text-xs leading-6 font-semibold text-[var(--text-secondary)] tabular-nums"
          >
            {answeredLabel(category, answers)}
          </span>
        </div>
        {open ? (
          <ol id={listId} className="flex flex-col divide-y divide-[var(--border-default)] border-t border-[var(--border-default)]">
            {category.questions.map((question, index) => {
              const row = {
                number: index + 1,
                body: question.body,
                answer: answers[question.id],
                onAnswer: (answer: CompactAnswer) => onAnswer(question.id, answer),
              };
              switch (question.kind) {
                case "choice":
                  return <ChoiceRow key={question.id} {...row} typeLabel={CHOICE_QUESTION_LABEL} options={question.options} />;
                case "true_false":
                  return (
                    <ChoiceRow key={question.id} {...row} typeLabel={TRUE_FALSE_QUESTION_LABEL} options={question.options} />
                  );
                case "open":
                  return <OpenRow key={question.id} {...row} counterId={`${baseId}-count-${question.id}`} />;
                case "scale":
                  return <QuestionRow key={question.id} {...row} />;
              }
            })}
          </ol>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* The 1–5 legend only when the form has a scale question (060). */}
        {categories.some((item) => item.questions.some((question) => question.kind === "scale")) ? (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
            {SCALE_LEGEND.map((item) => (
              <span key={item.score}>
                <span className="font-semibold tabular-nums">{item.score}</span> {item.label}
              </span>
            ))}
          </p>
        ) : (
          <span />
        )}
        <Button type="button" variant="outline" size="sm" className={HIT_AREA} onClick={onClose}>
          <Check aria-hidden="true" />
          {FINISH_PREVIEW_LABEL}
        </Button>
      </div>
    </section>
  );
}

const ANSWER_BUTTON_CLASS = cn(
  HIT_AREA,
  FOCUS_RING,
  "inline-flex h-8 cursor-pointer items-center justify-center rounded-[var(--radius-button)] border text-sm font-semibold tabular-nums transition-colors",
);

function QuestionRow({
  number,
  body,
  answer,
  onAnswer,
}: {
  number: number;
  body: string;
  answer: CompactAnswer | undefined;
  onAnswer(answer: CompactAnswer): void;
}) {
  const choices: { value: CompactAnswer; label: string; name: string }[] = [
    ...SCALE_SCORES.map((score) => ({ value: score, label: String(score), name: `${score} puan` })),
    { value: "unknown", label: UNKNOWN_ANSWER_LABEL, name: UNKNOWN_ANSWER_LABEL },
  ];
  // Roving focus: the chosen answer (or the first) is the one Tab stops on.
  const focusIndex = Math.max(
    0,
    choices.findIndex((choice) => choice.value === answer),
  );
  return (
    <li className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
      <span className="flex min-w-0 flex-1 gap-3 text-sm">
        <span className="w-5 shrink-0 text-right text-[var(--text-secondary)] tabular-nums">{number}</span>
        <span className="min-w-0 wrap-anywhere text-[var(--text-primary)]">{body}</span>
      </span>
      {/* The long "Değerlendiremiyorum" wraps to its own line rather than squeezing the text (070). */}
      <div
        role="radiogroup"
        aria-label={`${number}. soru: ${body}`}
        className="flex min-w-0 flex-wrap gap-1 pl-8 sm:max-w-[60%] sm:shrink-0 sm:justify-end sm:pl-0"
      >
        {choices.map((choice, index) => {
          const checked = answer === choice.value;
          return (
            <button
              key={choice.label}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={choice.name}
              tabIndex={index === focusIndex ? 0 : -1}
              onClick={() => onAnswer(choice.value)}
              onKeyDown={(event) => {
                const next = arrowTarget(event.key, index, choices.length);
                if (next === null) return;
                event.preventDefault();
                const target = choices[next];
                if (target) onAnswer(target.value);
                focusSibling(event, '[role="radio"]', next);
              }}
              className={cn(
                ANSWER_BUTTON_CLASS,
                choice.value === "unknown" ? "px-2.5 text-xs whitespace-nowrap" : "w-8",
                checked
                  ? "border-[var(--bg-inverse)] bg-[var(--bg-inverse)] text-[var(--text-on-inverse)]"
                  : "border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]",
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </li>
  );
}

/** Number, question text and the small neutral type label ("Çoktan seçmeli", …). */
function RowHeading({ number, body, typeLabel }: { number: number; body: string; typeLabel: string }) {
  return (
    <span className="flex min-w-0 items-start gap-3 text-sm">
      <span className="w-5 shrink-0 text-right text-[var(--text-secondary)] tabular-nums">{number}</span>
      <span className="min-w-0 wrap-anywhere text-[var(--text-primary)]">{body}</span>
      <span className="shrink-0 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2 text-xs leading-5 font-medium text-[var(--text-secondary)]">
        {typeLabel}
      </span>
    </span>
  );
}

/**
 * A multiple choice question (060) or a true/false question (062): number, text and its
 * type label, then its options in two columns (one on narrow screens), each a wide
 * button with its letter. One choice; nothing is saved.
 */
function ChoiceRow({
  number,
  body,
  typeLabel,
  options,
  answer,
  onAnswer,
}: {
  number: number;
  body: string;
  typeLabel: string;
  options: readonly CompactPreviewOption[];
  answer: CompactAnswer | undefined;
  onAnswer(answer: CompactAnswer): void;
}) {
  // Roving focus: the chosen option (or the first) is the one Tab stops on.
  const focusIndex = Math.max(
    0,
    options.findIndex((option) => isOptionAnswer(answer, option.id)),
  );
  return (
    <li data-slot="choice-question" className="flex flex-col gap-2.5 px-3 py-3">
      <RowHeading number={number} body={body} typeLabel={typeLabel} />
      <div
        role="radiogroup"
        aria-label={`${number}. soru: ${body}`}
        className="grid grid-cols-1 gap-2 pl-8 sm:grid-cols-2"
      >
        {options.map((option, index) => {
          const checked = isOptionAnswer(answer, option.id);
          const letter = optionLetter(index);
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${letter}: ${option.label}`}
              tabIndex={index === focusIndex ? 0 : -1}
              onClick={() => onAnswer({ optionId: option.id })}
              onKeyDown={(event) => {
                const next = arrowTarget(event.key, index, options.length);
                if (next === null) return;
                event.preventDefault();
                const target = options[next];
                if (target) onAnswer({ optionId: target.id });
                focusSibling(event, '[role="radio"]', next);
              }}
              className={cn(
                FOCUS_RING,
                "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-[var(--radius-button)] border px-3 py-2 text-left text-sm transition-colors",
                checked
                  ? "border-[var(--bg-inverse)] bg-[var(--accent-subtle)] text-[var(--text-primary)]"
                  : "border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold",
                  checked
                    ? "border-[var(--bg-inverse)] bg-[var(--bg-inverse)] text-[var(--text-on-inverse)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-page)] text-[var(--text-secondary)]",
                )}
              >
                {letter}
              </span>
              <span className="min-w-0">{option.label}</span>
            </button>
          );
        })}
      </div>
    </li>
  );
}

/** "0 / 600": characters typed (as the server counts them) and the limit (065). */
export function openCounterLabel(text: string): string {
  return `${countCharacters(text)} / ${TEXT_MAX_LENGTH}`;
}

/** Text cut to the limit, counted like the server (code points), for a paste past maxLength. */
export function clipOpenText(text: string): string {
  return countCharacters(text) > TEXT_MAX_LENGTH ? [...text].slice(0, TEXT_MAX_LENGTH).join("") : text;
}

/**
 * An open ended question (062): number, text and an "Açık uçlu" label, then a short
 * text box. The text stays on the screen only; any non-blank text counts as answered.
 * 065: a "0 / 600" counter under the box, on the right; no more than 600 characters.
 */
function OpenRow({
  number,
  body,
  answer,
  onAnswer,
  counterId,
}: {
  number: number;
  body: string;
  answer: CompactAnswer | undefined;
  onAnswer(answer: CompactAnswer): void;
  /** Id of the counter, for the box's aria-describedby. */
  counterId: string;
}) {
  const text = textAnswer(answer);
  return (
    <li data-slot="open-question" className="flex flex-col gap-2.5 px-3 py-3">
      <RowHeading number={number} body={body} typeLabel={OPEN_QUESTION_LABEL} />
      <div className="pl-8">
        <textarea
          rows={3}
          maxLength={TEXT_MAX_LENGTH}
          aria-label={`${number}. soru: ${body}`}
          placeholder={OPEN_ANSWER_PLACEHOLDER}
          aria-describedby={counterId}
          value={text}
          onChange={(event) => onAnswer({ text: clipOpenText(event.target.value) })}
          className="block min-h-11 w-full resize-y rounded-[var(--radius-field)] border-0 bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-default)]"
        />
        <p
          id={counterId}
          data-slot="open-counter"
          aria-live="polite"
          className="mt-1 text-right text-xs text-[var(--text-secondary)] tabular-nums"
        >
          {openCounterLabel(text)}
        </p>
      </div>
    </li>
  );
}
