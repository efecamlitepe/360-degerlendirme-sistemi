"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Layers, Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import { Textarea } from "@/components/ui/textarea";
import { selectClassName } from "@/features/period/form-styles";

import {
  createCompetencyAction,
  deleteCompetencyAction,
  setCompetencyActiveAction,
  updateCompetencyAction,
} from "./actions";
import type { CompetencyListItem } from "./competencies";
import { deleteDialog } from "./competency-actions";
import {
  COMPETENCY_MESSAGES,
  COMPETENCY_TYPE_LABELS,
  COMPETENCY_TYPES,
  competencyFormSchema,
  type CompetencyFormInput,
  type CompetencyInput,
} from "./schemas";

type DialogMode =
  | { kind: "list" }
  | { kind: "create" }
  | { kind: "edit"; competency: CompetencyListItem };

const FORM_FIELDS = ["name", "type", "description", "isActive"] as const;

export type CompetenciesDialogProps = {
  items: readonly CompetencyListItem[];
  loadError?: string | null;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** Opens the dialog immediately on mount (e.g. from /soru-havuzu?yetkinlikler=1). */
  defaultOpen?: boolean;
};

/**
 * Competencies management dialog opened from the top-right button of /soru-havuzu.
 * Reuses Efe's existing Server Actions and Zod schema (no new endpoints).
 */
