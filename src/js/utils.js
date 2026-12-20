export const STORAGE_KEY_LEGACY = 'tugantara_tasks_v2';
export const SETTINGS_KEY_LEGACY = 'tugantara_settings_v2';

export const SUBJECT_COLORS = [
  '#2563eb',
  '#0d9488',
  '#7c3aed',
  '#ea580c',
  '#db2777',
  '#16a34a',
  '#ca8a04',
  '#4f46e5',
  '#0284c7',
  '#dc2626'
];

export const DEFAULT_TASK_TYPES = [
  'Praktikum',
  'Laporan',
  'Proyek UI/UX',
  'Latihan Soal',
  'Presentasi',
  'Kuis',
  'Makalah',
  'Tugas Kelompok',
  'UTS/UAS'
];

export const STATUS_OPTIONS = ['Belum Mulai', 'Dikerjakan', 'Selesai'];

export const DEFAULT_PROFILE = {
  name: 'Rendika Afriano',
  nim: '2305101105',
  program: 'S1 Teknik Informatika',
  university: 'Universitas PGRI Madiun',
  semester: '7'
};

export const DEFAULT_SETTINGS = {
  sound: true,
  reminderH1: true,
  theme: 'system',
  focusMinutes: 25,
  breakMinutes: 5,
  onboardingDone: false
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUUID(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeURL(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^(javascript|vbscript|data):/i.test(value)) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(value)) {
    return `https://${value}`;
  }
  return '';
}

export function linkifyText(rawText) {
  const text = String(rawText ?? '');
  const urlRegex = /(https?:\/\/[^\s<>"']+)/gi;
  let result = '';
  let lastIndex = 0;

  text.replace(urlRegex, (match, _url, offset) => {
    result += escapeHTML(text.slice(lastIndex, offset));
    let clean = match;
    let trailing = '';
    while (clean.length > 0 && /[.,;:!?]$/.test(clean)) {
      trailing = clean.slice(-1) + trailing;
      clean = clean.slice(0, -1);
    }
    const href = safeURL(clean);
    if (href) {
      result += `<a class="inline-link" href="${escapeHTML(href)}" target="_blank" rel="noopener noreferrer">${escapeHTML(clean)}</a>${escapeHTML(trailing)}`;
    } else {
      result += escapeHTML(match);
    }
    lastIndex = offset + match.length;
    return match;
  });

  result += escapeHTML(text.slice(lastIndex));
  return result.replace(/\n/g, '<br>');
}

export function getInitials(name = 'RA') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'TG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function toLocalISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO() {
  return toLocalISODate(new Date());
}

export function addDaysISO(days = 0, baseDate = new Date()) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
}

export function parseDeadline(dateStr, timeStr = '23:59') {
  const now = new Date();
  const [y, m, d] = String(dateStr || getTodayISO()).split('-').map(Number);
  const [hh, mm] = String(timeStr || '23:59').split(':').map(Number);
  return new Date(
    Number.isFinite(y) ? y : now.getFullYear(),
    Number.isFinite(m) ? m - 1 : now.getMonth(),
    Number.isFinite(d) ? d : now.getDate(),
    Number.isFinite(hh) ? hh : 23,
    Number.isFinite(mm) ? mm : 59,
    0,
    0
  );
}

export function diffCalendarDays(targetDate, refDate = new Date()) {
  const a = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const b = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

export function getFormattedToday() {
  const now = new Date();
  const weekday = new Intl.DateTimeFormat('id-ID', { weekday: 'short' }).format(now);
  const datePart = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(now);
  return `${weekday}, ${datePart}`;
}

export function formatShortDate(isoDate) {
  const date = parseDeadline(isoDate, '12:00');
  const now = new Date();
  const opts =
    date.getFullYear() === now.getFullYear()
      ? { weekday: 'short', day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' };
  return new Intl.DateTimeFormat('id-ID', opts).format(date);
}

export function getUpcomingDays(count = 7) {
  const now = new Date();
  return Array.from({ length: count }, (_, idx) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + idx);
    return {
      iso: toLocalISODate(d),
      dayShort: new Intl.DateTimeFormat('id-ID', { weekday: 'short' }).format(d).replace('.', ''),
      dayNum: d.getDate(),
      isToday: idx === 0
    };
  });
}

