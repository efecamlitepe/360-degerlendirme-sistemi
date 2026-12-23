// A locked inventory question set, read-only (CU-z8r3fece71 AC9). Server Component.
import { Card, CardContent } from "@/components/ui/card";
import { LongText } from "@/components/ui-kit/long-text";

import { ANSWER_KIND_LABELS, type QuestionInput } from "./schemas";

export function QuestionSetView({ questions }: { questions: QuestionInput[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {questions.map((question, index) => (
        <li key={question.body}>
          <Card>
            <CardContent className="flex flex-col gap-2.5 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2.5 py-0.5 text-sm font-semibold text-[var(--text-primary)]">
                  {question.section}
                </span>
                <span className="inline-flex rounded-[var(--radius-button)] bg-[var(--bg-card)] px-2.5 py-0.5 text-sm font-medium text-[var(--text-secondary)]">
                  {ANSWER_KIND_LABELS[question.kind]}
                </span>
              </div>
              <LongText
                text={`${index + 1}. ${question.body}`}
                className="font-semibold text-[var(--text-primary)]"
              />
              {question.kind !== "open_ended" && (
                <ul className="list-disc pl-5">
                  {question.options.map((option) => (
                    <li key={option.label} className="wrap-anywhere">
                      {option.label}
                      {option.score && (
                        <span className="text-[var(--text-secondary)]"> ({option.score} puan)</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </li>
      ))}
    </ol>
  );
}
