import React, { useEffect, useState } from 'react';
import { Bell, Send, Trash2 } from 'lucide-react';
import { ConfirmModal, SheetModal } from './SheetModal.jsx';

const WEEKDAYS = [
  { id: 0, label: 'M', full: 'Mon' },
  { id: 1, label: 'T', full: 'Tue' },
  { id: 2, label: 'W', full: 'Wed' },
  { id: 3, label: 'T', full: 'Thu' },
  { id: 4, label: 'F', full: 'Fri' },
  { id: 5, label: 'S', full: 'Sat' },
  { id: 6, label: 'S', full: 'Sun' },
];

const SUGGESTED_ROOMS = ['Kitchen', 'Living', 'Bedroom', 'Bath', 'Laundry', 'Entry', 'General'];

export default function ChoreModal({
  open,
  chore,
  settings,
  currentUser,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onSendNudge,
}) {
  const isEdit = Boolean(chore);
  const [title, setTitle] = useState('');
  const [room, setRoom] = useState('Kitchen');
  const [notes, setNotes] = useState('');
  const [cadenceType, setCadenceType] = useState('after_completion');
  const [intervalDays, setIntervalDays] = useState(7);
  const [weekdays, setWeekdays] = useState([1, 4]);
  const [energy, setEnergy] = useState('low');
  const [estMinutes, setEstMinutes] = useState(10);
  const [owner, setOwner] = useState('shared');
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
      setCadenceType(chore.cadence_type || 'after_completion');
      setIntervalDays(chore.interval_days || 7);
      setWeekdays(Array.isArray(chore.weekdays) && chore.weekdays.length ? chore.weekdays : [1, 4]);
      setEnergy(chore.energy || 'low');
      setEstMinutes(chore.est_minutes || 10);
      setOwner(chore.owner || 'shared');
    } else {
      setTitle('');
      setRoom('Kitchen');
      setNotes('');
      setCadenceType('after_completion');
      setIntervalDays(7);
      setWeekdays([1, 4]);
      setEnergy('low');
      setEstMinutes(10);
      setOwner('shared');
    }
    setConfirmDelete(false);
    setNudgeOpen(false);
    setNudgeTarget(currentUser?.member === 'partner' ? 'primary' : 'partner');
    setNudgeMsg(chore ? `Whenever you have a minute: ${chore.title}` : '');
  }, [open, chore, currentUser?.member]);

  const toggleDay = (d) => {
    setWeekdays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    );
  };

  const handleSave = (e) => {
    e?.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      room: room.trim() || 'General',
      notes: notes.trim(),
      cadence_type: cadenceType,
      interval_days: Math.max(1, Number(intervalDays) || 7),
      weekdays: cadenceType === 'fixed_weekdays' ? (weekdays.length ? weekdays : [0]) : [],
      energy,
      est_minutes: Number(estMinutes) || 10,
      owner,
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
            <button type="button" className="btn btn-primary" onClick={handleSave}>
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
              <input
                className="input"
                list="linen-rooms-list"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
              />
              <datalist id="linen-rooms-list">
                {SUGGESTED_ROOMS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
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

          <div className="field">
            <label className="field-label">How it repeats</label>
            <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
              <button
                type="button"
                className={`seg-btn ${cadenceType === 'after_completion' ? 'active' : ''}`}
                onClick={() => setCadenceType('after_completion')}
              >
                Reset when done
              </button>
              <button
                type="button"
                className={`seg-btn ${cadenceType === 'fixed_weekdays' ? 'active' : ''}`}
                onClick={() => setCadenceType('fixed_weekdays')}
              >
                Fixed weekdays
              </button>
            </div>
          </div>

          {cadenceType === 'after_completion' ? (
            <div className="field">
              <label className="field-label">Repeat every (days after you mark it done)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="number"
                  min={1}
                  max={365}
                  className="input"
                  style={{ maxWidth: 110 }}
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(e.target.value)}
                />
                <div className="pill-rail">
                  {[2, 5, 7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`filter-pill ${Number(intervalDays) === d ? 'active fig' : ''}`}
                      onClick={() => setIntervalDays(d)}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="field">
              <label className="field-label">Which days</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {WEEKDAYS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`day-toggle ${weekdays.includes(d.id) ? 'active' : ''}`}
                    onClick={() => toggleDay(d.id)}
                    title={d.full}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label className="field-label">Energy</label>
              <div className="pill-rail">
                {[
                  { id: 'low', label: 'Low', cls: 'sage' },
                  { id: 'medium', label: 'Steady', cls: 'honey' },
                  { id: 'high', label: 'Focus', cls: 'clay' },
                ].map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className={`filter-pill ${energy === e.id ? `active ${e.cls}` : ''}`}
                    onClick={() => setEnergy(e.id)}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label className="field-label">Minutes</label>
              <input
                type="number"
                min={1}
                max={240}
                className="input"
                value={estMinutes}
                onChange={(e) => setEstMinutes(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label className="field-label">Notes (optional)</label>
            <textarea
              className="textarea"
              placeholder="Where the refill lives, preferred spray, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {isEdit && onSendNudge && (
            <div style={{ paddingTop: 2 }}>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => setNudgeOpen((v) => !v)}
              >
                <Bell size={14} /> Send gentle nudge
              </button>

              {nudgeOpen && (
                <div className="nudge-tray">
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