export function getStartOfWeekDate() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
}

export function formatDurationMinutes(totalMin) {
  const m = Math.max(0, Math.round(totalMin || 0));
  if (m < 60) return `${m} mnt`;
  const hours = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${hours}j ${rem}m` : `${hours} jam`;
}

export function formatTimer(sec) {
  const safe = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(safe / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function formatRelativeDeadline(task) {
  if (task.status === 'Selesai') return 'Selesai';
  const now = new Date();
  const target = parseDeadline(task.deadlineDate, task.deadlineTime);
  const diffMs = target - now;
  const timeStr = task.deadlineTime || '23:59';
  const calDays = diffCalendarDays(target, now);

  if (diffMs < 0) {
    const absHours = Math.floor(Math.abs(diffMs) / 3600000);
    if (absHours < 1) return 'Baru lewat';
    if (absHours < 24) return `Lewat ${absHours} jam`;
    return `Lewat ${Math.floor(absHours / 24)} hari`;
  }

  if (calDays === 0) {
    const minsLeft = Math.ceil(diffMs / 60000);
    if (minsLeft < 60) return `${minsLeft} mnt lagi`;
    const hoursLeft = Math.floor(diffMs / 3600000);
    if (hoursLeft <= 6) return `${hoursLeft} jam lagi`;
    return `Hari ini • ${timeStr}`;
  }

  if (calDays === 1) return `Besok • ${timeStr}`;
  if (calDays <= 6) return `${formatShortDate(task.deadlineDate)}`;
  return formatShortDate(task.deadlineDate);
}

export function getGreetingData(tasks, profileName) {
  const hour = new Date().getHours();
  let greeting = 'Selamat malam';
  if (hour >= 4 && hour < 11) greeting = 'Selamat pagi';
  else if (hour >= 11 && hour < 15) greeting = 'Selamat siang';
  else if (hour >= 15 && hour < 18) greeting = 'Selamat sore';

  const firstName = String(profileName || 'Mahasiswa').trim().split(/\s+/)[0] || 'Mahasiswa';
  const active = tasks.filter((t) => t.status !== 'Selesai');
  const now = new Date();

  const overdueCount = active.filter((t) => parseDeadline(t.deadlineDate, t.deadlineTime) < now).length;
  const todayCount = active.filter((t) => {
    const target = parseDeadline(t.deadlineDate, t.deadlineTime);
    return target >= now && diffCalendarDays(target, now) === 0;
  }).length;
  const tomorrowCount = active.filter((t) => diffCalendarDays(parseDeadline(t.deadlineDate, t.deadlineTime), now) === 1).length;

  let subtitle = 'Semua tugas rapi terkendali hari ini.';
  if (!tasks.length) {
    subtitle = 'Mulai catat tugas pertamamu agar tenggat lebih tenang.';
  } else if (!active.length) {
    subtitle = 'Semua tugas selesai — waktunya istirahat sejenak.';
  } else if (overdueCount > 0) {
    subtitle = `${overdueCount} tugas melewati tenggat — yuk bereskan satu dulu.`;
  } else if (todayCount > 0) {
    subtitle = `${todayCount} tugas jatuh tempo hari ini.`;
  } else if (tomorrowCount > 0) {
    subtitle = `${tomorrowCount} tugas jatuh tempo besok — pas buat dicicil sekarang.`;
  } else {
    subtitle = `Ada ${active.length} tugas aktif yang masih cukup longgar.`;
  }

  return { title: `${greeting}, ${firstName}`, subtitle };
}

export function normalizeStatus(status, subtasks = []) {
  if (status === 'Selesai') return 'Selesai';
  if (status === 'Dikerjakan' || status === 'Belum Mulai') return status;
  const hasDone = Array.isArray(subtasks) && subtasks.some((s) => s?.done);
  return hasDone ? 'Dikerjakan' : 'Belum Mulai';
}

export function normalizeSubtasks(subtasks) {
  if (!Array.isArray(subtasks)) return [];
  return subtasks
    .map((st) => ({
      id: typeof st?.id === 'string' && st.id ? st.id : generateUUID(),
      text: String(st?.text || '').trim(),
      done: Boolean(st?.done)
    }))
    .filter((st) => st.text);
}

export function getSubtaskProgress(task) {
  const list = Array.isArray(task.subtasks) ? task.subtasks : [];
  const total = list.length;
  const done = list.filter((s) => s.done).length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  return { done, total, percent };
}

export function normalizeSubject(raw = {}, fallbackIndex = 0) {
  const now = new Date().toISOString();
  const color = /^#[0-9a-f]{6}$/i.test(raw.color || '')
    ? raw.color
    : SUBJECT_COLORS[fallbackIndex % SUBJECT_COLORS.length];
  return {
    id: isValidUUID(raw.id) ? raw.id : generateUUID(),
    name: String(raw.name || 'Mata Kuliah Umum').trim(),
    color,
    lecturer: String(raw.lecturer || '').trim(),
    is_deleted: Boolean(raw.is_deleted),
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    sync_status: raw.sync_status === 'synced' ? 'synced' : 'pending'
  };
}

export function normalizeTask(raw = {}) {
  const now = new Date().toISOString();
  const subtasks = normalizeSubtasks(raw.subtasks);
  return {
    id: isValidUUID(raw.id) ? raw.id : generateUUID(),
    title: String(raw.title || 'Tanpa Judul').trim(),
    subjectId: isValidUUID(raw.subjectId) ? raw.subjectId : null,
    subject: String(raw.subject || 'Mata Kuliah Umum').trim(),
    taskType: String(raw.taskType || raw.task_type || 'Praktikum').trim(),
    deadlineDate: raw.deadlineDate || raw.deadline_date || getTodayISO(),
    deadlineTime: raw.deadlineTime || raw.deadline_time || '23:59',
    difficulty: ['Mudah', 'Sedang', 'Sulit'].includes(raw.difficulty) ? raw.difficulty : 'Sedang',
    status: normalizeStatus(raw.status, subtasks),
    description: String(raw.description || '').trim(),
    submissionLink: safeURL(raw.submissionLink || raw.submission_link || ''),
    subtasks,
    is_deleted: Boolean(raw.is_deleted),
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    sync_status: raw.sync_status === 'synced' ? 'synced' : 'pending'
  };
}

export function normalizeFocusSession(raw = {}) {
  return {
    id: isValidUUID(raw.id) ? raw.id : generateUUID(),
    taskId: isValidUUID(raw.taskId) ? raw.taskId : null,
    taskTitle: String(raw.taskTitle || 'Sesi Fokus Umum').trim(),
    subject: String(raw.subject || '').trim(),
    durationMinutes: Math.max(1, Number(raw.durationMinutes) || 25),
    mode: raw.mode === 'break' ? 'break' : 'focus',
    completedAt: raw.completedAt || new Date().toISOString(),
    sync_status: raw.sync_status === 'synced' ? 'synced' : 'pending'
  };
}

export function createDefaultSubjects() {
  return [
    normalizeSubject({ name: 'Pemrograman Web', color: '#2563eb', lecturer: '' }, 0),
    normalizeSubject({ name: 'Basis Data', color: '#0d9488', lecturer: '' }, 1),
    normalizeSubject({ name: 'Interaksi Manusia & Komputer', color: '#7c3aed', lecturer: '' }, 2),
    normalizeSubject({ name: 'Kalkulus II', color: '#ea580c', lecturer: '' }, 3),
    normalizeSubject({ name: 'Kecerdasan Buatan', color: '#16a34a', lecturer: '' }, 4)
  ];
}

export function createDefaultTasks(subjects = []) {
  const byName = (name) => subjects.find((s) => s.name === name);
  const pick = (name) => ({
    subjectId: byName(name)?.id || null,
    subject: name
  });

  return [
    normalizeTask({
      title: 'Wireframe Aplikasi Kampus',
      ...pick('Interaksi Manusia & Komputer'),
      taskType: 'Proyek UI/UX',
      deadlineDate: addDaysISO(1),
      deadlineTime: '23:59',
      difficulty: 'Sedang',
      status: 'Dikerjakan',
      description: 'Selesaikan prototype alur login, beranda, dan pendaftaran mata kuliah di Figma sebelum asistensi.',
      submissionLink: 'https://www.figma.com',
      subtasks: [
        { text: 'Buat 6 frame utama di Figma', done: true },
        { text: 'Hubungkan alur Prototype antar halaman', done: false },
        { text: 'Tulis catatan evaluasi usability', done: false }
      ]
    }),
    normalizeTask({
      title: 'Latihan Integral Lipat Tiga',
      ...pick('Kalkulus II'),
      taskType: 'Latihan Soal',
      deadlineDate: addDaysISO(2),
      deadlineTime: '18:00',
      difficulty: 'Sulit',
      status: 'Dikerjakan',
      description: 'Kerjakan soal nomor 4 sampai 12 pada buku teks halaman 142 lalu unggah hasil scan PDF.',
      subtasks: [
        { text: 'Kerjakan nomor 4 – 8', done: true },
        { text: 'Kerjakan nomor 9 – 12 & scan PDF', done: false }
      ]
    }),
    normalizeTask({
      title: 'Optimasi Kueri & Laporan Praktikum',
      ...pick('Basis Data'),
      taskType: 'Praktikum',
      deadlineDate: addDaysISO(5),
      deadlineTime: '23:59',
      difficulty: 'Sedang',
      status: 'Belum Mulai',
      description: 'Susun laporan praktikum normalisasi 1NF–3NF beserta bukti perbandingan waktu eksekusi indeks.',
      subtasks: [
        { text: 'Jalankan EXPLAIN sebelum & sesudah index', done: false },
        { text: 'Rapikan ERD dan ekspor laporan PDF', done: false }
      ]
    }),
    normalizeTask({
      title: 'Presentasi Progres Web PWA',
      ...pick('Pemrograman Web'),
      taskType: 'Presentasi',
      deadlineDate: addDaysISO(0),
      deadlineTime: '23:59',
      difficulty: 'Sulit',
      status: 'Belum Mulai',
      description: 'Siapkan slide singkat 6–8 halaman dan uji coba demo offline pada mode pesawat.',
      subtasks: [
        { text: 'Ambil tangkapan layar tampilan HP', done: false },
        { text: 'Uji skor Google Lighthouse mobile', done: false }
      ]
    }),
    normalizeTask({
      title: 'Review Paper AI Ethics',
      ...pick('Kecerdasan Buatan'),
      taskType: 'Laporan',
      deadlineDate: addDaysISO(-2),
      deadlineTime: '20:00',
      difficulty: 'Mudah',
      status: 'Selesai',
      description: 'Ringkasan dan analisis kritis jurnal etika kecerdasan buatan.',
      subtasks: [{ text: 'Unggah ringkasan ke portal kuliah', done: true }]
    })
  ];
}

export function getSmartPriority(task) {
  if (task.status === 'Selesai') {
    return {
      key: 'Selesai',
      label: 'Selesai',
      badge: 'badge-done',
      color: 'var(--green)',
      score: -1,
      reasons: ['Sudah tuntas']
    };
  }

  const now = new Date();
  const target = parseDeadline(task.deadlineDate, task.deadlineTime);
  const diffMs = target - now;
  const calDays = diffCalendarDays(target, now);
  const { done, total } = getSubtaskProgress(task);
  const remainingSteps = total - done;
  const relLabel = formatRelativeDeadline(task);

  let score = 0;
  const reasons = [];

  if (diffMs < 0) {
    const daysOver = Math.min(6, Math.max(1, Math.abs(calDays)));
    score += 100 + daysOver * 5;
    reasons.push('Melewati tenggat');
  } else if (calDays === 0) {
    score += 82;
    reasons.push('Tenggat hari ini');
  } else if (calDays === 1) {
    score += 66;
    reasons.push('Tenggat besok');
  } else if (calDays <= 2) {
    score += 56;
    reasons.push(`Sisa ${calDays} hari`);
  } else if (calDays <= 4) {
    score += 40;
    reasons.push(`Sisa ${calDays} hari`);
  } else if (calDays <= 7) {
    score += 24;
    reasons.push(`Minggu ini`);
  } else {
    score += 10;
    reasons.push('Tenggat masih jauh');
  }

  if (task.difficulty === 'Sulit') {
    score += 22;
    reasons.push('Sulit');
  } else if (task.difficulty === 'Sedang') {
    score += 12;
  } else {
    score += 4;
  }

  if (remainingSteps > 0) {
    score += Math.min(15, remainingSteps * 3);
    reasons.push(`${remainingSteps} langkah tersisa`);
  }

  if (task.status === 'Belum Mulai' && calDays <= 3) {
    score += 6;
    reasons.push('Belum dimulai');
  }

  if (diffMs < 0) {
    return { key: 'Terlambat', label: relLabel, badge: 'badge-overdue', color: 'var(--red)', score, reasons };
  }
  if (score >= 70 || calDays <= 1) {
    return { key: 'Tinggi', label: relLabel, badge: 'badge-urgent', color: 'var(--orange)', score, reasons };
  }
  if (score >= 38 || calDays <= 5) {
    return { key: 'Sedang', label: relLabel, badge: 'badge-active', color: 'var(--primary)', score, reasons };
  }
  return { key: 'Rendah', label: relLabel, badge: 'badge-calm', color: 'var(--teal)', score, reasons };
}

export function getTimeGroupKey(task) {
  if (task.status === 'Selesai') return 'Selesai';
  const now = new Date();
  const target = parseDeadline(task.deadlineDate, task.deadlineTime);
  if (target < now) return 'Terlambat';
  const calDays = diffCalendarDays(target, now);
  if (calDays === 0) return 'Hari Ini';
  if (calDays <= 7) return 'Minggu Ini';
  return 'Nanti';
}

export function compareByDeadline(a, b) {
  return parseDeadline(a.deadlineDate, a.deadlineTime) - parseDeadline(b.deadlineDate, b.deadlineTime);
}

export function compareBySmartPriority(a, b) {
  const diff = getSmartPriority(b).score - getSmartPriority(a).score;
  return diff !== 0 ? diff : compareByDeadline(a, b);
}

export function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeICS(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatICSLocalDateTime(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}00`;
}

