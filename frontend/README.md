# Frontend - Ruang Isyarat

Antarmuka Next.js untuk prototipe translasi dua arah SIBI dan Bahasa Indonesia, mengikuti tiga jenis pengguna pada RPP: pengguna bahasa isyarat, pengguna umum, dan admin.

## Menjalankan

Jalankan perintah dari folder `frontend/`.

```sh
npm ci
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000). Perintah pemeriksaan dan produksi:

```sh
npm run lint
npm run build
npm start
```

## Halaman

| URL | Tampilan |
| --- | --- |
| `/` | Halaman masuk |
| `/login` | Form masuk terhubung ke layanan autentikasi |
| `/register` | Pendaftaran pengguna isyarat atau pengguna umum |
| `/dashboard/sign-language` | Kerangka kamera, hasil teks, visualisasi gestur, dan pengajuan sampel |
| `/dashboard/general` | Kerangka input teks/suara, visualisasi gestur, dan keluaran audio |
| `/dashboard/admin` | Ringkasan statistik penggunaan |
| `/dashboard/admin/samples` | Verifikasi sampel gestur |
| `/dashboard/admin/library` | Pustaka gestur |
| `/dashboard/admin/logs` | Log translasi |

Registrasi menyediakan peran pengguna isyarat dan pengguna umum. Akun admin dibuat oleh pengelola sistem.

## Struktur

```text
app/
  (auth)/login/                 Route masuk
  (auth)/register/              Route registrasi
  dashboard/sign-language/      Dashboard pengguna isyarat
  dashboard/general/            Dashboard pengguna umum
  dashboard/admin/              Dashboard admin
components/                     Shell dan komponen bersama
features/auth/                  Tampilan masuk dan registrasi
features/dashboard/             Tampilan per dashboard
hooks/                           Custom React hooks
lib/                             Utilitas frontend
services/                        Integrasi layanan/API
types/                           Tipe TypeScript bersama
```

`app/(auth)` adalah route group Next.js dan tidak menjadi bagian URL. Implementasi halaman dipisahkan dari file route agar layout dan fitur dapat digunakan kembali.

## Status Fitur

- Form masuk dan registrasi memanggil layanan autentikasi FastAPI. Sesi memakai cookie HttpOnly; shell dashboard memeriksa profil dan peran pengguna, sedangkan backend tetap menjadi penegak akses.
- Halaman dashboard dan sebagian besar aksi translasi masih berupa pratinjau. Statistik admin, tabel sampel, pustaka, dan log menggunakan data contoh; kontrol yang belum terhubung dinonaktifkan.
- Backend juga menyediakan health check, informasi model, dan endpoint prediksi. Endpoint prediksi belum dipakai untuk inferensi dari frontend.
- Komponen kamera dan avatar Three.js tetap tersedia di UI. Inferensi webcam ONNX dijalankan sebagai skrip ML lokal, bukan melalui frontend.
- Unggah dan verifikasi sampel, translasi suara/teks, STT/TTS, statistik, dan log belum terhubung ke alur data backend di frontend.
- Model aktif saat ini mengenali 24 alfabet statis: A-I dan K-Y. J dan Z memerlukan gerakan dan tidak termasuk.

## Sistem visual

- Tipografi menggunakan Roboto Condensed. `MantineProvider` dan palet tema dikonfigurasi di `app/layout.tsx`.
- Kanvas terang `#F4F7F3`, teks utama `#10231E`, dan teks pendamping `#34473F`; evergreen utama `#005047`, sidebar gelap `#062F2A`, merah bata `#8C2F24`, dan amber `#F4C95D`.
- Shell admin menggunakan Mantine `AppShell.Navbar` dan `NavLink`. Dashboard, verifikasi, pustaka, serta log dibangun dengan komponen seperti `Paper`, `Tabs`, `Table`, `Badge`, `Progress`, `RingProgress`, `Pagination`, dan kontrol formulir Mantine.
- Kartu tabel admin memakai border dan sudut membulat; header tabel evergreen gelap dengan teks putih, sedangkan baris terpilih memakai mint. Arah isyarat memakai evergreen dan arah suara memakai merah bata.
- Aturan khusus untuk layout responsif dan tampilan fitur tetap berada di `app/design.css`, `app/chat.css`, dan `app/globals.css`; aturan ini melengkapi komponen Mantine, bukan mengganti komponen kontrolnya.
- Komponen kamera dan avatar Three.js tetap dipertahankan. Komponen UI utama untuk autentikasi, shell, percakapan, pairing, dan halaman admin menggunakan Mantine.
- Frontend Docker menyimpan salinan `package-lock.json` di volume `node_modules`; saat container mulai, dependensi diinstal ulang otomatis bila lockfile berubah. Ini mencegah volume Docker lama kehilangan paket UI baru seperti `@mantine/core`.
- Pasangan teks utama `#10231E` pada kanvas `#F4F7F3`, teks putih pada evergreen `#005047`, dan teks putih pada merah bata `#8C2F24` melebihi rasio kontras 7:1. Amber dipakai untuk penanda non-teks.
- Palet menargetkan WCAG AAA untuk pasangan warna utama; verifikasi menyeluruh untuk seluruh status, kontrol, browser, dan viewport tetap memerlukan audit aksesibilitas terpisah.
