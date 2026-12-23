"use client";

// Dönem kapsamı ekranı (CU-z8r3federh): kapsam listesi, katılımcı ekleme, katılımcı çıkarma.
// Düğmeleri gizlemek yetki değildir; Server Action'lar oturum, izin ve dönem durumunu ayrıca kontrol eder.
import { zodResolver } from "@hookform/resolvers/zod";
import { Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";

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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { StatusMessage } from "@/components/ui/status-message";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";
import { getPeriodStatusMeta } from "@/lib/status-labels";

import type { AddParticipantData } from "./manage-scope";
import type { PeriodScopePageData, ScopeCandidate, ScopeMemberRow } from "./load-period-scope";
import { PERIOD_SCOPE_MESSAGES, PERIOD_SCOPE_TEXTS, REMOVE_REASON_MAX_LENGTH } from "./rules";
import {
  type AddParticipantInput,
  addParticipantSchema,
  type RemoveParticipantData,
  type RemoveParticipantInput,
  removeParticipantSchema,
} from "./schemas";

type AddAction = (input: unknown) => Promise<ActionResult<AddParticipantData>>;
type RemoveAction = (input: unknown) => Promise<ActionResult<{ periodId: string; participantId: string }>>;

type Feedback = { type: "success" | "error"; message: string };

type PeriodScopeViewProps = {
  data: PeriodScopePageData;
  onAdd: AddAction;
  onRemove: RemoveAction;
};

const dateTimeFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Istanbul",
});

function formatDateTime(value: string): string {
  return dateTimeFormat.format(new Date(value));
}

// Küçük buton görünür boyunu korur, tıklanabilir alan 44px olur (design-rules §5, Dokunma hedefi).
const SMALL_TOUCH_TARGET = "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2";

/** Türkçe karakterleri (İ/I, ı/i) birbirine karıştırmadan küçük harfe çevirir. */
function normalize(value: string): string {
  return value.toLocaleLowerCase("tr-TR");
}

