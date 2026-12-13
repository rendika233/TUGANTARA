const STORAGE_KEY = 'tugantara_tasks_v2';
const SETTINGS_KEY = 'tugantara_settings_v2';

// Minta browser menjaga penyimpanan lokal tetap persisten
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}

// Tangkap event instalasi PWA bawaan browser
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (state && state.screen === 'pengaturan') {
    renderApp(false);
  }
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  showToast('TUGANTARA berhasil dipasang ke perangkat!');
});

// Fitur Native: Haptic Vibration & Web Audio Chime (tanpa file MP3 eksternal)
function triggerFeedback(type = 'tap') {
  if (!state.settings.sound) return;

  if (navigator.vibrate) {
    if (type === 'complete') navigator.vibrate([40, 60, 80]);
    else if (type === 'alarm') navigator.vibrate([200, 100, 200, 100, 300]);
    else navigator.vibrate(25);
  }

  if (type === 'alarm' || type === 'complete') {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(type === 'alarm' ? 880 : 660, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (type === 'alarm' ? 0.8 : 0.25));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (type === 'alarm' ? 0.8 : 0.25));
    } catch {
      // Abaikan jika browser membatasi autoplay audio
    }
  }
}

// Fitur Native: Screen Wake Lock agar layar HP tidak mati saat Sesi Fokus berjalan
let wakeLockSentinel = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    }
  } catch {
    // Abaikan jika perangkat tidak mendukung
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
}

// Sanitasi karakter HTML agar input simbol (<, >, &, ") tidak merusak layout
function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Format tanggal hari ini secara dinamis
function getFormattedToday() {
  const now = new Date();
  const weekday = new Intl.DateTimeFormat('id-ID', { weekday: 'short' }).format(now);
  const datePart = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(now);
  return `${weekday}, ${datePart}`;
}

function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().split('T')[0];
}

const defaultTasks = [
  {
    id: 1,
    title: 'Wireframe Aplikasi Kampus',
    subject: 'Interaksi Manusia & Komputer',
    taskType: 'Proyek UI/UX',
    deadlineDate: '2026-12-15',
    deadlineTime: '23:59',
    difficulty: 'Sedang',
    status: 'Aktif',
    description: 'Selesaikan prototype flow login, beranda, dan modul pendaftaran mata kuliah pada Figma.',
    subtasks: [
      { text: 'Buat 6 frame utama di Figma', done: true },
      { text: 'Hubungkan alur Prototype', done: false }
    ]
  },
  {
    id: 2,
    title: 'Latihan Integral Lipat Tiga',
    subject: 'Kalkulus II',
    taskType: 'Latihan Soal',
    deadlineDate: '2026-12-16',
    deadlineTime: '23:59',
    difficulty: 'Sulit',
    status: 'Aktif',
    description: 'Kerjakan soal nomor 4 sampai 12 pada buku teks halaman 142 secara rapi.',
    subtasks: [
      { text: 'Kerjakan nomor 4 - 8', done: true },
      { text: 'Kerjakan nomor 9 - 12 & scan PDF', done: false }
    ]
  },
  {
    id: 3,
    title: 'Laporan Praktikum Basis Data',
    subject: 'Basis Data',
    taskType: 'Praktikum',
    deadlineDate: '2026-12-20',
    deadlineTime: '23:59',
    difficulty: 'Sedang',
    status: 'Aktif',
    description: 'Penyusunan laporan optimasi kueri basis data relasional, ERD, dan normalisasi 1NF-3NF.',
    subtasks: [
      { text: 'Normalisasi tabel 1NF - 3NF', done: true },
      { text: 'Ekspor laporan PDF', done: false }
    ]
  },
  {
    id: 4,
    title: 'Review Paper AI Ethics',
    subject: 'Kecerdasan Buatan',
    taskType: 'Laporan',
    deadlineDate: '2026-12-10',
    deadlineTime: '20:00',
    difficulty: 'Mudah',
    status: 'Selesai',
    description: 'Ringkasan dan analisis kritis jurnal etika kecerdasan buatan.',
    subtasks: [{ text: 'Unggah ringkasan ke portal', done: true }]
  }
];

