// Baseline inventory results page (US 2.1.2, T2.1.2-1; redesign BUGRA-UI-02,
// mockup approved 18 Aralık). Server Component: filters, tabs and answer
// filters are plain GET links and forms, so nothing is computed in the browser.
// Scores are shown as the database gives them (AC5); an empty score is never
// drawn as 0 (AC4). Look: docs/design/design-rules.md only (tokens, 4px
// corners, dark summary card §2, bars §7, table §5).
import { ClipboardList, Info, UserSearch } from "lucide-react";

import { PrintButton } from "@/components/print-button";
import Link from "next/link";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FieldLabel } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { selectClassName } from "@/features/period/form-styles";
import { formatScore } from "@/features/results/calculate-results";
import { rankStrengths } from "@/features/results/result-visuals-math";
import { Radar } from "@/components/ui-kit/radar";
import { cn } from "@/lib/utils";
import { SoftGetForm } from "@/components/ui-kit/soft-get-form";
import { LongText } from "@/components/ui-kit/long-text";

import {
  ANSWER_STATUS_LABELS,
  countAnswerStatuses,
  INVENTORY_TABS,
  type AnswerRowView,
  type AnswerStatus,
  type InventoryQuery,
  type InventoryResultsPage,
  type InventoryResultView,
  type InventoryTab,
  type SectionView,
} from "./inventory-results";
import {
  type AnswerFilter,
  inventoryResultsHref,
  ITERATION_PARAM,
  PARTICIPANT_PARAM,
  SECTION_PARAM,
  SPRINT_PARAM,
  SQUAD_PARAM,
  STATUS_PARAM,
  STATUS_SLUGS,
  TAB_PARAM,
  TAB_SLUGS,
  VIEW_PARAM,
  VIEW_VALUE,
} from "./params";
import { InventoryStatusBadge, ParticipantPicker, type PickerPerson } from "./participant-picker";
import { personInitials } from "./people";

const EMPTY = "—";
const SCALE_MAX = 5;
const SCALE_TICKS = Array.from({ length: SCALE_MAX + 1 }, (_, index) => index);

const TAB_LABELS: Record<InventoryTab, string> = {
  baseline: "Başlangıç",
  end: "Bitiş",
  answers: "Ham cevaplar",
};

const STATUS_VARIANTS: Record<AnswerStatus, "success" | "warning" | "neutral"> = {
  scored: "success",
  missing: "warning",
  poDecision: "neutral",
  unscoredQuestion: "neutral",
  unscoredSection: "neutral",
};

const NO_ANSWER_FILTER: AnswerFilter = { section: null, status: null };

/** Faint lines at every whole score, under the bar (design-rules §7: axis 0–5, not cut). */
const TRACK_CLASS =
  "relative h-3 rounded-[var(--radius-button)] bg-[var(--bg-card)] bg-[repeating-linear-gradient(90deg,var(--border-default)_0_1px,transparent_1px_20%)]";

