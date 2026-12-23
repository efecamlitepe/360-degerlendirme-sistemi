"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useFieldArray, useForm, useWatch, type FieldError } from "react-hook-form";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { selectClassName } from "@/features/period/form-styles";

import { addQuestionAction, editQuestionAction } from "./actions";
import type { QuestionView, SelectOption } from "./load-questions";
import { OptionFields } from "./option-fields";
import {
  OPEN_ENDED_MAX_LENGTH,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  questionFormSchema,
  RELATION_LABELS,
  RELATIONS,
  type QuestionFormInput,
  type QuestionInput,
} from "./schemas";

// Same look as <Input>. There is no shadcn Select/Textarea in the project yet,
// so native elements are used to avoid adding a new package (as in period-form).
const controlClassName =
  "w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm";

const SERVER_FIELDS = ["body", "questionType", "competencyId", "relations", "options"] as const;

const EMPTY_FORM: QuestionFormInput = {
  body: "",
  // Nothing selected yet; the schema reports "Soru türü seçilmelidir."
  questionType: "" as QuestionFormInput["questionType"],
  competencyId: "",
  relations: [],
  options: [{ label: "" }, { label: "" }],
};

type Feedback = { type: "success" | "error"; message: string };

type QuestionFormProps = {
  periodId: string;
  competencies: SelectOption[];
  /** Set when editing a saved question (US 1.2.7 AC1); empty for a new one. */
  question?: QuestionView;
  /** Edit mode: called after a successful save or on "Vazgeç". */
  onDone?: () => void;
};

/** Form values for a saved question. Saved options keep their id (score, routing). */
function toFormValues(question: QuestionView, competencies: SelectOption[]): QuestionFormInput {
  const offered = (QUESTION_TYPES as readonly string[]).includes(question.questionType);
  return {
    body: question.body,
    // true_false is not offered in the form, so the type must be picked again.
    questionType: (offered ? question.questionType : "") as QuestionFormInput["questionType"],
    // A competency no longer in use is not in the list; it must be picked again.
    competencyId: competencies.find((item) => item.id === question.competencyId)?.id ?? "",
    relations: question.relations,
    options:
      question.questionType === "multiple_choice"
        ? question.options.map((option) => ({ optionId: option.id, label: option.label }))
        : EMPTY_FORM.options,
  };
}

/**
 * Adds a question to a draft period (US 1.2.1) or, with `question`, edits a
 * saved one (US 1.2.7 AC1). Both use the same rules: the server checks them
 * again (questionFormSchema / editQuestionFormSchema).
 */