export function PeriodScopeView({ data, onAdd, onRemove }: PeriodScopeViewProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ScopeMemberRow | null>(null);

  const { availability } = data;
  const statusMeta = getPeriodStatusMeta(data.period.displayStatus);
  const canRemove = availability.kind === "editable" && data.canRemove;
  const canAdd = availability.kind === "editable" && data.canAdd;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1>{data.period.title} · Dönem Kapsamı</h1>
          <Badge variant={statusMeta.variant} className={statusMeta.className}>
            {statusMeta.label}
          </Badge>
        </div>
        <p className="max-w-[65ch] text-[var(--text-secondary)]">
          Dönem kapsamı, bu dönemde değerlendirilen katılımcıların listesidir. Katılımcıyı kapsamdan çıkarmak kaydını silmez.
        </p>
      </div>

      {availability.kind !== "editable" && (
        <StatusMessage variant={availability.kind === "unsupported" ? "info" : "warning"} appearance="box">
          {availability.reason}
        </StatusMessage>
      )}

      {feedback && (
        <StatusMessage variant={feedback.type === "error" ? "error" : "success"} className="text-base">
          {feedback.message}
        </StatusMessage>
      )}

      {availability.kind !== "unsupported" && (
        <section aria-labelledby="scope-members" className="flex flex-col gap-3">
          <h2 id="scope-members">Kapsamdaki katılımcılar ({data.members.length})</h2>
          {data.members.length === 0 ? (
            <EmptyState
              icon={<Users />}
              titleAs="h3"
              title="Kapsamda katılımcı yok"
              description={
                availability.kind === "editable"
                  ? "Aşağıdan katılımcı ekleyebilirsin."
                  : "Bu dönemin kapsamında henüz katılımcı yok."
              }
            />
          ) : (
            <Table>
              <TableCaption className="sr-only">Dönem kapsamındaki katılımcılar</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Ad soyad</TableHead>
                  <TableHead scope="col">Ekip</TableHead>
                  <TableHead scope="col">Eklenme tarihi</TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">İşlem</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.members.map((member) => (
                  <TableRow key={member.participantId}>
                    <TableCell className="font-medium">{member.fullName}</TableCell>
                    <TableCell>{member.teamName}</TableCell>
                    <TableCell>
                      <time dateTime={member.addedAt}>{formatDateTime(member.addedAt)}</time>
                    </TableCell>
                    <TableCell className="text-right">
                      {canRemove && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={SMALL_TOUCH_TARGET}
                          aria-label={`${member.fullName} katılımcısını kapsamdan çıkar`}
                          onClick={() => {
                            setFeedback(null);
                            setRemoveTarget(member);
                          }}
                        >
                          Çıkar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      )}

      {canAdd && (
        <AddParticipantSection
          periodId={data.period.id}
          candidates={data.candidates}
          onAdd={onAdd}
          onDone={setFeedback}
        />
      )}

      <RemoveDialog
        periodId={data.period.id}
        member={removeTarget}
        onClose={() => setRemoveTarget(null)}
        onRemove={onRemove}
        onDone={setFeedback}
      />
    </div>
  );
}

function AddParticipantSection({
  periodId,
  candidates,
  onAdd,
  onDone,
}: {
  periodId: string;
  candidates: ScopeCandidate[];
  onAdd: AddAction;
  onDone: (feedback: Feedback) => void;
}) {
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const {
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AddParticipantInput>({
    resolver: zodResolver(addParticipantSchema),
    defaultValues: { periodId, participantId: "" },
  });

  const selectedId = useWatch({ control, name: "participantId" });
  const selected = candidates.find((candidate) => candidate.participantId === selectedId) ?? null;

  const visible = useMemo(() => {
    const term = normalize(search.trim());
    if (!term) return candidates;
    return candidates.filter((candidate) => normalize(`${candidate.fullName} ${candidate.teamName}`).includes(term));
  }, [candidates, search]);

  async function onSubmit(values: AddParticipantInput) {
    setError(null);
    try {
      const result = await onAdd(values);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onDone({
        type: "success",
        message: `${result.data.readded ? PERIOD_SCOPE_MESSAGES.readded : PERIOD_SCOPE_MESSAGES.added}${
          selected ? ` (${selected.fullName})` : ""
        }`,
      });
      setSearch("");
      reset({ periodId, participantId: "" });
    } catch {
      setError(PERIOD_SCOPE_MESSAGES.addFailed);
    }
  }

  const searchId = "scope-candidate-search";
  const listId = "scope-candidate-list";
  const errorId = "scope-candidate-error";

  return (
    <section aria-labelledby="scope-add" className="flex max-w-2xl flex-col gap-3">
      <h2 id="scope-add">Katılımcı ekle</h2>
      <StatusMessage variant="info">{PERIOD_SCOPE_TEXTS.readdNote}</StatusMessage>

      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor={searchId}>Katılımcı ara</FieldLabel>
          <Input
            id={searchId}
            type="search"
            autoComplete="off"
            placeholder="Ad, soyad ya da ekip"
            value={search}
            disabled={isSubmitting}
            onChange={(event) => setSearch(event.target.value)}
            aria-controls={listId}
          />
          <FieldDescription aria-live="polite">
            {visible.length} kişi listeleniyor{search.trim() ? " (arama sonucu)" : ""}.
          </FieldDescription>
        </Field>

        {visible.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            {candidates.length === 0
              ? "Eklenebilecek başka katılımcı yok."
              : "Aramaya uyan katılımcı yok. Aramayı değiştir."}
          </p>
        ) : (
          <RadioGroup
            id={listId}
            aria-label="Eklenecek katılımcı"
            aria-describedby={errors.participantId ? errorId : undefined}
            aria-invalid={errors.participantId ? true : undefined}
            disabled={isSubmitting}
            value={selectedId || null}
            onValueChange={(next: string) => setValue("participantId", next, { shouldValidate: true })}
            className="max-h-72 gap-0 overflow-y-auto rounded-[var(--radius-card)] bg-[var(--bg-card)] p-2"
          >
            {visible.map((candidate) => (
              <Label key={candidate.participantId} className="min-h-11 cursor-pointer px-2 font-normal">
                <RadioGroupItem value={candidate.participantId} disabled={isSubmitting} />
                <span className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{candidate.fullName}</span>
                  <span className="text-sm text-[var(--text-secondary)]">{candidate.teamName}</span>
                  {candidate.previouslyRemoved && <Badge variant="warning">Daha önce çıkarıldı</Badge>}
                </span>
              </Label>
            ))}
          </RadioGroup>
        )}
        {errors.participantId?.message && <FieldError id={errorId}>{errors.participantId.message}</FieldError>}
        {error && <FieldError>{error}</FieldError>}

        <div className="flex justify-end">
          <Button type="submit" disabled={isSubmitting || candidates.length === 0}>
            {isSubmitting ? "Ekleniyor…" : "Kapsama ekle"}
          </Button>
        </div>
      </form>
    </section>
  );
}

function RemoveDialog({
  periodId,
  member,
  onClose,
  onRemove,
  onDone,
}: {
  periodId: string;
  member: ScopeMemberRow | null;
  onClose: () => void;
  onRemove: RemoveAction;
  onDone: (feedback: Feedback) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RemoveParticipantInput, unknown, RemoveParticipantData>({
    resolver: zodResolver(removeParticipantSchema),
    values: { periodId, participantId: member?.participantId ?? "", reason: "" },
  });

  function close() {
    setError(null);
    reset();
    onClose();
  }

  async function onSubmit(values: RemoveParticipantData) {
    if (!member) return;
    setError(null);
    try {
      const result = await onRemove(values);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onDone({ type: "success", message: `${PERIOD_SCOPE_MESSAGES.removed} (${member.fullName})` });
      close();
    } catch {
      setError(PERIOD_SCOPE_MESSAGES.removeFailed);
    }
  }

  const reasonId = "scope-remove-reason";

  return (
    <AlertDialog
      open={member !== null}
      onOpenChange={(open) => {
        if (!open && !isSubmitting) close();
      }}
    >
      <AlertDialogContent>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
          <AlertDialogHeader>
            <AlertDialogTitle>Katılımcı kapsamdan çıkarılsın mı?</AlertDialogTitle>
            <AlertDialogDescription>
              {member?.fullName} bu dönemin kapsam listesinden çıkarılacak. {PERIOD_SCOPE_TEXTS.removeNote}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <Field>
            <FieldLabel htmlFor={reasonId}>Gerekçe (isteğe bağlı)</FieldLabel>
            <Textarea
              id={reasonId}
              maxLength={REMOVE_REASON_MAX_LENGTH}
              disabled={isSubmitting}
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={errors.reason ? `${reasonId}-error` : `${reasonId}-help`}
              {...register("reason")}
            />
            {errors.reason?.message ? (
              <FieldError id={`${reasonId}-error`}>{errors.reason.message}</FieldError>
            ) : (
              <FieldDescription id={`${reasonId}-help`}>Gerekçe işlem kaydına yazılır.</FieldDescription>
            )}
          </Field>

          {error && <FieldError>{error}</FieldError>}

          <AlertDialogFooter>
            <AlertDialogCancel variant="ghost" disabled={isSubmitting}>
              Vazgeç
            </AlertDialogCancel>
            <AlertDialogAction type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Çıkarılıyor…" : "Kapsamdan çıkar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
