'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useBodyScrollLock } from '../../lib/hooks';
import { useApp } from '../providers/AppProvider';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  variant?: 'sheet' | 'center';
  headerRight?: ReactNode;
  hideClose?: boolean;
  className?: string;
  labelledBy?: string;
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  variant = 'sheet',
  headerRight,
  hideClose = false,
  className = '',
}: SheetProps) {
  const { t } = useApp();
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const timer = window.setTimeout(() => {
      if (!panel) return;
      const focusable = panel.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      (focusable ?? panel).focus({ preventScroll: true });
    }, 40);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const nodes = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
      const restore = restoreFocusRef.current;
      if (restore && typeof restore.focus === 'function') {
        window.setTimeout(() => restore.focus({ preventScroll: true }), 0);
      }
    };
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="sheet-root">
          <motion.div
            className="sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="sheet-positioner" data-variant={variant}>
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label={typeof title === 'string' ? title : undefined}
              tabIndex={-1}
              className={`sheet-panel ${className}`}
              data-variant={variant}
              initial={variant === 'center' ? { opacity: 0, scale: 0.95, y: 8 } : { y: '100%' }}
              animate={variant === 'center' ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
              exit={variant === 'center' ? { opacity: 0, scale: 0.96, y: 6 } : { y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 340, mass: 0.85 }}
            >
              {variant === 'sheet' && <div className="sheet-grabber" aria-hidden="true" />}
              {(title || !hideClose) && (
                <div className="sheet-header">
                  {title ? (
                    typeof title === 'string' ? (
                      <h2 className="sheet-title">{title}</h2>
                    ) : (
                      title
                    )
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1.5">
                    {headerRight}
                    {!hideClose && (
                      <button type="button" className="icon-btn !h-9 !w-9 !rounded-xl" onClick={onClose} aria-label={t('common.close')}>
                        <X size={17} />
                      </button>
                    )}
                  </div>
                </div>
              )}
              <div className="sheet-body no-scrollbar">{children}</div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet open={open} onClose={onCancel} title={title} variant="center" hideClose>
      <div className="px-1 pb-5">
        <p className="text-[13.5px] leading-relaxed text-[#c9beaf]">{body}</p>
        <div className="mt-5 flex flex-col-reverse gap-2.5">
          <button type="button" className="btn btn-secondary w-full" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn w-full ${tone === 'danger' ? 'btn-primary' : 'btn-gold'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
