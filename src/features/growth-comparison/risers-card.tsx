"use client";

import Link from "next/link";
import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SEGMENTED_RAIL_CLASS, segmentedButtonClass } from "@/lib/ui-kit/segmented";

import type { RiserList } from "./growth-home";
import { Avatar, Delta, RankBadge, ScoreChange, SectionNote } from "./parts";
import { buildGrowthHref } from "./selection";

const SPANS = [
  { id: "sinceTermStart", label: "Dönem başından beri" },
  { id: "lastSprint", label: "Son sprint" },
] as const;

type RisersCardProps = { iterationName: string; sinceTermStart: RiserList; lastSprint: RiserList };

/** The five people whose overall score rose most inside the active term. */
export function RisersCard({ iterationName, ...lists }: RisersCardProps) {
  const [span, setSpan] = useState<(typeof SPANS)[number]["id"]>("sinceTermStart");
  const list = lists[span];

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Puanı en çok artan 5 kişi</CardTitle>
        <CardDescription>
          Aktif dönem: <span className="font-semibold text-[var(--text-primary)]">{iterationName}</span> · {list.fromName} →{" "}
          {list.toName} genel puan farkı
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div role="group" aria-label="Karşılaştırılan aralık" className={SEGMENTED_RAIL_CLASS}>
          {SPANS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={span === option.id}
              onClick={() => setSpan(option.id)}
              className={segmentedButtonClass(span === option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {list.people.length === 0 ? (
          <SectionNote>Bu aralıkta puanı artan katılımcı yok.</SectionNote>
        ) : (
          <ol>
            {list.people.map((person) => (
              <li key={person.id}>
                <Link
                  href={buildGrowthHref({
                    kind: "katilimci",
                    first: { kind: "katilimci", participantId: person.id, sprintId: list.fromSprintId },
                    second: { kind: "katilimci", participantId: person.id, sprintId: list.toSprintId },
                  })}
                  className="flex min-h-11 items-center gap-3 border-t border-[var(--border-default)] px-2 py-2.5 outline-none hover:bg-[var(--bg-row-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
                >
                  <RankBadge rank={person.rank} />
                  <Avatar name={person.name} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block text-sm font-semibold">{person.name}</span>
                    <span className="block text-xs text-[var(--text-secondary)]">{person.teamName}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-x-3 sm:flex-row xl:flex-col">
                    <ScoreChange from={person.from} to={person.to} />
                    <Delta value={person.delta} />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
