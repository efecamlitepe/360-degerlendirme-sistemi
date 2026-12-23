"use client";

import { ArrowDown, ArrowUp, Minus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { SlideOverDrawer } from "@/components/ui-kit/slide-over-drawer";
import { formatScoreValue, formatSignedDelta } from "@/features/results/comparison-shared";
import { DELTA_COLORS } from "@/lib/ui-kit/chart-colors";

import type { ChangeDirection, PeopleComparison, PersonChange } from "./comparison";
import { Delta, ScoreChange, SectionNote, SideLegend } from "./parts";
import { matchesName } from "./search";
import { SCORE_TICKS, SIDE_COLORS } from "./side-style";
import { layoutSwarm } from "./swarm";
import { tip, TipArea } from "./tip-area";

const DIRECTIONS: { id: ChangeDirection; count: string; chip: string; color: string; Icon: typeof Minus }[] = [
  { id: "up", count: "kişinin puanı arttı", chip: "Artan", color: DELTA_COLORS.up, Icon: ArrowUp },
  { id: "same", count: "kişi aynı kaldı", chip: "Aynı", color: DELTA_COLORS.same, Icon: Minus },
  { id: "down", count: "kişinin puanı düştü", chip: "Düşen", color: DELTA_COLORS.down, Icon: ArrowDown },
];
const COLOR = Object.fromEntries(DIRECTIONS.map(({ id, color }) => [id, color])) as Record<ChangeDirection, string>;

const WIDTH = 740;
const RADIUS = 7;
const MAX_SPREAD = 84;
const SHORT_LIST = 3;

type PeopleCardProps = {
  people: PeopleComparison;
  firstLabel: string;
  secondLabel: string;
  /** Person id → their own comparison; people without a link target are absent. */
  hrefs: Readonly<Record<string, string>>;
};

function PersonRow({ person, href, showTeam = false }: { person: PersonChange; href?: string; showTeam?: boolean }) {
  const className =
    "flex min-h-11 items-center gap-3 border-t border-[var(--border-default)] px-2 py-2 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent-default)]";
  const body = (
    <>
      <span className="min-w-0 flex-1 text-sm leading-tight font-semibold wrap-anywhere">
        {person.name}
        {showTeam ? <span className="block text-xs font-normal text-[var(--text-secondary)]">{person.teamName}</span> : null}
      </span>
      {/* Fixed score columns: a long name wraps in its own column and never runs into them. */}
      <span className="flex w-22 shrink-0 justify-end">
        <ScoreChange from={person.from} to={person.to} />
      </span>
      <span className="flex w-18 shrink-0 justify-end">
        <Delta value={person.delta} />
      </span>
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className={`${className} hover:bg-[var(--bg-row-hover)]`}>
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  );
}

function ShortList({ title, empty, people, hrefs }: { title: string; empty: string; people: readonly PersonChange[]; hrefs: PeopleCardProps["hrefs"] }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-sm font-semibold text-[var(--text-secondary)]">{title}</h3>
      {people.length === 0 ? (
        <SectionNote>{empty}</SectionNote>
      ) : (
        <ul>
          {people.map((person) => (
            <PersonRow key={person.id} person={person} href={hrefs[person.id]} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SwarmChart({ people, firstLabel, secondLabel, hrefs }: PeopleCardProps) {
  const router = useRouter();
  const layout = layoutSwarm(people.changes, { width: WIDTH, padding: 30, radius: RADIUS, maxSpread: MAX_SPREAD });
  const middle = layout.spread + layout.radius + 10;
  const height = 2 * middle + 22;
  const toX = (value: number) => 30 + ((value - layout.min) / (layout.max - layout.min)) * (WIDTH - 60);
  return (
    <TipArea className="overflow-x-auto">
      {/* The same people are in "Herkesi gör" as links, so the dots are a pointer shortcut only. */}
      <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="Kişilerin puan değişiminin dağılımı" className="w-full min-w-[520px]">
        {layout.ticks.map((tick) => (
          <g key={tick}>
            <line x1={toX(tick)} x2={toX(tick)} y1={0} y2={2 * middle} stroke={tick === 0 ? "var(--text-secondary)" : "var(--border-default)"} />
            <text x={toX(tick)} y={height - 5} textAnchor="middle" fontSize={12} fill="var(--text-secondary)">
              {tick === 0 ? "0" : `${tick > 0 ? "+" : "−"}${Math.abs(tick).toFixed(1).replace(".", ",")}`}
            </text>
          </g>
        ))}
        {layout.dots.map(({ item, x, y }) => {
          const href = hrefs[item.id];
          return (
            <circle
              key={item.id}
              cx={x}
              cy={middle + y}
              r={layout.radius}
              fill={COLOR[item.direction]}
              // Transparent ring: a hit area bigger than the dot.
              stroke="transparent"
              strokeWidth={4}
              className={href ? "cursor-pointer" : undefined}
              onClick={href ? () => router.push(href) : undefined}
              {...tip(
                `${item.name} ${formatSignedDelta(item.delta)}`,
                `${firstLabel}: ${formatScoreValue(item.from)}`,
                `${secondLabel}: ${formatScoreValue(item.to)}`,
              )}
            />
          );
        })}
      </svg>
    </TipArea>
  );
}

/** Two squads with nobody in common: where the people of each side stand on the score axis. */
function DistributionChart({ people, firstLabel, secondLabel }: Omit<PeopleCardProps, "hrefs">) {
  const toX = (score: number) => 20 + (score / 5) * (WIDTH - 40);
  const rows = [
    { key: "first", label: firstLabel, list: people.first, y: 44, color: SIDE_COLORS.first },
    { key: "second", label: secondLabel, list: people.second, y: 118, color: SIDE_COLORS.second },
  ];
  return (
    <div className="space-y-3">
      <SideLegend first={firstLabel} second={secondLabel} />
      <TipArea className="overflow-x-auto">
        <svg viewBox={`0 0 ${WIDTH} 184`} role="img" aria-label="İki tarafın kişi puanlarının dağılımı" className="w-full min-w-[520px]">
          {SCORE_TICKS.map((tick) => (
            <g key={tick}>
              <line x1={toX(tick)} x2={toX(tick)} y1={0} y2={160} stroke="var(--border-default)" />
              <text x={toX(tick)} y={179} textAnchor="middle" fontSize={12} fill="var(--text-secondary)">
                {tick}
              </text>
            </g>
          ))}
          {rows.flatMap(({ key, label, list, y, color }) =>
            [...list]
              .sort((a, b) => a.score - b.score)
              .map((person, index) => (
                <circle
                  key={`${key}-${person.id}`}
                  cx={toX(person.score)}
                  cy={y + ((index % 3) - 1) * 16}
                  r={RADIUS}
                  fill={color}
                  stroke="var(--bg-surface)"
                  strokeWidth={2}
                  {...tip(person.name, `${label}: ${formatScoreValue(person.score)}`)}
                />
              )),
          )}
        </svg>
      </TipArea>
    </div>
  );
}

function AllPeopleDrawer({ open, onClose, people, firstLabel, secondLabel, hrefs }: PeopleCardProps & { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ChangeDirection | "all">("all");
  const [byName, setByName] = useState(false);
  const shown = people.changes.filter(
    (person) => (filter === "all" || person.direction === filter) && matchesName(person.name, query),
  );
  if (byName) shown.sort((a, b) => a.name.localeCompare(b.name, "tr"));

  return (
    <SlideOverDrawer open={open} onClose={onClose} labelledBy="all-people-heading" className="max-w-[560px] gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="all-people-heading" className="font-heading text-h2 font-semibold">
            Bütün katılımcılar
          </h2>
          <SectionNote>
            {firstLabel} → {secondLabel}
          </SectionNote>
        </div>
        <Button variant="ghost" size="icon" aria-label="Kapat" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </div>
      <Input autoFocus aria-label="Katılımcı ara" placeholder="İsim yaz…" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Chip selected={filter === "all"} onClick={() => setFilter("all")}>
          Hepsi {people.changes.length}
        </Chip>
        {DIRECTIONS.map(({ id, chip }) => (
          <Chip key={id} selected={filter === id} onClick={() => setFilter(id)}>
            {chip} {people.counts[id]}
          </Chip>
        ))}
        <Chip className="sm:ml-auto" aria-pressed={undefined} onClick={() => setByName((current) => !current)}>
          Sırala: {byName ? "isim" : "değişim"}
        </Chip>
      </div>
      <p role="status" className="sr-only">
        {shown.length} katılımcı listeleniyor
      </p>
      {shown.length === 0 ? (
        <SectionNote>Bu aramaya uyan katılımcı yok.</SectionNote>
      ) : (
        <ul>
          {shown.map((person) => (
            <PersonRow key={person.id} person={person} href={hrefs[person.id]} showTeam />
          ))}
        </ul>
      )}
    </SlideOverDrawer>
  );
}

export function PeopleCard(props: PeopleCardProps) {
  const { people, hrefs } = props;
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const total = people.changes.length;
  const changed = people.counts.up + people.counts.down > 0;

  if (total === 0) {
    const empty = people.first.length + people.second.length === 0;
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h2">Kişilerin dağılımı</CardTitle>
          <CardDescription>
            {empty ? "Bu seçimde kişi puanı yok." : "İki tarafta ortak katılımcı yok. Her nokta bir kişi."}
          </CardDescription>
        </CardHeader>
        {empty ? null : (
          <CardContent>
            <DistributionChart {...props} />
          </CardContent>
        )}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Kişiler nasıl değişti?</CardTitle>
        <CardDescription>
          İki tarafta da sonucu olan {total} katılımcı.{changed ? " Her nokta bir kişi, üstüne gel ya da tıkla." : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="grid gap-2.5 sm:grid-cols-3">
          {DIRECTIONS.map(({ id, count, color, Icon }) => (
            <li key={id} className="rounded-[var(--radius-card)] bg-[var(--bg-card)] px-3.5 py-3">
              <span className="block font-heading text-h2 font-semibold tabular-nums">{people.counts[id]}</span>
              <span className="flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
                <Icon aria-hidden="true" className="size-4 shrink-0" style={{ color }} />
                {count}
              </span>
            </li>
          ))}
        </ul>
        {changed ? (
          <>
            <SwarmChart {...props} />
            {/* Side by side only when the card itself is wide enough for name, scores and difference. */}
            <div className="@container">
              <div className="grid gap-5 @2xl:grid-cols-2">
                <ShortList
                  title="En çok artan 3"
                  empty="Puanı artan katılımcı yok."
                  people={people.changes.filter((p) => p.direction === "up").slice(0, SHORT_LIST)}
                  hrefs={hrefs}
                />
                <ShortList
                  title="En çok düşen 3"
                  empty="Puanı düşen katılımcı yok."
                  people={people.changes.filter((p) => p.direction === "down").slice(-SHORT_LIST).reverse()}
                  hrefs={hrefs}
                />
              </div>
            </div>
          </>
        ) : (
          <SectionNote>Herkesin puanı aynı kaldı ya da 0,10’dan az değişti.</SectionNote>
        )}
        <Button ref={openerRef} variant="ghost" onClick={() => setOpen(true)}>
          Herkesi gör ({total})
        </Button>
        <AllPeopleDrawer
          {...props}
          open={open}
          onClose={() => {
            setOpen(false);
            openerRef.current?.focus();
          }}
        />
      </CardContent>
    </Card>
  );
}
