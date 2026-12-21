import { supabase, isSupabaseConfigured } from './supabase.js';
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  isValidUUID,
  normalizeFocusSession,
  normalizeSubject,
  normalizeTask
} from './utils.js';
import {
  deleteSubjectHard,
  getAllFocusSessions,
  getAllSubjects,
  getAllTasks,
  getMeta,
  onLocalChange,
  putFocusSessionsBulk,
  putSubjectsBulk,
  putTask,
  putTasksBulk,
  setMeta
} from './db.js';

const SYNC_DEBOUNCE_MS = 1500;
const HEX_COLOR_REGEX = /^#[0-9a-f]{6}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_DIFFICULTIES = new Set(['Mudah', 'Sedang', 'Sulit']);

let currentUser = null;
let initialized = false;
let syncTimer = null;
let inFlightPromise = null;
let pendingResync = false;
let remoteDataListener = null;

const statusListeners = new Set();
let currentStatus = {
  state: isSupabaseConfigured ? 'local' : 'unconfigured',
  message: isSupabaseConfigured ? 'Mode lokal (belum login)' : 'Cloud belum dikonfigurasi',
  lastSyncedAt: null
};

function todayLocalISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toTimestamp(iso) {
  const ms = Date.parse(iso || '');
  return Number.isFinite(ms) ? ms : 0;
}

function safeColor(color) {
  return HEX_COLOR_REGEX.test(color || '') ? color : '#2563eb';
}

function safeDate(dateStr) {
  return ISO_DATE_REGEX.test(dateStr || '') ? dateStr : todayLocalISO();
}

function emitStatus(next) {
  currentStatus = { ...currentStatus, ...next };
  statusListeners.forEach((cb) => {
    try {
      cb({ ...currentStatus });
    } catch {
      // Abaikan error listener UI
    }
  });
}

export function getSyncStatus() {
  return { ...currentStatus };
}

export function onSyncStatusChange(listener) {
  if (typeof listener !== 'function') return () => {};
  statusListeners.add(listener);
  listener({ ...currentStatus });
  return () => statusListeners.delete(listener);
}

export function getCurrentUser() {
  return currentUser;
}

export function isCloudReady() {
  return isSupabaseConfigured && Boolean(supabase);
}

function toRemoteSubject(local, userId) {
  const now = new Date().toISOString();
  return {
    id: local.id,
    user_id: userId,
    name: String(local.name || 'Mata Kuliah Umum').trim() || 'Mata Kuliah Umum',
    color: safeColor(local.color),
    lecturer: String(local.lecturer || '').trim(),
    is_deleted: Boolean(local.is_deleted),
    created_at: local.created_at || now,
    updated_at: local.updated_at || now
  };
}

function fromRemoteSubject(row) {
  return normalizeSubject({
    id: row.id,
    name: row.name,
    color: row.color,
    lecturer: row.lecturer,
    is_deleted: row.is_deleted,
    created_at: row.created_at,
    updated_at: row.updated_at,
    sync_status: 'synced'
  });
}

function toRemoteTask(local, userId, validSubjectIds) {
  const now = new Date().toISOString();
  const title = String(local.title || 'Tanpa Judul').trim() || 'Tanpa Judul';
  const difficulty = VALID_DIFFICULTIES.has(local.difficulty) ? local.difficulty : 'Sedang';
  const status = String(local.status || 'Belum Mulai').trim() || 'Belum Mulai';
  const subjectId =
    isValidUUID(local.subjectId) && validSubjectIds.has(local.subjectId)
      ? local.subjectId
      : null;

  return {
    id: local.id,
    user_id: userId,
    subject_id: subjectId,
    subject: String(local.subject || 'Mata Kuliah Umum').trim() || 'Mata Kuliah Umum',
    title,
    task_type: String(local.taskType || 'Praktikum').trim() || 'Praktikum',
    deadline_date: safeDate(local.deadlineDate),
    deadline_time: String(local.deadlineTime || '23:59').trim() || '23:59',
    difficulty,
    status,
    description: String(local.description || '').trim(),
    submission_link: String(local.submissionLink || '').trim(),
    subtasks: Array.isArray(local.subtasks) ? local.subtasks : [],
    is_deleted: Boolean(local.is_deleted),
    created_at: local.created_at || now,
    updated_at: local.updated_at || now
  };
}

