import React from 'react';
import { RefreshCw } from 'lucide-react';

const WEEKDAYS = [
  { id: 0, label: 'M', full: 'Mon' },
  { id: 1, label: 'T', full: 'Tue' },
  { id: 2, label: 'W', full: 'Wed' },
  { id: 3, label: 'T', full: 'Thu' },
  { id: 4, label: 'F', full: 'Fri' },
  { id: 5, label: 'S', full: 'Sat' },
  { id: 6, label: 'S', full: 'Sun' },
];

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const ORDINALS = [
  { id: 1, label: '1st' },
  { id: 2, label: '2nd' },
  { id: 3, label: '3rd' },
  { id: 4, label: '4th' },
  { id: -1, label: 'Last' },
];

const PRESETS = [
  { key: 'daily', label: 'Daily', spec: { mode: 'after_completion', interval: 1, unit: 'days' } },
  { key: '3d', label: 'Every 3d', spec: { mode: 'after_completion', interval: 3, unit: 'days' } },
  { key: 'weekly', label: 'Weekly', spec: { mode: 'after_completion', interval: 1, unit: 'weeks' } },
  { key: 'biweekly', label: 'Every 2 wks', spec: { mode: 'after_completion', interval: 2, unit: 'weeks' } },
  { key: 'monthly', label: 'Monthly', spec: { mode: 'monthly_day', interval: 1, day_of_month: 1 } },
  { key: 'quarterly', label: 'Quarterly', spec: { mode: 'monthly_day', interval: 3, day_of_month: 1 } },
  { key: 'yearly', label: 'Yearly', spec: { mode: 'yearly_date', month: 1, day: 1 } },
];

function ordinalStr(n) {
  if (n === -1) return 'Last day';
  const mod100 = n % 100;
  if (mod100 >= 10 && mod100 <= 20) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
}

export function isRecurrenceValid(spec) {
  if (!spec) return true;
  const mode = spec.mode || 'after_completion';
  if (mode === 'after_completion' || mode === 'fixed_interval') {
    if (spec.interval === '' || spec.interval === null || spec.interval === undefined) return false;
    const n = Number(spec.interval);
    return Number.isInteger(n) && n >= 1 && n <= 365;
  }
  if (mode === 'yearly_date') {
    if (spec.day === '' || spec.day === null || spec.day === undefined) return false;
    const d = Number(spec.day);
    return Number.isInteger(d) && d >= 1 && d <= 31;
  }
  return true;
}

export function sanitizeRecurrenceForSubmit(spec) {
  if (!spec) return null;
  const mode = spec.mode || 'after_completion';
  if (mode === 'after_completion' || mode === 'fixed_interval') {
    return { ...spec, interval: Math.max(1, Math.min(365, Number(spec.interval) || 1)) };
  }
  if (mode === 'yearly_date') {
    return { ...spec, day: Math.max(1, Math.min(31, Number(spec.day) || 1)) };
  }
  return spec;
}

export function formatRecurrenceSummary(spec) {
  if (!spec) return 'Does not repeat';
  if (!isRecurrenceValid(spec)) {
    return spec.mode === 'yearly_date' ? 'Enter a day (1–31)' : 'Enter a number (1–365)';
  }
  const mode = spec.mode || 'after_completion';
  if (mode === 'after_completion' || mode === 'fixed_interval') {
    const interval = Math.max(1, Number(spec.interval) || 1);
    const unit = spec.unit || 'days';
    const base =
      interval === 1
        ? { days: 'Daily', weeks: 'Weekly', months: 'Monthly', years: 'Yearly' }[unit]
        : `Every ${interval} ${unit}`;
    return mode === 'after_completion' ? `${base} · resets when done` : base;
  }
  if (mode === 'fixed_weekdays') {
    const wdays = [...(spec.weekdays || [0])].sort((a, b) => a - b);
    const interval = Math.max(1, Number(spec.interval) || 1);
    const key = wdays.join(',');
    if (key === '0,1,2,3,4' && interval === 1) return 'Weekdays';
    if (key === '5,6' && interval === 1) return 'Weekends';
    const names = wdays.map((d) => WEEKDAYS[d]?.full || 'Mon').join(', ');
    return interval === 1 ? `Every ${names}` : `Every ${interval} wks · ${names}`;
  }
  if (mode === 'monthly_day') {
    const interval = Math.max(1, Number(spec.interval) || 1);
    const span = interval === 1 ? 'every month' : `every ${interval} months`;
    return `${ordinalStr(spec.day_of_month ?? 1)} of ${span}`;
  }
  if (mode === 'monthly_nth_weekday') {
    const interval = Math.max(1, Number(spec.interval) || 1);
    const ord = ORDINALS.find((o) => o.id === Number(spec.nth))?.label || '1st';
    const wday = WEEKDAYS[spec.weekday ?? 0]?.full || 'Mon';
    const span = interval === 1 ? 'every month' : `every ${interval} months`;
    return `${ord} ${wday} of ${span}`;
  }
  const m = MONTHS[(Number(spec.month) || 1) - 1] || 'Jan';
  return `Yearly on ${m} ${Number(spec.day) || 1}`;
}

