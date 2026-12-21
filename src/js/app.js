import { icon } from './icons.js';
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  DEFAULT_TASK_TYPES,
  STATUS_OPTIONS,
  SUBJECT_COLORS,
  addDaysISO,
  compareByDeadline,
  compareBySmartPriority,
  createDefaultSubjects,
  createDefaultTasks,
  diffCalendarDays,
  downloadAllTasksICS,
  downloadFile,
  downloadTaskICS,
  escapeHTML,
  formatDurationMinutes,
  formatRelativeDeadline,
  formatShortDate,
  formatTimer,
  generateUUID,
  getFormattedToday,
  getGreetingData,
  getInitials,
  getSmartPriority,
  getStartOfWeekDate,
  getSubtaskProgress,
  getTimeGroupKey,
  getTodayISO,
  getUpcomingDays,
  linkifyText,
  normalizeFocusSession,
  normalizeSubject,
  normalizeTask,
  parseDeadline,
  safeURL
} from './utils.js';
import {
  addFocusSession,
  clearLocalUserData,
  deleteMeta,
  getAllFocusSessions,
  getAllSubjects,
  getAllTasks,
  getMeta,
  initializeLocalDB,
  putFocusSessionsBulk,
  putSubject,
  putSubjectsBulk,
  putTask,
  putTasksBulk,
  setMeta
} from './db.js';
import {
  getCurrentUser,
  getSyncStatus,
  initSync,
  isCloudReady,
  onSyncStatusChange,
  signInWithEmail,
  signOutAccount,
  signUpWithEmail,
  syncNow
} from './sync.js';

const RING_RADIUS = 41;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const FOCUS_PRESETS = [15, 25, 45, 50];
const MAIN_TABS = ['beranda', 'tugas', 'prioritas', 'pengaturan'];
const TIME_GROUP_ORDER = ['Terlambat', 'Hari Ini', 'Minggu Ini', 'Nanti', 'Selesai'];

// Minta browser menjaga penyimpanan lokal tetap persisten
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {});
}

// =========================================================
// STATE UTAMA
// =========================================================
const state = {
  screen: 'beranda',
  navStack: [],
  tasks: [],
  subjects: [],
  focusSessions: [],
  customTaskTypes: [],
  profile: { ...DEFAULT_PROFILE },
  settings: { ...DEFAULT_SETTINGS },
  selectedTaskId: null,
  editingTaskId: null,
  selectedAgendaDate: null,
  searchQuery: '',
  filterStatus: 'Semua',
  filterSubjectId: 'Semua',
  sortBy: 'smart',
  collapsedGroups: { Selesai: true },
  taskDraft: null,
  lastDeleted: null,
  reminderDismissed: false,
  sheet: null,
  timer: {
    taskId: null,
    mode: 'focus', // 'focus' | 'break'
    durationMin: 25,
    totalSec: 25 * 60,
    remainingSec: 25 * 60,
    running: false,
    endTime: null
  }
};

let isInitialized = false;
let hydratePromise = null;
let deferredInstallPrompt = null;
let wakeLockSentinel = null;
let timerInterval = null;
let toastTimeout = null;
let draftSaveTimeout = null;
let globalListenersAttached = false;

// =========================================================
// CLOUD SYNC STATE & HELPERS (SUPABASE)
// =========================================================
let cloudUser = null;
let syncStatus = getSyncStatus();
let syncUIInitialized = false;
const authFormState = {
  mode: 'login', // 'login' | 'signup'
  email: '',
  password: '',
  error: '',
  notice: '',
  busy: false
};

function formatSyncTime(iso) {
  if (!iso) return 'Belum pernah';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Belum pernah';
  const timeStr = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const isToday = d.toDateString() === new Date().toDateString();
  if (isToday) return `Hari ini, ${timeStr}`;
  const dateStr = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  return `${dateStr}, ${timeStr}`;
}

function getSyncBadgeMeta(status = syncStatus) {
  switch (status?.state) {
    case 'synced':
      return { label: 'Tersinkron', color: 'var(--green)', iconName: 'check' };
    case 'syncing':
      return { label: 'Menyinkronkan...', color: 'var(--primary)', iconName: 'rotateCcw' };
    case 'pending':
      return { label: 'Menunggu sinkron', color: 'var(--primary)', iconName: 'rotateCcw' };
    case 'offline':
      return { label: 'Offline (lokal)', color: 'var(--orange)', iconName: 'wifiOff' };
    case 'error':
      return { label: 'Gagal sinkron', color: 'var(--orange)', iconName: 'alert' };
    case 'unconfigured':
      return { label: 'Belum dikonfigurasi', color: 'var(--muted)', iconName: 'alert' };
    default:
      return { label: 'Mode lokal', color: 'var(--muted)', iconName: 'database' };
  }
}

function formatAuthError(err) {
  const msg = String(err?.message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) return 'Email atau kata sandi salah.';
  if (msg.includes('email not confirmed')) return 'Email belum diverifikasi. Cek inbox atau folder spam.';
  if (msg.includes('already registered') || msg.includes('already been registered')) {
    return 'Email sudah terdaftar. Silakan pindah ke tab Masuk.';
  }
  if (msg.includes('password should be at least')) return 'Kata sandi minimal 6 karakter.';
  if (msg.includes('invalid email') || msg.includes('unable to validate email')) {
    return 'Format email tidak valid.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Gagal terhubung ke server. Pastikan perangkat sedang online.';
  }
  if (msg.includes('rate limit')) return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
  return err?.message || 'Autentikasi gagal. Silakan coba lagi.';
}

function isTypingInCloudAuth() {
  const activeId = document.activeElement?.id || '';
  return activeId === 'cloudEmailInput' || activeId === 'cloudPasswordInput';
}

function isTypingInProtectedInput() {
  const activeId = document.activeElement?.id || '';
  return (
    activeId === 'cloudEmailInput' ||
    activeId === 'cloudPasswordInput' ||
    activeId === 'searchInput' ||
    activeId === 'newSubtaskInput'
  );
}

function updateSyncStatusDOM() {
  const meta = getSyncBadgeMeta();
  const pendingCount = state.tasks.filter((t) => t.sync_status === 'pending').length;

  const badgeEl = document.getElementById('syncStatusBadge');
  if (badgeEl) {
    badgeEl.style.color = meta.color;
    badgeEl.innerHTML = `${icon(meta.iconName, 14)} ${escapeHTML(meta.label)}`;
  }

  const msgEl = document.getElementById('syncStatusMessage');
  if (msgEl) msgEl.textContent = syncStatus.message || meta.label;

  const lastEl = document.getElementById('syncLastSyncText');
  if (lastEl) lastEl.textContent = formatSyncTime(syncStatus.lastSyncedAt);

  const pendingCardEl = document.getElementById('syncPendingCardText');
  if (pendingCardEl) {
    pendingCardEl.textContent =
      pendingCount > 0 ? `${pendingCount} tugas menunggu sinkron` : 'Semua tugas tersinkron';
  }

  const statusCloudEl = document.getElementById('statusCloudState');
  if (statusCloudEl) {
    statusCloudEl.style.color = meta.color;
    statusCloudEl.textContent = meta.label;
  }

  const pendingDetailEl = document.getElementById('syncPendingDetail');
  if (pendingDetailEl) {
    pendingDetailEl.textContent = `${pendingCount} tugas siap sinkron`;
  }

  const syncBtn = document.getElementById('syncNowBtn');
  if (syncBtn) {
    const busy = syncStatus.state === 'syncing';
    syncBtn.disabled = busy;
    syncBtn.innerHTML = `${icon('rotateCcw', 15)} ${busy ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}`;
  }
}

async function refreshSyncFlags() {
  try {
    const [dbTasks, dbSubjects, dbFocus] = await Promise.all([
      getAllTasks({ includeDeleted: false }),
      getAllSubjects({ includeDeleted: false }),
      getAllFocusSessions()
    ]);
    const taskMap = new Map(dbTasks.map((t) => [t.id, t.sync_status]));
    const subjMap = new Map(dbSubjects.map((s) => [s.id, s.sync_status]));
    const focusMap = new Map(dbFocus.map((f) => [f.id, f.sync_status]));

    state.tasks = state.tasks.map((t) =>
      taskMap.has(t.id) ? { ...t, sync_status: taskMap.get(t.id) } : t
    );
    state.subjects = state.subjects.map((s) =>
      subjMap.has(s.id) ? { ...s, sync_status: subjMap.get(s.id) } : s
    );
    state.focusSessions = state.focusSessions.map((f) =>
      focusMap.has(f.id) ? { ...f, sync_status: focusMap.get(f.id) } : f
    );
    updateSyncStatusDOM();
  } catch {
    // Abaikan jika IndexedDB belum siap
  }
}

async function reloadStateFromDB() {
  const [tasks, subjects, focusSessions, settings, profile, customTaskTypes] = await Promise.all([
    getAllTasks({ includeDeleted: false }),
    getAllSubjects({ includeDeleted: false }),
    getAllFocusSessions(),
    getMeta('settings'),
    getMeta('profile'),
    getMeta('customTaskTypes')
  ]);

  state.tasks = tasks.map(normalizeTask).sort(compareByDeadline);
  state.subjects = subjects.map((s, i) => normalizeSubject(s, i));
  state.focusSessions = focusSessions
    .map(normalizeFocusSession)
    .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
  if (settings) state.settings = { ...DEFAULT_SETTINGS, ...settings };
  if (profile) state.profile = { ...DEFAULT_PROFILE, ...profile };
  if (Array.isArray(customTaskTypes)) state.customTaskTypes = customTaskTypes;

  applyTheme(state.settings.theme);
  if (state.screen !== 'tambah' && !isTypingInProtectedInput()) {
    renderApp(false);
  } else {
    updateSyncStatusDOM();
  }
}

function setupCloudSync() {
  if (syncUIInitialized) return;
  syncUIInitialized = true;

  onSyncStatusChange((next) => {
    const prevState = syncStatus?.state;
    syncStatus = next;
    updateSyncStatusDOM();
    if (next.state === 'synced' && prevState !== 'synced') {
      refreshSyncFlags();
    }
  });

  initSync({
    onRemoteData: () => {
      reloadStateFromDB();
    },
    onAuthChange: (user) => {
      const prevId = cloudUser?.id || null;
      const nextId = user?.id || null;
      cloudUser = user || null;
      if (prevId !== nextId) {
        authFormState.password = '';
        authFormState.error = '';
        authFormState.notice = '';
        if (state.screen === 'pengaturan') {
          renderApp(false);
        }
      }
    }
  }).catch((err) => {
    console.error('Gagal menginisialisasi cloud sync:', err);
  });
}

function renderCloudSyncCard() {
  const meta = getSyncBadgeMeta();
  const pendingCount = state.tasks.filter((t) => t.sync_status === 'pending').length;

  if (!isCloudReady()) {
    return `
      <div>
        <div class="section-head"><span class="section-label">${icon('database', 14)} Akun & Cloud Sync</span></div>
        <div class="card">
          <div style="font-size:13.5px;font-weight:700;color:var(--navy);margin-bottom:4px">Cloud Belum Dikonfigurasi</div>
          <p style="font-size:12px;color:var(--muted);line-height:1.5">
            Aplikasi tetap berjalan penuh dalam mode lokal (IndexedDB). Tambahkan konfigurasi Supabase untuk mengaktifkan sinkronisasi lintas perangkat.
          </p>
        </div>
      </div>
    `;
  }

  if (cloudUser) {
    const email = cloudUser.email || 'Pengguna';
    const syncing = syncStatus.state === 'syncing';
    return `
      <div>
        <div class="section-head"><span class="section-label">${icon('user', 14)} Akun & Cloud Sync</span></div>
        <div class="card" style="display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;align-items:center;gap:12px">
            <div class="avatar-lg">${escapeHTML(getInitials(email.split('@')[0]))}</div>
            <div style="flex:1;min-width:0">
              <div style="font-size:14px;font-weight:800;color:var(--navy);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHTML(email)}</div>
              <div id="syncStatusBadge" style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;color:${meta.color};margin-top:2px">
                ${icon(meta.iconName, 14)} ${escapeHTML(meta.label)}
              </div>
            </div>
          </div>

          <div style="border-top:1px solid rgba(148,163,184,0.2);padding-top:10px;display:flex;flex-direction:column;gap:4px">
            <div class="detail-row"><span>Status</span><strong id="syncStatusMessage">${escapeHTML(syncStatus.message || meta.label)}</strong></div>
            <div class="detail-row"><span>Terakhir Sinkron</span><strong id="syncLastSyncText">${escapeHTML(formatSyncTime(syncStatus.lastSyncedAt))}</strong></div>
            <div class="detail-row"><span>Antrean Lokal</span><strong id="syncPendingCardText">${pendingCount > 0 ? `${pendingCount} tugas menunggu sinkron` : 'Semua tugas tersinkron'}</strong></div>
          </div>

          <div class="grid-2">
            <button type="button" class="btn-primary btn-sm" id="syncNowBtn" ${syncing ? 'disabled' : ''}>
              ${icon('rotateCcw', 15)} ${syncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}
            </button>
            <button type="button" class="btn-secondary btn-sm" id="cloudLogoutBtn">Keluar</button>
          </div>

          <button type="button" class="link-btn" id="cloudLogoutClearBtn" style="align-self:center;font-size:11.5px;color:var(--orange)">
            Keluar & hapus data lokal di perangkat ini
          </button>
        </div>
      </div>
    `;
  }

  const isSignup = authFormState.mode === 'signup';
  return `
    <div>
      <div class="section-head"><span class="section-label">${icon('user', 14)} Akun & Cloud Sync</span></div>
      <div class="card" style="display:flex;flex-direction:column;gap:12px">
        <div style="font-size:12.5px;color:var(--muted);line-height:1.5">
          Data lokal Anda tetap aman tanpa login. Masuk atau daftar untuk menyinkronkan tugas ke Supabase dan mengaksesnya dari perangkat lain.
        </div>

        <div style="display:flex;gap:8px">
          <button type="button" class="pill ${!isSignup ? 'active' : ''}" style="flex:1;justify-content:center" data-auth-mode="login">Masuk</button>
          <button type="button" class="pill ${isSignup ? 'active' : ''}" style="flex:1;justify-content:center" data-auth-mode="signup">Daftar Akun</button>
        </div>

        <form id="cloudAuthForm" class="form-group" novalidate>
          <label class="field-label">
            Email
            <input
              id="cloudEmailInput"
              class="input-field"
              type="email"
              autocomplete="email"
              placeholder="nama@email.com"
              value="${escapeHTML(authFormState.email)}"
            />
          </label>
          <label class="field-label">
            Kata Sandi
            <input
              id="cloudPasswordInput"
              class="input-field"
              type="password"
              autocomplete="${isSignup ? 'new-password' : 'current-password'}"
              placeholder="Minimal 6 karakter"
              value="${escapeHTML(authFormState.password)}"
            />
          </label>

          ${
            authFormState.error
              ? `<span class="field-error" style="display:block">${escapeHTML(authFormState.error)}</span>`
              : ''
          }
          ${
            authFormState.notice
              ? `<div style="font-size:12px;font-weight:600;color:var(--green);line-height:1.45">${escapeHTML(authFormState.notice)}</div>`
              : ''
          }

          <button type="submit" class="btn-primary" id="cloudAuthSubmitBtn" ${authFormState.busy ? 'disabled' : ''}>
            ${authFormState.busy ? 'Memproses...' : isSignup ? 'Daftar & Hubungkan Cloud' : 'Masuk & Sinkronkan'}
          </button>
        </form>
      </div>
    </div>
  `;
}

