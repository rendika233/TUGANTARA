https://www.figma.com/design/VdcEAyRLWZGnCSh2klWvqq/Tugantara?node-id=0-1&t=QFJFxSrKQRZf5MFd-1

<div align="center">
  <h1>TUGANTARA</h1>
  <p><strong>Aplikasi Manajemen Tugas Kuliah Berbasis Progressive Web App (PWA)</strong></p>
  <p>Ringan • 100% Offline-First • Tanpa Instalasi Play Store</p>

  <p>
    <a href="https://tugantara-pwa.vercel.app"><strong>Buka Demo Aplikasi (Live)</strong></a> •
    <a href="#fitur-unggulan">Fitur Unggulan</a> •
    <a href="#cara-memasang-di-ponsel">Cara Pasang di HP</a> •
    <a href="#arsitektur--teknologi">Teknologi</a>
  </p>
</div>

---

## Tentang Proyek

**TUGANTARA** adalah aplikasi manajemen tugas kuliah berbasis **Progressive Web App (PWA)** yang dirancang khusus untuk mahasiswa. Berbeda dari aplikasi catatan biasa yang sering kali terlalu ramai dan tidak memiliki konteks perkuliahan, TUGANTARA menghadirkan antarmuka *mobile-first* yang tenang, terstruktur, dan fokus pada tenggat waktu akademik.

Aplikasi ini menggunakan arsitektur **Local-First / Offline-First**, sehingga mahasiswa dapat mencatat tugas, memantau prioritas, dan menjalankan sesi belajar kapan saja—bahkan saat ponsel berada dalam **Mode Pesawat** atau di area kampus yang minim sinyal.

