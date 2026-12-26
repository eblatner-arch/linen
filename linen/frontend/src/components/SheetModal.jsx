import React, { useEffect, useRef, useState } from 'react';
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
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const bodyRef = useRef(null);
  const dragRef = useRef({ active: false, fromBody: false, startY: 0, startTime: 0, dy: 0 });
  const hasTopActions = Boolean(primaryLabel && onPrimary);
  const useFullHeight = fullHeightMobile || hasTopActions;

  useEffect(() => {
    if (!open) {
      setVp(null);
      setDragY(0);
      setIsDragging(false);
      return;
    }

    // iOS-proof background scroll lock
    const scrollY = window.scrollY;
    const prevStyles = {
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      right: document.body.style.right,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
    };
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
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
      document.body.style.position = prevStyles.position;
      document.body.style.top = prevStyles.top;
      document.body.style.left = prevStyles.left;
      document.body.style.right = prevStyles.right;
      document.body.style.width = prevStyles.width;
      document.body.style.overflow = prevStyles.overflow;
      window.scrollTo(0, scrollY);
      window.removeEventListener('keydown', onKey);
      if (vv) {
        vv.removeEventListener('resize', syncViewport);
        vv.removeEventListener('scroll', syncViewport);
      }
      setVp(null);
      setDragY(0);
      setIsDragging(false);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    const target = e.target;
    if (target.closest?.('button, input, textarea, select, a')) return;
    const inHeader = Boolean(target.closest?.('.sheet-grab, .modal-head'));
    const inBody = Boolean(target.closest?.('.modal-body'));
    if (inHeader) {
      dragRef.current = {
        active: true,
        fromBody: false,
        startY: touch.clientY,
        startTime: Date.now(),
        dy: 0,
      };
    } else if (inBody && bodyRef.current && bodyRef.current.scrollTop <= 0) {
      dragRef.current = {
        active: true,
        fromBody: true,
        startY: touch.clientY,
        startTime: Date.now(),
        dy: 0,
      };
    } else {
      dragRef.current.active = false;
    }
  };

  const handleTouchMove = (e) => {
    const d = dragRef.current;
    if (!d.active) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const dy = touch.clientY - d.startY;
    if (d.fromBody && (dy < 0 || (bodyRef.current && bodyRef.current.scrollTop > 0))) {
      d.active = false;
      setIsDragging(false);
      setDragY(0);
      return;
    }
    if (dy > 0) {
      d.dy = dy;
      setIsDragging(true);
      setDragY(dy);
    }
  };

  const handleTouchEnd = () => {
    const d = dragRef.current;
    if (!d.active) return;
    const elapsed = Math.max(1, Date.now() - d.startTime);
    const vel = d.dy / elapsed;
    const shouldClose = d.dy > 90 || (d.dy > 45 && vel > 0.45);
    d.active = false;
    d.dy = 0;
    setIsDragging(false);
    setDragY(0);
    if (shouldClose) {
      onClose?.();
    }
  };

  const kbHeight = vp?.keyboardOpen ? vp.keyboardHeight : 0;
  const sheetStyle = {
    ...(maxWidth ? { maxWidth } : {}),
    ...(useFullHeight
      ? { '--kb-height': `${kbHeight}px` }
      : vp?.keyboardOpen
        ? { maxHeight: `${Math.max(220, vp.height - 68)}px` }
        : {}),
    ...(dragY > 0 ? { transform: `translateY(${dragY}px)` } : {}),
    transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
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
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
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
        <div ref={bodyRef} className="modal-body">{children}</div>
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
