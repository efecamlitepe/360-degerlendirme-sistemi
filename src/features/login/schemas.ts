import { z } from "zod";

/**
 * Mirrors the shared Supabase project's "Email OTP Length" (8, checked by the
 * Tech Lead on 11 Dec). The setting is shared by four squads; if it changes
 * there, change it here too.
 */
export const OTP_LENGTH = 8;

export const emailStepSchema = z.object({
  email: z
    .string({ error: "E-posta zorunludur." })
    .trim()
    .min(1, { error: "E-posta zorunludur.", abort: true })
    .pipe(z.email({ error: "Geçerli bir e-posta adresi gir." })),
});

export const codeStepSchema = z.object({
  code: z
    .string({ error: "Kod zorunludur." })
    // Codes pasted from email often carry spaces ("1234 5678").
    .overwrite((value) => value.replace(/\s/g, ""))
    .min(1, { error: "Kod zorunludur.", abort: true })
    .regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), {
      error: `Kod ${OTP_LENGTH} haneli bir sayı olmalı. E-postandaki kodu gir.`,
    }),
});

export type EmailStepValues = z.infer<typeof emailStepSchema>;
export type CodeStepValues = z.infer<typeof codeStepSchema>;
