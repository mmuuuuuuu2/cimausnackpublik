# CIMAU SNACK

Aplikasi web untuk mengelola bisnis snack CIMAU SNACK dan menerima pesanan pelanggan. Satu proyek berisi dua bagian:

- **Website pelanggan** (tanpa akun): katalog, detail produk, keranjang, checkout, pelacakan pesanan lewat tautan khusus, kebijakan, kontak.
- **Dashboard admin** (Owner, Admin, Staf): produk, pesanan, pembayaran, stok, produksi, pembelian, pengiriman, komplain, keuangan, laporan, konten website, pengaturan.

Dipasang sebagai PWA (bisa ditambahkan ke layar utama, shell aplikasi tetap terbuka saat koneksi putus). Data bisnis selalu dibaca dari server, tidak disimpan offline.

## Teknologi

React 18, TypeScript, Vite 6, Tailwind CSS, React Router, TanStack Query, vite-plugin-pwa, Lucide Icons, Supabase (Auth, PostgreSQL, Storage, satu Edge Function), hosting Netlify.

## Rute

| Alamat | Isi |
|---|---|
| `/` | Login admin (email dan PIN 6 angka) |
| `/admin/dashboard`, `/produk`, `/kategori`, `/pesanan`, `/transaksi`, `/stok`, `/produksi`, `/supplier`, `/pembelian`, `/customer`, `/pengiriman`, `/komplain`, `/keuangan`, `/laporan`, `/konten`, `/pengaturan` | 16 modul admin, semuanya berawalan `/admin/` |
| `/katalog`, `/produk/:slug`, `/keranjang`, `/checkout` | Belanja |
| `/pesanan/:token`, `/pesanan` | Lacak pesanan, cari pesanan |
| `/kebijakan`, `/kontak` | Informasi |

## Struktur folder

```
src/
  lib/            klien Supabase, auth, keranjang, format, ekspor, PDF invoice
  components/     UI dasar, CrudPage, layout admin dan pelanggan
  pages/shop/     halaman pelanggan
  pages/admin/    modul admin
supabase/
  migrations/     001 sampai 007, jalankan berurutan
  functions/admin-login/   Edge Function login dengan penguncian
  optional/       hook verifikasi password (opsional, belum diuji)
public/brand, public/icons   aset resmi CIMAU SNACK
seed-assets/      QRIS resmi untuk diunggah lewat Pengaturan
scripts/test-sql.mjs         pengujian database (npm run test:sql)
```

## Cara kerja inti

- **Harga dihitung di server.** Keranjang hanya menyimpan varian dan jumlah. Fungsi `calc_quote` menghitung harga bertingkat, harga grup pelanggan, promo, dan biaya tambahan pembayaran. `create_order` menghitung ulang dan menyimpan snapshot harga, HPP, dan metode bayar, sehingga perubahan harga kemudian tidak mengubah pesanan lama.
- **Pesanan tidak ganda.** Setiap checkout membawa kunci idempotensi. Pesanan yang sama dikirim dua kali menghasilkan satu pesanan.
- **Keamanan di database.** Row Level Security aktif di semua tabel. Peran dibaca dari tabel `admin_users`, bukan dari metadata pengguna. Tulis ke tabel sensitif hanya lewat fungsi `security definer`. Pelanggan anonim hanya boleh memanggil fungsi publik yang terdaftar.
- **Biaya tambahan pembayaran** dikonfigurasi per metode (nominal atau persen, produk dan ongkir terpisah, minimum dan maksimum). Pada tampilan dan invoice selalu bernama "Biaya tambahan pembayaran".
- **Invoice** minimal, dengan invoice pengiriman terpisah. Catatan Penting selalu memuat "Harga belum termasuk ongkos kirim."
- **Laba:** omzet = subtotal dikurangi diskon pesanan ditambah penyesuaian disetujui (pesanan tidak dibatalkan). Laba kotor = omzet dikurangi HPP snapshot. Laba bersih = laba kotor ditambah biaya tambahan pembayaran dikurangi pengeluaran dan refund dibayar. Pembelian bahan dihitung sebagai arus kas, bukan beban.

## Perintah

```bash
npm install
npm run dev          # pengembangan
npm run typecheck
npm run build        # hasil di dist/
npm run test:sql     # menguji seluruh migrasi dan aturan bisnis (68 pemeriksaan)
```

## Yang perlu Anda ketahui sebelum dipakai

Hal-hal ini jujur belum atau tidak bisa diselesaikan dari dalam kode:

1. **Perbedaan alamat Supabase.** Blueprint menulis `https://uqgruvweaokdfuggbcfg.supabase.co`, sedangkan pesan instruksi menyebut `https://oqcprwrvfpmdsoheicmt.supabase.co`. Tidak ada yang ditanam di kode. Isi `VITE_SUPABASE_URL` dengan alamat project yang benar-benar Anda pakai.
2. **Kunci tidak ada di kode.** URL dan anon key hanya dibaca dari variabel lingkungan. Jangan pernah memakai `service_role` di frontend. Kunci itu hanya dipakai Edge Function di server Supabase.
3. **PIN 6 angka lemah.** Hanya ada 1.000.000 kombinasi. Penguncian 15 menit setelah 5 kali salah berlaku di server lewat Edge Function `admin-login`, tetapi siapa pun yang memanggil Supabase Auth langsung tidak ikut terkunci kecuali hook opsional di `supabase/optional` dipasang (belum diuji di project nyata). Gunakan PIN acak, jangan tanggal lahir, dan pertimbangkan password panjang untuk Owner.
4. **Pengaturan terjadwal** (harga atau aturan yang berlaku mulai tanggal tertentu) belum ada. Yang terjadwal hanya banner, pengumuman, dan promo.
5. **Foto packing** disimpan di bucket publik dengan nama acak (UUID). Siapa pun yang punya tautan persisnya bisa melihatnya.
6. **Harga grup pelanggan** bisa terlihat oleh orang yang menebak nomor telepon pelanggan di fitur kutipan harga. Risiko ini kecil tetapi nyata.
7. **Pengujian.** Lapisan database diuji otomatis. Frontend sudah lolos typecheck, build, dan uji klik dengan data tiruan, tetapi belum diuji terhadap project Supabase sungguhan, karena kredensial dan project Anda tidak bisa diakses dari sini. Lakukan satu putaran pesanan uji penuh (lihat panduan) sebelum menerima pelanggan.
8. **QRIS** tidak dibuat oleh aplikasi. Unggah gambar QRIS resmi (`seed-assets/Qris.jpg`) di Pengaturan, Pembayaran.
9. Pengiriman dicatat manual (kurir, resi, status). Tidak ada integrasi API kurir atau payment gateway.
