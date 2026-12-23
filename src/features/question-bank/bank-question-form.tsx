"use client";

// Form for one bank question: editing (US 1.2.4 AC4) or adding a new one
// ("+ Yeni soru"). Both use the same schema; only the Server Action differs.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, X } from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { BackLink } from "@/components/ui-kit/back-link";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import { Textarea } from "@/components/ui/textarea";

import { createBankQuestionAction, updateBankQuestionAction } from "./actions";
import type { BankCompetency, BankQuestionEdit } from "./question-bank";
import {
  bankQuestionFormSchema,
  CANNOT_EVALUATE_LABEL,
  EDITABLE_QUESTION_TYPES,
  MIN_OPTIONS,
  QUESTION_BANK_PATH,
  QUESTION_TYPE_LABELS,
  RELATION_LABELS,
  RELATIONS,
  type BankQuestionFormInput,
  type BankQuestionInput,
} from "./schemas";
import { selectClassName } from "@/features/period/form-styles";
import { COMMENT_KIND_LABELS, COMMENT_KINDS } from "@/lib/comment-kinds";

const FORM_FIELDS = ["body", "competencyId", "questionType", "relations", "options", "commentKind"] as const;

/** Starting values of a new question: empty, so every field is chosen on purpose. */
const NEW_QUESTION: Omit<BankQuestionEdit["question"], "id"> = {
  body: "",
  competencyId: "",
  questionType: "",
  relations: [],
  optionLabels: [],
  commentKind: "unspecified",
};

type BankQuestionFormProps = {
  /** The question to edit; null for a new question. */
  question: BankQuestionEdit["question"] | null;
  competencies: BankCompetency[];
};

