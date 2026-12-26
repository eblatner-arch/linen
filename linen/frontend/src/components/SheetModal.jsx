import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export function SheetModal({
  open,
  onClose,
  title,
  children,
  footer,
  maxWidth,
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  fullHeightMobile = false,
}) {
  const [vp, setVp] = useState(null); // { height, keyboardHeight, keyboardOpen }
  const hasTopActions = Boolean(primaryLabel && onPrimary);
  const useFullHeight = fullHeightMobile || hasTopActions;

  useEffect(() => {
    if (!open) {
      setVp(null);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);

    const vv = window.visualViewport;
    const syncViewport = () => {
      if (!vv) return;
      const keyboardHeight = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setVp({
        height: Math.round(vv.height),
        keyboardHeight,
        keyboardOpen: keyboardHeight > 80,
      });
    };
    if (vv) {
      syncViewport();
      vv.addEventListener('resize', syncViewport);
      vv.addEventListener('scroll', syncViewport);
    }

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      if (vv) {
        vv.removeEventListener('resize', syncViewport);
        vv.removeEventListener('scroll', syncViewport);
      }
      setVp(null);
    };
  }, [open, onClose]);

  if (!open) return null;

  const kbHeight = vp?.keyboardOpen ? vp.keyboardHeight : 0;
  const sheetStyle = {
    ...(maxWidth ? { maxWidth } : {}),
    ...(useFullHeight
      ? { '--kb-height': `${kbHeight}px` }
      : vp?.keyboardOpen
        ? { maxHeight: `${Math.max(220, vp.height - 68)}px` }
        : {}),
  };

  return (
    <div
      className={`modal-backdrop${vp?.keyboardOpen ? ' keyboard-open' : ''}`}
      style={
        !useFullHeight && vp?.keyboardOpen
          ? { paddingBottom: `${vp.keyboardHeight + 54}px` }
          : undefined
      }
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        className={`modal-sheet${hasTopActions ? ' has-mobile-top-actions' : ''}`}
        style={Object.keys(sheetStyle).length ? sheetStyle : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sheet-grab" aria-hidden="true" />
        <div className="modal-head">
          {hasTopActions ? (
            <>
              <button type="button" className="modal-head-cancel" onClick={onClose}>
                Cancel
              </button>
              <h2 className="modal-title">{title}</h2>
              <button
                type="button"
                className="btn btn-primary btn-sm modal-head-primary"
                disabled={primaryDisabled}
                onClick={onPrimary}
              >
                {primaryLabel}
              </button>
              <button type="button" className="icon-btn modal-head-close" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </>
          ) : (
            <>
              <h2 className="modal-title">{title}</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}) {
  return (
    <SheetModal
      open={open}
      onClose={onCancel}
      title={title}
      maxWidth={400}
      footer={
        <>
          <button type="button" className="btn btn-soft" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${destructive ? 'btn-danger-soft' : 'btn-primary'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, color: 'var(--ink-soft)', lineHeight: 1.55 }}>{message}</p>
    </SheetModal>
  );
}