export default function RecurrencePicker({ value, onChange, allowNone = false }) {
  const active = value || null;

  const isPresetMatch = (preset) => {
    if (!active) return false;
    const p = preset.spec;
    if (active.mode !== p.mode) return false;
    if (p.mode === 'after_completion') {
      return Number(active.interval) === p.interval && active.unit === p.unit;
    }
    if (p.mode === 'monthly_day') {
      return Number(active.interval) === p.interval;
    }
    return p.mode === 'yearly_date';
  };

  const switchMode = (mode) => {
    const today = new Date();
    if (mode === 'after_completion' || mode === 'fixed_interval') {
      onChange({
        mode,
        interval: active?.interval && active?.unit ? active.interval : 7,
        unit: active?.unit || 'days',
      });
    } else if (mode === 'fixed_weekdays') {
      onChange({
        mode: 'fixed_weekdays',
        interval: active?.mode === 'fixed_weekdays' ? active.interval || 1 : 1,
        weekdays: active?.weekdays?.length ? active.weekdays : [1, 4],
      });
    } else if (mode === 'monthly_day') {
      onChange({
        mode: 'monthly_day',
        interval: 1,
        day_of_month: today.getDate(),
      });
    } else if (mode === 'monthly_nth_weekday') {
      onChange({
        mode: 'monthly_nth_weekday',
        interval: 1,
        nth: 1,
        weekday: 5, // Saturday
      });
    } else if (mode === 'yearly_date') {
      onChange({
        mode: 'yearly_date',
        month: today.getMonth() + 1,
        day: today.getDate(),
      });
    }
  };

  const toggleWeekday = (d) => {
    const cur = active?.weekdays?.length ? active.weekdays : [];
    const next = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b);
    onChange({ ...active, mode: 'fixed_weekdays', weekdays: next.length ? next : [d] });
  };

  return (
    <div className="field">
      <label className="field-label">Repeat</label>

      {/* Quick Presets */}
      <div className="pill-rail" style={{ marginBottom: active ? 10 : 0 }}>
        {allowNone && (
          <button
            type="button"
            className={`filter-pill ${!active ? 'active' : ''}`}
            onClick={() => onChange(null)}
          >
            Does not repeat
          </button>
        )}
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            className={`filter-pill ${isPresetMatch(p) ? 'active fig' : ''}`}
            onClick={() => onChange({ ...p.spec })}
          >
            {p.label}
          </button>
        ))}
      </div>

      {active && (
        <div
          style={{
            padding: '12px 13px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-page)',
            border: '1px solid var(--hairline)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <select
            className="select"
            style={{ background: 'var(--bg-surface)', padding: '8px 11px', fontSize: 13.5 }}
            value={active.mode}
            onChange={(e) => switchMode(e.target.value)}
          >
            <option value="after_completion">Resets when done (flexible)</option>
            <option value="fixed_weekdays">Specific weekdays (weekly / biweekly)</option>
            <option value="monthly_day">Monthly on a specific date</option>
            <option value="monthly_nth_weekday">Monthly on a weekday (e.g. 1st Sat)</option>
            <option value="yearly_date">Yearly on a specific date</option>
            <option value="fixed_interval">Fixed calendar interval</option>
          </select>

          {(active.mode === 'after_completion' || active.mode === 'fixed_interval') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>Every</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                className="input"
                style={{ width: 82, padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.interval === '' || active.interval === null || active.interval === undefined ? '' : String(active.interval)}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, '');
                  onChange({
                    ...active,
                    interval: raw === '' ? '' : Math.min(365, Number(raw)),
                  });
                }}
                placeholder="1"
              />
              <select
                className="select"
                style={{ flex: 1, padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.unit || 'days'}
                onChange={(e) => onChange({ ...active, unit: e.target.value })}
              >
                <option value="days">days</option>
                <option value="weeks">weeks</option>
                <option value="months">months</option>
                <option value="years">years</option>
              </select>
            </div>
          )}

          {active.mode === 'fixed_weekdays' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>Every</span>
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: 105, padding: '6px 10px', background: 'var(--bg-surface)' }}
                  value={active.interval || 1}
                  onChange={(e) => onChange({ ...active, interval: Number(e.target.value) || 1 })}
                >
                  <option value={1}>week</option>
                  <option value={2}>2 weeks</option>
                  <option value={3}>3 weeks</option>
                  <option value={4}>4 weeks</option>
                </select>
                <button
                  type="button"
                  className="triage-btn"
                  onClick={() => onChange({ ...active, interval: 1, weekdays: [0, 1, 2, 3, 4] })}
                >
                  Weekdays
                </button>
                <button
                  type="button"
                  className="triage-btn"
                  onClick={() => onChange({ ...active, interval: 1, weekdays: [5, 6] })}
                >
                  Weekends
                </button>
              </div>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                {WEEKDAYS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`day-toggle ${(active.weekdays || []).includes(d.id) ? 'active' : ''}`}
                    onClick={() => toggleWeekday(d.id)}
                    title={d.full}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {active.mode === 'monthly_day' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>Every</span>
              <select
                className="select"
                style={{ width: 'auto', padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.interval || 1}
                onChange={(e) => onChange({ ...active, interval: Number(e.target.value) || 1 })}
              >
                <option value={1}>month</option>
                <option value={2}>2 months</option>
                <option value={3}>3 months</option>
                <option value={6}>6 months</option>
              </select>
              <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>on</span>
              <select
                className="select"
                style={{ width: 'auto', minWidth: 108, padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.day_of_month ?? 1}
                onChange={(e) => onChange({ ...active, day_of_month: Number(e.target.value) })}
              >
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {ordinalStr(d)}
                  </option>
                ))}
                <option value={-1}>Last day</option>
              </select>
            </div>
          )}

          {active.mode === 'monthly_nth_weekday' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <select
                className="select"
                style={{ width: 'auto', padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.nth ?? 1}
                onChange={(e) => onChange({ ...active, nth: Number(e.target.value) })}
              >
                {ORDINALS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 'auto', padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.weekday ?? 0}
                onChange={(e) => onChange({ ...active, weekday: Number(e.target.value) })}
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>of every</span>
              <select
                className="select"
                style={{ width: 'auto', padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.interval || 1}
                onChange={(e) => onChange({ ...active, interval: Number(e.target.value) || 1 })}
              >
                <option value={1}>month</option>
                <option value={2}>2 months</option>
                <option value={3}>3 months</option>
                <option value={6}>6 months</option>
              </select>
            </div>
          )}

          {active.mode === 'yearly_date' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>Every year on</span>
              <select
                className="select"
                style={{ width: 'auto', padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.month ?? 1}
                onChange={(e) => onChange({ ...active, month: Number(e.target.value) || 1 })}
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                className="input"
                style={{ width: 72, padding: '7px 10px', background: 'var(--bg-surface)' }}
                value={active.day === '' || active.day === null || active.day === undefined ? '' : String(active.day)}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, '');
                  onChange({
                    ...active,
                    day: raw === '' ? '' : Math.min(31, Number(raw)),
                  });
                }}
                placeholder="1"
              />
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              color: isRecurrenceValid(active) ? 'var(--accent)' : 'var(--clay)',
              fontWeight: 500,
            }}
          >
            <RefreshCw size={12} />
            {formatRecurrenceSummary(active)}
          </div>
        </div>
      )}
    </div>
  );
}
