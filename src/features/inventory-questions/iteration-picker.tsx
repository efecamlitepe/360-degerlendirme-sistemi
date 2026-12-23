"use client";

// Iteration select of the inventory questions page (CU-z8r3fece71, B-22).
// Choosing an iteration opens it (shared period select, inline label; Efe, 23 Ara). The select always shows the iteration that is open,
// so the questions below are never saved to a different one.
import { useState } from "react";
import { useRouter } from "next/navigation";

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
import { PeriodSelect } from "@/components/ui-kit/period-select";

import { type Iteration, questionSetHref } from "./question-set";

type IterationPickerProps = {
  iterations: Iteration[];
  /** The open iteration; null before one is chosen. */
  selectedId: number | null;
  /** Ask before leaving: the form has changes that are not saved. */
  hasUnsavedChanges?: boolean;
  disabled?: boolean;
  /** Page that shows the set (see questionSetHref); defaults to /envanter-sorulari. */
  basePath?: string;
};

export function IterationPicker({
  iterations,
  selectedId,
  hasUnsavedChanges = false,
  disabled = false,
  basePath,
}: IterationPickerProps) {
  const router = useRouter();
  /** Chosen while there are unsaved changes; waits for the answer in the dialog. */
  const [waitingId, setWaitingId] = useState<number | null>(null);

  return (
    <>
      <PeriodSelect
        label="Dönem"
        disabled={disabled}
        selectedId={selectedId === null ? null : String(selectedId)}
        options={iterations.map((iteration) => ({
          id: String(iteration.id),
          label: iteration.name,
          href: questionSetHref(iteration.id, basePath),
        }))}
        onSelect={hasUnsavedChanges ? (id) => setWaitingId(Number(id)) : undefined}
      />

      <AlertDialog open={waitingId !== null} onOpenChange={(isOpen) => !isOpen && setWaitingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Kaydedilmemiş değişiklikler var</AlertDialogTitle>
            <AlertDialogDescription>
              Başka bir döneme geçersen bu dönemde yaptığın değişiklikler kaybolur.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="ghost">Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              onClick={() => {
                if (waitingId !== null) router.push(questionSetHref(waitingId, basePath));
                setWaitingId(null);
              }}
            >
              Kaydetmeden geç
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
