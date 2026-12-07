// Sonuç işlerinin ortak Supabase parçaları. Normal sunucu client'ı (kullanıcının oturumu)
// kullanılır; RLS geçerlidir (ADR-0005).
import "server-only";

import { createClient } from "@/lib/supabase/server";

import type { AccessDeniedEntry } from "./access-denied";
import { DatabaseError } from "./messages";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type Resource = "participant_results" | "participant_type_scores" | "periods";
export type Action = "create" | "read" | "update" | "delete";

/** Client ilk kullanımda kurulur; kurulurken çıkan hata kural fonksiyonunda yakalanır. */
export function lazyClient() {
  let client: Promise<SupabaseServerClient> | undefined;
  return () => (client ??= createClient());
}

export function sessionDeps(supabase: () => Promise<SupabaseServerClient>) {
  return {
    async getUserId() {
      const { data, error } = await (await supabase()).auth.getClaims();
      // Eksik ya da geçersiz token "giriş yapılmamış" demektir.
      if (error || !data) return null;
      return data.claims.sub || null;
    },

    async hasPermission(resource: Resource, action: Action) {
      const { data, error } = await (await supabase())
        .schema("ortak")
        .rpc("has_permission", { p_app: "degerlendirme", p_resource: resource, p_action: action });
      if (error) throw new DatabaseError(error);
      return data === true;
    },
  };
}

/** Supabase hata döndürdüyse DatabaseError fırlatır. */
export function check<T>({ data, error }: { data: T; error: { message: string; code?: string } | null }): T {
  if (error) throw new DatabaseError(error);
  return data;
}

/**
 * Reddedilen erişimi deg360.log_access_denied ile audit_log'a yazar (US 3.2.3 AC3). Fonksiyon security definer'dır:
 * izni olmayan kullanıcı da kendi reddini yazabilir; kişi auth.uid() ile kaydedilir.
 */
export function logAccessDeniedWith(supabase: () => Promise<SupabaseServerClient>) {
  return async (entry: AccessDeniedEntry) => {
    const detail: Record<string, string> = { reason: entry.reason };
    if (entry.periodId) detail.period_id = entry.periodId;
    check(
      await (await supabase()).schema("deg360").rpc("log_access_denied", { p_resource: entry.resource, p_detail: detail }),
    );
  };
}

export function logTo(label: string) {
  // Yalnızca sunucu günlüğü (Vercel, ADR-0013); tarayıcıya gitmez.
  return (error: unknown) => console.error(`[${label}]`, error);
}
