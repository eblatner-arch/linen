import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Heart,
  Plus,
  RefreshCw,
  Star,
  Timer,
} from 'lucide-react';
import { ownerChipClass, ownerLabel } from './TodayView.jsx';

function parseLocalDate(isoStr) {
  const parts = String(isoStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function dayDiff(dueIso, todayIso) {
  const dueDt = parseLocalDate(dueIso);
  const todayDt = parseLocalDate(todayIso);
  if (!dueDt || !todayDt) return null;
  return Math.round((dueDt - todayDt) / 86400000);
}

function formatFriendlyDate(isoStr, todayIso) {
  if (!isoStr) return '';
  const diff = dayDiff(isoStr, todayIso);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const dt = parseLocalDate(isoStr);
  if (!dt) return isoStr;
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function TaskItemRow({
  task,
  todayStr,
  settings,
  onToggleDone,
  onToggleTop3,
  onInspect,
  onMoveToToday,
  onStartTimer,
}) {
  const isDone = task.status === 'done';
  const isSomeday = task.status === 'someday';
  const subs = task.subtasks || [];
  const subsDone = subs.filter((s) => s.is_done).length;
  const dateLabel = task.due_date ? formatFriendlyDate(task.due_date, todayStr) : '';

  return (
    <div className="task-row" style={isDone ? { opacity: 0.72 } : undefined}>
      <div className="task-row-main">
        <button
          type="button"
          className={`check-circle ${isDone ? 'checked' : ''}`}
          onClick={() => onToggleDone(task)}
          aria-label={isDone ? 'Reopen task' : 'Mark done'}
          style={{ marginTop: 1 }}
        >
          {isDone ? <Check size={13} strokeWidth={2.8} /> : null}
        </button>

        <div className="task-content" onClick={() => onInspect(task)}>
          <div className={`task-title ${isDone ? 'done' : ''}`}>{task.title}</div>
          <div className="task-chips">
            {dateLabel && !isDone && (
              <span className={`chip num ${task.due_date && task.due_date > todayStr ? 'fig' : ''}`}>
                {dateLabel}
              </span>
            )}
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
              <span className="chip num">
                {subsDone}/{subs.length} steps
              </span>
            )}
          </div>
        </div>

        <div className="task-row-actions">
          {isSomeday && onMoveToToday && (
            <button
              type="button"
              className="triage-btn"
              onClick={() => onMoveToToday(task)}
              title="Move to Today"
            >
              <ArrowRight size={11} /> Today
            </button>
          )}
          {!isDone && !isSomeday && (
            <button
              type="button"
              className={`row-icon-btn ${task.is_top3 ? 'starred' : ''}`}
              onClick={() => onToggleTop3(task)}
              title={task.is_top3 ? 'Unpin Anchor' : 'Pin as Today Anchor'}
              aria-label={task.is_top3 ? 'Unpin Anchor' : 'Pin as Today Anchor'}
            >
              <Star size={14} fill={task.is_top3 ? 'currentColor' : 'none'} />
            </button>
          )}
          {!isDone && (
            <button
              type="button"
              className="row-icon-btn"
              onClick={() => onStartTimer(task)}
              title="Start focus timer"
              aria-label="Start focus timer"
            >
              <Timer size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TasksView({
  data,
  ownerFilter,
  onChangeOwnerFilter,
  onToggleDone,
  onToggleTop3,
  onQuickCreate,
  onInspectTask,
  onMoveToToday,
  onStartTimer,
  onOpenNewTask,
}) {
  const settings = data.settings || {};
  const todayStr = data.today || '';
  const primaryName = settings.primary_member_name || 'Me';
  const partnerName = settings.partner_member_name || 'Partner';

  const [scope, setScope] = useState('all'); // 'all' | 'upcoming' | 'today' | 'someday' | 'essential'
  const [quickInput, setQuickInput] = useState('');
  const [doneOpen, setDoneOpen] = useState(false);

  const matchesOwner = (item) => ownerFilter === 'all' || item.owner === ownerFilter;

  const { todayList, tomorrowList, thisWeekList, laterList, somedayList, completedList } =
    useMemo(() => {
      const todayL = [];
      const tomorrowL = [];
      const weekL = [];
      const laterL = [];
      const somedayL = [];
      const doneL = [];

      for (const t of data.tasks || []) {
        if (!matchesOwner(t)) continue;
        if (t.status === 'inbox') continue; // inbox lives in Dump
        if (t.status === 'done') {
          doneL.push(t);
          continue;
        }
        if (scope === 'essential' && !t.is_essential) continue;
        if (t.status === 'someday') {
          somedayL.push(t);
          continue;
        }
        if (t.due_date && todayStr && t.due_date > todayStr) {
          const d = dayDiff(t.due_date, todayStr);
          if (d === 1) tomorrowL.push(t);
          else if (d !== null && d <= 7) weekL.push(t);
          else laterL.push(t);
        } else {
          todayL.push(t);
        }
      }

      const byDue = (a, b) => (a.due_date || '').localeCompare(b.due_date || '');
      tomorrowL.sort(byDue);
      weekL.sort(byDue);
      laterL.sort(byDue);
      doneL.sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));

      return {
        todayList: todayL,
        tomorrowList: tomorrowL,
        thisWeekList: weekL,
        laterList: laterL,
        somedayList: somedayL,
        completedList: doneL.slice(0, 20),
      };
    }, [data.tasks, ownerFilter, scope, todayStr]);

  const sections = useMemo(() => {
    const all = [
      { id: 'today', title: 'Today', items: todayList, show: scope === 'all' || scope === 'today' || scope === 'essential' },
      { id: 'tomorrow', title: 'Tomorrow', items: tomorrowList, show: scope === 'all' || scope === 'upcoming' || scope === 'essential' },
      { id: 'week', title: 'This Week', items: thisWeekList, show: scope === 'all' || scope === 'upcoming' || scope === 'essential' },
      { id: 'later', title: 'Later', items: laterList, show: scope === 'all' || scope === 'upcoming' || scope === 'essential' },
      { id: 'someday', title: 'Someday / Parking Lot', items: somedayList, show: scope === 'all' || scope === 'someday' || scope === 'essential' },
    ];
    return all.filter((s) => s.show && s.items.length > 0);
  }, [todayList, tomorrowList, thisWeekList, laterList, somedayList, scope]);

  const openTotal =
    todayList.length + tomorrowList.length + thisWeekList.length + laterList.length + somedayList.length;

  const handleQuickSubmit = (e) => {
    e.preventDefault();
    const clean = quickInput.trim();
    if (!clean) return;
    onQuickCreate({
      title: clean,
      status: 'today',
      energy: 'medium',
      est_minutes: 15,
      owner: ownerFilter !== 'all' ? ownerFilter : (data.current_user?.member || 'primary'),
      due_date: todayStr || undefined,
    });
    setQuickInput('');
  };

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">All to-dos &amp; upcoming</div>
          <h1 className="view-title">Tasks</h1>
          <p className="view-whisper">
            {openTotal > 0
              ? `${openTotal} open task${openTotal === 1 ? '' : 's'} — everything outside of house upkeep and lists.`
              : 'All caught up on one-off and scheduled tasks.'}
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
              onClick={() => onChangeOwnerFilter(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="energy-bar" style={{ marginBottom: 16 }}>
        <div className="pill-rail" role="group" aria-label="Filter tasks">
          {[
            { id: 'all', label: 'All open' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'today', label: 'Today' },
            { id: 'someday', label: 'Someday' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              className={`filter-pill ${scope === p.id ? 'active fig' : ''}`}
              onClick={() => setScope(p.id)}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            className={`filter-pill ${scope === 'essential' ? 'active sage' : ''}`}
            onClick={() => setScope((cur) => (cur === 'essential' ? 'all' : 'essential'))}
          >
            <Heart size={12} fill={scope === 'essential' ? 'currentColor' : 'none'} />
            Essential
          </button>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNewTask}>
          <Plus size={14} /> New Task
        </button>
      </div>

      <form className="inline-add" style={{ marginTop: 0, marginBottom: 18 }} onSubmit={handleQuickSubmit}>
        <Plus size={15} color="var(--ink-muted)" />
        <input
          placeholder="Add a task for today…"
          value={quickInput}
          onChange={(e) => setQuickInput(e.target.value)}
        />
        {quickInput.trim() && (
          <button type="submit" className="btn btn-sm btn-soft">
            Add
          </button>
        )}
      </form>

      <div className="stack-lg">
        {sections.length === 0 ? (
          <div className="paper-card" style={{ padding: '28px 20px', textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, marginBottom: 6 }}>
              No tasks match this view.
            </div>
            <div className="card-meta">
              Add a task above, or capture messy thoughts in Dump to sort later.
            </div>
          </div>
        ) : (
          sections.map((section) => (
            <section
              key={section.id}
              className={`paper-card ${section.id === 'someday' ? 'tinted' : ''}`}
            >
              <div className="card-head">
                <div className="card-title-group">
                  <h2 className="card-title">{section.title}</h2>
                  <span className="card-meta num">{section.items.length}</span>
                </div>
              </div>
              <div className="card-body">
                <div className="task-list">
                  {section.items.map((t) => (
                    <TaskItemRow
                      key={t.id}
                      task={t}
                      todayStr={todayStr}
                      settings={settings}
                      onToggleDone={onToggleDone}
                      onToggleTop3={onToggleTop3}
                      onInspect={onInspectTask}
                      onMoveToToday={onMoveToToday}
                      onStartTimer={onStartTimer}
                    />
                  ))}
                </div>
              </div>
            </section>
          ))
        )}

        {completedList.length > 0 && (
          <section className="paper-card tinted">
            <button
              type="button"
              className="tray-toggle"
              onClick={() => setDoneOpen((v) => !v)}
            >
              <span>Completed ({completedList.length})</span>
              {doneOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
            {doneOpen && (
              <div className="card-body" style={{ paddingTop: 0 }}>
                <div className="task-list">
                  {completedList.map((t) => (
                    <TaskItemRow
                      key={t.id}
                      task={t}
                      todayStr={todayStr}
                      settings={settings}
                      onToggleDone={onToggleDone}
                      onToggleTop3={onToggleTop3}
                      onInspect={onInspectTask}
                      onMoveToToday={onMoveToToday}
                      onStartTimer={onStartTimer}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