let state = {
  screen: 'beranda',
  tasks: JSON.parse(localStorage.getItem(STORAGE_KEY)) || defaultTasks,
  settings: JSON.parse(localStorage.getItem(SETTINGS_KEY)) || { sound: true, reminderH1: true },
  selectedTaskId: null,
  editingTaskId: null,
  searchQuery: '',
  filterStatus: 'Semua',
  sortBy: 'deadline',
  selectedDifficulty: 'Sedang',
  toast: null,
  lastDeleted: null,
  timerSeconds: 25 * 60,
  timerRunning: false
};

let timerInterval = null;
let toastTimeout = null;

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  state.timerRunning = false;
  releaseWakeLock();
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
}

function showToast(message, withUndo = false) {
  clearTimeout(toastTimeout);
  state.toast = { message, withUndo };
  renderApp(false);
  toastTimeout = setTimeout(() => {
    state.toast = null;
    renderApp(false);
  }, 3500);
}

function getUrgencyInfo(task) {
  if (task.status === 'Selesai') {
    return { key: 'Selesai', label: 'Selesai', badge: 'badge-done', color: 'var(--green)', countdown: 'Selesai' };
  }
  const now = new Date();
  const target = new Date(`${task.deadlineDate}T${task.deadlineTime || '23:59'}`);
  const diffMs = target - now;
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffMs < 0) {
    return { key: 'Terlambat', label: 'Terlambat', badge: 'badge-overdue', color: 'var(--red)', countdown: 'Lewat tenggat' };
  }
  if (diffDays <= 2) {
    const label = diffDays <= 1 ? 'Besok' : `Sisa ${diffDays} hari`;
    return { key: 'Tinggi', label, badge: 'badge-urgent', color: 'var(--orange)', countdown: label };
  }
  return {
    key: 'Sedang',
    label: `Sisa ${diffDays} hari`,
    badge: 'badge-active',
    color: 'var(--blue)',
    countdown: `Sisa ${diffDays} hari`
  };
}

