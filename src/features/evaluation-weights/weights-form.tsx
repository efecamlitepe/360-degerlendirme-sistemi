"use client";

// Program team chooses which evaluation types count in the overall score and
// how much each one weighs (US 1.2.3, T1.2.3-02). Rules come from the shared
// schema; saving is done by a Server Action passed in as `onSave`, which checks
// the session, the role and the publishing lock again on the server (karar #90, #91).
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { selectClassName } from "@/features/period/form-styles";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import type { ActionResult } from "@/lib/action-result";

import { parsePercent, toFormValues, toWeightsInput, weightFormSchema, type WeightFormValues } from "./form-schema";
import { INVENTORY_SOURCE_MESSAGES, type InventoryOptions, isInventoryType } from "./inventory-sources";
import { WEIGHT_RULE_MESSAGES } from "./rules";
import type { WeightsSaveSummary } from "./save-weights";
import { EVALUATION_TYPE_LABELS, type EvaluationWeightsInput } from "./schemas";

type WeightsFormProps = {
  /** Weights already saved for the period; empty for a new period. */
  saved?: EvaluationWeightsInput["weights"];
  /** False once the results are published (or without permission); the form is then read-only. */
  editable: boolean;
  /** Why it is read-only, e.g. "Sonuçlar yayımlandı, ağırlıklar kilitli."; null when not locked. */
  lockedMessage?: string | null;
  /** Open/closed period: saving recalculates the period's scores, said next to the button. */
  saveRecalculates?: boolean;
  /** The team's inventory periods per inventory type, for the source select (karar #94). */
  inventoryOptions?: InventoryOptions;
  onSave: (input: EvaluationWeightsInput) => Promise<ActionResult<WeightsSaveSummary | undefined>>;
};

type Feedback = { type: "success" | "error"; message: string };

/** Running total of the included rows, for the "%… / %100" line. */
function totalOf(rows: WeightFormValues["rows"]): number {
  return rows.reduce((sum, row) => {
    const value = parsePercent(row.weight);
    return row.included && Number.isFinite(value) ? sum + value : sum;
  }, 0);
}

function formatPercent(value: number): string {
  return String(Math.round(value * 100) / 100).replace(".", ",");
}

/** Message after a successful save, by what happened to the scores (rev25b). */
export function savedFeedback(recalculation: WeightsSaveSummary["recalculation"] | undefined): Feedback {
  if (recalculation === "done") return { type: "success", message: "Ağırlıklar kaydedildi; dönemin puanları yeniden hesaplandı." };
  if (recalculation === "failed") {
    return {
      type: "error",
      message: "Ağırlıklar kaydedildi ama puanlar yeniden hesaplanamadı. Lütfen tekrar kaydet.",
    };
  }
  return { type: "success", message: "Ağırlıklar kaydedildi." };
}

const NO_INVENTORY_OPTIONS: InventoryOptions = { baseline_inventory: [], end_inventory: [] };

