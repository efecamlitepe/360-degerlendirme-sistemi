"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { AUTH_MESSAGES } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/browser";

import { verifySignedInRoleAction } from "./actions";
import { CodeInput, toCodeDigits } from "./code-input";
import {
  OTP_MESSAGES,
  sendCodeErrorMessage,
  verifyCodeErrorMessage,
} from "./otp-errors";
import {
  codeStepSchema,
  emailStepSchema,
  OTP_LENGTH,
  type CodeStepValues,
  type EmailStepValues,
} from "./schemas";

/** Supabase lets one email request a new code once a minute by default. */
const RESEND_COOLDOWN_SECONDS = 60;

type LoginFormProps = {
  nextPath: string;
  initialError?: string;
};

export function LoginForm({ nextPath, initialError }: LoginFormProps) {
  const [formError, setFormError] = useState<string | null>(
    initialError ?? null,
  );
  const [email, setEmail] = useState<string | null>(null);

  return (
    <Card className="w-full max-w-md shadow-[var(--shadow-pop)] [--card-spacing:24px] sm:[--card-spacing:32px]">
      <CardHeader>
        <h1 className="text-h2">{email ? "Kodu Girin" : "Giriş Yap"}</h1>
        <CardDescription>
          {email
            ? `${email} adresine gönderilen ${OTP_LENGTH} haneli kodu gir.`
            : `E-postana ${OTP_LENGTH} haneli bir kod göndereceğiz.`}
        </CardDescription>
      </CardHeader>
      {email ? (
        <CodeStep
          email={email}
          nextPath={nextPath}
          formError={formError}
          setFormError={setFormError}
          onChangeEmail={() => {
            setFormError(null);
            setEmail(null);
          }}
          onSessionEnded={(message) => {
            setEmail(null);
            setFormError(message);
          }}
        />
      ) : (
        <EmailStep
          formError={formError}
          setFormError={setFormError}
          onCodeSent={setEmail}
        />
      )}
    </Card>
  );
}

type StepProps = {
  formError: string | null;
  setFormError: (message: string | null) => void;
};

async function requestCode(email: string): Promise<string | null> {
  try {
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // 360 never creates accounts; people come from the shared user list.
      options: { shouldCreateUser: false },
    });
    return error ? sendCodeErrorMessage(error) : null;
  } catch {
    return OTP_MESSAGES.sendFailed;
  }
}

function EmailStep({
  formError,
  setFormError,
  onCodeSent,
}: StepProps & { onCodeSent: (email: string) => void }) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EmailStepValues>({
    resolver: zodResolver(emailStepSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: EmailStepValues) {
    setFormError(null);
    const message = await requestCode(values.email);
    if (message) {
      setFormError(message);
      return;
    }
    onCodeSent(values.email);
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <CardContent className="flex flex-col gap-5">
        <FormAlert message={formError} />

        <Field>
          <FieldLabel htmlFor="login-email">E-posta</FieldLabel>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="ad.soyad@divizyon.org"
              className="pl-11"
              disabled={isSubmitting}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? "login-email-error" : undefined}
              {...register("email")}
            />
          </div>
          <FieldError id="login-email-error">
            {errors.email?.message}
          </FieldError>
        </Field>

        <Button
          type="submit"
          className="w-full"
          loading={isSubmitting}
          loadingText="Kod gönderiliyor…"
        >
          Kod gönder
        </Button>
      </CardContent>
    </form>
  );
}

function CodeStep({
  email,
  nextPath,
  formError,
  setFormError,
  onChangeEmail,
  onSessionEnded,
}: StepProps & {
  email: string;
  nextPath: string;
  onChangeEmail: () => void;
  /** The session was closed after the code; back to the email step. */
  onSessionEnded: (message: string) => void;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(OTP_MESSAGES.codeSent);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [isResending, setIsResending] = useState(false);
  const {
    control,
    register,
    handleSubmit,
    reset,
    setFocus,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CodeStepValues>({
    resolver: zodResolver(codeStepSchema),
    defaultValues: { code: "" },
  });
  const code = useWatch({ control, name: "code" });

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function onSubmit(values: CodeStepValues) {
    setFormError(null);
    setNotice(null);

    const supabase = createClient();

    try {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: values.code,
        type: "email",
      });

      if (error) {
        setFormError(verifyCodeErrorMessage(error));
        setFocus("code", { shouldSelect: true });
        return;
      }
    } catch {
      setFormError(AUTH_MESSAGES.signInFailed);
      setFocus("code");
      return;
    }

    // The code is used up and a session exists now. Any failure from here on
    // must end that session and go back to the email step; otherwise the
    // person is half signed in and a retry only says "code expired".
    let message: string;
    try {
      const roleCheck = await verifySignedInRoleAction();
      if (roleCheck.ok) {
        router.replace(nextPath);
        router.refresh();
        return;
      }
      message = roleCheck.message;
    } catch {
      message = AUTH_MESSAGES.signInFailed;
    }

    await signOutQuietly(supabase);
    onSessionEnded(message);
  }

  async function onResend() {
    setFormError(null);
    setNotice(null);
    setIsResending(true);
    const message = await requestCode(email);
    setIsResending(false);
    if (message) {
      setFormError(message);
      setFocus("code");
      return;
    }
    reset({ code: "" });
    setNotice(OTP_MESSAGES.codeSent);
    setCooldown(RESEND_COOLDOWN_SECONDS);
  }

  const busy = isSubmitting || isResending;

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <CardContent className="flex flex-col gap-5">
        <FormAlert message={formError} />
        {notice && !formError && (
          <div
            role="status"
            className="flex items-start gap-2 text-sm font-medium text-[var(--status-success-fg)]"
          >
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <span>{notice}</span>
          </div>
        )}

        <Field>
          <FieldLabel htmlFor="login-code">Doğrulama kodu</FieldLabel>
          <CodeInput
            id="login-code"
            code={code}
            // readOnly, not disabled: a disabled field cannot take focus,
            // and focus goes back here after a wrong code.
            readOnly={busy}
            aria-invalid={errors.code ? true : undefined}
            aria-describedby={errors.code ? "login-code-error" : undefined}
            {...register("code", {
              onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
                setValue("code", toCodeDigits(event.target.value)),
            })}
          />
          <FieldError id="login-code-error">{errors.code?.message}</FieldError>
        </Field>

        <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || cooldown > 0}
              onClick={onResend}
            >
              {cooldown > 0
                ? `Kodu tekrar gönder (${cooldown} sn)`
                : "Kodu tekrar gönder"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={onChangeEmail}
            >
              E-postayı değiştir
            </Button>
          </div>
          <Button
            type="submit"
            className="w-full sm:w-auto"
            loading={isSubmitting}
            loadingText="Giriş yapılıyor…"
            disabled={isResending}
          >
            Giriş yap
          </Button>
        </div>
      </CardContent>
    </form>
  );
}

/** signOut failing must not stop the person from seeing the message. */
async function signOutQuietly(supabase: ReturnType<typeof createClient>) {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) console.error("[login] signOut failed", error);
  } catch (error) {
    console.error("[login] signOut failed", error);
  }
}

function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-[var(--radius-field)] border border-[var(--status-error-fg)]/30 bg-[color-mix(in_srgb,var(--status-error-fg),var(--bg-page)_92%)] px-3.5 py-3 text-sm font-medium text-[var(--status-error-fg)]"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
