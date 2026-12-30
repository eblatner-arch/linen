import React, { useEffect, useState } from 'react';
import { Bell, CalendarArrowUp, Check, Heart, ListTree, Mic, MicOff, Plus, Send, Star, Timer, Trash2, X } from 'lucide-react';
import { SheetModal, ConfirmModal } from './SheetModal.jsx';
import RecurrencePicker, { isRecurrenceValid, sanitizeRecurrenceForSubmit } from './RecurrencePicker.jsx';
import { isVoiceSupported, startVoiceCapture } from '../voice.js';

const DEFAULT_ROOMS = ['Kitchen', 'Living', 'Bedroom', 'Bath', 'Laundry', 'Entry', 'General'];
const DEFAULT_CHORE_RECURRENCE = { mode: 'after_completion', interval: 7, unit: 'days' };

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

export default function TaskInspector({
  open,
  task,
  mode = 'edit', // 'create' | 'edit'
  defaultStatus = 'today',
  todayStr = '',
  rooms = [],
  lists = [],
  settings,
  currentUser,
  onClose,
  onCreate,
  onCreateChore,
  onAddListItem,
  onUpdate,
  onDelete,
  onPushTomorrow,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  onAutoBreakdown,
  onStartTimer,
  onSendNudge,
}) {
  const isCreate = mode === 'create' || !task;
  const roomOptions = rooms.length > 0 ? rooms : DEFAULT_ROOMS;
  const [createKind, setCreateKind] = useState('task'); // 'task' | 'chore' | 'list'
  const [choreRoom, setChoreRoom] = useState(roomOptions[0] || 'Kitchen');
  const [choreRecurrence, setChoreRecurrence] = useState(DEFAULT_CHORE_RECURRENCE);
  const [choreNextDueDate, setChoreNextDueDate] = useState('');
  const [listId, setListId] = useState(lists[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState(defaultStatus);
  const [isTop3, setIsTop3] = useState(false);
  const [isEssential, setIsEssential] = useState(false);
  const [essentialTime, setEssentialTime] = useState('anytime');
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
  const [listening, setListening] = useState(false);
  const voiceSupported = isVoiceSupported();
  const isDesktopPointer =
    typeof window !== 'undefined' && !window.matchMedia?.('(pointer: coarse)')?.matches;

  const primaryName = settings?.primary_member_name || 'Me';
  const partnerName = settings?.partner_member_name || 'Partner';

  useEffect(() => {
    if (!open) return;
    if (isCreate) {
      setCreateKind('task');
      setChoreRoom((rooms.length > 0 ? rooms : DEFAULT_ROOMS)[0] || 'Kitchen');
      setChoreRecurrence(DEFAULT_CHORE_RECURRENCE);
      setChoreNextDueDate('');
      setListId(lists[0]?.id ?? '');
      setTitle('');
      setNotes('');
      setStatus(defaultStatus);
      setIsTop3(false);
      setIsEssential(false);
      setEssentialTime('anytime');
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
      setIsEssential(Boolean(task.is_essential));
      setEssentialTime(task.essential_time || 'anytime');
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

  const effectiveToday = todayStr || addDaysIso('', 0);
  const tomorrowStr = addDaysIso(effectiveToday, 1);

  const recurrenceValid =
    isCreate && createKind === 'chore'
      ? isRecurrenceValid(choreRecurrence)
      : isCreate && createKind === 'list'
        ? true
        : isRecurrenceValid(recurrence);

  const canSubmit = Boolean(
    title.trim() && recurrenceValid && !(isCreate && createKind === 'list' && !listId)
  );

  const handleSave = (e) => {
    e?.preventDefault();
    const clean = title.trim();
    if (!clean || !recurrenceValid) return;
    if (isCreate && createKind === 'chore') {
      onCreateChore?.({
        title: clean,
        room: choreRoom || 'General',
        notes: notes.trim(),
        recurrence: sanitizeRecurrenceForSubmit(choreRecurrence),
        ...(choreNextDueDate ? { next_due_date: choreNextDueDate } : {}),
        energy: isEssential ? 'low' : energy,
        est_minutes: Number(estMinutes) || 10,
        owner,
        is_top3: isTop3,
        is_essential: isEssential,
        essential_time: isEssential ? essentialTime : 'anytime',
      });
      onClose();
      return;
    }
    if (isCreate && createKind === 'list') {
      if (!listId) return;
      onAddListItem?.(Number(listId), {
        title: clean,
        note: notes.trim(),
        owner,
      });
      onClose();
      return;
    }
    const cleanRec = sanitizeRecurrenceForSubmit(recurrence);
    const payload = {
      title: clean,
      notes: notes.trim(),
      status,
      is_top3: status === 'today' ? isTop3 : false,
      is_essential: isEssential,
      essential_time: isEssential ? essentialTime : 'anytime',
      energy: isEssential ? 'low' : energy,
      est_minutes: Number(estMinutes) || 15,
      owner,
      ...(dueDate ? { due_date: dueDate } : {}),
      ...(cleanRec ? { recurrence: cleanRec } : !isCreate ? { clear_recurrence: true } : {}),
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
        title={isCreate ? 'Add to Linen' : 'Edit task'}
        primaryLabel={
          isCreate
            ? createKind === 'chore'
              ? 'Add Chore'
              : createKind === 'list'
                ? 'Add'
                : 'Add Task'
            : 'Save'
        }
        onPrimary={handleSave}
        primaryDisabled={!canSubmit}
        hasUnsavedChanges={Boolean(isCreate && (title.trim() || notes.trim()))}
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
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canSubmit}
              onClick={handleSave}
            >
              {isCreate
                ? createKind === 'chore'
                  ? 'Add Chore'
                  : createKind === 'list'
                    ? 'Add to List'
                    : 'Add Task'
                : 'Save'}
            </button>
          </>
        }
      >
        <form onSubmit={handleSave}>
          {isCreate && (
            <div className="field">
              <div className="segmented" style={{ width: '100%' }}>
                {[
                  { id: 'task', label: 'Task' },
                  { id: 'chore', label: 'Home chore' },
                  { id: 'list', label: 'List item' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`seg-btn ${createKind === opt.id ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => {
                      setCreateKind(opt.id);
                      if (opt.id === 'chore') {
                        setOwner('shared');
                        setEnergy('low');
                        setEstMinutes(10);
                      } else if (opt.id === 'list') {
                        setOwner('shared');
                      } else {
                        setOwner('primary');
                      }
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="field">
            <label className="field-label">
              {isCreate && createKind === 'chore'
                ? 'Chore'
                : isCreate && createKind === 'list'
                  ? 'Item'
                  : 'What needs doing'}
            </label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                autoFocus={isCreate && isDesktopPointer}
                placeholder={
                  isCreate && createKind === 'chore'
                    ? 'e.g., Wash throw blankets'
                    : isCreate && createKind === 'list'
                      ? 'e.g., Oat milk'
                      : 'Write it down simply…'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              {voiceSupported && (
                <button
                  type="button"
                  className={`mic-btn ${listening ? 'listening' : ''}`}
                  style={{ height: 42, padding: '0 12px' }}
                  onClick={() => {
                    if (listening) return;
                    setListening(true);
                    startVoiceCapture({
                      onTranscript: (spoken) =>
                        setTitle((prev) => (prev ? `${prev} ${spoken}` : spoken)),
                      onEnd: () => setListening(false),
                    });
                  }}
                  title="Dictate"
                  aria-label="Dictate"
                >
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                </button>
              )}
            </div>
          </div>

          {isCreate && createKind === 'list' ? (
            <>
              <div className="field-row">
                <div className="field">
                  <label className="field-label">List</label>
                  {lists.length > 0 ? (
                    <select
                      className="select"
                      value={listId}
                      onChange={(e) => setListId(e.target.value)}
                    >
                      {lists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="card-meta" style={{ padding: '10px 0' }}>
                      Create a list on the Lists tab first.
                    </div>
                  )}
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
                <label className="field-label">Note (optional)</label>
                <input
                  className="input"
                  placeholder="Quantity, brand, or detail…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </>
          ) : isCreate && createKind === 'chore' ? (
            <>
              <div className="field-row">
                <div className="field">
                  <label className="field-label">Room / Zone</label>
                  <select
                    className="select"
                    value={choreRoom}
                    onChange={(e) => setChoreRoom(e.target.value)}
                  >
                    {roomOptions.map((r) => (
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

              <RecurrencePicker
                value={choreRecurrence}
                onChange={setChoreRecurrence}
                allowNone={false}
              />

              <div className="field-row">
                <div className="field">
                  <label className="field-label">Next due date</label>
                  <input
                    type="date"
                    className="input"
                    value={choreNextDueDate}
                    onChange={(e) => setChoreNextDueDate(e.target.value)}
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

              {(() => {
                const isPinnedToday = isTop3 && (!choreNextDueDate || choreNextDueDate <= effectiveToday);
                const isPinnedTomorrow = isTop3 && choreNextDueDate === tomorrowStr;
                const isCustomFuture = Boolean(choreNextDueDate && choreNextDueDate > tomorrowStr);
                const isPinnedFuture = isTop3 && isCustomFuture;
                return (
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
                            if (choreNextDueDate && choreNextDueDate > effectiveToday) {
                              setChoreNextDueDate(effectiveToday);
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
                            setChoreNextDueDate(tomorrowStr);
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
                          Pre-pin for {formatShortIso(choreNextDueDate)}
                        </button>
                      )}
                    </div>
                    {isPinnedTomorrow && (
                      <div className="card-meta" style={{ marginTop: 6 }}>
                        Moves off today’s plate &amp; skips tonight’s wind-down — lands in tomorrow’s Anchors.
                      </div>
                    )}
                  </div>
                );
              })()}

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
            </>
          ) : (
            <>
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

              <RecurrencePicker value={recurrence} onChange={setRecurrence} allowNone />

              {status === 'today' && (() => {
                const isPinnedToday = isTop3 && (!dueDate || dueDate <= effectiveToday);
                const isPinnedTomorrow = isTop3 && dueDate === tomorrowStr;
                const isCustomFuture = Boolean(dueDate && dueDate > tomorrowStr);
                const isPinnedFuture = isTop3 && isCustomFuture;
                return (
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
                            if (dueDate && dueDate > effectiveToday) {
                              setDueDate(effectiveToday);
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
                            setDueDate(tomorrowStr);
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
                          Pre-pin for {formatShortIso(dueDate)}
                        </button>
                      )}
                    </div>
                    {isPinnedTomorrow && (
                      <div className="card-meta" style={{ marginTop: 6 }}>
                        Moves off today’s plate &amp; skips tonight’s wind-down — lands in tomorrow’s Anchors.
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="field">
                <label className="field-label">Notes (optional)</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 56 }}
                  placeholder="Tiny details, links, or the easiest first step"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </>
          )}
        </form>

        {!isCreate && (
          <>
            <div className="field" style={{ borderTop: '1px solid var(--hairline)', paddingTop: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label className="field-label" style={{ margin: 0 }}>Break into tiny steps</label>
                {onAutoBreakdown && (
                  <button
                    type="button"
                    className="triage-btn"
                    onClick={() => onAutoBreakdown(task.id)}
                  >
                    <ListTree size={12} /> Suggest steps
                  </button>
                )}
              </div>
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
            <div className="mobile-only" style={{ width: '100%', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--hairline)' }}>
              <button
                type="button"
                className="btn btn-danger-soft"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> Delete task
              </button>
            </div>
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
