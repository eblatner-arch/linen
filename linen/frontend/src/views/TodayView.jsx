import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Focus,
  Heart,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  Timer,
} from 'lucide-react';

function formatTotalTime(mins) {
  if (!mins || mins <= 0) return '';
  if (mins < 60) return `~${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `~${h}h` : `~${h}h ${m}m`;
}

function addDaysIso(isoStr, days) {
  if (!isoStr) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatShortIso(isoStr) {
  if (!isoStr) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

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
            {task.is_essential ? (
              <span className="chip sage" style={{ gap: 4 }}>
                <Heart size={10} fill="currentColor" />
                {task.essential_time === 'morning'
                  ? 'Essential · Morning'
                  : task.essential_time === 'evening'
                    ? 'Essential · Evening'
                    : 'Essential'}
              </span>
            ) : (
              <span className="chip" style={{ gap: 5 }}>
                <span className={`energy-dot ${task.energy}`} />
                {task.energy === 'low' ? 'Low' : task.energy === 'medium' ? 'Steady' : 'Focus'}
              </span>
            )}
            {task.est_minutes ? <span className="chip num">{task.est_minutes}m</span> : null}
            {task.recurrence_label ? (
              <span className="chip" style={{ gap: 4 }}>
                <RefreshCw size={10} />
                {task.recurrence_label}
              </span>
            ) : null}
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

function ChoreRow({
  chore,
  settings,
  isDoneToday = false,
  onComplete,
  onUndo,
  onToggleTop3,
  onEdit,
  onStartTimer,
}) {
  return (
    <div className="task-row" style={isDoneToday ? { opacity: 0.72 } : undefined}>
      <div className="task-row-main">
        <button
          type="button"
          className={`check-circle ${isDoneToday ? 'checked' : ''}`}
          onClick={() => (isDoneToday ? onUndo(chore) : onComplete(chore))}
          aria-label={isDoneToday ? 'Undo chore completion' : 'Mark chore done'}
          style={{ marginTop: 1 }}
        >
          {isDoneToday ? <Check size={13} strokeWidth={2.8} /> : null}
        </button>

        <div className="task-content" onClick={() => onEdit(chore)}>
          <div className={`task-title ${isDoneToday ? 'done' : ''}`}>{chore.title}</div>
          <div className="task-chips">
            <span className={`chip ${isDoneToday ? 'sage' : 'clay'}`} style={{ gap: 4 }}>
              <RefreshCw size={10} />
              {chore.room}
            </span>
            {chore.is_essential ? (
              <span className="chip sage" style={{ gap: 4 }}>
                <Heart size={10} fill="currentColor" />
                {chore.essential_time === 'morning'
                  ? 'Essential · Morning'
                  : chore.essential_time === 'evening'
                    ? 'Essential · Evening'
                    : 'Essential'}
              </span>
            ) : (
              <span className="chip" style={{ gap: 5 }}>
                <span className={`energy-dot ${chore.energy}`} />
                {chore.energy === 'low' ? 'Low' : chore.energy === 'medium' ? 'Steady' : 'Focus'}
              </span>
            )}
            {chore.est_minutes ? <span className="chip num">{chore.est_minutes}m</span> : null}
            {chore.owner !== 'primary' && (
              <span className={`chip ${ownerChipClass(chore.owner)}`}>
                {ownerLabel(chore.owner, settings)}
              </span>
            )}
          </div>
        </div>

        {!isDoneToday && (
          <div className="task-row-actions">
            <button
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              onClick={() => onStartTimer(chore)}
              title="Start focus timer"
              aria-label="Start focus timer"
            >
              <Timer size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30, color: chore.is_top3 ? 'var(--accent)' : undefined }}
              onClick={() => onToggleTop3(chore)}
              title={chore.is_top3 ? 'Unpin from Top 3' : 'Pin to Top 3'}
              aria-label="Toggle Anchor"
            >
              <Star size={14} fill={chore.is_top3 ? 'currentColor' : 'none'} />
            </button>
          </div>
        )}
      </div>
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
  onStartChoreTimer,
  onOpenTimer,
  onOpenOneThing,
  onOpenPickOne,
  onSweepStale,
  onToggleRoutineStep,
  onResetRoutine,
  onCompleteChore,
  onUndoChore,
  onToggleChoreTop3,
  onEditChore,
  onNavigate,
}) {
  const settings = data.settings || {};
  const todayStr = data.today;
  const hour = data.hour ?? new Date().getHours();
  const [anchorInput, setAnchorInput] = useState('');
  const [plateInput, setPlateInput] = useState('');
  const [plateFilter, setPlateFilter] = useState('all'); // 'all' | 'tasks' | 'chores'
  const [roomFilter, setRoomFilter] = useState('all');
  const [essentialsOnly, setEssentialsOnly] = useState(false);
  const [staleDismissed, setStaleDismissed] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [upcomingOpen, setUpcomingOpen] = useState(false);
  const [tomorrowAnchorsOpen, setTomorrowAnchorsOpen] = useState(false);

  const primaryName = settings.primary_member_name || 'Me';
  const partnerName = settings.partner_member_name || 'Partner';
  const routines = data.routines || [];

  // Pick default routine based on time of day
  const defaultRoutineId = useMemo(() => {
    if (!routines.length) return null;
    const preferred = hour < 13 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    const match = routines.find((r) => r.time_of_day === preferred);
    return (match || routines[0]).id;
  }, [routines, hour]);

  const [selectedRoutineId, setSelectedRoutineId] = useState(null);
  const activeRoutine = useMemo(
    () => routines.find((r) => r.id === (selectedRoutineId ?? defaultRoutineId)) || routines[0] || null,
    [routines, selectedRoutineId, defaultRoutineId]
  );

  const matchesOwner = (item) => ownerFilter === 'all' || item.owner === ownerFilter;
  const matchesEnergy = (item) => energyFilter === 'all' || item.is_essential || item.energy === energyFilter;
  const matchesEssentials = (item) => !essentialsOnly || item.is_essential || item.is_top3;

  const staleTasks = useMemo(
    () =>
      (data.tasks || []).filter(
        (t) => t.status === 'today' && t.due_date && t.due_date < todayStr && matchesOwner(t)
      ),
    [data.tasks, todayStr, ownerFilter]
  );

  const todayTasks = useMemo(
    () =>
      (data.tasks || []).filter(
        (t) =>
          t.status === 'today' &&
          (!t.due_date || t.due_date <= todayStr) &&
          matchesOwner(t) &&
          matchesEnergy(t) &&
          matchesEssentials(t)
      ),
    [data.tasks, todayStr, ownerFilter, energyFilter, essentialsOnly]
  );

  const tomorrowStr = useMemo(() => addDaysIso(todayStr, 1), [todayStr]);

  const upcomingTasks = useMemo(
    () =>
      (data.tasks || [])
        .filter((t) => t.status === 'today' && t.due_date && t.due_date > todayStr && matchesOwner(t))
        .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || '')),
    [data.tasks, todayStr, ownerFilter]
  );

  const futureAnchorItems = useMemo(() => {
    const tasks = (data.tasks || [])
      .filter(
        (t) =>
          t.status === 'today' &&
          t.is_top3 &&
          t.due_date &&
          t.due_date > todayStr &&
          matchesOwner(t)
      )
      .map((t) => ({ kind: 'task', item: t, date: t.due_date }));
    const chores = (data.chores || [])
      .filter(
        (c) =>
          c.is_top3 &&
          c.next_due_date &&
          c.next_due_date > todayStr &&
          matchesOwner(c)
      )
      .map((c) => ({ kind: 'chore', item: c, date: c.next_due_date }));
    return [...tasks, ...chores].sort((a, b) => a.date.localeCompare(b.date));
  }, [data.tasks, data.chores, todayStr, ownerFilter]);

  const hasTomorrowAnchor = futureAnchorItems.some((entry) => entry.date === tomorrowStr);

  const readyChoresAll = useMemo(
    () =>
      (data.chores || []).filter(
        (c) => c.freshness_state === 'ready' && matchesOwner(c)
      ),
    [data.chores, ownerFilter]
  );

  // Only list rooms that currently have ready chores due today
  const { todayRooms, roomCounts } = useMemo(() => {
    const counts = {};
    for (const c of readyChoresAll) {
      const r = (c.room || '').trim();
      if (!r) continue;
      counts[r] = (counts[r] || 0) + 1;
    }
    const configuredOrder = data.rooms || [];
    const present = Object.keys(counts);
    const ordered = [
      ...configuredOrder.filter((r) => counts[r]),
      ...present.filter((r) => !configuredOrder.includes(r)).sort(),
    ];
    return { todayRooms: ordered, roomCounts: counts };
  }, [readyChoresAll, data.rooms]);

  useEffect(() => {
    if (roomFilter !== 'all' && !todayRooms.includes(roomFilter)) {
      setRoomFilter('all');
    }
  }, [todayRooms, roomFilter]);

  const readyChores = useMemo(
    () =>
      readyChoresAll.filter(
        (c) =>
          matchesEnergy(c) &&
          matchesEssentials(c) &&
          (roomFilter === 'all' || c.room === roomFilter)
      ),
    [readyChoresAll, energyFilter, essentialsOnly, roomFilter]
  );

  // Unified Today's Anchor (Top 3 tasks + pinned ready chores)
  const anchorItems = useMemo(
    () => [
      ...(roomFilter === 'all' ? todayTasks.filter((t) => t.is_top3).map((t) => ({ kind: 'task', item: t })) : []),
      ...readyChores.filter((c) => c.is_top3).map((c) => ({ kind: 'chore', item: c })),
    ],
    [todayTasks, readyChores, roomFilter]
  );

  // Unified On Today's Plate (remaining tasks + ready chores)
  const plateTasks = roomFilter === 'all' ? todayTasks.filter((t) => !t.is_top3) : [];
  const plateChores = readyChores.filter((c) => !c.is_top3);
  const plateItems = useMemo(() => {
    const out = [];
    if (plateFilter !== 'chores') {
      out.push(...plateTasks.map((t) => ({ kind: 'task', item: t })));
    }
    if (plateFilter !== 'tasks') {
      out.push(...plateChores.map((c) => ({ kind: 'chore', item: c })));
    }
    return out;
  }, [plateTasks, plateChores, plateFilter]);

  // Accurate Done Today (tasks + chores completed today)
  const doneTasksToday = useMemo(
    () =>
      (data.tasks || []).filter(
        (t) =>
          t.status === 'done' &&
          (t.completed_at || '').slice(0, 10) === todayStr &&
          matchesOwner(t)
      ),
    [data.tasks, todayStr, ownerFilter]
  );

  const doneChoresToday = useMemo(
    () =>
      (data.chores || []).filter(
        (c) =>
          (c.last_completed_at || '').slice(0, 10) === todayStr &&
          c.freshness_state !== 'ready' &&
          matchesOwner(c)
      ),
    [data.chores, todayStr, ownerFilter]
  );

  const doneCount = doneTasksToday.length + doneChoresToday.length;
  const openCountAllEnergy = useMemo(() => {
    const t = (data.tasks || []).filter(
      (x) => x.status === 'today' && (!x.due_date || x.due_date <= todayStr) && matchesOwner(x)
    ).length;
    const c = (data.chores || []).filter((x) => x.freshness_state === 'ready' && matchesOwner(x)).length;
    return t + c;
  }, [data.tasks, data.chores, todayStr, ownerFilter]);
  const totalForWhisper = doneCount + openCountAllEnergy;
  const totalOpenMinutes = useMemo(() => {
    const tMins = roomFilter === 'all' ? todayTasks.reduce((s, t) => s + (Number(t.est_minutes) || 0), 0) : 0;
    const cMins = readyChores.reduce((s, c) => s + (Number(c.est_minutes) || 0), 0);
    return tMins + cMins;
  }, [todayTasks, readyChores, roomFilter]);
  const totalTimeLabel = formatTotalTime(totalOpenMinutes);

  const firstFocusTarget = useMemo(() => {
    if (anchorItems.length > 0) return anchorItems[0];
    if (plateItems.length > 0) return plateItems[0];
    return null;
  }, [anchorItems, plateItems]);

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
            {essentialsOnly ? (
              <>
                <em>Essentials mode</em> — just what matters most today. That’s enough.
              </>
            ) : doneCount > 0 ? (
              <>
                <em>{doneCount} of {totalForWhisper}</em> tucked away so far
                {totalTimeLabel ? ` · ${totalTimeLabel} left` : ''}
                {data.summary?.focus_minutes_today > 0
                  ? ` · ${data.summary.focus_minutes_today}m focused`
                  : ''}
                .
              </>
            ) : openCountAllEnergy > 0 ? (
              <>
                <em>{openCountAllEnergy}</em> gentle {openCountAllEnergy === 1 ? 'thing' : 'things'} on today’s plate
                {totalTimeLabel ? ` (${totalTimeLabel} total)` : ''} — pick one anchor to begin.
              </>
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

      {/* Shame-Free Fresh Slate Banner */}
      {staleTasks.length > 0 && !staleDismissed && (
        <div className="fresh-slate-banner">
          <div className="fresh-slate-text">
            <strong>
              {staleTasks.length} unfinished {staleTasks.length === 1 ? 'item' : 'items'}
            </strong>{' '}
            carried over from earlier — want a fresh slate?
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={onSweepStale}>
              Sweep to Dump
            </button>
            <button type="button" className="btn btn-sm btn-soft" onClick={() => setStaleDismissed(true)}>
              Keep here
            </button>
          </div>
        </div>
      )}

      {/* Energy Check-In Strip */}
      <div className="energy-bar">
        <div className="pill-rail" role="group" aria-label="Filter by energy">
          {[
            { id: 'all', label: 'All', dot: null, cls: '' },
            { id: 'low', label: 'Low', dot: 'low', cls: 'sage' },
            { id: 'medium', label: 'Steady', dot: 'medium', cls: 'honey' },
            { id: 'high', label: 'Focus', dot: 'high', cls: 'clay' },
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
          <button
            type="button"
            className={`filter-pill ${essentialsOnly ? 'active sage' : ''}`}
            onClick={() => setEssentialsOnly((v) => !v)}
            title="Show only Essential & Anchor items"
          >
            <Heart size={12} fill={essentialsOnly ? 'currentColor' : 'none'} />
            Essentials
          </button>
        </div>

        <div className="bar-actions">
          {firstFocusTarget && (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => onOpenOneThing(firstFocusTarget)}
              title="Focus on just one thing"
            >
              <Focus size={14} />
              One Thing
            </button>
          )}
          <button type="button" className="btn btn-outline-fig btn-sm" onClick={onOpenPickOne}>
            <Compass size={14} />
            Pick one for me
          </button>
          <button type="button" className="btn btn-soft btn-sm" onClick={onOpenTimer}>
            <Timer size={14} />
            Timer
          </button>
        </div>
      </div>

      {/* Room Filter Bar (only rooms with chores due today) */}
      {todayRooms.length > 0 && (
        <div className="energy-bar" style={{ padding: '10px 14px', marginTop: -8 }}>
          <div className="pill-rail" role="group" aria-label="Filter by room">
            <button
              type="button"
              className={`filter-pill ${roomFilter === 'all' ? 'active' : ''}`}
              onClick={() => setRoomFilter('all')}
            >
              All rooms
            </button>
            {todayRooms.map((r) => (
              <button
                key={r}
                type="button"
                className={`filter-pill ${roomFilter === r ? 'active clay' : ''}`}
                onClick={() => setRoomFilter((cur) => (cur === r ? 'all' : r))}
              >
                {r} <span className="num" style={{ opacity: 0.72, fontSize: 11 }}>{roomCounts[r]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={`today-grid ${activeRoutine ? '' : 'single-col'}`}>
        {/* Primary Unified Column */}
        <div className="stack-lg">
          {/* Today's Top 3 (Anchor) */}
          <section className="paper-card anchor-card">
            <div className="card-head">
              <div className="card-title-group">
                <h2 className="card-title">Today’s Anchor</h2>
                <span className="card-meta num">{anchorItems.length}/3</span>
              </div>
              <span className="chip fig">Top 3</span>
            </div>
            <div className="card-body">
              {anchorItems.length === 0 ? (
                <div className="empty-quiet" style={{ padding: '12px 0 6px', textAlign: 'left' }}>
                  Pin up to three tasks or chores that would make today feel complete.
                </div>
              ) : (
                <div className="task-list">
                  {anchorItems.map(({ kind, item }) =>
                    kind === 'chore' ? (
                      <ChoreRow
                        key={`chore-${item.id}`}
                        chore={item}
                        settings={settings}
                        onComplete={onCompleteChore}
                        onUndo={onUndoChore}
                        onToggleTop3={onToggleChoreTop3}
                        onEdit={onEditChore}
                        onStartTimer={onStartChoreTimer}
                      />
                    ) : (
                      <TaskRow
                        key={`task-${item.id}`}
                        task={item}
                        settings={settings}
                        onToggleDone={onToggleTaskDone}
                        onToggleTop3={onToggleTop3}
                        onInspect={onInspectTask}
                        onToggleSubtask={onToggleSubtask}
                        onStartTimer={onStartTimer}
                      />
                    )
                  )}
                </div>
              )}

              {anchorItems.length < 3 && (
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

              {futureAnchorItems.length > 0 && (
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--hairline)' }}>
                  <button
                    type="button"
                    onClick={() => setTomorrowAnchorsOpen((v) => !v)}
                    style={{
                      display: 'flex',
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '2px 0',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: 'var(--ink-soft)',
                      }}
                    >
                      <Star size={12} fill="var(--accent)" color="var(--accent)" />
                      {hasTomorrowAnchor ? 'Pinned for tomorrow' : 'Pre-pinned anchors'}{' '}
                      <span className="num" style={{ color: 'var(--ink-muted)', fontWeight: 500 }}>
                        ({futureAnchorItems.length})
                      </span>
                    </span>
                    {tomorrowAnchorsOpen ? (
                      <ChevronDown size={14} color="var(--ink-muted)" />
                    ) : (
                      <ChevronRight size={14} color="var(--ink-muted)" />
                    )}
                  </button>

                  {tomorrowAnchorsOpen && (
                    <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {futureAnchorItems.map(({ kind, item, date }) => (
                        <div key={`future-${kind}-${item.id}`} className="task-row">
                          <div className="task-row-main" style={{ alignItems: 'center' }}>
                            <div
                              className="task-content"
                              onClick={() => (kind === 'chore' ? onEditChore(item) : onInspectTask(item))}
                            >
                              <div className="task-title">{item.title}</div>
                              <div className="task-chips">
                                {date !== tomorrowStr && (
                                  <span className="chip chambray num">{formatShortIso(date)}</span>
                                )}
                                {kind === 'chore' && (
                                  <span className="chip clay" style={{ gap: 4 }}>
                                    <RefreshCw size={10} /> {item.room}
                                  </span>
                                )}
                                {item.owner !== 'primary' && (
                                  <span className={`chip ${ownerChipClass(item.owner)}`}>
                                    {ownerLabel(item.owner, settings)}
                                  </span>
                                )}
                                {item.est_minutes ? (
                                  <span className="chip num">{item.est_minutes}m</span>
                                ) : null}
                              </div>
                            </div>
                            <div className="task-row-actions">
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 28, height: 28, color: 'var(--accent)' }}
                                onClick={() =>
                                  kind === 'chore' ? onToggleChoreTop3(item) : onToggleTop3(item)
                                }
                                title="Unpin from tomorrow"
                                aria-label="Unpin from tomorrow"
                              >
                                <Star size={14} fill="currentColor" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Unified On Today's Plate (Tasks + Ready Chores) */}
          <section className="paper-card">
            <div className="card-head" style={{ flexWrap: 'wrap' }}>
              <div className="card-title-group">
                <h2 className="card-title">On Today’s Plate</h2>
                <span className="card-meta num">{plateItems.length}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {plateChores.length > 0 && (
                  <div className="segmented" style={{ padding: 2 }}>
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'tasks', label: 'Tasks' },
                      { id: 'chores', label: `Chores (${plateChores.length})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`seg-btn ${plateFilter === f.id ? 'active' : ''}`}
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={() => setPlateFilter(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => onNavigate('dump')}
                >
                  From dump ({data.summary?.inbox_count || 0})
                </button>
              </div>
            </div>
            <div className="card-body">
              {plateItems.length === 0 ? (
                <div className="empty-quiet" style={{ padding: '10px 0 4px', textAlign: 'left' }}>
                  {energyFilter !== 'all'
                    ? 'Nothing else waiting at this energy level right now.'
                    : 'Clear for now. Add something lightly or pull from your Brain Dump.'}
                </div>
              ) : (
                <div className="task-list">
                  {plateItems.map(({ kind, item }) =>
                    kind === 'chore' ? (
                      <ChoreRow
                        key={`chore-${item.id}`}
                        chore={item}
                        settings={settings}
                        onComplete={onCompleteChore}
                        onUndo={onUndoChore}
                        onToggleTop3={onToggleChoreTop3}
                        onEdit={onEditChore}
                        onStartTimer={onStartChoreTimer}
                      />
                    ) : (
                      <TaskRow
                        key={`task-${item.id}`}
                        task={item}
                        settings={settings}
                        onToggleDone={onToggleTaskDone}
                        onToggleTop3={onToggleTop3}
                        onInspect={onInspectTask}
                        onToggleSubtask={onToggleSubtask}
                        onStartTimer={onStartTimer}
                      />
                    )
                  )}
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

          {/* Done Today (Tasks + Chores completed today) */}
          {doneCount > 0 && (
            <section className="paper-card tinted">
              <button
                type="button"
                className="tray-toggle"
                onClick={() => setDoneOpen((v) => !v)}
              >
                <span>Done today ({doneCount})</span>
                {doneOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {doneOpen && (
                <div className="card-body" style={{ paddingTop: 0 }}>
                  <div className="task-list">
                    {doneTasksToday.map((t) => (
                      <TaskRow
                        key={`done-task-${t.id}`}
                        task={t}
                        settings={settings}
                        onToggleDone={onToggleTaskDone}
                        onToggleTop3={onToggleTop3}
                        onInspect={onInspectTask}
                        onToggleSubtask={onToggleSubtask}
                        onStartTimer={onStartTimer}
                      />
                    ))}
                    {doneChoresToday.map((c) => (
                      <ChoreRow
                        key={`done-chore-${c.id}`}
                        chore={c}
                        settings={settings}
                        isDoneToday
                        onComplete={onCompleteChore}
                        onUndo={onUndoChore}
                        onToggleTop3={onToggleChoreTop3}
                        onEdit={onEditChore}
                        onStartTimer={onStartChoreTimer}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Upcoming Scheduled / Spawned Repeating Tasks */}
          {upcomingTasks.length > 0 && (
            <section className="paper-card tinted">
              <button
                type="button"
                className="tray-toggle"
                onClick={() => setUpcomingOpen((v) => !v)}
              >
                <span>Upcoming ({upcomingTasks.length})</span>
                {upcomingOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {upcomingOpen && (
                <div className="card-body" style={{ paddingTop: 0 }}>
                  <div className="task-list">
                    {upcomingTasks.map((t) => (
                      <div key={`up-${t.id}`} className="task-row">
                        <div className="task-row-main" style={{ alignItems: 'center' }}>
                          <div className="task-content" onClick={() => onInspectTask(t)}>
                            <div className="task-title">{t.title}</div>
                            <div className="task-chips">
                              <span className="chip chambray num">{t.due_date}</span>
                              {t.is_top3 && (
                                <span className="chip fig" style={{ gap: 4 }}>
                                  <Star size={10} fill="currentColor" /> Anchor
                                </span>
                              )}
                              {t.recurrence_label && (
                                <span className="chip" style={{ gap: 4 }}>
                                  <RefreshCw size={10} />
                                  {t.recurrence_label}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Optional Routine Companion Column (hidden when no routines exist so layout stays centered) */}
        {activeRoutine && (
          <div className="stack-lg">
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

              {routines.length > 1 && (
                <div className="pill-rail" style={{ padding: '0 20px 10px' }}>
                  {routines.map((r) => (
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
          </div>
        )}
      </div>
    </div>
  );
}