function fromRemoteTask(row) {
  return normalizeTask({
    id: row.id,
    title: row.title,
    subjectId: row.subject_id,
    subject: row.subject,
    taskType: row.task_type,
    deadlineDate: row.deadline_date,
    deadlineTime: row.deadline_time,
    difficulty: row.difficulty,
    status: row.status,
    description: row.description,
    submissionLink: row.submission_link,
    subtasks: row.subtasks,
    is_deleted: row.is_deleted,
    created_at: row.created_at,
    updated_at: row.updated_at,
    sync_status: 'synced'
  });
}

function toRemoteFocus(local, userId, validTaskIds) {
  const taskId =
    isValidUUID(local.taskId) && validTaskIds.has(local.taskId)
      ? local.taskId
      : null;

  return {
    id: local.id,
    user_id: userId,
    task_id: taskId,
    task_title: String(local.taskTitle || 'Sesi Fokus Umum').trim() || 'Sesi Fokus Umum',
    subject: String(local.subject || '').trim(),
    duration_minutes: Math.max(1, Math.round(Number(local.durationMinutes) || 25)),
    mode: local.mode === 'break' ? 'break' : 'focus',
    completed_at: local.completedAt || new Date().toISOString()
  };
}

function fromRemoteFocus(row) {
  return normalizeFocusSession({
    id: row.id,
    taskId: row.task_id,
    taskTitle: row.task_title,
    subject: row.subject,
    durationMinutes: row.duration_minutes,
    mode: row.mode,
    completedAt: row.completed_at,
    sync_status: 'synced'
  });
}

function formatSyncError(err) {
  const msg = String(err?.message || '').toLowerCase();
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Koneksi ke server terputus. Coba lagi saat sinyal stabil.';
  }
  if (msg.includes('jwt') || msg.includes('auth')) {
    return 'Sesi login berakhir. Silakan login ulang.';
  }
  return err?.message || 'Gagal menyinkronkan data.';
}

// ---------- Auth Helpers ----------

export async function signUpWithEmail(email, password) {
  if (!isCloudReady()) throw new Error('Konfigurasi Supabase belum tersedia.');
  const { data, error } = await supabase.auth.signUp({
    email: String(email || '').trim(),
    password: String(password || '')
  });
  if (error) throw error;
  return {
    user: data.user || null,
    session: data.session || null,
    needsEmailConfirmation: Boolean(data.user && !data.session)
  };
}

export async function signInWithEmail(email, password) {
  if (!isCloudReady()) throw new Error('Konfigurasi Supabase belum tersedia.');
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(email || '').trim(),
    password: String(password || '')
  });
  if (error) throw error;
  currentUser = data.user || null;
  return data;
}

export async function signOutAccount() {
  if (!isCloudReady()) return;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  currentUser = null;
  emitStatus({ state: 'local', message: 'Mode lokal (belum login)' });
}

export async function getLocalDataSummary() {
  const [tasks, subjects, focusSessions, lastSyncUserId] = await Promise.all([
    getAllTasks({ includeDeleted: false }),
    getAllSubjects({ includeDeleted: false }),
    getAllFocusSessions(),
    getMeta('last_sync_user_id')
  ]);
  return {
    tasksCount: tasks.length,
    subjectsCount: subjects.length,
    focusCount: focusSessions.length,
    lastSyncUserId: lastSyncUserId || null
  };
}

// ---------- Sync Core ----------