function bindCloudSyncEvents() {
  document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      authFormState.mode = btn.getAttribute('data-auth-mode') || 'login';
      authFormState.error = '';
      authFormState.notice = '';
      renderApp(false);
    });
  });

  document.getElementById('cloudEmailInput')?.addEventListener('input', (e) => {
    authFormState.email = e.target.value;
  });
  document.getElementById('cloudPasswordInput')?.addEventListener('input', (e) => {
    authFormState.password = e.target.value;
  });

  document.getElementById('cloudAuthForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (authFormState.busy) return;

    const email = authFormState.email.trim();
    const password = authFormState.password;

    if (!email || !email.includes('@') || !email.includes('.')) {
      authFormState.error = 'Masukkan alamat email yang valid.';
      authFormState.notice = '';
      renderApp(false);
      return;
    }
    if (!password || (authFormState.mode === 'signup' && password.length < 6)) {
      authFormState.error =
        authFormState.mode === 'signup'
          ? 'Kata sandi minimal 6 karakter.'
          : 'Masukkan kata sandi Anda.';
      authFormState.notice = '';
      renderApp(false);
      return;
    }

    authFormState.busy = true;
    authFormState.error = '';
    authFormState.notice = '';
    renderApp(false);

    try {
      if (authFormState.mode === 'signup') {
        const res = await signUpWithEmail(email, password);
        authFormState.password = '';
        if (res.needsEmailConfirmation) {
          authFormState.mode = 'login';
          authFormState.notice = 'Akun dibuat! Cek email Anda untuk verifikasi sebelum masuk.';
        } else {
          cloudUser = getCurrentUser() || res.user;
          const displayName =
            state.profile?.name && state.profile.name !== DEFAULT_PROFILE.name
              ? state.profile.name
              : email.split('@')[0];
          playWelcomeSplash(displayName);
          showToast('Akun berhasil dibuat & sinkronisasi dimulai!');
        }
      } else {
        const res = await signInWithEmail(email, password);
        authFormState.password = '';
        cloudUser = getCurrentUser() || res.user;
        const displayName =
          state.profile?.name && state.profile.name !== DEFAULT_PROFILE.name
            ? state.profile.name
            : email.split('@')[0];
        playWelcomeSplash(displayName);
        showToast('Berhasil masuk! Menyelaraskan data dengan cloud...');
      }
    } catch (err) {
      authFormState.error = formatAuthError(err);
    } finally {
      authFormState.busy = false;
      if (state.screen === 'pengaturan') renderApp(false);
    }
  });

  document.getElementById('syncNowBtn')?.addEventListener('click', async () => {
    if (!navigator.onLine) {
      showToast('Sedang offline — perubahan tetap aman di penyimpanan lokal');
      return;
    }
    const result = await syncNow();
    if (result?.ok) {
      await refreshSyncFlags();
      showToast('Data berhasil disinkronkan dengan cloud');
    } else if (result?.reason === 'error') {
      showToast('Sinkronisasi gagal. Cek koneksi lalu coba lagi.');
    }
  });

  document.getElementById('cloudLogoutBtn')?.addEventListener('click', () => {
    const pendingCount = state.tasks.filter((t) => t.sync_status === 'pending').length;
    const msg =
      pendingCount > 0
        ? `Ada ${pendingCount} tugas yang belum tersinkron. Sesi cloud akan ditutup, tetapi salinan lokal tetap disimpan di perangkat ini.`
        : 'Sesi cloud akan ditutup. Salinan data lokal tetap tersimpan di perangkat ini agar bisa diakses offline.';
    openConfirmSheet({
      title: 'Keluar dari Akun?',
      message: msg,
      confirmText: 'Keluar',
      danger: false,
      onConfirm: async () => {
        try {
          await signOutAccount();
          cloudUser = null;
          authFormState.password = '';
          renderApp(false);
          showToast('Berhasil keluar. Mode lokal aktif.');
        } catch (err) {
          showToast(formatAuthError(err));
        }
      }
    });
  });

  document.getElementById('cloudLogoutClearBtn')?.addEventListener('click', () => {
    openConfirmSheet({
      title: 'Keluar & Hapus Data Lokal?',
      message:
        'Semua salinan tugas, mata kuliah, dan riwayat fokus di perangkat ini akan dihapus (data yang sudah tersinkron tetap aman di cloud). Cocok saat berganti akun.',
      confirmText: 'Keluar & Hapus Lokal',
      danger: true,
      onConfirm: async () => {
        try {
          await signOutAccount();
          clearTimerInterval();
          releaseWakeLock();
          await clearLocalUserData();
          const defaultSubjs = createDefaultSubjects();
          await putSubjectsBulk(defaultSubjs, { silent: true });
          await setMeta('settings', { ...DEFAULT_SETTINGS, onboardingDone: true }, { silent: true });
          await setMeta('profile', { ...DEFAULT_PROFILE }, { silent: true });

          cloudUser = null;
          authFormState.password = '';
          state.tasks = [];
          state.subjects = defaultSubjs;
          state.focusSessions = [];
          state.customTaskTypes = [];
          state.settings = { ...DEFAULT_SETTINGS, onboardingDone: true };
          state.profile = { ...DEFAULT_PROFILE };
          state.taskDraft = null;
          state.selectedTaskId = null;
          state.editingTaskId = null;
          state.selectedAgendaDate = null;
          state.filterSubjectId = 'Semua';
          state.lastDeleted = null;
          state.timer = {
            taskId: null,
            mode: 'focus',
            durationMin: DEFAULT_SETTINGS.focusMinutes || 25,
            totalSec: (DEFAULT_SETTINGS.focusMinutes || 25) * 60,
            remainingSec: (DEFAULT_SETTINGS.focusMinutes || 25) * 60,
            running: false,
            endTime: null
          };
          applyTheme(state.settings.theme);
          renderApp(false);
          showToast('Berhasil keluar dan data lokal dibersihkan');
        } catch (err) {
          showToast(formatAuthError(err));
        }
      }
    });
  });
}

// =========================================================
// ROOT HELPERS (Terpisah agar tidak re-render penuh)
// =========================================================
function ensureOverlayRoots() {
  let toastRoot = document.getElementById('toast-root');
  if (!toastRoot) {
    toastRoot = document.createElement('div');
    toastRoot.id = 'toast-root';
    document.body.appendChild(toastRoot);
  }
  let modalRoot = document.getElementById('modal-root');
  if (!modalRoot) {
    modalRoot = document.createElement('div');
    modalRoot.id = 'modal-root';
    document.body.appendChild(modalRoot);
  }
  return { toastRoot, modalRoot };
}

const SPLASH_MIN_MS = 1150;
let splashHideTimer = null;

function hideSplash(minElapsedMs = SPLASH_MIN_MS) {
  const splash = document.getElementById('splash-root');
  if (!splash) return;

  const wait = Math.max(0, minElapsedMs - performance.now());
  clearTimeout(splashHideTimer);
  splashHideTimer = setTimeout(() => {
    splash.classList.add('is-hidden');
    setTimeout(() => {
      splash.classList.add('is-gone');
    }, 400);
  }, wait);
}

// Siap dipanggil ulang tepat setelah proses Login Supabase berhasil (Tahap B)
export function playWelcomeSplash(userName = '', durationMs = 1100) {
  const splash = document.getElementById('splash-root');
  if (!splash) return;

  const sub = document.getElementById('splashSub');
  const firstName = String(userName || '').trim().split(/\s+/)[0];
  if (sub) {
    sub.textContent = firstName ? `Selamat datang, ${firstName}!` : 'Atur tugas lebih tenang';
  }

  splash.classList.remove('is-gone', 'is-hidden');
  // Paksa reflow agar animasi CSS terputar ulang dengan mulus
  const inner = splash.querySelector('.splash-inner');
  if (inner) {
    const clone = inner.cloneNode(true);
    inner.replaceWith(clone);
  }

  clearTimeout(splashHideTimer);
  splashHideTimer = setTimeout(() => {
    splash.classList.add('is-hidden');
    setTimeout(() => {
      splash.classList.add('is-gone');
    }, 400);
  }, durationMs);
}

// =========================================================
// THEME (Light / Dark / System)
// =========================================================
const darkMediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');

function applyTheme(themePref = state.settings.theme) {
  const resolved =
    themePref === 'dark'
      ? 'dark'
      : themePref === 'light'
        ? 'light'
        : darkMediaQuery?.matches
          ? 'dark'
          : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0b1120' : '#173B68');
  }
}

// =========================================================
// HAPTIC, AUDIO, & WAKE LOCK
// =========================================================
function triggerFeedback(type = 'tap') {
  if (!state.settings.sound) return;

  if (navigator.vibrate) {
    if (type === 'complete') navigator.vibrate([35, 55, 75]);
    else if (type === 'alarm') navigator.vibrate([220, 90, 220, 90, 320]);
    else navigator.vibrate(20);
  }

  if (type === 'alarm' || type === 'complete') {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(type === 'alarm' ? 880 : 620, now);
      if (type === 'complete') {
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
      }
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (type === 'alarm' ? 0.85 : 0.28));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + (type === 'alarm' ? 0.85 : 0.28));
    } catch {
      // Abaikan jika browser membatasi audio otomatis
    }
  }
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLockSentinel && document.visibilityState === 'visible') {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    }
  } catch {
    // Abaikan jika tidak didukung perangkat
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
}

// =========================================================
// TOAST (Terpisah dari #app)
// =========================================================
function showToast(message, { undoAction = null, duration = 3600 } = {}) {
  const { toastRoot } = ensureOverlayRoots();
  clearTimeout(toastTimeout);

  toastRoot.innerHTML = `
    <div class="toast" role="status" aria-live="polite">
      <span>${escapeHTML(message)}</span>
      ${undoAction ? '<button type="button" id="toastUndoBtn">Urungkan</button>' : ''}
    </div>
  `;

  if (undoAction) {
    toastRoot.querySelector('#toastUndoBtn')?.addEventListener('click', () => {
      clearTimeout(toastTimeout);
      toastRoot.innerHTML = '';
      undoAction();
    });
  }

  toastTimeout = setTimeout(() => {
    toastRoot.innerHTML = '';
  }, duration);
}

// =========================================================
// HELPER DATA & SUBJECT
// =========================================================
function markUpdated(existing, overrides) {
  return {
    ...existing,
    ...overrides,
    updated_at: new Date().toISOString(),
    sync_status: 'pending'
  };
}

function getAllTaskTypes() {
  const merged = [...DEFAULT_TASK_TYPES];
  state.customTaskTypes.forEach((tp) => {
    const clean = String(tp || '').trim();
    if (clean && !merged.some((m) => m.toLowerCase() === clean.toLowerCase())) {
      merged.push(clean);
    }
  });
  return merged;
}

function getSubjectByTask(task) {
  if (!task) return null;
  return (
    state.subjects.find((s) => s.id === task.subjectId) ||
    state.subjects.find((s) => s.name.toLowerCase() === String(task.subject || '').toLowerCase()) ||
    null
  );
}

function getSubjectColor(task) {
  return getSubjectByTask(task)?.color || '#2563eb';
}

function getTaskById(id) {
  return state.tasks.find((t) => t.id === id) || null;
}

function getWeeklyFocusMinutes() {
  const weekStart = getStartOfWeekDate();
  return state.focusSessions
    .filter((s) => s.mode === 'focus' && new Date(s.completedAt) >= weekStart)
    .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
}

function getTotalFocusStats() {
  const focusOnly = state.focusSessions.filter((s) => s.mode === 'focus');
  return {
    sessions: focusOnly.length,
    totalMinutes: focusOnly.reduce((sum, s) => sum + (s.durationMinutes || 0), 0),
    weeklyMinutes: getWeeklyFocusMinutes()
  };
}

// =========================================================
// TIMER AKURAT BERBASIS Date.now()
// =========================================================
function persistTimer() {
  setMeta('active_timer', { ...state.timer }).catch(() => {});
}

function clearTimerInterval() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function getTimerDisplaySeconds() {
  if (state.timer.running && state.timer.endTime) {
    return Math.max(0, Math.ceil((state.timer.endTime - Date.now()) / 1000));
  }
  return Math.max(0, Math.ceil(state.timer.remainingSec));
}

function updateTimerDOMOnly() {
  const sec = getTimerDisplaySeconds();
  const text = formatTimer(sec);
  const progress = state.timer.totalSec > 0 ? sec / state.timer.totalSec : 0;
  const offset = RING_CIRCUMFERENCE * (1 - progress);

  const ringText = document.getElementById('timerDisplay');
  if (ringText) ringText.textContent = text;

  const ringFg = document.getElementById('timerRingFg');
  if (ringFg) ringFg.setAttribute('stroke-dashoffset', String(offset));

  const miniDisplay = document.getElementById('miniTimerDisplay');
  if (miniDisplay) miniDisplay.textContent = text;
}

async function completeTimerSession() {
  clearTimerInterval();
  releaseWakeLock();

  const finishedMode = state.timer.mode;
  const finishedMin = state.timer.durationMin;
  const linkedTask = getTaskById(state.timer.taskId);

  state.timer.running = false;
  state.timer.endTime = null;

  if (finishedMode === 'focus') {
    const session = normalizeFocusSession({
      taskId: linkedTask?.id || null,
      taskTitle: linkedTask?.title || 'Sesi Fokus',
      subject: linkedTask?.subject || '',
      durationMinutes: finishedMin,
      mode: 'focus',
      completedAt: new Date().toISOString()
    });
    state.focusSessions.unshift(session);
    addFocusSession(session).catch(console.error);

    // Siapkan mode istirahat otomatis
    const breakMin = state.settings.breakMinutes || 5;
    state.timer.mode = 'break';
    state.timer.durationMin = breakMin;
    state.timer.totalSec = breakMin * 60;
    state.timer.remainingSec = breakMin * 60;
    persistTimer();

    triggerFeedback('alarm');
    showToast(`Sesi fokus ${finishedMin} mnt selesai! Waktunya istirahat ${breakMin} mnt.`, { duration: 5000 });
  } else {
    const focusMin = state.settings.focusMinutes || 25;
    state.timer.mode = 'focus';
    state.timer.durationMin = focusMin;
    state.timer.totalSec = focusMin * 60;
    state.timer.remainingSec = focusMin * 60;
    persistTimer();

    triggerFeedback('alarm');
    showToast('Istirahat selesai — siap lanjut fokus!', { duration: 4500 });
  }

  renderApp(false);
}