export function BankQuestionForm({ question, competencies }: BankQuestionFormProps) {
  const isNew = question === null;
  const start = question ?? NEW_QUESTION;
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<BankQuestionFormInput, unknown, BankQuestionInput>({
    resolver: zodResolver(bankQuestionFormSchema),
    mode: "onTouched",
    defaultValues: {
      body: start.body,
      competencyId: start.competencyId,
      relations: start.relations,
      questionType: start.questionType as BankQuestionFormInput["questionType"],
      options: startingOptions(start.optionLabels),
      commentKind: start.commentKind ?? "unspecified",
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "options" });
  const questionType = useWatch({ control, name: "questionType" });

  async function onSubmit(values: BankQuestionInput) {
    setFormError(null);
    try {
      const payload = { ...values, options: values.options.map((label) => ({ label })) };
      const result = isNew
        ? await createBankQuestionAction(payload)
        : await updateBankQuestionAction({ id: question.id, ...payload });

      if (result.ok) {
        router.push(QUESTION_BANK_PATH);
        return;
      }

      let hasFieldError = false;
      let hasHiddenFieldError = false;
      for (const field of FORM_FIELDS) {
        const messages = result.fieldErrors?.[field];
        if (messages && messages.length > 0) {
          setError(field, { type: "server", message: messages.join(" ") }, { shouldFocus: !hasFieldError });
          hasFieldError = true;
          if (!isFieldShown(field, values.questionType)) hasHiddenFieldError = true;
        }
      }
      // An error on a field that is not on screen would otherwise go unseen.
      if (!hasFieldError || hasHiddenFieldError) setFormError(result.message);
    } catch {
      setFormError("Soru kaydedilemedi. Lütfen tekrar dene.");
    }
  }

  const optionsError = errors.options?.message ?? errors.options?.root?.message;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <BackLink href={QUESTION_BANK_PATH}>Soru havuzuna dön</BackLink>
        <h1>{isNew ? "Yeni Soru" : "Soruyu Düzenle"}</h1>
        {isNew && (
          <p className="text-sm text-[var(--text-secondary)]">
            Soru havuza eklenir; dönemlere havuzdan eklenebilir.
          </p>
        )}
      </div>

      <Card className="w-full">
        <form noValidate onSubmit={handleSubmit(onSubmit)}>
          <CardContent className="flex flex-col gap-5 pt-6">
          <Field>
            <FieldLabel htmlFor="body">Soru metni</FieldLabel>
            <Textarea
              id="body"
              aria-invalid={errors.body ? true : undefined}
              aria-describedby={errors.body ? "body-error" : undefined}
              {...register("body")}
            />
            <FieldError id="body-error">{errors.body?.message}</FieldError>
          </Field>

          <Field>
            <FieldLabel htmlFor="competencyId">Yetkinlik</FieldLabel>
            <select
              id="competencyId"
              className={selectClassName}
              aria-invalid={errors.competencyId ? true : undefined}
              aria-describedby={errors.competencyId ? "competencyId-error" : undefined}
              {...register("competencyId")}
            >
              <option value="">Yetkinlik seç</option>
              {competencies.map((competency) => (
                <option key={competency.id} value={competency.id}>
                  {competency.isActive ? competency.name : `${competency.name} (kullanılmıyor)`}
                </option>
              ))}
            </select>
            <FieldError id="competencyId-error">{errors.competencyId?.message}</FieldError>
          </Field>

          <Field>
            <FieldLabel htmlFor="questionType">Soru türü</FieldLabel>
            <select
              id="questionType"
              className={selectClassName}
              aria-invalid={errors.questionType ? true : undefined}
              aria-describedby={errors.questionType ? "questionType-error" : undefined}
              {...register("questionType")}
            >
              <option value="">Soru türü seç</option>
              {EDITABLE_QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {QUESTION_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
            <FieldError id="questionType-error">{errors.questionType?.message}</FieldError>
          </Field>

          <fieldset
            className="flex flex-col gap-2"
            aria-describedby={errors.relations ? "relations-error" : undefined}
          >
            <legend className="mb-1 text-sm font-semibold text-[var(--text-primary)]">İlişkiler</legend>
            <FieldDescription>Soru hangi değerlendirmelerde sorulacak? En az birini seç.</FieldDescription>
            <div className="grid gap-2 sm:grid-cols-2">
              {RELATIONS.map((relation) => (
                <label key={relation} className="flex items-center gap-2 text-base">
                  <input
                    type="checkbox"
                    value={relation}
                    className="size-4 accent-[var(--accent-default)]"
                    {...register("relations")}
                  />
                  {RELATION_LABELS[relation]}
                </label>
              ))}
            </div>
            <FieldError id="relations-error">{errors.relations?.message}</FieldError>
          </fieldset>

          {questionType === "open_ended" && (
            <Field>
              <FieldLabel htmlFor="commentKind">Yorum türü</FieldLabel>
              <FieldDescription>
                Yanıtlar sonuçlarda bu türün sekmesinde gösterilir; belirtilmemişler yalnız
                &quot;Tümü&quot;de görünür.
              </FieldDescription>
              <select
                id="commentKind"
                className={selectClassName}
                aria-invalid={errors.commentKind ? true : undefined}
                aria-describedby={errors.commentKind ? "commentKind-error" : undefined}
                {...register("commentKind")}
              >
                {COMMENT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {COMMENT_KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
              <FieldError id="commentKind-error">{errors.commentKind?.message}</FieldError>
            </Field>
          )}

          {questionType === "multiple_choice" && (
            <fieldset className="flex flex-col gap-3">
              <legend className="text-sm font-semibold text-[var(--text-primary)]">
                Seçenekler
              </legend>
              <FieldDescription>
                En az {MIN_OPTIONS} farklı seçenek gir. &quot;{CANNOT_EVALUATE_LABEL}&quot;
                seçeneğini sistem ekler.
              </FieldDescription>

              {fields.map((field, index) => {
                const error = errors.options?.[index]?.label?.message;
                const id = `option-${index}`;
                return (
                  <div key={field.id} className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <label htmlFor={id} className="sr-only">
                        {index + 1}. seçenek
                      </label>
                      <Input
                        id={id}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? `${id}-error` : undefined}
                        {...register(`options.${index}.label`)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${index + 1}. seçeneği kaldır`}
                        onClick={() => remove(index)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                    <FieldError id={`${id}-error`}>{error}</FieldError>
                  </div>
                );
              })}

              <div>
                <Button type="button" variant="ghost" onClick={() => append({ label: "" })}>
                  <Plus aria-hidden="true" />
                  Seçenek ekle
                </Button>
              </div>
              <FieldError>{optionsError}</FieldError>
            </fieldset>
          )}
        </CardContent>

        <CardFooter className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {formError && (
            <StatusMessage variant="error" className="sm:mr-auto">
              {formError}
            </StatusMessage>
          )}
          <Link href={QUESTION_BANK_PATH} className={buttonVariants({ variant: "ghost" })}>
            Vazgeç
          </Link>
          <Button type="submit" loading={isSubmitting} loadingText="Kaydediliyor…">
            {isNew ? "Havuza ekle" : "Kaydet"}
          </Button>
        </CardFooter>
        </form>
      </Card>
    </div>
  );
}

/** Options show only for multiple choice, the comment kind only for open-ended questions. */
export function isFieldShown(field: (typeof FORM_FIELDS)[number], questionType: string): boolean {
  if (field === "options") return questionType === "multiple_choice";
  if (field === "commentKind") return questionType === "open_ended";
  return true;
}

/** A multiple choice question starts with its options; others get two empty rows if switched. */
function startingOptions(labels: string[]): { label: string }[] {
  if (labels.length > 0) return labels.map((label) => ({ label }));
  return Array.from({ length: MIN_OPTIONS }, () => ({ label: "" }));
}
