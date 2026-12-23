"use client";

// Soru havuzu seçicisi (Efe, 21 Ara): sprint sihirbazının Formlar adımında her
// değerlendirme türünün (Öz, Akran, Mentor) "Soru seç" düğmesi bunu açar. Yalnız türün
// kendi ilişkilerini taşıyan sorular seçilebilir.
// Sayfadan çıkmadan bir pencerede yalnız soru havuzu görünür; yetkinlik, tür ve
// ilişki filtreleriyle sorular işaretlenir, "Ekle" seçilenleri çağırana verir.
//
// Veritabanına yazmaz, URL'yi değiştirmez: filtreler yerel durumdur (soru havuzu
// sayfasındaki adres tabanlı filtrenin yerine). Yalnız aktif sorular gelir.
import { useEffect, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { StatusMessage } from "@/components/ui/status-message";
import { LongText } from "@/components/ui-kit/long-text";
import { selectClassName } from "@/features/period/form-styles";
import { cn } from "@/lib/utils";

import { loadQuestionPickerAction } from "./question-bank-picker-actions";
import {
  filterPickerQuestions,
  initialPickerFilter,
  pickerDataFor,
  toggleSelection,
  type PickerFilter,
  type PickerQuestion,
  type QuestionPickerData,
} from "./question-bank-picker-data";
import { EDITABLE_QUESTION_TYPES, QUESTION_TYPE_LABELS, RELATION_LABELS, type Relation } from "./schemas";

export const PICKER_LOAD_FAILED = "Soru havuzu yüklenemedi. Lütfen tekrar deneyin.";

export type QuestionBankPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The evaluation type's relations: only their questions are offered; the filter starts on the first. */
  relations: readonly Relation[];
  /** Bank question ids already chosen for this type; they open ticked. */
  selectedIds: readonly string[];
  /** "Ekle": the full chosen list (kept ones and new ones) and those questions. The picker then closes. */
  onConfirm: (ids: string[], questions: PickerQuestion[]) => void;
  /** Window title; defaults to "Soru seç · <ilişki>". */
  title?: string;
};

type LoadState =
  | { status: "idle" | "loading" }
  | { status: "ready"; data: QuestionPickerData }
  | { status: "error"; message: string };

export function pickerTitle(relations: readonly Relation[]): string {
  return relations.length > 0 ? `Soru seç · ${RELATION_LABELS[relations[0]]}` : "Soru seç";
}

export function QuestionBankPicker({
  open,
  onOpenChange,
  relations,
  selectedIds,
  onConfirm,
  title,
}: QuestionBankPickerProps) {
  const [load, setLoad] = useState<LoadState>({ status: "idle" });
  const [, startTransition] = useTransition();

  // State is set only after the read, so the effect below does not set state itself.
  function requestQuestions() {
    startTransition(async () => {
      try {
        const result = await loadQuestionPickerAction();
        setLoad(result.ok ? { status: "ready", data: result.data } : { status: "error", message: result.message });
      } catch {
        setLoad({ status: "error", message: PICKER_LOAD_FAILED });
      }
    });
  }

  // The bank is read the first time the window opens, then kept for later opens.
  useEffect(() => {
    if (open && load.status === "idle") requestQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on opening
  }, [open]);

  const heading = title ?? pickerTitle(relations);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="flex max-h-[88vh] max-w-3xl flex-col gap-4">
        <DialogHeader>
          <DialogTitle>{heading}</DialogTitle>
          <DialogDescription>
            Soru havuzundaki aktif sorular. İşaretlediğin sorular bu değerlendirme türüne eklenir. Birden çok türe
            uyan bir soru seçilince hepsinde sorulur, çıkarılınca hepsinden çıkar.
          </DialogDescription>
        </DialogHeader>

        {load.status === "ready" ? (
          // Mounted on each opening (the popup unmounts when closed), so the
          // filter and the ticks start again from the props.
          <QuestionPickerPanel
            data={load.data}
            relations={relations}
            selectedIds={selectedIds}
            onCancel={() => onOpenChange(false)}
            onConfirm={(ids, questions) => {
              onConfirm(ids, questions);
              onOpenChange(false);
            }}
          />
        ) : load.status === "error" ? (
          <div className="flex flex-col items-start gap-3">
            <StatusMessage variant="error">{load.message}</StatusMessage>
            <Button type="button" variant="outline" size="sm" onClick={() => {
                setLoad({ status: "loading" });
                requestQuestions();
              }}>
              Tekrar dene
            </Button>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Sorular yükleniyor…
          </p>
        )}
      </DialogPopup>
    </Dialog>
  );
}