function startTimerInterval() {
  clearTimerInterval();
  timerInterval = setInterval(() => {
    if (!state.timer.running || !state.timer.endTime) {
      clearTimerInterval();
      return;
    }
    const rem = Math.ceil((state.timer.endTime - Date.now()) / 1000);
    state.timer.remainingSec = Math.max(0, rem);
    if (rem <= 0) {
      completeTimerSession();
    } else {
      updateTimerDOMOnly();
    }
  }, 500);
}

function toggleTimerForTask(taskId) {
  triggerFeedback('tap');

  // Jika timer sedang berjalan untuk tugas lain, alihkan ke tugas ini
  if (state.timer.taskId !== taskId) {
    const mins = state.settings.focusMinutes || 25;
    state.timer = {
      taskId,
      mode: 'focus',
      durationMin: mins,
      totalSec: mins * 60,
      remainingSec: mins * 60,
      running: false,
      endTime: null
    };
  }

  if (state.timer.running) {
    state.timer.remainingSec = getTimerDisplaySeconds();
    state.timer.running = false;
    state.timer.endTime = null;
    clearTimerInterval();
    releaseWakeLock();
    persistTimer();
  } else {
    const sec = Math.max(1, getTimerDisplaySeconds());
    state.timer.remainingSec = sec;
    state.timer.running = true;
    state.timer.endTime = Date.now() + sec * 1000;
    persistTimer();
    requestWakeLock();
    startTimerInterval();
  }

  renderApp(false);
}

function setTimerPreset(taskId, mode, minutes) {
  triggerFeedback('tap');
  clearTimerInterval();
  releaseWakeLock();
  state.timer = {
    taskId,
    mode,
    durationMin: minutes,
    totalSec: minutes * 60,
    remainingSec: minutes * 60,
    running: false,
    endTime: null
  };
  if (mode === 'focus') {
    state.settings.focusMinutes = minutes;
    setMeta('settings', state.settings).catch(() => {});
  }
  persistTimer();
  renderApp(false);
}

function resetTimer(taskId) {
  triggerFeedback('tap');
  clearTimerInterval();
  releaseWakeLock();
  const mins = state.timer.mode === 'break' ? state.settings.breakMinutes || 5 : state.timer.durationMin || state.settings.focusMinutes || 25;
  state.timer = {
    taskId,
    mode: state.timer.mode,
    durationMin: mins,
    totalSec: mins * 60,
    remainingSec: mins * 60,
    running: false,
    endTime: null
  };
  persistTimer();
  renderApp(false);
}

function isMiniTimerShown() {
  const hasProgress = state.timer.running || state.timer.remainingSec < state.timer.totalSec;
  if (!state.timer.taskId || !hasProgress) return false;
  if (state.screen === 'tambah') return false;
  if (state.screen === 'detail' && state.selectedTaskId === state.timer.taskId) return false;
  return true;
}

function renderMiniTimer() {
  if (!isMiniTimerShown()) return '';
  const linked = getTaskById(state.timer.taskId);
  const title = state.timer.mode === 'break' ? 'Istirahat Singkat' : linked?.title || 'Sesi Fokus';
  const sec = getTimerDisplaySeconds();
  return `
    <div class="mini-timer" role="region" aria-label="Mini timer aktif">
      <button type="button" class="mini-timer-info" data-open-timer-task="${escapeHTML(state.timer.taskId)}">
        <div class="mini-timer-title">${escapeHTML(title)}</div>
        <div class="mini-timer-time" id="miniTimerDisplay">${formatTimer(sec)}</div>
      </button>
      <button type="button" class="mini-timer-btn" id="miniTimerToggleBtn" aria-label="${state.timer.running ? 'Jeda' : 'Lanjut'}">
        ${icon(state.timer.running ? 'pause' : 'play', 16)}
      </button>
      <button type="button" class="mini-timer-btn" id="miniTimerStopBtn" aria-label="Tutup timer">
        ${icon('x', 16)}
      </button>
    </div>
  `;
}

// =========================================================
// NAVIGASI & ANDROID BACK (HISTORY API)
// =========================================================
function pushHistoryState(screen, extra = {}) {
  try {
    history.pushState({ screen, selectedTaskId: state.selectedTaskId, modal: false, ...extra }, '');
  } catch {
    // Abaikan jika environment membatasi history
  }
}

function navigateTo(target, { replace = false, skipHistory = false } = {}) {
  if (target === 'tambah' && !state.editingTaskId) {
    // Pertahankan draf bila ada
  }
  if (MAIN_TABS.includes(target)) {
    state.navStack = [];
    state.editingTaskId = null;
  } else if (state.screen !== target && !replace) {
    state.navStack.push({ screen: state.screen, selectedTaskId: state.selectedTaskId });
    if (state.navStack.length > 10) state.navStack.shift();
  }

  state.screen = target;
  if (!skipHistory) {
    if (replace) {
      try {
        history.replaceState({ screen: target, selectedTaskId: state.selectedTaskId, modal: false }, '');
      } catch {}
    } else {
      pushHistoryState(target);
    }
  }
  renderApp(true);
}

function goBack() {
  const prev = state.navStack.pop();
  if (prev) {
    state.editingTaskId = null;
    state.screen = prev.screen;
    state.selectedTaskId = prev.selectedTaskId;
    try {
      history.replaceState({ screen: prev.screen, selectedTaskId: prev.selectedTaskId, modal: false }, '');
    } catch {}
    renderApp(true);
    return;
  }
  navigateTo('beranda', { replace: true });
}

// =========================================================
// BOTTOM SHEET MODAL (Terpisah di #modal-root)
// =========================================================
function openSheet({ title, bodyHTML, onBind }) {
  const { modalRoot } = ensureOverlayRoots();
  state.sheet = { title };
  try {
    history.pushState({ screen: state.screen, selectedTaskId: state.selectedTaskId, modal: true }, '');
  } catch {}

  modalRoot.innerHTML = `
    <div class="sheet-backdrop" id="sheetBackdrop">
      <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${escapeHTML(title)}">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">${escapeHTML(title)}</h2>
          <button type="button" class="btn-icon" id="sheetCloseBtn" aria-label="Tutup">
            ${icon('x', 18)}
          </button>
        </div>
        ${bodyHTML}
      </div>
    </div>
  `;

  modalRoot.querySelector('#sheetCloseBtn')?.addEventListener('click', closeSheet);
  modalRoot.querySelector('#sheetBackdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'sheetBackdrop') closeSheet();
  });

  if (typeof onBind === 'function') {
    onBind(modalRoot.querySelector('.sheet-panel'));
  }
}

function closeSheet() {
  const { modalRoot } = ensureOverlayRoots();
  state.sheet = null;
  modalRoot.innerHTML = '';
  try {
    if (history.state?.modal) {
      history.replaceState({ screen: state.screen, selectedTaskId: state.selectedTaskId, modal: false }, '');
    }
  } catch {}
}

function openConfirmSheet({ title, message, confirmText = 'Lanjutkan', danger = true, onConfirm }) {
  openSheet({
    title,
    bodyHTML: `
      <p style="font-size:13.5px;color:var(--muted);line-height:1.55">${escapeHTML(message)}</p>
      <div class="grid-2" style="margin-top:6px">
        <button type="button" class="btn-secondary" id="confirmCancelBtn">Batal</button>
        <button type="button" class="${danger ? 'btn-danger' : 'btn-primary'}" id="confirmOkBtn">${escapeHTML(confirmText)}</button>
      </div>
    `,
    onBind(panel) {
      panel.querySelector('#confirmCancelBtn')?.addEventListener('click', closeSheet);
      panel.querySelector('#confirmOkBtn')?.addEventListener('click', async () => {
        closeSheet();
        await onConfirm();
      });
    }
  });
}

function openQuickAddSheet() {
  const subjOptions = state.subjects
    .map((s) => `<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)}</option>`)
    .join('');

  openSheet({
    title: 'Tambah Cepat Tugas',
    bodyHTML: `
      <form id="quickAddForm" class="form-group" novalidate>
        <label class="field-label">
          Judul Tugas
          <input name="title" id="qaTitle" class="input-field" type="text" placeholder="Contoh: Resume Bab 4 Jaringan" autocomplete="off" />
          <span class="field-error" id="qaTitleErr" style="display:none"></span>
        </label>
        <div class="grid-2">
          <label class="field-label">
            Mata Kuliah
            <select name="subjectId" class="select-field">${subjOptions}</select>
          </label>
          <label class="field-label">
            Tenggat
            <input name="deadlineDate" class="input-field" type="date" value="${addDaysISO(1)}" />
          </label>
        </div>
        <button type="submit" class="btn-primary" style="margin-top:4px">
          ${icon('plus', 17)} Simpan Tugas
        </button>
      </form>
    `,
    onBind(panel) {
      const titleInput = panel.querySelector('#qaTitle');
      const errEl = panel.querySelector('#qaTitleErr');
      setTimeout(() => titleInput?.focus(), 60);

      panel.querySelector('#quickAddForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('title') || '').trim();
        if (!title) {
          titleInput?.classList.add('is-invalid');
          if (errEl) {
            errEl.textContent = 'Judul tugas wajib diisi.';
            errEl.style.display = 'block';
          }
          titleInput?.focus();
          return;
        }

        const subjectId = String(fd.get('subjectId') || '');
        const subj = state.subjects.find((s) => s.id === subjectId);
        const deadlineDate = String(fd.get('deadlineDate') || getTodayISO());

        const task = normalizeTask({
          title,
          subjectId: subj?.id || null,
          subject: subj?.name || 'Mata Kuliah Umum',
          taskType: 'Praktikum',
          deadlineDate,
          deadlineTime: '23:59',
          difficulty: 'Sedang',
          status: 'Belum Mulai',
          description: '',
          subtasks: [],
          sync_status: 'pending'
        });

        state.tasks.unshift(task);
        state.settings.onboardingDone = true;
        setMeta('settings', state.settings).catch(() => {});
        putTask(task).catch(console.error);
        triggerFeedback('tap');
        closeSheet();
        renderApp(false);
        showToast('Tugas cepat ditambahkan');
      });
    }
  });
}

function openSubjectSheet(existingSubject = null, onSaved = null) {
  let pickedColor = existingSubject?.color || SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length];

  openSheet({
    title: existingSubject ? 'Edit Mata Kuliah' : 'Tambah Mata Kuliah',
    bodyHTML: `
      <form id="subjectForm" class="form-group" novalidate>
        <label class="field-label">
          Nama Mata Kuliah
          <input name="name" id="subjNameInput" class="input-field" type="text" placeholder="Contoh: Pemrograman Bergerak" value="${escapeHTML(existingSubject?.name || '')}" />
          <span class="field-error" id="subjNameErr" style="display:none"></span>
        </label>
        <label class="field-label">
          Nama Dosen (Opsional)
          <input name="lecturer" class="input-field" type="text" placeholder="Contoh: Dr. Budi Santoso" value="${escapeHTML(existingSubject?.lecturer || '')}" />
        </label>
        <div class="field-label">
          Warna Identitas
          <div class="color-swatches" style="margin-top:2px">
            ${SUBJECT_COLORS.map(
              (c) =>
                `<button type="button" class="color-swatch ${pickedColor.toLowerCase() === c.toLowerCase() ? 'active' : ''}" data-pick-color="${c}" style="background:${c}" aria-label="Pilih warna ${c}"></button>`
            ).join('')}
          </div>
        </div>
        <button type="submit" class="btn-primary" style="margin-top:6px">
          ${existingSubject ? 'Simpan Perubahan' : 'Tambah Mata Kuliah'}
        </button>
      </form>
    `,
    onBind(panel) {
      const nameInput = panel.querySelector('#subjNameInput');
      const errEl = panel.querySelector('#subjNameErr');
      setTimeout(() => nameInput?.focus(), 60);

      panel.querySelectorAll('[data-pick-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pickedColor = btn.getAttribute('data-pick-color');
          panel.querySelectorAll('[data-pick-color]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
        });
      });

      panel.querySelector('#subjectForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const name = String(fd.get('name') || '').trim();
        const lecturer = String(fd.get('lecturer') || '').trim();

        if (!name) {
          nameInput?.classList.add('is-invalid');
          if (errEl) {
            errEl.textContent = 'Nama mata kuliah wajib diisi.';
            errEl.style.display = 'block';
          }
          nameInput?.focus();
          return;
        }

        const dup = state.subjects.find(
          (s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== existingSubject?.id
        );
        if (dup) {
          nameInput?.classList.add('is-invalid');
          if (errEl) {
            errEl.textContent = 'Mata kuliah ini sudah ada.';
            errEl.style.display = 'block';
          }
          return;
        }

        let saved;
        if (existingSubject) {
          saved = markUpdated(existingSubject, { name, lecturer, color: pickedColor });
          state.subjects = state.subjects.map((s) => (s.id === saved.id ? saved : s));
          await putSubject(saved);

          // Sinkronkan nama mata kuliah pada tugas yang tertaut
          const updatedTasks = [];
          state.tasks = state.tasks.map((t) => {
            if (t.subjectId === saved.id && t.subject !== saved.name) {
              const nt = markUpdated(t, { subject: saved.name });
              updatedTasks.push(nt);
              return nt;
            }
            return t;
          });
          if (updatedTasks.length) {
            await putTasksBulk(updatedTasks);
          }
        } else {
          saved = normalizeSubject({ name, lecturer, color: pickedColor, sync_status: 'pending' });
          state.subjects.push(saved);
          await putSubject(saved);
        }

        triggerFeedback('tap');
        closeSheet();
        if (typeof onSaved === 'function') {
          onSaved(saved);
        } else {
          renderApp(false);
        }
        showToast(existingSubject ? 'Mata kuliah diperbarui' : 'Mata kuliah ditambahkan');
      });
    }
  });
}

function openProfileSheet() {
  openSheet({
    title: 'Edit Profil Mahasiswa',
    bodyHTML: `
      <form id="profileForm" class="form-group" novalidate>
        <label class="field-label">
          Nama Lengkap
          <input name="name" id="profName" class="input-field" type="text" value="${escapeHTML(state.profile.name)}" />
          <span class="field-error" id="profNameErr" style="display:none"></span>
        </label>
        <div class="grid-2">
          <label class="field-label">
            NIM / NPM
            <input name="nim" class="input-field" type="text" value="${escapeHTML(state.profile.nim)}" />
          </label>
          <label class="field-label">
            Semester
            <input name="semester" class="input-field" type="text" value="${escapeHTML(state.profile.semester)}" />
          </label>
        </div>
        <label class="field-label">
          Program Studi
          <input name="program" class="input-field" type="text" value="${escapeHTML(state.profile.program)}" />
        </label>
        <label class="field-label">
          Perguruan Tinggi
          <input name="university" class="input-field" type="text" value="${escapeHTML(state.profile.university)}" />
        </label>
        <button type="submit" class="btn-primary" style="margin-top:4px">Simpan Profil</button>
      </form>
    `,
    onBind(panel) {
      panel.querySelector('#profileForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const name = String(fd.get('name') || '').trim();
        if (!name) {
          panel.querySelector('#profName')?.classList.add('is-invalid');
          const err = panel.querySelector('#profNameErr');
          if (err) {
            err.textContent = 'Nama tidak boleh kosong.';
            err.style.display = 'block';
          }
          return;
        }
        state.profile = {
          name,
          nim: String(fd.get('nim') || '').trim(),
          semester: String(fd.get('semester') || '').trim(),
          program: String(fd.get('program') || '').trim(),
          university: String(fd.get('university') || '').trim()
        };
        setMeta('profile', state.profile).catch(console.error);
        triggerFeedback('tap');
        closeSheet();
        renderApp(false);
        showToast('Profil diperbarui');
      });
    }
  });
}

