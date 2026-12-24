"use client";

import { X } from "lucide-react";
import { useDragControls } from "motion/react";
import * as m from "motion/react-m";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { useModalBehaviour } from "./Dialog";

/**
 * A panel for forms, details and menus. On a phone it is a sheet that rises from the bottom, within
 * reach of the thumb, and can be pulled down by its top; from tablets up it stands at the side.
 * Same behaviour as Dialog: focus trap, Escape, focus return, a tap beside it closes.
 */
export function Drawer({
  open,
  onClose,
  title,
  closeLabel,
  children,
  side = "right",
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: React.ReactNode;
  side?: "left" | "right";
  className?: string;
}) {
  const titleId = useId();
  const { ref, onKeyDown } = useModalBehaviour(open, onClose);
  const drag = useDragControls();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-dialog bg-navy-900/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <m.div
        ref={ref}
        drag="y"
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 1 }}
        onDragEnd={(_, info) => (info.offset.y > 120 || info.velocity.y > 600) && onClose()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cn(
          "drawer-in absolute inset-x-0 bottom-0 flex max-h-[90dvh] flex-col overflow-y-auto overscroll-contain rounded-t-xl bg-surface sm:inset-x-auto sm:inset-y-0 sm:max-h-none sm:w-[min(22rem,100vw)] sm:rounded-none sm:pt-[var(--safe-area-inset-top,env(safe-area-inset-top))] pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom))] shadow-3",
          side === "right" ? "sm:right-0" : "sm:left-0",
          className,
        )}
      >
        <div
          onPointerDown={(e) => {
            const sheet = window.matchMedia?.("(max-width: 639px)").matches;
            if (sheet && !(e.target as HTMLElement).closest("button")) drag.start(e);
          }}
          className="sticky top-0 z-10 flex touch-none items-center justify-between border-b border-line bg-surface px-4 pb-2 pt-5 sm:touch-auto sm:py-3"
        >
          <span aria-hidden className="absolute left-1/2 top-2 h-1.5 w-11 -translate-x-1/2 rounded-full bg-line-strong/50 sm:hidden" />
          <h2 id={titleId} className="text-h3 text-navy-900">
            {title}
          </h2>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-mint-100 hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="flex-1 p-4">{children}</div>
      </m.div>
    </div>
  );
}
