"use client";

import { useState, type PointerEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Put on any chart mark inside a TipArea; lines are separated with "\n", the first one is the heading. */
export type TipProps = { "data-tip": string };
export const tip = (...lines: string[]): TipProps => ({ "data-tip": lines.join("\n") });

/**
 * One tooltip for all marks of a chart (text only). It repeats what the labels, the table or the list
 * already say, so touch and keyboard users miss nothing.
 */
export function TipArea({ children, className }: { children: ReactNode; className?: string }) {
  const [shown, setShown] = useState<{ x: number; y: number; lines: string[] } | null>(null);

  function onPointerMove(event: PointerEvent) {
    const text = (event.target as Element).closest("[data-tip]")?.getAttribute("data-tip");
    setShown(text ? { x: event.clientX, y: event.clientY, lines: text.split("\n") } : null);
  }

  return (
    <div className={cn("min-w-0", className)} onPointerMove={onPointerMove} onPointerLeave={() => setShown(null)}>
      {children}
      {shown ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-50 max-w-64 -translate-x-1/2 -translate-y-full rounded-[var(--radius-card)] bg-[var(--bg-inverse)] px-3 py-2 text-xs leading-normal text-[var(--text-on-inverse)] tabular-nums shadow-[var(--shadow-pop)]"
          style={{ left: `clamp(8.5rem, ${shown.x}px, calc(100vw - 8.5rem))`, top: Math.max(96, shown.y - 12) }}
        >
          {shown.lines.map((line, index) => (
            <p key={index} className={index === 0 ? "font-semibold" : undefined}>
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
