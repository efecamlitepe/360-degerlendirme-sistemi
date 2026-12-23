// Kişi sayfası "Sorular ve cevaplar" sekmesi (Efe, 22 Aralık 2026; revize: filtreler, soru/form görünümü).
// Server Component. Filtreler URL'dedir (person-answer-filters.ts); Tür ve Görünüm segment bağlantıları, yetkinlik,
// soru tipi ve arama bir GET formu (SoftGetForm) ile uygulanır. Değerlendiren adı gösterilmez: yalnız ilişki türü
// ve form sırası; akran eşiğinin altındaysa yanıtlar yerine not.
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SoftGetForm } from "@/components/ui-kit/soft-get-form";
import { selectClassName } from "@/features/period/form-styles";
import { RATER_TYPE_LABELS, type RaterType } from "@/lib/rater-types";

import {
  ANSWER_FILTER_PARAMS,
  ANSWER_KIND_OPTIONS,
  ANSWER_TYPE_OPTIONS,
  filterReceived,
  NO_MATCH_TEXT,
  questionView,
  type AnswerFilters,
} from "./person-answer-filters";
import { formatDuration, type ReceivedPeriod, type ReceivedRelation } from "./person-answers";

/** Yanıtın yanında kısa süre ("· 12 sn"); süre yoksa hiçbir şey. */
function DurationNote({ ms }: { ms: number | null }) {
  const text = formatDuration(ms, { capQuestion: true });
  return text ? <span className="font-normal text-[var(--text-secondary)]"> · {text}</span> : null;
}
import { SegmentTabs } from "./segment-tabs";

export const ANSWERS_LOAD_FAILED = "Yanıtlar okunamadı. Sayfayı yenileyip tekrar dene.";
export const NO_ANSWERS_TEXT = "Bu değerlendirmede tamamlanmış yanıt yok.";

const SHORT_LABELS: Record<string, string> = { self: "Öz", teammate: "Akran", mentor: "Mentor", program_team: "Program ekibi" };
const relationLabel = (type: string) => SHORT_LABELS[type] ?? RATER_TYPE_LABELS[type as RaterType] ?? type;
const one = (value: number) => value.toFixed(1).replace(".", ",");

export type AnswersSectionProps = {
  answers: ReceivedPeriod | null;
  filters: AnswerFilters;
  /** Seçilebilir yetkinlikler (bu değerlendirmenin yanıtlarındakiler), ada göre. */
  competencies: readonly { id: string; name: string }[];
  /** Filtreleri değişmiş bağlantı (sekme ve değerlendirme korunur). */
  hrefWith: (change: Partial<AnswerFilters>) => string;
  /** GET formunda korunan parametreler (sprint, sekme, değerlendirme, tür, görünüm). */
  keep: readonly [string, string][];
};

