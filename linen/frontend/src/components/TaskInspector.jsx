import React, { useEffect, useState } from 'react';
import { Bell, CalendarArrowUp, Check, Plus, Send, Star, Timer, Trash2, X } from 'lucide-react';
import { SheetModal, ConfirmModal } from './SheetModal.jsx';
import RecurrencePicker from './RecurrencePicker.jsx';

export default function TaskInspector({
  open,
  task,
  mode = 'edit', // 'create' | 'edit'
  defaultStatus = 'today',
  settings,
  currentUser,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onPushTomorrow,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  onStartTimer,
  onSendNudge,
}) {
  const isCreate = mode === 'create' || !task;
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState(defaultStatus);
  const [isTop3, setIsTop3] = useState(false);
  const [energy, setEnergy] = useState('medium');
  const [estMinutes, setEstMinutes] = useState(15);
  const [owner, setOwner] = useState('primary');
  const [dueDate, setDueDate] = useState('');
  const [recurrence, setRecurrence] = useState(null);
  const [newSub, setNewSub] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [nudgeTarget, setNudgeTarget] = useState('partner');
  const [nudgeMsg, setNudgeMsg] = useState('');

  const primaryName = settings?.primary_member_name || 'Me';
  const partnerName = settings?.partner_member_name || 'Partner';

  useEffect(() => {
    if (!open) return;
    if (isCreate) {
      setTitle('');
      setNotes('');
      setStatus(defaultStatus);
      setIsTop3(false);
      setEnergy('medium');
      setEstMinutes(15);
      setOwner('primary');
      setDueDate('');
      setRecurrence(null);
    } else {
      setTitle(task.title || '');
      setNotes(task.notes || '');
      setStatus(task.status || 'today');
      setIsTop3(Boolean(task.is_top3));
      setEnergy(task.energy || 'medium');
      setEstMinutes(task.est_minutes || 15);
      setOwner(task.owner || 'primary');
      setDueDate(task.due_date || '');
      setRecurrence(task.recurrence || null);
    }
    setNewSub('');
    setConfirmDelete(false);
    setNudgeOpen(false);
    setNudgeTarget(currentUser?.member === 'partner' ? 'primary' : 'partner');
    setNudgeMsg(task ? `Quick heads up: ${task.title}` : '');
  }, [open, task, isCreate, defaultStatus, currentUser?.member]);

  const handleSave = (e) => {
    e?.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const payload = {
      title: clean,
      notes: notes.trim(),
      status,
      is_top3: status === 'today' ? isTop3 : false,
      energy,
      est_minutes: Number(estMinutes) || 15,
      owner,
      ...(dueDate ? { due_date: dueDate } : {}),
      ...(recurrence ? { recurrence } : !isCreate ? { clear_recurrence: true } : {}),
    };
    if (isCreate) {
      onCreate(payload);
    } else {
      onUpdate(task.id, payload);
    }
    onClose();
  };

  const handleAddSub = (e) => {
    e.preventDefault();
    const clean = newSub.trim();
    if (!clean || !task) return;
    onAddSubtask(task.id, clean);
    setNewSub('');
  };

  return (
    <>
      <SheetModal
        open={open}
        onClose={onClose}
        title={isCreate ? 'Add a task' : 'Edit task'}
        footer={
          <>
            {!isCreate && (
              <button
                type="button"
                className="btn btn-danger-soft"
                style={{ marginRight: 'auto' }}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} />
                Delete
              </button>
            )}
            <button type="button" className="btn btn-soft" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSave}>
              {isCreate ? 'Add' : 'Save'}
            </button>
          </>
        }
      >
        <form onSubmit={handleSave}>
          <div className="field">
            <label className="field-label">What needs doing</label>
            <input
              className="input"
              autoFocus={isCreate}
              placeholder="Write it down simply…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label">Notes</label>
            <textarea
              className="textarea"
              placeholder="Tiny details, links, or the easiest first step"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label className="field-label">Place</label>
              <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="today">Today</option>
                <option value="inbox">Brain Dump</option>
                <option value="someday">Someday</option>
                {!isCreate && <option value="done">Done</option>}
              </select>
            </div>
            <div className="field">
              <label className="field-label">Who</label>
              <select className="select" value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="primary">{primaryName}</option>
                <option value="partner">{partnerName}</option>
                <option value="shared">Shared</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label className="field-label">Due date</label>
              <input
                type="date"
                className="input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label">Time estimate</label>
              <select
                className="select"
                value={estMinutes}
                onChange={(e) => setEstMinutes(Number(e.target.value))}
              >
                {[5, 10, 15, 20, 30, 45, 60, 90].map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </div>
          </div>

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

          <RecurrencePicker value={recurrence} onChange={setRecurrence} allowNone />

          {status === 'today' && (
            <div className="field">
              <button
                type="button"
                className={`btn ${isTop3 ? 'btn-primary' : 'btn-soft'}`}
                onClick={() => setIsTop3((v) => !v)}
              >
                <Star size={14} fill={isTop3 ? 'currentColor' : 'none'} />
                {isTop3 ? 'Pinned as Today Anchor' : 'Pin as Today Anchor (Top 3)'}
              </button>
            </div>
          )}
        </form>

        {!isCreate && (
          <>
            <div className="field" style={{ borderTop: '1px solid var(--hairline)', paddingTop: 14 }}>
              <label className="field-label">Break into tiny steps</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                {(task.subtasks || []).map((s) => (
                  <div key={s.id} className={`subtask-item ${s.is_done ? 'done' : ''}`}>
                    <button
                      type="button"
                      className={`check-circle sm ${s.is_done ? 'checked' : ''}`}
                      onClick={() => onToggleSubtask(task.id, s)}
                      aria-label="Toggle subtask"
                    >
                      {s.is_done ? <Check size={11} strokeWidth={3} /> : null}
                    </button>
                    <span style={{ flex: 1 }}>{s.title}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => onDeleteSubtask(task.id, s.id)}
                      aria-label="Remove step"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
              <form className="inline-add" onSubmit={handleAddSub}>
                <Plus size={15} color="var(--ink-muted)" />
                <input
                  placeholder="Add a tiny first step…"
                  value={newSub}
                  onChange={(e) => setNewSub(e.target.value)}
                />
                {newSub.trim() && (
                  <button type="submit" className="btn btn-sm btn-soft">
                    Add
                  </button>
                )}
              </form>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 6 }}>
              <button
                type="button"
                className="btn btn-sm btn-outline-fig"
                onClick={() => {
                  onClose();
                  onStartTimer(task);
                }}
              >
                <Timer size={14} /> Start Timer
              </button>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => {
                  onPushTomorrow(task.id);
                  onClose();
                }}
              >
                <CalendarArrowUp size={14} /> Push to Tomorrow
              </button>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => setNudgeOpen((v) => !v)}
              >
                <Bell size={14} /> Send nudge
              </button>
            </div>

            {nudgeOpen && (
              <div className="nudge-tray">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span className="field-label" style={{ margin: 0 }}>Send gentle nudge to</span>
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
                        tab: 'today',
                      });
                      setNudgeOpen(false);
                    }}
                  >
                    <Send size={13} /> Send
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </SheetModal>

      <ConfirmModal
        open={confirmDelete}
        title="Delete this task?"
        message="It will be removed from Linen right away."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          onDelete(task.id);
          onClose();
        }}
      />
    </>
  );
}
