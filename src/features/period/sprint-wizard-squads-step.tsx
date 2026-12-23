"use client";

// "Ekipler" adımı (Efe, 22 Ara): seçili her sprintin ekipleri kart olarak; her kartta katılımcı sayısı,
// sprint başına "Tümünü seç / Seçimi kaldır". Varsayılan hepsi seçili.
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/ui-kit/section-card";

import { selectAllLabel, type WizardSprint } from "./sprint-wizard";
import { SelectableCard } from "./sprint-wizard-parts";
import { allSquadsSelected, squadKey, squadOptions, toggleAllSquads, toggleSquad } from "./sprint-wizard-squads";

export function SprintWizardSquadsStep({
  title,
  sprints,
  excludedKeys,
  onChange,
}: {
  title: string;
  /** Seçili sprintler (bütün ekipleriyle). */
  sprints: readonly WizardSprint[];
  excludedKeys: readonly string[];
  onChange: (excludedKeys: string[]) => void;
}) {
  return (
    <SectionCard as="h2" title={title} description="Değerlendirme yalnız seçili ekipler için oluşturulur.">
      <div className="flex flex-col gap-6">
        {sprints.map((sprint) => {
          const options = squadOptions(sprint);
          const headingId = `squads-of-${sprint.id}`;
          return (
            <fieldset key={sprint.id} aria-labelledby={headingId} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 id={headingId} className="font-semibold text-[var(--text-primary)]">
                  {sprint.name}
                </h3>
                {options.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-slot="select-all-squads"
                    className="relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2"
                    onClick={() => onChange(toggleAllSquads(sprint, excludedKeys))}
                  >
                    {selectAllLabel(allSquadsSelected(sprint, excludedKeys))}
                  </Button>
                )}
              </div>
              {options.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">Bu sprintte ekip yok.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {options.map((squad) => {
                    const key = squadKey(sprint.id, squad.teamId);
                    return (
                      <SelectableCard
                        key={key}
                        name="squad"
                        value={key}
                        checked={!excludedKeys.includes(key)}
                        onToggle={() => onChange(toggleSquad(excludedKeys, key))}
                      >
                        <span className="flex flex-col gap-1">
                          <span className="font-semibold text-[var(--text-primary)]">{squad.teamName}</span>
                          <span className="text-sm text-[var(--text-secondary)]">{squad.participantCount} katılımcı</span>
                        </span>
                      </SelectableCard>
                    );
                  })}
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
    </SectionCard>
  );
}
