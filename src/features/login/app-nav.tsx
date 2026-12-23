"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import { Tooltip } from "@base-ui/react/tooltip";
import { cn } from "cn";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  User,
  UserRound,
} from "lucide-react";

import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Tone } from "@/lib/ui-kit/tones";
import type { Role } from "@/lib/auth/roles";
import { PINNED_SIDEBAR_WIDTH, RAIL_SIDEBAR_WIDTH, SIDEBAR_RAIL_WIDTH_VAR, sidebarCloseScript } from "@/lib/sidebar-mode";
import { useSidebarMode } from "@/lib/sidebar-preference";

import { AppLogo, SidebarLogo } from "./app-logo";
import { getHomePath } from "./home-path";
import {
  ROLE_DISPLAY_LABELS,
  findActiveNavHref,
  getBreadcrumb,
  getMobileNavForRole,
  getMobilePageTitle,
  getNavGroupsForRole,
  getNavItemsForRole,
} from "./nav-items";
import { PendingCountBadge } from "./pending-badge-view";
import { SignOutButton } from "./sign-out-button";
import { ThemeToggle } from "./theme-toggle";
import { Wordmark360 } from "./wordmark-360";

// Shared sidebar link look (desktop list and tablet rail): rounded row, amber bar on the left when active.
/**
 * Efe (22-23 Ara): the "360° Değerlendirme" wordmark lives only in the side menu (it was in the
 * top bar and read like a page title): under the "Divizyon" logo in the open desktop menu, "360°"
 * on the closed rail and the tablet rail. Its base fill is the menu's own active text token:
 * white on the dark menu (dark theme), ink on the light menu (light theme, Efe 23 Ara).
 */
/**
 * Efe (23 Ara): one height for the head of the side menu (desktop and tablet) and the top bar,
 * so the menu's head line and the top bar's bottom line are one line, and the page title starts
 * right below it (no empty band above the title).
 */
export const HEAD_BAND_HEIGHT = "h-16";
const MENU_WORDMARK_BASE = "[--text-primary:var(--sidebar-active-text)]";
const SIDEBAR_MOTION =
  "duration-[420ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none";
const SIDEBAR_LINK_BASE =
  "relative flex items-center rounded-[var(--radius-button)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]";
const SIDEBAR_LINK_ACTIVE =
  "bg-[var(--sidebar-active)] font-semibold text-[var(--sidebar-active-text)] before:absolute before:inset-y-2.5 before:w-[3px] before:rounded-r-[3px] before:bg-[var(--accent-on-inverse)]";
// Efe (23 Ara): hover and keyboard focus are clearly visible but weaker than the selected item:
// amber tint background, amber accent text and a half-opacity amber line on the left (the selected
// item has the full line, its own background and bold text). Colours change in 150ms (kept with
// reduced motion). Efe (23 Ara): the content also slides 5px to the right and the icon grows a little
// (200ms; no movement with reduced motion).
const SIDEBAR_LINK_IDLE = [
  "font-medium text-[var(--sidebar-foreground)]",
  "before:absolute before:inset-y-2.5 before:-left-3 before:w-[3px] before:rounded-r-[3px] before:bg-[var(--accent-on-inverse)] before:opacity-0 before:transition-opacity before:duration-150",
  "hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-text)] hover:before:opacity-50",
  "focus-visible:bg-[var(--accent-subtle)] focus-visible:text-[var(--accent-text)] focus-visible:before:opacity-50",
  "[&>span]:transition-transform [&>span]:duration-200 [&>span]:ease-out motion-safe:hover:[&>span]:translate-x-[5px] motion-safe:focus-visible:[&>span]:translate-x-[5px]",
  "[&_svg]:transition-transform [&_svg]:duration-200 [&_svg]:ease-out motion-safe:hover:[&_svg]:scale-115 motion-safe:focus-visible:[&_svg]:scale-115",
].join(" ");

export const DESKTOP_SIDEBAR_ID = "desktop-sidebar";

/**
 * Whether the desktop menu is open. "Her zaman açık" (pinned, the default since Efe 22 Ara)
 * keeps it open whatever happens; in the button mode only the menu button opens it (REV18).
 * Efe (22 Ara): the hover/focus mode ("Fareyle aç") is gone.
 */