async function deduplicateDefaultSubjects(cloudSubjects, userId) {
  const lastSyncUserId = await getMeta('last_sync_user_id');
  if (lastSyncUserId === userId || !cloudSubjects.length) return false;

  const [localSubjects, localTasks] = await Promise.all([
    getAllSubjects({ includeDeleted: true }),
    getAllTasks({ includeDeleted: true })
  ]);

  const cloudById = new Set(cloudSubjects.map((s) => s.id));
  const cloudByName = new Map(
    cloudSubjects
      .filter((s) => !s.is_deleted)
      .map((s) => [String(s.name || '').trim().toLowerCase(), s])
  );

  let changed = false;

  for (const ls of localSubjects) {
    if (ls.is_deleted || cloudById.has(ls.id) || String(ls.lecturer || '').trim()) continue;
    const matchedCloud = cloudByName.get(String(ls.name || '').trim().toLowerCase());
    if (!matchedCloud) continue;

    const referencingTasks = localTasks.filter((t) => t.subjectId === ls.id);
    for (const task of referencingTasks) {
      await putTask(
        { ...task, subjectId: matchedCloud.id, subject: matchedCloud.name },
        { silent: true }
      );
    }

    await deleteSubjectHard(ls.id);
    changed = true;
  }

  return changed;
}

