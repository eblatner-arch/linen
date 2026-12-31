import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Home,
  Inbox,
  ListChecks,
  ListTodo,
  Moon,
  Plus,
  Settings,
  Sun,
  Timer,
} from 'lucide-react';
import { api, loadPersistedBootstrap, warmUp } from './api.js';
import { playSoftChime } from './sound.js';
import TodayView from './views/TodayView.jsx';
import TasksView from './views/TasksView.jsx';
import ChoresView from './views/ChoresView.jsx';
import DumpView from './views/DumpView.jsx';
import ListsView from './views/ListsView.jsx';
import SettingsView from './views/SettingsView.jsx';
import FocusTimerModal, { formatClock } from './components/FocusTimerModal.jsx';
import OneThingOverlay from './components/OneThingOverlay.jsx';
import PickOneModal from './components/PickOneModal.jsx';
import TaskInspector from './components/TaskInspector.jsx';
import ChoreModal from './components/ChoreModal.jsx';

function LinenMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 19V8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path
        d="M12 14.8C9 14.5 7 12.6 6.9 9.5C9.9 9.6 11.9 11.6 12 14.8Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.12"
      />
      <path
        d="M12 12.2C14.9 12 16.9 10.1 17 7.1C14.1 7.2 12.1 9.1 12 12.2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <path d="M8.6 19H15.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="5.7" r="1.25" fill="currentColor" />
    </svg>
  );
}

const EMPTY_DATA = {
  settings: {
    primary_member_name: 'Me',
    partner_member_name: 'Partner',
    timezone: 'America/New_York',
  },
  today: new Date().toISOString().slice(0, 10),
  hour: new Date().getHours(),
  summary: { today_open: 0, done_today: 0, inbox_count: 0, ready_chores: 0, focus_minutes_today: 0 },
  tasks: [],
  chores: [],
  routines: [],
  lists: [],
  rooms: [],
};

function applyThemeAttr(mode) {
  const isDark =
    mode === 'dark' ||
    (mode === 'auto' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#171413' : '#FAF7F2');
}

const VALID_TABS = new Set(['today', 'tasks', 'chores', 'dump', 'lists', 'settings']);

function getInitialTab() {
  try {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param && VALID_TABS.has(param)) return param;
  } catch {
    // ignore
  }
  return 'today';
}

