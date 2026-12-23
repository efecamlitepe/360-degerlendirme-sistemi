// Efe (23 Ara): browser-style tabs (like Chrome's) joined to their content panel. Used where the pages
// had underlined tabs: "Dönemi yönet" (period page sections) and the evaluation type page.
// - The chosen tab has the panel's own background and side lines, large rounded top corners and, like
//   Chrome's, small outward curves at the bottom (TabCurve): it flows into the panel, whose top line
//   is cut under it. The first tab sits on the panel's left edge, so there the edge runs straight up
//   (no left curve, square top left panel corner).
// - The other tabs have no background and muted text, thin vertical separators between them (none
//   next to the chosen tab), and a soft --bg-muted background with rounded corners on hover.
// The tabs are links (the tab is in the address, e.g. ?sekme=), the chosen one with aria-current.
// On narrow screens the strip scrolls sideways. The strip overlaps the panel by 1px, so the chosen
// tab and its curves can cover the panel's top line inside the scrolling strip.
// Server component.
import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { cn } from "cn";

export type BrowserTab = {
  key: string;
  label: ReactNode;
  href: string;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
};

/**
 * Outward curve where the chosen tab meets the panel: filled with the panel's background, its line
 * continues the tab's side line into the panel's top line. 11px: 10px outside the tab + the tab's own line.
 */
function TabCurve({ side }: { side: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      data-browser-tab-curve={side}
      viewBox="0 0 11 11"
      className={cn("pointer-events-none absolute bottom-0 z-20 size-[11px]", side === "left" ? "-left-2.5" : "-right-2.5 -scale-x-100")}
    >
      <path d="M10.5 0A10.5 10.5 0 0 1 0 10.5V11H11V0Z" fill="var(--bg-surface)" />
      <path d="M10.5 0A10.5 10.5 0 0 1 0 10.5" fill="none" stroke="var(--border-card)" />
    </svg>
  );
}

export function BrowserTabs({
  label,
  tabs,
  current,
  children,
  className,
}: {
  /** Accessible name of the tab navigation, e.g. "Dönem bölümleri". */
  label: string;
  tabs: readonly BrowserTab[];
  current: string;
  /** The chosen tab's content, drawn inside the joined panel. */
  children: ReactNode;
  className?: string;
}) {
  const activeIndex = tabs.findIndex((tab) => tab.key === current);
  return (
    <div data-browser-tabs="" className={cn("flex min-w-0 flex-col", className)}>
      <nav
        aria-label={label}
        className="scrollbar-none relative z-10 -mb-px overflow-x-auto"
      >
        <ul className="flex min-w-max items-end pt-1 pr-3">
          {tabs.map((tab, index) => {
            const active = index === activeIndex;
            // A separator after this tab, unless this or the next tab is the chosen one (or it is the last).
            const separator = index < tabs.length - 1 && !active && index + 1 !== activeIndex;
            const Icon = tab.icon;
            return (
              <li key={tab.key} className="relative flex items-end">
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  data-browser-tab={active ? "active" : ""}
                  className={cn(
                    "relative inline-flex min-h-11 items-center gap-2 px-4 text-sm whitespace-nowrap transition-colors",
                    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent-default)]",
                    active
                      ? "z-10 rounded-t-[11px] border border-b-0 border-[var(--border-card)] bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)]"
                      : "mb-1 min-h-10 rounded-[8px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {Icon ? <Icon aria-hidden="true" className="size-4" /> : null}
                  {tab.label}
                </Link>
                {active && index > 0 && <TabCurve side="left" />}
                {active && <TabCurve side="right" />}
                {separator && (
                  <span
                    aria-hidden="true"
                    data-browser-tab-separator=""
                    className="pointer-events-none absolute top-1/2 right-0 h-4 w-px -translate-y-1/2 bg-[var(--border-default)]"
                  />
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      <div
        data-browser-tab-panel=""
        className={cn(
          "min-w-0 rounded-[11px] border border-[var(--border-card)] bg-[var(--bg-surface)] p-4 sm:p-6",
          activeIndex === 0 && "rounded-tl-none",
        )}
      >
        {children}
      </div>
    </div>
  );
}
