import type { Metadata } from "next";
import { Inter, Manrope } from "next/font/google";
import { Suspense } from "react";

import { getAssignedEvaluations } from "@/features/evaluation/get-assigned-evaluations";
import { AppShellFallback } from "@/features/login/app-shell-fallback";
import { THEME_INIT_SCRIPT } from "@/features/login/theme";
import { AppShell } from "@/features/login/top-nav";
import { getUnreadNotificationCount } from "@/features/notifications/data";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { NotificationBellProvider } from "@/features/notifications/notification-bell-provider";
import { SIDEBAR_INIT_SCRIPT } from "@/lib/sidebar-mode";
import { cn } from "@/lib/utils";
import "./globals.css";

/**
 * Efe (23 Ara): every page's title (its one h1, PageHeader or not) sits in the 64px top band, at the
 * content's left edge, vertically centred like the side menu's wordmark; theme, bell and profile stay
 * on the right. Only with the side menu (>=640px); phones keep the title in the content (they have
 * their own top bar). Pure CSS on <main> (the h1's containing block), so the title is in the band
 * on the first paint, with no hydration step. The title is placed above the top bar (z 21 > 20) and
 * below the open menu's backdrop (25) and the menu (30); a long title is cut with an ellipsis before
 * the icons. Actions next to the title stay in the content.
 */
// Full class names (Tailwind only sees literal names): "only with the side menu, >=640px".
const PAGE_TITLE_IN_BAND = [
  "relative",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:absolute",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:top-[-4rem]",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:z-[21]",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:block",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:h-16",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:text-h1",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:leading-[4rem]",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:truncate",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:whitespace-nowrap",
  "group-has-[[data-app-nav=sidebar]]/shell:sm:[&_h1]:max-w-[calc(100%-14rem)]",
  "group-has-[[data-app-nav=sidebar]]/shell:lg:[&_h1]:max-w-[calc(100%-26rem)]",
].join(" ");

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "latin-ext"],
  weight: ["600", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "360° Değerlendirme",
  description: "360 derece değerlendirme uygulaması",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className={`${inter.variable} ${manrope.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Efe rev48 / 22 Ara: the menu width before first paint (pinned by default; button mode narrows), so the content does not jump. */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-[var(--radius-button)] focus:bg-[var(--bg-inverse)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--text-on-inverse)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--accent-default)]"
        >
          İçeriğe atla
        </a>
        <div className="group/shell flex min-h-screen flex-1 flex-col">
          <Suspense fallback={<AppShellFallback />}>
            <AppShell
              loadAssignedEvaluations={getAssignedEvaluations}
              notificationBell={<NotificationBell />}
              withNotifications={(nav) => (
                <NotificationBellProvider initialUnreadCount={getUnreadNotificationCount()}>{nav}</NotificationBellProvider>
              )}
            />
          </Suspense>
          <div className="flex flex-1 flex-col group-has-[[data-app-nav=sidebar]]/shell:sm:pl-[72px] group-has-[[data-app-nav=sidebar]]/shell:lg:pl-[var(--sidebar-rail-width,272px)] lg:transition-[padding-left] duration-[420ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none">
            <main
              id="main"
              tabIndex={-1}
              className={cn(
                PAGE_TITLE_IN_BAND,
                "flex w-full max-w-[1440px] flex-1 flex-col px-4 py-4 outline-none sm:px-6 sm:pt-2.5 sm:pb-12 lg:px-10 lg:pb-16 mx-auto group-has-[[data-mobile-bottom-nav=true]]/shell:pb-[calc(5rem+env(safe-area-inset-bottom))] group-has-[[data-mobile-bottom-nav=true]]/shell:sm:pb-6 group-has-[[data-mobile-bottom-nav=true]]/shell:lg:pb-8",
              )}
            >
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