export function WeightsForm({
  saved,
  editable,
  lockedMessage = null,
  saveRecalculates = false,
  inventoryOptions = NO_INVENTORY_OPTIONS,
  onSave,
}: WeightsFormProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<WeightFormValues>({
    resolver: zodResolver(weightFormSchema),
    mode: "onTouched",
    defaultValues: toFormValues(saved),
  });

  const rows = useWatch({ control, name: "rows" });
  const total = totalOf(rows);

  async function onSubmit(values: WeightFormValues) {
    setFeedback(null);
    try {
      const result = await onSave(toWeightsInput(values.rows));
      setFeedback(result.ok ? savedFeedback(result.data?.recalculation) : { type: "error", message: result.message });
    } catch {
      setFeedback({ type: "error", message: "Ağırlıklar kaydedilemedi. Lütfen tekrar dene." });
    }
  }

  return (
    <Card className="mx-auto w-full max-w-4xl">
      <CardHeader>
        <CardTitle as="h2">Genel puan ağırlıkları</CardTitle>
        <CardDescription>
          Genel puana girecek değerlendirme türlerini seç ve her birinin yüzdesini yaz. Toplam %100 olmalıdır.
        </CardDescription>
      </CardHeader>
      <form noValidate onSubmit={handleSubmit(onSubmit)}>
        <CardContent className="flex flex-col gap-3">
          {!editable && lockedMessage && (
            <p className="text-sm text-[var(--text-secondary)]">{lockedMessage}</p>
          )}

          <fieldset disabled={!editable} className="flex flex-col gap-3">
            <legend className="sr-only">Değerlendirme türleri</legend>
            {rows.map((row, index) => {
              const checkboxId = `weight-${row.evaluationType}-included`;
              const inputId = `weight-${row.evaluationType}`;
              const error = errors.rows?.[index]?.weight?.message ?? errors.rows?.[index]?.included?.message;
              // An inventory type with no inventory period of this team cannot be chosen (karar #94).
              const noInventoryPeriods =
                isInventoryType(row.evaluationType) && inventoryOptions[row.evaluationType].length === 0;
              const noPeriodsId = `weight-${row.evaluationType}-no-periods`;
              return (
                <div key={row.evaluationType} className="flex flex-col gap-1">
                  <div className="flex items-center gap-3">
                    <input
                      id={checkboxId}
                      type="checkbox"
                      className="size-4 accent-[var(--accent-default)]"
                      disabled={noInventoryPeriods && !row.included}
                      aria-describedby={noInventoryPeriods ? noPeriodsId : undefined}
                      {...register(`rows.${index}.included`)}
                    />
                    <label htmlFor={checkboxId} className="flex-1 text-sm font-semibold">
                      {EVALUATION_TYPE_LABELS[row.evaluationType]}
                    </label>
                    <span className="text-sm text-[var(--text-secondary)]" aria-hidden="true">
                      %
                    </span>
                    <Input
                      id={inputId}
                      inputMode="decimal"
                      className="w-24 text-right"
                      aria-label={`${EVALUATION_TYPE_LABELS[row.evaluationType]} ağırlığı (yüzde)`}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${inputId}-error` : undefined}
                      disabled={!editable || !row.included}
                      {...register(`rows.${index}.weight`)}
                    />
                  </div>
                  {error && <FieldError id={`${inputId}-error`}>{error}</FieldError>}
                  {noInventoryPeriods && !row.included && (
                    <p id={noPeriodsId} className="ml-7 text-xs text-[var(--text-secondary)]">
                      {INVENTORY_SOURCE_MESSAGES.noPeriods}
                    </p>
                  )}
                  {isInventoryType(row.evaluationType) && row.included && (
                    <InventorySourceSelect
                      id={`weight-${row.evaluationType}-source`}
                      label={`${EVALUATION_TYPE_LABELS[row.evaluationType]} dönemi`}
                      options={inventoryOptions[row.evaluationType]}
                      selected={row.sourcePeriodId}
                      disabled={!editable}
                      error={errors.rows?.[index]?.sourcePeriodId?.message}
                      {...register(`rows.${index}.sourcePeriodId`)}
                    />
                  )}
                </div>
              );
            })}
          </fieldset>

          <p className="text-sm" aria-live="polite">
            Toplam: <span className="font-semibold tabular-nums">%{formatPercent(total)}</span> / %100
          </p>
          {errors.rows?.root?.message && <FieldError>{errors.rows.root.message}</FieldError>}
          {errors.rows?.message && <FieldError>{errors.rows.message}</FieldError>}
        </CardContent>

        {editable && (
          <CardFooter className="mt-4 flex flex-col items-start gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Kaydediliyor…" : "Kaydet"}
              </Button>
              {saveRecalculates && (
                <p className="text-sm text-[var(--text-secondary)]">{WEIGHT_RULE_MESSAGES.recalculates}</p>
              )}
            </div>
            {feedback && (
              <StatusMessage variant={feedback.type === "error" ? "error" : "success"}>
                {feedback.message}
              </StatusMessage>
            )}
          </CardFooter>
        )}
      </form>
    </Card>
  );
}

type InventorySourceSelectProps = ReturnType<ReturnType<typeof useForm<WeightFormValues>>["register"]> & {
  id: string;
  label: string;
  options: InventoryOptions[keyof InventoryOptions];
  selected: string;
  disabled: boolean;
  error?: string;
};

/** Which inventory period gives this type's score (karar #94); required while the type is checked. */
function InventorySourceSelect({ id, label, options, selected, disabled, error, ...field }: InventorySourceSelectProps) {
  const hintId = `${id}-hint`;
  return (
    <div className="ml-7 flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="text-sm text-[var(--text-secondary)]">
          {label}
        </label>
        <select
          id={id}
          className={`${selectClassName} max-w-xs`}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={hintId}
          {...field}
        >
          <option value="">Envanter dönemi seç</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <FieldError id={hintId}>{error}</FieldError>
      ) : (
        <p id={hintId} className="text-xs text-[var(--text-secondary)]">
          {options.length === 0
            ? INVENTORY_SOURCE_MESSAGES.noPeriods
            : selected
              ? "Puan, bu dönemin bölüm puanlarının ortalamasıdır."
              : "Zorunlu: puan bu dönemin bölüm puanlarının ortalamasıdır."}
        </p>
      )}
    </div>
  );
}
