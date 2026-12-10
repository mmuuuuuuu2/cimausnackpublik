-- CIMAU SNACK, migrasi 006: akses baca daftar metode pembayaran untuk tim operasional.
-- Admin yang mengelola pesanan, transaksi, dan pengiriman perlu memilih metode pembayaran
-- tanpa harus memiliki akses ke seluruh menu Pengaturan. Ubah tetap hanya lewat menu Pengaturan.
drop policy if exists adm_select_ops on public.payment_methods;
create policy adm_select_ops on public.payment_methods for select to authenticated
  using (public.app_can('pesanan', 'view') or public.app_can('transaksi', 'view') or public.app_can('pengiriman', 'view'));
