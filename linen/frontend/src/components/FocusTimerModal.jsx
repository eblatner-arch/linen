import React from 'react';
import { Bell, BellOff, Check, Coffee, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { SheetModal } from './SheetModal.jsx';

const PRESETS = [
  { minutes: 2, label: '2m · Just start' },
  { minutes: 5, label: '5m' },
  { minutes: 15, label: '15m' },
  { minutes: 25, label: '25m' },
  { minutes: 45, label: '45m' },
];

export function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function FocusTimerModal({
  open,
  onClose,
  timer,
  onStart,
  onToggleRun,
  onReset,
  onSelectPreset,
  onExtend5,
  onStartBreather,
  onToggleSound,
  onMarkTargetDone,
}) {
  const size = 224;
  const stroke = 11;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = timer.totalSeconds > 0 ? Math.max(0, Math.min(1, timer.remainingSeconds / timer.totalSeconds)) : 0;
  const dashOffset = circumference * (1 - progress);
  const finished = timer.remainingSeconds === 0 && timer.hasStarted;

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="Focus Timer"
      maxWidth={430}
      footer={
        <>
          {timer.target && (
            <button type="button" className="btn btn-sage" onClick={onMarkTargetDone}>
              <Check size={15} />
              Mark Done
            </button>
          )}
          <button type="button" className="btn btn-soft" onClick={onClose}>
            {timer.running ? 'Keep running in header' : 'Close'}
          </button>
        </>
      }
    >
      <div className="timer-wrap">
        <div className="pill-rail" style={{ justifyContent: 'center', marginBottom: 8 }}>
          {PRESETS.map((p) => (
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

        <div className="timer-ring-box">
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
            <div className="timer-time">{formatClock(timer.remainingSeconds)}</div>
            <div className="timer-label-sub">
              {finished ? 'Gentle pause — nicely done' : timer.label || 'Open focus'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-soft"
            onClick={onReset}
            aria-label="Reset timer"
            title="Reset"
          >
            <RotateCcw size={15} />
          </button>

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

          {finished && onStartBreather && (
            <button type="button" className="btn btn-sage" onClick={onStartBreather}>
              <Coffee size={14} /> 5m breather
            </button>
          )}

          <button
            type="button"
            className="icon-btn bordered"
            onClick={onToggleSound}
            title={timer.soundEnabled ? 'Mute chime' : 'Enable chime'}
            aria-label="Toggle chime"
          >
            {timer.soundEnabled ? <Bell size={16} /> : <BellOff size={16} />}
          </button>
        </div>
      </div>
    </SheetModal>
  );
}
