-- CIMAU SNACK, migrasi 002: hak akses, RLS, trigger pengaman, log aktivitas.

-- ---------------------------------------------------------------------
-- Fungsi hak akses. Peran dibaca dari tabel admin_users (bukan user_metadata
-- yang bisa diubah sendiri oleh pengguna).
-- ---------------------------------------------------------------------
create or replace function public.app_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid() and is_active);
$$;

create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.admin_users where user_id = auth.uid() and is_active;
$$;

create or replace function public.app_can(p_module text, p_action text default 'view') returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when au.role = 'owner' then true
      else exists (
        select 1 from public.role_permissions rp
        where rp.role = au.role and rp.module = p_module
          and ((p_action = 'view' and (rp.can_view or rp.can_edit)) or (p_action = 'edit' and rp.can_edit))
      )
    end
    from public.admin_users au where au.user_id = auth.uid() and au.is_active
  ), false);
$$;

create or replace function public.app_require(p_module text, p_action text default 'edit') returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.app_can(p_module, p_action) then
    raise exception 'FORBIDDEN: tidak punya izin % pada modul %', p_action, p_module using errcode = '42501';
  end if;
end $$;

-- Membuat kebijakan RLS standar per tabel berdasarkan modul.
create or replace function public.apply_rls(p_table text, p_module text, p_write boolean default true, p_delete boolean default true)
returns void language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', p_table);
  execute format('drop policy if exists adm_select on public.%I', p_table);
  execute format('create policy adm_select on public.%I for select to authenticated using (public.app_can(%L, ''view''))', p_table, p_module);
  if p_write then
    execute format('drop policy if exists adm_insert on public.%I', p_table);
    execute format('create policy adm_insert on public.%I for insert to authenticated with check (public.app_can(%L, ''edit''))', p_table, p_module);
    execute format('drop policy if exists adm_update on public.%I', p_table);
    execute format('create policy adm_update on public.%I for update to authenticated using (public.app_can(%L, ''edit'')) with check (public.app_can(%L, ''edit''))', p_table, p_module, p_module);
  end if;
  if p_delete then
    execute format('drop policy if exists adm_delete on public.%I', p_table);
    execute format('create policy adm_delete on public.%I for delete to authenticated using (public.app_can(%L, ''edit''))', p_table, p_module);
  end if;
end $$;

-- Tabel yang boleh diedit langsung dari dashboard sesuai modul.
select public.apply_rls('categories', 'kategori');
select public.apply_rls('products', 'produk');
select public.apply_rls('product_variants', 'produk');
select public.apply_rls('product_images', 'produk');
select public.apply_rls('price_tiers', 'produk');
select public.apply_rls('customer_pricing', 'customer');
select public.apply_rls('promotions', 'produk');
select public.apply_rls('customers', 'customer');
select public.apply_rls('suppliers', 'supplier');
select public.apply_rls('ingredients', 'stok');
select public.apply_rls('recipes', 'stok');
select public.apply_rls('recipe_items', 'stok');
select public.apply_rls('production_orders', 'produksi');
select public.apply_rls('purchases', 'pembelian');
select public.apply_rls('purchase_items', 'pembelian');
select public.apply_rls('expenses', 'keuangan');
select public.apply_rls('complaints', 'komplain');
select public.apply_rls('complaint_messages', 'komplain', true, false);
select public.apply_rls('refunds', 'komplain', true, false);
select public.apply_rls('media_assets', 'konten');
select public.apply_rls('banners', 'konten');
select public.apply_rls('announcements', 'konten');
select public.apply_rls('payment_methods', 'pengaturan');
select public.apply_rls('admin_users', 'pengguna', true, false);
select public.apply_rls('role_permissions', 'pengguna');
select public.apply_rls('shipments', 'pengiriman', false, false);

-- Tabel yang hanya boleh dibaca langsung. Perubahan lewat fungsi server (RPC) agar konsisten.
select public.apply_rls('orders', 'pesanan', false, false);
select public.apply_rls('order_items', 'pesanan', false, false);
select public.apply_rls('order_status_history', 'pesanan', false, false);
select public.apply_rls('order_status_flow', 'pesanan', false, false);
select public.apply_rls('invoices', 'pesanan', false, false);
select public.apply_rls('payments', 'transaksi', false, false);
select public.apply_rls('inventory_movements', 'stok', false, false);
select public.apply_rls('ingredient_price_history', 'stok', false, false);
select public.apply_rls('production_results', 'produksi', false, false);
select public.apply_rls('purchase_payments', 'pembelian', false, false);
select public.apply_rls('activity_logs', 'pengaturan', false, false);