export function QuestionForm({ periodId, competencies, question, onDone }: QuestionFormProps) {
  const isEdit = question !== undefined;
  // Element ids must be unique: several forms can be open on the page.
  const idPrefix = isEdit ? `edit-${question.id}` : "new";
  const fieldId = (name: string) => `${idPrefix}-${name}`;
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const {
    control,
    register,
    getValues,
    handleSubmit,
    reset,
    setError,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<QuestionFormInput, unknown, QuestionInput>({
    resolver: zodResolver(questionFormSchema),
    mode: "onTouched",
    defaultValues: isEdit ? toFormValues(question, competencies) : EMPTY_FORM,
  });
  const { fields, append, remove } = useFieldArray({ control, name: "options" });
  const questionType = useWatch({ control, name: "questionType" });

  // The "at least two different" message belongs to the whole list. After the
  // first submit, re-check the list so it clears as soon as the options are fixed.
  const recheckOptions = () => {
    if (isSubmitted) void trigger("options");
  };
  const registerOption = (index: number) =>
    register(`options.${index}.label`, { onChange: recheckOptions });
  const removeOption = (index: number) => {
    remove(index);
    recheckOptions();
  };

  const optionsListError = errors.options?.message ?? errors.options?.root?.message;

  // handleSubmit only runs this once the form is valid. The server checks the
  // same schema again, so it gets the raw form values: the cleaned values
  // (options as plain text) are the schema's output, not its input.
  async function onSubmit() {
    setFeedback(null);
    try {
      const result = isEdit
        ? await editQuestionAction(periodId, question.id, getValues())
        : await addQuestionAction(periodId, getValues());
      if (result.ok) {
        if (isEdit) {
          onDone?.();
          return;
        }
        reset(EMPTY_FORM);
        setFeedback({ type: "success", message: "Soru döneme eklendi." });
        return;
      }

      let focused = false;
      for (const field of SERVER_FIELDS) {
        const messages = result.fieldErrors?.[field];
        if (messages && messages.length > 0) {
          setError(field, { type: "server", message: messages.join(" ") }, { shouldFocus: !focused });
          focused = true;
        }
      }
      if (!focused) setFeedback({ type: "error", message: result.message });
    } catch {
      setFeedback({
        type: "error",
        message: isEdit
          ? "Soru güncellenemedi. Lütfen tekrar dene."
          : "Soru kaydedilemedi. Lütfen tekrar dene.",
      });
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle as={isEdit ? "h3" : "h2"}>{isEdit ? "Soruyu düzenle" : "Soru ekle"}</CardTitle>
        <CardDescription>
          {isEdit
            ? "Ekleme sırasındaki kurallar burada da geçerlidir."
            : "Soru metnini, yetkinliği, türü ve sorulacağı ilişkileri seç."}
        </CardDescription>
      </CardHeader>
      <form noValidate onSubmit={handleSubmit(onSubmit, () => setFeedback(null))}>
        <CardContent className="flex flex-col gap-4">
          {/* AC1 */}
          <Field id={fieldId("body")} label="Soru metni" error={errors.body}>
            <textarea
              id={fieldId("body")}
              rows={3}
              className={`${controlClassName} min-h-16 py-1.5`}
              aria-invalid={errors.body ? true : undefined}
              aria-describedby={errors.body ? `${fieldId("body")}-error` : undefined}
              {...register("body")}
            />
          </Field>

          {/* AC1 */}
          <Field id={fieldId("competencyId")} label="Yetkinlik" error={errors.competencyId}>
            <select
              id={fieldId("competencyId")}
              className={selectClassName}
              aria-invalid={errors.competencyId ? true : undefined}
              aria-describedby={errors.competencyId ? `${fieldId("competencyId")}-error` : undefined}
              {...register("competencyId")}
            >
              <option value="">Yetkinlik seç</option>
              {competencies.map((competency) => (
                <option key={competency.id} value={competency.id}>
                  {competency.name}
                </option>
              ))}
            </select>
          </Field>

          {/* AC1 */}
          <Field id={fieldId("questionType")} label="Soru türü" error={errors.questionType}>
            <select
              id={fieldId("questionType")}
              className={selectClassName}
              aria-invalid={errors.questionType ? true : undefined}
              aria-describedby={errors.questionType ? `${fieldId("questionType")}-error` : undefined}
              {...register("questionType")}
            >
              <option value="">Tür seç</option>
              {QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {QUESTION_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </Field>

          {/* AC4 */}
          {questionType === "multiple_choice" && (
            <OptionFields
              idPrefix={idPrefix}
              fieldIds={fields.map((field) => field.id)}
              register={registerOption}
              optionError={(index) => errors.options?.[index]?.label?.message}
              listError={optionsListError}
              onAdd={() => append({ label: "" }, { shouldFocus: true })}
              onRemove={removeOption}
            />
          )}

          {/* AC3: scale questions also get the system option. */}
          {questionType === "scale" && (
            <p className="text-sm text-muted-foreground">
              Puanlar 1–5 arasıdır. &quot;Değerlendiremiyorum&quot; seçeneği sistem tarafından eklenir.
            </p>
          )}

          {/* AC5: the limit is enforced when the answer is saved. */}
          {questionType === "open_ended" && (
            <p className="text-sm text-muted-foreground">
              Cevaplar {OPEN_ENDED_MAX_LENGTH} karakter veya daha az olabilir.
            </p>
          )}

          {/* AC2 */}
          <fieldset
            className="flex flex-col gap-1.5"
            aria-describedby={errors.relations ? fieldId("relations-error") : undefined}
          >
            <legend className="mb-1.5 text-sm font-medium">Sorulacağı ilişkiler</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {RELATIONS.map((relation) => (
                <label key={relation} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" value={relation} {...register("relations")} />
                  {RELATION_LABELS[relation]}
                </label>
              ))}
            </div>
            {errors.relations && (
              <StatusMessage variant="error" id={fieldId("relations-error")}>
                {errors.relations.message ?? errors.relations.root?.message}
              </StatusMessage>
            )}
          </fieldset>
        </CardContent>
        <CardFooter className="mt-4 flex flex-col items-start gap-3">
          <div className="flex gap-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Kaydediliyor…" : isEdit ? "Değişiklikleri kaydet" : "Soruyu ekle"}
            </Button>
            {isEdit && (
              <Button type="button" variant="ghost" disabled={isSubmitting} onClick={onDone}>
                Vazgeç
              </Button>
            )}
          </div>
          {feedback && (
            <StatusMessage variant={feedback.type === "error" ? "error" : "success"}>
              {feedback.message}
            </StatusMessage>
          )}
        </CardFooter>
      </form>
    </Card>
  );
}

type FieldProps = {
  id: string;
  label: string;
  error?: FieldError;
  children: React.ReactNode;
};

function Field({ id, label, error, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <StatusMessage variant="error" id={`${id}-error`}>
          {error.message}
        </StatusMessage>
      )}
    </div>
  );
}
