"use client";

// "Havuza kaydet" on a period question (US 1.2.4 AC1).
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui-kit/link-button";
import { StatusMessage } from "@/components/ui/status-message";

import { saveQuestionToBankAction } from "./actions";
import { bankQuestionEditPath } from "./schemas";

type Feedback = { type: "saved"; bankQuestionId: string } | { type: "error"; message: string };

export function SaveToBankButton({ periodQuestionId }: { periodQuestionId: string }) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isPending, startTransition] = useTransition();

  function save() {
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await saveQuestionToBankAction(periodQuestionId);
        setFeedback(
          result.ok
            ? { type: "saved", bankQuestionId: result.data.bankQuestionId }
            : { type: "error", message: result.message },
        );
      } catch {
        setFeedback({ type: "error", message: "Soru havuza kaydedilemedi. Lütfen tekrar dene." });
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {feedback?.type !== "saved" && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          loading={isPending}
          loadingText="Kaydediliyor…"
          onClick={save}
        >
          Havuza kaydet
        </Button>
      )}
      {feedback?.type === "saved" && (
        <StatusMessage variant="success">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            Soru havuza kaydedildi.
            <LinkButton href={bankQuestionEditPath(feedback.bankQuestionId)} arrow>
              Havuzda görüntüle
            </LinkButton>
          </span>
        </StatusMessage>
      )}
      {feedback?.type === "error" && (
        <StatusMessage variant="error">
          {feedback.message}
        </StatusMessage>
      )}
    </div>
  );
}