-- Pengaturan: semua admin boleh membaca, hanya modul pengaturan yang boleh menulis.
alter table public.settings enable row level security;
create policy settings_read on public.settings for select to authenticated using (public.app_is_admin());
create policy settings_ins on public.settings for insert to authenticated with check (public.app_can('pengaturan', 'edit'));
create policy settings_upd on public.settings for update to authenticated using (public.app_can('pengaturan', 'edit')) with check (public.app_can('pengaturan', 'edit'));

-- Notifikasi: semua admin membaca dan menandai terbaca.
alter table public.notifications enable row level security;
create policy notif_read on public.notifications for select to authenticated using (public.app_is_admin());
create policy notif_upd on public.notifications for update to authenticated using (public.app_is_admin()) with check (public.app_is_admin());

-- Tabel internal tanpa akses langsung dari browser.
alter table public.login_attempts enable row level security;
alter table public.invoice_counters enable row level security;

-- Pengguna biasa hanya boleh melihat barisnya sendiri di admin_users (untuk mengetahui perannya).
create policy admin_self_read on public.admin_users for select to authenticated using (user_id = auth.uid());

-- Hak tabel: anon tidak punya akses langsung ke tabel apa pun.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.login_attempts, public.invoice_counters from authenticated;

-- ---------------------------------------------------------------------
-- Trigger umum
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger trg_touch before update on public.categories for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.customers for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.orders for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.shipments for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.complaints for each row execute function public.touch_updated_at();

-- Stok hanya boleh berubah lewat fungsi server (yang mencatat riwayat).
create or replace function public.guard_stock() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.rpc', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' and new.stock_qty <> 0 then
    raise exception 'Stok awal tidak boleh diisi langsung. Gunakan Penyesuaian Stok agar tercatat.';
  end if;
  if tg_op = 'UPDATE' and new.stock_qty <> old.stock_qty then
    raise exception 'Jumlah stok tidak boleh diubah langsung. Gunakan Penyesuaian Stok agar tercatat.';
  end if;
  return new;
end $$;
create trigger trg_guard_stock before insert or update on public.ingredients for each row execute function public.guard_stock();
create trigger trg_guard_stock before insert or update on public.product_variants for each row execute function public.guard_stock();

-- Status produksi dan pembelian hanya berubah lewat fungsi server (fungsi terpisah per tabel).
create or replace function public.guard_production_status() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.rpc', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'direncanakan' then raise exception 'Perintah produksi baru harus berstatus direncanakan.'; end if;
  elsif new.status is distinct from old.status and not (old.status = 'direncanakan' and new.status = 'dibatalkan') then
    raise exception 'Gunakan tombol Mulai atau Selesaikan produksi.';
  end if;
  return new;
end $$;

create or replace function public.guard_purchase_status() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.rpc', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    if new.status = 'diterima' or new.paid_amount <> 0 then raise exception 'Pembelian baru tidak boleh langsung diterima atau dibayar.'; end if;
  else
    if new.status is distinct from old.status and (new.status = 'diterima' or old.status = 'diterima') then
      raise exception 'Gunakan tombol Terima Barang agar stok tercatat.';
    end if;
    if new.paid_amount is distinct from old.paid_amount or new.payment_status is distinct from old.payment_status then
      raise exception 'Pembayaran pembelian dicatat lewat tombol Catat Pembayaran.';
    end if;
    if old.status = 'diterima' and (new.total is distinct from old.total or new.supplier_id is distinct from old.supplier_id) then
      raise exception 'Pembelian yang sudah diterima tidak dapat diubah.';
    end if;
  end if;
  return new;
end $$;
create trigger trg_guard_status before insert or update on public.production_orders for each row execute function public.guard_production_status();
create trigger trg_guard_status before insert or update on public.purchases for each row execute function public.guard_purchase_status();

