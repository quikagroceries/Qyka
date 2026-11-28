'use client';

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/ui/Icon";

// One reusable focused-modal shell: blurred/dimmed backdrop, bottom sheet on
// mobile, centered card on desktop (matches the app's card look - white,
// rounded-2xl, shadow-card). Omit `onClose` to make the modal only
// closeable via an explicit in-modal action (e.g. the agent-selection
// modal, which must be resolved via Accept/See another, not dismissed) -
// when provided, backdrop click and Escape both dismiss.
//
// It is drawn straight into <body> (a portal), not where it's used: the page
// content animates in with a transform, and a `position: fixed` element inside
// a transformed ancestor is positioned against THAT, not the screen - so a tall
// dialog got centred on the (taller) page and its buttons landed below the fold.
function Modal({ open, onClose, title, children, className = "" }: any) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open || !onClose) return;
    function handleKey(e) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1900] flex items-end justify-center bg-ink/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          "w-full max-w-md animate-fade-up rounded-t-3xl bg-surface p-5 shadow-card sm:rounded-3xl " +
          className
        }
      >
        {(title || onClose) && (
          <div className="mb-3 flex items-center justify-between">
            {title ? <p className="text-lg font-bold text-ink">{title}</p> : <span />}
            {onClose && (
              <button
                onClick={onClose}
                aria-label="Close"
                className="-m-2 flex h-9 w-9 items-center justify-center rounded-full text-faint hover:bg-sunken"
              >
                <Icon name="close" className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export default Modal;
