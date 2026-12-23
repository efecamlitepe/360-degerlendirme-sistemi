// Kişi sayfası 2. bölüm "Envanter testi sonuçları" (Efe, 22 Aralık 2026). Server Component; veri person-inventory.ts.
// Program ekibi başka bir kişinin sonucuna baktığı için metinler üçüncü kişidir (kişinin kendi ekranından farklı).
import { Delta } from "@/components/ui-kit/change-bars";
import { SectionCard } from "@/components/ui-kit/section-card";
import type { MemberStatus } from "@/features/mentor-inventory-progress/inventory-progress";

import type { PersonInventory } from "./person-inventory";

export const NO_INVENTORY_TEXT = "Envanter sonucu yok";
export const INVENTORY_LOAD_FAILED = "Envanter sonuçları okunamadı. Sayfayı yenileyip tekrar dene.";

const STATUS_NOTES: Record<Exclude<MemberStatus, "compared">, string> = {
  no_end: "Bitiş envanteri sonucu yok; fark hesaplanamadı.",
  no_baseline: "Başlangıç envanteri sonucu yok; fark hesaplanamadı.",
  not_comparable: "İki envanterde de cevapladığı puanlı soru yok; fark hesaplanamadı.",
};

const one = (value: number | null) => (value === null ? "—" : value.toFixed(1).replace(".", ","));

export function PersonInventorySection({ inventory }: { inventory: PersonInventory | null }) {
  const hasOverall = inventory !== null && (inventory.overall.baseline !== null || inventory.overall.end !== null);
  return (
    <SectionCard
      as="h2"
      title="Envanter testi sonuçları"
      description="Başlangıç ve bitiş envanteri; genel ve bölüm puanları (sprint puanından ayrıdır)"
    >
      {inventory === null ? (
        <p className="text-sm text-[var(--status-error-fg)]">{INVENTORY_LOAD_FAILED}</p>
      ) : inventory.groups.length === 0 && !hasOverall ? (
        <p className="text-sm text-[var(--text-secondary)]">{NO_INVENTORY_TEXT}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {hasOverall && (
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm" aria-label="Envanter genel puanı">
              <div className="flex gap-1.5">
                <dt className="text-[var(--text-secondary)]">Başlangıç genel</dt>
                <dd className="font-semibold tabular-nums">{one(inventory.overall.baseline)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt className="text-[var(--text-secondary)]">Bitiş genel</dt>
                <dd className="font-semibold tabular-nums">{one(inventory.overall.end)}</dd>
              </div>
            </dl>
          )}
          {inventory.groups.map((group) => (
            <div key={group.key} className="flex flex-col gap-2">
              {inventory.groups.length > 1 && <h3 className="text-h3">{group.label}</h3>}
              {group.status !== "compared" && (
                <p className="text-sm text-[var(--text-secondary)]">{STATUS_NOTES[group.status]}</p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[28rem] text-sm">
                  <caption className="sr-only">{group.label}: bölüm puanları</caption>
                  <thead>
                    <tr className="text-left text-xs text-[var(--text-secondary)]">
                      <th scope="col" className="py-1.5 pr-3 font-medium">Bölüm</th>
                      <th scope="col" className="py-1.5 pr-3 font-medium">Başlangıç</th>
                      <th scope="col" className="py-1.5 pr-3 font-medium">Bitiş</th>
                      <th scope="col" className="py-1.5 pr-3 font-medium">Fark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.sections.map((cell) => (
                      <tr key={cell.section} className="border-t border-[var(--border-default)]">
                        <th scope="row" className="py-1.5 pr-3 text-left font-normal">{cell.section}</th>
                        <td className="py-1.5 pr-3 tabular-nums">{one(cell.baseline)}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{one(cell.end)}</td>
                        <td className="py-1.5 pr-3 tabular-nums">
                          {cell.gap === null ? "—" : <Delta value={cell.gap} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
