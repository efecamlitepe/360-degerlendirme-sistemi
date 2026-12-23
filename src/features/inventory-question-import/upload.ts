// Upload step of the inventory question upload: request schemas. Shared by the form (browser) and the
// Server Actions, so no server-only code here. The file goes to Storage first, then the server reads it
// (ADR-0012), with the same bucket and path rule as the sprint question upload.
import { z } from "zod";

import { INVENTORY_IMPORT_LIMITS } from "./schemas";

export {
  IMPORT_BUCKET,
  importContentType,
  QUESTION_IMPORT_KIND,
  questionImportPath,
} from "@/features/question-import/upload";

const maxMegabytes = INVENTORY_IMPORT_LIMITS.maxFileSizeBytes / (1024 * 1024);

const fileName = z
  .string({ error: "Bir dosya seç." })
  .trim()
  .min(1, "Bir dosya seç.")
  .refine((name) => /\.(csv|xlsx)$/i.test(name), "Yalnızca .csv ve .xlsx dosyaları yüklenebilir.");

const iterationId = z.coerce.number({ error: "Dönem seç." }).int().positive("Dönem seç.");

export const inventoryUploadSchema = z.object({
  iterationId,
  fileName,
  fileSize: z
    .number({ error: "Bir dosya seç." })
    .int()
    .positive("Dosya boş.")
    .max(INVENTORY_IMPORT_LIMITS.maxFileSizeBytes, `Dosya en fazla ${maxMegabytes} MB olabilir.`),
});

/** After the upload: which file to check. The Storage path is rebuilt on the server from the id. */
export const inventoryPreviewSchema = z.object({
  importId: z.uuid({ error: "Yüklenen dosya bulunamadı. Dosyayı yeniden yükle." }),
  iterationId,
  fileName,
});

export type InventoryPreviewInput = z.input<typeof inventoryPreviewSchema>;
