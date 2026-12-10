-- CIMAU SNACK, migrasi 004: RPC publik (website customer), laporan, storage, hak eksekusi.

-- ---------------------------------------------------------------------
-- Katalog publik: hanya kolom yang aman (tanpa catatan internal, HPP, dll).
-- ---------------------------------------------------------------------
create or replace function public._product_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'sku', p.sku, 'short_description', p.short_description, 'description', p.description,
    'category_id', p.category_id, 'unit', p.unit, 'weight_grams', p.weight_grams, 'is_featured', p.is_featured, 'is_available', p.is_available,
    'base_price', p.base_price,
    'images', coalesce((select jsonb_agg(jsonb_build_object('path', i.path, 'alt', i.alt, 'is_primary', i.is_primary) order by i.is_primary desc, i.sort_order) from public.product_images i where i.product_id = p.id), '[]'),
    'variants', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name,
        'price', coalesce(v.price, p.base_price), 'is_available', v.is_available and p.is_available,
        'track_stock', v.track_stock, 'stock', case when v.track_stock then v.stock_qty else null end) order by v.sort_order, v.name)
      from public.product_variants v where v.product_id = p.id and not v.is_archived), '[]'),
    'tiers', coalesce((select jsonb_agg(jsonb_build_object('variant_id', t.variant_id, 'min_qty', t.min_qty, 'unit_price', t.unit_price) order by t.min_qty)
      from public.price_tiers t where t.product_id = p.id and t.is_active and t.customer_group is null), '[]'),
    'promos', coalesce((select jsonb_agg(jsonb_build_object('name', pr.name, 'kind', pr.kind, 'value', pr.value, 'min_qty', pr.min_qty, 'ends_at', pr.ends_at))
      from public.promotions pr where pr.is_active and pr.applies_to = 'line'
        and (pr.starts_at is null or pr.starts_at <= now()) and (pr.ends_at is null or pr.ends_at >= now())
        and (pr.usage_limit is null or pr.used_count < pr.usage_limit)
        and (cardinality(pr.product_ids) = 0 or p.id = any(pr.product_ids))), '[]'))
  from public.products p where p.id = p_id and p.is_published and not p.is_archived;
$$;

create or replace function public.public_catalog() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'description', c.description, 'image_path', c.image_path) order by c.sort_order, c.name)
      from public.categories c where c.is_active), '[]'),
    'products', coalesce((select jsonb_agg(public._product_json(p.id) order by p.sort_order, p.name)
      from public.products p where p.is_published and not p.is_archived), '[]'));
$$;

create or replace function public.public_product(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select public._product_json(p.id) from public.products p where p.slug = p_slug and p.is_published and not p.is_archived;
$$;

create or replace function public.public_site() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'settings', coalesce((select jsonb_object_agg(key, value) from public.settings where is_public), '{}'::jsonb),
    'banners', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'subtitle', subtitle, 'button_label', button_label,
        'button_link', button_link, 'desktop_path', desktop_path, 'mobile_path', mobile_path) order by sort_order)
      from public.banners where is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())), '[]'),
    'announcements', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'image_path', image_path, 'placement', placement) order by created_at desc)
      from public.announcements where is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())), '[]'),
    'payment_methods', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kind', kind, 'fee_type', product_fee_type,
        'fee_value', product_fee_value, 'min_fee', min_fee, 'max_fee', max_fee, 'note', note) order by sort_order, name)
      from public.payment_methods where is_active and show_to_customer), '[]'));
$$;

