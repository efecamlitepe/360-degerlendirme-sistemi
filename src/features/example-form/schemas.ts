import { z } from "zod";

// Example form schema. User-facing error messages are Turkish (ADR-0007).
export const exampleFormSchema = z.object({
  fullName: z
    .string({ error: "Ad soyad zorunludur." })
    .trim()
    .min(1, { error: "Ad soyad zorunludur.", abort: true })
    .min(2, { error: "Ad soyad en az 2 karakter olmalıdır." }),
  email: z
    .string({ error: "E-posta zorunludur." })
    .trim()
    .min(1, { error: "E-posta zorunludur." })
    .pipe(z.email({ error: "Geçerli bir e-posta adresi gir." })),
});

export type ExampleFormValues = z.infer<typeof exampleFormSchema>;
