// Prototip PAGES.menv üst bölümü: ekip ortalaması farkı, bitiş envanterini dolduranlar, üye × bölüm ısı haritası.
// Yalnız gösterim; sayılar TeamProgress'ten gelir. Ortak görseller src/components/ui-kit'tedir.
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChangeBars } from "@/components/ui-kit/change-bars";
import { changeSolid, Heatmap } from "@/components/ui-kit/heatmap";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { formatScore } from "@/features/results/calculate-results";

import { endInventorySummary } from "./end-inventory";
import { formatGap, type TeamProgress } from "./inventory-progress";
import { EMPTY_CELL, MemberAvatar } from "./progress-parts";

/** Prototip: bitiş envanteri bekleyen üyenin hücresi taralı "—" (yalnız token renkleri). */
export const WAITING_CELL_BACKGROUND =
  "repeating-linear-gradient(135deg, var(--bg-muted) 0 5px, var(--bg-card) 5px 10px)";

function formatOptional(score: number | null): string {
  return score === null ? EMPTY_CELL : formatScore(score);
}

export function TeamOverview({ progress }: { progress: TeamProgress }) {
  const end = endInventorySummary(progress);
  const percent = end.total === 0 ? 0 : (end.filled / end.total) * 100;

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle as="h2">Ekip ortalaması farkı</CardTitle>
            <p className="text-sm text-[var(--text-secondary)]">
              Bitiş − başlangıç · karşılaştırılan {progress.comparedMemberCount} üye
            </p>
          </CardHeader>
          <CardContent>
            {progress.sections.some((section) => section.averageGap !== null) ? (
              <ChangeBars
                full={0.8}
                items={progress.sections.map((section) => ({ label: section.section, difference: section.averageGap }))}
              />
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">Henüz karşılaştırılabilen bölüm yok.</p>
            )}
          </CardContent>
        </Card>

        <Card className="gap-3 p-[22px]">
          <p className="text-sm text-[var(--text-secondary)]">Bitiş envanterini dolduran</p>
          <p className="font-heading text-display leading-none font-semibold tabular-nums">
            {end.filled} / {end.total}
          </p>
          <MeterBar percent={percent} label="Bitiş envanterini dolduran üye oranı" />
          {end.waiting.length > 0 ? (
            <ul className="flex flex-col gap-2 pt-1">
              {end.waiting.map((member) => (
                <li key={member.participantId} className="flex items-center gap-3">
                  <MemberAvatar initials={member.initials} />
                  <div>
                    <p className="text-sm font-semibold">{member.name}</p>
                    <p className="text-xs text-[var(--text-secondary)]">Bitiş envanteri bekleniyor</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>

      {progress.members.length > 0 && progress.sections.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Üye × form bölümü</CardTitle>
            <p className="text-sm text-[var(--text-secondary)]">
              Hücre: bitiş − başlangıç farkı. Üzerine gel: başlangıç → bitiş puanı.
            </p>
          </CardHeader>
          <CardContent>
            <Heatmap
              caption="Üye ve form bölümü bazında envanter farkı"
              columns={progress.sections.map((section) => section.section)}
              rows={progress.members.map((member) => ({
                key: member.participantId,
                label: member.name,
                cells: member.sections.map((cell) => ({
                  text: cell.gap === null ? EMPTY_CELL : formatGap(cell.gap),
                  ...(member.status === "no_end" ? { background: WAITING_CELL_BACKGROUND } : changeSolid(cell.gap)),
                  title:
                    member.status === "no_end"
                      ? "Bitiş envanteri bekleniyor"
                      : `${member.name} · ${cell.section}: ${formatOptional(cell.baseline)} → ${formatOptional(cell.end)}`,
                })),
              }))}
            />
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
