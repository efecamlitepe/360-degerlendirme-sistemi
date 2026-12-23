"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";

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

import { createPeriodAction, updatePeriodAction } from "./actions";
import { defaultPeriodEndsAt } from "./date-time";
import { selectClassName } from "./form-styles";
import type {
  SelectOption,
  SprintOption,
  TeamSelectOption,
} from "./load-period-form-options";
import { Field, FormFeedbackMessage } from "./period-form-fields";
import {
  createdPeriodFeedback,
  EMPTY_PERIOD_FORM_VALUES,
  type FormFeedback,
  PERIOD_SOURCE_HINTS,
  periodErrorFeedback,
  serverFieldErrors,
} from "./period-form-result";
import { PERIOD_LIST_PATH } from "./period-list-filters";
import {
  EDIT_MESSAGES,
  formatSmallTeamPeerWarning,
  MESSAGES,
} from "./period-messages";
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
  type PeriodFormValues,
} from "./schemas";

type PeriodFormSprintOption = SelectOption & Partial<Pick<SprintOption, "endsOn">>;

type PeriodFormProps = {
  sprints: PeriodFormSprintOption[];
  teams: TeamSelectOption[];
  /** Given: edit this draft period (US 1.1.3). Left out: create a new one. */
  period?: { id: string; values: PeriodFormValues; activeAssignmentCount?: number };
};