export function CompetenciesDialog({
  items,
  loadError = null,
  canCreate,
  canEdit,
  canDelete,
  defaultOpen = false,
}: CompetenciesDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState<DialogMode>({ kind: "list" });
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CompetencyListItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDelete] = useTransition();

  function handleOpenChange(nextOpen: boolean) {
    if (isDeleting) return;
    setOpen(nextOpen);
    if (nextOpen) {
      setMode({ kind: "list" });
      setFeedback(null);
      setActionError(null);
    }
  }

  function handleSaved(savedName: string, isNew: boolean) {
    setMode({ kind: "list" });
    setActionError(null);
    setFeedback(isNew ? `"${savedName}" yetkinliği eklendi.` : `"${savedName}" güncellendi.`);
    router.refresh();
  }

  async function handleToggleActive(competency: CompetencyListItem) {
    setPendingId(competency.id);
    setActionError(null);
    setFeedback(null);
    try {
      const result = await setCompetencyActiveAction({
        id: competency.id,
        isActive: !competency.isActive,
      });
      if (!result.ok) {
        setActionError(result.message);
        return;
      }
      setFeedback(
        competency.isActive
          ? `"${competency.name}" pasife alındı.`
          : `"${competency.name}" aktifleştirildi.`,
      );
      router.refresh();
    } catch {
      setActionError(COMPETENCY_MESSAGES.statusFailed);
    } finally {
      setPendingId(null);
    }
  }

  function handleDeleteConfirm(competency: CompetencyListItem) {
    setDeleteError(null);
    startDelete(async () => {
      try {
        const result = await deleteCompetencyAction({ id: competency.id });
        if (!result.ok) {
          setDeleteError(result.message);
          return;
        }
        setDeleteTarget(null);
        setActionError(null);
        setFeedback(`"${competency.name}" silindi.`);
        router.refresh();
      } catch {
        setDeleteError(COMPETENCY_MESSAGES.deleteFailed);
      }
    });
  }

  function handleDeactivateFromDelete(competency: CompetencyListItem) {
    setDeleteError(null);
    startDelete(async () => {
      try {
        const result = await setCompetencyActiveAction({ id: competency.id, isActive: false });
        if (!result.ok) {
          setDeleteError(result.message);
          return;
        }
        setDeleteTarget(null);
        setActionError(null);
        setFeedback(`"${competency.name}" pasife alındı.`);
        router.refresh();
      } catch {
        setDeleteError(COMPETENCY_MESSAGES.statusFailed);
      }
    });
  }

  const dialogTitle =
    mode.kind === "create"
      ? "Yeni yetkinlik"
      : mode.kind === "edit"
        ? "Yetkinliği düzenle"
        : "Yetkinlikler";

  const dialogDescription =
    mode.kind === "create"
      ? "Sorularda seçilebilecek yeni bir yetkinlik tanımla."
      : mode.kind === "edit"
        ? "Yetkinlik bilgilerini ve aktif/pasif durumunu güncelle."
        : "Soru havuzundaki soruların bağlı olduğu yetkinlikler.";

  const deleteInfo = deleteTarget
    ? deleteDialog({
        name: deleteTarget.name,
        bankQuestionCount: deleteTarget.bankQuestionCount,
        periodQuestionCount: deleteTarget.periodQuestionCount,
        periodUsageCount: deleteTarget.periodUsageCount,
      })
    : null;
  const deleteBlocked = deleteInfo?.mode === "blocked";

  return (
    <>
      <Button type="button" variant="outline" onClick={() => handleOpenChange(true)}>
        <Layers aria-hidden="true" className="size-4" />
        Yetkinlikler
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogPopup className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>{dialogDescription}</DialogDescription>
          </DialogHeader>

          {mode.kind === "list" ? (
            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[var(--text-secondary)] tabular-nums">
                  {items.length} yetkinlik
                </p>
                {canCreate && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setFeedback(null);
                      setActionError(null);
                      setMode({ kind: "create" });
                    }}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Yeni yetkinlik
                  </Button>
                )}
              </div>

              {feedback && <StatusMessage variant="success">{feedback}</StatusMessage>}
              {(actionError || loadError) && (
                <StatusMessage variant="error">{actionError ?? loadError}</StatusMessage>
              )}

              {!loadError && items.length === 0 ? (
                <EmptyState
                  icon={<Layers />}
                  titleAs="h3"
                  title="Henüz yetkinlik yok"
                  description="Sorulara bağlamak için ilk yetkinliği ekle."
                />
              ) : (
                <ul
                  aria-label="Yetkinlik listesi"
                  className="max-h-[60vh] divide-y divide-[var(--border-default)] overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)]"
                >
                  {items.map((item) => {
                    const totalQuestions = item.bankQuestionCount + (item.periodQuestionCount ?? 0);
                    const isRowPending = pendingId === item.id;
                    const ToggleIcon = item.isActive ? PowerOff : Power;
                    const toggleLabel = item.isActive ? "Pasif yap" : "Aktif yap";

                    return (
                      <li
                        key={item.id}
                        className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {item.name}
                            </span>
                            <Badge variant="neutral">
                              {COMPETENCY_TYPE_LABELS[item.type]}
                            </Badge>
                            <Badge variant={item.isActive ? "success" : "neutral"}>
                              {item.isActive ? "Aktif" : "Pasif"}
                            </Badge>
                          </div>
                          {item.description ? (
                            <p className="max-w-[65ch] text-sm text-[var(--text-secondary)]">
                              {item.description}
                            </p>
                          ) : (
                            <p className="text-sm text-[var(--text-secondary)]">Açıklama yok.</p>
                          )}
                          {totalQuestions > 0 && (
                            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                              {totalQuestions} soruda kullanılıyor
                            </p>
                          )}
                        </div>

                        {(canEdit || canDelete) && (
                          <div className="flex shrink-0 flex-wrap items-center gap-1 sm:justify-end">
                            {canEdit && (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Düzenle: ${item.name}`}
                                  disabled={isRowPending}
                                  onClick={() => {
                                    setFeedback(null);
                                    setActionError(null);
                                    setMode({ kind: "edit", competency: item });
                                  }}
                                >
                                  <Pencil aria-hidden="true" className="size-4" />
                                  Düzenle
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`${toggleLabel}: ${item.name}`}
                                  loading={isRowPending}
                                  loadingText="Kaydediliyor…"
                                  disabled={isRowPending}
                                  onClick={() => handleToggleActive(item)}
                                >
                                  <ToggleIcon aria-hidden="true" className="size-4" />
                                  {toggleLabel}
                                </Button>
                              </>
                            )}
                            {canDelete && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Sil: ${item.name}`}
                                disabled={isRowPending}
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(item);
                                }}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                                Sil
                              </Button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <DialogCompetencyForm
              competency={mode.kind === "edit" ? mode.competency : null}
              onCancel={() => setMode({ kind: "list" })}
              onSaved={handleSaved}
            />
          )}
        </DialogPopup>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        disablePointerDismissal
        onOpenChange={(nextOpen) => {
          if (!isDeleting && !nextOpen) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogPopup role="alertdialog" showCloseButton={false}>
          <DialogHeader className="pr-0">
            <DialogTitle>{deleteInfo?.title ?? "Yetkinliği sil"}</DialogTitle>
            <DialogDescription>{deleteInfo?.text}</DialogDescription>
          </DialogHeader>
          {deleteError && (
            <StatusMessage variant="error" className="mt-3">
              {deleteError}
            </StatusMessage>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={isDeleting}
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError(null);
              }}
            >
              {deleteBlocked ? "Kapat" : "Vazgeç"}
            </Button>
            {deleteBlocked && deleteTarget && canEdit && deleteTarget.isActive && (
              <Button
                type="button"
                variant="secondary"
                loading={isDeleting}
                loadingText="Kaydediliyor…"
                disabled={isDeleting}
                onClick={() => handleDeactivateFromDelete(deleteTarget)}
              >
                Pasif yap
              </Button>
            )}
            {!deleteBlocked && deleteTarget && (
              <Button
                type="button"
                variant="destructive"
                loading={isDeleting}
                loadingText="Siliniyor…"
                disabled={isDeleting}
                onClick={() => handleDeleteConfirm(deleteTarget)}
              >
                Sil
              </Button>
            )}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}

function DialogCompetencyForm({
  competency,
  onCancel,
  onSaved,
}: {
  competency: CompetencyListItem | null;
  onCancel: () => void;
  onSaved: (name: string, isNew: boolean) => void;
}) {
  const isNew = competency === null;
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CompetencyFormInput, unknown, CompetencyInput>({
    resolver: zodResolver(competencyFormSchema),
    mode: "onTouched",
    defaultValues: {
      name: competency?.name ?? "",
      type: (competency?.type ?? "") as CompetencyFormInput["type"],
      description: competency?.description ?? "",
      isActive: competency?.isActive ?? true,
    },
  });

  async function onSubmit(values: CompetencyInput) {
    setFormError(null);
    try {
      const result = isNew
        ? await createCompetencyAction(values)
        : await updateCompetencyAction(competency.id, values);
      if (result.ok) {
        onSaved(values.name, isNew);
        return;
      }
      let hasFieldError = false;
      for (const field of FORM_FIELDS) {
        const messages = result.fieldErrors?.[field];
        if (messages && messages.length > 0) {
          setError(
            field,
            { type: "server", message: messages.join(" ") },
            { shouldFocus: !hasFieldError },
          );
          hasFieldError = true;
        }
      }
      if (!hasFieldError) setFormError(result.message);
    } catch {
      setFormError(COMPETENCY_MESSAGES.saveFailed);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-4 flex flex-col gap-5">
      <Field>
        <FieldLabel htmlFor="dialog-competency-name">Yetkinlik adı</FieldLabel>
        <Input
          id="dialog-competency-name"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "dialog-competency-name-error" : undefined}
          {...register("name")}
        />
        <FieldError id="dialog-competency-name-error">{errors.name?.message}</FieldError>
      </Field>

      <Field>
        <FieldLabel htmlFor="dialog-competency-type">Tür</FieldLabel>
        <select
          id="dialog-competency-type"
          className={selectClassName}
          aria-invalid={errors.type ? true : undefined}
          aria-describedby={errors.type ? "dialog-competency-type-error" : undefined}
          {...register("type")}
        >
          <option value="">Seç</option>
          {COMPETENCY_TYPES.map((type) => (
            <option key={type} value={type}>
              {COMPETENCY_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
        <FieldError id="dialog-competency-type-error">{errors.type?.message}</FieldError>
      </Field>

      <Field>
        <FieldLabel htmlFor="dialog-competency-description">Açıklama</FieldLabel>
        <Textarea
          id="dialog-competency-description"
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? "dialog-competency-description-error" : undefined}
          {...register("description")}
        />
        <FieldError id="dialog-competency-description-error">
          {errors.description?.message}
        </FieldError>
      </Field>

      <Field>
        <label htmlFor="dialog-competency-active" className="flex min-h-11 w-fit items-center gap-2">
          <input
            id="dialog-competency-active"
            type="checkbox"
            className="size-5 rounded-[var(--radius-button)] border-2 border-[var(--border-strong)] accent-[var(--bg-inverse)]"
            {...register("isActive")}
          />
          <span className="text-sm font-semibold text-[var(--text-primary)]">Aktif</span>
        </label>
        <FieldDescription>
          Pasif yetkinlik yeni sorularda seçilemez; ona bağlı mevcut sorular ve geçmiş sonuçlar değişmez.
        </FieldDescription>
      </Field>

      {formError && <StatusMessage variant="error">{formError}</StatusMessage>}

      <DialogFooter>
        <Button type="button" variant="ghost" disabled={isSubmitting} onClick={onCancel}>
          Vazgeç
        </Button>
        <Button type="submit" loading={isSubmitting} loadingText="Kaydediliyor…">
          {isNew ? "Yetkinliği ekle" : "Kaydet"}
        </Button>
      </DialogFooter>
    </form>
  );
}
