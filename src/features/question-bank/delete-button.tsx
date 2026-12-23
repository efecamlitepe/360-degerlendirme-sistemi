"use client";

// "Sil" on a bank question (Efe, 21 Ara: archiving stays, deleting is added).
// Always asks first. The Server Action refreshes the list, so the row disappears;
// `onDeleted` lets the drawer close itself.
import { Trash2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";

import { deleteBankQuestionAction } from "./actions";

export const DELETE_CONFIRM_TEXT = "Bu soru kalıcı olarak silinecek. Dönemlere kopyalanmış sorular etkilenmez.";

type DeleteButtonProps = {
  questionId: string;
  questionBody: string;
  /** Compact icon-only button for table rows (like ArchiveButton). */
  iconOnly?: boolean;
  /** Called after a successful delete (the drawer closes). */
  onDeleted?: () => void;
};

export function DeleteButton({ questionId, questionBody, iconOnly = false, onDeleted }: DeleteButtonProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteBankQuestionAction({ id: questionId });
        setOpen(false);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        onDeleted?.();
      } catch {
        setOpen(false);
        setError("Soru silinemedi. Lütfen tekrar dene.");
      }
    });
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size={iconOnly ? "icon" : "sm"}
        className={iconOnly ? "size-8" : undefined}
        title="Sil"
        aria-label={`Sil: ${questionBody}`}
        loading={isPending}
        loadingText={iconOnly ? undefined : "Siliniyor…"}
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden="true" className="size-4" />
        {!iconOnly && (
          <>
            Sil
            <span className="sr-only">: {questionBody}</span>
          </>
        )}
      </Button>

      <AlertDialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!isPending) setOpen(nextOpen);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Soru silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>{DELETE_CONFIRM_TEXT}</AlertDialogDescription>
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
