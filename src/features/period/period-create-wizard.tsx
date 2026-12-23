"use client";

// "Create a period" as a step-by-step wizard (prototype: Değerlendirme oluştur).
// Same form values, schema and Server Action as the single-page PeriodForm
// (period-form.tsx, still used for editing); only the screen is split into steps.
// The wizard's state lives in this one component; the step is not in the URL.

import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch, type FieldErrors } from "react-hook-form";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
import { Stepper } from "@/components/ui-kit/stepper";

import { createPeriodAction } from "./actions";
import { defaultPeriodEndsAt, formatIstanbulDateTime } from "./date-time";
import { selectClassName } from "./form-styles";
import type { SprintOption, TeamSelectOption } from "./load-period-form-options";
import {
  ASSIGNMENTS_INFO,
  firstWizardStepWithError,
  FORMS_INFO,
  LAST_WIZARD_STEP_INDEX,
  periodTypeLabels,
  relationGroupDetail,
  WIZARD_STEP_LABELS,
  WIZARD_STEPS,
  wizardReviewRows,
  wizardStepFields,
  type WizardStepId,
} from "./period-create-wizard-steps";
import { Field, FormFeedbackMessage } from "./period-form-fields";
import {
  createdPeriodFeedback,
  EMPTY_PERIOD_FORM_VALUES,
  type FormFeedback,
  PERIOD_SOURCE_HINTS,
  periodErrorFeedback,
  serverFieldErrors,
} from "./period-form-result";
import { formatSmallTeamPeerWarning, MESSAGES } from "./period-messages";
import {
  MAX_PEER_COUNT,
  MIN_PEER_COUNT,
  needsSmallTeamPeerWarning,
  parsePeerCountText,
  PERIOD_FORM_SOURCES,
  PERIOD_RELATION_GROUP_LABELS,
  PERIOD_RELATION_GROUPS,
  PERIOD_SOURCE_LABELS,
  PERIOD_TITLE_MAX_LENGTH,
  periodFormSchema,
  type PeriodFormInput,
  type PeriodFormSource,
  type PeriodFormValues,
} from "./schemas";

type PeriodCreateWizardProps = {
  sprints: SprintOption[];
  teams: TeamSelectOption[];
  /** Step shown first. Defaults to the first step; set by render tests. */
  initialStep?: WizardStepId;
  /** Source preselected on the first step (`?kaynak=`, 026 EK 4); default "system". */
  initialSource?: PeriodFormSource;
};