### Identitas Pengembang
| Keterangan | Detail |
| :--- | :--- |
| **Nama Mahasiswa** | Rendika Afriano |
| **NIM** | 2305101105 |
| **Program Studi** | S1 Teknik Informatika — Universitas PGRI Madiun |
| **Mata Kuliah** | Pemrograman Bergerak |
| **Tautan Produksi** | [https://tugantara-pwa.vercel.app]([https://tugantara-pwa.vercel.app](https://tugantara-rendika-pwv5.vercel.app)) |

---

## Fitur Unggulan

- **Dasbor Progres Mingguan**
  Menampilkan tanggal dinamis hari ini, persentase penyelesaian tugas, ringkasan statistik (*Total, Selesai, Sisa*), dan daftar tugas terdekat agar pengguna langsung melihat kondisi akademiknya dalam sekali pandang.
- **Pencatatan Tugas dengan Konteks Perkuliahan**
  Setiap tugas dilengkapi atribut **Mata Kuliah**, **Jenis Tugas** (*Praktikum, Laporan, Proyek UI/UX, Latihan Soal, Presentasi*), **Tingkat Kesulitan** (*Mudah, Sedang, Sulit*), serta **Daftar Langkah Pengerjaan (*Subtasks*)**.
- **Klasifikasi Prioritas Otomatis (*Auto-Urgency*)**
  Pengguna tidak perlu mengatur label prioritas secara manual. Sistem otomatis menghitung sisa waktu tenggat dan membagi tugas aktif ke dalam tiga kelompok:
  - **Terlambat** — Tugas yang melewati batas waktu pengumpulan.
  - **Mendesak (≤ 2 Hari)** — Tugas dengan tenggat besok atau dalam 2 hari ke depan.
  - **Terkendali (> 2 Hari)** — Tugas dengan waktu pengerjaan yang masih leluasa.
- **Sesi Fokus Belajar 25 Menit (Pomodoro)**
  Dilengkapi *timer* fokus di halaman detail tugas untuk menjaga konsentrasi pengerjaan, lengkap dengan pengunci layar otomatis agar ponsel tidak meredup selama belajar.
- **100% Berjalan Offline & Cadangan Data JSON**
  Seluruh data tersimpan aman di memori perangkat tanpa ketergantungan pada koneksi internet maupun server eksternal, disertai fitur **Ekspor & Impor JSON** untuk mencadangkan atau memindahkan data antarperangkat.

---

## Cara Memasang di Ponsel (Android / iOS)

Anda dapat memasang **TUGANTARA** langsung ke layar utama ponsel sehingga berjalan layar penuh (*standalone*) layaknya aplikasi bawaan:

1. Buka tautan **[https://tugantara-pwa.vercel.app](https://tugantara-pwa.vercel.app)** melalui **Google Chrome** (Android) atau **Safari** (iOS).
2. **Untuk Android:** Ketuk tombol **Install Aplikasi ke Layar Utama** pada menu *Pengaturan* di dalam aplikasi, atau ketuk ikon titik tiga (`⋮`) di pojok kanan atas Chrome $\rightarrow$ pilih **Tambahkan ke layar utama / Instal aplikasi**.
3. **Untuk iOS (Safari):** Ketuk ikon **Bagikan (*Share*)** di bilah bawah $\rightarrow$ pilih **Tambahkan ke Layar Utama (*Add to Home Screen*)**.
4. Buka aplikasi melalui ikon **TUGANTARA** yang muncul di layar utama ponsel Anda.

---

## Arsitektur & Teknologi

Aplikasi ini dibangun menggunakan tumpukan teknologi web modern yang ringan agar waktu muat instan dan hemat memori perangkat:

| Komponen | Teknologi yang Digunakan | Peran dalam Aplikasi |
| :--- | :--- | :--- |
| **Build Tool** | Vite (`v8.4.0`) | Mengompilasi dan memadatkan aset produksi ke folder `dist/`. |
| **Antarmuka & Logika** | HTML5, CSS3, Vanilla JS (ES6+) | Arsitektur *Single Page Application* (SPA) 6 layar dengan sanitasi input (`escapeHTML`). |
| **Mesin PWA & Offline** | `vite-plugin-pwa` & Google Workbox | Menghasilkan `manifest.webmanifest` dan *Service Worker* untuk *caching* aset otomatis. |
| **Penyimpanan Data** | Web Storage API (`localStorage`) | Menyimpan daftar tugas dan pengaturan secara persisten di perangkat (`navigator.storage.persist()`). |
| **Integrasi Perangkat** | Native Web APIs | Memanfaatkan fitur perangkat keras ponsel secara langsung (rincian di bawah). |

### Pemanfaatan Native Web APIs
- **Screen Wake Lock API:** Menjaga layar ponsel tetap menyala selama *Sesi Fokus Belajar 25 Menit* aktif.
- **Web Share API:** Mengirimkan ringkasan detail tugas langsung ke WhatsApp, Telegram, atau aplikasi lain melalui menu berbagi bawaan ponsel.
- **Vibration API & Web Audio API:** Memberikan umpan balik getaran halus (*haptic*) dan nada pengingat sintetis saat tugas selesai atau timer habis.
- **File & Blob API:** Mengunduh jadwal pengingat H-1 ke kalender ponsel (`.ics`) dan mencadangkan data tugas (`.json`).

---

## Struktur Direktori

```text
TUGANTARA/
├── public/
│   └── icons/
│       ├── icon-192.png      # Ikon aplikasi PWA 192x192 px
│       └── icon-512.png      # Ikon aplikasi PWA 512x512 px
├── src/
│   ├── js/
│   │   └── app.js            # Logika SPA 6 layar, manajemen state, & Native Web APIs
│   ├── main.js               # Entry point aplikasi & registrasi Service Worker
│   └── style.css             # Sistem desain mobile-first & navigasi bawah
├── index.html                # Kerangka utama dokumen & metadata PWA
├── package.json              # Daftar dependensi dan skrip build
└── vite.config.js            # Konfigurasi Vite dan Workbox PWA


Menjalankan Proyek Secara Lokal
Jika ingin menjalankan atau memodifikasi kode sumber di komputer lokal:
# 1. Clone repositori ini
git clone [https://github.com/rendika233/Pemrograman_Bergerak.git](https://github.com/rendika233/Pemrograman_Bergerak.git)
cd Pemrograman_Bergerak

# 2. Instal seluruh dependensi
npm install

# 3. Jalankan mode pengembangan (development server)
npm run dev

# 4. Bangun versi produksi (production build)
npm run build
