import React from 'react';
import { Check, Coffee, ListTree, Pause, Play, Plus, RefreshCw, X } from 'lucide-react';
import { formatClock } from './FocusTimerModal.jsx';

const ONE_THING_PRESETS = [
  { minutes: 2, label: '2m · Just start' },
  { minutes: 5, label: '5m' },
  { minutes: 15, label: '15m' },
  { minutes: 25, label: '25m' },
];

export default function OneThingOverlay({
  open,
  target, // { kind: 'task'|'chore', item }
  timer,
  onClose,
  onStart,
  onToggleRun,
  onSelectPreset,
  onExtend5,
  onStartBreather,
  onToggleSubtask,
  onAutoBreakdown,
  onMarkDone,
}) {
  if (!open || !target?.item) return null;

  const { kind, item } = target;
  const subs = kind === 'task' ? item.subtasks || [] : [];
  const nextSub = subs.find((s) => !s.is_done) || null;
  const doneSubs = subs.filter((s) => s.is_done).length;

  const size = 210;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = timer.totalSeconds > 0 ? Math.max(0, Math.min(1, timer.remainingSeconds / timer.totalSeconds)) : 0;
  const dashOffset = circumference * (1 - progress);
  const finished = timer.remainingSeconds === 0 && timer.hasStarted;

  return (
    <div className="one-thing-overlay" role="dialog" aria-modal="true" aria-label="One Thing Focus">
      <div className="one-thing-top">
        <span className="view-eyebrow" style={{ margin: 0 }}>
          One Thing Focus
        </span>
        <button type="button" className="icon-btn bordered" onClick={onClose} aria-label="Exit focus mode">
          <X size={18} />
        </button>
      </div>

      <div className="one-thing-center">
        <div className="task-chips" style={{ justifyContent: 'center', marginBottom: 12 }}>
          {kind === 'chore' && item.room ? (
            <span className="chip clay" style={{ gap: 4 }}>
              <RefreshCw size={11} /> {item.room}
            </span>
          ) : null}
          {item.is_essential ? <span className="chip sage">Essential</span> : null}
          {item.est_minutes ? <span className="chip num">{item.est_minutes} min</span> : null}
        </div>

        <h1 className="one-thing-title">{item.title}</h1>

        {/* Single next physical micro-step */}
        {kind === 'task' && (
          <div className="one-thing-step-box">
            {nextSub ? (
              <>
                <div className="field-label" style={{ marginBottom: 8 }}>
                  Just this step ({doneSubs + 1} of {subs.length})
                </div>
                <button
                  type="button"
                  className="one-thing-step-btn"
                  onClick={() => onToggleSubtask(item.id, nextSub)}
                >
                  <span className="check-circle sm" />
                  <span>{nextSub.title}</span>
                </button>
              </>
            ) : subs.length > 0 ? (
              <div style={{ color: 'var(--sage)', fontWeight: 600, fontSize: 14 }}>
                Every tiny step is checked off — ready to finish!
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => onAutoBreakdown(item.id)}
              >
                <ListTree size={14} /> Break into tiny steps
              </button>
            )}
          </div>
        )}

        {/* Embedded shrinking SVG arc timer */}
        <div className="pill-rail" style={{ justifyContent: 'center', marginTop: 18 }}>
          {ONE_THING_PRESETS.map((p) => (
            <button
              key={p.minutes}
              type="button"
              className={`filter-pill ${timer.durationMinutes === p.minutes ? 'active fig' : ''}`}
              onClick={() => onSelectPreset(p.minutes)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="timer-ring-box" style={{ width: size, height: size, margin: '16px auto' }}>
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="var(--bg-tint)"
              strokeWidth={stroke}
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={finished ? 'var(--sage)' : 'var(--accent)'}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: timer.running ? 'stroke-dashoffset 0.9s linear' : 'stroke-dashoffset 250ms ease' }}
            />
          </svg>
          <div className="timer-digits">
            <div className="timer-time" style={{ fontSize: 42 }}>
              {formatClock(timer.remainingSeconds)}
            </div>
            <div className="timer-label-sub">
              {finished ? 'Pause & breathe' : timer.running ? 'Just here, right now' : 'Whenever you are ready'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minWidth: 132, padding: '11px 22px', fontSize: 15 }}
            onClick={timer.running ? onToggleRun : onStart}
          >
            {timer.running ? <Pause size={16} /> : <Play size={16} />}
            {timer.running ? 'Pause' : finished ? 'Restart' : timer.hasStarted ? 'Resume' : 'Begin'}
          </button>
          <button type="button" className="btn btn-soft" onClick={onExtend5}>
            <Plus size={14} /> 5m
          </button>
          {finished && (
            <button type="button" className="btn btn-soft" onClick={onStartBreather}>
              <Coffee size={14} /> Take a 5m breather
            </button>
          )}
        </div>

        <div className="one-thing-footer-actions">
          <button type="button" className="btn btn-sage" onClick={() => onMarkDone(kind, item)}>
            <Check size={16} /> Mark done
          </button>
          <button type="button" className="btn btn-soft" onClick={onClose}>
            Not right now
          </button>
        </div>
      </div>
    </div>
  );
}
