<div align="center">
  <h1>TUGANTARA</h1>
  <p><strong>Aplikasi Manajemen Tugas Kuliah Berbasis Progressive Web App (PWA)</strong></p>
  <p>Ringan • Mobile-First • Offline-First • Sinkronisasi Cloud Aman • Tanpa Instalasi Play Store</p>

  <p>
    <img src="https://img.shields.io/badge/Versi-2.0.0-2563EB?style=for-the-badge" alt="Versi 2.0.0" />
    <img src="https://img.shields.io/badge/PWA-Offline--First-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA Offline-First" />
    <img src="https://img.shields.io/badge/JavaScript-ES_Modules-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript ES Modules" />
    <img src="https://img.shields.io/badge/Vite-Build_Tool-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Supabase-PostgreSQL_%26_RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel" />
  </p>

  <p>
    <a href="https://tugantara-pwa.vercel.app"><strong>Buka Demo Aplikasi (Live)</strong></a> •
    <a href="https://www.figma.com/design/VdcEAyRLWZGnCSh2klWvqq/Tugantara?node-id=0-1&t=QFJFxSrKQRZf5MFd-1"><strong>Desain UI/UX (Figma)</strong></a> •
    <a href="https://github.com/rendika233/TUGANTARA"><strong>Repositori GitHub</strong></a>
  </p>

  <p>
    <a href="#tentang-proyek">Tentang</a> •
    <a href="#tampilan-aplikasi">Tampilan</a> •
    <a href="#fitur-unggulan">Fitur</a> •
    <a href="#arsitektur--teknologi">Arsitektur</a> •
    <a href="#skema-basis-data">Database</a> •
    <a href="#cara-memasang-di-ponsel">Instalasi HP</a> •
    <a href="#instalasi--menjalankan-lokal">Jalankan Lokal</a>
  </p>
</div>

---

## Daftar Isi