export function buildICSContent(tasks) {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const events = tasks
    .filter((t) => !t.is_deleted)
    .map((task) => {
      const start = parseDeadline(task.deadlineDate, task.deadlineTime);
      const end = new Date(start.getTime() + 30 * 60000);
      const descLines = [
        `Jenis: ${task.taskType || 'Tugas'} | Kesulitan: ${task.difficulty}`,
        task.description || '',
        task.submissionLink ? `Link: ${task.submissionLink}` : ''
      ]
        .filter(Boolean)
        .join('\n');

      return [
        'BEGIN:VEVENT',
        `UID:tugantara-${task.id}@tugantara`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${formatICSLocalDateTime(start)}`,
        `DTEND:${formatICSLocalDateTime(end)}`,
        `SUMMARY:${escapeICS(`[Deadline] ${task.title} (${task.subject})`)}`,
        `DESCRIPTION:${escapeICS(descLines)}`,
        'BEGIN:VALARM',
        'TRIGGER:-P1D',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeICS(`Pengingat H-1: ${task.title}`)}`,
        'END:VALARM',
        'END:VEVENT'
      ].join('\r\n');
    });

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TUGANTARA//Student Task PWA v2//ID',
    'CALSCALE:GREGORIAN',
    ...events,
    'END:VCALENDAR'
  ].join('\r\n');
}

export function downloadTaskICS(task) {
  const slug = task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tugas';
  downloadFile(buildICSContent([task]), `deadline-${slug}.ics`, 'text/calendar;charset=utf-8');
}

export function downloadAllTasksICS(tasks) {
  const active = tasks.filter((t) => t.status !== 'Selesai' && !t.is_deleted);
  if (!active.length) return false;
  downloadFile(buildICSContent(active), `tugantara-semua-deadline-${getTodayISO()}.ics`, 'text/calendar;charset=utf-8');
  return true;
}