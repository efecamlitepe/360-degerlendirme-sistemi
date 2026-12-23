"use client";

// Program ekibi dönem için genel ve tür bazlı (öz, akran, mentor) puan seviyelerini
// tanımlar (US 5.2.2, CU-z8r3feb5yk). React Hook Form 7 + ortak Zod şeması kullanılır
// (ADR-0007); kayıt Server Action'a gider ve orada oturum, rol, şema ve kilit kuralı tekrar denetlenir.
import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useMemo, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import { SCORE_MAX, SCORE_MIN } from "@/features/question-scores/schemas";
import { LinkButton } from "@/components/ui-kit/link-button";
import type { ActionResult } from "@/lib/action-result";

import { type ExistingScoreLevel, LEVEL_SETTINGS_MESSAGES } from "./level-settings-rules";
import type { SaveLevelSettingsResult } from "./level-settings-save";
import {
  formatLevelScoreInput,
  LEVEL_SECTIONS,
  type LevelRaterType,
  type LevelSettingsData,
  type LevelSettingsInput,
  levelSettingsSchema,
  parseLevelScore,
} from "./level-settings-schemas";

type Feedback = { type: "success" | "error"; message: string };

type PendingDelete = { index: number; label: string };

type LevelSettingsFormProps = {
  periodId: string;
  initialLevels: ExistingScoreLevel[];
  editable: boolean;
  lockedReason: string | null;
  onSave: (input: LevelSettingsInput) => Promise<ActionResult<SaveLevelSettingsResult>>;
};

function toFormValues(levels: readonly ExistingScoreLevel[]): LevelSettingsInput {
  return {
    loadedIds: levels.map((row) => row.id),
    levels: levels.map((row) => ({
      id: row.id,
      raterType: row.raterType,
      label: row.label,
      minScore: formatLevelScoreInput(row.minScore),
      maxScore: formatLevelScoreInput(row.maxScore),
    })),
  };
}

