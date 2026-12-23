"use client";

// "Arşivle" / "Arşivden çıkar" on a bank question (US 1.2.4 AC4). The Server
// Action refreshes the list, so the row moves to the other view by itself.
import { Archive, ArchiveRestore } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";

import { setBankQuestionArchivedAction } from "./actions";

type ArchiveButtonProps = {
  questionId: string;
  questionBody: string;
  /** true: the question is archived, so the button takes it out. */
  isArchived: boolean;
  /** Compact icon-only button for table rows (prototype `.hov` action icon). */
  iconOnly?: boolean;
};

export function ArchiveButton({
  questionId,
  questionBody,
  isArchived,
  iconOnly = false,
}: ArchiveButtonProps) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setBankQuestionArchivedAction({ id: questionId, archived: !isArchived });
        if (!result.ok) setError(result.message);
      } catch {
        setError("Sorunun arşiv durumu değiştirilemedi. Lütfen tekrar dene.");
      }
    });
  }

  const label = isArchived ? "Arşivden çıkar" : "Arşivle";
  const Icon = isArchived ? ArchiveRestore : Archive;

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size={iconOnly ? "icon" : "sm"}
        className={iconOnly ? "size-8" : undefined}
        title={label}
        aria-label={`${label}: ${questionBody}`}
        loading={isPending}
        loadingText={iconOnly ? undefined : isArchived ? "Çıkarılıyor…" : "Arşivleniyor…"}
        onClick={toggle}
      >
        <Icon aria-hidden="true" className="size-4" />
        {!iconOnly && (
          <>
            {label}
            <span className="sr-only">: {questionBody}</span>
          </>
        )}
      </Button>
      {error && (
        <StatusMessage variant="error" as="span">
          {error}
        </StatusMessage>
      )}
    </span>
  );
}
