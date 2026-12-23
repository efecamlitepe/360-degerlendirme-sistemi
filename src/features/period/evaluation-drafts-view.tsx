"use client";

// "Yarım kalan oluşturmalar" (Efe, 21 Ara): the half-finished "Değerlendirme oluştur"
// flows the program team saved (deg360.evaluation_drafts). One row per draft: kind,
// name, step, who changed it last and when (Turkey time), "Devam et" and "Sil".
// Deleting always asks first; the Server Action refreshes the page, so the row goes.
import { ClipboardList, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";
import { PageHeader } from "@/components/ui-kit/page-header";
import { ROW_ACTION, RowLink } from "@/components/ui-kit/row-link";

import { WizardBackLink } from "./create-choice-view";
import {
  DRAFTS_PAGE_DESCRIPTION,
  DRAFTS_PAGE_TITLE,
  formatDraftDateTime,
  type EvaluationDraftSummary,
} from "./evaluation-drafts";
import { deleteEvaluationDraftAction } from "./evaluation-drafts-actions";

export const DRAFTS_EMPTY_TITLE = "Yarım kalan oluşturma yok";
export const DRAFTS_EMPTY_DESCRIPTION =
  "Bir değerlendirme oluşturmayı yarıda bıraktığında burada görünür; kaldığın adımdan devam edebilirsin.";
export const DRAFT_DELETE_CONFIRM_TEXT =
  "Bu taslak kalıcı olarak silinecek. Daha önce oluşturulmuş değerlendirmeler etkilenmez.";
export const DRAFT_DELETED_MESSAGE = "Taslak silindi.";
export const DRAFT_DELETE_FAILED_MESSAGE = "Taslak silinemedi. Lütfen tekrar dene.";

/** "Ayşe Yılmaz" → "Ayşe Y."; "Ayşe Nur Yılmaz" → "Ayşe Nur Y."; one word stays as it is. */
export function shortPersonName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "";
  const surname = parts.at(-1)!;
  return `${parts.slice(0, -1).join(" ")} ${surname.charAt(0).toLocaleUpperCase("tr")}.`;
}

/** "Ayşe Y. · 21.12.2026 14:32" (Turkey time); only the time when nobody is recorded. */
export function draftLastEditText(draft: Pick<EvaluationDraftSummary, "updatedAt" | "updatedByName">): string {
  const when = formatDraftDateTime(draft.updatedAt);
  const who = draft.updatedByName ? shortPersonName(draft.updatedByName) : "";
  return who ? `${who} · ${when}` : when;
}

export function EvaluationDraftsView({ drafts }: { drafts: readonly EvaluationDraftSummary[] }) {
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <WizardBackLink />
      <PageHeader title={DRAFTS_PAGE_TITLE} description={DRAFTS_PAGE_DESCRIPTION} />

      {notice && (
        <StatusMessage variant="success">
          {notice}
        </StatusMessage>
      )}

      {drafts.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          titleAs="h2"
          title={DRAFTS_EMPTY_TITLE}
          description={DRAFTS_EMPTY_DESCRIPTION}
        />
      ) : (
        <ul aria-label={DRAFTS_PAGE_TITLE} className="flex flex-col gap-3">
          {drafts.map((draft) => {
            // The data layer already falls back to the kind when the draft has no name.
            const name = draft.title;
            return (
              <li
                key={draft.id}
                data-slot="evaluation-draft"
                className="relative cursor-pointer transition-colors hover:border-[var(--accent-default)] flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">{draft.kindLabel}</Badge>
                    <h2 className="min-w-0 truncate text-base font-semibold text-[var(--text-primary)]">
                      <RowLink href={draft.href} aria-label={`Devam et: ${name}`} className="rounded-[var(--radius-card)]">
                        {name}
                      </RowLink>
                    </h2>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {/* One plain text (test, 21 Ara: a hidden ". Son düzenleyen:" read as a stray piece). */}
                    {`${draft.stepLabel} · ${draftLastEditText(draft)}`}
                  </p>
                </div>
                <div className={`${ROW_ACTION} flex shrink-0 items-start gap-2 sm:items-center`}>
                  <DeleteDraftButton
                    draftId={draft.id}
                    draftName={name}
                    onDeleted={() => setNotice(DRAFT_DELETED_MESSAGE)}
                    onStart={() => setNotice(null)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type DeleteDraftButtonProps = {
  draftId: string;
  draftName: string;
  onDeleted: () => void;
  onStart: () => void;
};

/** "Sil" with a confirmation, like the question bank's delete button. */
export function DeleteDraftButton({ draftId, draftName, onDeleted, onStart }: DeleteDraftButtonProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleConfirm() {
    setError(null);
    onStart();
    startTransition(async () => {
      try {
        const result = await deleteEvaluationDraftAction({ id: draftId });
        setOpen(false);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        onDeleted();
      } catch {
        setOpen(false);
        setError(DRAFT_DELETE_FAILED_MESSAGE);
      }
    });
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        loading={isPending}
        loadingText="Siliniyor…"
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden="true" className="size-4" />
        Sil
        <span className="sr-only">: {draftName}</span>
      </Button>

      <AlertDialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!isPending) setOpen(nextOpen);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Taslak silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>{DRAFT_DELETE_CONFIRM_TEXT}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="ghost" disabled={isPending}>
              Vazgeç
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              loading={isPending}
              loadingText="Siliniyor…"
              disabled={isPending}
              onClick={handleConfirm}
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {error && (
        <StatusMessage variant="error" as="span">
          {error}
        </StatusMessage>
      )}
    </span>
  );
}
