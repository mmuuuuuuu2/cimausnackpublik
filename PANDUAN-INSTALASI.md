# Panduan instalasi CIMAU SNACK

Perkiraan waktu: 30 sampai 45 menit. Anda butuh akun Supabase, akun GitHub, akun Netlify, dan Node.js 20 atau lebih baru untuk uji lokal.

## 1. Buat project Supabase

1. Masuk ke supabase.com, pilih **New project**, isi nama dan password database, pilih region terdekat (Singapore).
2. Setelah siap, buka **Project Settings, API**. Catat dua nilai: **Project URL** dan **anon public key**. Jangan salin `service_role`.
3. Buka **Authentication, Sign In / Providers**. Matikan **Allow new users to sign up**, pastikan provider Email aktif. Tidak ada pendaftaran publik.
4. Di **Authentication, Sign In / Providers, Email**, atur panjang password minimum ke 6.

## 2. Jalankan migrasi database

Buka **SQL Editor, New query**. Salin isi tiap berkas dari folder `supabase/migrations/` dan tekan Run, **berurutan**:

1. `001_schema.sql`
2. `002_security.sql`
3. `003_pricing_orders.sql`
4. `004_public_reports_storage.sql` (juga membuat bucket Storage dan kebijakan aksesnya)
5. `005_seed.sql`
6. `006_ops_access.sql`
7. `007_content_settings.sql`

Setiap berkas harus selesai tanpa galat sebelum lanjut. Bila ada galat, berhenti dan perbaiki, jangan lompat ke berkas berikutnya.

## 3. Periksa Storage

Buka **Storage**. Harus ada lima bucket:

| Bucket | Akses | Isi |
|---|---|---|
| `public-assets` | publik | foto produk, logo, banner, QRIS |
| `packing-photos` | publik | foto packing |
| `payment-proofs` | privat | bukti transfer pelanggan |
| `complaint-files` | privat | foto komplain |
| `documents` | privat | bukti pembelian dan dokumen |

Bucket privat dibuka lewat tautan bertanda tangan yang kedaluwarsa. Pelanggan hanya bisa mengunggah ke folder yang namanya sama dengan token pesanan miliknya.

## 4. Pasang Edge Function login

Login admin berjalan lewat fungsi `admin-login` agar penguncian 15 menit dihitung di server.

**Lewat dashboard:** **Edge Functions, Deploy a new function**, beri nama `admin-login`, tempel isi `supabase/functions/admin-login/index.ts`, nonaktifkan **Verify JWT**, lalu Deploy.

**Lewat CLI:**
```bash
npm i -g supabase
supabase login
supabase link --project-ref <ref-project-anda>
supabase functions deploy admin-login --no-verify-jwt
```

Fungsi memakai `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` yang disediakan Supabase otomatis di server. Anda tidak perlu mengisinya, dan kunci service_role tidak pernah masuk ke frontend.

## 5. Buat Owner pertama

1. **Authentication, Users, Add user, Create new user.** Isi email Owner dan PIN 6 angka sebagai password. Centang **Auto Confirm User**.
2. Di **SQL Editor** jalankan:
   ```sql
   select public.bootstrap_owner('email-owner@contoh.com');
   ```
   Fungsi ini hanya berhasil sekali, selama belum ada Owner. Setelah itu Owner menambah Admin dan Staf dari menu **Pengaturan, Pengguna dan peran** (akun tetap dibuat dulu di Authentication, Users).

## 6. Jalankan di komputer sendiri

```bash
npm install
cp .env.example .env.local
```

Isi `.env.local`:
```
VITE_SUPABASE_URL=https://<ref-project-anda>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
VITE_LOGIN_MODE=edge
```

Lalu `npm run dev` dan buka alamat yang tampil. Bila variabel belum diisi, aplikasi menampilkan layar petunjuk, bukan data palsu.

`VITE_LOGIN_MODE=direct` hanya untuk pengembangan lokal bila Edge Function belum dipasang. Jangan dipakai di produksi karena tanpa penguncian server.

