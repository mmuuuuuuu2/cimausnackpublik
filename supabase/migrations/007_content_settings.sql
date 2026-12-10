-- CIMAU SNACK, migrasi 007: editor Konten Website boleh mengubah pengaturan tampilan publik.
-- Kunci lain (harga, DP, invoice, pengiriman, status website) tetap hanya untuk modul Pengaturan.

create policy settings_content_ins on public.settings for insert to authenticated
  with check (key in ('identity', 'assets', 'policies', 'delivery_public') and public.app_can('konten', 'edit'));
create policy settings_content_upd on public.settings for update to authenticated
  using (key in ('identity', 'assets', 'policies', 'delivery_public') and public.app_can('konten', 'edit'))
  with check (key in ('identity', 'assets', 'policies', 'delivery_public') and public.app_can('konten', 'edit'));