-- Item pembelian dikunci setelah barang diterima, dan total dihitung ulang otomatis.
create or replace function public.purchase_items_guard() returns trigger language plpgsql as $$
declare v_id uuid; v_status text;
begin
  v_id := coalesce(new.purchase_id, old.purchase_id);
  select status into v_status from public.purchases where id = v_id;
  if v_status in ('diterima','dibatalkan') and coalesce(current_setting('app.rpc', true), '') <> '1' then
    raise exception 'Item pembelian berstatus % tidak dapat diubah.', v_status;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_pi_guard before insert or update or delete on public.purchase_items for each row execute function public.purchase_items_guard();

create or replace function public.purchase_items_total() returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  v_id := coalesce(new.purchase_id, old.purchase_id);
  perform set_config('app.rpc', '1', true);
  update public.purchases p set total = coalesce((select round(sum(qty * unit_price)) from public.purchase_items where purchase_id = v_id), 0) where p.id = v_id;
  perform set_config('app.rpc', '0', true);
  return null;
end $$;
create trigger trg_pi_total after insert or update or delete on public.purchase_items for each row execute function public.purchase_items_total();

-- Notifikasi stok menipis.
create or replace function public.notify_low_stock() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.min_stock > 0 and new.stock_qty <= new.min_stock and old.stock_qty > old.min_stock then
    insert into public.notifications(type, title, body, link)
    values ('stok_menipis', 'Stok menipis: ' || new.name, 'Sisa ' || new.stock_qty || ' ' || new.unit || ', batas minimum ' || new.min_stock || '.', '/admin/stok');
  end if;
  return new;
end $$;
create trigger trg_low_stock after update of stock_qty on public.ingredients for each row execute function public.notify_low_stock();

-- ---------------------------------------------------------------------
-- Log aktivitas untuk perubahan penting
-- ---------------------------------------------------------------------
create or replace function public.log_activity() returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb; v_new jsonb; v_changed jsonb := '{}'::jsonb; v_prev jsonb := '{}'::jsonb;
  k text; v_email text; v_id text; v_summary text;
  v_noise text[] := array['updated_at','paid_total','shipping_paid','created_at','stock_qty'];
begin
  select email into v_email from public.admin_users where user_id = auth.uid();
  if tg_op = 'DELETE' then
    v_old := to_jsonb(old); v_id := v_old->>'id';
    insert into public.activity_logs(actor, actor_email, action, table_name, record_id, summary, old_data)
    values (auth.uid(), v_email, 'hapus', tg_table_name, coalesce(v_id, v_old->>'key'), 'Menghapus data di ' || tg_table_name, v_old);
    return old;
  elsif tg_op = 'INSERT' then
    v_new := to_jsonb(new); v_id := coalesce(v_new->>'id', v_new->>'key', v_new->>'user_id');
    insert into public.activity_logs(actor, actor_email, action, table_name, record_id, summary, new_data)
    values (auth.uid(), v_email, 'tambah', tg_table_name, v_id, 'Menambah data di ' || tg_table_name, v_new);
    return new;
  else
    v_old := to_jsonb(old); v_new := to_jsonb(new);
    v_id := coalesce(v_new->>'id', v_new->>'key', v_new->>'user_id');
    for k in select jsonb_object_keys(v_new) loop
      if k = any(v_noise) then continue; end if;
      if v_new->k is distinct from v_old->k then
        v_changed := v_changed || jsonb_build_object(k, v_new->k);
        v_prev := v_prev || jsonb_build_object(k, v_old->k);
      end if;
    end loop;
    if v_changed = '{}'::jsonb then return new; end if;
    v_summary := 'Mengubah ' || tg_table_name || ': ' || (select string_agg(x, ', ') from jsonb_object_keys(v_changed) x);
    insert into public.activity_logs(actor, actor_email, action, table_name, record_id, summary, old_data, new_data)
    values (auth.uid(), v_email, 'ubah', tg_table_name, v_id, v_summary, v_prev, v_changed);
    return new;
  end if;
end $$;

create trigger trg_log after insert or update or delete on public.settings for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.payment_methods for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.admin_users for each row execute function public.log_activity();
create trigger trg_log after update or delete on public.role_permissions for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.products for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.product_variants for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.price_tiers for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.customer_pricing for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.promotions for each row execute function public.log_activity();
create trigger trg_log after update on public.orders for each row execute function public.log_activity();
create trigger trg_log after insert or update on public.payments for each row execute function public.log_activity();
create trigger trg_log after insert or update on public.refunds for each row execute function public.log_activity();
create trigger trg_log after insert or update or delete on public.banners for each row execute function public.log_activity();
