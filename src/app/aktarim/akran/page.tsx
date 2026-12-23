import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { loadPeerPeriods, loadRecentPeerImports } from "@/features/peer-import/load-context";
import { PeerImportUploadForm } from "@/features/peer-import/upload-form";
import { PageHeader } from "@/components/ui-kit/page-header";
import { ResultsBackLink } from "@/features/team-results/imports-link";
import { requireRole } from "@/lib/auth/guard";

export const metadata: Metadata = {
  title: "Akran Değerlendirmesi Aktarımı",
};

const NO_PERIODS =
  "Akran aktarımı için dönem yok. Önce kaynağı akran aktarımı olan bir dönem açılmalı ve sorular eklenmeli.";
const LOAD_ERROR = "Dönemler yüklenemedi. Lütfen sayfayı yenile.";

export default function PeerImportPage() {
  return (
    <div>
      <ResultsBackLink />
      {/* Oturum istek anında okunur; cacheComponents açıkken Suspense içinde olmalı. */}
      <Suspense
        fallback={
          <MessageCard>
            <p role="status" className="text-sm text-muted-foreground">
              Yükleniyor…
            </p>
          </MessageCard>
        }
      >
        <PeerImportContent />
      </Suspense>
    </div>
  );
}

async function PeerImportContent() {
  await connection();
  // Ekranı gizlemek yetki değildir; Server Action'lar da ayrıca kontrol eder.
  const auth = await requireRole(["program_ekibi"]);
  if (!auth.ok) return <ErrorCard message={auth.message} />;

  let periods;
  let recentImports;
  try {
    [periods, recentImports] = await Promise.all([
      loadPeerPeriods(auth.supabase),
      loadRecentPeerImports(auth.supabase),
    ]);
  } catch (error) {
    console.error("[PeerImportPage]", error);
    return <ErrorCard message={LOAD_ERROR} />;
  }
  if (periods.length === 0) {
    // Same title row as the form (prototype .ph), so the empty page still reads as the import screen.
    return (
      <div className="space-y-6">
        <PageHeader
          title="Akran Değerlendirmesi Aktarımı"
          description="Dışarıda (ör. Google Forms) toplanan akran değerlendirmelerini CSV ya da XLSX dosyasıyla sisteme aktar."
        />
        <ErrorCard message={NO_PERIODS} />
      </div>
    );
  }
  return <PeerImportUploadForm periods={periods} recentImports={recentImports} />;
}

function ErrorCard({ message }: { message: string }) {
  return (
    <MessageCard>
      <StatusMessage variant="error">
        {message}
      </StatusMessage>
    </MessageCard>
  );
}

function MessageCard({ children }: { children: React.ReactNode }) {
  return (
    <Card className="w-full">
      <CardContent>{children}</CardContent>
    </Card>
  );
}
