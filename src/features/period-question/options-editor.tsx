"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useFieldArray, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";

import { updateOptionsAction } from "./actions";
import { OptionFields } from "./option-fields";
import { optionsFormSchema, type OptionsFormInput, type OptionsInput } from "./schemas";

type OptionsEditorProps = {
  periodId: string;
  questionId: string;
  options: { id: string; label: string }[];
};

/** Edits the options of a saved multiple choice question (AC4). */
export function OptionsEditor({ periodId, questionId, options }: OptionsEditorProps) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Saved options keep their id so their score and routing stay with them.
  const toForm = (list: { id: string; label: string }[]): OptionsFormInput => ({
    options: list.map((option) => ({ optionId: option.id, label: option.label })),
  });
  const initial = toForm(options);
  const {
    control,
    getValues,
    register,
    handleSubmit,
    reset,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<OptionsFormInput, unknown, OptionsInput>({
    resolver: zodResolver(optionsFormSchema),
    mode: "onTouched",
    defaultValues: initial,
  });
  const { fields, append, remove } = useFieldArray({ control, name: "options" });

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

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Seçenekleri düzenle
      </Button>
    );
  }

  // The server checks the same schema again, so it gets the raw form values.
  async function onSubmit() {
    setMessage(null);
    try {
      const result = await updateOptionsAction(periodId, questionId, getValues());
      if (result.ok) {
        reset(toForm(result.data.options));
        setOpen(false);
        return;
      }
      setMessage(result.fieldErrors?.options?.join(" ") ?? result.message);
    } catch {
      setMessage("Seçenekler kaydedilemedi. Lütfen tekrar dene.");
    }
  }

  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={handleSubmit(onSubmit)}>
      <OptionFields
        idPrefix={`q-${questionId}`}
        fieldIds={fields.map((field) => field.id)}
        register={registerOption}
        optionError={(index) => errors.options?.[index]?.label?.message}
        listError={errors.options?.message ?? errors.options?.root?.message}
        onAdd={() => append({ label: "" }, { shouldFocus: true })}
        onRemove={removeOption}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isSubmitting}>
          {isSubmitting ? "Kaydediliyor…" : "Kaydet"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            reset(initial);
            setMessage(null);
            setOpen(false);
          }}
        >
          Vazgeç
        </Button>
      </div>
      {message && (
        <StatusMessage variant="error">
          {message}
        </StatusMessage>
      )}
    </form>
  );
}
