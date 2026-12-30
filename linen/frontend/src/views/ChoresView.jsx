import React, { useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Star, Trash2 } from 'lucide-react';
import { ownerChipClass, ownerLabel } from './TodayView.jsx';
import { ConfirmModal, SheetModal } from '../components/SheetModal.jsx';

const TIME_LABELS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  weekly: 'Weekly',
  anytime: 'Anytime',
};

export default function ChoresView({
  data,
  ownerFilter,
  onCompleteChore,
  onToggleChoreTop3,
  onOpenNewChore,
  onEditChore,
  onToggleRoutineStep,
  onResetRoutine,
  onCreateRoutine,
  onDeleteRoutine,
  onAddRoutineStep,
  onDeleteRoutineStep,
}) {
  const settings = data.settings || {};
  const [subTab, setSubTab] = useState('chores'); // 'chores' | 'routines'
  const [roomFilter, setRoomFilter] = useState('all');
  const [quickOnly, setQuickOnly] = useState(false);

  const [newRoutineOpen, setNewRoutineOpen] = useState(false);
  const [routineName, setRoutineName] = useState('');
  const [routineTod, setRoutineTod] = useState('morning');
  const [routineStepsText, setRoutineStepsText] = useState('');
  const [stepDrafts, setStepDrafts] = useState({});
  const [deleteRoutineTarget, setDeleteRoutineTarget] = useState(null);

  const rooms = useMemo(
    () => ['all', ...Array.from(new Set((data.chores || []).map((c) => c.room).filter(Boolean))).sort()],
    [data.chores]
  );

  const filteredChores = useMemo(
    () =>
      (data.chores || []).filter((c) => {
        if (ownerFilter !== 'all' && c.owner !== ownerFilter) return false;
        if (roomFilter !== 'all' && c.room !== roomFilter) return false;
        if (quickOnly && (c.est_minutes || 10) > 10) return false;
        return true;
      }),
    [data.chores, ownerFilter, roomFilter, quickOnly]
  );

  const readyCount = filteredChores.filter((c) => c.freshness_state === 'ready').length;

  const handleSaveRoutine = (e) => {
    e?.preventDefault();
    if (!routineName.trim()) return;
    const steps = routineStepsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    onCreateRoutine({
      name: routineName.trim(),
      time_of_day: routineTod,
      owner: 'primary',
      steps,
    });
    setRoutineName('');
    setRoutineStepsText('');
    setRoutineTod('morning');
    setNewRoutineOpen(false);
  };

  const handleAddStep = (e, rid) => {
    e.preventDefault();
    const text = (stepDrafts[rid] || '').trim();
    if (!text) return;
    onAddRoutineStep(rid, { title: text, est_minutes: 3 });
    setStepDrafts((prev) => ({ ...prev, [rid]: '' }));
  };

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">Home · Room upkeep &amp; routines</div>
          <h1 className="view-title">
            {subTab === 'chores' ? 'Home Upkeep' : 'Daily Routines'}
          </h1>
          <p className="view-whisper">
            {subTab === 'chores'
              ? readyCount > 0
                ? `${readyCount} spot${readyCount === 1 ? '' : 's'} ready — recurring house upkeep tied to a room, showing on Today when ready.`
                : 'Everything around the house is feeling fresh. House upkeep resets when you finish it.'
              : 'Gentle checklists that auto-reset each morning or week.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${subTab === 'chores' ? 'active' : ''}`}
              onClick={() => setSubTab('chores')}
            >
              Chores
            </button>
            <button
              type="button"
              className={`seg-btn ${subTab === 'routines' ? 'active' : ''}`}
              onClick={() => setSubTab('routines')}
            >
              Routines
            </button>
          </div>
          {subTab === 'chores' ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNewChore}>
              <Plus size={14} /> New Chore
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewRoutineOpen(true)}>
              <Plus size={14} /> New Routine
            </button>
          )}
        </div>
      </div>

      {subTab === 'chores' ? (
        <>
          <div className="energy-bar" style={{ padding: '10px 14px' }}>
            <div className="pill-rail">
              {rooms.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`filter-pill ${roomFilter === r ? 'active' : ''}`}
                  onClick={() => setRoomFilter(r)}
                >
                  {r === 'all' ? 'All rooms' : r}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`filter-pill ${quickOnly ? 'active sage' : ''}`}
              onClick={() => setQuickOnly((v) => !v)}
            >
              5–10 min only
            </button>
          </div>

          {filteredChores.length === 0 ? (
            <div className="paper-card">
              <div className="empty-quiet" style={{ padding: '36px 20px' }}>
                <strong>No chores match that view.</strong>
                Try clearing the room filter or add a new home chore.
              </div>
            </div>
          ) : (
            <div className="chore-grid">
              {filteredChores.map((c) => (
                <div key={c.id} className="chore-card">
                  <div className="chore-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="chore-title" onClick={() => onEditChore(c)}>
                        {c.title}
                      </div>
                      <div className="task-chips">
                        <span className="chip">{c.room}</span>
                        <span className="chip num">{c.est_minutes}m</span>
                        <span className={`chip ${ownerChipClass(c.owner)}`}>
                          {ownerLabel(c.owner, settings)}
                        </span>
                        {c.is_top3 && c.freshness_state !== 'ready' && (
                          <span className="chip fig" style={{ gap: 4 }}>
                            <Star size={10} fill="currentColor" />
                            {c.days_until_due === 1 ? 'Anchor · Tomorrow' : 'Anchor'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {onToggleChoreTop3 && (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30, color: c.is_top3 ? 'var(--accent)' : undefined }}
                          onClick={() => onToggleChoreTop3(c)}
                          title={c.is_top3 ? 'Unpin Anchor' : 'Pin as Anchor'}
                          aria-label={c.is_top3 ? 'Unpin Anchor' : 'Pin as Anchor'}
                        >
                          <Star size={14} fill={c.is_top3 ? 'currentColor' : 'none'} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={`btn btn-sm ${c.freshness_state === 'ready' ? 'btn-primary' : 'btn-sage'}`}
                        onClick={() => onCompleteChore(c)}
                      >
                        <Check size={13} /> Done
                      </button>
                    </div>
                  </div>

                  <div className="freshness-track" aria-hidden="true">
                    <div
                      className={`freshness-fill ${c.freshness_state}`}
                      style={{ width: `${Math.max(8, c.freshness_pct)}%` }}
                    />
                  </div>

                  <div className="chore-status-row">
                    <span className={`freshness-text ${c.freshness_state}`}>{c.status_label}</span>
                    <span className="card-meta">{c.cadence_label}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="stack-lg">
          {(data.routines || []).map((r) => (
            <section key={r.id} className="paper-card">
              <div className="card-head">
                <div className="card-title-group">
                  <h2 className="card-title">{r.name}</h2>
                  <span className="chip sage">{TIME_LABELS[r.time_of_day] || r.time_of_day}</span>
                  <span className="card-meta num">
                    {r.done_count}/{r.total_count}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 32, height: 32 }}
                    onClick={() => onResetRoutine(r.id)}
                    title="Reset checklist"
                  >
                    <RotateCcw size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 32, height: 32, color: 'var(--clay)' }}
                    onClick={() => setDeleteRoutineTarget(r)}
                    title="Delete routine"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="routine-progress-track">
                <div
                  className="routine-progress-fill"
                  style={{
                    width: `${r.total_count ? Math.round((r.done_count / r.total_count) * 100) : 0}%`,
                  }}
                />
              </div>

              <div className="card-body">
                {r.steps.map((s) => (
                  <div key={s.id} className="routine-step">
                    <button
                      type="button"
                      className={`check-circle sm ${s.is_done ? 'checked' : ''}`}
                      onClick={() => onToggleRoutineStep(r.id, s)}
                      aria-label="Toggle step"
                    >
                      {s.is_done ? <Check size={11} strokeWidth={3} /> : null}
                    </button>
                    <span
                      className={`routine-step-title ${s.is_done ? 'done' : ''}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onToggleRoutineStep(r.id, s)}
                    >
                      {s.title}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => onDeleteRoutineStep(r.id, s.id)}
                      aria-label="Remove step"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}

                <form className="inline-add" onSubmit={(e) => handleAddStep(e, r.id)}>
                  <Plus size={15} color="var(--ink-muted)" />
                  <input
                    placeholder="Add a step to this routine…"
                    value={stepDrafts[r.id] || ''}
                    onChange={(e) =>
                      setStepDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                  />
                  {(stepDrafts[r.id] || '').trim() && (
                    <button type="submit" className="btn btn-sm btn-soft">
                      Add
                    </button>
                  )}
                </form>
              </div>
            </section>
          ))}
        </div>
      )}

      <SheetModal
        open={newRoutineOpen}
        onClose={() => setNewRoutineOpen(false)}
        title="New routine"
        primaryLabel="Create"
        onPrimary={handleSaveRoutine}
        primaryDisabled={!routineName.trim()}
        hasUnsavedChanges={Boolean(routineName.trim() || routineStepsText.trim())}
        footer={
          <>
            <button type="button" className="btn btn-soft" onClick={() => setNewRoutineOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSaveRoutine}>
              Create
            </button>
          </>
        }
      >
        <form onSubmit={handleSaveRoutine}>
          <div className="field">
            <label className="field-label">Routine name</label>
            <input
              className="input"
              autoFocus
              placeholder="e.g., Sunday Reset"
              value={routineName}
              onChange={(e) => setRoutineName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label">When it resets</label>
            <select className="select" value={routineTod} onChange={(e) => setRoutineTod(e.target.value)}>
              <option value="morning">Morning (daily)</option>
              <option value="afternoon">Afternoon (daily)</option>
              <option value="evening">Evening (daily)</option>
              <option value="weekly">Weekly</option>
              <option value="anytime">Anytime (daily)</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label">Steps (one per line)</label>
            <textarea
              className="textarea"
              placeholder={'Clear kitchen counters\nWipe dining table\nPrep coffee for morning'}
              value={routineStepsText}
              onChange={(e) => setRoutineStepsText(e.target.value)}
              rows={4}
            />
          </div>
        </form>
      </SheetModal>

      <ConfirmModal
        open={Boolean(deleteRoutineTarget)}
        title={`Delete “${deleteRoutineTarget?.name}”?`}
        message="This removes the routine and its checklist steps."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteRoutineTarget(null)}
        onConfirm={() => {
          onDeleteRoutine(deleteRoutineTarget.id);
          setDeleteRoutineTarget(null);
        }}
      />
    </div>
  );
}