-- ---------------------------------------------------------------------
-- Pelacakan pesanan lewat token (tanpa akun). Tidak membocorkan data pelanggan lain
-- maupun catatan internal.
-- ---------------------------------------------------------------------
create or replace function public.track_order(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; v_ship_inv jsonb;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into o from public.orders where track_token = p_token;
  if not found then return null; end if;
  select snapshot->'payment_method' into v_ship_inv from public.invoices where order_id = o.id and type = 'shipping';
  return jsonb_build_object(
    'order', jsonb_build_object('order_no', o.order_no, 'status', o.status, 'payment_status', o.payment_status, 'pay_mode', o.pay_mode,
      'subtotal', o.subtotal, 'order_discount', o.order_discount, 'adjustment_amount', o.adjustment_amount, 'payment_fee', o.payment_fee,
      'total', o.total, 'dp_amount', o.dp_amount, 'paid_total', o.paid_total, 'delivery_method', o.delivery_method, 'created_at', o.created_at,
      'customer_name', o.customer_name, 'shipping_cost', o.shipping_cost, 'shipping_fee', o.shipping_fee, 'shipping_total', o.shipping_total,
      'shipping_paid', o.shipping_paid, 'shipping_payment_status', o.shipping_payment_status, 'cancelled_reason', o.cancelled_reason),
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_name', product_name, 'variant_name', variant_name, 'qty', qty,
        'unit_price', unit_price, 'discount', discount, 'subtotal', subtotal, 'unit', unit) order by product_name) from public.order_items where order_id = o.id), '[]'),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', to_status, 'at', created_at) order by created_at, id)
      from public.order_status_history where order_id = o.id and is_public), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'amount', amount, 'status', status, 'paid_at', paid_at,
        'reject_note', case when status = 'ditolak' then note end) order by created_at) from public.payments where order_id = o.id), '[]'),
    'payment_method', o.payment_method_snapshot,
    'shipping_payment_method', v_ship_inv,
    'shipment', (select jsonb_build_object('method', s.method, 'courier', s.courier, 'tracking_no', s.tracking_no, 'status', s.status,
        'packing_photos', s.packing_photos, 'shipped_at', s.shipped_at) from public.shipments s where s.order_id = o.id),
    'production', (select jsonb_build_object('status', pr.status) from public.production_orders pr where pr.order_id = o.id order by pr.created_at desc limit 1),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('type', type, 'invoice_no', invoice_no)) from public.invoices where order_id = o.id), '[]'),
    'complaints', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'category', c.category, 'status', c.status, 'created_at', c.created_at,
        'resolution_note', c.resolution_note,
        'messages', coalesce((select jsonb_agg(jsonb_build_object('author', m.author_type, 'body', m.body, 'at', m.created_at) order by m.created_at)
          from public.complaint_messages m where m.complaint_id = c.id), '[]')) order by c.created_at desc)
      from public.complaints c where c.order_id = o.id), '[]'));
end $$;