type QuestionPickerPanelProps = {
  data: QuestionPickerData;
  relations: readonly Relation[];
  selectedIds: readonly string[];
  onConfirm: (ids: string[], questions: PickerQuestion[]) => void;
  onCancel: () => void;
};

/** Filters, the ticked list and "Ekle" / "Vazgeç". Holds only local state. */
export function QuestionPickerPanel({
  data: allData,
  relations,
  selectedIds,
  onConfirm,
  onCancel,
}: QuestionPickerPanelProps) {
  const data = pickerDataFor(allData, relations);
  const [filter, setFilter] = useState<PickerFilter>(() => initialPickerFilter(relations));
  const [selected, setSelected] = useState<string[]>(() => [...selectedIds]);

  const visible = filterPickerQuestions(data.questions, filter);
  const selectClass = cn(selectClassName, "h-10 w-auto text-sm");

  return (
    <>
      <div role="group" aria-label="Yetkinlik, tür ve ilişki filtresi" className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Yetkinlik"
          value={filter.competencyId}
          onChange={(event) => setFilter({ ...filter, competencyId: event.target.value })}
          className={selectClass}
        >
          <option value="">Tüm yetkinlikler</option>
          {data.competencies.map((competency) => (
            <option key={competency.id} value={competency.id}>
              {competency.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Soru türü"
          value={filter.questionType}
          onChange={(event) =>
            setFilter({ ...filter, questionType: event.target.value as PickerFilter["questionType"] })
          }
          className={selectClass}
        >
          <option value="">Tüm türler</option>
          {EDITABLE_QUESTION_TYPES.map((type) => (
            <option key={type} value={type}>
              {QUESTION_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
        <select
          aria-label="İlişki"
          value={filter.relation}
          onChange={(event) => setFilter({ ...filter, relation: event.target.value as PickerFilter["relation"] })}
          className={selectClass}
        >
          {relations.length > 1 && <option value="">Tüm ilişkiler</option>}
          {relations.map((relation) => (
            <option key={relation} value={relation}>
              {RELATION_LABELS[relation]}
            </option>
          ))}
        </select>
      </div>

      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {data.questions.length === 0 ? "Soru havuzunda bu türe uyan aktif soru yok." : "Bu filtreye uyan soru yok."}
          </p>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Sorular</legend>
            {visible.map((question) => {
              const inputId = `picker-question-${question.id}`;
              const checked = selected.includes(question.id);
              return (
                <div
                  key={question.id}
                  data-slot="picker-question"
                  className={cn(
                    "flex items-start gap-3 rounded-md border p-3",
                    checked ? "border-[var(--accent-default)]" : "border-[var(--border-card)]",
                  )}
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    className="mt-1 size-4 accent-[var(--accent-default)]"
                    checked={checked}
                    onChange={(event) => setSelected(toggleSelection(selected, question.id, event.target.checked))}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                    <LongText htmlFor={inputId} text={question.body} className="text-[var(--text-primary)]" />
                    <label htmlFor={inputId} className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      <Badge>{question.questionTypeLabel}</Badge>
                      <span>{question.competencyName}</span>
                      <span>· {question.relationLabels.join(", ")}</span>
                    </label>
                  </div>
                </div>
              );
            })}
          </fieldset>
        )}
      </div>

      <DialogFooter className="items-center sm:justify-between">
        <p role="status" className="text-sm text-[var(--text-secondary)]">
          {selected.length} soru seçildi
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Vazgeç
          </Button>
          <Button type="button" onClick={() => onConfirm([...selected], data.questions.filter((question) => selected.includes(question.id)))}>
            Ekle
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