function openEditSubtaskSheet(taskId, subtaskId) {
  const task = getTaskById(taskId);
  const sub = task?.subtasks.find((s) => s.id === subtaskId);
  if (!task || !sub) return;

  openSheet({
    title: 'Edit Langkah',
    bodyHTML: `
      <form id="editSubForm" class="form-group" novalidate>
        <input id="editSubInput" class="input-field" type="text" value="${escapeHTML(sub.text)}" />
        <div class="grid-2">
          <button type="button" class="btn-danger" id="delSubFromSheetBtn">${icon('trash', 16)} Hapus</button>
          <button type="submit" class="btn-primary">Simpan</button>
        </div>
      </form>
    `,
    onBind(panel) {
      const inp = panel.querySelector('#editSubInput');
      setTimeout(() => inp?.focus(), 60);

      panel.querySelector('#delSubFromSheetBtn')?.addEventListener('click', () => {
        const updated = markUpdated(task, {
          subtasks: task.subtasks.filter((s) => s.id !== subtaskId)
        });
        state.tasks = state.tasks.map((t) => (t.id === updated.id ? updated : t));
        putTask(updated).catch(console.error);
        closeSheet();
        renderApp(false);
        showToast('Langkah dihapus');
      });

      panel.querySelector('#editSubForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = inp?.value.trim();
        if (!text) return;
        const updated = markUpdated(task, {
          subtasks: task.subtasks.map((s) => (s.id === subtaskId ? { ...s, text } : s))
        });
        state.tasks = state.tasks.map((t) => (t.id === updated.id ? updated : t));
        putTask(updated).catch(console.error);
        closeSheet();
        renderApp(false);
        showToast('Langkah diperbarui');
      });
    }
  });
}

// =========================================================
// AKSI TUGAS (Toggle, Delete + Undo, Duplicate, Share)
// =========================================================
function toggleTaskDone(id) {
  const existing = getTaskById(id);
  if (!existing) return;

  const prevStatus = existing.status;
  const nextStatus = existing.status === 'Selesai' ? 'Dikerjakan' : 'Selesai';
  const updated = markUpdated(existing, { status: nextStatus });

  state.tasks = state.tasks.map((t) => (t.id === id ? updated : t));
  putTask(updated).catch(console.error);
  triggerFeedback(nextStatus === 'Selesai' ? 'complete' : 'tap');
  renderApp(false);

  showToast(nextStatus === 'Selesai' ? 'Tugas ditandai selesai' : 'Tugas dibuka kembali', {
    duration: 4500,
    undoAction: () => {
      const curr = getTaskById(id);
      if (!curr) return;
      const reverted = markUpdated(curr, { status: prevStatus });
      state.tasks = state.tasks.map((t) => (t.id === id ? reverted : t));
      putTask(reverted).catch(console.error);
      renderApp(false);
    }
  });
}

function setTaskStatus(id, nextStatus) {
  const existing = getTaskById(id);
  if (!existing || existing.status === nextStatus) return;

  const updated = markUpdated(existing, { status: nextStatus });
  state.tasks = state.tasks.map((t) => (t.id === id ? updated : t));
  putTask(updated).catch(console.error);
  triggerFeedback(nextStatus === 'Selesai' ? 'complete' : 'tap');
  renderApp(false);
  showToast(`Status diubah: ${nextStatus}`);
}

function deleteTaskWithUndo(id) {
  const existing = getTaskById(id);
  if (!existing) return;

  if (state.timer.taskId === id) {
    clearTimerInterval();
    releaseWakeLock();
    state.timer.taskId = null;
    state.timer.running = false;
    state.timer.endTime = null;
    persistTimer();
  }

  const tombstoned = markUpdated(existing, { is_deleted: true });
  state.lastDeleted = tombstoned;
  state.tasks = state.tasks.filter((t) => t.id !== id);
  putTask(tombstoned).catch(console.error);
  triggerFeedback('tap');

  if (state.screen === 'detail') {
    goBack();
  } else {
    renderApp(false);
  }

  showToast('Tugas dihapus', {
    duration: 5000,
    undoAction: () => {
      if (!state.lastDeleted) return;
      const restored = markUpdated(state.lastDeleted, { is_deleted: false });
      state.lastDeleted = null;
      state.tasks.unshift(restored);
      putTask(restored).catch(console.error);
      renderApp(false);
      showToast('Tugas dipulihkan');
    }
  });
}

function duplicateTask(id) {
  const existing = getTaskById(id);
  if (!existing) return;

  const nextWeek = addDaysISO(7, parseDeadline(existing.deadlineDate, existing.deadlineTime));
  const clone = normalizeTask({
    ...existing,
    id: generateUUID(),
    title: `${existing.title} (Salinan)`,
    deadlineDate: nextWeek,
    status: 'Belum Mulai',
    subtasks: (existing.subtasks || []).map((st) => ({ id: generateUUID(), text: st.text, done: false })),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    sync_status: 'pending'
  });

  state.tasks.unshift(clone);
  putTask(clone).catch(console.error);
  state.selectedTaskId = clone.id;
  triggerFeedback('tap');
  renderApp(true);
  showToast('Tugas diduplikasi (+7 hari)');
}

