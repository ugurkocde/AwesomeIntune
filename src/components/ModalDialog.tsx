"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

interface ModalDialogProps {
  titleId: string;
  onClose: () => void;
  className: string;
  children: ReactNode;
}

/** Mount only while open. The browser handles the top layer, inert background,
 * and focus restoration to the triggering control. */
export function ModalDialog({
  titleId,
  onClose,
  className,
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    dialog.showModal();
    // A scrollable panel can otherwise take focus before its close button.
    dialog.querySelector("button")?.focus({ preventScroll: true });
    root.style.overflow = "hidden";

    return () => {
      root.style.overflow = previousOverflow;
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`fixed max-h-none max-w-full overflow-hidden border-0 bg-transparent p-0 text-[var(--text-primary)] backdrop:bg-black/60 backdrop:backdrop-blur-sm ${className}`}
    >
      {children}
    </dialog>
  );
}
