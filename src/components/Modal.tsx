import { useEffect, useState, type ReactNode } from "react";
import { prefersReducedMotion } from "../lib/motion";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  className?: string;
  label?: string;
  dismissable?: boolean;
  children: ReactNode;
}

const EXIT_MS = 180;

export function Modal({ open, onClose, className = "", label, dismissable = true, children }: ModalProps) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    if (prefersReducedMotion()) {
      setMounted(false);
      return;
    }
    setClosing(true);
    const timer = window.setTimeout(() => {
      setClosing(false);
      setMounted(false);
    }, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  if (!mounted) return null;

  return (
    <div
      className={`modal-overlay${closing ? " is-closing" : ""}`}
      onClick={dismissable ? onClose : undefined}
    >
      <div
        className={`modal ${className}${closing ? " is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