function formatTimer(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function downloadTaskICS(task) {
  const cleanDate = task.deadlineDate.replace(/-/g, '');
  const cleanTime = (task.deadlineTime || '23:59').replace(/:/g, '') + '00';
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const dtStart = `${cleanDate}T${cleanTime}`;

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TUGANTARA//Student Task PWA//ID',
    'BEGIN:VEVENT',
    `UID:tugantara-${task.id}@rendika233`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtStart}`,
    `SUMMARY:[Deadline] ${task.title} (${task.subject})`,
    `DESCRIPTION:Jenis: ${task.taskType || 'Tugas'} | Kesulitan: ${task.difficulty}\\n${task.description}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:Pengingat H-1: ${task.title}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `deadline-${task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

// Fitur Native: Web Share API untuk membagikan ringkasan tugas
async function shareTaskNative(task) {
  const shareText = [
    `*TUGAS KULIAH - TUGANTARA*`,
    `Judul: ${task.title}`,
    `Mata Kuliah: ${task.subject} (${task.taskType || 'Tugas'})`,
    `Deadline: ${task.deadlineDate} pukul ${task.deadlineTime} WIB`,
    `Kesulitan: ${task.difficulty}`,
    `Catatan: ${task.description}`
  ].join('\n');

  if (navigator.share) {
    try {
      await navigator.share({
        title: `Tugas: ${task.title}`,
        text: shareText
      });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(shareText);
    showToast('Ringkasan tugas disalin ke clipboard');
  } catch {
    showToast('Perangkat tidak mendukung fitur berbagi');
  }
}

function renderTaskCard(task) {
  const info = getUrgencyInfo(task);
  return `
    <button class="task-card ${task.status === 'Selesai' ? 'is-done' : ''}" data-open-id="${task.id}">
      <span class="task-accent" style="background:${info.color}"></span>
      <div class="task-info">
        <div class="task-title">${escapeHTML(task.title)}</div>
        <div class="task-meta">${escapeHTML(task.subject)} • ${escapeHTML(task.taskType || 'Tugas')} • ${escapeHTML(task.deadlineDate)}</div>
      </div>
      <span class="badge ${info.badge}">${escapeHTML(info.label)}</span>
    </button>
  `;
}

function renderBottomNav() {
  const tabs = [
    { id: 'beranda', label: 'Beranda', icon: '⌂' },
    { id: 'tugas', label: 'Tugas', icon: '☑' },
    { id: 'prioritas', label: 'Prioritas', icon: '⚑' },
    { id: 'pengaturan', label: 'Pengaturan', icon: '⚙' }
  ];

  return `
    <nav class="bottom-nav">
      ${tabs
        .map(
          (t) => `
        <button class="nav-item ${state.screen === t.id ? 'active' : ''}" data-nav="${t.id}">
          <span style="font-size:17px">${t.icon}</span>
          <span>${t.label}</span>
        </button>
      `
        )
        .join('')}
    </nav>
  `;
}

function renderBeranda() {
  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.status === 'Selesai').length;
  const remaining = total - done;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  const urgent = state.tasks
    .filter((t) => t.status !== 'Selesai')
    .sort((a, b) => new Date(a.deadlineDate) - new Date(b.deadlineDate))
    .slice(0, 4);

  return `
    <div class="screen">
      <header>
        <p class="header-date">${escapeHTML(getFormattedToday())}</p>
        <h1 class="header-title">Halo, Rendika Afriano!</h1>
        <p class="header-sub">Mari atur tugasmu hari ini.</p>
      </header>

      <div class="card">
        <div class="progress-top">
          <strong>Progres Minggu Ini</strong>
          <span>${done}/${total} selesai • ${percent}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${percent}%"></div>
        </div>
        <div class="stat-row">
          <div><span>Total</span><strong>${total}</strong></div>
          <div><span>Selesai</span><strong style="color:var(--green)">${done}</strong></div>
          <div><span>Sisa</span><strong style="color:var(--orange)">${remaining}</strong></div>
        </div>
      </div>

      <div>
        <div class="section-head">
          <span class="section-label">Tugas Mendesak</span>
          <button class="link-btn" data-nav="tugas">Lihat Semua →</button>
        </div>
        <div class="task-list">
          ${
            urgent.length
              ? urgent.map(renderTaskCard).join('')
              : '<div class="card" style="text-align:center;font-size:13px;color:var(--muted)">Semua tugas sudah selesai!</div>'
          }
        </div>
      </div>
    </div>
    <button class="fab" data-nav="tambah" title="Tambah Tugas">+</button>
  `;
}

function renderDaftarTugas() {
  const counts = {
    Semua: state.tasks.length,
    Aktif: state.tasks.filter((t) => t.status === 'Aktif').length,
    Selesai: state.tasks.filter((t) => t.status === 'Selesai').length
  };

  const diffWeight = { Sulit: 3, Sedang: 2, Mudah: 1 };

  const filtered = state.tasks
    .filter((t) => {
      const matchStatus = state.filterStatus === 'Semua' || t.status === state.filterStatus;
      const q = state.searchQuery.toLowerCase();
      const matchQuery =
        t.title.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        (t.taskType || '').toLowerCase().includes(q);
      return matchStatus && matchQuery;
    })
    .sort((a, b) => {
      if (state.sortBy === 'difficulty') return diffWeight[b.difficulty] - diffWeight[a.difficulty];
      return new Date(a.deadlineDate) - new Date(b.deadlineDate);
    });

  return `
    <div class="screen">
      <h1 class="header-title">Daftar Tugas</h1>

      <div class="controls-bar">
        <input id="searchInput" class="input-field" type="text" placeholder="Cari tugas, matkul, atau jenis..." value="${escapeHTML(state.searchQuery)}" />
        <select id="sortSelect" class="select-field" style="width:auto;min-width:130px">
          <option value="deadline" ${state.sortBy === 'deadline' ? 'selected' : ''}>Terdekat</option>
          <option value="difficulty" ${state.sortBy === 'difficulty' ? 'selected' : ''}>Tersulit</option>
        </select>
      </div>

      <div class="filter-row">
        ${['Semua', 'Aktif', 'Selesai']
          .map(
            (f) => `
          <button class="pill ${state.filterStatus === f ? 'active' : ''}" data-filter="${f}">
            ${f} (${counts[f]})
          </button>
        `
          )
          .join('')}
      </div>

      <div class="task-list">
        ${
          filtered.length
            ? filtered.map(renderTaskCard).join('')
            : '<div class="card" style="text-align:center;font-size:13px;color:var(--muted)">Tidak ada tugas yang cocok.</div>'
        }
      </div>
    </div>
    <button class="fab" data-nav="tambah" title="Tambah Tugas">+</button>
  `;
}

function renderFormTugas() {
  const editing = state.editingTaskId ? state.tasks.find((t) => t.id === state.editingTaskId) : null;
  const subjects = ['Basis Data', 'Interaksi Manusia & Komputer', 'Kalkulus II', 'Pemrograman Web', 'Kecerdasan Buatan'];
  const types = ['Praktikum', 'Laporan', 'Proyek UI/UX', 'Latihan Soal', 'Presentasi'];

  return `
    <div class="screen">
      <div class="top-bar">
        <div class="top-bar-left">
          <button class="btn-icon" data-nav="${editing ? 'detail' : 'beranda'}">←</button>
          <h1 class="header-title" style="font-size:19px">${editing ? 'Edit Tugas' : 'Tambah Tugas'}</h1>
        </div>
      </div>

      <form id="taskForm" class="form-group" style="gap:16px">
        <div class="form-group">
          <div class="section-label">1. Informasi Tugas</div>
          <input name="title" class="input-field" type="text" placeholder="Judul Tugas" value="${editing ? escapeHTML(editing.title) : ''}" required />
          <div class="grid-2">
            <select name="subject" class="select-field">
              ${subjects
                .map(
                  (s) => `<option value="${s}" ${editing && editing.subject === s ? 'selected' : ''}>${s}</option>`
                )
                .join('')}
            </select>
            <select name="taskType" class="select-field">
              ${types
                .map(
                  (tp) => `<option value="${tp}" ${editing && editing.taskType === tp ? 'selected' : ''}>${tp}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="form-group">
          <div class="section-label">2. Deadline</div>
          <div class="grid-2">
            <input name="deadlineDate" class="input-field" type="date" value="${editing ? escapeHTML(editing.deadlineDate) : getTodayISO()}" required />
            <input name="deadlineTime" class="input-field" type="time" value="${editing ? escapeHTML(editing.deadlineTime) : '23:59'}" required />
          </div>
        </div>

        <div class="form-group">
          <div class="section-label">3. Detail Pengerjaan</div>
          <div class="grid-3">
            ${['Mudah', 'Sedang', 'Sulit']
              .map(
                (lvl) => `
              <button type="button" class="diff-btn ${state.selectedDifficulty === lvl ? 'active' : ''}" data-diff="${lvl}">
                ${lvl}
              </button>
            `
              )
              .join('')}
          </div>
          <textarea name="description" class="textarea-field" rows="3" placeholder="Catatan singkat pengerjaan...">${editing ? escapeHTML(editing.description) : ''}</textarea>
          <input name="subtaskText" class="input-field" type="text" placeholder="Langkah awal / checklist (opsional)" />
        </div>

        <button type="submit" class="btn-primary">${editing ? 'Simpan Perubahan' : 'Simpan Tugas'}</button>
      </form>
    </div>
  `;
}

function renderDetailTugas() {
  const task = state.tasks.find((t) => t.id === state.selectedTaskId);
  if (!task) return renderBeranda();
  const info = getUrgencyInfo(task);

  return `
    <div class="screen">
      <div class="top-bar">
        <div class="top-bar-left">
          <button class="btn-icon" data-nav="beranda">←</button>
          <h1 class="header-title" style="font-size:19px">Detail Tugas</h1>
        </div>
        <button class="btn-icon" data-edit-id="${task.id}" title="Edit Tugas">✎</button>
      </div>

      <div>
        <span class="badge ${info.badge}">${escapeHTML(info.countdown)}</span>
        <h2 class="header-title" style="margin-top:8px">${escapeHTML(task.title)}</h2>
        <p class="header-sub">${escapeHTML(task.subject)} • ${escapeHTML(task.taskType || 'Tugas')}</p>
      </div>

      <div class="timer-box">
        <div>
          <div style="font-size:11px;color:var(--blue);font-weight:600">
            SESI FOKUS BELAJAR ${state.timerRunning ? '• LAYAR AKTIF' : ''}
          </div>
          <div class="timer-time" id="timerDisplay">${formatTimer(state.timerSeconds)}</div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="pill active" id="toggleTimerBtn">${state.timerRunning ? 'Jeda' : 'Mulai'}</button>
          <button class="pill" id="resetTimerBtn">Reset</button>
        </div>
      </div>

      <div class="card">
        <div class="detail-row"><span>Tenggat Waktu</span><strong>${escapeHTML(task.deadlineDate)} • ${escapeHTML(task.deadlineTime)} WIB</strong></div>
        <div class="detail-row"><span>Jenis Tugas</span><strong>${escapeHTML(task.taskType || 'Tugas')}</strong></div>
        <div class="detail-row"><span>Tingkat Kesulitan</span><strong>${escapeHTML(task.difficulty)}</strong></div>
        <div class="detail-row"><span>Status</span><strong>${escapeHTML(task.status)}</strong></div>
      </div>

      <div class="grid-2">
        <button type="button" class="btn-secondary" id="exportIcsBtn">Kalender (.ics)</button>
        <button type="button" class="btn-secondary" id="shareTaskBtn">Bagikan Tugas</button>
      </div>

      <div>
        <div class="section-label">Deskripsi Tugas</div>
        <div class="card" style="font-size:13px;line-height:1.6">${escapeHTML(task.description)}</div>
      </div>

      <div>
        <div class="section-label">Langkah Pengerjaan</div>
        <div class="card">
          ${
            task.subtasks && task.subtasks.length
              ? task.subtasks
                  .map(
                    (st, idx) => `
                <label class="subtask-item ${st.done ? 'checked' : ''}">
                  <input type="checkbox" ${st.done ? 'checked' : ''} data-subtask-idx="${idx}" />
                  <span>${escapeHTML(st.text)}</span>
                </label>
              `
                  )
                  .join('')
              : '<p style="font-size:12px;color:var(--muted)">Belum ada langkah tambahan.</p>'
          }
          <div style="display:flex;gap:8px;margin-top:10px">
            <input id="newSubtaskInput" class="input-field" style="padding:8px 12px;font-size:13px" placeholder="Tambah langkah..." />
            <button type="button" id="addSubtaskBtn" class="pill active">+</button>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <button class="btn-danger" data-delete-id="${task.id}">Hapus</button>
        <button class="btn-success" data-toggle-id="${task.id}">
          ${task.status === 'Selesai' ? 'Buka Kembali' : 'Tandai Selesai'}
        </button>
      </div>
    </div>
  `;
}

function renderPrioritas() {
  const active = state.tasks.filter((t) => t.status !== 'Selesai');
  const groups = [
    { key: 'Terlambat', title: 'Terlambat' },
    { key: 'Tinggi', title: 'Mendesak (≤ 2 Hari)' },
    { key: 'Sedang', title: 'Terkendali (> 2 Hari)' }
  ];

  return `
    <div class="screen">
      <h1 class="header-title">Prioritas Tugas</h1>
      ${groups
        .map((g) => {
          const items = active.filter((t) => getUrgencyInfo(t).key === g.key);
          return `
          <div>
            <div class="section-head"><span class="section-label">${g.title} (${items.length})</span></div>
            <div class="task-list">
              ${
                items.length
                  ? items.map(renderTaskCard).join('')
                  : '<div class="card" style="font-size:12px;color:var(--muted)">Tidak ada tugas pada kelompok ini.</div>'
              }
            </div>
          </div>
        `;
        })
        .join('')}
    </div>
  `;
}

function renderPengaturan() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;

  return `
    <div class="screen">
      <h1 class="header-title">Pengaturan</h1>

      ${
        deferredInstallPrompt && !isStandalone
          ? `<div class="card" style="border-color:var(--blue);background:#eff6ff">
              <div style="font-size:14px;font-weight:700;color:var(--navy);margin-bottom:4px">Pasang TUGANTARA di Perangkat</div>
              <p style="font-size:12px;color:var(--muted);margin-bottom:12px">Akses lebih cepat dari layar utama dan tetap berjalan penuh saat offline.</p>
              <button type="button" class="btn-primary" id="installPwaBtn">Install Aplikasi ke Layar Utama</button>
            </div>`
          : ''
      }

      <div>
        <div class="section-head"><span class="section-label">Profil Mahasiswa</span></div>
        <div class="card" style="display:flex;align-items:center;gap:14px">
          <div class="avatar">RA</div>
          <div>
            <div style="font-size:15px;font-weight:700">Rendika Afriano</div>
            <div style="font-size:12px;color:var(--muted)">NIM 2305101105</div>
            <div style="font-size:12px;color:var(--muted)">S1 Teknik Informatika • Universitas PGRI Madiun</div>
          </div>
        </div>
      </div>

      <div>
        <div class="section-head"><span class="section-label">Notifikasi & Umpan Balik</span></div>
        <div class="form-group">
          <label class="toggle-row">
            <span>Suara & Getar (Haptic)</span>
            <input type="checkbox" ${state.settings.sound ? 'checked' : ''} data-setting="sound" />
          </label>
          <label class="toggle-row">
            <span>Pengingat 1 Hari Sebelum</span>
            <input type="checkbox" ${state.settings.reminderH1 ? 'checked' : ''} data-setting="reminderH1" />
          </label>
        </div>
      </div>

      <div>
        <div class="section-head"><span class="section-label">Cadangkan & Pulihkan Data</span></div>
        <div class="form-group">
          <div class="grid-2">
            <button type="button" class="btn-secondary" id="exportBtn">Ekspor JSON</button>
            <button type="button" class="btn-secondary" id="importTriggerBtn">Impor JSON</button>
          </div>
          <input type="file" id="importFileInput" accept=".json,application/json" style="display:none" />
          <button type="button" class="btn-secondary" id="resetDemoBtn" style="color:var(--muted);font-weight:500">
            Reset ke Data Contoh
          </button>
        </div>
      </div>

      <div>
        <div class="section-head"><span class="section-label">Informasi Aplikasi</span></div>
        <div class="card">
          <div class="detail-row"><span>Aplikasi</span><strong>TUGANTARA PWA</strong></div>
          <div class="detail-row"><span>Mode Aplikasi</span><strong>${isStandalone ? 'Terpasang (Standalone)' : 'Browser Web'}</strong></div>
          <div class="detail-row"><span>Versi</span><strong>v1.3.0</strong></div>
        </div>
      </div>
    </div>
  `;
}

export function renderApp(animate = true) {
  const root = document.querySelector('#app');
  const views = {
    beranda: renderBeranda,
    tugas: renderDaftarTugas,
    tambah: renderFormTugas,
    detail: renderDetailTugas,
    prioritas: renderPrioritas,
    pengaturan: renderPengaturan
  };

  const showMainNav = ['beranda', 'tugas', 'prioritas', 'pengaturan'].includes(state.screen);

  root.innerHTML = `
    ${
      state.toast
        ? `<div class="toast">
            <span>${escapeHTML(state.toast.message)}</span>
            ${state.toast.withUndo ? '<button id="undoBtn">Urungkan</button>' : ''}
          </div>`
        : ''
    }
    <div style="${animate ? '' : 'animation:none'}">
      ${(views[state.screen] || renderBeranda)()}
    </div>
    ${showMainNav ? renderBottomNav() : ''}
  `;

  bindEvents();
}

function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el.getAttribute('data-nav');
      if (state.screen === 'detail' && target !== 'detail') {
        stopTimer();
      }
      if (target === 'tambah') {
        state.editingTaskId = null;
        state.selectedDifficulty = 'Sedang';
      }
      state.screen = target;
      renderApp();
    });
  });

  document.querySelectorAll('[data-open-id]').forEach((el) => {
    el.addEventListener('click', () => {
      state.selectedTaskId = Number(el.getAttribute('data-open-id'));
      state.timerSeconds = 25 * 60;
      stopTimer();
      state.screen = 'detail';
      renderApp();
    });
  });

  document.querySelectorAll('[data-edit-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = Number(el.getAttribute('data-edit-id'));
      const task = state.tasks.find((t) => t.id === id);
      if (task) {
        stopTimer();
        state.editingTaskId = id;
        state.selectedDifficulty = task.difficulty;
        state.screen = 'tambah';
        renderApp();
      }
    });
  });

  document.querySelectorAll('[data-filter]').forEach((el) => {
    el.addEventListener('click', () => {
      state.filterStatus = el.getAttribute('data-filter');
      renderApp();
    });
  });

  const sortSelect = document.querySelector('#sortSelect');
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderApp();
    });
  }

  const searchInput = document.querySelector('#searchInput');
  if (searchInput) {
    searchInput.focus();
    searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
    searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderApp(false);
    });
  }

  document.querySelectorAll('[data-diff]').forEach((el) => {
    el.addEventListener('click', () => {
      state.selectedDifficulty = el.getAttribute('data-diff');
      renderApp(false);
    });
  });

  const form = document.querySelector('#taskForm');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const titleVal = fd.get('title').trim();
      if (!titleVal) return;

      const deadlineDate = fd.get('deadlineDate');
      const deadlineTime = fd.get('deadlineTime');
      const firstSub = fd.get('subtaskText')?.trim();
      const isPast = new Date(`${deadlineDate}T${deadlineTime}`) < new Date();

      triggerFeedback('tap');

      if (state.editingTaskId) {
        state.tasks = state.tasks.map((t) =>
          t.id === state.editingTaskId
            ? {
                ...t,
                title: titleVal,
                subject: fd.get('subject'),
                taskType: fd.get('taskType'),
                deadlineDate,
                deadlineTime,
                difficulty: state.selectedDifficulty,
                description: fd.get('description').trim() || 'Tidak ada catatan tambahan.',
                subtasks: firstSub ? [...(t.subtasks || []), { text: firstSub, done: false }] : t.subtasks
              }
            : t
        );
        persist();
        state.editingTaskId = null;
        state.screen = 'detail';
        showToast(isPast ? 'Disimpan (tenggat sudah terlewat)' : 'Perubahan tugas disimpan');
      } else {
        const newTask = {
          id: Date.now(),
          title: titleVal,
          subject: fd.get('subject'),
          taskType: fd.get('taskType'),
          deadlineDate,
          deadlineTime,
          difficulty: state.selectedDifficulty,
          status: 'Aktif',
          description: fd.get('description').trim() || 'Tidak ada catatan tambahan.',
          subtasks: firstSub ? [{ text: firstSub, done: false }] : []
        };
        state.tasks.unshift(newTask);
        persist();
        state.screen = 'beranda';
        showToast(isPast ? 'Ditambahkan (status: Terlambat)' : 'Tugas baru ditambahkan');
      }
    });
  }

  const exportIcsBtn = document.querySelector('#exportIcsBtn');
  if (exportIcsBtn) {
    exportIcsBtn.addEventListener('click', () => {
      const task = state.tasks.find((t) => t.id === state.selectedTaskId);
      if (task) {
        triggerFeedback('tap');
        downloadTaskICS(task);
        showToast('File kalender (.ics) diunduh');
      }
    });
  }

  const shareTaskBtn = document.querySelector('#shareTaskBtn');
  if (shareTaskBtn) {
    shareTaskBtn.addEventListener('click', () => {
      const task = state.tasks.find((t) => t.id === state.selectedTaskId);
      if (task) {
        triggerFeedback('tap');
        shareTaskNative(task);
      }
    });
  }

  document.querySelectorAll('[data-subtask-idx]').forEach((el) => {
    el.addEventListener('change', () => {
      triggerFeedback('tap');
      const idx = Number(el.getAttribute('data-subtask-idx'));
      state.tasks = state.tasks.map((t) => {
        if (t.id !== state.selectedTaskId) return t;
        const updated = t.subtasks.map((st, i) => (i === idx ? { ...st, done: el.checked } : st));
        return { ...t, subtasks: updated };
      });
      persist();
      renderApp(false);
    });
  });

  const addSubBtn = document.querySelector('#addSubtaskBtn');
  const newSubInput = document.querySelector('#newSubtaskInput');
  if (addSubBtn && newSubInput) {
    const handleAddSubtask = () => {
      const val = newSubInput.value.trim();
      if (!val) return;
      triggerFeedback('tap');
      state.tasks = state.tasks.map((t) =>
        t.id === state.selectedTaskId ? { ...t, subtasks: [...(t.subtasks || []), { text: val, done: false }] } : t
      );
      persist();
      renderApp(false);
    };
    addSubBtn.addEventListener('click', handleAddSubtask);
    newSubInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddSubtask();
      }
    });
  }

  const toggleTimerBtn = document.querySelector('#toggleTimerBtn');
  if (toggleTimerBtn) {
    toggleTimerBtn.addEventListener('click', () => {
      triggerFeedback('tap');
      if (state.timerRunning) {
        stopTimer();
      } else {
        state.timerRunning = true;
        requestWakeLock();
        timerInterval = setInterval(() => {
          if (state.timerSeconds > 0) {
            state.timerSeconds -= 1;
            const disp = document.querySelector('#timerDisplay');
            if (disp) disp.textContent = formatTimer(state.timerSeconds);
          } else {
            stopTimer();
            triggerFeedback('alarm');
            showToast('Sesi fokus 25 menit selesai!');
          }
        }, 1000);
      }
      renderApp(false);
    });
  }

  const resetTimerBtn = document.querySelector('#resetTimerBtn');
  if (resetTimerBtn) {
    resetTimerBtn.addEventListener('click', () => {
      triggerFeedback('tap');
      stopTimer();
      state.timerSeconds = 25 * 60;
      renderApp(false);
    });
  }

  document.querySelectorAll('[data-toggle-id]').forEach((el) => {
    el.addEventListener('click', () => {
      stopTimer();
      triggerFeedback('complete');
      const id = Number(el.getAttribute('data-toggle-id'));
      state.tasks = state.tasks.map((t) =>
        t.id === id ? { ...t, status: t.status === 'Selesai' ? 'Aktif' : 'Selesai' } : t
      );
      persist();
      state.screen = 'beranda';
      showToast('Status tugas diperbarui');
    });
  });

  document.querySelectorAll('[data-delete-id]').forEach((el) => {
    el.addEventListener('click', () => {
      stopTimer();
      triggerFeedback('tap');
      const id = Number(el.getAttribute('data-delete-id'));
      state.lastDeleted = state.tasks.find((t) => t.id === id);
      state.tasks = state.tasks.filter((t) => t.id !== id);
      persist();
      state.screen = 'beranda';
      showToast('Tugas dihapus', true);
    });
  });

  const undoBtn = document.querySelector('#undoBtn');
  if (undoBtn && state.lastDeleted) {
    undoBtn.addEventListener('click', () => {
      state.tasks.unshift(state.lastDeleted);
      state.lastDeleted = null;
      state.toast = null;
      persist();
      renderApp();
    });
  }

  const installPwaBtn = document.querySelector('#installPwaBtn');
  if (installPwaBtn && deferredInstallPrompt) {
    installPwaBtn.addEventListener('click', async () => {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        deferredInstallPrompt = null;
      }
      renderApp(false);
    });
  }

  document.querySelectorAll('[data-setting]').forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.getAttribute('data-setting');
      state.settings[key] = el.checked;
      persist();
      if (el.checked) triggerFeedback('tap');
      showToast('Pengaturan disimpan');
    });
  });

  const exportBtn = document.querySelector('#exportBtn');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.tasks, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'backup-tugantara.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup JSON berhasil diunduh');
    });
  }

  const importTriggerBtn = document.querySelector('#importTriggerBtn');
  const importFileInput = document.querySelector('#importFileInput');
  if (importTriggerBtn && importFileInput) {
    importTriggerBtn.addEventListener('click', () => importFileInput.click());
    importFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (Array.isArray(parsed)) {
            state.tasks = parsed;
            persist();
            showToast(`Berhasil memulihkan ${parsed.length} tugas`);
          } else {
            showToast('Format file backup tidak valid');
          }
        } catch {
          showToast('Gagal membaca file JSON');
        }
      };
      reader.readAsText(file);
    });
  }

  const resetDemoBtn = document.querySelector('#resetDemoBtn');
  if (resetDemoBtn) {
    resetDemoBtn.addEventListener('click', () => {
      state.tasks = defaultTasks;
      persist();
      showToast('Data contoh dipulihkan');
    });
  }
}