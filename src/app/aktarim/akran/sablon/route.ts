// US 2.2.1 / T2.2.1-1: akran aktarım şablonunu seçilen dönemin sorularıyla indirir.
import { connection, type NextRequest } from "next/server";
import { z } from "zod";

import { loadPeerItems } from "@/features/peer-import/load-context";
import { PEER_TEMPLATE_FILE_NAME, buildPeerTemplateCsv } from "@/features/peer-import/template";
import { requireRole } from "@/lib/auth/guard";

const periodIdSchema = z.guid();

export async function GET(request: NextRequest) {
  // Oturuma bağlı; derleme sırasında önceden üretilmesin.
  await connection();
  const auth = await requireRole(["program_ekibi"]);
  if (!auth.ok) return new Response(auth.message, { status: 403 });

  const periodId = periodIdSchema.safeParse(request.nextUrl.searchParams.get("periodId"));
  if (!periodId.success) return new Response("Önce dönemi seç.", { status: 400 });

  try {
    const items = await loadPeerItems(auth.supabase, periodId.data);
    if (items.length === 0) {
      return new Response("Seçilen dönemde soru yok.", { status: 404 });
    }

    return new Response(buildPeerTemplateCsv(items), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${PEER_TEMPLATE_FILE_NAME}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[peer import template]", error);
    return new Response("Şablon hazırlanırken beklenmeyen bir hata oluştu.", { status: 500 });
  }
}
