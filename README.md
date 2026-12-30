# 0210_API_StudioBook

Backend REST API untuk aplikasi Android **StudioBook** berbasis **Node.js (Express)**, **MySQL (XAMPP)**, dan autentikasi **JWT (Access Token + Refresh Token Rotation)**.

Repository ini digunakan sebagai bagian dari **Project Akhir Mata Kuliah Pengembangan Aplikasi Mobile (PAM) 2026** oleh **Alfilla Deo Ramadanu** (NIM: `20240140210`, Kelas B - Teknologi Informasi, Universitas Muhammadiyah Yogyakarta).

- **Repository Mobile (Android Jetpack Compose):** [deoramadanu/0210_StudioBook](https://github.com/deoramadanu/0210_StudioBook)
- **Dokumen SRS (v1.0 Final):** [SRS StudioBook - Google Docs](https://docs.google.com/document/d/1cH5uK-r65YppjXJ3IA9fmv4UPfXlLdFj/edit?usp=sharing&ouid=103894771429013311323&rtpof=true&sd=true)

## Teknologi & Arsitektur

- **Runtime & Framework:** Node.js + Express (`express`, `cors`, `dotenv`)
- **Database Relasional:** MySQL / MariaDB (XAMPP) dengan driver `mysql2/promise` (6 tabel saling terhubung sesuai Kamus Data & RAT SRS v1.0)
- **Keamanan & Auth:** Password hashing `bcryptjs` + JWT `jsonwebtoken` (*Access Token* & *Refresh Token* dengan rotasi dan pencabutan sesi di tabel `refresh_tokens`)
- **Aturan Bisnis Server-Side:**
  - Registrasi publik (`POST /api/auth/register`) selalu menetapkan role `USER`; akun `ADMIN` dikelola terkontrol melalui database/seed.
  - Anti-bentrok spesifik pada kombinasi `UNIQUE (studio_id, booking_date, time_slot)` (mengembalikan HTTP `409 Conflict` jika bentrok; studio lain pada jam yang sama tetap dapat dipesan).
  - Pembayaran transfer bersifat **non-refundable** (status hanya `Pending` atau `Confirmed`).
  - **Auto-Purge** otomatis menghapus jadwal booking yang sudah melewati tanggal dan jam selesai (dijalankan saat akses booking dan secara berkala setiap 5 menit).

## Skema Database MySQL (6 Tabel)

Seluruh struktur tabel didefinisikan di [`sql/schema.sql`](sql/schema.sql) sesuai Kamus Data Bab 6.3 SRS v1.0:

1. `users` - Akun pengguna (`USER` dan `ADMIN`) dengan `password_hash` bcrypt.
2. `refresh_tokens` - Penyimpanan hash refresh token untuk rotasi sesi JWT (`ON DELETE CASCADE`).
3. `studios` - Katalog ruang studio musik (kapasitas, tarif per jam, fasilitas, status).
4. `equipment` - Katalog alat musik tambahan (kategori, tarif per sesi, stok, status).
5. `bands` - Profil band milik pengguna (`user_id` FK -> `users.id`).
6. `bookings` - Transaksi penyewaan studio & tracking slot jadwal dengan `UNIQUE KEY uq_studio_date_slot (studio_id, booking_date, time_slot)`.

## Cara Menjalankan Lokal (XAMPP MySQL)

1. **Jalankan XAMPP Control Panel**, lalu klik **Start** pada **Apache** dan **MySQL**.
2. Buka **phpMyAdmin** di browser (`http://localhost/phpmyadmin`), pilih menu **Import**, lalu pilih file [`sql/schema.sql`](sql/schema.sql) dan klik **Import / Go** (database `studiobook_db` beserta 6 tabel otomatis dibuat).
3. Salin file konfigurasi lingkungan (jika file `.env` belum ada):
   ```powershell
   copy .env.example .env
   ```
   *(Konfigurasi default sudah disesuaikan untuk XAMPP MySQL: `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_USER=root`, `DB_PASSWORD=` kosong, `DB_NAME=studiobook_db`.)*
4. Install dependensi Node.js:
   ```powershell
   npm install
   ```
5. Jalankan seed data awal (akun Admin, User demo, 2 Studio, 3 Alat Musik, 2 Profil Band):
   ```powershell
   npm run seed
   ```
6. Jalankan server REST API:
   ```powershell
   npm start
   ```
7. Uji koneksi database melalui browser di `http://localhost:3000/api/health` (harus mengembalikan `"status": "ok"` dan `"database": "connected"`).
   - **Koneksi dari Android Emulator (bebas Firewall):** jalankan `adb reverse tcp:3000 tcp:3000`, lalu gunakan `http://127.0.0.1:3000/api/` di `RetrofitClient.kt`.
8. *(Opsional)* Jalankan uji otomatis end-to-end 17 skenario API (di tab terminal baru saat server aktif):
   ```powershell
   npm test
   ```

## Akun Demo (Hasil `npm run seed`)

| Role | Email | Password |
| :--- | :--- | :--- |
| `ADMIN` | `admin@studiobook.id` | `admindeo2026` |
| `ADMIN` | `admin.studiobook@gmail.com` | `admindeo2026` |
| `USER` | `alfilla@studiobook.id` | `user123` |

## Daftar Endpoint REST API

### Auth & User
| Method | Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Publik | Cek status server & koneksi MySQL |
| `POST` | `/api/auth/register` | Publik | Registrasi akun `USER` baru + terbitkan JWT |
| `POST` | `/api/auth/login` | Publik | Login `USER` / `ADMIN` + terbitkan Access & Refresh Token |
| `POST` | `/api/auth/refresh` | Publik | Rotasi Refresh Token untuk memperbarui Access Token (401) |
| `POST` | `/api/auth/logout` | Publik | Cabut Refresh Token di database |
| `GET` | `/api/users/me` | Auth | Ambil profil pengguna yang sedang login |

### CRUDS 1 - Studios (`/api/studios`)
| Method | Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/studios?q=` | Auth | Daftar & pencarian ruang studio |
| `POST` | `/api/studios` | `ADMIN` | Tambah ruang studio baru |
| `PUT` | `/api/studios/:id` | `ADMIN` | Ubah detail atau status ketersediaan studio |
| `DELETE` | `/api/studios/:id` | `ADMIN` | Hapus ruang studio |

### CRUDS 2 - Equipment (`/api/equipment`)
| Method | Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/equipment?q=` | Auth | Daftar & pencarian alat musik tambahan |
| `POST` | `/api/equipment` | `ADMIN` | Tambah alat musik baru |
| `PUT` | `/api/equipment/:id` | `ADMIN` | Ubah detail/stok/status alat musik |
| `DELETE` | `/api/equipment/:id` | `ADMIN` | Hapus alat musik |

### CRUDS 3 - Bookings (`/api/bookings`)
| Method | Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bookings?q=` | Auth | Auto-purge jadwal kadaluarsa, lalu tampilkan/cari jadwal aktif |
| `POST` | `/api/bookings` | Auth | Buat booking baru (validasi anti-bentrok & konfirmasi transfer non-refundable) |
| `PATCH` | `/api/bookings/:id/status` | `ADMIN` | ACC transfer (`Pending` -> `Confirmed`) |
| `DELETE` | `/api/bookings/:id` | `ADMIN` | Hapus jadwal booking |

### CRUDS 4 - Band Profiles (`/api/bands`)
| Method | Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bands?q=` | Auth | Daftar & pencarian profil band (milik user sendiri, atau semua untuk Admin) |
| `POST` | `/api/bands` | Auth | Tambah profil band baru |
| `PUT` | `/api/bands/:id` | Owner / `ADMIN` | Perbarui profil band |
| `DELETE` | `/api/bands/:id` | Owner / `ADMIN` | Hapus profil band |

## Progress Mingguan (Weekly Progress)

### Minggu 4 (20 Desember 2026) - Pembangunan Backend REST API & Database MySQL
- **Inisialisasi Proyek & Koneksi MySQL** (`ce246a4`, `e1be9db`): Setup Node.js Express (`package.json`, `.gitignore`, `.env.example`) dan konfigurasi connection pool `mysql2/promise` (`src/config/db.js`) untuk XAMPP MySQL.
- **Skema Database 6 Tabel & Seed Data** (`603a36c`, `3631a24`): Pembuatan `sql/schema.sql` (6 tabel relasional sesuai Kamus Data & RAT SRS v1.0 beserta `UNIQUE KEY uq_studio_date_slot`) dan script `src/seed.js` dengan password ter-hash `bcryptjs`.
- **Middleware Keamanan JWT & Utilitas Auto-Purge** (`fcec148`, `9bd189a`): Implementasi verifikasi Bearer JWT (`authenticateToken`), kontrol akses peran (`requireAdmin`), dan pembersihan otomatis jadwal kadaluarsa (`src/utils/autoPurge.js`).
- **Implementasi Seluruh Endpoint REST API** (`84a099e`, `69c3e84`, `7b02c4f`, `f4d79a4`, `56cdeb2`, `700934a`, `a4c2839`): Pembangunan endpoint Auth (Register, Login, Refresh Rotation, Logout, `/users/me`), CRUDS Studios, CRUDS Equipment, CRUDS Bookings (anti-bentrok 409, non-refundable, ACC Admin, Auto-Purge), CRUDS Bands, entry point Express (`src/index.js`) dengan `/api/health`, serta dokumentasi `README.md`.

### Minggu 5 (27 Desember 2026) - Pengujian Otomatis End-to-End API
- **Suite Uji Otomatis End-to-End 17 Skenario** (`0fbe724`, `ffed59b`, `897c2ae`): Penambahan `scripts/test-api.js` dan skrip `npm test` untuk memverifikasi secara otomatis koneksi MySQL `/api/health`, Register `USER`, Login `ADMIN`, rotasi Refresh Token, verifikasi Bearer JWT `/users/me`, CRUDS penuh Studios/Equipment/Bands/Bookings, proteksi anti-bentrok `409 Conflict`, proteksi otorisasi Admin `403 Forbidden`, serta pencabutan token setelah Logout (`401`).

### Minggu 6 (30 Desember 2026) - Hardening Validasi Server & Verifikasi Live Emulator
- **Validasi Ketat Nomor Kontak & Tanggal/Slot Lewat** (`7760e11`, `fc812bd`): Penambahan validasi regex 9-15 digit angka untuk `contactPhone` pada endpoint `/api/bands` serta penolakan otomatis (`HTTP 400`) pada `POST /api/bookings` jika tanggal atau jam slot sudah lewat. Teruji live end-to-end dengan aplikasi Android `0210_StudioBook` di emulator `HP NENEKKU API 37.2` dan lulus 17/17 tes otomatis `npm test`.
