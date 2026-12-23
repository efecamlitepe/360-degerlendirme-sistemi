// "Değerlendirme ilişkisi" card (056): left, the four relations as check cards (077:
// several can be chosen); right, a preview of who evaluates whom, the task count and
// the tags, one block per chosen relation and the total under them.
// Rendered inside the standalone create view (a Client Component).

import { useId, useMemo } from "react";
import { ArrowRight, Building2, Check, User, UserCheck, Users, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import type { StandaloneCreateData, StandaloneState, Subject } from "./standalone-create";
import {
  RELATION_CARD_TEXT,
  RELATION_OPTIONS,
  RELATION_ORDER,
  relationPatch,
  relationPreviews,
  totalTaskLabel,
  type PreviewPerson,
  type PreviewSide,
  type RelationPreview,
} from "./standalone-relation-preview";

const RELATION_ICONS: Record<Subject, LucideIcon> = {
  self: User,
  each_other: Users,
  person: UserCheck,
  program: Building2,
};

export function StandaloneRelationCard({
  data,
  state,
  onChange,
}: {
  data: StandaloneCreateData;
  state: StandaloneState;
  onChange(patch: Partial<StandaloneState>): void;
}) {
  const headingId = useId();
  const subtitleId = useId();
  const personSelectId = useId();
  const everyone = useMemo(
    () => [...data.people, ...data.mentors.filter((mentor) => !data.people.some((person) => person.id === mentor.id))],
    [data],
  );
  const previews = relationPreviews(state, data);

  return (
    <section
      aria-labelledby={headingId}
      data-slot="relation-card"
      className="@container rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
    >
      <div className="grid min-w-0 gap-5 @xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id={headingId} className="text-h3">
              {RELATION_CARD_TEXT.title}
            </h2>
            <p id={subtitleId} className="text-sm text-[var(--text-secondary)]">
              {RELATION_CARD_TEXT.subtitle}
            </p>
          </div>
          <div role="group" aria-labelledby={headingId} aria-describedby={subtitleId} className="flex flex-col gap-3">
            {RELATION_ORDER.map((subject) => (
              <RelationOption
                key={subject}
                subject={subject}
                checked={state.subjects.includes(subject)}
                onToggle={() => onChange(relationPatch(state, subject))}
              />
            ))}
          </div>
          {state.subjects.includes("person") ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={personSelectId} className="text-sm font-semibold">
                Değerlendirilecek kişi
              </label>
              <select
                id={personSelectId}
                value={state.subjectPersonId ?? ""}
                onChange={(event) => onChange({ subjectPersonId: event.target.value || null })}
                className="h-[var(--button-height)] w-full rounded-[var(--radius-field)] border-0 bg-[var(--bg-card)] px-3.5 text-base text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-default)]"
              >
                <option value="">Kişi seç</option>
                {everyone.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.squadName ? `${person.name} · ${person.squadName}` : `${person.name} · Mentor`}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div
          data-slot="relation-preview"
          aria-live="polite"
          className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-5"
        >
          <p className="text-xs font-semibold tracking-[0.02em] text-[var(--accent-text)] uppercase">
            {RELATION_CARD_TEXT.previewLabel}
          </p>
          {previews.length > 0 ? (
            <>
              {previews.map((preview) => (
                <section
                  key={preview.subject}
                  data-slot="relation-preview-block"
                  aria-label={RELATION_OPTIONS[preview.subject].title}
                  className="flex flex-col gap-4 border-t border-[var(--border-default)] pt-4 first-of-type:border-t-0 first-of-type:pt-0"
                >
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{RELATION_OPTIONS[preview.subject].title}</h3>
                  <PreviewBody preview={preview} />
                </section>
              ))}
              <p data-slot="relation-total" className="border-t border-[var(--border-default)] pt-4 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {totalTaskLabel(previews)}
              </p>
            </>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">{RELATION_CARD_TEXT.empty}</p>
          )}
        </div>
      </div>
    </section>
  );
}

function RelationOption({
  subject,
  checked,
  onToggle,
}: {
  subject: Subject;
  checked: boolean;
  onToggle(): void;
}) {
  const Icon = RELATION_ICONS[subject];
  const option = RELATION_OPTIONS[subject];
  return (
    <label
      data-slot="relation-option"
      data-checked={checked || undefined}
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-card)] border p-3 transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-[var(--accent-default)]",
        checked
          ? "border-[var(--bg-inverse)] bg-[var(--accent-subtle)]"
          : "border-[var(--border-card)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]",
      )}
    >
      <input type="checkbox" value={subject} checked={checked} onChange={onToggle} className="sr-only" />
      <span
        aria-hidden="true"
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-[var(--radius-card)]",
          checked ? "bg-[var(--accent-default)] text-[var(--text-on-accent)]" : "bg-[var(--bg-muted)] text-[var(--text-primary)]",
        )}
      >
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold text-[var(--text-primary)]">{option.title}</span>
        <span className="text-sm text-[var(--text-secondary)]">{option.description}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-[var(--radius-button)] border-2",
          checked ? "border-[var(--bg-inverse)] bg-[var(--bg-inverse)]" : "border-[var(--border-strong)] bg-[var(--bg-page)]",
        )}
      >
        {checked ? <Check className="size-3.5 text-[var(--text-on-inverse)]" strokeWidth={3} /> : null}
      </span>
    </label>
  );
}

function PreviewBody({ preview }: { preview: RelationPreview }) {
  return (
    <>
      <div aria-hidden="true" className="flex items-start justify-center gap-4">
        <PreviewSideView side={preview.from} />
        <ArrowRight className="mt-2.5 size-5 shrink-0 text-[var(--accent-default)]" />
        <PreviewSideView side={preview.to} />
      </div>
      <p data-slot="relation-sentence" className="text-sm text-[var(--text-primary)]">
        {preview.sentence.map((part, index) =>
          part.strong ? (
            <strong key={index} className="font-semibold">
              {part.text}
            </strong>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label="Özellikler">
        {preview.tags.map((tag) => (
          <li key={tag}>
            <Badge>{tag}</Badge>
          </li>
        ))}
      </ul>
    </>
  );
}

function PreviewSideView({ side }: { side: PreviewSide }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <div className="flex -space-x-2">
        {side.program ? (
          <GenericCircle icon={Building2} />
        ) : side.people.length > 0 ? (
          side.people.map((person) => <Avatar key={person.id} person={person} />)
        ) : (
          <GenericCircle icon={User} />
        )}
      </div>
      <span className="max-w-[12rem] text-sm font-semibold break-words text-[var(--text-primary)]">{side.label}</span>
    </div>
  );
}

function Avatar({ person }: { person: PreviewPerson }) {
  return (
    <span
      title={person.name}
      className="grid size-10 place-items-center rounded-full bg-[var(--bg-inverse)] text-sm font-semibold text-[var(--text-on-inverse)] ring-2 ring-[var(--bg-card)]"
    >
      {person.initials}
    </span>
  );
}

function GenericCircle({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-10 place-items-center rounded-full bg-[var(--bg-surface)] text-[var(--text-secondary)] ring-2 ring-[var(--bg-card)]">
      <Icon className="size-5" />
    </span>
  );
}