export default function App() {
  const [data, setData] = useState(() => loadPersistedBootstrap() || EMPTY_DATA);
  const [tab, setTab] = useState(getInitialTab);
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [energyFilter, setEnergyFilter] = useState('all');
  const [themeMode, setThemeMode] = useState(() => {
    try {
      return localStorage.getItem('linen-theme') || 'light';
    } catch {
      return 'light';
    }
  });

  // Modals
  const [inspector, setInspector] = useState({ open: false, mode: 'create', task: null, defaultStatus: 'today' });
  const [choreModal, setChoreModal] = useState({ open: false, chore: null });
  const [timerOpen, setTimerOpen] = useState(false);
  const [oneThing, setOneThing] = useState({ open: false, kind: null, id: null });
  const [pickOne, setPickOne] = useState({ open: false, loading: false, item: null, excluded: [] });
  const [toasts, setToasts] = useState([]);

  // Focus timer state (lives in App so it keeps ticking while user navigates)
  const [timer, setTimer] = useState({
    durationMinutes: 15,
    totalSeconds: 15 * 60,
    remainingSeconds: 15 * 60,
    running: false,
    hasStarted: false,
    soundEnabled: true,
    label: 'Open focus',
    target: null, // { kind: 'task'|'chore', id, title }
    sessionId: null,
  });

  const refreshTimerRef = useRef(null);
  const toastIdRef = useRef(1);
  const timerCompletedRef = useRef(false);

  const pushToast = useCallback((message, action = null) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 5000 : 2800);
  }, []);

  const dismissToast = (id) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const refresh = useCallback(async () => {
    try {
      const fresh = await api.getBootstrap();
      setData(fresh);
    } catch {
      // keep cached view quietly
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => refresh(), 120);
  }, [refresh]);

  // Initial load + background cache warm-up + theme sync
  useEffect(() => {
    applyThemeAttr(themeMode);
    refresh();
    warmUp();
  }, [refresh, themeMode]);

  useEffect(() => {
    if (themeMode !== 'auto' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeAttr('auto');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [themeMode]);

  // SSE live sync + iOS PWA wake-up refresh + notification click navigation
  useEffect(() => {
    let es = null;
    try {
      es = new EventSource('./api/events');
      es.addEventListener('update', () => scheduleRefresh());
    } catch {
      // SSE optional
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') scheduleRefresh();
    };
    const onPageShow = (e) => {
      if (e.persisted) scheduleRefresh();
    };
    const onSwMessage = (event) => {
      const msg = event.data;
      if (msg && msg.type === 'LINEN_NAVIGATE' && VALID_TABS.has(msg.tab)) {
        setTab(msg.tab);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    navigator.serviceWorker?.addEventListener?.('message', onSwMessage);

    return () => {
      es?.close();
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
    };
  }, [scheduleRefresh]);

  // Focus timer tick loop (pure state updater — no side effects inside setTimer)
  useEffect(() => {
    if (!timer.running) return;
    const id = setInterval(() => {
      setTimer((prev) => {
        if (!prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          return { ...prev, remainingSeconds: 0, running: false };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timer.running]);

  // Focus timer completion side effects (runs strictly once per finished session)
  useEffect(() => {
    if (!timer.hasStarted || timer.running || timer.remainingSeconds !== 0) {
      if (timer.remainingSeconds > 0) timerCompletedRef.current = false;
      return;
    }
    if (timerCompletedRef.current) return;
    timerCompletedRef.current = true;
    if (timer.soundEnabled) playSoftChime();
    if (timer.sessionId) {
      api
        .finishFocus(timer.sessionId, { completed: true, ended: true })
        .then(() => scheduleRefresh())
        .catch(() => {});
    }
    pushToast(`Focus session complete — ${timer.label}`);
  }, [
    timer.hasStarted,
    timer.running,
    timer.remainingSeconds,
    timer.soundEnabled,
    timer.sessionId,
    timer.label,
    pushToast,
    scheduleRefresh,
  ]);

  const handleChangeTheme = (mode) => {
    setThemeMode(mode);
    try {
      localStorage.setItem('linen-theme', mode);
    } catch {
      // ignore
    }
    applyThemeAttr(mode);
    api.updateSettings({ theme: mode }).catch(() => {});
  };

  const toggleQuickTheme = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    handleChangeTheme(isDark ? 'light' : 'dark');
  };

  // ---------- Task Actions (optimistic + background reconcile) ----------
  const handleCreateTask = async (payload) => {
    try {
      await api.createTask(payload);
      await refresh();
      pushToast(payload.status === 'inbox' ? 'Saved to Brain Dump' : 'Added to today');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleUpdateTask = async (taskId, patch) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, ...patch, is_top3: patch.status && patch.status !== 'today' ? false : (patch.is_top3 ?? t.is_top3) } : t
      ),
    }));
    try {
      await api.updateTask(taskId, patch);
      await refresh();
    } catch (err) {
      pushToast(err.message);
      refresh();
    }
  };

  const handleToggleTaskDone = async (task) => {
    const nextStatus = task.status === 'done' ? 'today' : 'done';
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: nextStatus,
              completed_at: nextStatus === 'done' ? new Date().toISOString() : null,
            }
          : t
      ),
    }));
    try {
      await api.updateTask(task.id, { status: nextStatus });
      if (nextStatus === 'done') {
        pushToast('Tucked away', {
          label: 'Undo',
          onClick: () => handleUpdateTask(task.id, { status: 'today' }),
        });
      }
      await refresh();
    } catch (err) {
      pushToast(err.message);
      refresh();
    }
  };

  const handleToggleTop3 = async (task) => {
    await handleUpdateTask(task.id, { is_top3: !task.is_top3, status: 'today' });
  };

  const handleDeleteTask = async (taskId) => {
    setData((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) }));
    try {
      await api.deleteTask(taskId);
      await refresh();
    } catch (err) {
      pushToast(err.message);
      refresh();
    }
  };

  const handlePushTomorrow = async (taskId) => {
    try {
      await api.pushTomorrow(taskId);
      await refresh();
      pushToast('Moved off today — no pressure');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleAutoBreakdown = async (taskId) => {
    try {
      const res = await api.autoBreakdown(taskId);
      await refresh();
      pushToast(res.added > 0 ? `Added ${res.added} tiny steps` : 'Steps already added');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleSweepStale = async () => {
    try {
      const res = await api.sweepStaleTasks();
      await refresh();
      pushToast(`Swept ${res.swept} ${res.swept === 1 ? 'item' : 'items'} to Brain Dump — fresh slate`);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleStartBreather = () => {
    setTimer((prev) => ({
      ...prev,
      durationMinutes: 5,
      totalSeconds: 300,
      remainingSeconds: 300,
      running: true,
      hasStarted: true,
      label: 'Transition breather',
      target: null,
      sessionId: null,
    }));
    pushToast('5-minute breather started');
  };

  const openOneThingOverlay = (targetObj) => {
    if (!targetObj) return;
    const kind = targetObj.kind === 'chore' ? 'chore' : 'task';
    const item = targetObj.item || targetObj;
    const mins = item?.est_minutes ? Math.min(Math.max(2, item.est_minutes), 25) : 5;
    setOneThing({ open: true, kind, id: item.id });
    setTimer((prev) => ({
      ...prev,
      durationMinutes: mins,
      totalSeconds: mins * 60,
      remainingSeconds: mins * 60,
      running: false,
      hasStarted: false,
      label: item.title,
      target: { kind, id: item.id, title: item.title },
      sessionId: null,
    }));
  };

  const handleBatchDump = async (payload) => {
    try {
      const res = await api.batchDump(payload);
      await refresh();
      pushToast(`Captured ${res.count} ${res.count === 1 ? 'item' : 'items'}`);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleCommitAiDump = async (items) => {
    try {
      const res = await api.commitAiDump(items);
      await refresh();
      const c = res.created || {};
      const parts = [];
      if (c.tasks) parts.push(`${c.tasks} ${c.tasks === 1 ? 'task' : 'tasks'}`);
      if (c.chores) parts.push(`${c.chores} ${c.chores === 1 ? 'chore' : 'chores'}`);
      if (c.list_items) parts.push(`${c.list_items} list ${c.list_items === 1 ? 'item' : 'items'}`);
      pushToast(parts.length ? `Saved ${parts.join(' · ')}` : 'Saved');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleAddSubtask = async (taskId, title) => {
    try {
      await api.addSubtask(taskId, title);
      await refresh();
      setInspector((prev) =>
        prev.open && prev.task?.id === taskId ? prev : prev
      );
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleToggleSubtask = async (taskId, sub) => {
    const nextDone = !sub.is_done;
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: t.subtasks.map((s) => (s.id === sub.id ? { ...s, is_done: nextDone } : s)) }
          : t
      ),
    }));
    try {
      await api.updateSubtask(sub.id, { is_done: nextDone });
      await refresh();
    } catch {
      refresh();
    }
  };

  const handleDeleteSubtask = async (taskId, subId) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) } : t
      ),
    }));
    try {
      await api.deleteSubtask(subId);
      await refresh();
    } catch {
      refresh();
    }
  };

  const handlePromoteChore = async (taskId, payload) => {
    try {
      await api.promoteChore(taskId, payload);
      await refresh();
      pushToast('Added to Home Chores');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleMoveToList = async (taskId, listId) => {
    try {
      await api.moveToList(taskId, { list_id: listId });
      await refresh();
      pushToast('Moved to list');
    } catch (err) {
      pushToast(err.message);
    }
  };

  // ---------- Chores & Routines ----------
  const handleCompleteChore = async (chore) => {
    try {
      const actor = data.current_user?.member || (ownerFilter === 'partner' ? 'partner' : 'primary');
      await api.completeChore(chore.id, actor);
      await refresh();
      pushToast(`${chore.title} — fresh again`, {
        label: 'Undo',
        onClick: async () => {
          await api.undoChore(chore.id);
          refresh();
        },
      });
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleCreateChore = async (payload) => {
    try {
      await api.createChore(payload);
      await refresh();
      pushToast('Chore added');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleUpdateChore = async (id, payload) => {
    try {
      await api.updateChore(id, payload);
      await refresh();
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleToggleChoreTop3 = async (chore) => {
    const nextPin = !chore.is_top3;
    setData((prev) => ({
      ...prev,
      chores: prev.chores.map((c) => (c.id === chore.id ? { ...c, is_top3: nextPin } : c)),
    }));
    try {
      await api.updateChore(chore.id, { is_top3: nextPin });
      await refresh();
    } catch (err) {
      pushToast(err.message);
      refresh();
    }
  };

  const handleUndoChore = async (chore) => {
    try {
      await api.undoChore(chore.id);
      await refresh();
      pushToast(`${chore.title} — back on today's plate`);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleDeleteChore = async (id) => {
    try {
      await api.deleteChore(id);
      await refresh();
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleToggleRoutineStep = async (routineId, step) => {
    const nextDone = !step.is_done;
    setData((prev) => ({
      ...prev,
      routines: prev.routines.map((r) => {
        if (r.id !== routineId) return r;
        const steps = r.steps.map((s) => (s.id === step.id ? { ...s, is_done: nextDone } : s));
        return { ...r, steps, done_count: steps.filter((s) => s.is_done).length };
      }),
    }));
    try {
      await api.toggleRoutineStep(step.id);
      await refresh();
    } catch {
      refresh();
    }
  };

  const handleResetRoutine = async (routineId) => {
    await api.resetRoutineToday(routineId);
    await refresh();
  };

  const handleCreateRoutine = async (payload) => {
    await api.createRoutine(payload);
    await refresh();
    pushToast('Routine created');
  };

  const handleDeleteRoutine = async (id) => {
    await api.deleteRoutine(id);
    await refresh();
  };

  const handleAddRoutineStep = async (rid, payload) => {
    await api.addRoutineStep(rid, payload);
    await refresh();
  };

  const handleDeleteRoutineStep = async (_rid, stepId) => {
    await api.deleteRoutineStep(stepId);
    await refresh();
  };

  // ---------- Lists ----------
  const handleCreateList = async (payload) => {
    await api.createList(payload);
    await refresh();
    pushToast('List created');
  };

  const handleDeleteList = async (id) => {
    await api.deleteList(id);
    await refresh();
  };

  const handleAddListItem = async (listId, payload) => {
    await api.addListItem(listId, payload);
    await refresh();
  };

  const handleToggleListItem = async (listId, item) => {
    const nextChecked = !item.is_checked;
    setData((prev) => ({
      ...prev,
      lists: prev.lists.map((l) => {
        if (l.id !== listId) return l;
        const items = l.items.map((i) => (i.id === item.id ? { ...i, is_checked: nextChecked } : i));
        return {
          ...l,
          items,
          open_count: items.filter((i) => !i.is_checked).length,
          checked_count: items.filter((i) => i.is_checked).length,
        };
      }),
    }));
    try {
      await api.updateListItem(item.id, { is_checked: nextChecked });
      await refresh();
    } catch {
      refresh();
    }
  };

  const handleDeleteListItem = async (_listId, itemId) => {
    await api.deleteListItem(itemId);
    await refresh();
  };

  const handleClearChecked = async (listId) => {
    await api.clearChecked(listId);
    await refresh();
  };

  // ---------- Focus Timer ----------
  const startTimerForTarget = (target, autoStart = true) => {
    timerCompletedRef.current = false;
    const mins = target?.est_minutes ? Math.min(Math.max(5, target.est_minutes), 45) : 15;
    const isChore = target?.kind === 'chore';
    setTimer((prev) => ({
      ...prev,
      durationMinutes: mins,
      totalSeconds: mins * 60,
      remainingSeconds: mins * 60,
      running: autoStart,
      hasStarted: autoStart,
      label: target ? target.title : 'Open focus',
      target: target ? { kind: isChore ? 'chore' : 'task', id: target.id, title: target.title } : null,
      sessionId: null,
    }));
    setTimerOpen(true);
    if (autoStart) {
      api
        .startFocus({
          task_id: target && !isChore ? target.id : null,
          chore_id: target && isChore ? target.id : null,
          label: target ? target.title : 'Open focus',
          duration_minutes: mins,
        })
        .then((s) => setTimer((prev) => ({ ...prev, sessionId: s.id })))
        .catch(() => {});
    }
  };

  const handleTimerStart = () => {
    timerCompletedRef.current = false;
    const restarting = timer.remainingSeconds === 0;
    const nextRem = restarting ? timer.durationMinutes * 60 : timer.remainingSeconds;
    setTimer((prev) => ({
      ...prev,
      remainingSeconds: nextRem,
      totalSeconds: restarting ? prev.durationMinutes * 60 : prev.totalSeconds,
      running: true,
      hasStarted: true,
    }));
    if (!timer.sessionId || restarting) {
      api
        .startFocus({
          task_id: timer.target?.kind === 'task' ? timer.target.id : null,
          chore_id: timer.target?.kind === 'chore' ? timer.target.id : null,
          label: timer.label || 'Open focus',
          duration_minutes: timer.durationMinutes,
        })
        .then((s) => setTimer((prev) => ({ ...prev, sessionId: s.id })))
        .catch(() => {});
    }
  };

  const handleMarkTimerTargetDone = async () => {
    const tgt = timer.target;
    setTimer((prev) => ({ ...prev, running: false }));
    if (timer.sessionId) {
      api.finishFocus(timer.sessionId, { completed: true, ended: true }).catch(() => {});
    }
    if (tgt?.kind === 'task') {
      await api.updateTask(tgt.id, { status: 'done' });
    } else if (tgt?.kind === 'chore') {
      await api.completeChore(tgt.id, 'primary');
    }
    setTimerOpen(false);
    await refresh();
    pushToast('Nicely done');
  };

  // ---------- Pick One ----------
  const fetchPickOne = async (excludedList = []) => {
    setPickOne((prev) => ({ ...prev, open: true, loading: true, excluded: excludedList }));
    try {
      const res = await api.pickOne({
        energy: energyFilter,
        owner: ownerFilter,
        exclude: excludedList,
      });
      const item = res.item;
      setPickOne({
        open: true,
        loading: false,
        item,
        excluded: item ? [...excludedList, item.key] : excludedList,
      });
    } catch {
      setPickOne((prev) => ({ ...prev, loading: false }));
    }
  };

  // ---------- Settings & HA Notifications ----------
  const handleSaveSettings = async (patch) => {
    try {
      await api.updateSettings(patch);
      await refresh();
      pushToast('Preferences saved');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleRenameRoom = async (oldName, newName) => {
    try {
      await api.renameRoom(oldName, newName);
      await refresh();
      pushToast(`Renamed room to "${newName}"`);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleTestNotify = async (target, serviceOverride, appUrlOverride) => {
    try {
      const res = await api.testNotify(target, serviceOverride, appUrlOverride);
      pushToast(res.sent ? 'Test notification sent!' : res.detail);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handlePreviewNotify = async (kind, targetOverride) => {
    try {
      const res = await api.previewNotify(kind, true, targetOverride);
      const sentAny = (res.results || []).some((r) => r.sent);
      const firstErr = (res.results || []).find((r) => !r.sent)?.detail;
      pushToast(sentAny ? `Sent ${kind} preview` : firstErr || `Preview composed`);
      return res;
    } catch (err) {
      pushToast(err.message);
      return null;
    }
  };

  const handleSendNudge = async ({ target, title = 'Linen', message, tab: nudgeTab = 'today' }) => {
    const whoName =
      target === 'partner'
        ? data.settings?.partner_member_name || 'Partner'
        : data.settings?.primary_member_name || 'Me';
    try {
      const res = await api.sendNudge({ target, title, message, tab: nudgeTab });
      pushToast(res.sent ? `Gentle nudge sent to ${whoName}` : res.detail);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleClearSamples = async () => {
    const res = await api.clearSampleData();
    await refresh();
    const total = Object.values(res.cleared || {}).reduce((a, b) => a + b, 0);
    pushToast(`Cleared ${total} starter items`);
  };

  // Sync live task inside open inspector
  const inspectorTask = inspector.task
    ? data.tasks.find((t) => t.id === inspector.task.id) || inspector.task
    : null;

  // Sync live target inside One Thing curtain overlay
  const oneThingTarget = oneThing.open
    ? {
        kind: oneThing.kind,
        item:
          oneThing.kind === 'chore'
            ? data.chores.find((c) => c.id === oneThing.id) || null
            : data.tasks.find((t) => t.id === oneThing.id) || null,
      }
    : null;

  const isDarkActive =
    themeMode === 'dark' ||
    (themeMode === 'auto' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const navItems = [
    { id: 'today', label: 'Today', icon: CalendarCheck2, badge: 0 },
    { id: 'tasks', label: 'Tasks', icon: ListTodo, badge: 0 },
    { id: 'chores', label: 'Home', icon: Home, badge: data.summary?.ready_chores || 0 },
    { id: 'dump', label: 'Dump', icon: Inbox, badge: data.summary?.inbox_count || 0 },
    { id: 'lists', label: 'Lists', icon: ListChecks, badge: 0 },
  ];

  const openQuickCapture = () => {
    setInspector({
      open: true,
      mode: 'create',
      task: null,
      defaultStatus: tab === 'dump' ? 'inbox' : 'today',
    });
  };

  return (
    <div className="app-shell">
      <div className="ios-statusbar-guard" aria-hidden="true" />

      {/* Top Editorial Masthead (Desktop + Minimal Mobile Header) */}
      <header className="masthead">
        <div className="masthead-inner">
          <button type="button" className="brand" onClick={() => setTab('today')}>
            <span className="brand-mark">
              <LinenMark />
            </span>
            <span className="brand-wordmark">Linen</span>
          </button>

          <nav className="desktop-nav" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-pill ${tab === item.id ? 'active' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={15} />
                  {item.label}
                  {item.badge > 0 && <span className="nav-badge num">{item.badge}</span>}
                </button>
              );
            })}
          </nav>

          <div className="masthead-actions">
            {timer.running && (
              <button
                type="button"
                className="timer-live-pill"
                onClick={() => setTimerOpen(true)}
                title="Open running timer"
              >
                <Timer size={14} />
                {formatClock(timer.remainingSeconds)}
              </button>
            )}

            <button
              type="button"
              className="primary-fab-sm desktop-only"
              onClick={openQuickCapture}
            >
              <Plus size={15} /> Add
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleQuickTheme}
              aria-label="Toggle theme"
              title="Toggle light/dark"
            >
              {isDarkActive ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <button
              type="button"
              className={`icon-btn ${tab === 'settings' ? 'bordered' : ''}`}
              onClick={() => setTab('settings')}
              aria-label="Settings"
              title="Settings"
            >
              <Settings size={17} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Airy Editorial Canvas */}
      <main className="main-canvas">
        {tab === 'today' && (
          <TodayView
            data={data}
            ownerFilter={ownerFilter}
            setOwnerFilter={setOwnerFilter}
            energyFilter={energyFilter}
            setEnergyFilter={setEnergyFilter}
            onQuickAdd={handleCreateTask}
            onToggleTaskDone={handleToggleTaskDone}
            onToggleTop3={handleToggleTop3}
            onInspectTask={(task) => setInspector({ open: true, mode: 'edit', task, defaultStatus: 'today' })}
            onToggleSubtask={handleToggleSubtask}
            onStartTimer={(t) => startTimerForTarget({ ...t, kind: 'task' }, true)}
            onStartChoreTimer={(c) => startTimerForTarget({ ...c, kind: 'chore' }, true)}
            onOpenTimer={() => setTimerOpen(true)}
            onOpenOneThing={openOneThingOverlay}
            onOpenPickOne={() => fetchPickOne([])}
            onSweepStale={handleSweepStale}
            onToggleRoutineStep={handleToggleRoutineStep}
            onResetRoutine={handleResetRoutine}
            onCompleteChore={handleCompleteChore}
            onUndoChore={handleUndoChore}
            onToggleChoreTop3={handleToggleChoreTop3}
            onEditChore={(chore) => setChoreModal({ open: true, chore })}
            onNavigate={setTab}
          />
        )}

        {tab === 'tasks' && (
          <TasksView
            data={data}
            ownerFilter={ownerFilter}
            onChangeOwnerFilter={setOwnerFilter}
            onToggleDone={handleToggleTaskDone}
            onToggleTop3={handleToggleTop3}
            onQuickCreate={handleCreateTask}
            onInspectTask={(task) => setInspector({ open: true, mode: 'edit', task, defaultStatus: task.status || 'today' })}
            onMoveToToday={(task) => handleUpdateTask(task.id, { status: 'today', due_date: data.today })}
            onStartTimer={(t) => startTimerForTarget({ ...t, kind: 'task' }, true)}
            onOpenNewTask={() => setInspector({ open: true, mode: 'create', task: null, defaultStatus: 'today' })}
          />
        )}

        {tab === 'chores' && (
          <ChoresView
            data={data}
            ownerFilter={ownerFilter}
            onCompleteChore={handleCompleteChore}
            onToggleChoreTop3={handleToggleChoreTop3}
            onOpenNewChore={() => setChoreModal({ open: true, chore: null })}
            onEditChore={(chore) => setChoreModal({ open: true, chore })}
            onToggleRoutineStep={handleToggleRoutineStep}
            onResetRoutine={handleResetRoutine}
            onCreateRoutine={handleCreateRoutine}
            onDeleteRoutine={handleDeleteRoutine}
            onAddRoutineStep={handleAddRoutineStep}
            onDeleteRoutineStep={handleDeleteRoutineStep}
          />
        )}

        {tab === 'dump' && (
          <DumpView
            data={data}
            ownerFilter={ownerFilter}
            onBatchDump={handleBatchDump}
            onCommitAiDump={handleCommitAiDump}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
            onAddSubtask={handleAddSubtask}
            onAutoBreakdown={handleAutoBreakdown}
            onPromoteChore={handlePromoteChore}
            onMoveToList={handleMoveToList}
            onInspectTask={(task) => setInspector({ open: true, mode: 'edit', task, defaultStatus: 'inbox' })}
            onToast={pushToast}
          />
        )}

        {tab === 'lists' && (
          <ListsView
            data={data}
            onCreateList={handleCreateList}
            onDeleteList={handleDeleteList}
            onAddListItem={handleAddListItem}
            onToggleListItem={handleToggleListItem}
            onDeleteListItem={handleDeleteListItem}
            onClearChecked={handleClearChecked}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={data.settings}
            rooms={data.rooms || []}
            currentUser={data.current_user}
            pushSubscriptions={data.push_subscriptions || []}
            themeMode={themeMode}
            onChangeTheme={handleChangeTheme}
            onSaveSettings={handleSaveSettings}
            onRenameRoom={handleRenameRoom}
            onTestNotify={handleTestNotify}
            onPreviewNotify={handlePreviewNotify}
            onClearSamples={handleClearSamples}
            onRefresh={refresh}
            onToast={pushToast}
          />
        )}
      </main>

      {/* Mobile Floating + Quick-Add Button */}
      <button
        type="button"
        className="mobile-fab"
        onClick={openQuickCapture}
        aria-label="Add to Linen"
      >
        <Plus size={22} />
      </button>

      {/* Mobile Floating Frosted Pill Dock (5 Tabs) */}
      <nav className="mobile-dock" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`dock-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <Icon size={19} />
              <span>{item.label}</span>
              {item.badge > 0 && <span className="dock-badge num">{item.badge}</span>}
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <TaskInspector
        open={inspector.open}
        mode={inspector.mode}
        task={inspectorTask}
        defaultStatus={inspector.defaultStatus}
        todayStr={data.today}
        rooms={data.rooms || []}
        lists={data.lists || []}
        settings={data.settings}
        currentUser={data.current_user}
        onClose={() => setInspector((p) => ({ ...p, open: false }))}
        onCreate={handleCreateTask}
        onCreateChore={handleCreateChore}
        onAddListItem={handleAddListItem}
        onUpdate={handleUpdateTask}
        onDelete={handleDeleteTask}
        onPushTomorrow={handlePushTomorrow}
        onAddSubtask={handleAddSubtask}
        onToggleSubtask={handleToggleSubtask}
        onDeleteSubtask={handleDeleteSubtask}
        onAutoBreakdown={handleAutoBreakdown}
        onStartTimer={(t) => startTimerForTarget({ ...t, kind: 'task' }, true)}
        onSendNudge={handleSendNudge}
      />

      <ChoreModal
        open={choreModal.open}
        chore={choreModal.chore}
        todayStr={data.today}
        rooms={data.rooms || []}
        settings={data.settings}
        currentUser={data.current_user}
        onClose={() => setChoreModal({ open: false, chore: null })}
        onCreate={handleCreateChore}
        onUpdate={handleUpdateChore}
        onDelete={handleDeleteChore}
        onSendNudge={handleSendNudge}
      />

      <FocusTimerModal
        open={timerOpen}
        onClose={() => setTimerOpen(false)}
        timer={timer}
        onStart={handleTimerStart}
        onToggleRun={() => setTimer((p) => ({ ...p, running: !p.running }))}
        onReset={() =>
          setTimer((p) => ({
            ...p,
            running: false,
            hasStarted: false,
            remainingSeconds: p.durationMinutes * 60,
            totalSeconds: p.durationMinutes * 60,
          }))
        }
        onSelectPreset={(mins) =>
          setTimer((p) => ({
            ...p,
            durationMinutes: mins,
            totalSeconds: mins * 60,
            remainingSeconds: mins * 60,
            running: false,
            hasStarted: false,
          }))
        }
        onExtend5={() =>
          setTimer((p) => ({
            ...p,
            totalSeconds: p.totalSeconds + 300,
            remainingSeconds: p.remainingSeconds + 300,
          }))
        }
        onStartBreather={handleStartBreather}
        onToggleSound={() => setTimer((p) => ({ ...p, soundEnabled: !p.soundEnabled }))}
        onMarkTargetDone={handleMarkTimerTargetDone}
      />

      <OneThingOverlay
        open={oneThing.open}
        target={oneThingTarget}
        timer={timer}
        onClose={() => setOneThing({ open: false, kind: null, id: null })}
        onStart={handleTimerStart}
        onToggleRun={() => setTimer((p) => ({ ...p, running: !p.running }))}
        onSelectPreset={(mins) =>
          setTimer((p) => ({
            ...p,
            durationMinutes: mins,
            totalSeconds: mins * 60,
            remainingSeconds: mins * 60,
            running: false,
            hasStarted: false,
          }))
        }
        onExtend5={() =>
          setTimer((p) => ({
            ...p,
            totalSeconds: p.totalSeconds + 300,
            remainingSeconds: p.remainingSeconds + 300,
          }))
        }
        onStartBreather={handleStartBreather}
        onToggleSubtask={handleToggleSubtask}
        onAutoBreakdown={handleAutoBreakdown}
        onMarkDone={async (kind, item) => {
          setOneThing({ open: false, kind: null, id: null });
          setTimer((p) => ({ ...p, running: false }));
          if (kind === 'chore') {
            await handleCompleteChore(item);
          } else {
            await handleToggleTaskDone(item);
          }
        }}
      />

      <PickOneModal
        open={pickOne.open}
        loading={pickOne.loading}
        item={pickOne.item}
        onClose={() => setPickOne((p) => ({ ...p, open: false }))}
        onTryAnother={() => fetchPickOne(pickOne.excluded)}
        onStartTimer={(item) => {
          setPickOne((p) => ({ ...p, open: false }));
          startTimerForTarget(item, true);
        }}
        onFocusOneThing={(item) => {
          setPickOne((p) => ({ ...p, open: false }));
          openOneThingOverlay({ kind: item.kind, item });
        }}
        onMarkDone={async (item) => {
          setPickOne((p) => ({ ...p, open: false }));
          if (item.kind === 'chore') {
            await handleCompleteChore(item);
          } else {
            await handleToggleTaskDone({ ...item, status: 'today' });
          }
        }}
        onPushTomorrow={async (item) => {
          try {
            if (item.kind === 'chore') {
              const baseStr = data.today;
              const base = baseStr
                ? (() => {
                    const [y, m, d] = baseStr.split('-').map(Number);
                    return new Date(y, m - 1, d);
                  })()
                : new Date();
              base.setDate(base.getDate() + 1);
              const tomorrowStr = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
              await api.updateChore(item.id, { next_due_date: tomorrowStr, is_top3: false });
              await refresh();
              pushToast(`${item.title} — moved to tomorrow`);
            } else {
              await handlePushTomorrow(item.id);
            }
            await fetchPickOne(pickOne.excluded);
          } catch (err) {
            pushToast(err.message);
          }
        }}
      />

      {/* Toasts */}
      <div className="toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <span>{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  dismissToast(t.id);
                  t.action.onClick();
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