export function InventoryResultsView({
  page,
  answerFilter = NO_ANSWER_FILTER,
}: {
  page: InventoryResultsPage;
  answerFilter?: AnswerFilter;
}) {
  if (page.emptyMessage) {
    return <EmptyState icon={<ClipboardList />} title="Henüz envanter sonucu yok" description={page.emptyMessage} />;
  }

  const { query, result } = page;
  const people = pickerPeople(page);
  return (
    <div className="flex flex-col gap-5">
      <FilterBand page={page} people={people} />

      {query.participantId === null && result === null && people.length > 0 && <ChoosePerson people={people} />}

      {result?.ok && <SummaryCard page={page} result={result.data} />}

      {query.participantId !== null && <Tabs query={query} />}

      {result === null ? null : !result.ok ? (
        <Card>
          <CardContent>
            <StatusMessage variant="info">{result.message}</StatusMessage>
          </CardContent>
        </Card>
      ) : query.tab === "answers" ? (
        <RawAnswers result={result.data} query={query} filter={answerFilter} />
      ) : (
        <InventoryScores result={result.data} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Filters (AC1), summary (AC3) and tabs

function FilterBand({ page, people }: { page: InventoryResultsPage; people: PickerPerson[] }) {
  const { query } = page;
  return (
    <Card className="py-4">
      <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <SoftGetForm className="flex flex-1 flex-col gap-3 md:flex-row md:items-end">
          <SelectField
            id="inventory-iteration"
            label="İterasyon"
            name={ITERATION_PARAM}
            value={query.iterationId}
            options={page.iterations}
          />
          {page.sprints.length > 1 && (
            <SelectField
              id="inventory-sprint"
              label="Sprint"
              name={SPRINT_PARAM}
              value={query.sprintId ?? null}
              options={page.sprints}
            />
          )}
          <SelectField id="inventory-squad" label="Squad" name={SQUAD_PARAM} value={query.squadId} options={page.squads} />
          <input type="hidden" name={VIEW_PARAM} value={VIEW_VALUE} />
          {query.tab !== "baseline" && <input type="hidden" name={TAB_PARAM} value={TAB_SLUGS[query.tab]} />}
          {/* A filter uses the ghost button (design-rules §5). */}
          <Button type="submit" variant="ghost">
            Göster
          </Button>
        </SoftGetForm>
        {/* Prototype person picker: searchable, with the baseline badge on each row. */}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Katılımcı</span>
          <ParticipantPicker people={people} selectedId={query.participantId} />
        </div>
      </CardContent>
    </Card>
  );
}

/** Picker rows: each links to the person with the current iteration, squad and tab. */
function pickerPeople(page: InventoryResultsPage): PickerPerson[] {
  return page.participants.map((option) => ({
    id: option.value,
    name: option.label,
    completed: option.completed,
    href: inventoryResultsHref({ ...page.query, participantId: option.value }),
  }));
}

/** Prototype empty state: nobody chosen yet; person cards to start from. */
function ChoosePerson({ people }: { people: PickerPerson[] }) {
  return (
    <>
      <EmptyState
        icon={<UserSearch />}
        title="Bir katılımcı seçerek başla"
        description="Sağ üstteki seçiciden ya da aşağıdaki kartlardan bir katılımcı seç; başlangıç profili ve bölüm puanları açılır."
      />
      <ul aria-label="Katılımcılar" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {people.map((person) => (
          <li key={person.id}>
            <Link
              href={person.href}
              className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border-[1.5px] border-[var(--border-card)] bg-[var(--bg-surface)] p-[18px] shadow-[var(--shadow-card)] transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-[var(--accent-default)] hover:shadow-[var(--shadow-pop)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
            >
              <span className="flex w-full items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="grid size-[34px] shrink-0 place-items-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--avatar-program_ekibi)] text-xs font-semibold text-[var(--avatar-text)]"
                >
                  {personInitials(person.name)}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{person.name}</span>
              </span>
              <InventoryStatusBadge completed={person.completed} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function SelectField<T extends string | number>({
  id,
  label,
  name,
  value,
  options,
  emptyLabel = "Seçenek yok",
  wide = false,
}: {
  id: string;
  label: string;
  name: string;
  value: T | null;
  options: { value: T; label: string }[];
  emptyLabel?: string;
  wide?: boolean;
}) {
  return (
    <Field className={wide ? "md:flex-[2]" : "md:flex-1"}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <select
        id={id}
        name={name}
        defaultValue={value === null ? "" : String(value)}
        disabled={options.length === 0}
        className={selectClassName}
      >
        {options.length === 0 && <option value="">{emptyLabel}</option>}
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Summary card: who, which form, and the counts. */
function SummaryCard({ page, result }: { page: InventoryResultsPage; result: InventoryResultView }) {
  const { query } = page;
  const name = labelOf(page.participants, query.participantId) ?? "Katılımcı";
  const squad = labelOf(page.squads, query.squadId);
  const iteration = labelOf(page.iterations, query.iterationId);
  const counts = countAnswerStatuses(result.answers);
  const notScored = result.sections.filter((section) => section.score === null).length;
  const totalSections = result.sections.length + result.unscoredSections.length;
  const answeredPercent = result.questionCount > 0 ? Math.round((result.answeredCount / result.questionCount) * 100) : 0;
  const sectionNote = [
    result.unscoredSections.length > 0 && `${result.unscoredSections.length} bölüm puanlanmaz`,
    notScored > 0 && `${notScored} bölüm puanlanamadı`,
  ].filter(Boolean);

  return (
    <section
      aria-labelledby="inventory-participant-name"
      className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--accent-default)] font-semibold text-[var(--text-on-accent)] sm:size-14 sm:text-lg"
          >
            {initialsOf(name)}
          </span>
          <div className="min-w-0">
            <h2 id="inventory-participant-name" className="text-h2">
              {name}
            </h2>
            {(squad || iteration) && (
              <p className="text-sm text-[var(--text-secondary)]">{[squad, iteration].filter(Boolean).join(" · ")}</p>
            )}
          </div>
        </div>
        {/* AC3: source and date of the result. */}
        <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
          <SummaryTerm label="Kaynak">{result.sourceLabel}</SummaryTerm>
          <SummaryTerm label="Gönderim">
            <span className="tabular-nums">{result.sentAt ?? "Bilinmiyor"}</span>
          </SummaryTerm>
        </dl>
        <PrintButton />
      </div>

      <div className="grid grid-cols-3 gap-3 border-t border-[var(--border-default)] pt-5 sm:gap-5">
        <SummaryNumber label="Puanlanan bölüm" value={result.sections.length - notScored} total={totalSections}>
          {sectionNote.length > 0 && <span className="hidden sm:inline">{sectionNote.join(" · ")}</span>}
        </SummaryNumber>
        <SummaryNumber label="Cevaplanan soru" value={result.answeredCount} total={result.questionCount}>
          <span className="hidden items-center gap-2 sm:flex">
            <span aria-hidden="true" className="relative h-3 flex-1 overflow-hidden rounded-[var(--radius-button)] bg-[var(--bg-muted)]">
              <span
                className="absolute inset-y-0 left-0 rounded-[var(--radius-button)] bg-[var(--accent-default)]"
                style={{ width: `${answeredPercent}%` }}
              />
            </span>
            <span className="tabular-nums text-[var(--text-primary)]">%{answeredPercent}</span>
          </span>
        </SummaryNumber>
        <SummaryNumber label="Eksik cevap" value={counts.missing}>
          <span className="hidden sm:inline">Puanlı soru boş bırakılmış; 0 sayılmaz</span>
        </SummaryNumber>
      </div>
      <dl className="grid grid-cols-2 gap-3 border-t border-[var(--border-default)] pt-4 sm:max-w-md">
        <div>
          <dt className="text-xs text-[var(--text-secondary)]">
            {result.kind === "end" ? "Bitiş puanı" : "Başlangıç puanı"}
          </dt>
          <dd className="font-heading text-2xl font-semibold tabular-nums">
            {(() => {
              const average = averageSectionScore(result.sections);
              return average === null ? EMPTY : formatScore(average);
            })()}
          </dd>
        </div>
        <div title={result.latest360?.periodTitle ?? "Yayımlanmış 360 sonucu yok"}>
          <dt className="text-xs text-[var(--text-secondary)]">Son 360 puanı</dt>
          <dd className="font-heading text-2xl font-semibold tabular-nums">
            {result.latest360 ? formatScore(result.latest360.score) : EMPTY}
          </dd>
          {result.latest360?.periodTitle && (
            <dd className="text-xs text-[var(--text-secondary)]">{result.latest360.periodTitle}</dd>
          )}
        </div>
      </dl>
    </section>
  );
}

function SummaryTerm({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-[.02em] text-[var(--accent-text)] uppercase">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function SummaryNumber({
  label,
  value,
  total,
  children,
}: {
  label: string;
  value: number;
  total?: number;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm text-[var(--text-secondary)]">
      <span className="text-xs sm:text-sm">{label}</span>
      <span className="font-heading text-h2 font-semibold text-[var(--text-primary)] tabular-nums sm:text-display">
        {value}
        {total !== undefined && <span className="text-base text-[var(--text-secondary)]"> / {total}</span>}
      </span>
      {children}
    </div>
  );
}

function Tabs({ query }: { query: InventoryQuery }) {
  return (
    <nav
      aria-label="Envanter görünümü"
      className="grid grid-cols-3 gap-1 rounded-[var(--radius-button)] bg-[var(--bg-muted)] p-1 sm:flex sm:w-fit"
    >
      {INVENTORY_TABS.map((tab) => {
        const selected = tab === query.tab;
        return (
          <Link
            scroll={false}
            key={tab}
            href={inventoryResultsHref(query, tab)}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "relative inline-flex h-9 items-center justify-center rounded-[var(--radius-button)] px-4 text-sm font-semibold whitespace-nowrap text-[var(--text-primary)] transition-colors",
              // 44px touch target without changing the visible height (design-rules §5).
              "after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2",
              "outline-none focus-visible:shadow-[0_0_0_1px_var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]",
              selected ? "bg-[var(--bg-surface)]" : "hover:bg-[color-mix(in_srgb,var(--bg-muted),black_6%)]",
            )}
          >
            {TAB_LABELS[tab]}
          </Link>
        );
      })}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Baseline / end tab

function InventoryScores({ result }: { result: InventoryResultView }) {
  const questionsBySection = Map.groupBy(result.answers, (row) => row.section);
  const scored = result.sections.filter((section) => section.score !== null);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="gap-3 px-5">
          <h3 className="text-h3">{result.kind === "end" ? "Bitiş profili" : "Başlangıç profili"}</h3>
          {scored.length >= 3 ? (
            <>
              <Radar
                label={`${result.sourceLabel} bölüm puanları`}
                axes={scored.map((section) => section.name)}
                min={0}
                max={SCALE_MAX}
                series={[
                  {
                    name: result.sourceLabel,
                    color: "var(--chart-single)",
                    values: scored.map((section) => section.score),
                  },
                ]}
              />
              <p className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <i aria-hidden="true" className="size-2.5 rounded-sm bg-[var(--accent-default)]" />
                {result.sourceLabel} bölüm puanları
              </p>
            </>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">Radar için en az 3 puanlı bölüm gerekir.</p>
          )}
        </Card>

        <Card className="gap-3 px-5">
          <h3 className="text-h3">Başlangıç → bitiş</h3>
          {scored.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">Henüz veri yok.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {scored.map((section) => {
                const pair = sectionPair(result.kind, section);
                return (
                  <li key={section.name} className="flex flex-col gap-1">
                    <span className="flex justify-between gap-2 text-sm">
                      <span className="font-medium">{section.name}</span>
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {pair.from === null ? EMPTY : formatScore(pair.from)} →{" "}
                        {pair.to === null ? EMPTY : formatScore(pair.to)}
                      </span>
                    </span>
                    <span aria-hidden="true" className="relative h-2.5 overflow-hidden rounded-[var(--radius-button)] bg-[var(--bg-muted)]">
                      <span
                        className="absolute inset-y-0 left-0 rounded-[var(--radius-button)] bg-[var(--accent-default)]"
                        style={{ width: `${Math.min(100, ((section.score ?? 0) / SCALE_MAX) * 100)}%` }}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {scored.every((section) => section.otherScore === null) && (
            <p className="text-xs text-[var(--text-secondary)]">
              {result.kind === "end"
                ? "Bu bitiş envanteriyle eşleşen başlangıç envanteri yok."
                : "Bitiş envanteri henüz yok; karşılaştırma bitiş envanteri gelince görünür."}
            </p>
          )}
        </Card>
      </div>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <SectionBars sections={result.sections} />
  
        <div className="flex min-w-0 flex-col gap-5 lg:flex-1">
          {result.unscoredSections.length > 0 && (
            <Card className="gap-3 px-5">
              <h3 className="text-h3">Puanlanmayan bölüm</h3>
              <ul className="flex flex-col gap-3">
                {result.unscoredSections.map((name) => (
                  <li key={name} className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{name}</span>
                      <Badge>{ANSWER_STATUS_LABELS.unscoredSection}</Badge>
                    </span>
                    <span className="text-sm text-[var(--text-secondary)]">
                      {questionsBySection.get(name)?.length ?? 0} soru, puana girmez. Cevaplar Ham cevaplar sekmesinde.
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
  
          {/* AC7; highlighted info box: --accent-subtle with the orange line (design-rules §2). */}
          <aside
            aria-label="Hesaplama notu"
            className="flex flex-col gap-2 rounded-[var(--radius-card)] border-l-[3px] border-[var(--accent-default)] bg-[var(--accent-subtle)] px-5 py-4 text-sm"
          >
            <p className="font-semibold">Envanter puanı genel sprint puanına katılmaz.</p>
            <p className="text-[var(--text-secondary)]">
              Bölüm puanı, bölümdeki puanlı soruların eşit ağırlıklı ortalamasıdır. Boş cevap hesaba girmez ve 0 sayılmaz.
              {result.pairedScores &&
                " Bitiş envanteri de olduğu için puan, iki envanterde de cevaplanan sorulardan hesaplandı."}
            </p>
          </aside>
        </div>
      </div>
      <SectionCards sections={result.sections} />
    </div>
  );
}

/**
 * Prototype "section cards": one card per scored section with a five-dot scale. The two highest are marked
 * "Güçlü yön" and the two lowest "Gelişim alanı" (rankStrengths; no fixed threshold). Unscored sections are left out.
 */
function SectionCards({ sections }: { sections: SectionView[] }) {
  const scored = sections.filter((section) => section.score !== null);
  if (scored.length === 0) return null;
  const { strengths, growth } = rankStrengths(
    scored.map((section) => ({ id: section.name, name: section.name, score: section.score })),
  );
  const strengthIds = new Set(strengths.map((item) => item.id));
  const growthIds = new Set(growth.map((item) => item.id));
  return (
    <ul aria-label="Bölüm puanları" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {scored.map((section) => {
        const score = section.score ?? 0;
        const filled = Math.round(Math.min(score, SCALE_MAX));
        return (
          <li key={section.name}>
            <Card className="gap-3 px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-[var(--radius-button)] bg-[var(--accent-subtle)] px-2 py-0.5 text-sm font-semibold">
                  {section.name}
                </span>
                {strengthIds.has(section.name) && <Badge variant="success">Güçlü yön</Badge>}
                {growthIds.has(section.name) && <Badge>Gelişim alanı</Badge>}
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-heading text-h2 font-semibold tabular-nums">{formatScore(score)}</span>
                <span aria-hidden="true" className="flex gap-1">
                  {Array.from({ length: SCALE_MAX }, (_, index) => (
                    <i
                      key={index}
                      className={cn(
                        "size-3 rounded-full",
                        index < filled ? "bg-[var(--accent-default)]" : "bg-[var(--bg-muted)]",
                      )}
                    />
                  ))}
                </span>
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

function SectionBars({ sections }: { sections: SectionView[] }) {
  return (
    <Card className="min-w-0 gap-4 px-5 lg:flex-[2]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-h3">Envanter bölümleri</h3>
        {/* Legend above the chart (design-rules §7). */}
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold sm:text-sm">
          <span aria-hidden="true" className="size-3 rounded-[var(--radius-button)] bg-[var(--chart-single)]" />
          Bölüm puanı (0–5)
        </span>
      </div>

      {sections.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Bu envanterde puanlanan bölüm yok.</p>
      ) : (
        <ul className="grid gap-x-4 gap-y-3.5 sm:grid-cols-[minmax(7rem,11rem)_minmax(0,1fr)_2.75rem] sm:items-center">
          <li aria-hidden="true" className="hidden sm:contents">
            <span />
            <ScaleTicks />
            <span />
          </li>
          {sections.map((section) => (
            <li
              key={section.name}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 sm:col-span-3 sm:grid-cols-subgrid sm:items-center"
            >
              <span className="text-sm font-semibold">{section.name}</span>
              {section.score === null ? (
                <NotScoredBox reason={section.reason} />
              ) : (
                <>
                  <span className="text-right text-sm font-semibold tabular-nums sm:order-last">
                    <span className="sr-only">Puan: </span>
                    {formatScore(section.score)}
                  </span>
                  <span aria-hidden="true" className={cn(TRACK_CLASS, "col-span-2 sm:col-span-1")}>
                    <span
                      className="absolute inset-y-0 left-0 rounded-[var(--radius-button)] bg-[var(--chart-single)]"
                      style={{ width: `${(Math.min(section.score, SCALE_MAX) / SCALE_MAX) * 100}%` }}
                    />
                  </span>
                </>
              )}
            </li>
          ))}
          <li aria-hidden="true" className="sm:hidden">
            <ScaleTicks />
          </li>
        </ul>
      )}
    </Card>
  );
}

function ScaleTicks() {
  return (
    <span className="flex justify-between text-xs text-[var(--text-secondary)] tabular-nums">
      {SCALE_TICKS.map((tick) => (
        <span key={tick}>{tick}</span>
      ))}
    </span>
  );
}

/** A section with scored questions but no score: dashed box, like "not enough answers" (§7, AC4). */
function NotScoredBox({ reason }: { reason: string | null }) {
  return (
    <p className="col-span-2 flex items-start gap-2 rounded-[var(--radius-card)] border-[1.5px] border-dashed border-[var(--border-strong)] px-3 py-2.5 text-sm">
      <Info className="mt-0.5 size-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      <span>
        <span className="font-semibold">Puanlanamadı.</span>{" "}
        <span className="text-[var(--text-secondary)]">{reason}</span>
      </span>
    </p>
  );
}

// ---------------------------------------------------------------------------
// Raw answers tab (AC6)

function RawAnswers({
  result,
  query,
  filter,
}: {
  result: InventoryResultView;
  query: InventoryQuery;
  filter: AnswerFilter;
}) {
  const counts = countAnswerStatuses(result.answers);
  const sections = [...new Set(result.answers.map((row) => row.section))];
  const section = filter.section !== null && sections.includes(filter.section) ? filter.section : null;
  const rows = result.answers.filter(
    (row) => (section === null || row.section === section) && (filter.status === null || row.status === filter.status),
  );

  return (
    <Card className="gap-4 px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-h3">Ham cevaplar</h3>
        <p className="flex flex-wrap gap-2">
          <Badge variant="success">{counts.scored} puanlandı</Badge>
          <Badge>{counts.unscored} puanlanmaz</Badge>
          <Badge variant="warning">{counts.missing} eksik</Badge>
        </p>
      </div>

      <SoftGetForm className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <HiddenQuery query={query} />
        <Field className="sm:flex-1">
          <FieldLabel htmlFor="answers-section">Bölüm</FieldLabel>
          <select id="answers-section" name={SECTION_PARAM} defaultValue={section ?? ""} className={selectClassName}>
            <option value="">Tüm bölümler</option>
            {sections.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field className="sm:flex-1">
          <FieldLabel htmlFor="answers-status">Durum</FieldLabel>
          <select
            id="answers-status"
            name={STATUS_PARAM}
            defaultValue={filter.status ? STATUS_SLUGS[filter.status] : ""}
            className={selectClassName}
          >
            <option value="">Tüm durumlar</option>
            {(Object.keys(ANSWER_STATUS_LABELS) as AnswerStatus[]).map((status) => (
              <option key={status} value={STATUS_SLUGS[status]}>
                {ANSWER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" variant="ghost">
          Filtrele
        </Button>
      </SoftGetForm>

      {rows.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Bu filtreye uyan cevap yok.</p>
      ) : (
        <>
          <div className="hidden sm:block">
            <AnswersTable rows={rows} />
          </div>
          {/* Narrow screens: the table scrolls sideways and the question column stays (design-rules §5). */}
          <div className="-mx-5 border-t border-[var(--border-default)] sm:hidden">
            <AnswersTable rows={rows} questionFirst />
          </div>
        </>
      )}

      <p className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>«{EMPTY}» puanlanmamış ya da eksik cevaptır ve 0 olarak hesaba girmez.</span>
      </p>
    </Card>
  );
}

function AnswersTable({ rows, questionFirst = false }: { rows: AnswerRowView[]; questionFirst?: boolean }) {
  const sticky = "sticky left-0 z-10 shadow-[1px_0_0_var(--border-default)]";
  return (
    <Table className={questionFirst ? "min-w-[620px] text-sm" : undefined}>
      <TableHeader>
        <TableRow>
          {questionFirst ? (
            <>
              <TableHead className={cn(sticky, "min-w-44 bg-[var(--bg-muted)]")}>Soru</TableHead>
              <TableHead>Bölüm</TableHead>
            </>
          ) : (
            <>
              <TableHead>Bölüm</TableHead>
              <TableHead>Soru</TableHead>
            </>
          )}
          <TableHead>Cevap</TableHead>
          <TableHead numeric>Puan (0–5)</TableHead>
          <TableHead>Durum</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const section = (
            <TableCell className="whitespace-nowrap text-[var(--text-secondary)]">{row.section}</TableCell>
          );
          return (
            <TableRow key={row.questionId}>
              {questionFirst ? (
                <>
                  <th scope="row" className={cn(sticky, "bg-[var(--bg-surface)] px-4 py-2.5 text-left font-normal")}>
                    <LongText text={row.body} />
                  </th>
                  {section}
                </>
              ) : (
                <>
                  {section}
                  <TableCell className="min-w-56 whitespace-normal">
                    <LongText text={row.body} />
                  </TableCell>
                </>
              )}
              <TableCell className="min-w-36 whitespace-normal wrap-anywhere">{row.answer ?? EMPTY}</TableCell>
              <TableCell numeric className="font-semibold">
                {row.score === null ? EMPTY : formatScore(row.score)}
              </TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANTS[row.status]}>{ANSWER_STATUS_LABELS[row.status]}</Badge>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function HiddenQuery({ query }: { query: InventoryQuery }) {
  return (
    <>
      <input type="hidden" name={VIEW_PARAM} value={VIEW_VALUE} />
      {query.iterationId !== null && <input type="hidden" name={ITERATION_PARAM} value={query.iterationId} />}
      {query.squadId !== null && <input type="hidden" name={SQUAD_PARAM} value={query.squadId} />}
      {query.sprintId != null && <input type="hidden" name={SPRINT_PARAM} value={query.sprintId} />}
      {query.participantId !== null && <input type="hidden" name={PARTICIPANT_PARAM} value={query.participantId} />}
      <input type="hidden" name={TAB_PARAM} value={TAB_SLUGS.answers} />
    </>
  );
}

// ---------------------------------------------------------------------------

function labelOf<T>(options: readonly { value: T; label: string }[], value: T | null): string | null {
  return options.find((option) => option.value === value)?.label ?? null;
}

/** Up to two initials for the avatar, Turkish-aware. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase("tr"))
    .join("");
}

/** Mean of the scored sections (equal weight); null when none is scored. */
export function averageSectionScore(sections: readonly Pick<SectionView, "score">[]): number | null {
  const scores = sections.flatMap((section) => (section.score === null ? [] : [section.score]));
  if (scores.length === 0) return null;
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/** Baseline → end values of one section; the tab's own score is on its side. */
export function sectionPair(
  kind: InventoryResultView["kind"],
  section: Pick<SectionView, "score" | "otherScore">,
): { from: number | null; to: number | null } {
  return kind === "end"
    ? { from: section.otherScore, to: section.score }
    : { from: section.score, to: section.otherScore };
}