async function shareTaskNative(task) {
  const lines = [
    '*TUGAS KULIAH — TUGANTARA*',
    `Judul: ${task.title}`,
    `Mata Kuliah: ${task.subject} (${task.taskType || 'Tugas'})`,
    `Deadline: ${formatShortDate(task.deadlineDate)} pukul ${task.deadlineTime} WIB`,
    `Status: ${task.status} • Kesulitan: ${task.difficulty}`,
    task.description ? `Catatan: ${task.description}` : '',
    task.submissionLink ? `Link: ${task.submissionLink}` : ''
  ].filter(Boolean);
  const shareText = lines.join('\n');

  if (navigator.share) {
    try {
      await navigator.share({ title: `Tugas: ${task.title}`, text: shareText });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(shareText);
    showToast('Ringkasan tugas disalin ke clipboard');
  } catch {
    showToast('Perangkat tidak mendukung fitur berbagi');
  }
}

async function loadSampleData() {
  const freshSubjects = state.subjects.length ? state.subjects : createDefaultSubjects();
  if (!state.subjects.length) {
    state.subjects = freshSubjects;
    await putSubjectsBulk(freshSubjects);
  }
  const freshTasks = createDefaultTasks(freshSubjects);
  await putTasksBulk(freshTasks);
  state.tasks = freshTasks.sort(compareByDeadline);
  state.settings.onboardingDone = true;
  await setMeta('settings', state.settings);
  triggerFeedback('complete');
  renderApp(false);
  showToast('Contoh tugas kuliah berhasil dimuat');
}

// =========================================================
// KOMPONEN UI
// =========================================================
function renderTaskCard(task) {
  const info = getSmartPriority(task);
  const subjColor = getSubjectColor(task);
  const { done, total, percent } = getSubtaskProgress(task);
  const isDone = task.status === 'Selesai';
  const checkClass = isDone ? 'done' : task.status === 'Dikerjakan' ? 'in-progress' : '';

  return `
    <article class="task-card ${isDone ? 'is-done' : ''}">
      <span class="task-accent" style="background:${escapeHTML(subjColor)}"></span>
      <button
        type="button"
        class="task-check-btn"
        data-quick-toggle="${escapeHTML(task.id)}"
        aria-label="${isDone ? 'Buka kembali tugas' : 'Tandai tugas selesai'}"
      >
        <span class="check-circle ${checkClass}">${isDone ? icon('check', 13, 2.8) : ''}</span>
      </button>
      <button type="button" class="task-body-btn" data-open-id="${escapeHTML(task.id)}">
        <div class="task-title-row">
          <div class="task-title">${escapeHTML(task.title)}</div>
          <span class="badge ${info.badge}">${escapeHTML(info.label)}</span>
        </div>
        <div class="task-meta">
          <span class="subj-dot" style="background:${escapeHTML(subjColor)}"></span>
          <span>${escapeHTML(task.subject)}</span>
          <span>•</span>
          <span>${escapeHTML(task.taskType || 'Tugas')}</span>
        </div>
        <div class="task-foot">
          <span class="badge-diff">${escapeHTML(task.difficulty)}</span>
          ${
            total > 0
              ? `<span class="mini-progress">
                  <span class="mini-progress-track"><span class="mini-progress-fill" style="width:${percent}%"></span></span>
                  ${done}/${total}
                </span>`
              : task.submissionLink
                ? `<span class="mini-progress" style="color:var(--primary)">${icon('link', 12)} Link</span>`
                : ''
          }
        </div>
      </button>
    </article>
  `;
}

function renderOnboardingEmpty() {
  return `
    <div class="card empty-state">
      <div class="empty-icon">${icon('sparkles', 26)}</div>
      <div class="empty-title">Selamat datang di TUGANTARA</div>
      <p class="empty-desc">
        Catat tugas kuliahmu dengan tenang—100% offline. Mau mulai dari daftar kosong atau muat contoh tugas dulu?
      </p>
      <div class="empty-actions">
        <button type="button" class="btn-primary" id="onboardStartBlank">${icon('plus', 17)} Mulai Kosong</button>
        <button type="button" class="btn-secondary" id="onboardLoadDemo">${icon('book', 16)} Muat Contoh Tugas Kuliah</button>
      </div>
    </div>
  `;
}

function renderBottomNav() {
  const tabs = [
    { id: 'beranda', label: 'Beranda', iconName: 'home' },
    { id: 'tugas', label: 'Tugas', iconName: 'list' },
    { id: 'prioritas', label: 'Prioritas', iconName: 'flag' },
    { id: 'pengaturan', label: 'Pengaturan', iconName: 'settings' }
  ];

  return `
    <nav class="bottom-nav" aria-label="Navigasi utama">
      ${tabs
        .map(
          (t) => `
        <button type="button" class="nav-item ${state.screen === t.id ? 'active' : ''}" data-nav="${t.id}">
          ${icon(t.iconName, 20)}
          <span>${t.label}</span>
        </button>
      `
        )
        .join('')}
    </nav>
  `;
}

// =========================================================
// LAYAR 1: BERANDA
// =========================================================
function renderAgendaTaskListHTML() {
  if (!state.selectedAgendaDate) return '';
  const items = state.tasks
    .filter((t) => t.deadlineDate === state.selectedAgendaDate)
    .sort(compareBySmartPriority);
  return `
    <div style="margin-top:10px">
      <div class="section-head">
        <span class="section-label">Agenda ${escapeHTML(formatShortDate(state.selectedAgendaDate))} (${items.length})</span>
        <button type="button" class="link-btn" id="clearAgendaBtn">Tutup</button>
      </div>
      <div class="task-list">
        ${
          items.length
            ? items.map(renderTaskCard).join('')
            : '<div class="card" style="text-align:center;font-size:12.5px;color:var(--muted)">Tidak ada tenggat pada hari ini.</div>'
        }
      </div>
    </div>
  `;
}

function renderBeranda() {
  const { title, subtitle } = getGreetingData(state.tasks, state.profile.name);
  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.status === 'Selesai').length;
  const remaining = total - done;
  const percent = total ? Math.round((done / total) * 100) : 0;
  const weeklyFocusMin = getWeeklyFocusMinutes();

  const now = new Date();
  const dueSoonCount = state.tasks.filter((t) => {
    if (t.status === 'Selesai') return false;
    const d = diffCalendarDays(parseDeadline(t.deadlineDate, t.deadlineTime), now);
    return d <= 1;
  }).length;

  const days = getUpcomingDays(7);
  const urgent = state.tasks
    .filter((t) => t.status !== 'Selesai')
    .sort(compareBySmartPriority)
    .slice(0, 4);

  const showOnboarding = total === 0 && !state.settings.onboardingDone;

  return `
    <div class="screen">
      <header class="home-header">
        <div>
          <p class="header-date">${escapeHTML(getFormattedToday())}</p>
          <h1 class="header-title">${escapeHTML(title)}</h1>
          <p class="header-sub">${escapeHTML(subtitle)}</p>
        </div>
        <button type="button" class="avatar-btn" data-nav="pengaturan" aria-label="Profil dan Pengaturan">
          ${escapeHTML(getInitials(state.profile.name))}
        </button>
      </header>

      ${
        state.settings.reminderH1 && dueSoonCount > 0 && !state.reminderDismissed
          ? `<div class="reminder-banner">
              <span class="reminder-icon">${icon('bell', 18)}</span>
              <div>
                <strong>${dueSoonCount} tugas perlu perhatian segera</strong>
                <span>Melewati tenggat, hari ini, atau jatuh tempo besok.</span>
              </div>
              <button type="button" class="reminder-action" data-go-urgent="1">Lihat</button>
            </div>`
          : ''
      }

      ${
        showOnboarding
          ? renderOnboardingEmpty()
          : `
            <div class="card">
              <div class="progress-top">
                <strong>Progres Tugas</strong>
                <span>${done}/${total} selesai • ${percent}%</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${percent}%"></div>
              </div>
              <div class="stat-row">
                <div class="stat-item"><span>Total</span><strong>${total}</strong></div>
                <div class="stat-item"><span>Selesai</span><strong style="color:var(--green)">${done}</strong></div>
                <div class="stat-item"><span>Sisa</span><strong style="color:var(--orange)">${remaining}</strong></div>
                <div class="stat-item"><span>Fokus</span><strong style="color:var(--primary)">${escapeHTML(formatDurationMinutes(weeklyFocusMin))}</strong></div>
              </div>
            </div>

            <button type="button" class="quick-add-bar" id="quickAddTrigger">
              ${icon('plus', 17)}
              <span>Tambah cepat tugas kuliah...</span>
            </button>

            <div>
              <div class="section-head">
                <span class="section-label">${icon('calendar', 14)} Agenda 7 Hari</span>
                ${state.selectedAgendaDate ? '<span style="font-size:11px;color:var(--muted)">Ketuk lagi untuk batal</span>' : ''}
              </div>
              <div class="agenda-strip">
                ${days
                  .map((d) => {
                    const dayTasks = state.tasks.filter((t) => t.status !== 'Selesai' && t.deadlineDate === d.iso);
                    const dots = dayTasks
                      .slice(0, 3)
                      .map((t) => `<span class="agenda-dot" style="background:${escapeHTML(getSubjectColor(t))}"></span>`)
                      .join('');
                    const classes = [
                      'agenda-day',
                      d.isToday ? 'is-today' : '',
                      state.selectedAgendaDate === d.iso ? 'is-selected' : ''
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return `
                      <button type="button" class="${classes}" data-agenda-date="${d.iso}">
                        <span class="agenda-day-label">${escapeHTML(d.dayShort)}</span>
                        <span class="agenda-day-num">${d.dayNum}</span>
                        <span class="agenda-dots">${dots}</span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
              <div id="berandaAgendaList">${renderAgendaTaskListHTML()}</div>
            </div>

            <div>
              <div class="section-head">
                <span class="section-label">${icon('zap', 14)} Prioritas Terdekat</span>
                <button type="button" class="link-btn" data-nav="tugas">Lihat Semua ${icon('chevronRight', 14)}</button>
              </div>
              <div class="task-list">
                ${
                  urgent.length
                    ? urgent.map(renderTaskCard).join('')
                    : `<div class="card empty-state" style="padding:20px">
                        <div class="empty-icon">${icon('check', 24)}</div>
                        <div class="empty-title">Semua tugas tuntas!</div>
                        <p class="empty-desc">Tidak ada tugas aktif saat ini. Tekan tombol + kalau ada tugas baru.</p>
                      </div>`
                }
              </div>
            </div>
          `
      }
    </div>
    <button type="button" class="fab ${isMiniTimerShown() ? 'with-mini-timer' : ''}" data-open-new-task="1" aria-label="Tambah Tugas">
      ${icon('plus', 24, 2.2)}
    </button>
  `;
}

// =========================================================
// LAYAR 2: DAFTAR TUGAS (Partial search & collapsible group)
// =========================================================
function getFilteredTasks() {
  const diffWeight = { Sulit: 3, Sedang: 2, Mudah: 1 };
  const q = state.searchQuery.trim().toLowerCase();
  const now = new Date();

  return state.tasks
    .filter((t) => {
      if (state.filterSubjectId !== 'Semua' && getSubjectByTask(t)?.id !== state.filterSubjectId) {
        return false;
      }

      if (state.filterStatus === 'Belum Mulai' && t.status !== 'Belum Mulai') return false;
      if (state.filterStatus === 'Dikerjakan' && t.status !== 'Dikerjakan') return false;
      if (state.filterStatus === 'Selesai' && t.status !== 'Selesai') return false;
      if (state.filterStatus === 'Terlambat') {
        if (t.status === 'Selesai' || parseDeadline(t.deadlineDate, t.deadlineTime) >= now) return false;
      }
      if (state.filterStatus === 'Hari Ini') {
        if (t.status === 'Selesai' || diffCalendarDays(parseDeadline(t.deadlineDate, t.deadlineTime), now) !== 0) return false;
      }
      if (state.filterStatus === 'Minggu Ini') {
        const d = diffCalendarDays(parseDeadline(t.deadlineDate, t.deadlineTime), now);
        if (t.status === 'Selesai' || d < 0 || d > 7) return false;
      }

      if (q) {
        const hay = `${t.title} ${t.subject} ${t.taskType || ''} ${t.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (state.sortBy === 'difficulty') return (diffWeight[b.difficulty] || 0) - (diffWeight[a.difficulty] || 0);
      if (state.sortBy === 'deadline') return compareByDeadline(a, b);
      return compareBySmartPriority(a, b);
    });
}

function renderGroupedTaskListHTML() {
  const filtered = getFilteredTasks();
  if (!filtered.length) {
    return `
      <div class="card empty-state">
        <div class="empty-icon">${icon('search', 22)}</div>
        <div class="empty-title">Tidak ada tugas yang cocok</div>
        <p class="empty-desc">Coba ubah kata kunci pencarian atau reset filter yang sedang aktif.</p>
      </div>
    `;
  }

  // Jika filter khusus hanya 1 kelompok status/waktu, tampilkan datar
  if (state.sortBy === 'difficulty' || state.filterStatus === 'Selesai') {
    return `<div class="task-list">${filtered.map(renderTaskCard).join('')}</div>`;
  }

  const buckets = {};
  TIME_GROUP_ORDER.forEach((k) => (buckets[k] = []));
  filtered.forEach((t) => {
    const k = getTimeGroupKey(t);
    buckets[k].push(t);
  });

  return TIME_GROUP_ORDER.map((groupName) => {
    const items = buckets[groupName];
    if (!items.length) return '';
    const isCollapsed = Boolean(state.collapsedGroups[groupName]);
    return `
      <section data-group-section="${escapeHTML(groupName)}">
        <button type="button" class="group-header ${isCollapsed ? 'is-collapsed' : ''}" data-toggle-group="${escapeHTML(groupName)}">
          <span class="section-label">${escapeHTML(groupName)} (${items.length})</span>
          <span class="chevron">${icon('chevronDown', 16)}</span>
        </button>
        <div class="task-list" style="display:${isCollapsed ? 'none' : 'flex'}">
          ${items.map(renderTaskCard).join('')}
        </div>
      </section>
    `;
  }).join('');
}

function renderDaftarTugas() {
  const now = new Date();
  const statusChips = [
    { id: 'Semua', label: 'Semua', count: state.tasks.length },
    { id: 'Terlambat', label: 'Terlambat', count: state.tasks.filter((t) => t.status !== 'Selesai' && parseDeadline(t.deadlineDate, t.deadlineTime) < now).length },
    { id: 'Hari Ini', label: 'Hari Ini', count: state.tasks.filter((t) => t.status !== 'Selesai' && diffCalendarDays(parseDeadline(t.deadlineDate, t.deadlineTime), now) === 0).length },
    { id: 'Belum Mulai', label: 'Belum Mulai', count: state.tasks.filter((t) => t.status === 'Belum Mulai').length },
    { id: 'Dikerjakan', label: 'Dikerjakan', count: state.tasks.filter((t) => t.status === 'Dikerjakan').length },
    { id: 'Selesai', label: 'Selesai', count: state.tasks.filter((t) => t.status === 'Selesai').length }
  ];

  return `
    <div class="screen">
      <div class="top-bar">
        <h1 class="header-title">Daftar Tugas</h1>
        <button type="button" class="btn-icon" id="quickAddHeaderBtn" aria-label="Tambah cepat">
          ${icon('plus', 19)}
        </button>
      </div>

      <div class="controls-bar">
        <div class="search-wrap">
          <span class="search-icon">${icon('search', 16)}</span>
          <input id="searchInput" class="input-field" type="search" placeholder="Cari tugas, matkul, catatan..." value="${escapeHTML(state.searchQuery)}" />
        </div>
        <select id="sortSelect" class="select-field" style="width:auto;min-width:128px" aria-label="Urutkan tugas">
          <option value="smart" ${state.sortBy === 'smart' ? 'selected' : ''}>Prioritas</option>
          <option value="deadline" ${state.sortBy === 'deadline' ? 'selected' : ''}>Terdekat</option>
          <option value="difficulty" ${state.sortBy === 'difficulty' ? 'selected' : ''}>Tersulit</option>
        </select>
      </div>

      <div class="chip-scroll">
        ${statusChips
          .map(
            (f) => `
          <button type="button" class="pill ${state.filterStatus === f.id ? 'active' : ''}" data-filter-status="${escapeHTML(f.id)}">
            ${escapeHTML(f.label)} (${f.count})
          </button>
        `
          )
          .join('')}
      </div>

      ${
        state.subjects.length
          ? `<div class="chip-scroll">
              <button type="button" class="pill ${state.filterSubjectId === 'Semua' ? 'active' : ''}" data-filter-subject="Semua">Semua Matkul</button>
              ${state.subjects
                .map(
                  (s) => `
                <button type="button" class="pill ${state.filterSubjectId === s.id ? 'active' : ''}" data-filter-subject="${escapeHTML(s.id)}">
                  <span class="subj-dot" style="background:${escapeHTML(s.color)}"></span>
                  ${escapeHTML(s.name)}
                </button>
              `
                )
                .join('')}
            </div>`
          : ''
      }

      <div id="taskListContainer" style="display:flex;flex-direction:column;gap:14px">
        ${renderGroupedTaskListHTML()}
      </div>
    </div>
    <button type="button" class="fab ${isMiniTimerShown() ? 'with-mini-timer' : ''}" data-open-new-task="1" aria-label="Tambah Tugas">
      ${icon('plus', 24, 2.2)}
    </button>
  `;
}

// =========================================================
// LAYAR 3: FORM TAMBAH / EDIT TUGAS (Zero Reset + Draft)
// =========================================================
function renderFormTugas() {
  const editing = state.editingTaskId ? getTaskById(state.editingTaskId) : null;
  const draft = !editing ? state.taskDraft : null;
  const allTypes = getAllTaskTypes();

  const curTitle = editing?.title ?? draft?.title ?? '';
  const curSubjectId = editing ? getSubjectByTask(editing)?.id || '' : draft?.subjectId || state.subjects[0]?.id || '';
  const curType = editing?.taskType ?? draft?.taskType ?? allTypes[0];
  const curDate = editing?.deadlineDate ?? draft?.deadlineDate ?? addDaysISO(1);
  const curTime = editing?.deadlineTime ?? draft?.deadlineTime ?? '23:59';
  const curDiff = editing?.difficulty ?? draft?.difficulty ?? 'Sedang';
  const curStatus = editing?.status ?? draft?.status ?? 'Belum Mulai';
  const curLink = editing?.submissionLink ?? draft?.submissionLink ?? '';
  const curDesc = editing?.description ?? draft?.description ?? '';
  const curSub = draft?.subtaskText ?? '';

  const hasLegacySubject = editing && !getSubjectByTask(editing) && editing.subject;
  if (curType && !allTypes.includes(curType)) allTypes.push(curType);

  return `
    <div class="screen no-nav">
      <div class="top-bar">
        <div class="top-bar-left">
          <button type="button" class="btn-icon" id="formBackBtn" aria-label="Kembali">
            ${icon('arrowLeft', 19)}
          </button>
          <h1 class="header-title" style="font-size:19px">${editing ? 'Edit Tugas' : 'Tambah Tugas'}</h1>
        </div>
        ${
          !editing && draft
            ? '<button type="button" class="link-btn" id="discardDraftBtn" style="color:var(--red)">Buang Draf</button>'
            : ''
        }
      </div>

      <form id="taskForm" class="form-group" style="gap:15px" novalidate>
        <input type="hidden" name="difficulty" id="hiddenDifficulty" value="${escapeHTML(curDiff)}" />
        <input type="hidden" name="status" id="hiddenStatus" value="${escapeHTML(curStatus)}" />

        <div class="form-group">
          <div class="section-label">1. Informasi Tugas</div>
          <label class="field-label">
            Judul Tugas
            <input name="title" id="formTitleInput" class="input-field" type="text" placeholder="Contoh: Laporan Praktikum Modul 3" value="${escapeHTML(curTitle)}" />
            <span class="field-error" id="formTitleErr" style="display:none"></span>
          </label>

          <div class="grid-2">
            <label class="field-label">
              <span style="display:flex;justify-content:space-between;align-items:center">
                Mata Kuliah
                <button type="button" class="link-btn" id="inlineAddSubjectBtn" style="font-size:11px">+ Baru</button>
              </span>
              <select name="subjectId" id="formSubjectSelect" class="select-field">
                ${hasLegacySubject ? `<option value="__legacy__:${escapeHTML(editing.subject)}" selected>${escapeHTML(editing.subject)}</option>` : ''}
                ${state.subjects
                  .map(
                    (s) =>
                      `<option value="${escapeHTML(s.id)}" ${curSubjectId === s.id ? 'selected' : ''}>${escapeHTML(s.name)}</option>`
                  )
                  .join('')}
              </select>
            </label>

            <label class="field-label">
              Jenis Tugas
              <select name="taskType" id="formTypeSelect" class="select-field">
                ${allTypes
                  .map((tp) => `<option value="${escapeHTML(tp)}" ${curType === tp ? 'selected' : ''}>${escapeHTML(tp)}</option>`)
                  .join('')}
                <option value="__custom__">+ Tambah Jenis Baru...</option>
              </select>
            </label>
          </div>

          <div id="customTypeWrap" style="display:none">
            <input id="customTypeInput" class="input-field" type="text" placeholder="Ketik jenis tugas (mis. Resume / Kuis)" />
          </div>
        </div>

        <div class="form-group">
          <div class="section-label">2. Tenggat Waktu</div>
          <div class="grid-2">
            <label class="field-label">
              Tanggal
              <input name="deadlineDate" class="input-field" type="date" value="${escapeHTML(curDate)}" />
            </label>
            <label class="field-label">
              Jam
              <input name="deadlineTime" class="input-field" type="time" value="${escapeHTML(curTime)}" />
            </label>
          </div>
        </div>

        <div class="form-group">
          <div class="section-label">3. Kesulitan & Status</div>
          <div class="grid-3" id="diffGroup">
            ${['Mudah', 'Sedang', 'Sulit']
              .map(
                (lvl) => `
              <button type="button" class="seg-btn ${curDiff === lvl ? 'active' : ''}" data-pick-diff="${lvl}">${lvl}</button>
            `
              )
              .join('')}
          </div>
          <div class="grid-3" id="statusGroup">
            ${STATUS_OPTIONS.map(
              (st) => `
              <button type="button" class="seg-btn ${curStatus === st ? 'active' : ''}" data-pick-status="${st}">${st}</button>
            `
            ).join('')}
          </div>
        </div>

        <div class="form-group">
          <div class="section-label">4. Catatan & Tautan</div>
          <label class="field-label">
            Link Pengumpulan (Opsional)
            <input name="submissionLink" id="formLinkInput" class="input-field" type="url" placeholder="https://classroom.google.com/..." value="${escapeHTML(curLink)}" />
            <span class="field-error" id="formLinkErr" style="display:none"></span>
          </label>
          <label class="field-label">
            Deskripsi / Catatan
            <textarea name="description" class="textarea-field" rows="3" placeholder="Rincian tugas, link referensi, atau catatan dosen...">${escapeHTML(curDesc)}</textarea>
          </label>
          ${
            !editing
              ? `<label class="field-label">
                  Langkah Pertama / Checklist (Opsional)
                  <input name="subtaskText" class="input-field" type="text" placeholder="Contoh: Unduh template laporan" value="${escapeHTML(curSub)}" />
                </label>`
              : ''
          }
        </div>

        <button type="submit" class="btn-primary" style="margin-top:4px">
          ${icon('check', 17, 2.2)} ${editing ? 'Simpan Perubahan' : 'Simpan Tugas'}
        </button>
      </form>
    </div>
  `;
}

// =========================================================
// LAYAR 4: DETAIL TUGAS (Ring Timer, Link, Subtasks, Duplikat)
// =========================================================
function renderDetailTugas() {
  const task = getTaskById(state.selectedTaskId);
  if (!task) return renderBeranda();

  const info = getSmartPriority(task);
  const subj = getSubjectByTask(task);
  const subjColor = subj?.color || '#2563eb';
  const { done, total, percent } = getSubtaskProgress(task);

  const isThisTimerActive = state.timer.taskId === task.id;
  const displayMode = isThisTimerActive ? state.timer.mode : 'focus';
  const displayDuration = isThisTimerActive ? state.timer.durationMin : state.settings.focusMinutes || 25;
  const displaySec = isThisTimerActive ? getTimerDisplaySeconds() : displayDuration * 60;
  const displayTotalSec = isThisTimerActive ? state.timer.totalSec : displayDuration * 60;
  const isRunningHere = isThisTimerActive && state.timer.running;
  const dashOffset = RING_CIRCUMFERENCE * (1 - (displayTotalSec > 0 ? displaySec / displayTotalSec : 0));
  const otherTimerRunning = state.timer.running && state.timer.taskId && state.timer.taskId !== task.id;

  return `
    <div class="screen no-nav">
      <div class="top-bar">
        <div class="top-bar-left">
          <button type="button" class="btn-icon" id="detailBackBtn" aria-label="Kembali">
            ${icon('arrowLeft', 19)}
          </button>
          <h1 class="header-title" style="font-size:18px">Detail Tugas</h1>
        </div>
        <div class="top-bar-actions">
          <button type="button" class="btn-icon" data-duplicate-id="${escapeHTML(task.id)}" aria-label="Duplikat tugas" title="Duplikat (+7 hari)">
            ${icon('copy', 17)}
          </button>
          <button type="button" class="btn-icon" data-edit-id="${escapeHTML(task.id)}" aria-label="Edit tugas" title="Edit">
            ${icon('edit', 17)}
          </button>
        </div>
      </div>

      <div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px">
          <span class="badge ${info.badge}">${escapeHTML(info.label)}</span>
          <span class="badge-diff">${escapeHTML(task.difficulty)}</span>
          <span class="badge-diff" style="display:inline-flex;align-items:center;gap:5px">
            <span class="subj-dot" style="background:${escapeHTML(subjColor)}"></span>
            ${escapeHTML(task.subject)}
          </span>
        </div>
        <h2 class="header-title" style="font-size:21px">${escapeHTML(task.title)}</h2>
        <p class="header-sub">${escapeHTML(task.taskType || 'Tugas')} • ${escapeHTML(formatShortDate(task.deadlineDate))} pukul ${escapeHTML(task.deadlineTime)} WIB</p>
      </div>

      <div class="grid-3">
        ${STATUS_OPTIONS.map(
          (st) => `
          <button type="button" class="seg-btn ${task.status === st ? 'active' : ''}" data-set-status="${st}">${st}</button>
        `
        ).join('')}
      </div>

      <div class="timer-card">
        <div class="timer-modes">
          ${FOCUS_PRESETS.map(
            (m) => `
            <button type="button" class="pill ${displayMode === 'focus' && displayDuration === m ? 'active' : ''}" data-timer-preset="focus:${m}">
              ${m} mnt
            </button>
          `
          ).join('')}
          <button type="button" class="pill ${displayMode === 'break' ? 'active' : ''}" data-timer-preset="break:${state.settings.breakMinutes || 5}">
            Istirahat ${state.settings.breakMinutes || 5}m
          </button>
        </div>

        <div class="timer-main">
          <div class="timer-ring">
            <svg width="96" height="96" viewBox="0 0 96 96">
              <circle class="timer-ring-bg" cx="48" cy="48" r="${RING_RADIUS}" fill="none" stroke-width="7"></circle>
              <circle
                id="timerRingFg"
                class="timer-ring-fg ${displayMode === 'break' ? 'is-break' : ''}"
                cx="48"
                cy="48"
                r="${RING_RADIUS}"
                fill="none"
                stroke-width="7"
                stroke-linecap="round"
                stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
                stroke-dashoffset="${dashOffset.toFixed(2)}"
              ></circle>
            </svg>
            <div class="timer-ring-text" id="timerDisplay">${formatTimer(displaySec)}</div>
          </div>

          <div class="timer-meta">
            <span class="timer-label ${displayMode === 'break' ? 'is-break' : ''}">
              ${isRunningHere ? '<span class="live-dot"></span>' : ''}
              ${displayMode === 'break' ? 'JEDA ISTIRAHAT' : 'SESI FOKUS'}
              ${isRunningHere ? '• LAYAR AKTIF' : ''}
            </span>
            <p style="font-size:12px;color:var(--muted)">
              ${
                otherTimerRunning
                  ? 'Timer sedang aktif di tugas lain. Tekan Mulai untuk pindah ke sini.'
                  : 'Tetap berjalan akurat walau kamu berpindah tab atau aplikasi.'
              }
            </p>
            <div class="timer-actions">
              <button type="button" class="pill active" id="toggleTimerBtn">
                ${icon(isRunningHere ? 'pause' : 'play', 14)} ${isRunningHere ? 'Jeda' : 'Mulai'}
              </button>
              <button type="button" class="pill" id="resetTimerBtn">
                ${icon('rotateCcw', 14)} Reset
              </button>
            </div>
          </div>
        </div>
      </div>

      ${
        task.submissionLink
          ? `<a class="submission-card" href="${escapeHTML(task.submissionLink)}" target="_blank" rel="noopener noreferrer">
              ${icon('link', 19)}
              <div style="flex:1;min-width:0">
                <span>Buka Link Pengumpulan</span>
                <span class="sub-url">${escapeHTML(task.submissionLink)}</span>
              </div>
              ${icon('externalLink', 16)}
            </a>`
          : ''
      }

      <div class="card">
        <div class="detail-row"><span>Tenggat</span><strong>${escapeHTML(formatShortDate(task.deadlineDate))} • ${escapeHTML(task.deadlineTime)} WIB</strong></div>
        ${subj?.lecturer ? `<div class="detail-row"><span>Dosen</span><strong>${escapeHTML(subj.lecturer)}</strong></div>` : ''}
        <div class="detail-row"><span>Skor Prioritas</span><strong>${info.score >= 0 ? `${info.score} (${info.key})` : 'Selesai'}</strong></div>
        <div class="detail-row"><span>Status</span><strong>${escapeHTML(task.status)}</strong></div>
      </div>

      <div class="grid-2">
        <button type="button" class="btn-secondary" id="exportIcsBtn">${icon('calendar', 16)} Kalender (.ics)</button>
        <button type="button" class="btn-secondary" id="shareTaskBtn">${icon('share', 16)} Bagikan</button>
      </div>

      <div>
        <div class="section-head"><span class="section-label">Catatan Pengerjaan</span></div>
        <div class="card" style="font-size:13.5px;line-height:1.6">
          ${task.description ? linkifyText(task.description) : '<span style="color:var(--muted)">Belum ada catatan tambahan.</span>'}
        </div>
      </div>

      <div>
        <div class="section-head">
          <span class="section-label">Langkah Pengerjaan</span>
          <span style="font-size:11.5px;font-weight:700;color:var(--muted)">${done}/${total}</span>
        </div>
        <div class="card">
          ${
            total > 0
              ? `<div class="progress-track" style="margin-bottom:10px"><div class="progress-fill" style="width:${percent}%"></div></div>`
              : ''
          }
          <div id="subtaskList">
            ${
              total > 0
                ? task.subtasks
                    .map(
                      (st) => `
                  <div class="subtask-row">
                    <input type="checkbox" ${st.done ? 'checked' : ''} data-subtask-id="${escapeHTML(st.id)}" />
                    <span class="subtask-text ${st.done ? 'done' : ''}">${escapeHTML(st.text)}</span>
                    <button type="button" class="subtask-action-btn" data-edit-subtask="${escapeHTML(st.id)}" aria-label="Edit langkah">
                      ${icon('edit', 14)}
                    </button>
                  </div>
                `
                    )
                    .join('')
                : '<p style="font-size:12.5px;color:var(--muted);padding-bottom:6px">Pecah tugas besar jadi langkah kecil biar lebih ringan dikerjakan.</p>'
            }
          </div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <input id="newSubtaskInput" class="input-field" style="padding:9px 12px;font-size:13px" placeholder="Tambah langkah..." />
            <button type="button" id="addSubtaskBtn" class="pill active" aria-label="Tambah">${icon('plus', 17)}</button>
          </div>
        </div>
      </div>

      <div class="grid-2" style="margin-top:4px">
        <button type="button" class="btn-danger" data-delete-id="${escapeHTML(task.id)}">${icon('trash', 16)} Hapus</button>
        <button type="button" class="btn-success" data-quick-toggle="${escapeHTML(task.id)}">
          ${icon(task.status === 'Selesai' ? 'rotateCcw' : 'check', 16)}
          ${task.status === 'Selesai' ? 'Buka Kembali' : 'Tandai Selesai'}
        </button>
      </div>
    </div>
  `;
}

// =========================================================
// LAYAR 5: PRIORITAS PINTAR (Hero Fokus Utama + Skor)
// =========================================================
function renderPrioritas() {
  const active = state.tasks.filter((t) => t.status !== 'Selesai').sort(compareBySmartPriority);
  const topTask = active[0] || null;
  const topInfo = topTask ? getSmartPriority(topTask) : null;

  const groups = [
    { key: 'Terlambat', title: 'Terlambat' },
    { key: 'Tinggi', title: 'Prioritas Tinggi' },
    { key: 'Sedang', title: 'Prioritas Sedang' },
    { key: 'Rendah', title: 'Prioritas Rendah' }
  ];

  return `
    <div class="screen">
      <div>
        <h1 class="header-title">Prioritas Pintar</h1>
        <p class="header-sub">Diurutkan otomatis dari tenggat, tingkat kesulitan, dan sisa langkah.</p>
      </div>

      ${
        topTask
          ? `<div class="focus-hero">
              <div class="focus-hero-top">
                <span class="focus-hero-tag">${icon('target', 14)} Fokus Utama Hari Ini</span>
                <span class="focus-hero-score">Skor ${topInfo.score}</span>
              </div>
              <div class="focus-hero-title">${escapeHTML(topTask.title)}</div>
              <div class="task-meta">
                <span class="subj-dot" style="background:${escapeHTML(getSubjectColor(topTask))}"></span>
                <span>${escapeHTML(topTask.subject)}</span>
                <span>•</span>
                <span>${escapeHTML(topInfo.label)}</span>
              </div>
              <div class="focus-reasons">
                ${topInfo.reasons.map((r) => `<span class="reason-chip">${escapeHTML(r)}</span>`).join('')}
              </div>
              <div class="grid-2" style="margin-top:2px">
                <button type="button" class="btn-primary btn-sm" style="width:100%" data-start-focus-id="${escapeHTML(topTask.id)}">
                  ${icon('play', 14)} Mulai Fokus
                </button>
                <button type="button" class="btn-secondary btn-sm" style="width:100%" data-open-id="${escapeHTML(topTask.id)}">
                  Lihat Detail
                </button>
              </div>
            </div>`
          : `<div class="card empty-state">
              <div class="empty-icon">${icon('sparkles', 24)}</div>
              <div class="empty-title">Tidak ada antrean mendesak</div>
              <p class="empty-desc">Semua tugas sudah selesai atau belum ada tugas aktif yang ditambahkan.</p>
            </div>`
      }

      ${groups
        .map((g) => {
          const items = active.filter((t) => getSmartPriority(t).key === g.key);
          if (!items.length && g.key === 'Terlambat') return '';
          return `
            <div>
              <div class="section-head"><span class="section-label">${g.title} (${items.length})</span></div>
              <div class="task-list">
                ${
                  items.length
                    ? items.map(renderTaskCard).join('')
                    : '<div class="card" style="font-size:12.5px;color:var(--muted)">Kosong — aman terkendali.</div>'
                }
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

// =========================================================
// LAYAR 6: PENGATURAN
// =========================================================
function renderPengaturan() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const isOnline = navigator.onLine;
  const pendingCount = state.tasks.filter((t) => t.sync_status === 'pending').length;
  const focusStats = getTotalFocusStats();
  const syncMeta = getSyncBadgeMeta();

  return `
    <div class="screen">
      <h1 class="header-title">Pengaturan</h1>

      ${
        deferredInstallPrompt && !isStandalone
          ? `<div class="card" style="border-color:var(--primary);background:var(--primary-soft)">
              <div style="font-size:14px;font-weight:800;color:var(--navy);margin-bottom:4px">Pasang TUGANTARA di Perangkat</div>
              <p style="font-size:12px;color:var(--muted);margin-bottom:12px">Akses layar penuh dari layar utama dan tetap berjalan 100% offline.</p>
              <button type="button" class="btn-primary" id="installPwaBtn">${icon('smartphone', 16)} Install ke Layar Utama</button>
            </div>`
          : ''
      }

      <div>
        <div class="section-head"><span class="section-label">${icon('user', 14)} Profil Mahasiswa</span></div>
        <div class="card" style="display:flex;align-items:center;gap:12px">
          <div class="avatar-lg">${escapeHTML(getInitials(state.profile.name))}</div>
          <div style="flex:1;min-width:0">
            <div style="font-size:15px;font-weight:800;color:var(--navy)">${escapeHTML(state.profile.name)}</div>
            <div style="font-size:12px;color:var(--muted)">
              ${escapeHTML([state.profile.nim ? `NIM ${state.profile.nim}` : '', state.profile.semester ? `Semester ${state.profile.semester}` : ''].filter(Boolean).join(' • ') || 'Belum diisi')}
            </div>
            <div style="font-size:12px;color:var(--muted)">
              ${escapeHTML([state.profile.program, state.profile.university].filter(Boolean).join(' • '))}
            </div>
          </div>
          <button type="button" class="btn-icon" id="editProfileBtn" aria-label="Edit Profil">${icon('edit', 16)}</button>
        </div>
      </div>

      <div>
        <div class="section-head"><span class="section-label">${icon('sun', 14)} Tampilan</span></div>
        <div class="grid-3">
          ${[
            { id: 'system', label: 'Sistem', ic: 'monitor' },
            { id: 'light', label: 'Terang', ic: 'sun' },
            { id: 'dark', label: 'Gelap', ic: 'moon' }
          ]
            .map(
              (th) => `
            <button type="button" class="seg-btn ${state.settings.theme === th.id ? 'active' : ''}" data-set-theme="${th.id}" style="display:inline-flex;align-items:center;justify-content:center;gap:6px">
              ${icon(th.ic, 15)} ${th.label}
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <div>
        <div class="section-head"><span class="section-label">${icon('bell', 14)} Notifikasi & Umpan Balik</span></div>
        <div class="form-group">
          <label class="toggle-row">
            <span class="toggle-row-label">${icon('volume', 17)} Suara & Getar (Haptic)</span>
            <input type="checkbox" ${state.settings.sound ? 'checked' : ''} data-setting="sound" />
          </label>
          <label class="toggle-row">
            <span class="toggle-row-label">${icon('bell', 17)} Banner Pengingat H-1</span>
            <input type="checkbox" ${state.settings.reminderH1 ? 'checked' : ''} data-setting="reminderH1" />
          </label>
        </div>
      </div>

      <div>
        <div class="section-head">
          <span class="section-label">${icon('book', 14)} Mata Kuliah (${state.subjects.length})</span>
          <button type="button" class="link-btn" id="addSubjectBtn">+ Tambah</button>
        </div>
        <div class="card" style="padding:6px 14px">
          ${
            state.subjects.length
              ? state.subjects
                  .map((s) => {
                    const count = state.tasks.filter((t) => getSubjectByTask(t)?.id === s.id && t.status !== 'Selesai').length;
                    return `
                    <div class="subject-item">
                      <span class="subj-dot" style="width:10px;height:10px;background:${escapeHTML(s.color)}"></span>
                      <div style="flex:1;min-width:0">
                        <div style="font-size:13.5px;font-weight:700;color:var(--navy)">${escapeHTML(s.name)}</div>
                        <div style="font-size:11.5px;color:var(--muted)">
                          ${count} tugas aktif${s.lecturer ? ` • ${escapeHTML(s.lecturer)}` : ''}
                        </div>
                      </div>
                      <button type="button" class="subtask-action-btn" data-edit-subject="${escapeHTML(s.id)}" aria-label="Edit">${icon('edit', 15)}</button>
                      <button type="button" class="subtask-action-btn" data-delete-subject="${escapeHTML(s.id)}" aria-label="Hapus">${icon('trash', 15)}</button>
                    </div>
                  `;
                  })
                  .join('')
              : '<div style="padding:12px 0;font-size:12.5px;color:var(--muted)">Belum ada mata kuliah. Tekan + Tambah untuk mulai.</div>'
          }
        </div>
      </div>

      <div>
        <div class="section-head"><span class="section-label">${icon('flame', 14)} Riwayat Sesi Fokus</span></div>
        <div class="card">
          <div class="detail-row"><span>Total Sesi Selesai</span><strong>${focusStats.sessions} sesi</strong></div>
          <div class="detail-row"><span>Fokus Minggu Ini</span><strong>${escapeHTML(formatDurationMinutes(focusStats.weeklyMinutes))}</strong></div>
          <div class="detail-row"><span>Total Keseluruhan</span><strong>${escapeHTML(formatDurationMinutes(focusStats.totalMinutes))}</strong></div>
        </div>
      </div>

      ${renderCloudSyncCard()}

      <div>
        <div class="section-head"><span class="section-label">${icon('database', 14)} Data & Cadangan</span></div>
        <div class="form-group">
          <button type="button" class="btn-secondary" id="exportAllIcsBtn">
            ${icon('calendar', 16)} Ekspor Semua Deadline (.ics)
          </button>
          <div class="grid-2">
            <button type="button" class="btn-secondary" id="exportBtn">${icon('download', 16)} Ekspor JSON</button>
            <button type="button" class="btn-secondary" id="importTriggerBtn">${icon('upload', 16)} Impor JSON</button>
          </div>
          <input type="file" id="importFileInput" accept=".json,application/json" style="display:none" />
          <button type="button" class="btn-danger" id="resetDemoBtn">
            ${icon('rotateCcw', 16)} Reset ke Data Contoh
          </button>
        </div>
      </div>

      <div>
        <div class="section-head"><span class="section-label">${icon('info', 14)} Status Aplikasi</span></div>
        <div class="card">
          <div class="detail-row"><span>Aplikasi</span><strong>TUGANTARA PWA</strong></div>
          <div class="detail-row"><span>Mode Aplikasi</span><strong>${isStandalone ? 'Terpasang (Standalone)' : 'Browser Web'}</strong></div>
          <div class="detail-row"><span>Penyimpanan</span><strong>IndexedDB v2 (Lokal)</strong></div>
          <div class="detail-row">
            <span>Jaringan</span>
            <strong style="display:inline-flex;align-items:center;gap:5px;color:${isOnline ? 'var(--green)' : 'var(--orange)'}">
              ${icon(isOnline ? 'wifi' : 'wifiOff', 14)} ${isOnline ? 'Online' : 'Offline'}
            </strong>
          </div>
          <div class="detail-row">
            <span>Status Cloud</span>
            <strong id="statusCloudState" style="color:${syncMeta.color}">${escapeHTML(syncMeta.label)}</strong>
          </div>
          <div class="detail-row"><span>Antrean Cloud</span><strong id="syncPendingDetail">${pendingCount} tugas siap sinkron</strong></div>
          <div class="detail-row"><span>Versi</span><strong>v2.0.0</strong></div>
        </div>
      </div>
    </div>
  `;
}

// =========================================================
// RENDER UTAMA & EVENT BINDING
// =========================================================
export function renderApp(animate = true) {
  attachGlobalListeners();
  ensureOverlayRoots();

  const root = document.querySelector('#app');
  if (!root) return;

  if (!isInitialized) {
    root.innerHTML = `
      <div class="screen no-nav" style="justify-content:center;align-items:center;min-height:90vh">
        <div style="text-align:center;color:var(--muted);font-size:13px">Memuat TUGANTARA...</div>
      </div>
    `;
    hydrateFromDB();
    return;
  }

  const prevScroll = window.scrollY;

  const views = {
    beranda: renderBeranda,
    tugas: renderDaftarTugas,
    tambah: renderFormTugas,
    detail: renderDetailTugas,
    prioritas: renderPrioritas,
    pengaturan: renderPengaturan
  };

  const showMainNav = MAIN_TABS.includes(state.screen);

  root.innerHTML = `
    <div class="${animate ? 'screen-animate' : ''}">
      ${(views[state.screen] || renderBeranda)()}
    </div>
    ${renderMiniTimer()}
    ${showMainNav ? renderBottomNav() : ''}
  `;

  if (animate) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  } else {
    window.scrollTo({ top: prevScroll, behavior: 'auto' });
  }

  bindScreenEvents();
}

function attachGlobalListeners() {
  if (globalListenersAttached) return;
  globalListenersAttached = true;

  // Listener perubahan tema sistem
  if (darkMediaQuery?.addEventListener) {
    darkMediaQuery.addEventListener('change', () => {
      if (state.settings.theme === 'system') applyTheme('system');
    });
  }

  // Event install PWA
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (isInitialized && state.screen === 'pengaturan') renderApp(false);
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    showToast('TUGANTARA berhasil dipasang ke perangkat!');
  });

  // Status koneksi
  const onNetChange = () => {
    if (isInitialized && state.screen === 'pengaturan' && !isTypingInCloudAuth()) {
      renderApp(false);
    }
  };
  window.addEventListener('online', onNetChange);
  window.addEventListener('offline', onNetChange);

  // Sinkronkan timer & Wake Lock saat kembali dari aplikasi lain
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.timer.running) {
      requestWakeLock();
      const rem = getTimerDisplaySeconds();
      if (rem <= 0) completeTimerSession();
      else updateTimerDOMOnly();
    }
  });

  // Tombol Back Android / Browser
  window.addEventListener('popstate', (e) => {
    if (state.sheet) {
      const { modalRoot } = ensureOverlayRoots();
      state.sheet = null;
      modalRoot.innerHTML = '';
      return;
    }
    const target = e.state?.screen;
    if (target && target !== state.screen) {
      state.screen = target;
      state.selectedTaskId = e.state.selectedTaskId || null;
      state.editingTaskId = null;
      renderApp(true);
    } else if (state.screen !== 'beranda') {
      state.screen = 'beranda';
      state.editingTaskId = null;
      renderApp(true);
    }
  });
}

function hydrateFromDB() {
  if (hydratePromise) return hydratePromise;
  hydratePromise = initializeLocalDB()
    .then((data) => {
      state.tasks = data.tasks.sort(compareByDeadline);
      state.subjects = data.subjects;
      state.focusSessions = data.focusSessions.sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
      state.settings = data.settings;
      state.profile = data.profile;
      state.customTaskTypes = data.customTaskTypes;
      state.taskDraft = data.taskDraft;

      applyTheme(state.settings.theme);

      // Pulihkan timer aktif bila ada
      if (data.activeTimer) {
        state.timer = { ...state.timer, ...data.activeTimer };
        if (state.timer.running && state.timer.endTime) {
          if (state.timer.endTime <= Date.now()) {
            completeTimerSession();
          } else {
            state.timer.remainingSec = getTimerDisplaySeconds();
            requestWakeLock();
            startTimerInterval();
          }
        }
      }

      isInitialized = true;
      try {
        history.replaceState({ screen: 'beranda', selectedTaskId: null, modal: false }, '');
      } catch {}
      renderApp(false);
      hideSplash();
      setupCloudSync();
    })
    .catch((err) => {
      console.error('Gagal memuat IndexedDB:', err);
      state.subjects = createDefaultSubjects();
      state.tasks = [];
      applyTheme('system');
      isInitialized = true;
      renderApp(false);
      hideSplash();
      showToast('Penyimpanan lokal terbatas di mode ini');
    });
  return hydratePromise;
}

function bindTaskCardEvents(container = document) {
  container.querySelectorAll('[data-open-id]').forEach((el) => {
    el.addEventListener('click', () => {
      state.selectedTaskId = el.getAttribute('data-open-id');
      navigateTo('detail');
    });
  });

  container.querySelectorAll('[data-quick-toggle]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTaskDone(el.getAttribute('data-quick-toggle'));
    });
  });
}

function bindGroupedListEvents() {
  const container = document.getElementById('taskListContainer');
  if (!container) return;
  bindTaskCardEvents(container);

  container.querySelectorAll('[data-toggle-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const groupName = btn.getAttribute('data-toggle-group');
      const nextCollapsed = !state.collapsedGroups[groupName];
      state.collapsedGroups[groupName] = nextCollapsed;
      btn.classList.toggle('is-collapsed', nextCollapsed);
      const listEl = btn.nextElementSibling;
      if (listEl) listEl.style.display = nextCollapsed ? 'none' : 'flex';
    });
  });
}

function bindScreenEvents() {
  // Navigasi bawah & umum
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      navigateTo(el.getAttribute('data-nav'));
    });
  });

  document.querySelectorAll('[data-open-new-task]').forEach((el) => {
    el.addEventListener('click', () => {
      state.editingTaskId = null;
      navigateTo('tambah');
    });
  });

  // Mini Timer events
  document.querySelector('[data-open-timer-task]')?.addEventListener('click', (e) => {
    state.selectedTaskId = e.currentTarget.getAttribute('data-open-timer-task');
    navigateTo('detail');
  });
  document.getElementById('miniTimerToggleBtn')?.addEventListener('click', () => {
    if (state.timer.taskId) toggleTimerForTask(state.timer.taskId);
  });
  document.getElementById('miniTimerStopBtn')?.addEventListener('click', () => {
    clearTimerInterval();
    releaseWakeLock();
    state.timer = {
      taskId: null,
      mode: 'focus',
      durationMin: state.settings.focusMinutes || 25,
      totalSec: (state.settings.focusMinutes || 25) * 60,
      remainingSec: (state.settings.focusMinutes || 25) * 60,
      running: false,
      endTime: null
    };
    persistTimer();
    renderApp(false);
  });

  bindTaskCardEvents(document);

  // BERANDA
  document.getElementById('onboardStartBlank')?.addEventListener('click', () => {
    state.settings.onboardingDone = true;
    setMeta('settings', state.settings).catch(() => {});
    renderApp(false);
    openQuickAddSheet();
  });

  document.getElementById('onboardLoadDemo')?.addEventListener('click', loadSampleData);

  document.getElementById('quickAddTrigger')?.addEventListener('click', openQuickAddSheet);
  document.getElementById('quickAddHeaderBtn')?.addEventListener('click', openQuickAddSheet);

  document.querySelector('[data-go-urgent]')?.addEventListener('click', () => {
    navigateTo('prioritas');
  });

  document.querySelectorAll('[data-agenda-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const iso = btn.getAttribute('data-agenda-date');
      state.selectedAgendaDate = state.selectedAgendaDate === iso ? null : iso;
      document.querySelectorAll('[data-agenda-date]').forEach((b) => {
        b.classList.toggle('is-selected', b.getAttribute('data-agenda-date') === state.selectedAgendaDate);
      });
      const holder = document.getElementById('berandaAgendaList');
      if (holder) {
        holder.innerHTML = renderAgendaTaskListHTML();
        bindTaskCardEvents(holder);
        holder.querySelector('#clearAgendaBtn')?.addEventListener('click', () => {
          state.selectedAgendaDate = null;
          document.querySelectorAll('[data-agenda-date]').forEach((b) => b.classList.remove('is-selected'));
          holder.innerHTML = '';
        });
      }
    });
  });

  document.getElementById('clearAgendaBtn')?.addEventListener('click', () => {
    state.selectedAgendaDate = null;
    renderApp(false);
  });

  // DAFTAR TUGAS (Partial search tanpa kehilangan fokus!)
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      const listContainer = document.getElementById('taskListContainer');
      if (listContainer) {
        listContainer.innerHTML = renderGroupedTaskListHTML();
        bindGroupedListEvents();
      }
    });
  }

  document.getElementById('sortSelect')?.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    const listContainer = document.getElementById('taskListContainer');
    if (listContainer) {
      listContainer.innerHTML = renderGroupedTaskListHTML();
      bindGroupedListEvents();
    }
  });

  document.querySelectorAll('[data-filter-status]').forEach((el) => {
    el.addEventListener('click', () => {
      state.filterStatus = el.getAttribute('data-filter-status');
      renderApp(false);
    });
  });

  document.querySelectorAll('[data-filter-subject]').forEach((el) => {
    el.addEventListener('click', () => {
      state.filterSubjectId = el.getAttribute('data-filter-subject');
      renderApp(false);
    });
  });

  bindGroupedListEvents();

  // FORM TAMBAH / EDIT
  document.getElementById('formBackBtn')?.addEventListener('click', goBack);

  const form = document.getElementById('taskForm');
  if (form) {
    const isEditing = Boolean(state.editingTaskId);

    const saveDraftDebounced = () => {
      if (isEditing) return;
      clearTimeout(draftSaveTimeout);
      draftSaveTimeout = setTimeout(() => {
        const fd = new FormData(form);
        state.taskDraft = {
          title: String(fd.get('title') || ''),
          subjectId: String(fd.get('subjectId') || ''),
          taskType: String(fd.get('taskType') || ''),
          deadlineDate: String(fd.get('deadlineDate') || ''),
          deadlineTime: String(fd.get('deadlineTime') || ''),
          difficulty: String(fd.get('difficulty') || 'Sedang'),
          status: String(fd.get('status') || 'Belum Mulai'),
          submissionLink: String(fd.get('submissionLink') || ''),
          description: String(fd.get('description') || ''),
          subtaskText: String(fd.get('subtaskText') || '')
        };
        setMeta('task_draft', state.taskDraft).catch(() => {});
      }, 300);
    };

    form.addEventListener('input', saveDraftDebounced);
    form.addEventListener('change', saveDraftDebounced);

    // Segmented Difficulty & Status (TANPA re-render!)
    form.querySelectorAll('[data-pick-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-pick-diff');
        document.getElementById('hiddenDifficulty').value = val;
        form.querySelectorAll('[data-pick-diff]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        saveDraftDebounced();
      });
    });

    form.querySelectorAll('[data-pick-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-pick-status');
        document.getElementById('hiddenStatus').value = val;
        form.querySelectorAll('[data-pick-status]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        saveDraftDebounced();
      });
    });

    // Pilihan Jenis Tugas Kustom
    const typeSelect = document.getElementById('formTypeSelect');
    const customWrap = document.getElementById('customTypeWrap');
    const customInput = document.getElementById('customTypeInput');
    typeSelect?.addEventListener('change', () => {
      const show = typeSelect.value === '__custom__';
      if (customWrap) customWrap.style.display = show ? 'block' : 'none';
      if (show) customInput?.focus();
    });

    // Tambah mata kuliah langsung dari dalam form tanpa kehilangan ketikan
    document.getElementById('inlineAddSubjectBtn')?.addEventListener('click', () => {
      openSubjectSheet(null, (newSubj) => {
        const sel = document.getElementById('formSubjectSelect');
        if (sel) {
          const opt = document.createElement('option');
          opt.value = newSubj.id;
          opt.textContent = newSubj.name;
          sel.appendChild(opt);
          sel.value = newSubj.id;
          saveDraftDebounced();
        }
      });
    });

    document.getElementById('discardDraftBtn')?.addEventListener('click', () => {
      state.taskDraft = null;
      deleteMeta('task_draft').catch(() => {});
      renderApp(false);
      showToast('Draf dihapus');
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const titleInput = document.getElementById('formTitleInput');
      const titleErr = document.getElementById('formTitleErr');
      const linkInput = document.getElementById('formLinkInput');
      const linkErr = document.getElementById('formLinkErr');

      const titleVal = String(fd.get('title') || '').trim();
      const rawLink = String(fd.get('submissionLink') || '').trim();
      const cleanedLink = rawLink ? safeURL(rawLink) : '';

      let hasError = false;
      if (!titleVal) {
        titleInput?.classList.add('is-invalid');
        if (titleErr) {
          titleErr.textContent = 'Judul tugas wajib diisi.';
          titleErr.style.display = 'block';
        }
        hasError = true;
      } else {
        titleInput?.classList.remove('is-invalid');
        if (titleErr) titleErr.style.display = 'none';
      }

      if (rawLink && !cleanedLink) {
        linkInput?.classList.add('is-invalid');
        if (linkErr) {
          linkErr.textContent = 'Format URL tidak valid (gunakan https://...).';
          linkErr.style.display = 'block';
        }
        hasError = true;
      } else {
        linkInput?.classList.remove('is-invalid');
        if (linkErr) linkErr.style.display = 'none';
      }

      if (hasError) {
        titleInput?.focus();
        return;
      }

      // Resolusi mata kuliah
      const rawSubjectId = String(fd.get('subjectId') || '');
      let subjectId = null;
      let subjectName = 'Mata Kuliah Umum';
      if (rawSubjectId.startsWith('__legacy__:')) {
        subjectName = rawSubjectId.slice('__legacy__:'.length);
      } else {
        const subj = state.subjects.find((s) => s.id === rawSubjectId);
        if (subj) {
          subjectId = subj.id;
          subjectName = subj.name;
        }
      }

      // Resolusi jenis tugas (mendukung custom)
      let taskType = String(fd.get('taskType') || 'Praktikum');
      if (taskType === '__custom__') {
        const customVal = customInput?.value.trim() || 'Lainnya';
        taskType = customVal;
        if (!getAllTaskTypes().some((t) => t.toLowerCase() === customVal.toLowerCase())) {
          state.customTaskTypes.push(customVal);
          setMeta('customTaskTypes', state.customTaskTypes).catch(() => {});
        }
      }

      const deadlineDate = String(fd.get('deadlineDate') || getTodayISO());
      const deadlineTime = String(fd.get('deadlineTime') || '23:59');
      const difficulty = String(fd.get('difficulty') || 'Sedang');
      const status = String(fd.get('status') || 'Belum Mulai');
      const description = String(fd.get('description') || '').trim();
      const firstSub = String(fd.get('subtaskText') || '').trim();
      const isPast = parseDeadline(deadlineDate, deadlineTime) < new Date() && status !== 'Selesai';

      clearTimeout(draftSaveTimeout);
      triggerFeedback('tap');

      if (isEditing) {
        const existing = getTaskById(state.editingTaskId);
        if (!existing) return;
        const updated = markUpdated(existing, {
          title: titleVal,
          subjectId,
          subject: subjectName,
          taskType,
          deadlineDate,
          deadlineTime,
          difficulty,
          status,
          submissionLink: cleanedLink,
          description
        });
        state.tasks = state.tasks.map((t) => (t.id === updated.id ? updated : t));
        putTask(updated).catch(console.error);
        state.editingTaskId = null;
        goBack();
        showToast(isPast ? 'Disimpan (tenggat sudah lewat)' : 'Perubahan tugas disimpan');
      } else {
        const newTask = normalizeTask({
          title: titleVal,
          subjectId,
          subject: subjectName,
          taskType,
          deadlineDate,
          deadlineTime,
          difficulty,
          status,
          submissionLink: cleanedLink,
          description,
          subtasks: firstSub ? [{ id: generateUUID(), text: firstSub, done: false }] : [],
          sync_status: 'pending'
        });
        state.tasks.unshift(newTask);
        state.taskDraft = null;
        state.settings.onboardingDone = true;
        deleteMeta('task_draft').catch(() => {});
        setMeta('settings', state.settings).catch(() => {});
        putTask(newTask).catch(console.error);
        goBack();
        showToast(isPast ? 'Ditambahkan (status: Terlambat)' : 'Tugas baru ditambahkan');
      }
    });
  }

  // DETAIL TUGAS
  document.getElementById('detailBackBtn')?.addEventListener('click', goBack);

  document.querySelectorAll('[data-edit-id]').forEach((el) => {
    el.addEventListener('click', () => {
      state.editingTaskId = el.getAttribute('data-edit-id');
      navigateTo('tambah');
    });
  });

  document.querySelectorAll('[data-duplicate-id]').forEach((el) => {
    el.addEventListener('click', () => {
      duplicateTask(el.getAttribute('data-duplicate-id'));
    });
  });

  document.querySelectorAll('[data-set-status]').forEach((el) => {
    el.addEventListener('click', () => {
      if (state.selectedTaskId) {
        setTaskStatus(state.selectedTaskId, el.getAttribute('data-set-status'));
      }
    });
  });

  document.querySelectorAll('[data-timer-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [mode, minStr] = btn.getAttribute('data-timer-preset').split(':');
      if (state.selectedTaskId) {
        setTimerPreset(state.selectedTaskId, mode, Number(minStr));
      }
    });
  });

  document.getElementById('toggleTimerBtn')?.addEventListener('click', () => {
    if (state.selectedTaskId) toggleTimerForTask(state.selectedTaskId);
  });

  document.getElementById('resetTimerBtn')?.addEventListener('click', () => {
    if (state.selectedTaskId) resetTimer(state.selectedTaskId);
  });

  document.getElementById('exportIcsBtn')?.addEventListener('click', () => {
    const task = getTaskById(state.selectedTaskId);
    if (task) {
      triggerFeedback('tap');
      downloadTaskICS(task);
      showToast('File kalender (.ics) diunduh');
    }
  });

  document.getElementById('shareTaskBtn')?.addEventListener('click', () => {
    const task = getTaskById(state.selectedTaskId);
    if (task) {
      triggerFeedback('tap');
      shareTaskNative(task);
    }
  });

  document.querySelectorAll('[data-subtask-id]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const task = getTaskById(state.selectedTaskId);
      const subId = chk.getAttribute('data-subtask-id');
      if (!task) return;
      triggerFeedback('tap');

      const subtasks = task.subtasks.map((st) => (st.id === subId ? { ...st, done: chk.checked } : st));
      const nextStatus = task.status === 'Belum Mulai' && chk.checked ? 'Dikerjakan' : task.status;
      const updated = markUpdated(task, { subtasks, status: nextStatus });

      state.tasks = state.tasks.map((t) => (t.id === updated.id ? updated : t));
      putTask(updated).catch(console.error);
      renderApp(false);
    });
  });

  document.querySelectorAll('[data-edit-subtask]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.selectedTaskId) {
        openEditSubtaskSheet(state.selectedTaskId, btn.getAttribute('data-edit-subtask'));
      }
    });
  });

  const addSubBtn = document.getElementById('addSubtaskBtn');
  const newSubInput = document.getElementById('newSubtaskInput');
  if (addSubBtn && newSubInput) {
    const handleAddSub = () => {
      const val = newSubInput.value.trim();
      if (!val) return;
      const task = getTaskById(state.selectedTaskId);
      if (!task) return;
      triggerFeedback('tap');
      const updated = markUpdated(task, {
        subtasks: [...(task.subtasks || []), { id: generateUUID(), text: val, done: false }]
      });
      state.tasks = state.tasks.map((t) => (t.id === updated.id ? updated : t));
      putTask(updated).catch(console.error);
      renderApp(false);
      document.getElementById('newSubtaskInput')?.focus();
    };
    addSubBtn.addEventListener('click', handleAddSub);
    newSubInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddSub();
      }
    });
  }

  document.querySelectorAll('[data-delete-id]').forEach((el) => {
    el.addEventListener('click', () => {
      deleteTaskWithUndo(el.getAttribute('data-delete-id'));
    });
  });

  // PRIORITAS
  document.querySelectorAll('[data-start-focus-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-start-focus-id');
      state.selectedTaskId = id;
      navigateTo('detail');
      if (!state.timer.running || state.timer.taskId !== id) {
        toggleTimerForTask(id);
      }
    });
  });

  // PENGATURAN
  document.getElementById('installPwaBtn')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') deferredInstallPrompt = null;
    renderApp(false);
  });

  document.getElementById('editProfileBtn')?.addEventListener('click', openProfileSheet);

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.getAttribute('data-set-theme');
      state.settings.theme = theme;
      applyTheme(theme);
      setMeta('settings', state.settings).catch(console.error);
      triggerFeedback('tap');
      renderApp(false);
    });
  });

  document.querySelectorAll('[data-setting]').forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.getAttribute('data-setting');
      state.settings[key] = el.checked;
      setMeta('settings', state.settings).catch(console.error);
      if (el.checked) triggerFeedback('tap');
      showToast('Pengaturan disimpan');
    });
  });

  document.getElementById('addSubjectBtn')?.addEventListener('click', () => openSubjectSheet());

  document.querySelectorAll('[data-edit-subject]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = state.subjects.find((x) => x.id === btn.getAttribute('data-edit-subject'));
      if (s) openSubjectSheet(s);
    });
  });

  document.querySelectorAll('[data-delete-subject]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = state.subjects.find((x) => x.id === btn.getAttribute('data-delete-subject'));
      if (!s) return;
      const usedCount = state.tasks.filter((t) => getSubjectByTask(t)?.id === s.id).length;
      const msg = usedCount
        ? `Mata kuliah "${s.name}" dipakai oleh ${usedCount} tugas. Tugas tidak akan ikut terhapus, namun tidak lagi terhubung ke daftar warna mata kuliah ini.`
        : `Hapus mata kuliah "${s.name}" dari daftar?`;

      openConfirmSheet({
        title: 'Hapus Mata Kuliah?',
        message: msg,
        confirmText: 'Hapus',
        danger: true,
        onConfirm: async () => {
          const tombstoned = markUpdated(s, { is_deleted: true });
          state.subjects = state.subjects.filter((x) => x.id !== s.id);
          await putSubject(tombstoned);
          if (state.filterSubjectId === s.id) state.filterSubjectId = 'Semua';
          renderApp(false);
          showToast('Mata kuliah dihapus');
        }
      });
    });
  });

  document.getElementById('exportAllIcsBtn')?.addEventListener('click', () => {
    const ok = downloadAllTasksICS(state.tasks);
    if (ok) {
      triggerFeedback('tap');
      showToast('Semua deadline aktif diekspor ke .ics');
    } else {
      showToast('Tidak ada tugas aktif untuk diekspor');
    }
  });

  document.getElementById('exportBtn')?.addEventListener('click', () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      settings: state.settings,
      customTaskTypes: state.customTaskTypes,
      subjects: state.subjects,
      tasks: state.tasks,
      focusSessions: state.focusSessions
    };
    downloadFile(JSON.stringify(payload, null, 2), `backup-tugantara-${getTodayISO()}.json`, 'application/json');
    showToast('Backup JSON lengkap diunduh');
  });

  const importTrigger = document.getElementById('importTriggerBtn');
  const importInput = document.getElementById('importFileInput');
  if (importTrigger && importInput) {
    importTrigger.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          const nowIso = new Date().toISOString();

          // Dukungan format backup v2 (objek) maupun v1 lama (array tugas)
          if (Array.isArray(parsed)) {
            const tasks = parsed.map((item) =>
              normalizeTask({ ...item, is_deleted: false, updated_at: nowIso, sync_status: 'pending' })
            );
            await putTasksBulk(tasks);
            state.tasks = (await getAllTasks({ includeDeleted: false })).sort(compareByDeadline);
            showToast(`Berhasil mengimpor ${tasks.length} tugas`);
            renderApp(false);
            return;
          }

          if (parsed && Array.isArray(parsed.tasks)) {
            if (Array.isArray(parsed.subjects) && parsed.subjects.length) {
              const subjs = parsed.subjects.map((s, i) =>
                normalizeSubject({ ...s, is_deleted: false, updated_at: nowIso, sync_status: 'pending' }, i)
              );
              await putSubjectsBulk(subjs);
              state.subjects = await getAllSubjects({ includeDeleted: false });
            }

            const tasks = parsed.tasks.map((item) =>
              normalizeTask({ ...item, is_deleted: false, updated_at: nowIso, sync_status: 'pending' })
            );
            await putTasksBulk(tasks);
            state.tasks = (await getAllTasks({ includeDeleted: false })).sort(compareByDeadline);

            if (Array.isArray(parsed.focusSessions) && parsed.focusSessions.length) {
              const sessions = parsed.focusSessions.map((fs) =>
                normalizeFocusSession({ ...fs, sync_status: 'pending' })
              );
              await putFocusSessionsBulk(sessions);
              state.focusSessions = (await getAllFocusSessions()).sort(
                (a, b) => new Date(b.completedAt) - new Date(a.completedAt)
              );
            }

            if (parsed.profile) {
              state.profile = { ...DEFAULT_PROFILE, ...parsed.profile };
              await setMeta('profile', state.profile);
            }
            if (parsed.settings) {
              state.settings = { ...DEFAULT_SETTINGS, ...parsed.settings, onboardingDone: true };
              await setMeta('settings', state.settings);
              applyTheme(state.settings.theme);
            }
            if (Array.isArray(parsed.customTaskTypes)) {
              state.customTaskTypes = parsed.customTaskTypes;
              await setMeta('customTaskTypes', state.customTaskTypes);
            }

            renderApp(false);
            showToast(`Backup dipulihkan (${tasks.length} tugas)`);
            return;
          }

          showToast('Format file backup tidak valid');
        } catch {
          showToast('Gagal membaca file JSON');
        }
      };
      reader.readAsText(file);
    });
  }

  document.getElementById('resetDemoBtn')?.addEventListener('click', () => {
    openConfirmSheet({
      title: 'Reset ke Data Contoh?',
      message: 'Semua tugas aktif saat ini akan ditandai terhapus dan diganti dengan daftar contoh tugas kuliah baru.',
      confirmText: 'Reset Data',
      danger: true,
      onConfirm: async () => {
        const tombstones = state.tasks.map((t) => markUpdated(t, { is_deleted: true }));
        if (tombstones.length) await putTasksBulk(tombstones);
        await loadSampleData();
      }
    });
  });

  bindCloudSyncEvents();
}