export function PersonAnswersSection({ answers, filters, competencies, hrefWith, keep }: AnswersSectionProps) {
  const filtered = answers === null ? null : filterReceived(answers, filters);
  const visible = filtered?.relations.filter((r) => r.forms.length > 0) ?? [];
  const anyFilter = filters.type !== null || filters.competency !== null || filters.query !== "" || filters.kind !== null;
  const competencyName = new Map(competencies.map((c) => [c.id, c.name]));

  return (
    <section aria-labelledby="person-answers-heading" className="flex flex-col gap-4">
      <h2 id="person-answers-heading" className="sr-only">
        Sorular ve cevaplar
      </h2>

      <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-4" data-slot="answer-filters">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentTabs
            ariaLabel="Tür"
            size="sm"
            current={filters.type ?? "all"}
            items={[
              { id: "all", label: "Tümü", href: hrefWith({ type: null }) },
              ...ANSWER_TYPE_OPTIONS.map((o) => ({ id: o.id, label: o.label, href: hrefWith({ type: o.id }) })),
            ]}
          />
          <SegmentTabs
            ariaLabel="Görünüm"
            size="sm"
            current={filters.view}
            items={[
              { id: "soru", label: "Soru Bazında", href: hrefWith({ view: "soru" }) },
              { id: "form", label: "Form Bazında", href: hrefWith({ view: "form" }) },
            ]}
          />
        </div>
        <SoftGetForm className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          {keep.map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <Field className="sm:w-56">
            <FieldLabel htmlFor="answer-competency">Yetkinlik</FieldLabel>
            <select
              key={`c-${filters.competency ?? ""}`}
              id="answer-competency"
              name={ANSWER_FILTER_PARAMS.competency}
              defaultValue={filters.competency ?? ""}
              className={selectClassName}
            >
              <option value="">Tümü</option>
              {competencies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field className="sm:w-44">
            <FieldLabel htmlFor="answer-kind">Soru tipi</FieldLabel>
            <select
              key={`k-${filters.kind ?? ""}`}
              id="answer-kind"
              name={ANSWER_FILTER_PARAMS.kind}
              defaultValue={filters.kind ?? ""}
              className={selectClassName}
            >
              <option value="">Tümü</option>
              {ANSWER_KIND_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field className="sm:min-w-56 sm:flex-1">
            <FieldLabel htmlFor="answer-query">Soru ara</FieldLabel>
            <Input
              key={`q-${filters.query}`}
              id="answer-query"
              type="search"
              name={ANSWER_FILTER_PARAMS.query}
              defaultValue={filters.query}
              maxLength={100}
              placeholder="Soru metninde ara"
            />
          </Field>
          <Button type="submit" variant="outline">
            Uygula
          </Button>
        </SoftGetForm>
      </div>

      {filtered === null ? (
        <p className="text-sm text-[var(--status-error-fg)]">{ANSWERS_LOAD_FAILED}</p>
      ) : (
        <>
          {visible.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">{anyFilter ? NO_MATCH_TEXT : NO_ANSWERS_TEXT}</p>
          ) : filters.view === "form" ? (
            <FormView relations={visible} />
          ) : (
            <QuestionView period={{ ...filtered, relations: visible }} competencyName={competencyName} />
          )}
        </>
      )}
    </section>
  );
}

function QuestionView({ period, competencyName }: { period: ReceivedPeriod; competencyName: ReadonlyMap<string, string> }) {
  return (
    <ol className="flex flex-col gap-3" aria-label="Sorular">
      {questionView(period).map((q, index) => (
        <li
          key={q.questionId}
          className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-4"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="min-w-0 wrap-anywhere">
              <p className="text-sm font-semibold">
                {index + 1}. {q.question}
              </p>
              {q.competencyId && competencyName.get(q.competencyId) && (
                <p className="text-xs text-[var(--text-secondary)]">{competencyName.get(q.competencyId)}</p>
              )}
            </div>
            {(q.average !== null || q.averageDurationMs !== null) && (
              <span className="flex shrink-0 flex-wrap gap-x-3 text-sm tabular-nums">
                {q.average !== null && (
                  <span>
                    <span className="text-[var(--text-secondary)]">Ort. </span>
                    <b>{one(q.average)}</b>
                  </span>
                )}
                {q.averageDurationMs !== null && (
                  <span>
                    <span className="text-[var(--text-secondary)]">Ort. süre </span>
                    <b>{formatDuration(q.averageDurationMs, { capQuestion: true })}</b>
                  </span>
                )}
              </span>
            )}
          </div>
          {q.kind === "open" ? (
            <div className="flex flex-col gap-2">
              {q.byRelation.map((group) => (
                <div key={group.raterType} className="text-sm">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">{relationLabel(group.raterType)}</p>
                  <ul className="list-disc pl-5">
                    {group.answers.map((answer, i) => (
                      <li key={i} className="whitespace-pre-line wrap-anywhere">
                        {answer.text}
                        <DurationNote ms={answer.durationMs} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm">
              {q.byRelation.map((group, i) => (
                <span key={group.raterType}>
                  {i > 0 && <span className="text-[var(--text-secondary)]"> · </span>}
                  <span className="text-[var(--text-secondary)]">{relationLabel(group.raterType)} </span>
                  {group.answers.map((answer, j) => (
                    <span key={j}>
                      {j > 0 && ", "}
                      <b className="tabular-nums">{answer.text}</b>
                      <DurationNote ms={answer.durationMs} />
                    </span>
                  ))}
                </span>
              ))}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function FormView({ relations }: { relations: readonly ReceivedRelation[] }) {
  return (
    <div className="flex flex-col gap-3">
      {relations.map((relation) => (
        <details
          key={relation.raterType}
          className="group rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)]"
        >
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-4 py-2 font-semibold">
            <span>
              {relationLabel(relation.raterType)}{" "}
              <span className="font-normal text-[var(--text-secondary)]">· {relation.forms.length} form</span>
            </span>
            <span aria-hidden="true" className="text-[var(--text-secondary)] transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="grid gap-3 px-4 pb-4 lg:grid-cols-2">
            {relation.forms.map((form) => (
              <div key={form.formNo} className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--border-default)] p-3">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  {relationLabel(relation.raterType)} · Form {form.formNo}
                  {formatDuration(form.durationMs) && <span className="font-normal"> · Toplam süre {formatDuration(form.durationMs)}</span>}
                </p>
                <ol className="flex flex-col gap-2.5">
                  {form.answers.map((answer) => (
                    <li key={answer.questionId} className="flex flex-col gap-0.5 text-sm wrap-anywhere">
                      <span className="text-[var(--text-secondary)]">
                        {answer.position}. {answer.question}
                      </span>
                      <span className="whitespace-pre-line font-semibold">
                        {answer.answer}
                        <DurationNote ms={answer.durationMs} />
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