export function sidebarExpanded(state: { pinned: boolean; buttonOpen: boolean }): boolean {
  return state.pinned || state.buttonOpen;
}

/** Menu button of the desktop rail (REV18): the only way to open the menu; same place when open, then it closes. */
export function SidebarToggle({
  expanded,
  onToggle,
  ref,
}: {
  expanded: boolean;
  onToggle: () => void;
  ref?: React.Ref<HTMLButtonElement>;
}) {
  const label = expanded ? "Menüyü kapat" : "Menüyü aç";
  const Icon = expanded ? PanelLeftClose : PanelLeftOpen;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      aria-controls={DESKTOP_SIDEBAR_ID}
      aria-label={label}
      title={label}
      data-sidebar-toggle=""
      className={cn(SIDEBAR_LINK_BASE, SIDEBAR_LINK_IDLE, "h-10 w-full shrink-0 pr-3 pl-[14px] text-sm whitespace-nowrap")}
    >
      <span className="flex w-[222px] shrink-0 items-center gap-2.5">
        <Icon className="size-5 shrink-0 opacity-85" aria-hidden="true" />
        <span
          aria-hidden="true"
          className={cn(
            "min-w-0 flex-1 -translate-x-1 text-left whitespace-nowrap opacity-0 transition-[opacity,transform] group-data-[expanded=true]/side:translate-x-0 group-data-[expanded=true]/side:opacity-100",
            SIDEBAR_MOTION,
          )}
        >
          {label}
        </span>
      </span>
    </button>
  );
}

type AppNavProps = {
  role: Role;
  /** "Ad Soyad" for the user button; null/undefined shows the role only. */
  userName?: string | null;
  pendingEvaluationCountPromise: Promise<number> | null;
  /** Top-bar bell with its panel (passed in from the layout); undefined shows the disabled bell. */
  notificationBell?: ReactNode;
};

