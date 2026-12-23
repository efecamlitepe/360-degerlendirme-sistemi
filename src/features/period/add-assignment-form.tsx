"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { RATER_TYPE_LABELS, RATER_TYPES, type RaterType } from "@/lib/rater-types";

import { addManualAssignmentAction } from "./actions";
import { selectClassName } from "./form-styles";
import type { PeriodPersonOption } from "./load-period-assignments";
import { ASSIGNMENT_MESSAGES } from "./period-messages";

type Feedback =
  | { kind: "success"; message: string }
  | { kind: "error"; message: string }
  | null;

type AddAssignmentFormProps = {
  periodId: string;
  people: readonly PeriodPersonOption[];
  programTeamPeople: readonly PeriodPersonOption[];
};

export function AddAssignmentForm({
  periodId,
  people,
  programTeamPeople,
}: AddAssignmentFormProps) {
  const router = useRouter();
  const [raterId, setRaterId] = useState("");
  const [rateeId, setRateeId] = useState("");
  const [raterType, setRaterType] = useState<RaterType>("teammate");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [isPending, startTransition] = useTransition();

  const raterOptions =
    raterType === "program_team" ? programTeamPeople : people;
  const rateeOptions =
    raterType === "member_to_program_team" ? programTeamPeople : people;

  function handleRaterTypeChange(nextType: RaterType) {
    setRaterType(nextType);
    const nextRaters = nextType === "program_team" ? programTeamPeople : people;
    const nextRatees =
      nextType === "member_to_program_team" ? programTeamPeople : people;
    if (raterId && !nextRaters.some((p) => p.id === raterId)) setRaterId("");
    if (rateeId && !nextRatees.some((p) => p.id === rateeId)) setRateeId("");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      try {
        const result = await addManualAssignmentAction(periodId, {
          raterId,
          rateeId,
          raterType,
        });

        if (!result.ok) {
          setFeedback({ kind: "error", message: result.message });
          return;
        }

        setFeedback({ kind: "success", message: ASSIGNMENT_MESSAGES.added });
        setRaterId("");
        setRateeId("");
        router.refresh();
      } catch {
        setFeedback({ kind: "error", message: ASSIGNMENT_MESSAGES.addFailed });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">İstisnai atama ekle</CardTitle>
      </CardHeader>
      <CardContent>
        {people.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Atama eklemek için aktif kullanıcı bulunamadı.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="manual-rater" className="text-sm font-semibold">
                  Değerlendiren
                </label>
                <select
                  id="manual-rater"
                  value={raterId}
                  onChange={(event) => setRaterId(event.target.value)}
                  className={selectClassName}
                  required
                  disabled={isPending}
                >
                  <option value="">Kişi seç</option>
                  {raterOptions.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="manual-ratee" className="text-sm font-semibold">
                  Değerlendirilen
                </label>
                <select
                  id="manual-ratee"
                  value={rateeId}
                  onChange={(event) => setRateeId(event.target.value)}
                  className={selectClassName}
                  required
                  disabled={isPending}
                >
                  <option value="">Kişi seç</option>
                  {rateeOptions.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="manual-relation" className="text-sm font-semibold">
                  İlişki
                </label>
                <select
                  id="manual-relation"
                  value={raterType}
                  onChange={(event) =>
                    handleRaterTypeChange(event.target.value as RaterType)
                  }
                  className={selectClassName}
                  required
                  disabled={isPending}
                >
                  {RATER_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {RATER_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                {feedback?.kind === "success" && (
                  <StatusMessage variant="success">
                    {feedback.message}
                  </StatusMessage>
                )}
                {feedback?.kind === "error" && (
                  <StatusMessage variant="error">
                    {feedback.message}
                  </StatusMessage>
                )}
              </div>

              <Button
                type="submit"
                variant="secondary"
                loading={isPending}
                loadingText="Ekleniyor…"
              >
                Atama ekle
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
