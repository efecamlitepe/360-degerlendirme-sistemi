// "Değerlendirme oluştur" choice screen (042): back link to the iteration,
// heading, then three large link cards: sprint, standalone and "Envanter
// testi" (042 EK 7). Server component.
import Link from "next/link";
import { ClipboardList, History, RefreshCw, TextCursorInput, type LucideIcon } from "lucide-react";
import { BackLink } from "@/components/ui-kit/back-link";

import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui-kit/page-header";

import {
  CREATE_CHOICE_CARDS,
  CREATE_CHOICE_TITLE,
  createChoiceBackLink,
  WIZARD_BACK_LINK,
  type CreateChoice,
} from "./create-choice";
import { DRAFTS_BUTTON_LABEL, DRAFTS_PATH } from "./evaluation-drafts";
import type { IterationRow } from "./load-period-list";

const CARD_ICONS: Record<CreateChoice, LucideIcon> = {
  sprint: RefreshCw,
  standalone: TextCursorInput,
  inventory: ClipboardList,
};

const CARD_CLASS =
  "flex w-full flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] motion-reduce:transition-none";

export type CreateChoiceViewProps = {
  iteration: Pick<IterationRow, "id" | "name"> | null;
};

export function CreateChoiceView({ iteration }: CreateChoiceViewProps) {
  const back = createChoiceBackLink(iteration);
  const iterationName = iteration?.name.trim() || null;

  return (
    <div className="flex flex-col gap-6">
      <BackLink href={back.href}>{back.label}</BackLink>

      <PageHeader
        title={CREATE_CHOICE_TITLE}
        description={iterationName}
        // Efe (21 Ara): the half-finished flows of the program team, top right.
        actions={
          <Link href={DRAFTS_PATH} className={buttonVariants({ variant: "outline" })}>
            <History aria-hidden="true" className="size-4" />
            {DRAFTS_BUTTON_LABEL}
          </Link>
        }
      />

      <ul className="grid gap-5 md:grid-cols-3">
        {CREATE_CHOICE_CARDS.map((card) => {
          const Icon = CARD_ICONS[card.key];
          return (
            <li key={card.key} className="flex">
              <Link href={card.href} data-slot="create-choice-card" className={CARD_CLASS}>
                <span
                  aria-hidden="true"
                  className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)] [&_svg]:size-5"
                >
                  <Icon />
                </span>
                <span className="flex flex-col gap-1.5">
                  <span className="text-lg font-semibold text-[var(--text-primary)]">{card.title}</span>
                  <span className="text-sm text-[var(--text-secondary)]">{card.description}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "← Değerlendirme oluştur" above the wizard: back to the choice screen. */
export function WizardBackLink() {
  return (
    <BackLink href={WIZARD_BACK_LINK.href}>{WIZARD_BACK_LINK.label}</BackLink>
  );
}