Untuk membangun hasil akhir: `npm run build` (folder `dist/`).

## 7. Isi data awal lewat dashboard

Login di `/`, lalu:

1. **Pengaturan, Pembayaran:** tambah metode (bank, QRIS, dan seterusnya). Untuk QRIS, unggah `seed-assets/Qris.jpg`. Atur biaya tambahan pembayaran bila ada.
2. **Konten website, Identitas bisnis:** nama, WhatsApp, alamat, jam layanan. **Logo dan ikon:** unggah logo resmi dari `seed-assets/original` atau `public/brand`.
3. **Pengaturan, DP / Invoice / Pengiriman:** sesuaikan aturan.
4. **Kategori, Produk:** buat produk beserta varian, foto, harga bertingkat, dan resep (untuk HPP).
5. **Stok:** isi bahan dan kemasan, lalu **Supplier** dan **Pembelian** bila perlu.

## 8. Deploy ke Netlify

1. Buat repository GitHub dan unggah isi proyek (`.env.local` sudah diabaikan oleh `.gitignore`).
2. Di Netlify: **Add new site, Import an existing project**, pilih repository.
3. Pengaturan build sudah ada di `netlify.toml` (perintah `npm run build`, folder `dist`, Node 20, dan pengalihan SPA agar semua rute tetap terbuka saat di-refresh).
4. Buka **Site configuration, Environment variables**, tambahkan:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_LOGIN_MODE` = `edge`
5. **Deploys, Trigger deploy, Clear cache and deploy site.** Variabel `VITE_` ditanam saat build, jadi setiap perubahan nilainya perlu deploy ulang.

## 9. Domain

Di Netlify: **Domain management, Add a domain**, ikuti petunjuk DNS. HTTPS aktif otomatis. Domain utama menampilkan login admin; pelanggan memakai `/katalog`. Bila ingin pelanggan langsung masuk ke katalog, bagikan alamat `https://domain-anda/katalog`.

Di Supabase, **Authentication, URL Configuration**, isi Site URL dengan domain Anda.

## 10. Uji satu putaran sebelum dibuka

1. Buat produk uji, buka `/katalog` di ponsel, tambahkan ke keranjang, checkout.
2. Pastikan total di checkout sama dengan total di halaman pelacakan.
3. Unggah bukti bayar dari halaman pelacakan, lalu verifikasi di **Transaksi**.
4. Ubah status pesanan sampai selesai, unduh invoice, cek catatan "Harga belum termasuk ongkos kirim."
5. Cek **Dashboard**, **Keuangan**, dan **Laporan** terisi.
6. Salah memasukkan PIN 5 kali dan pastikan login terkunci 15 menit.
7. Hapus data uji sebelum menerima pelanggan.

## Pemecahan masalah

| Gejala | Penyebab umum |
|---|---|
| Layar "Konfigurasi belum lengkap" | Variabel `VITE_` belum diisi atau Netlify belum di-deploy ulang |
| Login selalu gagal | Akun belum dibuat di Authentication, belum dijalankan `bootstrap_owner`, atau Edge Function belum dipasang |
| "Anda tidak punya izin" | Peran tidak punya hak di menu itu; atur di Pengaturan, Pengguna dan peran |
| Katalog kosong | Belum ada produk berstatus aktif dan tampil |
| Unggah gambar gagal | Migrasi 004 belum dijalankan, atau file lebih dari 5 MB |
| Halaman 404 setelah refresh | `netlify.toml` tidak ikut terunggah |

## Keamanan

- Jangan membagikan `service_role` key, dan jangan menaruhnya di Netlify atau `.env`.
- Ganti PIN Owner secara berkala. PIN 6 angka mudah ditebak oleh program otomatis bila hook opsional tidak dipasang.
- Aktifkan backup di Supabase (paket berbayar punya backup harian) dan ekspor laporan penting secara berkala.
