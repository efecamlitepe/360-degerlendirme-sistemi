"use client";

import { useState } from "react";
import Link from "next/link";
import { Calendar, CircleHelp, Pencil, SearchX, X } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FilterSelect } from "@/components/ui-kit/filter-select";
import { KpiCard } from "@/components/ui-kit/kpi-card";
import { SlideOverDrawer } from "@/components/ui-kit/slide-over-drawer";
import { LongText } from "@/components/ui-kit/long-text";
import { RATER_COLORS } from "@/lib/ui-kit/chart-colors";

import { ArchiveButton } from "./archive-button";
import { DeleteButton } from "./delete-button";
import type { BankCompetency, BankQuestionView } from "./question-bank";
import {
  bankFilterQuery,
  bankQuestionEditPath,
  EDITABLE_QUESTION_TYPES,
  isFiltered as hasFilter,
  QUESTION_BANK_PATH,
  QUESTION_TYPE_LABELS,
  RELATION_LABELS,
  RELATIONS,
  type BankFilter,
} from "./schemas";
import { TYPE_COLORS } from "./summary";

type QuestionBankTableProps = {
  filter: BankFilter;
  competencies: BankCompetency[];
  questions: BankQuestionView[];
  competencyColors: Record<string, string>;
  /** Period usage per question; null when it could not be read ("—"). */
  usageByQuestionId: Record<string, number> | null;
  /** Active questions in the whole bank, for "7 / 17"; null when it could not be read. */
  totalCount?: number | null;
  /** Shows "Sil" (question_bank:delete); the action checks the permission again. */
  canDelete?: boolean;
};

const RELATION_TONES: ReadonlyMap<string, string> = new Map(
  RELATIONS.map((relation) => [RELATION_LABELS[relation], RATER_COLORS[relation]]),
);

/** The relation's fixed chart colour (lib/ui-kit/chart-colors.ts), found by its label. */
function relationColor(label: string): string {
  return RELATION_TONES.get(label) ?? "var(--text-secondary)";
}

/** Value of the "Tüm …" choices. */
const ALL = "all";

