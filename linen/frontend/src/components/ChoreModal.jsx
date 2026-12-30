import React, { useEffect, useState } from 'react';
import { Bell, CalendarArrowUp, Heart, Send, Star, Trash2 } from 'lucide-react';
import { ConfirmModal, SheetModal } from './SheetModal.jsx';
import RecurrencePicker, { isRecurrenceValid, sanitizeRecurrenceForSubmit } from './RecurrencePicker.jsx';

const DEFAULT_ROOMS = ['Kitchen', 'Living', 'Bedroom', 'Bath', 'Laundry', 'Entry', 'General'];
const DEFAULT_RECURRENCE = { mode: 'after_completion', interval: 7, unit: 'days' };

function addDaysIso(isoStr, days) {
  const base = isoStr
    ? (() => {
        const [y, m, d] = isoStr.split('-').map(Number);
        return new Date(y, m - 1, d);
      })()
    : new Date();
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortIso(isoStr) {
  if (!isoStr) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function ChoreModal({
  open,
  chore,
  todayStr = '',
  rooms = [],
  settings,
  currentUser,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onSendNudge,
}) {
  const baseRooms = rooms.length > 0 ? rooms : DEFAULT_ROOMS;
  const isEdit = Boolean(chore);
  const [title, setTitle] = useState('');
  const [room, setRoom] = useState(baseRooms[0] || 'General');
  const [notes, setNotes] = useState('');
  const [recurrence, setRecurrence] = useState(DEFAULT_RECURRENCE);
  const [nextDueDate, setNextDueDate] = useState('');
  const [energy, setEnergy] = useState('low');
  const [estMinutes, setEstMinutes] = useState(10);
  const [owner, setOwner] = useState('shared');
  const [isTop3, setIsTop3] = useState(false);
  const [isEssential, setIsEssential] = useState(false);
  const [essentialTime, setEssentialTime] = useState('anytime');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [nudgeTarget, setNudgeTarget] = useState('partner');
  const [nudgeMsg, setNudgeMsg] = useState('');

  const primaryName = settings?.primary_member_name || 'Me';
  const partnerName = settings?.partner_member_name || 'Partner';

  useEffect(() => {
    if (!open) return;
    if (chore) {
      setTitle(chore.title || '');
      setRoom(chore.room || 'General');
      setNotes(chore.notes || '');
      setRecurrence(chore.recurrence || DEFAULT_RECURRENCE);
      setNextDueDate(chore.next_due_date || '');
      setEnergy(chore.energy || 'low');
      setEstMinutes(chore.est_minutes || 10);
      setOwner(chore.owner || 'shared');
      setIsTop3(Boolean(chore.is_top3));
      setIsEssential(Boolean(chore.is_essential));
      setEssentialTime(chore.essential_time || 'anytime');
    } else {
      setTitle('');
      setRoom(baseRooms[0] || 'General');
      setNotes('');
      setRecurrence(DEFAULT_RECURRENCE);
      setNextDueDate('');
      setEnergy('low');
      setEstMinutes(10);
      setOwner('shared');
      setIsTop3(false);
      setIsEssential(false);
      setEssentialTime('anytime');
    }
    setConfirmDelete(false);
    setNudgeOpen(false);
    setNudgeTarget(currentUser?.member === 'partner' ? 'primary' : 'partner');
    setNudgeMsg(chore ? `Whenever you have a minute: ${chore.title}` : '');
  }, [open, chore, currentUser?.member]);

  const effectiveToday = todayStr || addDaysIso('', 0);
  const tomorrowStr = addDaysIso(effectiveToday, 1);
  const isPinnedToday = isTop3 && (!nextDueDate || nextDueDate <= effectiveToday);
  const isPinnedTomorrow = isTop3 && nextDueDate === tomorrowStr;
  const isCustomFuture = Boolean(nextDueDate && nextDueDate > tomorrowStr);
  const isPinnedFuture = isTop3 && isCustomFuture;

  const recurrenceValid = isRecurrenceValid(recurrence);
  const canSubmit = Boolean(title.trim() && recurrenceValid);

  const handleSave = (e) => {
    e?.preventDefault();
    if (!title.trim() || !recurrenceValid) return;
    const payload = {
      title: title.trim(),
      room: room.trim() || 'General',
      notes: notes.trim(),
      recurrence: sanitizeRecurrenceForSubmit(recurrence),
      ...(nextDueDate ? { next_due_date: nextDueDate } : {}),
      energy: isEssential ? 'low' : energy,
      est_minutes: Number(estMinutes) || 10,
      owner,
      is_top3: isTop3,
      is_essential: isEssential,
      essential_time: isEssential ? essentialTime : 'anytime',
    };
    if (isEdit) {
      onUpdate(chore.id, payload);
    } else {
      onCreate(payload);
    }
    onClose();
  };

  return (
    <>
      <SheetModal
        open={open}
        onClose={onClose}
        title={isEdit ? 'Edit chore' : 'New home chore'}
        primaryLabel={isEdit ? 'Save' : 'Add Chore'}
        onPrimary={handleSave}
        primaryDisabled={!canSubmit}
        hasUnsavedChanges={Boolean(!isEdit && (title.trim() || notes.trim()))}
        footer={
          <>
            {isEdit && (
              <button
                type="button"
                className="btn btn-danger-soft"
                style={{ marginRight: 'auto' }}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> Delete
              </button>
            )}
            <button type="button" className="btn btn-soft" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={!canSubmit} onClick={handleSave}>
              {isEdit ? 'Save' : 'Add Chore'}
            </button>
          </>
        }
      >
        <form onSubmit={handleSave}>
          <div className="field">
            <label className="field-label">Chore</label>
            <input
              className="input"
              autoFocus={!isEdit}
              placeholder="e.g., Wash throw blankets"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label className="field-label">Room / Zone</label>
              <select
                className="select"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
              >
                {(room && !baseRooms.some((r) => r.toLowerCase() === room.toLowerCase())
                  ? [...baseRooms, room]
                  : baseRooms
                ).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">Who</label>
              <select className="select" value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="shared">Shared</option>
                <option value="primary">{primaryName}</option>
                <option value="partner">{partnerName}</option>
              </select>
            </div>
          </div>

          <RecurrencePicker value={recurrence} onChange={setRecurrence} allowNone={false} />

          <div className="field-row">
            <div className="field">
              <label className="field-label">Next due date</label>
              <input
                type="date"
                className="input"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label">Time estimate</label>
              <select
                className="select"
                value={estMinutes}
                onChange={(e) => setEstMinutes(Number(e.target.value))}
              >
                {[2, 5, 10, 15, 20, 30, 45, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label className="field-label">Energy / Priority</label>
            <div className="pill-rail">
              {[
                { id: 'low', label: 'Low', cls: 'sage' },
                { id: 'medium', label: 'Steady', cls: 'honey' },
                { id: 'high', label: 'Focus', cls: 'clay' },
              ].map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className={`filter-pill ${!isEssential && energy === e.id ? `active ${e.cls}` : ''}`}
                  onClick={() => {
                    setIsEssential(false);
      setEssentialTime('anytime');
                    setEnergy(e.id);
                  }}
                >
                  {e.label}
                </button>
              ))}
              <button
                type="button"
                className={`filter-pill ${isEssential ? 'active sage' : ''}`}
                onClick={() => setIsEssential(true)}
              >
                <Heart size={12} fill={isEssential ? 'currentColor' : 'none'} />
                Essential
              </button>
            </div>
            {isEssential && (
              <div className="pill-rail" style={{ marginTop: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginRight: 2 }}>When:</span>
                {[
                  { id: 'anytime', label: 'Anytime' },
                  { id: 'morning', label: 'Morning' },
                  { id: 'evening', label: 'Evening' },
                ].map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`filter-pill ${essentialTime === w.id ? 'active sage' : ''}`}
                    style={{ padding: '3px 10px', fontSize: 12 }}
                    onClick={() => setEssentialTime(w.id)}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="field">
            <label className="field-label">Anchor</label>
            <div className="pill-rail">
              <button
                type="button"
                className={`btn btn-sm ${isPinnedToday ? 'btn-primary' : 'btn-soft'}`}
                onClick={() => {
                  if (isPinnedToday) {
                    setIsTop3(false);
                  } else {
                    setIsTop3(true);
                    if (nextDueDate && nextDueDate > effectiveToday) {
                      setNextDueDate(effectiveToday);
                    }
                  }
                }}
              >
                <Star size={14} fill={isPinnedToday ? 'currentColor' : 'none'} />
                Pin today
              </button>
              <button
                type="button"
                className={`btn btn-sm ${isPinnedTomorrow ? 'btn-primary' : 'btn-soft'}`}
                onClick={() => {
                  if (isPinnedTomorrow) {
                    setIsTop3(false);
                  } else {
                    setIsTop3(true);
                    setNextDueDate(tomorrowStr);
                  }
                }}
              >
                <Star size={14} fill={isPinnedTomorrow ? 'currentColor' : 'none'} />
                Pin tomorrow
              </button>
              {isCustomFuture && (
                <button
                  type="button"
                  className={`btn btn-sm ${isPinnedFuture ? 'btn-primary' : 'btn-soft'}`}
                  onClick={() => setIsTop3((v) => !v)}
                >
                  <Star size={14} fill={isPinnedFuture ? 'currentColor' : 'none'} />
                  Pre-pin for {formatShortIso(nextDueDate)}
                </button>
              )}
            </div>
            {isPinnedTomorrow && (
              <div className="card-meta" style={{ marginTop: 6 }}>
                Moves off today’s plate &amp; skips tonight’s wind-down — lands in tomorrow’s Anchors.
              </div>
            )}
          </div>

          <div className="field">
            <label className="field-label">Notes (optional)</label>
            <textarea
              className="textarea"
              style={{ minHeight: 56 }}
              placeholder="Where the refill lives, preferred spray, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {isEdit && (onSendNudge || !chore.next_due_date || chore.next_due_date <= effectiveToday) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 2 }}>
              {(!chore.next_due_date || chore.next_due_date <= effectiveToday) && (
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => {
                    onUpdate(chore.id, { next_due_date: tomorrowStr, is_top3: false });
                    onClose();
                  }}
                >
                  <CalendarArrowUp size={14} /> Push to Tomorrow
                </button>
              )}
              {onSendNudge && (
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => setNudgeOpen((v) => !v)}
                >
                  <Bell size={14} /> Send gentle nudge
                </button>
              )}

              {onSendNudge && nudgeOpen && (
                <div className="nudge-tray" style={{ width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="field-label" style={{ margin: 0 }}>Send to</span>
                    <div className="segmented">
                      <button
                        type="button"
                        className={`seg-btn ${nudgeTarget === 'partner' ? 'active' : ''}`}
                        style={{ padding: '3px 10px', fontSize: 12 }}
                        onClick={() => setNudgeTarget('partner')}
                      >
                        {partnerName}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${nudgeTarget === 'primary' ? 'active' : ''}`}
                        style={{ padding: '3px 10px', fontSize: 12 }}
                        onClick={() => setNudgeTarget('primary')}
                      >
                        {primaryName}
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      style={{ padding: '7px 11px', fontSize: 13.5 }}
                      value={nudgeMsg}
                      onChange={(e) => setNudgeMsg(e.target.value)}
                      placeholder="Short gentle note…"
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={!nudgeMsg.trim()}
                      onClick={() => {
                        onSendNudge({
                          target: nudgeTarget,
                          title: 'Linen',
                          message: nudgeMsg.trim(),
                          tab: 'chores',
                        });
                        setNudgeOpen(false);
                      }}
                    >
                      <Send size={13} /> Send
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {isEdit && (
            <div className="mobile-only" style={{ width: '100%', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--hairline)' }}>
              <button
                type="button"
                className="btn btn-danger-soft"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> Delete chore
              </button>
            </div>
          )}
        </form>
      </SheetModal>

      <ConfirmModal
        open={confirmDelete}
        title="Remove this chore?"
        message="This will remove the chore and its completion history."
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          onDelete(chore.id);
          onClose();
        }}
      />
    </>
  );
}
