"use client";

// TEMPORARY: demo sign-in for POs, to be removed before the showcase.
// Segment control "Program ekibi · Katılımcı · Değerlendiren" (034). A segment
// signs in with that role's demo account through the existing demoLoginAction
// (no new auth logic), then opens the role's page. The selected segment is the
// role of the current session; pressing it again does nothing.
import { useState } from "react";
import { useRouter } from "next/navigation";

import { StatusMessage } from "@/components/ui/status-message";
import { cn } from "@/lib/utils";

import { demoLoginAction } from "./actions";
import {
  ROLE_SWITCHER_OPTIONS,
  runRoleSwitch,
  selectedSwitcherRole,
  type RoleSwitcherRole,
} from "./role-switcher-options";

const RAIL_CLASS =
  "inline-flex gap-1 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-muted)] p-1";

function segmentClass(selected: boolean): string {
  return cn(
    "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-button)] px-4 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] disabled:cursor-not-allowed disabled:opacity-60",
    selected
      ? "bg-[var(--accent-default)] font-semibold text-[var(--text-on-accent)] shadow-[var(--shadow-rest)]"
      : "bg-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
  );
}

export function RoleSwitcherButtons({
  currentRole,
  className,
}: {
  currentRole: RoleSwitcherRole | null;
  className?: string;
}) {
  const router = useRouter();
  const [pendingRole, setPendingRole] = useState<RoleSwitcherRole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selected = selectedSwitcherRole(currentRole);

  async function switchTo(role: RoleSwitcherRole) {
    if (role === selected || pendingRole !== null) return;
    setError(null);
    setPendingRole(role);
    const message = await runRoleSwitch(role, {
      login: demoLoginAction,
      navigate: (path) => {
        router.replace(path);
        router.refresh();
      },
    });
    // On success the segments stay locked while the new page loads; RoleSwitcher
    // keys this component by role, so the new role's render starts unlocked.
    if (message === null) return;
    setError(message);
    setPendingRole(null);
  }

  return (
    <div className={cn("flex flex-col items-end gap-2", className)}>
      <div role="group" aria-label="Rol görünümü (demo hesap)" className={RAIL_CLASS}>
        {ROLE_SWITCHER_OPTIONS.map((option) => {
          const isSelected = option.role === selected;
          return (
            <button
              key={option.role}
              type="button"
              aria-pressed={isSelected}
              aria-busy={pendingRole === option.role || undefined}
              disabled={pendingRole !== null && !isSelected}
              onClick={() => switchTo(option.role)}
              className={segmentClass(isSelected)}
            >
              {pendingRole === option.role ? "Geçiliyor…" : option.label}
            </button>
          );
        })}
      </div>
      {error && (
        <StatusMessage variant="error" appearance="box">
          {error}
        </StatusMessage>
      )}
    </div>
  );
}