/** Bölüm içindeki satırların alt sınıra göre sıra numarasını (1 = en düşük) hesaplar. */
function computeSectionRanks(
  items: readonly { index: number; label: string; minScore: string | number; maxScore: string | number }[],
): Map<number, number> {
  const ranked = items
    .map((item) => {
      const min = parseLevelScore(item.minScore);
      const max = parseLevelScore(item.maxScore);
      return min.ok
        ? {
            index: item.index,
            min: min.value,
            max: max.ok ? max.value : min.value,
            label: item.label.trim(),
          }
        : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .toSorted((a, b) => a.min - b.min || a.max - b.max || a.label.localeCompare(b.label, "tr"));

  const ranks = new Map<number, number>();
  ranked.forEach((item, order) => ranks.set(item.index, order + 1));
  return ranks;
}

export function LevelSettingsForm({
  periodId,
  initialLevels,
  editable,
  lockedReason,
  onSave,
}: LevelSettingsFormProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [needsRecompute, setNeedsRecompute] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const {
    control,
    getValues,
    register,
    handleSubmit,
    reset,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<LevelSettingsInput, unknown, LevelSettingsData>({
    resolver: zodResolver(levelSettingsSchema),
    mode: "onTouched",
    defaultValues: toFormValues(initialLevels),
  });

  // DOM ids come from useId + the row index: useFieldArray keys are random per render, so ids built from them
  // differed between the server and the browser (hydration warning on /donemler/[id]/seviyeler, 23 Ara).
  const formId = useId();
  const { fields, append, remove } = useFieldArray({
    control,
    name: "levels",
    keyName: "fieldKey",
  });

  const watchedLevels = useWatch({ control, name: "levels" });

  const sectionRanks = useMemo(() => {
    const map = new Map<number, number>();
    const currentRows = watchedLevels ?? [];
    for (const section of LEVEL_SECTIONS) {
      const sectionItems = currentRows
        .map((row, index) => ({
          index,
          raterType: row?.raterType ?? null,
          label: row?.label ?? "",
          minScore: row?.minScore ?? "",
          maxScore: row?.maxScore ?? "",
        }))
        .filter((item) => item.raterType === section.raterType);
      for (const [index, rank] of computeSectionRanks(sectionItems)) {
        map.set(index, rank);
      }
    }
    return map;
  }, [watchedLevels]);

  const recheckIfSubmitted = () => {
    setFeedback((current) => (current?.type === "success" ? null : current));
    if (isSubmitted) void trigger("levels");
  };

  function handleAddRow(raterType: LevelRaterType) {
    setFeedback(null);
    append(
      {
        raterType,
        label: "",
        minScore: "",
        maxScore: "",
      },
      { shouldFocus: true },
    );
  }

  function handleConfirmDelete() {
    if (!pendingDelete) return;
    remove(pendingDelete.index);
    setPendingDelete(null);
    setFeedback(null);
    if (isSubmitted) void trigger("levels");
  }

  async function onSubmit() {
    if (!editable) return;
    setFeedback(null);
    setNeedsRecompute(false);

    try {
      // Sunucu aynı Zod şemasıyla (levelSettingsSchema) ham form girdisini yeniden doğrular.
      const result = await onSave(getValues());
      if (!result.ok) {
        setFeedback({ type: "error", message: result.message });
        return;
      }

      reset(toFormValues(result.data.levels));
      setNeedsRecompute(result.data.needsRecompute);
      setFeedback({ type: "success", message: "Seviyeler kaydedildi." });
    } catch {
      setFeedback({ type: "error", message: LEVEL_SETTINGS_MESSAGES.saveFailed });
    }
  }

  function onInvalid() {
    setNeedsRecompute(false);
    setFeedback({ type: "error", message: LEVEL_SETTINGS_MESSAGES.invalidForm });
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-6">
      <p className="text-sm text-[var(--text-secondary)]">
        Puan aralıkları {SCORE_MIN}–{SCORE_MAX} ölçeğinde tanımlanır ve sınırlar dahildir. Her bölümde sıra, en düşük
        puana göre otomatik belirlenir. Tür için özel seviye tanımlanmazsa Genel liste kullanılır.
      </p>

      {!editable && lockedReason && (
        <StatusMessage variant="warning" className="font-medium">
          {lockedReason}
        </StatusMessage>
      )}

      {LEVEL_SECTIONS.map((section) => {
        const sectionFields = fields
          .map((field, index) => ({ field, index }))
          .filter(({ field }) => field.raterType === section.raterType);

        return (
          <Card key={section.key}>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <CardTitle as="h2">{section.title}</CardTitle>
                <CardDescription>{section.description}</CardDescription>
              </div>
              {editable && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddRow(section.raterType)}
                >
                  Seviye ekle
                </Button>
              )}
            </CardHeader>

            <CardContent className="flex flex-col gap-3">
              {sectionFields.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  {section.raterType === null
                    ? "Henüz genel seviye tanımlanmamış."
                    : "Özel seviye tanımlanmamış; sonuçlarda Genel liste kullanılır."}
                </p>
              ) : (
                sectionFields.map(({ field, index }, sectionIndex) => {
                  const rowError = errors.levels?.[index];
                  const rank = sectionRanks.get(index);
                  const labelId = `${formId}-${index}-label`;
                  const minId = `${formId}-${index}-min`;
                  const maxId = `${formId}-${index}-max`;
                  const currentLabel = watchedLevels?.[index]?.label ?? field.label;

                  return (
                    <div
                      key={field.fieldKey}
                      className="flex flex-col gap-2 border-b border-border pb-3 last:border-b-0 last:pb-0"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[auto_1fr_7rem_7rem_auto] sm:items-end">
                        <div className="flex items-center sm:pb-2">
                          <Badge variant="neutral">{rank ? `Sıra ${rank}` : `#${sectionIndex + 1}`}</Badge>
                        </div>

                        <div className="flex flex-col gap-1">
                          <label htmlFor={labelId} className="text-xs font-medium text-[var(--text-secondary)]">
                            Seviye adı
                          </label>
                          <Input
                            id={labelId}
                            disabled={!editable}
                            placeholder="Örn. Güçlü"
                            aria-invalid={rowError?.label ? true : undefined}
                            aria-describedby={rowError?.label ? `${labelId}-error` : undefined}
                            {...register(`levels.${index}.label`, { onChange: recheckIfSubmitted })}
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label htmlFor={minId} className="text-xs font-medium text-[var(--text-secondary)]">
                            En düşük
                          </label>
                          <Input
                            id={minId}
                            inputMode="decimal"
                            disabled={!editable}
                            placeholder={`${SCORE_MIN}`}
                            className="text-right tabular-nums"
                            aria-label={`${section.title} seviyesi en düşük puan`}
                            aria-invalid={rowError?.minScore ? true : undefined}
                            aria-describedby={rowError?.minScore ? `${minId}-error` : undefined}
                            {...register(`levels.${index}.minScore`, { onChange: recheckIfSubmitted })}
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label htmlFor={maxId} className="text-xs font-medium text-[var(--text-secondary)]">
                            En yüksek
                          </label>
                          <Input
                            id={maxId}
                            inputMode="decimal"
                            disabled={!editable}
                            placeholder={`${SCORE_MAX}`}
                            className="text-right tabular-nums"
                            aria-label={`${section.title} seviyesi en yüksek puan`}
                            aria-invalid={rowError?.maxScore ? true : undefined}
                            aria-describedby={rowError?.maxScore ? `${maxId}-error` : undefined}
                            {...register(`levels.${index}.maxScore`, { onChange: recheckIfSubmitted })}
                          />
                        </div>

                        {editable && (
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            aria-label={`${currentLabel.trim() || `${section.title} ${sectionIndex + 1}. seviye`} sil`}
                            onClick={() =>
                              setPendingDelete({
                                index,
                                label: currentLabel.trim(),
                              })
                            }
                          >
                            Sil
                          </Button>
                        )}
                      </div>

                      {rowError?.label?.message && (
                        <FieldError id={`${labelId}-error`}>{rowError.label.message}</FieldError>
                      )}
                      {rowError?.minScore?.message && (
                        <FieldError id={`${minId}-error`}>{rowError.minScore.message}</FieldError>
                      )}
                      {rowError?.maxScore?.message && (
                        <FieldError id={`${maxId}-error`}>{rowError.maxScore.message}</FieldError>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        );
      })}

      {editable && (
        <div className="flex flex-col items-start gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Kaydediliyor…" : "Kaydet"}
          </Button>

          {feedback && (
            <StatusMessage variant={feedback.type === "error" ? "error" : "success"}>
              {feedback.message}
            </StatusMessage>
          )}

          {needsRecompute && (
            <StatusMessage variant="info">
              <span className="flex flex-col items-start gap-2">
                <span>{LEVEL_SETTINGS_MESSAGES.recomputeHint}</span>
                <LinkButton href={`/donemler/${periodId}/sonuclar`} arrow>
                  Sonuçlar sayfasına git
                </LinkButton>
              </span>
            </StatusMessage>
          )}
        </div>
      )}

      {/* Seviye silmeden önce kullanıcı onayı (kayıtlı sonuçtaki level_id bağlantısı silinince boşalır). */}
      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDelete(null);
        }}
        disablePointerDismissal
      >
        <DialogPopup role="alertdialog" showCloseButton={false}>
          <DialogHeader className="pr-0">
            <DialogTitle>Seviyeyi sil</DialogTitle>
            <DialogDescription>
              {pendingDelete?.label
                ? `"${pendingDelete.label}" seviyesi listeden kaldırılacak.`
                : "Seçili seviye satırı listeden kaldırılacak."}{" "}
              Kaydettiğinde bu seviyeye bağlı hesaplanmış sonuçların seviye alanı yeniden hesaplanana kadar boş kalır.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setPendingDelete(null)}>
              Vazgeç
            </Button>
            <Button type="button" variant="destructive" onClick={handleConfirmDelete}>
              Seviyeyi sil
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </form>
  );
}
