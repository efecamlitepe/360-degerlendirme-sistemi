"use client";

// "Yeni yetkinlik" and "Yetkinliği düzenle" (Efe, 21 Ara): name, type,
// description and active/passive. The same schema runs in the Server Action.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { BackLink } from "@/components/ui-kit/back-link";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import { Textarea } from "@/components/ui/textarea";
import { selectClassName } from "@/features/period/form-styles";

import { createCompetencyAction, updateCompetencyAction } from "./actions";
import { competencyDetailPath, COMPETENCIES_PATH } from "./paths";
import {
  COMPETENCY_TYPE_LABELS,
  COMPETENCY_TYPES,
  competencyFormSchema,
  type CompetencyFormInput,
  type CompetencyInput,
  type CompetencyType,
} from "./schemas";

const FORM_FIELDS = ["name", "type", "description", "isActive"] as const;

export type CompetencyFormValues = {
  id: string;
  name: string;
  type: CompetencyType;
  description: string | null;
  isActive: boolean;
};

export function CompetencyForm({ competency }: { competency: CompetencyFormValues | null }) {
  const isNew = competency === null;
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const backHref = isNew ? COMPETENCIES_PATH : competencyDetailPath(competency.id);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CompetencyFormInput, unknown, CompetencyInput>({
    resolver: zodResolver(competencyFormSchema),
    mode: "onTouched",
    defaultValues: {
      name: competency?.name ?? "",
      type: (competency?.type ?? "") as CompetencyFormInput["type"],
      description: competency?.description ?? "",
      isActive: competency?.isActive ?? true,
    },
  });

  async function onSubmit(values: CompetencyInput) {
    setFormError(null);
    try {
      const result = isNew
        ? await createCompetencyAction(values)
        : await updateCompetencyAction(competency.id, values);
      if (result.ok) {
        router.push(competencyDetailPath(result.data.id));
        return;
      }
      let hasFieldError = false;
      for (const field of FORM_FIELDS) {
        const messages = result.fieldErrors?.[field];
        if (messages && messages.length > 0) {
          setError(field, { type: "server", message: messages.join(" ") }, { shouldFocus: !hasFieldError });
          hasFieldError = true;
        }
      }
      if (!hasFieldError) setFormError(result.message);
    } catch {
      setFormError("Yetkinlik kaydedilemedi. Lütfen tekrar dene.");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <BackLink href={backHref}>{isNew ? "Yetkinliklere dön" : "Yetkinliğe dön"}</BackLink>
        <h1>{isNew ? "Yeni Yetkinlik" : "Yetkinliği Düzenle"}</h1>
      </div>

      <Card className="w-full">
        <form noValidate onSubmit={handleSubmit(onSubmit)}>
          <CardContent className="flex flex-col gap-5 pt-6">
            <Field>
              <FieldLabel htmlFor="name">Yetkinlik adı</FieldLabel>
              <Input
                id="name"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "name-error" : undefined}
                {...register("name")}
              />
              <FieldError id="name-error">{errors.name?.message}</FieldError>
            </Field>

            <Field>
              <FieldLabel htmlFor="type">Tür</FieldLabel>
              <select
                id="type"
                className={selectClassName}
                aria-invalid={errors.type ? true : undefined}
                aria-describedby={errors.type ? "type-error" : undefined}
                {...register("type")}
              >
                <option value="">Seç</option>
                {COMPETENCY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {COMPETENCY_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
              <FieldError id="type-error">{errors.type?.message}</FieldError>
            </Field>

            <Field>
              <FieldLabel htmlFor="description">Açıklama</FieldLabel>
              <Textarea
                id="description"
                aria-invalid={errors.description ? true : undefined}
                aria-describedby={errors.description ? "description-error" : undefined}
                {...register("description")}
              />
              <FieldError id="description-error">{errors.description?.message}</FieldError>
            </Field>

            <Field>
              <div className="flex items-center gap-2">
                <input
                  id="isActive"
                  type="checkbox"
                  className="size-4 accent-[var(--accent-default)]"
                  {...register("isActive")}
                />
                <FieldLabel htmlFor="isActive">Aktif</FieldLabel>
              </div>
              <FieldDescription>
                Pasif yetkinlik yeni sorularda seçilemez; ona bağlı mevcut sorular ve geçmiş sonuçlar değişmez.
              </FieldDescription>
            </Field>
          </CardContent>

          <CardFooter className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {formError && (
              <StatusMessage variant="error" className="sm:mr-auto">
                {formError}
              </StatusMessage>
            )}
            <Link href={backHref} className={buttonVariants({ variant: "ghost" })}>
              Vazgeç
            </Link>
            <Button type="submit" loading={isSubmitting} loadingText="Kaydediliyor…">
              {isNew ? "Yetkinliği ekle" : "Kaydet"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