async function runSync() {
  const userId = currentUser.id;
  emitStatus({ state: 'syncing', message: 'Menyinkronkan data...' });

  const [subjRes, taskRes, focusRes, profileRes] = await Promise.all([
    supabase.from('subjects').select('*').eq('user_id', userId),
    supabase.from('tasks').select('*').eq('user_id', userId),
    supabase.from('focus_sessions').select('*').eq('user_id', userId),
    supabase.from('user_profiles').select('*').eq('user_id', userId).maybeSingle()
  ]);

  if (subjRes.error) throw subjRes.error;
  if (taskRes.error) throw taskRes.error;
  if (focusRes.error) throw focusRes.error;
  if (profileRes.error) throw profileRes.error;

  const cloudSubjects = subjRes.data || [];
  const cloudTasks = taskRes.data || [];
  const cloudFocus = focusRes.data || [];
  const cloudProfile = profileRes.data || null;

  let localMutated = await deduplicateDefaultSubjects(cloudSubjects, userId);

  const [
    localSubjects,
    localTasks,
    localFocus,
    localProfile,
    localSettings,
    localCustomTypes,
    localMetaUpdatedAt,
    localMetaSyncStatus
  ] = await Promise.all([
    getAllSubjects({ includeDeleted: true }),
    getAllTasks({ includeDeleted: true }),
    getAllFocusSessions(),
    getMeta('profile'),
    getMeta('settings'),
    getMeta('customTaskTypes'),
    getMeta('meta_updated_at'),
    getMeta('meta_sync_status')
  ]);

  const cloudSubjMap = new Map(cloudSubjects.map((r) => [r.id, r]));
  const cloudTaskMap = new Map(cloudTasks.map((r) => [r.id, r]));
  const cloudFocusMap = new Map(cloudFocus.map((r) => [r.id, r]));

  const subjectsToPush = localSubjects.filter((ls) => {
    if (ls.sync_status === 'synced') return false;
    const cs = cloudSubjMap.get(ls.id);
    return !cs || toTimestamp(ls.updated_at) >= toTimestamp(cs.updated_at);
  });

  const tasksToPush = localTasks.filter((lt) => {
    if (lt.sync_status === 'synced') return false;
    const ct = cloudTaskMap.get(lt.id);
    return !ct || toTimestamp(lt.updated_at) >= toTimestamp(ct.updated_at);
  });

  const focusToPush = localFocus.filter((lf) => !cloudFocusMap.has(lf.id));

  if (subjectsToPush.length) {
    const payload = subjectsToPush.map((s) => toRemoteSubject(s, userId));
    const { error } = await supabase.from('subjects').upsert(payload, { onConflict: 'id' });
    if (error) throw error;
    await putSubjectsBulk(
      subjectsToPush.map((s) => ({ ...s, sync_status: 'synced' })),
      { fromSync: true }
    );
  }

  const validSubjectIds = new Set([
    ...cloudSubjects.map((s) => s.id),
    ...subjectsToPush.map((s) => s.id)
  ]);

  if (tasksToPush.length) {
    const payload = tasksToPush.map((t) => toRemoteTask(t, userId, validSubjectIds));
    const { error } = await supabase.from('tasks').upsert(payload, { onConflict: 'id' });
    if (error) throw error;
    await putTasksBulk(
      tasksToPush.map((t) => ({ ...t, sync_status: 'synced' })),
      { fromSync: true }
    );
  }

  const validTaskIds = new Set([
    ...cloudTasks.map((t) => t.id),
    ...tasksToPush.map((t) => t.id)
  ]);

  if (focusToPush.length) {
    const payload = focusToPush.map((f) => toRemoteFocus(f, userId, validTaskIds));
    const { error } = await supabase.from('focus_sessions').upsert(payload, { onConflict: 'id' });
    if (error) throw error;
    await putFocusSessionsBulk(
      focusToPush.map((f) => ({ ...f, sync_status: 'synced' })),
      { fromSync: true }
    );
  }

  const localMetaTime = toTimestamp(localMetaUpdatedAt);
  const cloudMetaTime = toTimestamp(cloudProfile?.updated_at);
  const shouldPushMeta =
    (!cloudProfile && (localProfile || localSettings || localCustomTypes)) ||
    (localMetaSyncStatus === 'pending' && localMetaTime >= cloudMetaTime);

  if (shouldPushMeta) {
    const updatedAt = localMetaUpdatedAt || new Date().toISOString();
    const { error } = await supabase.from('user_profiles').upsert(
      {
        user_id: userId,
        profile: { ...DEFAULT_PROFILE, ...(localProfile || {}) },
        settings: { ...DEFAULT_SETTINGS, ...(localSettings || {}) },
        custom_task_types: Array.isArray(localCustomTypes) ? localCustomTypes : [],
        updated_at: updatedAt
      },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
    await setMeta('meta_updated_at', updatedAt, { fromSync: true });
    await setMeta('meta_sync_status', 'synced', { fromSync: true });
  }

  const localSubjMap = new Map(localSubjects.map((s) => [s.id, s]));
  const localTaskMap = new Map(localTasks.map((t) => [t.id, t]));
  const localFocusMap = new Map(localFocus.map((f) => [f.id, f]));

  const subjectsToPull = cloudSubjects
    .filter((cs) => {
      const ls = localSubjMap.get(cs.id);
      if (!ls) return true;
      return toTimestamp(cs.updated_at) > toTimestamp(ls.updated_at);
    })
    .map(fromRemoteSubject);

  const tasksToPull = cloudTasks
    .filter((ct) => {
      const lt = localTaskMap.get(ct.id);
      if (!lt) return true;
      return toTimestamp(ct.updated_at) > toTimestamp(lt.updated_at);
    })
    .map(fromRemoteTask);

  const focusToPull = cloudFocus
    .filter((cf) => !localFocusMap.has(cf.id))
    .map(fromRemoteFocus);

  if (subjectsToPull.length) {
    await putSubjectsBulk(subjectsToPull, { fromSync: true });
    localMutated = true;
  }
  if (tasksToPull.length) {
    await putTasksBulk(tasksToPull, { fromSync: true });
    localMutated = true;
  }
  if (focusToPull.length) {
    await putFocusSessionsBulk(focusToPull, { fromSync: true });
    localMutated = true;
  }

  const shouldPullMeta =
    cloudProfile &&
    !shouldPushMeta &&
    (localMetaSyncStatus !== 'pending' || cloudMetaTime > localMetaTime);

  if (shouldPullMeta) {
    await setMeta('profile', { ...DEFAULT_PROFILE, ...(cloudProfile.profile || {}) }, { fromSync: true });
    await setMeta('settings', { ...DEFAULT_SETTINGS, ...(cloudProfile.settings || {}) }, { fromSync: true });
    await setMeta(
      'customTaskTypes',
      Array.isArray(cloudProfile.custom_task_types) ? cloudProfile.custom_task_types : [],
      { fromSync: true }
    );
    await setMeta('meta_updated_at', cloudProfile.updated_at, { fromSync: true });
    await setMeta('meta_sync_status', 'synced', { fromSync: true });
    localMutated = true;
  }

  const syncedAt = new Date().toISOString();
  await setMeta('last_synced_at', syncedAt, { fromSync: true });
  await setMeta('last_sync_user_id', userId, { fromSync: true });

  emitStatus({ state: 'synced', message: 'Tersinkron', lastSyncedAt: syncedAt });

  if (localMutated && typeof remoteDataListener === 'function') {
    remoteDataListener();
  }

  return { ok: true, localMutated, syncedAt };
}

export async function syncNow() {
  if (!isCloudReady()) {
    emitStatus({ state: 'unconfigured', message: 'Cloud belum dikonfigurasi' });
    return { ok: false, reason: 'unconfigured' };
  }
  if (!currentUser) {
    emitStatus({ state: 'local', message: 'Mode lokal (belum login)' });
    return { ok: false, reason: 'unauthenticated' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitStatus({ state: 'offline', message: 'Offline — perubahan disimpan lokal' });
    return { ok: false, reason: 'offline' };
  }

  if (inFlightPromise) {
    pendingResync = true;
    return inFlightPromise;
  }

  inFlightPromise = runSync()
    .catch((err) => {
      console.error('[TUGANTARA sync]', err);
      emitStatus({ state: 'error', message: formatSyncError(err) });
      return { ok: false, reason: 'error', error: err };
    })
    .finally(() => {
      inFlightPromise = null;
      if (pendingResync) {
        pendingResync = false;
        scheduleSync(300);
      }
    });

  return inFlightPromise;
}

export function scheduleSync(delayMs = SYNC_DEBOUNCE_MS) {
  if (!isCloudReady() || !currentUser) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitStatus({ state: 'offline', message: 'Offline — perubahan disimpan lokal' });
    return;
  }

  emitStatus({ state: 'pending', message: 'Menunggu sinkronisasi...' });
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    syncNow();
  }, delayMs);
}