export function AppNav({
  role,
  userName,
  pendingEvaluationCountPromise,
  notificationBell,
}: AppNavProps) {
  const pathname = usePathname() ?? "/";
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const asideRef = useRef<HTMLElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  // Efe rev48 / 22 Ara: "pinned" (default) keeps the desktop menu open beside the content;
  // "button": only the menu button opens and closes it.
  const sidebarMode = useSidebarMode();
  const pinned = sidebarMode === "pinned";
  const [buttonOpen, setButtonOpen] = useState(false);
  const isSidebarExpanded = sidebarExpanded({ pinned, buttonOpen });

  // Pinned: links, Esc and page changes never close it.
  const collapseSidebar = useCallback(() => {
    if (pinned) return;
    setButtonOpen(false);
  }, [pinned]);

  // The content sits beside the menu: the open menu's width when pinned, the rail's otherwise
  // (layout.tsx reads the width; desktop only). The fallback width is the pinned one (default).
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(SIDEBAR_RAIL_WIDTH_VAR, pinned ? PINNED_SIDEBAR_WIDTH : RAIL_SIDEBAR_WIDTH);
    return () => {
      root.style.removeProperty(SIDEBAR_RAIL_WIDTH_VAR);
    };
  }, [pinned]);

  function toggleSidebar() {
    setButtonOpen((open) => !open);
  }

  useEffect(() => {
    if (!isSidebarExpanded || pinned) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        // Keyboard users inside the menu land back on the button that opened it.
        const active = document.activeElement;
        if (active instanceof HTMLElement && asideRef.current?.contains(active)) toggleRef.current?.focus();
        collapseSidebar();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSidebarExpanded, pinned, collapseSidebar]);

  const groups = getNavGroupsForRole(role);
  const allItems = getNavItemsForRole(role);
  const mobileNav = getMobileNavForRole(role);
  const activeHref = findActiveNavHref(pathname, allItems);
  const mobileTitle = getMobilePageTitle(pathname, allItems);
  const homePath = getHomePath({ status: "ok", role });
  const breadcrumb = getBreadcrumb(pathname, groups);

  const hasMobileBottomNav = mobileNav.tabs.length > 0;
  const isMoreActive = mobileNav.moreItems.some((item) => item.href === activeHref);

  return (
    <div
      data-app-nav="sidebar"
      data-mobile-bottom-nav={hasMobileBottomNav ? "true" : "false"}
      className="contents"
    >
      {/* Blurred backdrop behind the expanded desktop sidebar; fades in lockstep with sidebar motion.
          Never with the pinned menu: it sits beside the content, nothing to cover or click away (rev48).
          Always rendered, so a device in the button mode gets the same markup before hydration. */}
      <div
        aria-hidden="true"
        data-sidebar-backdrop=""
        data-visible={isSidebarExpanded && !pinned ? "true" : "false"}
        onClick={collapseSidebar}
        className={cn(
          "fixed inset-0 z-[25] hidden bg-[var(--sidebar-backdrop)] backdrop-blur-[4px] transition-opacity lg:block",
          SIDEBAR_MOTION,
          isSidebarExpanded && !pinned ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      {/* Desktop sidebar (>=1024px): 72px icon rail, opens smoothly to 272px (Efe rev50: was 312px); a long label wraps instead of being cut */}
      <aside
        ref={asideRef}
        id={DESKTOP_SIDEBAR_ID}
        aria-label="Yan menü"
        data-expanded={isSidebarExpanded ? "true" : "false"}
        data-pinned={pinned ? "true" : "false"}
        // The inline script after the menu may close it before hydration (button mode).
        suppressHydrationWarning
        className={cn(
          "hidden border-r border-[var(--sidebar-hover)] bg-[var(--sidebar)] text-[var(--sidebar-foreground)] group/side lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-[72px] lg:flex-col lg:overflow-hidden lg:will-change-[width] lg:transition-[width,box-shadow] lg:data-[expanded=true]:w-[272px] lg:data-[expanded=true]:shadow-[var(--shadow-sidebar)] lg:data-[pinned=true]:shadow-none",
          SIDEBAR_MOTION,
        )}
      >
        {/* #236: the head is as high as the top bar (HEAD_BAND_HEIGHT), so their bottom lines meet. */}
        <div className={cn("relative flex shrink-0 items-center border-b border-[var(--sidebar-hover)]", HEAD_BAND_HEIGHT)}>
          <Link
            href={homePath}
            onClick={collapseSidebar}
            // The link name covers the logo and the wordmark below it (one name for screen readers).
            aria-label="Divizyon 360° Değerlendirme"
            className="relative flex h-full w-full items-center rounded-[var(--radius-button)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-default)]"
          >
            {/* Closed rail: the square Divizyon mark, centred; it fades out as the menu opens. */}
            <span
              aria-hidden="true"
              data-sidebar-mark="rail"
              className={cn(
                "pointer-events-none absolute top-1/2 left-4 inline-flex -translate-y-1/2 whitespace-nowrap transition-opacity group-data-[expanded=true]/side:opacity-0",
                SIDEBAR_MOTION,
              )}
            >
              <AppLogo variant="light" compact compactSize="md" />
            </span>
            {/* Open menu: the "Divizyon" logo with the "360° Değerlendirme" wordmark under it
                (Efe, 23 Ara: the wordmark left the top bar and became the logo's subtitle). */}
            <span
              aria-hidden="true"
              data-sidebar-wordmark=""
              className={cn(
                "flex w-[272px] shrink-0 -translate-x-1.5 flex-col items-start gap-1 pl-[26px] whitespace-nowrap opacity-0 transition-[opacity,transform] group-data-[expanded=true]/side:translate-x-0 group-data-[expanded=true]/side:opacity-100",
                SIDEBAR_MOTION,
              )}
            >
              <SidebarLogo />
              <Wordmark360 variant="sidebar" />
            </span>
          </Link>
        </div>

        {/* rev48: the pinned menu is always open, so no button. Hidden by CSS (not left out), so the
            pre-paint script can switch a button-mode device without the links jumping. */}
        <div className="shrink-0 px-3 pt-3 group-data-[pinned=true]/side:hidden">
          <SidebarToggle ref={toggleRef} expanded={isSidebarExpanded} onToggle={toggleSidebar} />
        </div>

        <nav aria-label="Ana menü" className="scrollbar-none flex flex-1 flex-col overflow-x-hidden overflow-y-auto px-3 py-3">
          <div className="flex flex-col">
            {groups.map((group, groupIndex) => (
              <div key={group.id} className="flex flex-col gap-0.5">
                {group.label ? (
                  <div
                    className={cn(
                      "relative flex items-end overflow-hidden",
                      groupIndex === 0 ? "h-5 pb-1" : "h-7 pb-1",
                    )}
                  >
                    {groupIndex > 0 ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute top-1/2 left-3 h-px w-6 -translate-y-1/2 bg-[var(--sidebar-hover)] transition-opacity group-data-[expanded=true]/side:opacity-0",
                          SIDEBAR_MOTION,
                        )}
                      />
                    ) : null}
                    <p
                      className={cn(
                        "w-[222px] shrink-0 -translate-x-1 pl-[14px] text-[11px] leading-4 font-semibold tracking-[0.12em] whitespace-nowrap text-[var(--sidebar-muted)] uppercase opacity-0 transition-[opacity,transform] group-data-[expanded=true]/side:translate-x-0 group-data-[expanded=true]/side:opacity-100",
                        SIDEBAR_MOTION,
                      )}
                    >
                      {group.label}
                    </p>
                  </div>
                ) : null}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeHref === item.href;
                  const showPendingBadge = Boolean(
                    item.showPendingBadge && pendingEvaluationCountPromise,
                  );

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={collapseSidebar}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        SIDEBAR_LINK_BASE,
                        // rev50: a little lower; grows for a label that wraps to two lines.
                        "min-h-10 w-full shrink-0 py-1.5 pr-3 pl-[14px] text-sm",
                        isActive
                          ? cn(SIDEBAR_LINK_ACTIVE, "before:-left-3")
                          : SIDEBAR_LINK_IDLE,
                      )}
                    >
                      <span className="flex min-w-0 flex-1 items-center overflow-hidden">
                        <span className="flex w-[222px] shrink-0 items-center gap-2.5">
                          <Icon
                            className="size-5 shrink-0 opacity-85"
                            aria-hidden="true"
                          />
                          <span
                            className={cn(
                              "min-w-0 flex-1 -translate-x-1 leading-tight [overflow-wrap:anywhere] opacity-0 transition-[opacity,transform] group-data-[expanded=true]/side:translate-x-0 group-data-[expanded=true]/side:opacity-100",
                              SIDEBAR_MOTION,
                            )}
                          >
                            {item.label}
                          </span>
                          {showPendingBadge && pendingEvaluationCountPromise ? (
                            <PendingCountBadge
                              countPromise={pendingEvaluationCountPromise}
                              variant="sidebar"
                            />
                          ) : null}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>

      </aside>
      {/* Efe (22 Ara): before the first paint, a device in the button mode closes the menu the server
          rendered open (the default), so it does not flash open until hydration. */}
      <script dangerouslySetInnerHTML={{ __html: sidebarCloseScript(DESKTOP_SIDEBAR_ID) }} />

      {/* Tablet collapsed icon rail (640-1023px) */}
      <Tooltip.Provider delay={200}>
        <aside
          aria-label="Yan menü"
          className="hidden bg-[var(--sidebar)] text-[var(--sidebar-foreground)] sm:fixed sm:inset-y-0 sm:left-0 sm:z-30 sm:flex sm:w-[72px] sm:flex-col lg:hidden"
        >
          <div className={cn("flex shrink-0 items-center justify-center border-b border-[var(--sidebar-hover)]", HEAD_BAND_HEIGHT)}>
            <Link
              href={homePath}
              aria-label="360° Değerlendirme"
              className={cn(
                "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-button)] px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]",
                MENU_WORDMARK_BASE,
              )}
            >
              {/* The square Divizyon mark, the same as on the closed desktop menu. */}
              <AppLogo variant="light" compact compactSize="md" />
            </Link>
          </div>

          <nav
            aria-label="Ana menü"
            className="scrollbar-none flex flex-1 flex-col items-center gap-2 overflow-y-auto px-2 py-2"
          >
            {groups.map((group, groupIndex) => (
              <div
                key={group.id}
                className={cn(
                  "flex w-full flex-col items-center gap-1",
                  groupIndex > 0 && "border-t border-[var(--sidebar-foreground)]/15 pt-2",
                )}
              >
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeHref === item.href;
                  const showPendingBadge = Boolean(
                    item.showPendingBadge && pendingEvaluationCountPromise,
                  );

                  return (
                    <Tooltip.Root key={item.href}>
                      <Tooltip.Trigger
                        render={
                          <Link
                            href={item.href}
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              SIDEBAR_LINK_BASE,
                              "size-11 justify-center",
                              isActive
                                ? cn(SIDEBAR_LINK_ACTIVE, "before:-left-[14px]")
                                : SIDEBAR_LINK_IDLE,
                            )}
                          >
                            <span className="sr-only">{item.label}</span>
                            <Icon className="size-5 shrink-0" aria-hidden="true" />
                            {showPendingBadge && pendingEvaluationCountPromise ? (
                              <PendingCountBadge
                                countPromise={pendingEvaluationCountPromise}
                                variant="rail"
                              />
                            ) : null}
                          </Link>
                        }
                      />
                      <Tooltip.Portal>
                        <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
                          <Tooltip.Popup className="rounded-[var(--radius-button)] border border-[var(--sidebar-foreground)]/15 bg-[var(--bg-inverse)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-on-inverse)]">
                            {item.label}
                            {showPendingBadge && pendingEvaluationCountPromise ? (
                              <PendingCountBadge
                                countPromise={pendingEvaluationCountPromise}
                                variant="tooltip-suffix"
                              />
                            ) : null}
                          </Tooltip.Popup>
                        </Tooltip.Positioner>
                      </Tooltip.Portal>
                    </Tooltip.Root>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="flex justify-center border-t border-[var(--sidebar-foreground)]/15 p-3">
            <Tooltip.Root>
              <Tooltip.Trigger render={<SignOutButton appearance="sidebar-icon" />} />
              <Tooltip.Portal>
                <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
                  <Tooltip.Popup className="rounded-[var(--radius-button)] border border-[var(--sidebar-foreground)]/15 bg-[var(--bg-inverse)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-on-inverse)]">
                    Çıkış yap
                  </Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </Tooltip.Root>
          </div>
        </aside>
      </Tooltip.Provider>

      {/* Mobile top bar (<640px) */}
      <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 sm:hidden">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={homePath}
            aria-label="360° Değerlendirme"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
          >
            <AppLogo variant="light" compact compactSize="md" />
            {/* Efe (23 Ara): no menu on phones, so the compact "360°" sits beside the mark. */}
            <Wordmark360 variant="compact" className="text-[17px]" />
          </Link>
          <span className="truncate font-heading text-sm font-semibold text-[var(--text-primary)]">
            {mobileTitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <ThemeToggle />
          {notificationBell}
          <Popover.Root open={mobileProfileOpen} onOpenChange={setMobileProfileOpen}>
          <Popover.Trigger
            aria-label="Profil menüsü"
            className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] focus-visible:shadow-[0_0_0_1px_var(--text-primary)]"
          >
            <span className="inline-flex size-10 items-center justify-center rounded-full bg-[var(--bg-inverse)] text-[var(--text-on-inverse)]">
              <User className="size-5" aria-hidden="true" />
            </span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner side="bottom" align="end" sideOffset={8} className="z-50">
              <Popover.Popup className="flex w-52 flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-3 text-[var(--text-primary)] outline-none">
                <div className="border-b border-[var(--border-default)] pb-2">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">Rol</p>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {ROLE_DISPLAY_LABELS[role]}
                  </p>
                </div>
                <Link
                  href="/profilim"
                  onClick={() => setMobileProfileOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-[var(--radius-button)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
                >
                  <UserRound className="size-4" aria-hidden="true" /> Profilim
                </Link>
                <Link
                  href="/ayarlar"
                  onClick={() => setMobileProfileOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-[var(--radius-button)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
                >
                  <SlidersHorizontal className="size-4" aria-hidden="true" /> Ayarlar
                </Link>
                <SignOutButton className="min-h-11 w-full justify-start" />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
        </div>
      </header>

      {/* Top bar (>=640px): theme, bell and profile on the right, breadcrumb for screen readers.
          Efe (23 Ara): as high as the side menu's head, with its bottom line on the same line. The
          wordmark is not here: it is under the logo in the desktop menu and "360°" heads the tablet rail. */}
      <header
        data-app-topbar
        className={cn(
          "relative z-20 hidden w-full border-b border-[var(--border-default)] sm:block sm:pl-[72px] lg:pl-[var(--sidebar-rail-width,272px)] lg:transition-[padding-left]",
          // The line is inside the band (border-box), like the side menu's head.
          HEAD_BAND_HEIGHT,
          SIDEBAR_MOTION,
        )}
      >
        {/* Same box as <main> (layout.tsx): centred 1440px column right of the 72px rail (Efe rev19). */}
        <div
          data-app-topbar-row=""
          className="mx-auto flex h-full w-full max-w-[1440px] items-center gap-4 px-6 lg:px-10"
      >
        {/* Prototype has no visible breadcrumb; kept for screen readers. */}
        <nav aria-label="Konum" className="sr-only">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm">
            {breadcrumb?.group ? (
              <>
                <li className="text-[var(--text-secondary)]">{breadcrumb.group}</li>
                <li aria-hidden="true" className="text-[var(--text-secondary)]">
                  <ChevronRight className="size-3.5" />
                </li>
              </>
            ) : null}
            <li aria-current="page" className="font-semibold text-[var(--text-primary)]">
              {breadcrumb?.page ?? "360° Değerlendirme"}
            </li>
          </ol>
        </nav>
        {/* Efe (22-23 Ara): no wordmark here any more; the page title (h1) sits in this band on the
            left (layout.tsx). Bell, theme and profile stay on the right. */}
        {/* The bell comes from the layout; without it the disabled prototype bell shows.
            Efe (21 Ara): the top-bar search box was removed. */}
        <div className="ml-auto flex items-center gap-1.5">
          <ThemeToggle />
          {notificationBell ?? (
            <button
              type="button"
              disabled
              title="Yakında"
              aria-label="Bildirimler (yakında)"
              className="inline-flex size-10 cursor-not-allowed items-center justify-center rounded-[var(--radius-button)] text-[var(--text-secondary)] opacity-60"
            >
              <Bell className="size-[18px]" aria-hidden="true" />
            </button>
          )}
          <UserMenu role={role} userName={userName ?? null} />
        </div>
        </div>
      </header>

      {/* Mobile bottom tab bar (<640px) */}
      {hasMobileBottomNav ? (
        <nav
          aria-label="Alt menü"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-default)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] sm:hidden"
        >
          <div className="flex items-stretch">
            {mobileNav.tabs.map((item) => {
              const Icon = item.icon;
              const isActive = activeHref === item.href;
              const showBadge = Boolean(
                item.showPendingBadge && pendingEvaluationCountPromise,
              );

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-label={item.label}
                  title={item.label}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-start gap-1 border-t-[3px] px-0.5 pt-2 pb-1.5 text-center text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-default)]",
                    isActive
                      ? "border-t-[var(--accent-default)] text-[var(--text-primary)]"
                      : "border-t-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <span className="relative inline-flex items-center justify-center">
                    <Icon className="size-5" aria-hidden="true" />
                    {showBadge && pendingEvaluationCountPromise ? (
                      <PendingCountBadge
                        countPromise={pendingEvaluationCountPromise}
                        variant="mobile"
                      />
                    ) : null}
                  </span>
                  <span className="w-full break-words leading-tight text-balance">
                    {item.mobileLabel ?? item.label}
                  </span>
                </Link>
              );
            })}

            {mobileNav.moreItems.length > 0 ? (
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-expanded={moreOpen}
                aria-haspopup="dialog"
                className={cn(
                  "flex min-h-14 min-w-0 flex-1 cursor-pointer flex-col items-center justify-start gap-1 border-t-[3px] px-0.5 pt-2 pb-1.5 text-center text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-default)]",
                  isMoreActive
                    ? "border-t-[var(--accent-default)] text-[var(--text-primary)]"
                    : "border-t-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                )}
              >
                <MoreHorizontal className="size-5" aria-hidden="true" />
                <span className="w-full break-words leading-tight">Diğer</span>
              </button>
            ) : null}
          </div>
        </nav>
      ) : null}

      {/* Mobile "Diğer" bottom sheet */}
      {mobileNav.moreItems.length > 0 ? (
        <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
          <DialogPopup placement="bottom">
            <DialogHeader>
              {/* Efe (22 Ara): on phones the wordmark shows when this menu opens (no side menu there). */}
              <span aria-hidden="true" data-sheet-wordmark="" className="inline-flex">
                <Wordmark360 subtitle="always" className="text-[22px] lg:text-[22px]" />
              </span>
              <DialogTitle>Diğer sayfalar</DialogTitle>
            </DialogHeader>
            <nav aria-label="Diğer menü öğeleri" className="mt-4 flex flex-col gap-1">
              {mobileNav.moreItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeHref === item.href;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-[var(--radius-button)] border-l-[3px] px-3 py-2 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]",
                      isActive
                        ? "border-l-[var(--accent-default)] bg-[var(--accent-subtle)] font-semibold text-[var(--text-primary)]"
                        : "border-l-transparent font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </DialogPopup>
        </Dialog>
      ) : null}
    </div>
  );
}

/**
 * Prototype ROLES colours for the avatar (pe amber, dir blue, men lavender, kat green),
 * approximated with globals.css tones; there is no lavender token, so the mentor uses warning.
 */
export const ROLE_AVATAR_TONES: Record<Role, Tone> = {
  program_ekibi: "accent",
  direktor: "info",
  mentor: "warning",
  katilimci: "success",
};

/** "Elif Kaya" -> "EK"; without a name, the first letter of the role. */
export function userInitials(userName: string | null, role: Role): string {
  const source = userName?.trim() || ROLE_DISPLAY_LABELS[role];
  return source
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, userName ? 2 : 1)
    .map((part) => part.charAt(0).toLocaleUpperCase("tr"))
    .join("");
}

/** Top-right user button (prototype): avatar, name, role; menu with Profilim and Ayarlar links and Çıkış yap. */
function UserMenu({ role, userName }: { role: Role; userName: string | null }) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label="Kullanıcı menüsü"
        className="ml-1 inline-flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-button)] py-[5px] pr-2.5 pl-[5px] text-left text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:shadow-[var(--shadow-rest)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] data-[popup-open]:bg-[var(--accent-subtle)]"
      >
        <span
          aria-hidden="true"
          style={{ background: `var(--avatar-${role})` }}
          className="inline-flex size-[34px] items-center justify-center rounded-full border-2 border-[var(--bg-surface)] text-xs font-semibold text-[var(--avatar-text)]"
        >
          {userInitials(userName, role)}
        </span>
        <span className="hidden leading-tight lg:block">
          <b className="block text-sm font-semibold text-[var(--text-primary)]">
            {userName ?? ROLE_DISPLAY_LABELS[role]}
          </b>
          <span className="block text-xs text-[var(--text-secondary)]">{ROLE_DISPLAY_LABELS[role]}</span>
        </span>
        <ChevronDown className="size-[15px]" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Popover.Popup className="flex w-60 flex-col rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-primary)] shadow-[var(--shadow-pop)] outline-none">
            <div className="px-3 pt-1.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-[var(--text-secondary)] uppercase">
              Rol
            </div>
            <p className="flex items-center gap-2 px-3 py-2 text-sm font-semibold">
              <User className="size-4" aria-hidden="true" />
              {ROLE_DISPLAY_LABELS[role]}
            </p>
            <hr className="my-1 border-[var(--border-default)]" />
            <Link
              href="/profilim"
              onClick={() => setOpen(false)}
              className="flex min-h-9 items-center gap-2.5 rounded-[var(--radius-button)] px-3 text-left text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
            >
              <UserRound className="size-4" aria-hidden="true" /> Profilim
            </Link>
            <Link
              href="/ayarlar"
              onClick={() => setOpen(false)}
              className="flex min-h-9 items-center gap-2.5 rounded-[var(--radius-button)] px-3 text-left text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" /> Ayarlar
            </Link>
            <hr className="my-1 border-[var(--border-default)]" />
            <SignOutButton className="w-full justify-start text-[var(--status-error-fg)]" />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
