// The inventory question set of the chosen iteration: picker, read-only list (locked) or the form.
// Shared by /envanter-sorulari and the question bank's "Envanter soruları" tab. Server Component.
import { CalendarX, ListChecksIcon } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";

import { IterationPicker } from "./iteration-picker";
import { QUESTION_SET_MESSAGES, type QuestionSetPageData } from "./question-set";
import { QuestionSetForm } from "./question-set-form";
import { QuestionSetView } from "./question-set-view";

export function QuestionSetSection({
  data,
  basePath,
}: {
  data: QuestionSetPageData;
  /** Page that shows the set; choosing an iteration stays on it. Defaults to /envanter-sorulari. */
  basePath?: string;
}) {
  const { iterations, selected, isLocked, questions } = data;
  if (iterations.length === 0) {
    return (
      <EmptyState
        icon={<CalendarX />}
        title="Dönem yok"
        description="Envanter soruları döneme bağlıdır. Önce dönem tanımlanmalı."
      />
    );
  }

  if (selected === null) {
    return (
      <>
        <IterationPicker iterations={iterations} selectedId={null} basePath={basePath} />
        <EmptyState
          icon={<ListChecksIcon />}
          title="Dönem seçilmedi"
          description="Soruları görmek ya da tanımlamak için dönemi seç."
        />
      </>
    );
  }

  if (isLocked) {
    return (
      <>
        <IterationPicker iterations={iterations} selectedId={selected.id} basePath={basePath} />
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-lg font-semibold">{selected.name} için envanter soruları</h2>
          <span className="text-sm text-[var(--text-secondary)] tabular-nums">{questions.length} soru</span>
        </div>
        <StatusMessage variant="warning" className="font-medium">
          {QUESTION_SET_MESSAGES.locked}
        </StatusMessage>
        <QuestionSetView questions={questions} />
      </>
    );
  }

  return (
    <QuestionSetForm
      key={selected.id}
      iterations={iterations}
      iteration={selected}
      questions={questions}
      basePath={basePath}
    />
  );
}
