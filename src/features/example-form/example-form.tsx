"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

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

import { exampleFormSchema, type ExampleFormValues } from "./schemas";

export function ExampleForm() {
  const [submitted, setSubmitted] = useState<ExampleFormValues | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ExampleFormValues>({
    resolver: zodResolver(exampleFormSchema),
    defaultValues: { fullName: "", email: "" },
  });

  function onSubmit(values: ExampleFormValues) {
    setSubmitted(values);
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle as="h1">Örnek form</CardTitle>
        <CardDescription>
          Alanları boş ya da hatalı bırakıp göndererek doğrulamayı dene.
        </CardDescription>
      </CardHeader>
      <form noValidate onSubmit={handleSubmit(onSubmit)}>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="fullName" className="text-sm font-medium">
              Ad soyad
            </label>
            <Input
              id="fullName"
              autoComplete="name"
              aria-invalid={errors.fullName ? true : undefined}
              aria-describedby={errors.fullName ? "fullName-error" : undefined}
              {...register("fullName")}
            />
            {errors.fullName && (
              <StatusMessage variant="error" id="fullName-error">
                {errors.fullName.message}
              </StatusMessage>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-medium">
              E-posta
            </label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? "email-error" : undefined}
              {...register("email")}
            />
            {errors.email && (
              <StatusMessage variant="error" id="email-error">
                {errors.email.message}
              </StatusMessage>
            )}
          </div>
        </CardContent>
        <CardFooter className="mt-4 flex flex-col items-start gap-3">
          <Button type="submit" disabled={isSubmitting}>
            Gönder
          </Button>
          {submitted && (
            <StatusMessage variant="success">
              Form geçerli: {submitted.fullName} ({submitted.email})
            </StatusMessage>
          )}
        </CardFooter>
      </form>
    </Card>
  );
}