export function PeriodForm({ sprints, teams, period }: PeriodFormProps) {
  const isEdit = period !== undefined;
  const [feedback, setFeedback] = useState<FormFeedback | null>(null);
  const [endsAtManuallyEdited, setEndsAtManuallyEdited] = useState(false);
  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    trigger,
    formState: { errors, isValid, isSubmitting, touchedFields },
  } = useForm<PeriodFormInput, unknown, PeriodFormValues>({
    resolver: zodResolver(periodFormSchema),
    // Show a field's error after the user leaves it (US 1.1.5 AC1).
    mode: "onTouched",
    defaultValues: period?.values ?? EMPTY_PERIOD_FORM_VALUES,
  });
  const source = useWatch({ control, name: "source" }) ?? "system";
  // US 2.2.1: a peer import period has a title instead of sprint and team.
  const isPeerImport = source === "peer_import";
  // Relations and peers are chosen only when the app opens the assignments.
  const isSystem = source === "system";
  const selectedTeamId = useWatch({ control, name: "teamId" });
  const watchedRelationGroups = useWatch({ control, name: "relationGroups" });
  const selectedRelationGroups = Array.isArray(watchedRelationGroups)
    ? watchedRelationGroups
    : [];
  const peerSelected = selectedRelationGroups.includes("peer");
  const selectedTeam = teams.find((team) => team.id === selectedTeamId);
  const watchedPeerCount = useWatch({ control, name: "peerCount" });
  const typedPeerCount = parsePeerCountText(watchedPeerCount ?? "");
  const showSmallTeamWarning =
    isSystem &&
    needsSmallTeamPeerWarning(selectedTeam?.memberCount, peerSelected, typedPeerCount);
  const relationGroupsError =
    errors.relationGroups?.message ?? errors.relationGroups?.root?.message;

  // Edit mode: check the loaded values once, so a draft whose end date has
  // passed or whose sprint/team is empty shows why it cannot be saved yet,
  // instead of a silently disabled button. Create mode starts empty and keeps
  // showing errors only after a field is left.
  useEffect(() => {
    if (isEdit) void trigger();
  }, [isEdit, trigger]);

  async function onSubmit(values: PeriodFormValues) {
    setFeedback(null);

    try {
      const result = isEdit
        ? await updatePeriodAction(period.id, values)
        : await createPeriodAction(values);

      if (result.ok && isEdit) {
        // The saved values stay in the form. Same next steps as after
        // creating: the period's questions (US 1.2.1), then the list.
        setFeedback({
          type: "success",
          message: EDIT_MESSAGES.updated,
          links: [
            { href: `/donemler/${period.id}/sorular`, label: "Soruları gör" },
            { href: PERIOD_LIST_PATH, label: "Dönemleri gör" },
          ],
        });
        return;
      }

      if (result.ok) {
        setEndsAtManuallyEdited(false);
        reset();
        setFeedback(createdPeriodFeedback(values.source, result.data.id));
        return;
      }

      const fieldErrors = serverFieldErrors(
        "fieldErrors" in result ? result.fieldErrors : undefined,
      );
      if (fieldErrors.length > 0) {
        fieldErrors.forEach(({ field, message }, index) => {
          setError(field, { type: "server", message }, { shouldFocus: index === 0 });
        });
        return;
      }

      setFeedback(periodErrorFeedback(result, values, { isEdit }));
    } catch {
      setFeedback({
        type: "error",
        message: isEdit
          ? EDIT_MESSAGES.unexpected
          : MESSAGES.unexpected,
      });
    }
  }

  return (
    <Card className="mx-auto w-full max-w-4xl">
      <CardHeader>
        <CardTitle as="h1">{isEdit ? "Dönemi Düzenle" : "Yeni Değerlendirme Dönemi"}</CardTitle>
        <CardDescription>
          {isEdit
            ? isSystem
              ? "Taslak dönemin sprint, ekip, atama ayarları ve tarih aralığını değiştirebilirsin."
              : `${PERIOD_SOURCE_LABELS[source]} döneminin sprint, ekip ve tarih aralığını değiştirebilirsin.`
            : "Dönem kaynağını, sprint ve ekibi (ya da aktarım döneminin adını), atama ayarlarını ve tarih aralığını seç. Dönem Taslak olarak oluşur."}
        </CardDescription>
      </CardHeader>
      <form
        noValidate
        onSubmit={handleSubmit(onSubmit, () => setFeedback(null))}
      >
        <CardContent className="flex flex-col gap-4">
          {/* The source is chosen only when creating; it does not change afterwards. */}
          {!isEdit && (
            <Field id="source" label="Dönem kaynağı" error={errors.source}>
              <select
                id="source"
                className={selectClassName}
                aria-required="true"
                aria-invalid={errors.source ? true : undefined}
                aria-describedby={errors.source ? "source-error" : "source-hint"}
                {...register("source", {
                  // Fields of the other source are hidden; re-check so their old errors go away.
                  onChange: () => void trigger(),
                })}
              >
                {PERIOD_FORM_SOURCES.map((source) => (
                  <option key={source} value={source}>
                    {PERIOD_SOURCE_LABELS[source]}
                  </option>
                ))}
              </select>
              {!errors.source && (
                <p id="source-hint" className="text-sm text-muted-foreground">
                  {PERIOD_SOURCE_HINTS[source]}
                </p>
              )}
            </Field>
          )}

          {isPeerImport && (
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
          )}

          {!isPeerImport && (
          <Field id="sprintId" label="Sprint" error={errors.sprintId}>
            <select
              id="sprintId"
              className={selectClassName}
              aria-required="true"
              aria-invalid={errors.sprintId ? true : undefined}
              aria-describedby={errors.sprintId ? "sprintId-error" : undefined}
              {...register("sprintId", {
                onChange: (event) => {
                  if (isEdit || endsAtManuallyEdited) return;
                  const sprintId = event.target.value;
                  const selected = sprints.find((s) => s.id === sprintId);
                  const nextEndsAt = defaultPeriodEndsAt(selected?.endsOn) ?? "";
                  setValue("endsAt", nextEndsAt, {
                    shouldValidate: nextEndsAt !== "" || Boolean(touchedFields.endsAt),
                  });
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
          </Field>
          )}

          {!isPeerImport && (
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
          )}

          {isSystem && isEdit && (period.activeAssignmentCount ?? 0) > 0 && (
            <StatusMessage variant="warning" appearance="box">
              {EDIT_MESSAGES.existingAssignmentsWarning}
            </StatusMessage>
          )}

          {isSystem && (
            <fieldset
              className="flex flex-col gap-1.5"
              aria-describedby={
                relationGroupsError ? "relationGroups-error" : undefined
              }
            >
              <legend className="mb-1 text-sm font-medium">
                Değerlendirme ilişkileri
              </legend>
              <div className="flex flex-col gap-2">
                {PERIOD_RELATION_GROUPS.map((group) => (
                  <label
                    key={group}
                    className="flex items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      value={group}
                      {...register("relationGroups", {
                        onChange: () => {
                          void trigger(["relationGroups", "peerCount"]);
                        },
                      })}
                    />
                    {PERIOD_RELATION_GROUP_LABELS[group]}
                  </label>
                ))}
              </div>
              {relationGroupsError && (
                <StatusMessage variant="error" id="relationGroups-error">
                  {relationGroupsError}
                </StatusMessage>
              )}
            </fieldset>
          )}

          {isSystem && (
            <Field id="peerCount" label="Akran sayısı" error={errors.peerCount}>
              <Input
                id="peerCount"
                type="number"
                min={MIN_PEER_COUNT}
                max={MAX_PEER_COUNT}
                step={1}
                disabled={!peerSelected}
                aria-invalid={errors.peerCount ? true : undefined}
                aria-describedby={
                  errors.peerCount ? "peerCount-error" : "peerCount-hint"
                }
                {...register("peerCount")}
              />
              {!errors.peerCount && (
                <p id="peerCount-hint" className="text-xs text-muted-foreground">
                  5 veya daha az kişilik ekipte herkes herkesi değerlendirir.
                </p>
              )}
            </Field>
          )}

          {showSmallTeamWarning && selectedTeam?.memberCount !== undefined && (
            <StatusMessage variant="warning" appearance="box">
              {formatSmallTeamPeerWarning(selectedTeam.memberCount, typedPeerCount ?? 0)}
            </StatusMessage>
          )}

          <Field
            id="startsAt"
            label="Başlangıç (Türkiye saati)"
            error={errors.startsAt}
          >
            <Input
              id="startsAt"
              type="datetime-local"
              aria-required="true"
              aria-invalid={errors.startsAt ? true : undefined}
              aria-describedby={errors.startsAt ? "startsAt-error" : undefined}
              {...register("startsAt", {
                // The end date rule depends on the start. Re-check the end only
                // after the user has left it once, so an untouched end field
                // shows no error yet (errors appear on leaving a field).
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
                onChange: () => {
                  setEndsAtManuallyEdited(true);
                },
              })}
            />
          </Field>
        </CardContent>
        <CardFooter className="mt-4 flex flex-col items-start gap-3">
          {/* Disabled until every field is valid (US 1.1.5 AC1). */}
          {/* loading keeps the button width and sets aria-busy (Design Rules, section 5). */}
          <Button
            type="submit"
            disabled={!isValid}
            loading={isSubmitting}
            loadingText="Kaydediliyor…"
          >
            {isEdit ? "Değişiklikleri kaydet" : "Oluştur"}
          </Button>
          <FormFeedbackMessage feedback={feedback} />
        </CardFooter>
      </form>
    </Card>
  );
}