create or replace function public.get_invoice(p_token text, p_type text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; v public.invoices%rowtype;
begin
  select * into o from public.orders where track_token = p_token;
  if not found then return null; end if;
  select * into v from public.invoices where order_id = o.id and type = p_type;
  if not found then return null; end if;
  return jsonb_build_object('invoice_no', v.invoice_no, 'type', v.type, 'issued_at', v.issued_at, 'snapshot', v.snapshot,
    'live', jsonb_build_object('paid_total', o.paid_total, 'remaining', greatest(o.total - o.paid_total, 0), 'payment_status', o.payment_status,
      'shipping_paid', o.shipping_paid, 'shipping_remaining', greatest(o.shipping_total - o.shipping_paid, 0), 'shipping_payment_status', o.shipping_payment_status));
end $$;

create or replace function public.submit_complaint(p_token text, p_category text, p_description text, p_attachments text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_id uuid; a text;
begin
  select * into o from public.orders where track_token = p_token;
  if not found then raise exception 'PESANAN_TIDAK_DITEMUKAN'; end if;
  if p_description is null or length(btrim(p_description)) < 10 then raise exception 'DATA_TIDAK_VALID: Jelaskan masalahnya minimal 10 karakter.'; end if;
  if length(p_description) > 2000 then raise exception 'DATA_TIDAK_VALID: Deskripsi terlalu panjang.'; end if;
  if (select count(*) from public.complaints where order_id = o.id and status in ('baru', 'diproses')) >= 3 then
    raise exception 'TERLALU_BANYAK: Masih ada komplain yang sedang diproses untuk pesanan ini.';
  end if;
  foreach a in array coalesce(p_attachments, '{}') loop
    if a not like p_token || '/%' then raise exception 'DATA_TIDAK_VALID: Lampiran tidak valid.'; end if;
  end loop;
  if cardinality(coalesce(p_attachments, '{}')) > 5 then raise exception 'DATA_TIDAK_VALID: Maksimal 5 lampiran.'; end if;
  insert into public.complaints(order_id, customer_name, customer_phone, category, description, attachments)
  values (o.id, o.customer_name, o.customer_phone, p_category, btrim(p_description), coalesce(p_attachments, '{}')) returning id into v_id;
  insert into public.complaint_messages(complaint_id, author_type, body) values (v_id, 'customer', btrim(p_description));
  insert into public.notifications(type, title, body, link) values ('komplain', 'Komplain baru ' || o.order_no, p_category, '/admin/komplain');
  return v_id;
end $$;

create or replace function public.add_complaint_message(p_token text, p_complaint uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where track_token = p_token;
  if not found then raise exception 'PESANAN_TIDAK_DITEMUKAN'; end if;
  if not exists (select 1 from public.complaints where id = p_complaint and order_id = o.id) then raise exception 'Komplain tidak ditemukan.'; end if;
  if p_body is null or length(btrim(p_body)) < 2 or length(p_body) > 2000 then raise exception 'DATA_TIDAK_VALID: Pesan tidak valid.'; end if;
  if (select count(*) from public.complaint_messages where complaint_id = p_complaint and author_type = 'customer' and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'TERLALU_BANYAK: Terlalu banyak pesan, coba lagi nanti.';
  end if;
  insert into public.complaint_messages(complaint_id, author_type, body) values (p_complaint, 'customer', btrim(p_body));
  update public.complaints set status = case when status = 'selesai' then 'diproses' else status end where id = p_complaint;
end $$;

-- ---------------------------------------------------------------------
-- Ringkasan dan laporan
-- ---------------------------------------------------------------------
create or replace function public._report_summary(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_omzet numeric; v_fee numeric; v_ship numeric; v_hpp numeric; v_nohpp int; v_pin numeric; v_sin numeric;
  v_ref numeric; v_pur numeric; v_exp numeric; v_gross numeric; v_net numeric; v_orders int; v_disc numeric;
begin
  select coalesce(sum(subtotal - order_discount + adjustment_amount), 0), coalesce(sum(payment_fee), 0), coalesce(sum(shipping_total), 0), count(*)
    into v_omzet, v_fee, v_ship, v_orders from public.orders where created_at >= p_from and created_at < p_to and status <> 'dibatalkan';
  select coalesce(sum(oi.discount), 0) into v_disc from public.order_items oi join public.orders o on o.id = oi.order_id
   where o.created_at >= p_from and o.created_at < p_to and o.status <> 'dibatalkan';
  select coalesce(sum(oi.hpp_unit * oi.qty), 0), count(*) filter (where oi.hpp_unit = 0)
    into v_hpp, v_nohpp from public.order_items oi join public.orders o on o.id = oi.order_id
   where o.created_at >= p_from and o.created_at < p_to and o.status <> 'dibatalkan';
  select coalesce(sum(amount) filter (where kind = 'product'), 0), coalesce(sum(amount) filter (where kind = 'shipping'), 0)
    into v_pin, v_sin from public.payments where status = 'terverifikasi' and paid_at >= p_from and paid_at < p_to;
  select coalesce(sum(amount), 0) into v_ref from public.refunds where status = 'dibayarkan' and paid_at >= p_from and paid_at < p_to;
  select coalesce(sum(amount), 0) into v_pur from public.purchase_payments where paid_at >= p_from and paid_at < p_to;
  select coalesce(sum(amount), 0) into v_exp from public.expenses where expense_date >= (p_from at time zone 'Asia/Jakarta')::date and expense_date < (p_to at time zone 'Asia/Jakarta')::date;
  v_gross := v_omzet - v_hpp;
  v_net := v_gross + v_fee - v_exp - v_ref;
  return jsonb_build_object('orders', v_orders, 'omzet', v_omzet, 'discount_total', v_disc, 'payment_fee_total', v_fee, 'shipping_billed', v_ship,
    'hpp', v_hpp, 'items_without_hpp', v_nohpp, 'gross_profit', v_gross, 'net_profit', v_net,
    'cash_in_product', v_pin, 'cash_in_shipping', v_sin, 'cash_in', v_pin + v_sin,
    'refunds_paid', v_ref, 'purchases_paid', v_pur, 'expenses', v_exp, 'cash_out', v_ref + v_pur + v_exp,
    'cash_net', v_pin + v_sin - v_ref - v_pur - v_exp);
end $$;

create or replace function public.report_summary(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.app_can('laporan', 'view') or public.app_can('keuangan', 'view') or public.app_can('dashboard', 'view')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return public._report_summary(p_from, p_to);
end $$;

create or replace function public.dashboard_summary(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_s jsonb;
begin
  perform public.app_require('dashboard', 'view');
  v_s := public._report_summary(p_from, p_to);
  return v_s || jsonb_build_object(
    'orders_new', (select count(*) from public.orders where status in ('menunggu_pembayaran', 'menunggu_verifikasi', 'pembayaran_sebagian', 'menunggu_diproses') and created_at >= p_from and created_at < p_to),
    'orders_processing', (select count(*) from public.orders where status in ('dalam_produksi', 'quality_control', 'siap_dikemas', 'menunggu_pembayaran_pengiriman', 'siap_dikirim', 'dalam_pengiriman') and created_at >= p_from and created_at < p_to),
    'orders_done', (select count(*) from public.orders where status = 'selesai' and created_at >= p_from and created_at < p_to),
    'orders_all', (select count(*) from public.orders where created_at >= p_from and created_at < p_to),
    'receivable', (select coalesce(sum(total - paid_total), 0) from public.orders where status not in ('dibatalkan') and payment_status <> 'lunas'),
    'receivable_orders', (select count(*) from public.orders where status not in ('dibatalkan') and payment_status <> 'lunas'),
    'pending_proofs', (select count(*) from public.payments where status = 'menunggu_verifikasi'),
    'complaints_open', (select count(*) from public.complaints where status in ('baru', 'diproses')),
    'top_products', coalesce((select jsonb_agg(t) from (
        select oi.product_name as name, sum(oi.qty) as qty, sum(oi.subtotal) as revenue
          from public.order_items oi join public.orders o on o.id = oi.order_id
         where o.created_at >= p_from and o.created_at < p_to and o.status <> 'dibatalkan'
         group by oi.product_name order by sum(oi.qty) desc limit 5) t), '[]'),
    'low_stock', coalesce((select jsonb_agg(t) from (
        select name, stock_qty, min_stock, unit from public.ingredients where is_active and min_stock > 0 and stock_qty <= min_stock order by stock_qty / nullif(min_stock, 0) limit 8) t), '[]'),
    'daily', coalesce((select jsonb_agg(t order by t.day) from (
        select (created_at at time zone 'Asia/Jakarta')::date as day, sum(subtotal - order_discount + adjustment_amount) as omzet, count(*) as orders
          from public.orders where created_at >= p_from and created_at < p_to and status <> 'dibatalkan' group by 1) t), '[]'),
    'recent_activity', coalesce((select jsonb_agg(t) from (
        select created_at, actor_email, summary, table_name from public.activity_logs order by id desc limit 8) t), '[]'),
    'website_status', public.setting('website')->>'status');
end $$;

-- Mengetahui di mana sebuah file dipakai sebelum dihapus dari media library.
create or replace function public.media_usage(p_path text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_res jsonb := '[]'::jsonb; n int;
begin
  perform public.app_require('konten', 'view');
  select count(*) into n from public.product_images where path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Foto produk', 'count', n); end if;
  select count(*) into n from public.categories where image_path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Kategori', 'count', n); end if;
  select count(*) into n from public.banners where desktop_path = p_path or mobile_path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Banner', 'count', n); end if;
  select count(*) into n from public.announcements where image_path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Pengumuman', 'count', n); end if;
  select count(*) into n from public.payment_methods where qris_path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Metode pembayaran', 'count', n); end if;
  select count(*) into n from public.settings where value::text like '%' || p_path || '%'; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Pengaturan (logo/identitas)', 'count', n); end if;
  select count(*) into n from public.payments where proof_path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Bukti pembayaran', 'count', n); end if;
  select count(*) into n from public.shipments where p_path = any(packing_photos); if n > 0 then v_res := v_res || jsonb_build_object('where', 'Foto packing', 'count', n); end if;
  select count(*) into n from public.complaints where p_path = any(attachments); if n > 0 then v_res := v_res || jsonb_build_object('where', 'Komplain', 'count', n); end if;
  select count(*) into n from public.purchases where proof_path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Pembelian', 'count', n); end if;
  select count(*) into n from public.expenses where proof_path = p_path; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Pengeluaran', 'count', n); end if;
  select count(*) into n from public.invoices where snapshot::text like '%' || p_path || '%'; if n > 0 then v_res := v_res || jsonb_build_object('where', 'Invoice yang sudah terbit', 'count', n); end if;
  return v_res;
end $$;

-- ---------------------------------------------------------------------
-- Storage: bucket dan kebijakan
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-assets', 'public-assets', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/x-icon']),
  ('packing-photos', 'packing-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('complaint-files', 'complaint-files', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('documents', 'documents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Folder pertama path bukti pembayaran/komplain = token pesanan yang valid.
create or replace function public.valid_token_folder(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders where track_token = split_part(p_name, '/', 1) and length(split_part(p_name, '/', 1)) >= 32);
$$;

drop policy if exists "cimau admin read" on storage.objects;
drop policy if exists "cimau admin write" on storage.objects;
drop policy if exists "cimau admin update" on storage.objects;
drop policy if exists "cimau admin delete" on storage.objects;
drop policy if exists "cimau customer upload" on storage.objects;

create policy "cimau admin read" on storage.objects for select to authenticated
  using (bucket_id in ('public-assets', 'packing-photos', 'payment-proofs', 'complaint-files', 'documents') and public.app_is_admin());
create policy "cimau admin write" on storage.objects for insert to authenticated
  with check (bucket_id in ('public-assets', 'packing-photos', 'payment-proofs', 'documents') and public.app_is_admin());
create policy "cimau admin update" on storage.objects for update to authenticated
  using (bucket_id in ('public-assets', 'packing-photos', 'documents') and public.app_is_admin())
  with check (bucket_id in ('public-assets', 'packing-photos', 'documents') and public.app_is_admin());
create policy "cimau admin delete" on storage.objects for delete to authenticated
  using (bucket_id in ('public-assets', 'packing-photos', 'payment-proofs', 'complaint-files', 'documents') and public.app_is_admin());
-- Customer hanya boleh menambah file (tidak bisa membaca, menimpa, atau menghapus).
create policy "cimau customer upload" on storage.objects for insert to anon
  with check (bucket_id in ('payment-proofs', 'complaint-files') and public.valid_token_folder(name));

-- ---------------------------------------------------------------------
-- Hak eksekusi fungsi
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to authenticated;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like '\_%' or p.proname in ('setting', 'recipe_unit_cost', 'apply_rls', 'bootstrap_owner', 'login_lock_status', 'login_record', 'valid_token_folder', 'create_order', 'calc_quote', 'public_catalog', 'public_product', 'public_site', 'track_order', 'get_invoice', 'submit_payment_proof', 'submit_complaint', 'add_complaint_message'))
  loop
    execute 'revoke execute on function ' || f.sig || ' from authenticated';
  end loop;
end $$;

-- Fungsi yang boleh dipanggil website customer tanpa login.
grant execute on function public.create_order(jsonb), public.calc_quote(jsonb, text, uuid, text),
  public.public_catalog(), public.public_product(text), public.public_site(), public.track_order(text), public.get_invoice(text, text),
  public.submit_payment_proof(text, text, numeric, text, text, text), public.submit_complaint(text, text, text, text[]),
  public.add_complaint_message(text, uuid, text), public.valid_token_folder(text)
  to anon;
grant execute on function public.create_order(jsonb), public.calc_quote(jsonb, text, uuid, text),
  public.public_catalog(), public.public_product(text), public.public_site(), public.track_order(text), public.get_invoice(text, text),
  public.submit_payment_proof(text, text, numeric, text, text, text), public.submit_complaint(text, text, text, text[]),
  public.add_complaint_message(text, uuid, text), public.valid_token_folder(text)
  to authenticated;
-- Fungsi login hanya untuk Edge Function (service_role).
grant execute on function public.login_lock_status(text, text), public.login_record(text, text, boolean) to service_role;

alter default privileges in schema public revoke execute on functions from public;
