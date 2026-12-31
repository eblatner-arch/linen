import React from 'react';
import { CalendarArrowUp, Check, Focus, RefreshCw, Timer } from 'lucide-react';
import { SheetModal } from './SheetModal.jsx';

const ENERGY_LABEL = {
  low: 'Low Battery',
  medium: 'Steady',
  high: 'In the Zone',
};

export default function PickOneModal({
  open,
  loading,
  item,
  onClose,
  onTryAnother,
  onStartTimer,
  onFocusOneThing,
  onMarkDone,
  onPushTomorrow,
}) {
  return (
    <SheetModal open={open} onClose={onClose} title="Pick one for me" maxWidth={440}>
      {loading ? (
        <div className="empty-quiet" style={{ padding: '36px 10px' }}>
          Choosing something gentle…
        </div>
      ) : !item ? (
        <div className="empty-quiet" style={{ padding: '28px 10px' }}>
          <strong>Nothing waiting in that filter.</strong>
          Try switching energy to All, or enjoy the breathing room.
        </div>
      ) : (
        <div className="spotlight-card">
          <div className="spotlight-eyebrow">Just this one for now.</div>
          <h3 className="spotlight-title">{item.title}</h3>
          <div className="task-chips" style={{ justifyContent: 'center', marginBottom: 22 }}>
            {item.is_essential ? (
              <span className="chip sage">Essential</span>
            ) : (
              <span className={`chip ${item.energy === 'low' ? 'sage' : item.energy === 'medium' ? 'honey' : 'clay'}`}>
                {ENERGY_LABEL[item.energy] || item.energy}
              </span>
            )}
            <span className="chip num">{item.est_minutes || 15} min</span>
            {item.kind === 'chore' && item.room ? (
              <span className="chip chambray">{item.room}</span>
            ) : null}
            {item.is_top3 ? <span className="chip fig">Anchor</span> : null}
          </div>

          {item.notes ? (
            <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--ink-soft)' }}>{item.notes}</p>
          ) : null}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '12px 18px', fontSize: 15 }}
              onClick={() => onFocusOneThing ? onFocusOneThing(item) : onStartTimer(item)}
            >
              <Focus size={16} />
              Focus on just this
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => onStartTimer(item)}>
                <Timer size={14} /> Timer
              </button>
              <button type="button" className="btn btn-sage btn-sm" onClick={() => onMarkDone(item)}>
                <Check size={14} /> Done!
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={onTryAnother}>
                <RefreshCw size={13} /> Another
              </button>
            </div>
            {onPushTomorrow && (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                style={{ width: '100%' }}
                onClick={() => onPushTomorrow(item)}
              >
                <CalendarArrowUp size={14} /> Push to tomorrow
              </button>
            )}
          </div>
        </div>
      )}
    </SheetModal>
  );
}
