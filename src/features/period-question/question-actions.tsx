"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";

import { removeQuestionAction } from "./actions";
import type { QuestionView, SelectOption } from "./load-questions";
import { QuestionForm } from "./question-form";

type QuestionActionsProps = {
  periodId: string;
  question: QuestionView;
  competencies: SelectOption[];
  /** The question card's content, shown while not editing. */
  children: React.ReactNode;
};

/**
 * Edit and remove for a question of a draft period (US 1.2.7 AC1, AC2).
 * Rendered only when the period is a draft (AC3); the server checks again.
 */
export function QuestionActions({ periodId, question, competencies, children }: QuestionActionsProps) {
  const [mode, setMode] = useState<"view" | "edit" | "confirmRemove">("view");
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (mode === "edit") {
    return (
      <QuestionForm
        periodId={periodId}
        competencies={competencies}
        question={question}
        onDone={() => setMode("view")}
      />
    );
  }

  async function remove() {
    setMessage(null);
    setRemoving(true);
    try {
      const result = await removeQuestionAction(periodId, question.id);
      // On success the page reloads its data and this question disappears.
      if (!result.ok) setMessage(result.message);
    } catch {
      setMessage("Soru kaldırılamadı. Lütfen tekrar dene.");
    } finally {
      setRemoving(false);
      setMode("view");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {children}

      {mode === "confirmRemove" ? (
        <div role="group" aria-label="Soruyu kaldır" className="flex flex-col gap-2 text-sm">
          <p>
            Bu soru dönemden kaldırılsın mı? Soru havuzundaki soru etkilenmez.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={removing}
              onClick={() => void remove()}
            >
              {removing ? "Kaldırılıyor…" : "Kaldır"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={removing}
              onClick={() => setMode("view")}
            >
              Vazgeç
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setMessage(null);
              setMode("edit");
            }}
          >
            <Pencil aria-hidden="true" />
            Düzenle
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setMessage(null);
              setMode("confirmRemove");
            }}
          >
            <Trash2 aria-hidden="true" />
            Kaldır
          </Button>
        </div>
      )}

      {message && (
        <StatusMessage variant="error">
          {message}
        </StatusMessage>
      )}
    </div>
  );
}