export function PeriodCreateWizard({
  sprints,
  teams,
  initialStep = "sprint",
  initialSource,
}: PeriodCreateWizardProps) {
  const [stepIndex, setStepIndex] = useState(() =>
    Math.max(
      WIZARD_STEPS.findIndex((wizardStep) => wizardStep.id === initialStep),
      0,
    ),
  );
  const [feedback, setFeedback] = useState<FormFeedback | null>(null);
  const [endsAtManuallyEdited, setEndsAtManuallyEdited] = useState(false);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const hasMovedRef = useRef(false);
  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    clearErrors,
    trigger,
    formState: { errors, isSubmitting, touchedFields },
  } = useForm<PeriodFormInput, unknown, PeriodFormValues>({
    resolver: zodResolver(periodFormSchema),
    mode: "onTouched",
    // reset() after a save goes back to these, so the preselected source stays.
    defaultValues: initialSource ? { ...EMPTY_PERIOD_FORM_VALUES, source: initialSource } : EMPTY_PERIOD_FORM_VALUES,
  });

  const watched = useWatch({ control });
  const source = watched.source ?? "system";
  const isPeerImport = source === "peer_import";
  const isSystem = source === "system";
  const relationGroups = Array.isArray(watched.relationGroups)
    ? watched.relationGroups
    : [];
  const peerSelected = relationGroups.includes("peer");
  const selectedSprint = sprints.find((sprint) => sprint.id === watched.sprintId);
  const selectedTeam = teams.find((team) => team.id === watched.teamId);
  const typedPeerCount = parsePeerCountText(watched.peerCount ?? "");
  const showSmallTeamWarning =
    isSystem && needsSmallTeamPeerWarning(selectedTeam?.memberCount, peerSelected, typedPeerCount);
  const relationGroupsError =
    errors.relationGroups?.message ?? errors.relationGroups?.root?.message;

  const step = WIZARD_STEPS[stepIndex];
  const isLastStep = stepIndex === LAST_WIZARD_STEP_INDEX;

  // After moving to another step, put keyboard and screen reader focus on its
  // heading, so the new content is read from the top. Not on the first render.
  useEffect(() => {
    if (!hasMovedRef.current) return;
    stepHeadingRef.current?.focus();
  }, [stepIndex]);

  function goToStep(index: number) {
    hasMovedRef.current = true;
    setStepIndex(index);
  }

  async function goNext() {
    const fields = wizardStepFields(step.id, source);
    // Same schema as saving; only this step's fields show their errors.
    const valid = fields.length === 0 || (await trigger(fields, { shouldFocus: true }));
    if (valid) goToStep(Math.min(stepIndex + 1, LAST_WIZARD_STEP_INDEX));
  }

  function goBack() {
    goToStep(Math.max(stepIndex - 1, 0));
  }

  async function onSubmit(values: PeriodFormValues) {
    setFeedback(null);
    try {
      const result = await createPeriodAction(values);

      if (result.ok) {
        setEndsAtManuallyEdited(false);
        reset();
        goToStep(0);
        setFeedback(createdPeriodFeedback(values.source, result.data.id));
        return;
      }

      const fieldErrors = serverFieldErrors(
        "fieldErrors" in result ? result.fieldErrors : undefined,
      );
      if (fieldErrors.length > 0) {
        for (const { field, message } of fieldErrors) {
          setError(field, { type: "server", message });
        }
        // Back to the first step that shows a rejected field.
        const target = firstWizardStepWithError(
          fieldErrors.map(({ field }) => field),
          values.source,
        );
        if (target !== null) goToStep(target);
        return;
      }

      setFeedback(periodErrorFeedback(result, values, { isEdit: false }));
    } catch {
      setFeedback({ type: "error", message: MESSAGES.unexpected });
    }
  }

  // A field of an earlier step can still be wrong here (e.g. the end date
  // passed while the review step was open): go back to that step.
  function onInvalid(formErrors: FieldErrors<PeriodFormInput>) {
    setFeedback(null);
    const target = firstWizardStepWithError(Object.keys(formErrors), source);
    if (target !== null) goToStep(target);
  }

  const reviewValues: PeriodFormValues = {
    ...EMPTY_PERIOD_FORM_VALUES,
    ...watched,
    source,
    relationGroups,
  } as PeriodFormValues;

  return (
    <Card className="mx-auto w-full max-w-4xl">
      <CardHeader>
        <CardTitle as="h1">Değerlendirme Oluştur</CardTitle>
        <CardDescription>
          Dönemi adım adım kur. Kontrol adımında özeti görüp dönemi taslak olarak
          oluşturursun.
        </CardDescription>
      </CardHeader>
      <form
        noValidate
        onSubmit={(event) => {
          // Enter in a field before the last step moves on instead of saving.
          if (!isLastStep) {
            event.preventDefault();
            void goNext();
            return;
          }
          void handleSubmit(onSubmit, onInvalid)(event);
        }}
      >
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Stepper steps={WIZARD_STEP_LABELS} currentStep={stepIndex + 1} />
            <p className="text-sm text-muted-foreground">
              Adım {stepIndex + 1} / {WIZARD_STEPS.length}: {step.label}
            </p>
          </div>

          {feedback?.type === "success" && <FormFeedbackMessage feedback={feedback} />}

          <section aria-labelledby="wizard-step-heading" className="flex flex-col gap-4">
            <h2
              id="wizard-step-heading"
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-lg font-semibold outline-none"
            >
              {step.label}
            </h2>

            {step.id === "sprint" && (
              <>
                <Field id="source" label="Dönem kaynağı" error={errors.source}>
                  <select
                    id="source"
                    className={selectClassName}
                    aria-required="true"
                    aria-invalid={errors.source ? true : undefined}
                    aria-describedby={errors.source ? "source-error" : "source-hint"}
                    {...register("source", {
                      // Fields of the other source are not shown; drop their old errors.
                      onChange: () =>
                        clearErrors(["title", "sprintId", "teamId", "relationGroups", "peerCount"]),
                    })}
                  >
                    {PERIOD_FORM_SOURCES.map((option) => (
                      <option key={option} value={option}>
                        {PERIOD_SOURCE_LABELS[option]}
                      </option>
                    ))}
                  </select>
                  {!errors.source && (
                    <p id="source-hint" className="text-sm text-muted-foreground">
                      {PERIOD_SOURCE_HINTS[source]}
                    </p>
                  )}
                </Field>

                {isPeerImport ? (
                  <p className="text-sm text-muted-foreground">
                    Aktarım döneminin sprinti ve ekibi yoktur; dönem adını Takvim adımında
                    girersin.
                  </p>
                ) : (
                  <>
                    <Field id="sprintId" label="Sprint" error={errors.sprintId}>
                      <select
                        id="sprintId"
                        className={selectClassName}
                        aria-required="true"
                        aria-invalid={errors.sprintId ? true : undefined}
                        aria-describedby={
                          errors.sprintId ? "sprintId-error" : selectedSprint ? "sprintId-hint" : undefined
                        }
                        {...register("sprintId", {
                          onChange: (event) => {
                            // Same default as the single-page form: sprint end + 3 days.
                            if (endsAtManuallyEdited) return;
                            const selected = sprints.find((s) => s.id === event.target.value);
                            setValue("endsAt", defaultPeriodEndsAt(selected?.endsOn) ?? "");
                          },
                        })}
                      >
                        <option value="">Sprint seç</option>
                        {sprints.map((sprint) => (
                          <option key={sprint.id} value={sprint.id}>
                            {sprint.name}
                          </option>
                        ))}
                      </select>
                      {!errors.sprintId && selectedSprint && (
                        <p id="sprintId-hint" className="text-sm text-muted-foreground">
                          {selectedSprint.endsOn
                            ? `Sprint bitişi: ${formatSprintEnd(selectedSprint.endsOn)}`
                            : "Sprintin bitiş tarihi yok."}
                        </p>
                      )}
                    </Field>

                    <Field id="teamId" label="Ekip" error={errors.teamId}>
                      <select
                        id="teamId"
                        className={selectClassName}
                        aria-required="true"
                        aria-invalid={errors.teamId ? true : undefined}
                        aria-describedby={errors.teamId ? "teamId-error" : undefined}
                        {...register("teamId")}
                      >
                        <option value="">Ekip seç</option>
                        {teams.map((team) => (
                          <option key={team.id} value={team.id}>
                            {team.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </>
                )}
              </>
            )}

            {step.id === "types" &&
              (isSystem ? (
                <fieldset
                  className="flex flex-col gap-1.5"
                  aria-describedby={relationGroupsError ? "relationGroups-error" : undefined}
                >
                  <legend className="mb-1 text-sm font-medium">
                    Bu dönemde olacak değerlendirme türleri
                  </legend>
                  <div className="flex flex-col">
                    {PERIOD_RELATION_GROUPS.map((group) => (
                      <label key={group} className="flex min-h-11 items-center gap-2 text-base">
                        <input
                          type="checkbox"
                          value={group}
                          {...register("relationGroups", {
                            onChange: () => {
                              void trigger(["relationGroups", "peerCount"]);
                            },
                          })}
                        />
                        <span>
                          {PERIOD_RELATION_GROUP_LABELS[group]}
                          <span className="text-sm text-muted-foreground">
                            {" "}
                            ({relationGroupDetail(group)})
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {relationGroupsError && (
                    <StatusMessage variant="error" id="relationGroups-error">
                      {relationGroupsError}
                    </StatusMessage>
                  )}
                </fieldset>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">
                    {PERIOD_SOURCE_LABELS[source]} döneminde tür seçilmez; cevaplar dosyadan
                    aktarılır.
                  </p>
                  <ul className="list-disc pl-5 text-base">
                    {periodTypeLabels(source, []).map((label) => (
                      <li key={label}>{label}</li>
                    ))}
                  </ul>
                </div>
              ))}

            {step.id === "assignments" &&
              (isSystem ? (
                <>
                  <Field id="peerCount" label="Akran sayısı" error={errors.peerCount}>
                    <Input
                      id="peerCount"
                      type="number"
                      min={MIN_PEER_COUNT}
                      max={MAX_PEER_COUNT}
                      step={1}
                      disabled={!peerSelected}
                      aria-invalid={errors.peerCount ? true : undefined}
                      aria-describedby={errors.peerCount ? "peerCount-error" : "peerCount-hint"}
                      {...register("peerCount")}
                    />
                    {!errors.peerCount && (
                      <p id="peerCount-hint" className="text-xs text-muted-foreground">
                        {peerSelected
                          ? "5 veya daha az kişilik ekipte herkes herkesi değerlendirir."
                          : "Türler adımında Akran seçilmedi; akran sayısı kullanılmaz."}
                      </p>
                    )}
                  </Field>
                  {showSmallTeamWarning && selectedTeam?.memberCount !== undefined && (
                    <StatusMessage variant="warning" appearance="box">
                      {formatSmallTeamPeerWarning(selectedTeam.memberCount, typedPeerCount ?? 0)}
                    </StatusMessage>
                  )}
                  <StatusMessage variant="info" appearance="box">
                    {ASSIGNMENTS_INFO}
                  </StatusMessage>
                </>
              ) : (
                <StatusMessage variant="info" appearance="box">
                  {PERIOD_SOURCE_LABELS[source]} döneminin değerlendirme görevleri aktarımla
                  açılır; burada ayar yoktur.
                </StatusMessage>
              ))}

            {step.id === "forms" && (
              <StatusMessage variant="info" appearance="box">
                {FORMS_INFO}
              </StatusMessage>
            )}

            {step.id === "schedule" && (
              <>
                <Field id="startsAt" label="Başlangıç (Türkiye saati)" error={errors.startsAt}>
                  <Input
                    id="startsAt"
                    type="datetime-local"
                    aria-required="true"
                    aria-invalid={errors.startsAt ? true : undefined}
                    aria-describedby={errors.startsAt ? "startsAt-error" : undefined}
                    {...register("startsAt", {
                      // The end rule depends on the start; re-check the end once it was left.
                      onChange: () => {
                        if (touchedFields.endsAt) void trigger("endsAt");
                      },
                    })}
                  />
                </Field>

                <Field id="endsAt" label="Bitiş (Türkiye saati)" error={errors.endsAt}>
                  <Input
                    id="endsAt"
                    type="datetime-local"
                    aria-required="true"
                    aria-invalid={errors.endsAt ? true : undefined}
                    aria-describedby={errors.endsAt ? "endsAt-error" : undefined}
                    {...register("endsAt", {
                      onChange: () => setEndsAtManuallyEdited(true),
                    })}
                  />
                </Field>

                {isPeerImport ? (
                  <Field id="title" label="Dönem adı" error={errors.title}>
                    <Input
                      id="title"
                      maxLength={PERIOD_TITLE_MAX_LENGTH}
                      aria-required="true"
                      aria-invalid={errors.title ? true : undefined}
                      aria-describedby={errors.title ? "title-error" : undefined}
                      {...register("title")}
                    />
                  </Field>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Dönem adı seçilen sprint ve ekipten oluşur.
                  </p>
                )}
              </>
            )}

            {step.id === "review" && (
              <Table>
                <caption className="sr-only">Oluşturulacak dönemin özeti</caption>
                <TableBody>
                  {wizardReviewRows(reviewValues, { sprints, teams }).map((row) => (
                    <TableRow key={row.label}>
                      <TableHead scope="row" className="w-48">
                        {row.label}
                      </TableHead>
                      <TableCell>{row.value}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>
        </CardContent>

        <CardFooter className="mt-4 flex flex-col gap-3">
          <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {stepIndex > 0 && (
              <Button type="button" variant="ghost" onClick={goBack} disabled={isSubmitting}>
                Geri
              </Button>
            )}
            {isLastStep ? (
              <Button type="submit" loading={isSubmitting} loadingText="Oluşturuluyor…">
                Taslak olarak oluştur
              </Button>
            ) : (
              <Button type="button" onClick={() => void goNext()}>
                İleri
              </Button>
            )}
          </div>
          {feedback?.type === "error" && <FormFeedbackMessage feedback={feedback} />}
        </CardFooter>
      </form>
    </Card>
  );
}

/** Sprint end "YYYY-MM-DD" as "DD.MM.YYYY". */
function formatSprintEnd(endsOn: string): string {
  return formatIstanbulDateTime(`${endsOn}T12:00:00+03:00`).slice(0, 10);
}
