const API_BASE = './api';
const BOOTSTRAP_STORAGE_KEY = 'linen:bootstrap:v1';

// In-memory cache + in-flight deduplication + epoch race guard (mirrors Sol's speed pattern)
const _getCache = new Map();
const _inFlight = new Map();
let _cacheEpoch = 0;

export function clearApiCache() {
  _cacheEpoch += 1;
  _getCache.clear();
  _inFlight.clear();
}

export function loadPersistedBootstrap() {
  try {
    const raw = localStorage.getItem(BOOTSTRAP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.tasks) && Array.isArray(parsed.chores)) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function savePersistedBootstrap(data) {
  try {
    if (data && typeof data === 'object') {
      localStorage.setItem(BOOTSTRAP_STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // ignore quota errors
  }
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';

  if (isGet && _inFlight.has(path)) {
    return _inFlight.get(path);
  }

  const reqEpoch = _cacheEpoch;
  const promise = (async () => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
        ...options,
      });

      if (!res.ok) {
        let detail = `Request failed (${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson?.detail) detail = errJson.detail;
        } catch {
          // ignore
        }
        throw new Error(detail);
      }
      const data = await res.json();
      if (isGet) {
        if (_cacheEpoch === reqEpoch) {
          _getCache.set(path, data);
          if (path === '/bootstrap') {
            savePersistedBootstrap(data);
          }
        }
      } else {
        clearApiCache();
      }
      return data;
    } finally {
      if (isGet) _inFlight.delete(path);
    }
  })();

  if (isGet) _inFlight.set(path, promise);
  return promise;
}

export function warmUp() {
  const run = () => {
    // Warm up secondary endpoints quietly in background when idle
    request('/bootstrap').catch(() => {});
  };
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 1500 });
  } else {
    setTimeout(run, 350);
  }
}

export const api = {
  getHealth: () => request('/health'),
  getBootstrap: () => request('/bootstrap'),

  // Tasks & Brain Dump
  getTasks: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/tasks${suffix}`);
  },
  createTask: (payload) =>
    request('/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  batchDump: (payload) =>
    request('/tasks/batch-dump', { method: 'POST', body: JSON.stringify(payload) }),
  updateTask: (id, payload) =>
    request(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteTask: (id) =>
    request(`/tasks/${id}`, { method: 'DELETE' }),
  pushTomorrow: (id) =>
    request(`/tasks/${id}/push-tomorrow`, { method: 'POST' }),
  autoBreakdown: (id) =>
    request(`/tasks/${id}/auto-breakdown`, { method: 'POST' }),
  sweepStaleTasks: () =>
    request('/tasks/sweep-stale', { method: 'POST' }),
  promoteChore: (id, payload) =>
    request(`/tasks/${id}/promote-chore`, { method: 'POST', body: JSON.stringify(payload) }),
  moveToList: (id, payload) =>
    request(`/tasks/${id}/move-to-list`, { method: 'POST', body: JSON.stringify(payload) }),

  addSubtask: (taskId, title) =>
    request(`/tasks/${taskId}/subtasks`, { method: 'POST', body: JSON.stringify({ title }) }),
  updateSubtask: (id, payload) =>
    request(`/subtasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSubtask: (id) =>
    request(`/subtasks/${id}`, { method: 'DELETE' }),

  // Decision helper
  pickOne: ({ energy, owner, exclude = [] } = {}) => {
    const qs = new URLSearchParams();
    if (energy && energy !== 'all') qs.set('energy', energy);
    if (owner && owner !== 'all') qs.set('owner', owner);
    if (exclude.length) qs.set('exclude', exclude.join(','));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/pick-one${suffix}`);
  },

  // Chores
  getChores: () => request('/chores'),
  createChore: (payload) =>
    request('/chores', { method: 'POST', body: JSON.stringify(payload) }),
  updateChore: (id, payload) =>
    request(`/chores/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteChore: (id) =>
    request(`/chores/${id}`, { method: 'DELETE' }),
  completeChore: (id, completedBy = 'primary') =>
    request(`/chores/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify({ completed_by: completedBy }),
    }),
  undoChore: (id) =>
    request(`/chores/${id}/undo`, { method: 'POST' }),

  // Routines
  getRoutines: () => request('/routines'),
  createRoutine: (payload) =>
    request('/routines', { method: 'POST', body: JSON.stringify(payload) }),
  updateRoutine: (id, payload) =>
    request(`/routines/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteRoutine: (id) =>
    request(`/routines/${id}`, { method: 'DELETE' }),
  addRoutineStep: (routineId, payload) =>
    request(`/routines/${routineId}/steps`, { method: 'POST', body: JSON.stringify(payload) }),
  updateRoutineStep: (stepId, payload) =>
    request(`/routine-steps/${stepId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteRoutineStep: (stepId) =>
    request(`/routine-steps/${stepId}`, { method: 'DELETE' }),
  toggleRoutineStep: (stepId) =>
    request(`/routine-steps/${stepId}/toggle`, { method: 'POST' }),
  resetRoutineToday: (routineId) =>
    request(`/routines/${routineId}/reset-today`, { method: 'POST' }),

  // Lists
  getLists: () => request('/lists'),
  createList: (payload) =>
    request('/lists', { method: 'POST', body: JSON.stringify(payload) }),
  updateList: (id, payload) =>
    request(`/lists/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteList: (id) =>
    request(`/lists/${id}`, { method: 'DELETE' }),
  addListItem: (listId, payload) =>
    request(`/lists/${listId}/items`, { method: 'POST', body: JSON.stringify(payload) }),
  updateListItem: (itemId, payload) =>
    request(`/list-items/${itemId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteListItem: (itemId) =>
    request(`/list-items/${itemId}`, { method: 'DELETE' }),
  clearChecked: (listId) =>
    request(`/lists/${listId}/clear-checked`, { method: 'POST' }),

  // Focus sessions
  startFocus: (payload) =>
    request('/focus-sessions', { method: 'POST', body: JSON.stringify(payload) }),
  finishFocus: (id, payload) =>
    request(`/focus-sessions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Settings & HA notify
  getSettings: () => request('/settings'),
  updateSettings: (payload) =>
    request('/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  renameRoom: (old_name, new_name) =>
    request('/rooms/rename', { method: 'POST', body: JSON.stringify({ old_name, new_name }) }),
  sendNudge: (payload) =>
    request('/notify/nudge', { method: 'POST', body: JSON.stringify(payload) }),
  testNotify: (target, serviceOverride, appUrlOverride) =>
    request('/notify/test', {
      method: 'POST',
      body: JSON.stringify({
        target,
        ...(serviceOverride !== undefined ? { service_override: serviceOverride } : {}),
        ...(appUrlOverride !== undefined ? { app_url_override: appUrlOverride } : {}),
      }),
    }),
  previewNotify: (kind, send = true) =>
    request('/notify/preview', { method: 'POST', body: JSON.stringify({ kind, send }) }),
  getPushPublicKey: () => request('/push/public-key'),
  getPushSubscriptions: () => request('/push/subscriptions'),
  subscribePush: (payload) =>
    request('/push/subscribe', { method: 'POST', body: JSON.stringify(payload) }),
  deletePushSubscription: (id) =>
    request(`/push/subscriptions/${id}`, { method: 'DELETE' }),
  testPush: (payload) =>
    request('/push/test', { method: 'POST', body: JSON.stringify(payload) }),
  testAi: (payload) =>
    request('/ai/test', { method: 'POST', body: JSON.stringify(payload) }),
  parseAiDump: (payload) =>
    request('/ai/parse-dump', { method: 'POST', body: JSON.stringify(payload) }),
  commitAiDump: (items) =>
    request('/ai/commit-dump', { method: 'POST', body: JSON.stringify({ items }) }),
  clearSampleData: () =>
    request('/sample-data/clear', { method: 'POST' }),
  exportUrl: () => `${API_BASE}/export`,
};