export function QuestionBankTable({
  filter,
  competencies,
  questions,
  competencyColors,
  usageByQuestionId,
  totalCount = null,
  canDelete = false,
}: QuestionBankTableProps) {
  const [selected, setSelected] = useState<BankQuestionView | null>(null);
  const [previewScale, setPreviewScale] = useState(4);

  const isFiltered = hasFilter(filter);
  /** The list's address with one choice changed; the others stay. */
  const hrefFor = (change: Partial<BankFilter>) => `${QUESTION_BANK_PATH}${bankFilterQuery({ ...filter, ...change })}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Efe (23 Ara): one row of shared selects that apply at once (no "Uygula"), the counter and
          "Filtreleri temizle" next to them. The choice lives in the address, as before. */}
      <div role="search" aria-label="Yetkinlik, tür ve ilişki filtresi" className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <FilterSelect
          label="Yetkinlik"
          navigation="page"
          selectedValue={filter.competencyId ?? ALL}
          options={[
            { value: ALL, label: "Tüm yetkinlikler", href: hrefFor({ competencyId: null }) },
            // Every competency; an inactive one is marked.
            ...competencies.map((competency) => ({
              value: competency.id,
              label: competency.isActive ? competency.name : `${competency.name} (kullanılmıyor)`,
              href: hrefFor({ competencyId: competency.id }),
            })),
          ]}
        />
        <FilterSelect
          label="Tür"
          navigation="page"
          selectedValue={filter.questionType ?? ALL}
          options={[
            { value: ALL, label: "Tüm türler", href: hrefFor({ questionType: null }) },
            // Efe (21 Ara): Doğru / yanlış was dropped, so the filter offers the form types only.
            ...EDITABLE_QUESTION_TYPES.map((type) => ({
              value: type,
              label: QUESTION_TYPE_LABELS[type],
              href: hrefFor({ questionType: type }),
            })),
          ]}
        />
        <FilterSelect
          label="İlişki"
          navigation="page"
          selectedValue={filter.relation ?? ALL}
          options={[
            { value: ALL, label: "Tüm ilişkiler", href: hrefFor({ relation: null }) },
            ...RELATIONS.map((relation) => ({
              value: relation,
              label: RELATION_LABELS[relation],
              href: hrefFor({ relation }),
            })),
          ]}
        />
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-[var(--text-secondary)] tabular-nums">
            {totalCount !== null && isFiltered ? `${questions.length} / ${totalCount} soru gösteriliyor` : `${questions.length} soru`}
          </p>
          {isFiltered && (
            <Link
              href={hrefFor({ competencyId: null, questionType: null, relation: null })}
              scroll={false}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Filtreleri temizle
            </Link>
          )}
        </div>
      </div>

      {/* Table or EmptyState */}
      {questions.length === 0 ? (
        <EmptyState
          icon={isFiltered ? <SearchX /> : <CircleHelp />}
          title={isFiltered ? "Bu filtreye uyan soru yok" : "Havuzda henüz soru yok"}
          description={
            isFiltered
              ? "Başka bir yetkinlik, soru türü ya da ilişki seçin."
              : "Döneme eklenen sorular havuza kaydedildikçe burada listelenir."
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-[var(--border-default)] bg-[var(--bg-surface)]">
            {/* Efe (23 Ara): fixed columns; only the question column takes the free space, so a long text
                cannot squeeze the badges and buttons. */}
            <Table className="min-w-[60rem] table-fixed [&_td]:px-3 [&_th]:px-3! [&_tbody_tr:not(:hover)]:[--table-row-bg:var(--bg-surface)]">
              <TableHeader>
                <TableRow className="bg-[var(--bg-card)] hover:bg-[var(--bg-card)]">
                  <TableHead className="max-sm:w-52">Soru</TableHead>
                  <TableHead className="w-44">Yetkinlik</TableHead>
                  <TableHead className="w-44">Tür</TableHead>
                  <TableHead className="w-44">İlişkiler</TableHead>
                  <TableHead className="w-28 text-right">Kullanım</TableHead>
                  <TableHead className="w-36">
                    <span className="sr-only">İşlem</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {questions.map((question) => {
                  const shownRelations = question.relationLabels.slice(0, 3);
                  const extraRelations = question.relationLabels.length - shownRelations.length;
                  const usage = usageByQuestionId ? (usageByQuestionId[question.id] ?? 0) : null;
                  const compColor = competencyColors[question.competencyName] ?? "var(--accent-default)";
                  const typeColor = TYPE_COLORS[question.questionType];
                  return (
                    <TableRow
                      key={question.id}
                      onClick={() => {
                        setPreviewScale(4);
                        setSelected(question);
                      }}
                      className="group cursor-pointer transition-colors hover:bg-[var(--accent-subtle)]"
                    >
                      <TableCell className="whitespace-normal">
                        <LongText text={question.body} className="text-sm font-medium text-[var(--text-primary)]" />
                      </TableCell>
                      <TableCell>
                        <span
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-button)] px-2.5 py-1 text-sm font-semibold text-[var(--text-primary)]"
                          style={{
                            backgroundColor: `color-mix(in srgb, ${compColor} 18%, transparent)`,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: compColor }}
                          />
                          <span title={question.competencyName} className="line-clamp-2 wrap-anywhere">
                            {question.competencyName}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-button)] px-2.5 py-1 text-sm font-semibold whitespace-nowrap text-[var(--text-primary)]"
                          style={{
                            backgroundColor: `color-mix(in srgb, ${typeColor} 16%, transparent)`,
                          }}
                        >
                          <span aria-hidden="true" className="tracking-tight">
                            {question.questionType === "scale"
                              ? "●●●●○"
                              : question.questionType === "multiple_choice"
                                ? "☰"
                                : "✎"}
                          </span>
                          {question.questionTypeLabel}
                        </span>
                        {question.commentKindLabel ? (
                          <span className="mt-0.5 block text-sm text-[var(--text-secondary)]">
                            {question.commentKindLabel}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {question.relationLabels.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {shownRelations.map((label) => {
                              const rc = relationColor(label);
                              return (
                                <span
                                  key={label}
                                  className="inline-flex items-center gap-1 rounded-[var(--radius-button)] px-1.5 py-0.5 text-sm font-medium text-[var(--text-primary)]"
                                  style={{
                                    backgroundColor: `color-mix(in srgb, ${rc} 14%, transparent)`,
                                  }}
                                >
                                  {label}
                                </span>
                              );
                            })}
                            {extraRelations > 0 && (
                              <span
                                title={question.relationLabels.slice(3).join(", ")}
                                className="inline-flex rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2 py-0.5 text-sm font-semibold text-[var(--text-secondary)]"
                              >
                                +{extraRelations}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-sm text-[var(--text-secondary)]">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {usage === null ? (
                          <span
                            title="Kullanım bilgisi okunamadı"
                            className="text-sm text-[var(--text-secondary)]"
                          >
                            —
                          </span>
                        ) : (
                          <span
                            title={`${usage} dönemde kullanıldı`}
                            className="inline-flex items-center justify-end gap-1.5 tabular-nums"
                          >
                            <span aria-hidden="true" className="inline-flex gap-0.5">
                              {Array.from({ length: 7 }, (_, barIdx) => (
                                <i
                                  key={barIdx}
                                  className="block h-3.5 w-1 rounded-[2px]"
                                  style={{
                                    backgroundColor:
                                      barIdx < Math.min(usage, 7)
                                        ? "var(--accent-default)"
                                        : "var(--bg-muted)",
                                  }}
                                />
                              ))}
                            </span>
                            <span className="min-w-4 text-sm font-medium text-[var(--text-primary)]">
                              {usage}
                            </span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell
                        className="text-right whitespace-nowrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1 opacity-80 transition-opacity group-hover:opacity-100">
                          <Link
                            href={bankQuestionEditPath(question.id)}
                            title="Düzenle"
                            aria-label={`Düzenle: ${question.body}`}
                            className={buttonVariants({
                              variant: "ghost",
                              size: "icon",
                              className: "size-8",
                            })}
                          >
                            <Pencil aria-hidden="true" className="size-4" />
                          </Link>
                          <ArchiveButton
                            questionId={question.id}
                            questionBody={question.body}
                            isArchived={question.isArchived}
                            iconOnly
                          />
                          {canDelete && (
                            <DeleteButton questionId={question.id} questionBody={question.body} iconOnly />
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <SlideOverDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        labelledBy="question-drawer-title"
      >
        {selected && (
          <div className="flex flex-1 flex-col gap-5">
            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-button)] px-2.5 py-1 text-sm font-semibold text-[var(--text-primary)]"
                style={{
                  backgroundColor: `color-mix(in srgb, ${competencyColors[selected.competencyName] ?? "var(--accent-default)"} 18%, transparent)`,
                }}
              >
                {selected.competencyName}
              </span>
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {selected.questionTypeLabel}
                {selected.commentKindLabel ? ` · ${selected.commentKindLabel}` : ""}
              </span>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Önizlemeyi kapat"
                className="ml-auto inline-flex size-9 items-center justify-center rounded-[var(--radius-button)] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold tracking-wider text-[var(--accent-text)] uppercase">
                Değerlendirene görünüm
              </p>
              <div className="rounded-[var(--radius-card)] border border-[var(--border-default)] bg-[var(--bg-page)] p-5">
                <h3
                  id="question-drawer-title"
                  className="mb-4 text-base font-semibold wrap-anywhere text-[var(--text-primary)]"
                >
                  {selected.body}
                </h3>

                {selected.questionType === "open_ended" ? (
                  <div className="min-h-24 rounded-[var(--radius-field)] border border-[var(--border-default)] bg-[var(--bg-card)] p-3 text-sm text-[var(--text-secondary)]">
                    Düşüncelerini yaz…
                  </div>
                ) : selected.questionType === "multiple_choice" ? (
                  <div className="flex flex-col gap-2">
                    {selected.optionLabels.map((option, idx) => (
                      <div
                        key={option}
                        className={`flex items-center gap-2.5 rounded-[var(--radius-field)] border px-3 py-2.5 text-sm ${
                          idx === 0
                            ? "border-[var(--accent-default)] bg-[var(--accent-subtle)]"
                            : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                        }`}
                      >
                        <span
                          className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${
                            idx === 0 ? "border-[var(--accent-text)]" : "border-[var(--border-strong)]"
                          }`}
                        >
                          {idx === 0 && <span className="size-2 rounded-full bg-[var(--accent-text)]" />}
                        </span>
                        <span>{option}</span>
                      </div>
                    ))}
                  </div>
                ) : selected.questionType === "true_false" ? (
                  <div className="flex flex-col gap-2">
                    {["Evet", "Hayır"].map((option) => (
                      <div
                        key={option}
                        className="flex items-center gap-2.5 rounded-[var(--radius-field)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm"
                      >
                        <span className="size-4 shrink-0 rounded-full border-2 border-[var(--border-strong)]" />
                        <span>{option}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div>
                    <div className="grid grid-cols-5 gap-2">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setPreviewScale(n)}
                          className={`flex h-10 items-center justify-center rounded-[var(--radius-button)] border text-sm font-semibold tabular-nums transition-colors ${
                            n === previewScale
                              ? "border-[var(--accent-default)] bg-[var(--accent-subtle)] text-[var(--text-primary)]"
                              : "border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--accent-subtle)]"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex justify-between text-xs text-[var(--text-secondary)]">
                      <span>Hiç katılmıyorum</span>
                      <span>Tamamen katılıyorum</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-[var(--border-default)] pt-4">
              <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                İlişkiler
              </p>
              {selected.relationLabels.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selected.relationLabels.map((label) => {
                    const rc = relationColor(label);
                    return (
                      <span
                        key={label}
                        className="inline-flex rounded-[var(--radius-button)] px-2.5 py-1 text-sm font-medium text-[var(--text-primary)]"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${rc} 14%, transparent)`,
                        }}
                      >
                        {label}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-secondary)]">İlişki tanımlı değil.</p>
              )}
            </div>

            <div className="border-t border-[var(--border-default)] pt-4">
              <KpiCard
                variant="inset"
                tone="accent"
                icon={<Calendar />}
                value={usageByQuestionId ? (usageByQuestionId[selected.id] ?? 0) : "—"}
                label="dönemde kullanıldı"
              />
            </div>

            <div className="mt-auto flex items-center gap-3 border-t border-[var(--border-default)] pt-4">
              <Link
                href={bankQuestionEditPath(selected.id)}
                className={buttonVariants({ variant: "default" })}
              >
                <Pencil aria-hidden="true" className="size-4" />
                Düzenle
              </Link>
              <ArchiveButton
                questionId={selected.id}
                questionBody={selected.body}
                isArchived={selected.isArchived}
              />
              {canDelete && (
                <DeleteButton
                  questionId={selected.id}
                  questionBody={selected.body}
                  onDeleted={() => setSelected(null)}
                />
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}
