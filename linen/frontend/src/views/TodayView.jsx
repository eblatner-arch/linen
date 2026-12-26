import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Plus,
  RotateCcw,
  Star,
  Timer,
} from 'lucide-react';

function greetingForHour(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formattedDate(isoDate) {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

export function ownerLabel(owner, settings) {
  if (owner === 'partner') return settings?.partner_member_name || 'Partner';
  if (owner === 'shared') return 'Shared';
  return settings?.primary_member_name || 'Me';
}

export function ownerChipClass(owner) {
  if (owner === 'partner') return 'chambray';
  if (owner === 'shared') return '';
  return 'fig';
}

function TaskRow({
  task,
  settings,
  onToggleDone,
  onToggleTop3,
  onInspect,
  onToggleSubtask,
  onStartTimer,
}) {
  const [expanded, setExpanded] = useState(task.is_top3 && (task.subtasks || []).length > 0);
  const subs = task.subtasks || [];
  const subsDone = subs.filter((s) => s.is_done).length;
  const isDone = task.status === 'done';

  return (
    <div className="task-row" style={isDone ? { opacity: 0.72 } : undefined}>
      <div className="task-row-main">
        <button
          type="button"
          className={`check-circle ${isDone ? 'checked' : ''}`}
          onClick={() => onToggleDone(task)}
          aria-label={isDone ? 'Mark not done' : 'Mark done'}
          style={{ marginTop: 1 }}
        >
          {isDone ? <Check size={13} strokeWidth={2.8} /> : null}
        </button>

        <div className="task-content" onClick={() => onInspect(task)}>
          <div className={`task-title ${isDone ? 'done' : ''}`}>{task.title}</div>
          <div className="task-chips">
            <span className="chip" style={{ gap: 5 }}>
              <span className={`energy-dot ${task.energy}`} />
              {task.energy === 'low' ? 'Low' : task.energy === 'medium' ? 'Steady' : 'Focus'}
            </span>
            {task.est_minutes ? <span className="chip num">{task.est_minutes}m</span> : null}
            {task.owner !== 'primary' && (
              <span className={`chip ${ownerChipClass(task.owner)}`}>
                {ownerLabel(task.owner, settings)}
              </span>
            )}
            {subs.length > 0 && (
              <button
                type="button"
                className="chip"
                style={{ cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((v) => !v);
                }}
              >
                {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                {subsDone}/{subs.length} steps
              </button>
            )}
          </div>
        </div>

        <div className="task-row-actions">
          {!isDone && (
            <>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30 }}
                onClick={() => onStartTimer(task)}
                title="Start focus timer"
                aria-label="Start focus timer"
              >
                <Timer size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30, color: task.is_top3 ? 'var(--accent)' : undefined }}
                onClick={() => onToggleTop3(task)}
                title={task.is_top3 ? 'Unpin from Top 3' : 'Pin to Top 3'}
                aria-label="Toggle Anchor"
              >
                <Star size={14} fill={task.is_top3 ? 'currentColor' : 'none'} />
              </button>
            </>
          )}
        </div>
      </div>

      {expanded && subs.length > 0 && (
        <div className="subtask-list">
          {subs.map((s) => (
            <div key={s.id} className={`subtask-item ${s.is_done ? 'done' : ''}`}>
              <button
                type="button"
                className={`check-circle sm ${s.is_done ? 'checked' : ''}`}
                onClick={() => onToggleSubtask(task.id, s)}
                aria-label="Toggle step"
              >
                {s.is_done ? <Check size={11} strokeWidth={3} /> : null}
              </button>
              <span>{s.title}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TodayView({
  data,
  ownerFilter,
  setOwnerFilter,
  energyFilter,
  setEnergyFilter,
  onQuickAdd,
  onToggleTaskDone,
  onToggleTop3,
  onInspectTask,
  onToggleSubtask,
  onStartTimer,
  onOpenTimer,
  onOpenPickOne,
  onToggleRoutineStep,
  onResetRoutine,
  onCompleteChore,
  onNavigate,
}) {
  const settings = data.settings || {};
  const todayStr = data.today;
  const hour = data.hour ?? new Date().getHours();
  const [anchorInput, setAnchorInput] = useState('');
  const [plateInput, setPlateInput] = useState('');
  const [doneOpen, setDoneOpen] = useState(false);
  const [choresOpen, setChoresOpen] = useState(true);

  const primaryName = settings.primary_member_name || 'Me';
  const partnerName = settings.partner_member_name || 'Partner';

  // Pick default routine based on time of day
  const defaultRoutineId = useMemo(() => {
    const routines = data.routines || [];
    if (!routines.length) return null;
    const preferred = hour < 13 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    const match = routines.find((r) => r.time_of_day === preferred);
    return (match || routines[0]).id;
  }, [data.routines, hour]);

  const [selectedRoutineId, setSelectedRoutineId] = useState(null);
  const activeRoutine = useMemo(() => {
    const routines = data.routines || [];
    return routines.find((r) => r.id === (selectedRoutineId ?? defaultRoutineId)) || routines[0] || null;
  }, [data.routines, selectedRoutineId, defaultRoutineId]);

  const matchesOwner = (item) => ownerFilter === 'all' || item.owner === ownerFilter;
  const matchesEnergy = (item) => energyFilter === 'all' || item.energy === energyFilter;

  const todayTasks = useMemo(
    () => (data.tasks || []).filter((t) => t.status === 'today' && matchesOwner(t) && matchesEnergy(t)),
    [data.tasks, ownerFilter, energyFilter]
  );

  const anchorTasks = todayTasks.filter((t) => t.is_top3);
  const plateTasks = todayTasks.filter((t) => !t.is_top3);

  const doneToday = useMemo(
    () =>
      (data.tasks || []).filter(
        (t) =>
          t.status === 'done' &&
          (t.completed_at || '').slice(0, 10) === todayStr &&
          matchesOwner(t)
      ),
    [data.tasks, todayStr, ownerFilter]
  );

  const totalForWhisper = doneToday.length + (data.tasks || []).filter((t) => t.status === 'today' && matchesOwner(t)).length;

  const readyChores = useMemo(
    () =>
      (data.chores || [])
        .filter((c) => c.freshness_state === 'ready' && matchesOwner(c) && matchesEnergy(c))
        .slice(0, 3),
    [data.chores, ownerFilter, energyFilter]
  );

  const submitAnchor = (e) => {
    e.preventDefault();
    const clean = anchorInput.trim();
    if (!clean) return;
    onQuickAdd({
      title: clean,
      status: 'today',
      is_top3: true,
      energy: energyFilter === 'all' ? 'medium' : energyFilter,
      owner: ownerFilter === 'all' ? 'primary' : ownerFilter,
    });
    setAnchorInput('');
  };

  const submitPlate = (e) => {
    e.preventDefault();
    const clean = plateInput.trim();
    if (!clean) return;
    onQuickAdd({
      title: clean,
      status: 'today',
      is_top3: false,
      energy: energyFilter === 'all' ? 'medium' : energyFilter,
      owner: ownerFilter === 'all' ? 'primary' : ownerFilter,
    });
    setPlateInput('');
  };

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">{formattedDate(todayStr)}</div>
          <h1 className="view-title">
            {greetingForHour(hour)}, {data.current_user?.name || primaryName}.
          </h1>
          <p className="view-whisper">
            {doneToday.length > 0 ? (
              <>
                <em>{doneToday.length} of {totalForWhisper}</em> tucked away so far
                {data.summary?.focus_minutes_today > 0
                  ? ` · ${data.summary.focus_minutes_today}m focused`
                  : ''}
                .
              </>
            ) : totalForWhisper > 0 ? (
              <>A calm place to start — just pick one gentle anchor.</>
            ) : (
              <>Nothing pressing right now. Breathe easy.</>
            )}
          </p>
        </div>

        <div className="owner-rail" role="group" aria-label="Filter by person">
          {[
            { id: 'all', label: 'All' },
            { id: 'primary', label: primaryName },
            { id: 'partner', label: partnerName },
            { id: 'shared', label: 'Shared' },
          ].map((o) => (
            <button
              key={o.id}
              type="button"
              className={`owner-chip ${ownerFilter === o.id ? 'active' : ''}`}
              onClick={() => setOwnerFilter(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {/* Energy Check-In Strip */}
      <div className="energy-bar">
        <div className="pill-rail" role="group" aria-label="Filter by energy">
          {[
            { id: 'all', label: 'All energy', dot: null, cls: '' },
            { id: 'low', label: 'Low Battery', dot: 'low', cls: 'sage' },
            { id: 'medium', label: 'Steady', dot: 'medium', cls: 'honey' },
            { id: 'high', label: 'In the Zone', dot: 'high', cls: 'clay' },
          ].map((e) => (
            <button
              key={e.id}
              type="button"
              className={`filter-pill ${energyFilter === e.id ? `active ${e.cls}` : ''}`}
              onClick={() => setEnergyFilter(e.id)}
            >
              {e.dot ? <span className={`energy-dot ${e.dot}`} /> : null}
              {e.label}
            </button>
          ))}
        </div>

        <div className="bar-actions">
          <button type="button" className="btn btn-outline-fig btn-sm" onClick={onOpenPickOne}>
            <Compass size={14} />
            Pick one for me
          </button>
          <button type="button" className="btn btn-soft btn-sm" onClick={onOpenTimer}>
            <Timer size={14} />
            Focus timer
          </button>
        </div>
      </div>

      <div className="today-grid">
        {/* Left Primary Column */}
        <div className="stack-lg">
          {/* Today's Top 3 (Anchor) */}
          <section className="paper-card anchor-card">
            <div className="card-head">
              <div className="card-title-group">
                <h2 className="card-title">Today’s Anchor</h2>
                <span className="card-meta num">{anchorTasks.length}/3</span>
              </div>
              <span className="chip fig">Top 3</span>
            </div>
            <div className="card-body">
              {anchorTasks.length === 0 ? (
                <div className="empty-quiet" style={{ padding: '12px 0 6px', textAlign: 'left' }}>
                  Pin up to three things that would make today feel complete.
                </div>
              ) : (
                <div className="task-list">
                  {anchorTasks.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      settings={settings}
                      onToggleDone={onToggleTaskDone}
                      onToggleTop3={onToggleTop3}
                      onInspect={onInspectTask}
                      onToggleSubtask={onToggleSubtask}
                      onStartTimer={onStartTimer}
                    />
                  ))}
                </div>
              )}

              {anchorTasks.length < 3 && (
                <form className="inline-add" onSubmit={submitAnchor}>
                  <Plus size={15} color="var(--ink-muted)" />
                  <input
                    placeholder="Add an anchor for today…"
                    value={anchorInput}
                    onChange={(e) => setAnchorInput(e.target.value)}
                  />
                  {anchorInput.trim() && (
                    <button type="submit" className="btn btn-sm btn-primary">
                      Pin
                    </button>
                  )}
                </form>
              )}
            </div>
          </section>

          {/* On Today's Plate */}
          <section className="paper-card">
            <div className="card-head">
              <div className="card-title-group">
                <h2 className="card-title">On Today’s Plate</h2>
                <span className="card-meta num">{plateTasks.length}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => onNavigate('dump')}
              >
                From dump ({data.summary?.inbox_count || 0})
              </button>
            </div>
            <div className="card-body">
              {plateTasks.length === 0 ? (
                <div className="empty-quiet" style={{ padding: '10px 0 4px', textAlign: 'left' }}>
                  {energyFilter !== 'all'
                    ? 'No other tasks at this energy level right now.'
                    : 'Clear for now. Add something lightly or pull from your Brain Dump.'}
                </div>
              ) : (
                <div className="task-list">
                  {plateTasks.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      settings={settings}
                      onToggleDone={onToggleTaskDone}
                      onToggleTop3={onToggleTop3}
                      onInspect={onInspectTask}
                      onToggleSubtask={onToggleSubtask}
                      onStartTimer={onStartTimer}
                    />
                  ))}
                </div>
              )}

              <form className="inline-add" onSubmit={submitPlate}>
                <Plus size={15} color="var(--ink-muted)" />
                <input
                  placeholder="Add to today…"
                  value={plateInput}
                  onChange={(e) => setPlateInput(e.target.value)}
                />
                {plateInput.trim() && (
                  <button type="submit" className="btn btn-sm btn-soft">
                    Add
                  </button>
                )}
              </form>
            </div>
          </section>

          {/* Done Today (quiet collapsible tray) */}
          {doneToday.length > 0 && (
            <section className="paper-card tinted">
              <button
                type="button"
                className="tray-toggle"
                onClick={() => setDoneOpen((v) => !v)}
              >
                <span>Done today ({doneToday.length})</span>
                {doneOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {doneOpen && (
                <div className="card-body" style={{ paddingTop: 0 }}>
                  <div className="task-list">
                    {doneToday.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        settings={settings}
                        onToggleDone={onToggleTaskDone}
                        onToggleTop3={onToggleTop3}
                        onInspect={onInspectTask}
                        onToggleSubtask={onToggleSubtask}
                        onStartTimer={onStartTimer}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Calm Companion Column */}
        <div className="stack-lg">
          {/* Active Routine Card */}
          {activeRoutine && (
            <section className="paper-card">
              <div className="card-head" style={{ flexWrap: 'wrap' }}>
                <div className="card-title-group">
                  <h2 className="card-title">{activeRoutine.name}</h2>
                  <span className="card-meta num">
                    {activeRoutine.done_count}/{activeRoutine.total_count}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 30, height: 30 }}
                  onClick={() => onResetRoutine(activeRoutine.id)}
                  title="Reset routine for today"
                  aria-label="Reset routine"
                >
                  <RotateCcw size={14} />
                </button>
              </div>

              {(data.routines || []).length > 1 && (
                <div className="pill-rail" style={{ padding: '0 20px 10px' }}>
                  {data.routines.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className={`filter-pill ${activeRoutine.id === r.id ? 'active sage' : ''}`}
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => setSelectedRoutineId(r.id)}
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="routine-progress-track">
                <div
                  className="routine-progress-fill"
                  style={{
                    width: `${
                      activeRoutine.total_count
                        ? Math.round((activeRoutine.done_count / activeRoutine.total_count) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>

              <div className="card-body">
                {activeRoutine.steps.map((s) => (
                  <div key={s.id} className="routine-step">
                    <button
                      type="button"
                      className={`check-circle sm ${s.is_done ? 'checked' : ''}`}
                      onClick={() => onToggleRoutineStep(activeRoutine.id, s)}
                      aria-label={s.is_done ? 'Uncheck step' : 'Check step'}
                    >
                      {s.is_done ? <Check size={11} strokeWidth={3} /> : null}
                    </button>
                    <span
                      className={`routine-step-title ${s.is_done ? 'done' : ''}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onToggleRoutineStep(activeRoutine.id, s)}
                    >
                      {s.title}
                    </span>
                    <span className="card-meta num">{s.est_minutes || 3}m</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Ready Around the House */}
          <section className="paper-card">
            <button
              type="button"
              className="tray-toggle"
              onClick={() => setChoresOpen((v) => !v)}
            >
              <span style={{ fontFamily: 'var(--font-serif)', fontSize: 18, fontWeight: 500, color: 'var(--ink)' }}>
                Around the House
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="card-meta num">
                  {readyChores.length ? `${readyChores.length} ready` : 'All fresh'}
                </span>
                {choresOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </span>
            </button>

            {choresOpen && (
              <div className="card-body" style={{ paddingTop: 2 }}>
                {readyChores.length === 0 ? (
                  <div className="empty-quiet" style={{ padding: '8px 0 6px', textAlign: 'left' }}>
                    Everything looks calm and freshly tended.
                  </div>
                ) : (
                  <div className="task-list">
                    {readyChores.map((c) => (
                      <div key={c.id} className="task-row" style={{ alignItems: 'center' }}>
                        <div className="task-row-main" style={{ alignItems: 'center' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="task-title">{c.title}</div>
                            <div className="task-chips">
                              <span className="chip clay">{c.room}</span>
                              <span className="chip num">{c.est_minutes}m</span>
                              <span className="card-meta">{c.status_label}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-sage"
                            onClick={() => onCompleteChore(c)}
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => onNavigate('chores')}
                  >
                    See all chores &amp; routines
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