export async function initSync({ onRemoteData, onAuthChange } = {}) {
  remoteDataListener = typeof onRemoteData === 'function' ? onRemoteData : null;

  const savedLastSync = await getMeta('last_synced_at').catch(() => null);
  if (savedLastSync) {
    currentStatus.lastSyncedAt = savedLastSync;
  }

  if (!isCloudReady()) {
    emitStatus({ state: 'unconfigured', message: 'Cloud belum dikonfigurasi' });
    return { user: null };
  }

  if (!initialized) {
    initialized = true;

    onLocalChange(() => {
      if (currentUser) scheduleSync();
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (currentUser) syncNow();
      });
      window.addEventListener('offline', () => {
        if (currentUser) {
          emitStatus({ state: 'offline', message: 'Offline — perubahan disimpan lokal' });
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && currentUser && navigator.onLine) {
          syncNow();
        }
      });
    }

    supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user || null;
      const prevId = currentUser?.id || null;
      const nextId = nextUser?.id || null;
      currentUser = nextUser;

      if (typeof onAuthChange === 'function') {
        onAuthChange(nextUser, event);
      }

      if (!nextUser) {
        emitStatus({ state: 'local', message: 'Mode lokal (belum login)' });
      } else if (event === 'SIGNED_IN' || prevId !== nextId) {
        syncNow();
      }
    });
  }

  const { data } = await supabase.auth.getSession();
  currentUser = data?.session?.user || null;

  if (typeof onAuthChange === 'function') {
    onAuthChange(currentUser, 'INITIAL_SESSION');
  }

  if (currentUser) {
    syncNow();
  } else {
    emitStatus({ state: 'local', message: 'Mode lokal (belum login)' });
  }

  return { user: currentUser };
}