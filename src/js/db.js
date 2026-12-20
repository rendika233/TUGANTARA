import {
  STORAGE_KEY_LEGACY,
  SETTINGS_KEY_LEGACY,
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  SUBJECT_COLORS,
  normalizeTask,
  normalizeSubject,
  normalizeFocusSession,
  createDefaultSubjects
} from './utils.js';

const DB_NAME = 'tugantara_db';
const DB_VERSION = 2;
const STORE_TASKS = 'tasks';
const STORE_SUBJECTS = 'subjects';
const STORE_FOCUS = 'focus_sessions';
const STORE_META = 'meta';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        const taskStore = db.createObjectStore(STORE_TASKS, { keyPath: 'id' });
        taskStore.createIndex('by_updated_at', 'updated_at', { unique: false });
        taskStore.createIndex('by_sync_status', 'sync_status', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SUBJECTS)) {
        const subjStore = db.createObjectStore(STORE_SUBJECTS, { keyPath: 'id' });
        subjStore.createIndex('by_updated_at', 'updated_at', { unique: false });
        subjStore.createIndex('by_sync_status', 'sync_status', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_FOCUS)) {
        const focusStore = db.createObjectStore(STORE_FOCUS, { keyPath: 'id' });
        focusStore.createIndex('by_completed_at', 'completedAt', { unique: false });
        focusStore.createIndex('by_sync_status', 'sync_status', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });

  return dbPromise;
}

async function readAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function writeOne(storeName, record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function writeBulk(storeName, records) {
  if (!records || !records.length) return [];
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    records.forEach((item) => store.put(item));
    tx.oncomplete = () => resolve(records);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getAllTasks({ includeDeleted = false } = {}) {
  const list = await readAll(STORE_TASKS);
  return includeDeleted ? list : list.filter((t) => !t.is_deleted);
}

export const putTask = (task) => writeOne(STORE_TASKS, task);
export const putTasksBulk = (tasks) => writeBulk(STORE_TASKS, tasks);

export async function getAllSubjects({ includeDeleted = false } = {}) {
  const list = await readAll(STORE_SUBJECTS);
  return includeDeleted ? list : list.filter((s) => !s.is_deleted);
}

export const putSubject = (subject) => writeOne(STORE_SUBJECTS, subject);
export const putSubjectsBulk = (subjects) => writeBulk(STORE_SUBJECTS, subjects);

export const getAllFocusSessions = () => readAll(STORE_FOCUS);
export const addFocusSession = (session) => writeOne(STORE_FOCUS, session);
export const putFocusSessionsBulk = (sessions) => writeBulk(STORE_FOCUS, sessions);

export async function getMeta(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => reject(req.error);
  });
}

export const setMeta = (key, value) => writeOne(STORE_META, { key, value }).then(() => value);

export async function deleteMeta(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function initializeLocalDB() {
  const upgraded = await getMeta('migrated_v2_schema');

  if (!upgraded) {
    let existingTasks = await getAllTasks({ includeDeleted: true });
    let settings = (await getMeta('settings')) || { ...DEFAULT_SETTINGS };
    let legacyLoaded = false;

    // Jika IndexedDB masih kosong, cek localStorage versi lama
    if (!existingTasks.length) {
      try {
        const rawLegacy = localStorage.getItem(STORAGE_KEY_LEGACY);
        if (rawLegacy !== null) {
          const parsed = JSON.parse(rawLegacy);
          if (Array.isArray(parsed) && parsed.length) {
            existingTasks = parsed.map(normalizeTask);
            legacyLoaded = true;
          }
        }
      } catch {
        // Abaikan error parse legacy
      }

      try {
        const rawSettings = localStorage.getItem(SETTINGS_KEY_LEGACY);
        if (rawSettings) {
          settings = { ...settings, ...JSON.parse(rawSettings) };
        }
      } catch {
        // Abaikan error parse settings legacy
      }
    }

    let subjects = await getAllSubjects({ includeDeleted: true });
    if (!subjects.length) {
      subjects = createDefaultSubjects();
    }

    const subjectByName = new Map(subjects.map((s) => [s.name.toLowerCase(), s]));
    const newSubjectsToSave = [...subjects];

    const normalizedTasks = existingTasks.map((t) => {
      const nt = normalizeTask(t);
      const key = nt.subject.toLowerCase();
      let subj = subjectByName.get(key);
      if (!subj) {
        subj = normalizeSubject(
          { name: nt.subject, color: SUBJECT_COLORS[newSubjectsToSave.length % SUBJECT_COLORS.length] },
          newSubjectsToSave.length
        );
        subjectByName.set(key, subj);
        newSubjectsToSave.push(subj);
      }
      if (!nt.subjectId) {
        nt.subjectId = subj.id;
      }
      return nt;
    });

    await putSubjectsBulk(newSubjectsToSave);
    if (normalizedTasks.length) {
      await putTasksBulk(normalizedTasks);
    }

    const hasExistingData = normalizedTasks.some((t) => !t.is_deleted) || legacyLoaded;
    const mergedSettings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      onboardingDone: hasExistingData ? true : Boolean(settings.onboardingDone)
    };

    const existingProfile = await getMeta('profile');
    await setMeta('settings', mergedSettings);
    if (!existingProfile) {
      await setMeta('profile', { ...DEFAULT_PROFILE });
    }
    await setMeta('migrated_v2', true);
    await setMeta('migrated_v2_schema', true);
  }

  const [tasks, subjects, focusSessions, settings, profile, customTaskTypes, activeTimer, taskDraft] =
    await Promise.all([
      getAllTasks({ includeDeleted: false }),
      getAllSubjects({ includeDeleted: false }),
      getAllFocusSessions(),
      getMeta('settings'),
      getMeta('profile'),
      getMeta('customTaskTypes'),
      getMeta('active_timer'),
      getMeta('task_draft')
    ]);

  return {
    tasks: tasks.map(normalizeTask),
    subjects: subjects.map((s, i) => normalizeSubject(s, i)),
    focusSessions: focusSessions.map(normalizeFocusSession),
    settings: { ...DEFAULT_SETTINGS, ...(settings || {}) },
    profile: { ...DEFAULT_PROFILE, ...(profile || {}) },
    customTaskTypes: Array.isArray(customTaskTypes) ? customTaskTypes : [],
    activeTimer: activeTimer || null,
    taskDraft: taskDraft || null
  };
}