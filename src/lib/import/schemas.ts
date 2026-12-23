import { z } from "zod";

import type { Database } from "@/types/database";

// What the browser asks for before it uploads an import file (ADR-0012).
// The same schema runs in the form and in the Server Action; the server
// decides the Storage path, so the browser never chooses where a file goes.

/** Private bucket for import files (divizyon-veri 20261209000100). */
export const IMPORT_BUCKET = "deg360-imports";

/** The bucket's own limit; an import may set a lower one (ImportLimits). */
export const IMPORT_BUCKET_MAX_BYTES = 5 * 1024 * 1024;

/** deg360.import_kind values; `satisfies` keeps the list in step with the generated types. */
export const IMPORT_KINDS = [
  "questions",
  "baseline_inventory",
  "end_inventory",
  "peer_import",
] as const satisfies readonly Database["deg360"]["Enums"]["import_kind"][];
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const IMPORT_EXTENSIONS = [".csv", ".xlsx"] as const;
export type ImportExtension = (typeof IMPORT_EXTENSIONS)[number];

/** ".XLSX" → ".xlsx"; null when the name has no supported extension. */
export function importExtension(fileName: string): ImportExtension | null {
  const dot = fileName.lastIndexOf(".");
  if (dot === -1) return null;
  const extension = fileName.slice(dot).toLowerCase();
  return (IMPORT_EXTENSIONS as readonly string[]).includes(extension)
    ? (extension as ImportExtension)
    : null;
}

const sizeMessage = "Dosya en fazla 5 MB olabilir.";

export const importUploadSchema = z.object({
  kind: z.enum(IMPORT_KINDS, { error: "Geçersiz aktarım türü." }),
  fileName: z
    .string({ error: "Dosya seç." })
    .trim()
    .min(1, { error: "Dosya seç." })
    .max(255, { error: "Dosya adı çok uzun." })
    .refine((name) => importExtension(name) !== null, {
      error: "Yalnızca .csv ve .xlsx dosyaları yüklenebilir.",
    }),
  sizeBytes: z
    .number({ error: sizeMessage })
    .int({ error: sizeMessage })
    .positive({ error: "Dosya boş." })
    .max(IMPORT_BUCKET_MAX_BYTES, { error: sizeMessage }),
});

export type ImportUploadInput = z.input<typeof importUploadSchema>;
export type ImportUpload = z.output<typeof importUploadSchema>;
