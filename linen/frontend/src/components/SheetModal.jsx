import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export function SheetModal({ open, onClose, title, children, footer, maxWidth }) {
  const [vp, setVp] = useState(null); // { height, offsetTop, keyboardOpen }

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
      setVp({
        height: Math.round(vv.height),
        width: Math.round(vv.width),
        offsetTop: Math.round(vv.offsetTop),
        offsetLeft: Math.round(vv.offsetLeft),
        keyboardOpen: window.innerHeight - vv.height > 120,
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

  const sheetStyle = {
    ...(maxWidth ? { maxWidth } : {}),
    ...(vp?.keyboardOpen ? { maxHeight: `${Math.max(200, vp.height - 14)}px` } : {}),
  };

  return (
    <div
      className={`modal-backdrop${vp?.keyboardOpen ? ' keyboard-open' : ''}`}
      style={
        vp
          ? {
              top: `${vp.offsetTop}px`,
              left: `${vp.offsetLeft}px`,
              width: `${vp.width}px`,
              height: `${vp.height}px`,
              right: 'auto',
              bottom: 'auto',
            }
          : undefined
      }
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        className="modal-sheet"
        style={Object.keys(sheetStyle).length ? sheetStyle : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sheet-grab" aria-hidden="true" />
        <div className="modal-head">
          <h2 className="modal-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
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