1. [Tentang Proyek](#tentang-proyek)
2. [Tampilan Aplikasi](#tampilan-aplikasi)
3. [Identitas Pengembang](#identitas-pengembang)
4. [Fitur Unggulan](#fitur-unggulan)
5. [Arsitektur & Teknologi](#arsitektur--teknologi)
6. [Skema Basis Data](#skema-basis-data)
7. [Kelebihan & Keterbatasan](#kelebihan--keterbatasan)
8. [Cara Memasang di Ponsel](#cara-memasang-di-ponsel)
9. [Struktur Direktori](#struktur-direktori)
10. [Instalasi & Menjalankan Lokal](#instalasi--menjalankan-lokal)
11. [Skenario Pengujian](#skenario-pengujian)
12. [Deployment ke Vercel](#deployment-ke-vercel)
13. [Roadmap & Riwayat Versi](#roadmap--riwayat-versi)
14. [Lisensi](#lisensi)

---

## Tentang Proyek

**TUGANTARA** adalah aplikasi manajemen tugas kuliah berbasis **Progressive Web App (PWA)** yang dirancang khusus untuk mahasiswa. Berbeda dari aplikasi catatan umum yang sering terasa ramai dan kurang memiliki konteks akademik, TUGANTARA menghadirkan antarmuka *mobile-first* yang tenang, terstruktur, dan fokus pada prioritas tenggat perkuliahan.

Versi **2.0.0** mengusung arsitektur ***offline-first*** (*local-first*) dengan dukungan **sinkronisasi *cloud***. Seluruh aktivitas pengguna—mulai dari pencatatan tugas, pembaruan subtugas, hingga sesi fokus belajar—disimpan seketika di perangkat melalui **IndexedDB** sehingga aplikasi tetap responsif meski dalam Mode Pesawat atau di area kampus dengan sinyal terbatas. Saat koneksi internet kembali tersedia, perubahan otomatis masuk ke proses sinkronisasi menuju **Supabase (PostgreSQL)** dengan perlindungan **Row Level Security (RLS)**.

### Tujuan Pengembangan
- Membantu mahasiswa mengelola beban tugas per mata kuliah berdasarkan urgensi tenggat secara otomatis.
- Menyediakan pengalaman layaknya aplikasi *mobile* tanpa menguras ruang penyimpanan perangkat dan tanpa perlu mengunduh melalui toko aplikasi.
- Menjaga ketersediaan data secara *offline* sekaligus memungkinkan akses lintas perangkat melalui sinkronisasi *cloud*.

---

## Tampilan Aplikasi

Prototipe antarmuka *mobile* dirancang menggunakan **Figma** (layout responsif *Android Compact* dengan *Auto Layout*): [Lihat Desain Figma TUGANTARA](https://www.figma.com/design/VdcEAyRLWZGnCSh2klWvqq/Tugantara?node-id=0-1&t=QFJFxSrKQRZf5MFd-1).

| Dasbor Progres | Manajemen Tugas | Sesi Fokus (Pomodoro) | Pengaturan & Tema |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/dashboard.png" alt="Dasbor Progres Mingguan" width="210" /> | <img src="docs/screenshots/tasks.png" alt="Daftar Tugas & Smart Priority" width="210" /> | <img src="docs/screenshots/pomodoro.png" alt="Timer Fokus 25 Menit" width="210" /> | <img src="docs/screenshots/settings.png" alt="Pengaturan Tema & Sinkronisasi" width="210" /> |
| Ringkasan progres & tugas terdekat | Filter mata kuliah, label, dan prioritas | Timer akurat & Wake Lock layar | Tema terang/gelap, ekspor & impor |

---

## Identitas Pengembang

| Keterangan | Detail |
| :--- | :--- |
| **Nama Mahasiswa** | Rendika Afriano |
| **NIM** | 2305101105 |
| **Program Studi** | S1 Teknik Informatika — Universitas PGRI Madiun (UNIPMA) |
| **Mata Kuliah** | Pemrograman Bergerak |
| **Versi Aplikasi** | `v2.0.0` |
| **Tautan Produksi** | [tugantara-pwa.vercel.app](https://tugantara-pwa.vercel.app) |
| **Desain UI/UX** | [Prototipe Figma — TUGANTARA](https://www.figma.com/design/VdcEAyRLWZGnCSh2klWvqq/Tugantara?node-id=0-1&t=QFJFxSrKQRZf5MFd-1) |
| **Repositori** | [github.com/rendika233/TUGANTARA](https://github.com/rendika233/TUGANTARA) |

---

## Fitur Unggulan

### Manajemen & Prioritas Akademik
- **Dasbor Progres Mingguan:** Menampilkan tanggal dinamis hari ini, persentase penyelesaian tugas, ringkasan statistik (`Total`, `Selesai`, `Sisa`), dan daftar tugas terdekat agar beban akademik terlihat dalam sekali pandang.
- **Konteks Perkuliahan Lengkap:** Setiap tugas dapat diberi atribut **Mata Kuliah** (dilengkapi kode warna kustom dari `SUBJECT_COLORS`), **Jenis Tugas** (`Praktikum`, `Laporan`, `Proyek UI/UX`, `Latihan Soal`, `Presentasi`), **Tingkat Kesulitan** (`Mudah`, `Sedang`, `Sulit`), serta **Daftar Subtugas** untuk memecah pengerjaan menjadi langkah kecil.
- **Klasifikasi Prioritas Otomatis (*Smart Priority*):** Sistem menghitung selisih waktu tenggat secara otomatis dan mengelompokkan tugas aktif ke dalam tiga level urgensi:

| Kategori Prioritas | Kriteria Tenggat | Tujuan |
| :--- | :--- | :--- |
| **Terlambat** | Melewati batas waktu pengumpulan | Menandai tugas yang harus segera ditindaklanjuti |
| **Mendesak** | Sisa waktu ≤ 2 hari | Memprioritaskan pengumpulan jangka pendek |
| **Terkendali** | Sisa waktu > 2 hari | Membantu perencanaan belajar lebih awal |

### Produktivitas & Pengalaman Pengguna
- **Sesi Fokus Belajar 25 Menit (Pomodoro):** Timer fokus akurat berbasis perbandingan `Date.now()` sehingga tidak meleset saat tab berada di latar belakang atau layar terkunci, sekaligus mencatat riwayat belajar ke `focus_sessions`.
- **Tema Terang / Gelap:** Pergantian tema mulus menggunakan **CSS Variables** dan atribut `data-theme`, dipadukan palet warna mata kuliah kustom.
- **Ikon SVG Lokal Kustom:** Seluruh aset ikon dimuat secara lokal tanpa bergantung pada CDN ikon pihak ketiga sehingga antarmuka tetap tajam saat *offline*.

### Keamanan, Offline & Portabilitas Data
- **Arsitektur *Offline-First* + *Cloud Sync*:** Operasi baca/tulis berlangsung instan melalui **IndexedDB** (`tugantara_db`, v2) dan disinkronkan secara bertahap lewat antrean `sync_status` ke **Supabase**.
- **Autentikasi & Isolasi Data:** Mendukung autentikasi email (**Supabase Auth**) dengan kebijakan **Row Level Security (RLS)** agar setiap pengguna hanya dapat mengakses datanya sendiri.
- **Sanitasi Input:** Menggunakan fungsi sanitasi **`escapeHTML`** untuk mencegah celah *Cross-Site Scripting* (XSS) saat menampilkan input pengguna.
- **Ekspor & Impor Data:** Mendukung pencadangan dan pemulihan penuh dalam format **`.json`** serta ekspor jadwal tugas ke format kalender **`.ics`** (kompatibel dengan Google Calendar, Apple Calendar, dan Outlook).

---

## Arsitektur & Teknologi

Aplikasi ini dibangun menggunakan teknologi web standar yang ringan tanpa *framework* UI berat agar waktu muat cepat, hemat memori, dan mudah dipelihara.

### Diagram Alur Sistem (*Offline-First → Cloud Sync*)

```mermaid
flowchart LR
    UI["Antarmuka Mobile-First<br/>(HTML, CSS, Vanilla JS)"]
    SW["Service Worker<br/>(Workbox Cache)"]
    IDB[("IndexedDB<br/>tugantara_db (v2)")]
    Q["Antrean Sinkronisasi<br/>(sync_status)"]
    AUTH["Supabase Auth<br/>(Email)"]
    DB[("Supabase PostgreSQL<br/>(RLS Enabled)")]

    UI <-->|"Aset Statis & Cache"| SW
    UI <-->|"Baca / Tulis Lokal"| IDB
    IDB -->|"Delta Update"| Q
    Q -->|"Saat Online"| AUTH
    AUTH -->|"Sesi Terverifikasi"| DB
    DB -->|"Sinkronisasi Balik"| IDB
```

### Tumpukan Teknologi (*Tech Stack*)

| Lapisan | Teknologi | Peran dalam Aplikasi |
| :--- | :--- | :--- |
| **Bahasa & Markup** | HTML5, CSS3, Vanilla JavaScript (ES Modules), SQL | Struktur modular, antarmuka responsif, logika klien, dan definisi skema database |
| **Build Tool** | Vite (`package.json`, `vite.config.js`) | *Development server* cepat dan *bundling* produksi yang optimal |
| **PWA & Caching** | `vite-plugin-pwa` (Workbox), `manifest.webmanifest` | Registrasi *Service Worker*, *offline caching*, dan instalasi layar utama |
| **Database Lokal** | IndexedDB (`tugantara_db`, v2) | Penyimpanan utama *offline-first* (migrasi dari `localStorage`) serta antrean `sync_status` |
| **Backend & Cloud DB** | Supabase (PostgreSQL), `@supabase/supabase-js` | Sinkronisasi *cloud* dan penyimpanan terpusat lintas perangkat |
| **Keamanan & Auth** | Supabase Auth (Email), Row Level Security (RLS), `escapeHTML` | Autentikasi pengguna, isolasi data per akun, dan sanitasi input klien |
| **Tema & Aset** | CSS Variables (`data-theme`), `SUBJECT_COLORS`, SVG lokal | Tema gelap/terang, warna pembeda mata kuliah, dan ikon bebas ketergantungan jaringan |
| **Portabilitas Data** | JSON (`.json`), iCalendar (`.ics`) | Cadangan/pemulihan data dan integrasi jadwal ke aplikasi kalender |
| **Kontrol Versi & Hosting** | Git, GitHub, Vercel | Manajemen versi kode, *auto-deployment*, dan pengelolaan *environment variables* |

### Alur Kerja *Offline-First*
1. Pengguna menambah, mengubah, atau menandai selesai mata kuliah, tugas, maupun sesi fokus di antarmuka.
2. Data langsung ditulis ke **IndexedDB (`tugantara_db`, v2)** sehingga UI merespons seketika tanpa menunggu jaringan.
3. Jika perangkat sedang *offline*, perubahan ditandai dalam antrean **`sync_status`** sebagai *delta update*.
4. Begitu koneksi internet pulih dan sesi **Supabase Auth** aktif, modul sinkronisasi mengirim perubahan tertunda ke **Supabase (PostgreSQL)** dan menarik pembaruan terbaru dari *cloud*.

### Pemanfaatan Native Web APIs
- **Screen Wake Lock API:** Menjaga layar ponsel tetap menyala selama sesi fokus belajar 25 menit berlangsung.
- **Vibration API:** Memberikan umpan balik getar (*haptic*) ringan pada interaksi penting (pada perangkat yang mendukung).
- **Timestamp Timer (`Date.now()`):** Menghitung selisih waktu aktual agar durasi Pomodoro tetap akurat meski browser membatasi *background timer*.
- **File & Blob Download API:** Menghasilkan unduhan cadangan data tugas (`.json`) dan file jadwal kalender (`.ics`) langsung dari browser.

---

## Skema Basis Data

Struktur data lokal (**IndexedDB**) diselaraskan dengan 4 tabel inti di **Supabase (PostgreSQL)**. Seluruh tabel *cloud* wajib mengaktifkan **Row Level Security (RLS)** agar akses baca, tambah, ubah, dan hapus hanya berlaku pada data milik pengguna yang sedang login.

| Nama Tabel | Peran Utama | Cakupan Data |
| :--- | :--- | :--- |
| `user_profiles` | Profil & preferensi pengguna | Identitas dasar akun dan pengaturan preferensi aplikasi |
| `subjects` | Daftar mata kuliah | Nama mata kuliah dan warna identitas (`SUBJECT_COLORS`) |
| `tasks` | Tugas kuliah & prioritas | Informasi tugas, jenis, tingkat kesulitan, tenggat, status selesai, subtugas, dan `sync_status` |
| `focus_sessions` | Riwayat sesi fokus Pomodoro | Catatan sesi belajar 25 menit beserta keterkaitannya dengan waktu pelaksanaan |

> **Catatan keamanan:** Jangan pernah menyimpan *service role key* Supabase di sisi klien. Gunakan hanya *anon/public key* (`VITE_SUPABASE_ANON_KEY`) yang dibatasi secara ketat oleh kebijakan RLS di PostgreSQL.

---

## Kelebihan & Keterbatasan

### Kelebihan
- **Ringan & Cepat:** Tanpa *framework* UI berat sehingga ukuran *bundle* kecil dan waktu muat singkat di perangkat spesifikasi menengah ke bawah.
- **Tangguh Tanpa Internet:** Pendekatan *local-first* dengan IndexedDB + Workbox + ikon SVG lokal menjamin aplikasi tetap berfungsi penuh saat *offline*.
- **Terfokus pada Konteks Akademik:** Fitur *Smart Priority*, atribut mata kuliah, tingkat kesulitan, subtugas, dan Pomodoro terintegrasi dalam satu alur kerja.
- **Bebas *Vendor Lock-in* Data:** Pengguna dapat mencadangkan data kapan saja via JSON atau memindahkan tenggat ke aplikasi kalender lewat `.ics`.
- **Siap Lintas Perangkat:** Sinkronisasi Supabase + RLS memungkinkan keamanan akses data di multi-perangkat.

### Keterbatasan Saat Ini
- **Dukungan Browser Berbeda untuk Web API:** *Screen Wake Lock API* dan *Vibration API* tidak selalu didukung penuh di seluruh browser/perangkat (misalnya pembatasan tertentu pada Safari iOS).
- **Belum Ada Notifikasi *Push* Latar Belakang:** Pengingat otomatis dan efek suara akhir sesi fokus belum terintegrasi penuh (masuk ke *roadmap*).
- **Metode Login Tunggal:** Saat ini autentikasi *cloud* baru mendukung login berbasis email, belum mencakup penyedia OAuth pihak ketiga.
- **Resolusi Konflik Dasar:** Pengeditan tugas yang sama secara bersamaan di dua perangkat saat keduanya *offline* masih memerlukan penguatan mekanisme resolusi konflik lanjutan.

---

## Cara Memasang di Ponsel

Pasang **TUGANTARA** ke layar utama ponsel agar terbuka dalam mode layar penuh (*standalone*) layaknya aplikasi native.

### Android (Google Chrome)
1. Buka [tugantara-pwa.vercel.app](https://tugantara-pwa.vercel.app) melalui Google Chrome.
2. Ketuk tombol **Instal Aplikasi ke Layar Utama** pada menu **Pengaturan** di dalam aplikasi, atau ketuk ikon titik tiga (`⋮`) di pojok kanan atas browser.
3. Pilih **Tambahkan ke layar utama** / **Instal aplikasi**, lalu konfirmasi.
4. Jalankan aplikasi langsung dari ikon **TUGANTARA** di layar utama.

### iOS (Safari)
1. Buka [tugantara-pwa.vercel.app](https://tugantara-pwa.vercel.app) melalui Safari.
2. Ketuk ikon **Bagikan** (*Share*) di bilah alat bawah.
3. Gulir ke bawah, pilih **Tambahkan ke Layar Utama** (*Add to Home Screen*), lalu ketuk **Tambah**.
4. Jalankan aplikasi langsung dari ikon **TUGANTARA** di layar utama.

---

## Struktur Direktori

```text
TUGANTARA/
├── docs/
│   └── screenshots/
│       ├── dashboard.png     # Tangkapan layar dasbor progres
│       ├── tasks.png         # Tangkapan layar daftar tugas
│       ├── pomodoro.png      # Tangkapan layar sesi fokus
│       └── settings.png      # Tangkapan layar pengaturan & tema
├── public/
│   └── icons/
│       ├── icon-192.png      # Ikon aplikasi PWA 192x192 px
│       └── icon-512.png      # Ikon aplikasi PWA 512x512 px
├── src/
│   ├── js/
│   │   ├── app.js            # Logika utama antarmuka & Native Web APIs
│   │   ├── db.js             # Pengelolaan IndexedDB (tugantara_db v2)
│   │   └── sync.js           # Sinkronisasi antrean sync_status ke Supabase
│   ├── main.js               # Entry point & registrasi Service Worker
│   └── style.css             # Gaya mobile-first & CSS Variables (data-theme)
├── .env.example              # Contoh template variabel lingkungan Supabase
├── .gitignore                # Daftar file/folder yang diabaikan Git (termasuk .env)
├── index.html                # Kerangka dokumen utama & metadata PWA
├── package.json              # Dependensi proyek dan skrip npm
└── vite.config.js            # Konfigurasi Vite dan Workbox PWA
```

---

## Instalasi & Menjalankan Lokal

### Prasyarat
- **Node.js** (versi LTS direkomendasikan) & **npm**
- **Git**
- Akun & proyek **Supabase** (opsional jika hanya menguji mode lokal *offline*, wajib untuk fitur autentikasi & sinkronisasi *cloud*)

### Langkah Menjalankan

```bash
# 1. Clone repositori
git clone [https://github.com/rendika233/TUGANTARA.git](https://github.com/rendika233/TUGANTARA.git)
cd TUGANTARA

# 2. Instal seluruh dependensi
npm install

# 3. Siapkan file environment variables
# Salin .env.example menjadi .env (Windows PowerShell: Copy-Item .env.example .env)
cp .env.example .env
```

Isi file `.env` dengan kredensial proyek Supabase milikmu:

```env
VITE_SUPABASE_URL=[https://proyek-anda.supabase.co](https://proyek-anda.supabase.co)
VITE_SUPABASE_ANON_KEY=isi_dengan_anon_public_key_supabase
```

> Pastikan file `.env` sudah tercantum di `.gitignore` agar tidak pernah ikut terunggah ke repositori publik.

Setelah konfigurasi tabel (`user_profiles`, `subjects`, `tasks`, `focus_sessions`) dan kebijakan RLS di Supabase aktif, jalankan perintah berikut:

```bash
# 4. Jalankan server pengembangan (development)
npm run dev

# 5. Bangun versi produksi (output ke folder dist/)
npm run build

# 6. Pratinjau hasil build produksi (termasuk Service Worker)
npm run preview
```

---

## Skenario Pengujian

Checklist singkat untuk memverifikasi seluruh fitur inti setelah *build* atau *deploy*:

| Skenario | Langkah Pengujian | Hasil yang Diharapkan |
| :--- | :--- | :--- |
| **Caching Offline** | Buka aplikasi sekali saat *online*, aktifkan **Mode Pesawat**, lalu muat ulang halaman | Aplikasi tetap terbuka normal dan seluruh ikon SVG tampil tajam |
| **CRUD Saat Offline** | Tambah tugas baru dan centang subtugas dalam kondisi tanpa internet | Data tersimpan instan di IndexedDB (`tugantara_db`) dan bertahan saat *refresh* |
| **Sinkronisasi Cloud** | Nonaktifkan **Mode Pesawat** saat pengguna login | Perubahan di antrean `sync_status` otomatis tersinkronisasi ke Supabase |
| **Smart Priority** | Buat tugas dengan tenggat kemarin, besok, dan minggu depan | Tugas otomatis terkelompok ke `Terlambat`, `Mendesak`, dan `Terkendali` |
| **Pomodoro & Wake Lock** | Jalankan timer 25 menit lalu pindah tab / biarkan ponsel diam | Timer tetap akurat berbasis `Date.now()` dan layar tidak langsung redup |
| **Portabilitas Data** | Klik ekspor JSON, hapus data uji, lalu impor kembali & uji ekspor `.ics` | Seluruh tugas pulih utuh dan file `.ics` dapat dibuka di aplikasi kalender |

---

## Deployment ke Vercel

1. Unggah repositori **TUGANTARA** ke GitHub.
2. Masuk ke dasbor **Vercel**, pilih **Add New → Project**, lalu impor repositori ini.
3. Pastikan *Framework Preset* terdeteksi sebagai **Vite** dengan *Build Command* `npm run build` dan *Output Directory* `dist`.
4. Buka bagian **Environment Variables**, lalu tambahkan:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Klik **Deploy**. Setiap *push* ke branch utama akan otomatis memicu pembaruan produksi (*auto-deployment*).
6. Pastikan domain produksi Vercel juga sudah didaftarkan pada pengaturan URL autentikasi (**Site URL / Redirect URLs**) di dasbor **Supabase Auth**.

---

## Roadmap & Riwayat Versi

### Riwayat Versi
- **`v2.0.0` (Branch `feat/cloud-sync` → Produksi):** Migrasi penyimpanan lokal ke **IndexedDB (`tugantara_db`, v2)** dengan antrean `sync_status`, integrasi **Supabase (PostgreSQL)**, **Supabase Auth (Email)**, **Row Level Security (RLS)**, tema gelap/terang (`data-theme`), dan ikon SVG lokal kustom.
- **`v1.0.0`:** Rilis awal PWA *offline-first* berbasis `localStorage`, *Smart Priority*, timer Pomodoro 25 menit, serta ekspor/impor JSON & `.ics`.

### Rencana Pengembangan Selanjutnya
- [x] Migrasi ke IndexedDB (`tugantara_db`, v2) dan antrean sinkronisasi lokal
- [x] Integrasi autentikasi email & sinkronisasi *cloud* Supabase + RLS
- [x] Tema terang/gelap (`data-theme`) & ikon SVG lokal kustom
- [ ] Integrasi **Web Audio API** dan **Notification API** untuk suara & pengingat sesi fokus
- [ ] Dukungan metode login **OAuth** (selain email)
- [ ] Penguatan strategi resolusi konflik sinkronisasi multi-perangkat
- [ ] Pengemasan lanjutan ke format **APK Android** menggunakan **TWA / PWABuilder** atau **Capacitor (+ GitHub Actions)**

---

## Lisensi

Proyek ini dikembangkan untuk keperluan akademik pada mata kuliah **Pemrograman Bergerak** di Program Studi **S1 Teknik Informatika, Universitas PGRI Madiun**, serta dapat dimanfaatkan sebagai referensi pembelajaran.

Jika menggunakan lisensi terbuka, silakan sesuaikan dengan file `LICENSE` pada repositori (misalnya **MIT License**).

---

<div align="center">
  <p>Dibuat oleh <strong>Rendika Afriano</strong> (@rendika233) • Universitas PGRI Madiun</p>
  <p>
    <a href="https://tugantara-pwa.vercel.app">Demo Aplikasi</a> •
    <a href="https://www.figma.com/design/VdcEAyRLWZGnCSh2klWvqq/Tugantara?node-id=0-1&t=QFJFxSrKQRZf5MFd-1">Figma</a> •
    <a href="https://github.com/rendika233/TUGANTARA">GitHub</a>
  </p>
</div>
