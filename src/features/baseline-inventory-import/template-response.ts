// Envanter şablonunu seçilen dönemin sorularıyla indirir (başlangıç ve bitiş aynı).
// Sütunlar dönemin maddelerinden üretildiği için dosya istek anında hazırlanır.
import "server-only";

import { connection, type NextRequest } from "next/server";

import { requireRole } from "@/lib/auth/guard";

import { loadInventoryItems } from "./load-context";
import { INVENTORY_CONFIG, inventoryHeaderProblem, type InventoryKind, inventoryPeriodIdSchema } from "./schemas";
import { buildInventoryTemplateCsv, inventoryTemplateFileName } from "./template";

export async function inventoryTemplateResponse(request: NextRequest, kind: InventoryKind): Promise<Response> {
  // Oturuma bağlı; derleme sırasında önceden üretilmesin.
  await connection();
  const auth = await requireRole(["program_ekibi"]);
  if (!auth.ok) return new Response(auth.message, { status: 403 });

  const periodId = inventoryPeriodIdSchema.safeParse(request.nextUrl.searchParams.get("periodId"));
  if (!periodId.success) return new Response("Önce dönemi seç.", { status: 400 });

  try {
    const items = await loadInventoryItems(auth.supabase, kind, periodId.data);
    if (items.length === 0) return new Response(INVENTORY_CONFIG[kind].noTemplateItemsMessage, { status: 404 });
    const headerProblem = inventoryHeaderProblem(items);
    if (headerProblem !== null) return new Response(headerProblem, { status: 409 });

    return new Response(buildInventoryTemplateCsv(items), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${inventoryTemplateFileName(kind)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error(`[${kind} template]`, error);
    return new Response("Şablon hazırlanırken beklenmeyen bir hata oluştu.", { status: 500 });
  }
}
