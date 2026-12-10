-- CIMAU SNACK, migrasi 003: perhitungan harga, checkout, pembayaran, status pesanan, invoice.
-- Semua perhitungan uang dilakukan di sini (server), bukan di browser.

create or replace function public.setting(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.settings where key = p_key), '{}'::jsonb);
$$;

create or replace function public.norm_phone(p text) returns text language sql immutable as $$
  select case when d like '0%' then '62' || substr(d, 2) when d like '8%' then '62' || d else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) s;
$$;

create or replace function public._rpc_on() returns void language sql as $$
  select set_config('app.rpc', '1', true);
$$;

create or replace function public._next_counter(p_key text) returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into public.invoice_counters(key, last_value) values (p_key, 1)
  on conflict (key) do update set last_value = public.invoice_counters.last_value + 1
  returning last_value into v;
  return v;
end $$;

-- HPP per unit dari resep (harga bahan terbaru + biaya tenaga kerja, produksi, lain-lain).
create or replace function public.recipe_unit_cost(p_product uuid, p_variant uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select round((
    (select coalesce(sum(ri.qty * i.unit_cost), 0) from public.recipe_items ri join public.ingredients i on i.id = ri.ingredient_id where ri.recipe_id = r.id)
    + r.labor_cost + r.overhead_cost + r.other_cost
  ) / r.yield_qty, 2)
  from public.recipes r
  where r.product_id = p_product and (r.variant_id = p_variant or r.variant_id is null)
  order by (r.variant_id is not null) desc
  limit 1;
$$;

-- Biaya tambahan pembayaran dari konfigurasi metode saat ini.
create or replace function public._calc_fee(p_method public.payment_methods, p_base numeric, p_scope text) returns numeric
language plpgsql immutable as $$
declare v_type text; v_val numeric; v_fee numeric;
begin
  if p_scope = 'shipping' then v_type := p_method.shipping_fee_type; v_val := p_method.shipping_fee_value;
  else v_type := p_method.product_fee_type; v_val := p_method.product_fee_value; end if;
  if v_type = 'percent' then v_fee := round(p_base * v_val / 100); else v_fee := round(v_val); end if;
  if v_fee > 0 then
    if p_method.min_fee > 0 and v_fee < p_method.min_fee then v_fee := p_method.min_fee; end if;
    if p_method.max_fee is not null and v_fee > p_method.max_fee then v_fee := p_method.max_fee; end if;
  end if;
  return greatest(v_fee, 0);
end $$;

-- ---------------------------------------------------------------------
-- Mesin harga. Urutan: harga dasar/varian -> harga bertingkat (jumlah/jenis pelanggan)
-- -> harga khusus pelanggan -> promo -> biaya tambahan pembayaran.
-- Aturan kombinasi promo dibaca dari settings 'pricing_rules'.
-- ---------------------------------------------------------------------
create or replace function public.calc_quote(
  p_items jsonb, p_phone text default null, p_payment_method_id uuid default null, p_pay_mode text default 'full'
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_rules jsonb := public.setting('pricing_rules');
  v_dp jsonb := public.setting('dp_rule');
  v_mode text := coalesce(v_rules->>'promo_mode', 'best_only');
  v_promo_tier boolean := coalesce((v_rules->>'promo_on_tier')::boolean, true);
  v_promo_special boolean := coalesce((v_rules->>'promo_on_special')::boolean, false);
  v_cust public.customers%rowtype;
  v_group text := 'retail';
  v_lines jsonb := '[]'::jsonb;
  v_promo_ids uuid[] := '{}';
  v_order_promos jsonb := '[]'::jsonb;
  v_row record; r record; pr record;
  v_base numeric; v_unit numeric; v_rule text; v_tier numeric; v_special numeric;
  v_best numeric; v_sum numeric; v_d numeric; v_names text[]; v_ids uuid[]; v_best_name text; v_best_id uuid;
  v_subtotal numeric := 0; v_line_disc numeric := 0; v_totqty int := 0;
  v_matched numeric; v_mqty int; v_od numeric := 0; v_od_best numeric := 0;
  v_items_total numeric; v_fee numeric := 0; v_total numeric; v_dp_amount numeric;
  v_pm public.payment_methods%rowtype; v_pm_json jsonb := null;
  v_dp_enabled boolean := coalesce((v_dp->>'enabled')::boolean, false);
  v_dp_pct numeric := coalesce((v_dp->>'percent')::numeric, 50);
  v_dp_min numeric := coalesce((v_dp->>'min_amount')::numeric, 0);
  v_pay_mode text := coalesce(p_pay_mode, 'full');
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'KERANJANG_KOSONG: Keranjang masih kosong.';
  end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'KERANJANG_TERLALU_BESAR: Maksimal 100 baris produk.'; end if;
  if v_pay_mode = 'dp' and not v_dp_enabled then raise exception 'DP_NONAKTIF: Pembayaran DP tidak tersedia.'; end if;
  if v_pay_mode not in ('full', 'dp') then raise exception 'MODE_BAYAR_TIDAK_VALID'; end if;

  if p_phone is not null and length(public.norm_phone(p_phone)) >= 8 then
    select * into v_cust from public.customers where phone = public.norm_phone(p_phone) and is_active;
    if found then v_group := v_cust.price_group; end if;
  end if;

  for r in
    select (e->>'variant_id')::uuid as vid, sum((e->>'qty')::int) as qty
    from jsonb_array_elements(p_items) e group by 1
  loop
    if r.qty < 1 or r.qty > 9999 then raise exception 'JUMLAH_TIDAK_VALID: Jumlah harus 1 sampai 9999.'; end if;
    select v.id as vid, v.name as vname, v.sku as vsku, v.price as vprice, v.stock_qty, v.track_stock,
           v.is_available as v_avail, v.is_archived as v_arch,
           p.id as pid, p.name as pname, p.base_price, p.unit, p.is_published, p.is_archived as p_arch, p.is_available as p_avail
      into v_row
      from public.product_variants v join public.products p on p.id = v.product_id where v.id = r.vid;
    if not found then raise exception 'PRODUK_TIDAK_DITEMUKAN: Ada produk di keranjang yang sudah tidak tersedia.'; end if;
    if not (v_row.is_published and not v_row.p_arch and v_row.p_avail and v_row.v_avail and not v_row.v_arch) then
      raise exception 'PRODUK_TIDAK_TERSEDIA: % (%) sedang tidak tersedia.', v_row.pname, v_row.vname;
    end if;
    if v_row.track_stock and r.qty > v_row.stock_qty then
      raise exception 'STOK_KURANG: Stok % (%) tersisa %.', v_row.pname, v_row.vname, trunc(v_row.stock_qty);
    end if;

    v_base := coalesce(v_row.vprice, v_row.base_price);
    v_unit := v_base; v_rule := 'harga_dasar';

    select min(t.unit_price) into v_tier from public.price_tiers t
     where t.is_active and t.product_id = v_row.pid and (t.variant_id is null or t.variant_id = r.vid)
       and (t.customer_group is null or t.customer_group = v_group) and t.min_qty <= r.qty;
    if v_tier is not null and v_tier < v_unit then
      v_unit := v_tier;
      v_rule := case when exists (select 1 from public.price_tiers t where t.is_active and t.product_id = v_row.pid
                                   and (t.variant_id is null or t.variant_id = r.vid) and t.customer_group = v_group
                                   and t.min_qty <= r.qty and t.unit_price = v_tier) and v_group <> 'retail'
                 then 'harga_' || v_group else 'harga_kuantitas' end;
    end if;

    if v_cust.id is not null then
      select cp.unit_price into v_special from public.customer_pricing cp
       where cp.customer_id = v_cust.id and cp.product_id = v_row.pid and cp.is_active
         and (cp.variant_id is null or cp.variant_id = r.vid)
       order by (cp.variant_id is not null) desc limit 1;
      if v_special is not null then v_unit := v_special; v_rule := 'harga_khusus'; end if;
    end if;

    v_best := 0; v_sum := 0; v_names := '{}'; v_ids := '{}'; v_best_name := null; v_best_id := null;
    if not ((v_rule = 'harga_khusus' and not v_promo_special) or (v_rule not in ('harga_dasar', 'harga_khusus') and not v_promo_tier)) then
      for pr in
        select * from public.promotions
         where is_active and applies_to = 'line'
           and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
           and (usage_limit is null or used_count < usage_limit)
           and (cardinality(product_ids) = 0 or v_row.pid = any(product_ids))
           and min_qty <= r.qty
      loop
        v_d := case pr.kind
                 when 'percent' then round(v_unit * least(pr.value, 100) / 100)
                 when 'nominal' then least(pr.value, v_unit)
                 else greatest(v_unit - pr.value, 0) end;
        if v_d <= 0 then continue; end if;
        if v_mode = 'stack' then
          v_sum := v_sum + v_d; v_names := v_names || pr.name; v_ids := v_ids || pr.id;
        elsif v_d > v_best then
          v_best := v_d; v_best_name := pr.name; v_best_id := pr.id;
        end if;
      end loop;
    end if;
    if v_mode <> 'stack' then
      v_sum := v_best;
      if v_best_id is not null then v_names := array[v_best_name]; v_ids := array[v_best_id]; end if;
    end if;
    v_sum := least(v_sum, v_unit);

    v_lines := v_lines || jsonb_build_object(
      'variant_id', v_row.vid, 'product_id', v_row.pid,
      'product_name', v_row.pname, 'variant_name', v_row.vname, 'sku', v_row.vsku, 'unit', v_row.unit,
      'qty', r.qty, 'base_price', v_base, 'unit_price', v_unit, 'discount_unit', v_sum,
      'discount', v_sum * r.qty, 'subtotal', (v_unit - v_sum) * r.qty,
      'price_rule', v_rule, 'promo_name', array_to_string(v_names, ', '));
    v_promo_ids := v_promo_ids || v_ids;
    v_subtotal := v_subtotal + (v_unit - v_sum) * r.qty;
    v_line_disc := v_line_disc + v_sum * r.qty;
    v_totqty := v_totqty + r.qty;
  end loop;

  -- Promo level pesanan: bundling atau minimum belanja.
  v_od_best := 0;
  for pr in
    select * from public.promotions
     where is_active and applies_to = 'order' and kind in ('percent', 'nominal')
       and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
       and (usage_limit is null or used_count < usage_limit)
  loop
    if cardinality(pr.product_ids) > 0 then
      if pr.bundle_required and exists (
        select 1 from unnest(pr.product_ids) x
         where not exists (select 1 from jsonb_array_elements(v_lines) l
                            where (l->>'product_id')::uuid = x and (l->>'qty')::int >= pr.min_qty)
      ) then continue; end if;
      select coalesce(sum((l->>'subtotal')::numeric), 0), coalesce(sum((l->>'qty')::int), 0)
        into v_matched, v_mqty from jsonb_array_elements(v_lines) l where (l->>'product_id')::uuid = any(pr.product_ids);
    else
      v_matched := v_subtotal; v_mqty := v_totqty;
    end if;
    if v_matched <= 0 or v_matched < pr.min_subtotal then continue; end if;
    if not pr.bundle_required and v_mqty < pr.min_qty then continue; end if;
    v_d := case pr.kind when 'percent' then round(v_matched * least(pr.value, 100) / 100) else least(pr.value, v_matched) end;
    if v_d <= 0 then continue; end if;
    if v_mode = 'stack' then
      v_od := v_od + v_d; v_order_promos := v_order_promos || jsonb_build_object('id', pr.id, 'name', pr.name, 'discount', v_d);
      v_promo_ids := v_promo_ids || pr.id;
    elsif v_d > v_od_best then
      v_od_best := v_d; v_order_promos := jsonb_build_array(jsonb_build_object('id', pr.id, 'name', pr.name, 'discount', v_d));
      v_best_id := pr.id;
    end if;
  end loop;
  if v_mode <> 'stack' and v_od_best > 0 then
    v_od := v_od_best; v_promo_ids := v_promo_ids || v_best_id;
  end if;
  v_od := least(v_od, v_subtotal);
  v_items_total := v_subtotal - v_od;

  if p_payment_method_id is not null then
    select * into v_pm from public.payment_methods where id = p_payment_method_id and is_active;
    if not found then raise exception 'METODE_BAYAR_TIDAK_VALID: Metode pembayaran tidak tersedia.'; end if;
    v_fee := public._calc_fee(v_pm, v_items_total, 'product');
    v_pm_json := jsonb_build_object('id', v_pm.id, 'name', v_pm.name, 'fee_type', v_pm.product_fee_type, 'fee_value', v_pm.product_fee_value);
  end if;

  v_total := v_items_total + v_fee;
  if v_pay_mode = 'dp' then v_dp_amount := least(v_total, greatest(round(v_total * v_dp_pct / 100), v_dp_min));
  else v_dp_amount := v_total; end if;

  return jsonb_build_object(
    'lines', v_lines, 'subtotal', v_subtotal, 'line_discount_total', v_line_disc,
    'order_discount', v_od, 'order_promos', v_order_promos,
    'items_total', v_items_total, 'payment_fee', v_fee, 'total', v_total,
    'pay_mode', v_pay_mode, 'dp_amount', v_dp_amount, 'dp_percent', v_dp_pct, 'dp_min', v_dp_min,
    'customer_group', v_group, 'payment_method', v_pm_json, 'promo_ids', to_jsonb(v_promo_ids));
end $$;

-- ---------------------------------------------------------------------
-- Status pesanan
-- ---------------------------------------------------------------------
create or replace function public._set_status(p_order uuid, p_to text, p_note text, p_public boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare v_from text;
begin
  select status into v_from from public.orders where id = p_order for update;
  if v_from is null or v_from = p_to then return; end if;
  update public.orders set status = p_to where id = p_order;
  insert into public.order_status_history(order_id, from_status, to_status, note, actor, is_public)
  values (p_order, v_from, p_to, p_note, auth.uid(), p_public);
end $$;

create or replace function public._recalc_totals(p_order uuid) returns void language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_total numeric; v_dp numeric; v_sub numeric;
begin
  select * into o from public.orders where id = p_order;
  select coalesce(sum(subtotal), 0) into v_sub from public.order_items where order_id = p_order;
  v_total := greatest(v_sub - o.order_discount + o.adjustment_amount + o.payment_fee, 0);
  if o.pay_mode = 'dp' then
    v_dp := least(v_total, greatest(round(v_total * coalesce((o.pricing_snapshot->>'dp_percent')::numeric, 50) / 100),
                                    coalesce((o.pricing_snapshot->>'dp_min')::numeric, 0)));
  else v_dp := v_total; end if;
  update public.orders set subtotal = v_sub, total = v_total, dp_amount = v_dp where id = p_order;
end $$;

create or replace function public._recalc_payment(p_order uuid) returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  v_ver numeric; v_pend numeric; v_rej int; v_sver numeric; v_spend numeric;
  v_ref numeric; v_net numeric; v_ps text; v_ss text; v_has_ship_inv boolean;
begin
  select * into o from public.orders where id = p_order for update;
  select coalesce(sum(amount) filter (where kind = 'product' and status = 'terverifikasi'), 0),
         coalesce(sum(amount) filter (where kind = 'product' and status = 'menunggu_verifikasi'), 0),
         count(*) filter (where kind = 'product' and status = 'ditolak'),
         coalesce(sum(amount) filter (where kind = 'shipping' and status = 'terverifikasi'), 0),
         coalesce(sum(amount) filter (where kind = 'shipping' and status = 'menunggu_verifikasi'), 0)
    into v_ver, v_pend, v_rej, v_sver, v_spend from public.payments where order_id = p_order;
  select coalesce(sum(amount), 0) into v_ref from public.refunds where order_id = p_order and status = 'dibayarkan';
  v_net := v_ver - v_ref;

  v_ps := case
    when v_ver > 0 and v_ref >= v_ver then 'dikembalikan'
    when o.total = 0 or v_net >= o.total then 'lunas'
    when v_net > 0 then 'dibayar_sebagian'
    when v_pend > 0 then 'menunggu_verifikasi'
    when v_rej > 0 then 'ditolak'
    else 'belum_dibayar' end;

  select exists (select 1 from public.invoices where order_id = p_order and type = 'shipping') into v_has_ship_inv;
  v_ss := case
    when not v_has_ship_inv then o.shipping_payment_status
    when o.shipping_total <= 0 then 'tidak_ada'
    when v_sver >= o.shipping_total then 'lunas'
    when v_sver > 0 then 'dibayar_sebagian'
    when v_spend > 0 then 'menunggu_verifikasi'
    else 'belum_dibayar' end;

  update public.orders set paid_total = greatest(v_net, 0), payment_status = v_ps,
         shipping_paid = v_sver, shipping_payment_status = v_ss where id = p_order;

  -- Sinkron status pesanan otomatis selama masih tahap pembayaran awal.
  if o.status in ('menunggu_pembayaran', 'menunggu_verifikasi', 'pembayaran_sebagian') then
    if (o.total = 0 or (o.dp_amount > 0 and v_net >= o.dp_amount)) and v_ps not in ('dikembalikan') then
      perform public._set_status(p_order, 'menunggu_diproses', 'Pembayaran terverifikasi');
    elsif v_net > 0 then perform public._set_status(p_order, 'pembayaran_sebagian', 'Pembayaran sebagian terverifikasi');
    elsif v_pend > 0 then perform public._set_status(p_order, 'menunggu_verifikasi', 'Bukti pembayaran menunggu verifikasi');
    else perform public._set_status(p_order, 'menunggu_pembayaran', null); end if;
  elsif o.status = 'menunggu_pembayaran_pengiriman' and v_ss in ('lunas', 'tidak_ada') then
    perform public._set_status(p_order, 'siap_dikirim', 'Pembayaran pengiriman terverifikasi');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Invoice (snapshot permanen; nomor tidak berubah ketika format diperbarui)
-- ---------------------------------------------------------------------
create or replace function public._issue_invoice(p_order uuid, p_type text, p_ship_method uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype; v_cfg jsonb := public.setting('invoice'); v_id uuid; v_no text; v_snap jsonb;
  v_fmt text := coalesce(v_cfg->>'date_format', 'YYMMDD'); v_dpart text; v_prefix text; v_pad int := coalesce((v_cfg->>'pad')::int, 4);
  v_items jsonb; v_pm jsonb; v_pm_row public.payment_methods%rowtype; v_sh public.shipments%rowtype;
begin
  select * into o from public.orders where id = p_order;
  if v_fmt not in ('YYMMDD', 'YYYYMM', 'YYMM', 'YYYY', 'YYYYMMDD') then v_fmt := 'YYMMDD'; end if;
  v_dpart := to_char(now() at time zone coalesce(v_cfg->>'timezone', 'Asia/Jakarta'), v_fmt);
  select coalesce(jsonb_agg(jsonb_build_object(
      'product_name', product_name, 'variant_name', variant_name, 'sku', sku, 'unit', unit, 'qty', qty,
      'unit_price', unit_price, 'discount', discount, 'subtotal', subtotal, 'price_rule', price_rule, 'promo_name', promo_name)
      order by product_name), '[]') into v_items from public.order_items where order_id = p_order;

  if p_type = 'product' then
    v_prefix := coalesce(v_cfg->>'prefix', 'INV');
    v_snap := jsonb_build_object(
      'type', 'product', 'business', public.setting('identity'), 'assets', public.setting('assets'),
      'invoice_settings', jsonb_build_object('notes', v_cfg->'notes', 'payment_terms', v_cfg->>'payment_terms', 'issuer', v_cfg->>'issuer', 'address', v_cfg->>'address'),
      'order', jsonb_build_object('order_no', o.order_no, 'created_at', o.created_at, 'customer_name', o.customer_name,
        'customer_phone', o.customer_phone, 'customer_email', o.customer_email, 'delivery_method', o.delivery_method,
        'shipping_address', o.shipping_address, 'notes', o.notes, 'pay_mode', o.pay_mode),
      'items', v_items,
      'totals', jsonb_build_object('subtotal', o.subtotal, 'order_discount', o.order_discount, 'adjustment', o.adjustment_amount,
        'payment_fee', o.payment_fee, 'total', o.total, 'dp_amount', o.dp_amount),
      'payment_method', o.payment_method_snapshot);
  else
    v_prefix := coalesce(v_cfg->>'shipping_prefix', 'SHP');
    select * into v_sh from public.shipments where order_id = p_order;
    if p_ship_method is not null then
      select * into v_pm_row from public.payment_methods where id = p_ship_method and is_active;
      if found then v_pm := jsonb_build_object('id', v_pm_row.id, 'name', v_pm_row.name, 'kind', v_pm_row.kind,
        'account_name', v_pm_row.account_name, 'account_number', v_pm_row.account_number, 'instructions', v_pm_row.instructions,
        'qris_path', v_pm_row.qris_path, 'fee_type', v_pm_row.shipping_fee_type, 'fee_value', v_pm_row.shipping_fee_value); end if;
    end if;
    if v_pm is null then v_pm := o.payment_method_snapshot; end if;
    v_snap := jsonb_build_object(
      'type', 'shipping', 'business', public.setting('identity'), 'assets', public.setting('assets'),
      'invoice_settings', jsonb_build_object('notes', v_cfg->'shipping_notes', 'payment_terms', v_cfg->>'payment_terms', 'issuer', v_cfg->>'issuer', 'address', v_cfg->>'address'),
      'order', jsonb_build_object('order_no', o.order_no, 'customer_name', o.customer_name, 'customer_phone', o.customer_phone,
        'shipping_address', coalesce(v_sh.destination_address, o.shipping_address)),
      'shipping', jsonb_build_object('courier', v_sh.courier, 'tracking_no', v_sh.tracking_no, 'cost', o.shipping_cost,
        'fee', o.shipping_fee, 'total', o.shipping_total),
      'payment_method', v_pm);
  end if;

  select id into v_id from public.invoices where order_id = p_order and type = p_type;
  if v_id is not null then
    if p_type = 'shipping' and exists (select 1 from public.payments where order_id = p_order and kind = 'shipping' and status = 'terverifikasi') then
      raise exception 'INVOICE_TERKUNCI: Pembayaran pengiriman sudah diterima, invoice tidak dapat diubah.';
    end if;
    update public.invoices set snapshot = v_snap where id = v_id;
    return v_id;
  end if;

  v_no := v_prefix || '-' || v_dpart || '-' || lpad(public._next_counter('inv-' || p_type || '-' || v_dpart)::text, v_pad, '0');
  insert into public.invoices(invoice_no, type, order_id, snapshot) values (v_no, p_type, p_order, v_snap) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Pembuatan pesanan (inti, dipakai website dan admin)
-- ---------------------------------------------------------------------
create or replace function public._create_order_core(p_payload jsonb, p_is_admin boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_c jsonb := coalesce(p_payload->'customer', '{}'::jsonb);
  v_name text := btrim(coalesce(v_c->>'name', ''));
  v_phone text := public.norm_phone(v_c->>'phone');
  v_email text := nullif(btrim(coalesce(v_c->>'email', '')), '');
  v_addr text := nullif(btrim(coalesce(v_c->>'address', '')), '');
  v_delivery text := coalesce(p_payload->>'delivery_method', 'kirim');
  v_key text := nullif(btrim(coalesce(p_payload->>'idempotency_key', '')), '');
  v_pm_id uuid := nullif(p_payload->>'payment_method_id', '')::uuid;
  v_mode text := coalesce(p_payload->>'pay_mode', 'full');
  v_web jsonb := public.setting('website');
  v_ship jsonb := public.setting('delivery_public');
  v_q jsonb; v_pm public.payment_methods%rowtype; v_cust uuid; v_oid uuid; v_no text; v_token text;
  v_dpart text; l jsonb; v_existing record; pid uuid; v_pm_snap jsonb;
begin
  if not p_is_admin and (select count(*) from public.orders where customer_phone = public.norm_phone(v_c->>'phone') and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'TERLALU_BANYAK: Terlalu banyak pesanan dari nomor ini. Coba lagi nanti.';
  end if;
  if v_key is not null then
    select order_no, track_token, total, dp_amount into v_existing from public.orders where idempotency_key = v_key;
    if found then
      return jsonb_build_object('order_no', v_existing.order_no, 'track_token', v_existing.track_token,
        'total', v_existing.total, 'dp_amount', v_existing.dp_amount, 'duplicate', true);
    end if;
  end if;
  if not p_is_admin and coalesce(v_web->>'status', 'aktif') <> 'aktif' then
    raise exception 'WEBSITE_TUTUP: Pemesanan sedang ditutup.';
  end if;
  if length(v_name) < 2 or length(v_name) > 120 then raise exception 'DATA_TIDAK_VALID: Nama wajib diisi (2 sampai 120 karakter).'; end if;
  if length(v_phone) < 9 or length(v_phone) > 16 then raise exception 'DATA_TIDAK_VALID: Nomor WhatsApp tidak valid.'; end if;
  if v_delivery not in ('kirim', 'pickup') then raise exception 'DATA_TIDAK_VALID: Metode pengambilan tidak valid.'; end if;
  if v_delivery = 'pickup' and not p_is_admin and not coalesce((v_ship->>'pickup_enabled')::boolean, false) then
    raise exception 'PICKUP_TIDAK_TERSEDIA: Pengambilan di tempat belum tersedia.';
  end if;
  if v_delivery = 'kirim' and (v_addr is null or length(v_addr) < 10) then
    raise exception 'DATA_TIDAK_VALID: Alamat pengiriman wajib diisi lengkap.';
  end if;
  if v_pm_id is null then raise exception 'DATA_TIDAK_VALID: Pilih metode pembayaran.'; end if;
  select * into v_pm from public.payment_methods where id = v_pm_id and is_active and (show_to_customer or p_is_admin);
  if not found then raise exception 'METODE_BAYAR_TIDAK_VALID: Metode pembayaran tidak tersedia.'; end if;

  v_q := public.calc_quote(p_payload->'items', v_phone, v_pm_id, v_mode);

  insert into public.customers(name, phone, email, address) values (v_name, v_phone, v_email, v_addr)
  on conflict (phone) do update set name = excluded.name, email = coalesce(excluded.email, public.customers.email),
    address = coalesce(excluded.address, public.customers.address)
  returning id into v_cust;

  v_dpart := to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD');
  v_no := 'CS' || v_dpart || '-' || lpad(public._next_counter('order-' || v_dpart)::text, 4, '0');
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_pm_snap := jsonb_build_object('id', v_pm.id, 'name', v_pm.name, 'kind', v_pm.kind, 'account_name', v_pm.account_name,
    'account_number', v_pm.account_number, 'instructions', v_pm.instructions, 'qris_path', v_pm.qris_path,
    'fee_type', v_pm.product_fee_type, 'fee_value', v_pm.product_fee_value);

  insert into public.orders(order_no, track_token, idempotency_key, customer_id, customer_name, customer_phone, customer_email,
      delivery_method, shipping_address, notes, source, pay_mode, payment_method_id, payment_method_snapshot,
      subtotal, order_discount, payment_fee, total, dp_amount, pricing_snapshot)
  values (v_no, v_token, v_key, v_cust, v_name, v_phone, v_email, v_delivery, v_addr,
      left(nullif(btrim(coalesce(p_payload->>'notes', '')), ''), 1000),
      case when p_is_admin then 'admin' else 'website' end, v_mode, v_pm.id, v_pm_snap,
      (v_q->>'subtotal')::numeric, (v_q->>'order_discount')::numeric, (v_q->>'payment_fee')::numeric,
      (v_q->>'total')::numeric, (v_q->>'dp_amount')::numeric,
      v_q - 'promo_ids')
  returning id into v_oid;

  for l in select * from jsonb_array_elements(v_q->'lines') loop
    insert into public.order_items(order_id, product_id, variant_id, product_name, variant_name, sku, unit, qty,
        base_price, unit_price, discount, subtotal, price_rule, promo_name, hpp_unit)
    values (v_oid, (l->>'product_id')::uuid, (l->>'variant_id')::uuid, l->>'product_name', l->>'variant_name', l->>'sku', l->>'unit',
        (l->>'qty')::int, (l->>'base_price')::numeric, (l->>'unit_price')::numeric, (l->>'discount')::numeric,
        (l->>'subtotal')::numeric, l->>'price_rule', nullif(l->>'promo_name', ''),
        coalesce(public.recipe_unit_cost((l->>'product_id')::uuid, (l->>'variant_id')::uuid), 0));
  end loop;

  for pid in select distinct (x)::uuid from jsonb_array_elements_text(v_q->'promo_ids') x loop
    update public.promotions set used_count = used_count + 1 where id = pid;
  end loop;

  insert into public.order_status_history(order_id, to_status, note, actor) values (v_oid, 'menunggu_pembayaran', 'Pesanan dibuat', auth.uid());
  perform public._issue_invoice(v_oid, 'product');
  insert into public.notifications(type, title, body, link)
  values ('pesanan_baru', 'Pesanan baru ' || v_no, v_name || ' memesan senilai Rp' || to_char((v_q->>'total')::numeric, 'FM999G999G999G990'), '/admin/pesanan?id=' || v_oid);

  return jsonb_build_object('order_no', v_no, 'track_token', v_token, 'total', (v_q->>'total')::numeric,
    'dp_amount', (v_q->>'dp_amount')::numeric, 'duplicate', false);
end $$;

create or replace function public.create_order(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return public._create_order_core(p_payload, false);
end $$;

create or replace function public.admin_create_order(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.app_require('pesanan', 'edit');
  perform public._rpc_on();
  return public._create_order_core(p_payload, true);
end $$;

-- ---------------------------------------------------------------------
-- Pembayaran
-- ---------------------------------------------------------------------
create or replace function public.submit_payment_proof(p_token text, p_kind text, p_amount numeric, p_method text, p_proof_path text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_id uuid;
begin
  select * into o from public.orders where track_token = p_token;
  if not found then raise exception 'PESANAN_TIDAK_DITEMUKAN'; end if;
  if o.status = 'dibatalkan' then raise exception 'PESANAN_DIBATALKAN: Pesanan sudah dibatalkan.'; end if;
  if p_kind not in ('product', 'shipping') then raise exception 'DATA_TIDAK_VALID'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'DATA_TIDAK_VALID: Nominal pembayaran tidak valid.'; end if;
  if p_kind = 'shipping' and o.shipping_total <= 0 then raise exception 'DATA_TIDAK_VALID: Belum ada tagihan pengiriman.'; end if;
  if p_proof_path is null or p_proof_path not like p_token || '/%' then raise exception 'DATA_TIDAK_VALID: Bukti pembayaran wajib diunggah.'; end if;
  if (select count(*) from public.payments where order_id = o.id and status = 'menunggu_verifikasi') >= 5 then
    raise exception 'TERLALU_BANYAK: Masih ada beberapa bukti yang menunggu verifikasi.';
  end if;
  insert into public.payments(order_id, kind, amount, method, status, proof_path, source, note)
  values (o.id, p_kind, round(p_amount), coalesce(p_method, o.payment_method_snapshot->>'name'), 'menunggu_verifikasi', p_proof_path, 'customer', left(p_note, 500))
  returning id into v_id;
  perform public._rpc_on();
  perform public._recalc_payment(o.id);
  insert into public.notifications(type, title, body, link)
  values ('bukti_bayar', 'Bukti pembayaran ' || o.order_no, 'Rp' || to_char(round(p_amount), 'FM999G999G999G990') || ' menunggu verifikasi.', '/admin/transaksi');
  return jsonb_build_object('payment_id', v_id, 'status', 'menunggu_verifikasi');
end $$;

create or replace function public.verify_payment(p_payment uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p public.payments%rowtype;
begin
  perform public.app_require('transaksi', 'edit'); perform public._rpc_on();
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Pembayaran tidak ditemukan.'; end if;
  if p.status <> 'menunggu_verifikasi' then raise exception 'Pembayaran ini sudah diproses (%).', p.status; end if;
  if not p_approve and (p_note is null or btrim(p_note) = '') then raise exception 'Alasan penolakan wajib diisi.'; end if;
  update public.payments set status = case when p_approve then 'terverifikasi' else 'ditolak' end,
    verified_by = auth.uid(), verified_at = now(), note = coalesce(nullif(btrim(p_note), ''), note) where id = p_payment;
  perform public._recalc_payment(p.order_id);
end $$;

create or replace function public.record_payment(p_order uuid, p_kind text, p_amount numeric, p_method text, p_paid_at timestamptz default now(), p_note text default null, p_proof text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; o public.orders%rowtype;
begin
  perform public.app_require('transaksi', 'edit'); perform public._rpc_on();
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status = 'dibatalkan' then raise exception 'Pesanan sudah dibatalkan.'; end if;
  if p_kind not in ('product', 'shipping') then raise exception 'Jenis pembayaran tidak valid.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal harus lebih dari 0.'; end if;
  if p_kind = 'shipping' and o.shipping_total <= 0 then raise exception 'Belum ada tagihan pengiriman.'; end if;
  insert into public.payments(order_id, kind, amount, method, status, proof_path, paid_at, source, verified_by, verified_at, note)
  values (p_order, p_kind, round(p_amount), p_method, 'terverifikasi', p_proof, coalesce(p_paid_at, now()), 'admin', auth.uid(), now(), p_note)
  returning id into v_id;
  perform public._recalc_payment(p_order);
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Stok produk jadi untuk pesanan
-- ---------------------------------------------------------------------
create or replace function public._move_stock(p_type text, p_id uuid, p_delta numeric, p_dir text, p_src text, p_src_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_before numeric; v_after numeric; v_name text;
begin
  perform set_config('app.rpc', '1', true);
  if p_type = 'ingredient' then
    select stock_qty, name into v_before, v_name from public.ingredients where id = p_id for update;
    if not found then raise exception 'Bahan tidak ditemukan.'; end if;
    v_after := v_before + p_delta;
    if v_after < 0 then raise exception 'STOK_KURANG: Stok % tidak cukup (tersisa %, dibutuhkan %).', v_name, v_before, abs(p_delta); end if;
    update public.ingredients set stock_qty = v_after where id = p_id;
  else
    select v.stock_qty, p.name || ' / ' || v.name into v_before, v_name from public.product_variants v join public.products p on p.id = v.product_id where v.id = p_id for update of v;
    if not found then raise exception 'Varian tidak ditemukan.'; end if;
    v_after := v_before + p_delta;
    if v_after < 0 then raise exception 'STOK_KURANG: Stok % tidak cukup (tersisa %, dibutuhkan %).', v_name, v_before, abs(p_delta); end if;
    update public.product_variants set stock_qty = v_after where id = p_id;
  end if;
  insert into public.inventory_movements(item_type, item_id, item_name, direction, qty_change, qty_before, qty_after, source_type, source_id, reason, actor)
  values (p_type, p_id, v_name, p_dir, p_delta, v_before, v_after, p_src, p_src_id, p_reason, auth.uid());
end $$;

create or replace function public._order_stock(p_order uuid, p_deduct boolean) returns void language plpgsql security definer set search_path = public as $$
declare it record; o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order;
  if p_deduct and o.stock_deducted then return; end if;
  if not p_deduct and not o.stock_deducted then return; end if;
  for it in select oi.variant_id, oi.qty from public.order_items oi join public.product_variants v on v.id = oi.variant_id
            where oi.order_id = p_order and v.track_stock loop
    if p_deduct then
      perform public._move_stock('variant', it.variant_id, -it.qty, 'keluar', 'pesanan', p_order, 'Pesanan ' || o.order_no);
    else
      perform public._move_stock('variant', it.variant_id, it.qty, 'masuk', 'pesanan', p_order, 'Pembatalan ' || o.order_no);
    end if;
  end loop;
  update public.orders set stock_deducted = p_deduct where id = p_order;
end $$;

create or replace function public.set_order_status(p_order uuid, p_to text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_has_ship boolean;
begin
  perform public.app_require('pesanan', 'edit'); perform public._rpc_on();
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status = p_to then return; end if;
  if not exists (select 1 from public.order_status_flow where from_status = o.status and to_status = p_to) then
    raise exception 'Perubahan status dari % ke % tidak diizinkan.', o.status, p_to;
  end if;
  if p_to = 'dibatalkan' and (p_note is null or btrim(p_note) = '') then raise exception 'Alasan pembatalan wajib diisi.'; end if;
  if p_to in ('menunggu_diproses', 'dalam_produksi') and o.paid_total < o.dp_amount then
    raise exception 'Pembayaran belum memenuhi nominal DP (Rp%).', o.dp_amount;
  end if;
  if p_to in ('siap_dikirim', 'selesai') and o.payment_status <> 'lunas' then
    raise exception 'Pesanan belum lunas.';
  end if;
  if p_to = 'menunggu_pembayaran_pengiriman' and o.shipping_total <= 0 then
    raise exception 'Isi biaya pengiriman dan terbitkan invoice pengiriman lebih dulu.';
  end if;
  if p_to = 'siap_dikirim' and o.delivery_method <> 'pickup' and o.shipping_payment_status not in ('lunas', 'tidak_ada') then
    raise exception 'Tagihan pengiriman belum lunas.';
  end if;
  if p_to = 'dalam_pengiriman' then
    select exists (select 1 from public.shipments s where s.order_id = p_order and (s.method = 'pickup' or (s.courier is not null and s.tracking_no is not null))) into v_has_ship;
    if not v_has_ship then raise exception 'Isi kurir dan nomor resi di menu Pengiriman terlebih dahulu.'; end if;
  end if;
  if p_to = 'siap_dikemas' then perform public._order_stock(p_order, true); end if;
  if p_to = 'dibatalkan' then
    perform public._order_stock(p_order, false);
    update public.orders set cancelled_reason = p_note where id = p_order;
  end if;
  perform public._set_status(p_order, p_to, p_note);
  if p_to = 'dalam_pengiriman' then
    update public.shipments set status = 'dalam_pengiriman', shipped_at = coalesce(shipped_at, now()) where order_id = p_order;
  elsif p_to = 'selesai' then
    update public.shipments set status = 'diterima', delivered_at = coalesce(delivered_at, now()) where order_id = p_order and status <> 'dibatalkan';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Penyesuaian harga manual (dengan persetujuan Owner di atas batas)
-- ---------------------------------------------------------------------
create or replace function public.apply_adjustment(p_order uuid, p_amount numeric, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_limit numeric := coalesce((public.setting('pricing_rules')->>'admin_adjust_limit')::numeric, 50000);
begin
  perform public.app_require('pesanan', 'edit'); perform public._rpc_on();
  if p_reason is null or length(btrim(p_reason)) < 5 then raise exception 'Alasan penyesuaian wajib diisi (minimal 5 karakter).'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status not in ('menunggu_pembayaran', 'menunggu_verifikasi', 'pembayaran_sebagian', 'menunggu_diproses') then
    raise exception 'Penyesuaian hanya bisa dilakukan sebelum produksi dimulai.';
  end if;
  p_amount := round(p_amount);
  if abs(p_amount) > v_limit and public.app_role() <> 'owner' then
    update public.orders set pending_adjustment = p_amount, pending_adjustment_reason = btrim(p_reason) where id = p_order;
    insert into public.notifications(type, title, body, link)
    values ('persetujuan', 'Penyesuaian harga butuh persetujuan', o.order_no || ': ' || p_amount || ' (' || btrim(p_reason) || ')', '/admin/pesanan?id=' || p_order);
    return 'menunggu_owner';
  end if;
  update public.orders set adjustment_amount = p_amount, adjustment_reason = btrim(p_reason), pending_adjustment = null, pending_adjustment_reason = null where id = p_order;
  perform public._recalc_totals(p_order);
  perform public._issue_invoice(p_order, 'product');
  perform public._recalc_payment(p_order);
  return 'diterapkan';
end $$;

create or replace function public.decide_adjustment(p_order uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if public.app_role() <> 'owner' then raise exception 'FORBIDDEN: Hanya Owner yang dapat menyetujui penyesuaian ini.' using errcode = '42501'; end if;
  perform public._rpc_on();
  select * into o from public.orders where id = p_order for update;
  if o.pending_adjustment is null then raise exception 'Tidak ada penyesuaian yang menunggu.'; end if;
  if p_approve then
    update public.orders set adjustment_amount = pending_adjustment, adjustment_reason = pending_adjustment_reason where id = p_order;
    perform public._recalc_totals(p_order);
    perform public._issue_invoice(p_order, 'product');
  end if;
  update public.orders set pending_adjustment = null, pending_adjustment_reason = null where id = p_order;
  perform public._recalc_payment(p_order);
end $$;

-- ---------------------------------------------------------------------
-- Pengiriman dan invoice pengiriman
-- ---------------------------------------------------------------------
create or replace function public.set_shipping(p_order uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype; v_method text := coalesce(p_payload->>'method', 'kurir');
  v_cost numeric := round(coalesce((p_payload->>'cost')::numeric, 0));
  v_pm_id uuid := nullif(p_payload->>'payment_method_id', '')::uuid;
  v_pm public.payment_methods%rowtype; v_fee numeric := 0; v_photos text[];
  v_issue boolean := coalesce((p_payload->>'issue_invoice')::boolean, false);
begin
  perform public.app_require('pengiriman', 'edit'); perform public._rpc_on();
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status in ('dibatalkan', 'selesai') then raise exception 'Pesanan sudah %.', o.status; end if;
  if v_method not in ('kurir', 'pickup') then raise exception 'Metode pengiriman tidak valid.'; end if;
  if v_cost < 0 then raise exception 'Ongkos kirim tidak boleh negatif.'; end if;
  if v_method = 'pickup' then v_cost := 0; end if;
  select coalesce(array_agg(x), '{}') into v_photos from jsonb_array_elements_text(coalesce(p_payload->'packing_photos', '[]'::jsonb)) x;

  insert into public.shipments(order_id, method, courier, tracking_no, origin_address, destination_address, cost, packing_photos, notes, status)
  values (p_order, v_method, nullif(btrim(coalesce(p_payload->>'courier', '')), ''), nullif(btrim(coalesce(p_payload->>'tracking_no', '')), ''),
          p_payload->>'origin_address', coalesce(p_payload->>'destination_address', o.shipping_address), v_cost, v_photos, p_payload->>'notes',
          coalesce(p_payload->>'status', 'menunggu'))
  on conflict (order_id) do update set method = excluded.method, courier = excluded.courier, tracking_no = excluded.tracking_no,
    origin_address = excluded.origin_address, destination_address = excluded.destination_address, cost = excluded.cost,
    packing_photos = excluded.packing_photos, notes = excluded.notes, status = excluded.status;

  if exists (select 1 from public.payments where order_id = p_order and kind = 'shipping' and status = 'terverifikasi') then
    -- tagihan pengiriman sudah dibayar: hanya data resi yang boleh berubah
    return jsonb_build_object('invoice', null, 'locked', true);
  end if;

  if v_issue or exists (select 1 from public.invoices where order_id = p_order and type = 'shipping') then
    if v_pm_id is not null then select * into v_pm from public.payment_methods where id = v_pm_id and is_active; end if;
    if v_pm.id is not null and v_cost > 0 then v_fee := public._calc_fee(v_pm, v_cost, 'shipping'); end if;
    update public.orders set shipping_cost = v_cost, shipping_fee = v_fee, shipping_total = v_cost + v_fee,
      shipping_payment_status = case when v_cost + v_fee > 0 then 'belum_dibayar' else 'tidak_ada' end where id = p_order;
    perform public._issue_invoice(p_order, 'shipping', v_pm_id);
    perform public._recalc_payment(p_order);
    insert into public.notifications(type, title, body, link)
    values ('tagihan_pengiriman', 'Invoice pengiriman ' || o.order_no, 'Total Rp' || to_char(v_cost + v_fee, 'FM999G999G999G990'), '/admin/pengiriman');
  end if;
  return jsonb_build_object('invoice', v_issue, 'shipping_total', v_cost + v_fee, 'locked', false);
end $$;

-- ---------------------------------------------------------------------
-- Refund
-- ---------------------------------------------------------------------
create or replace function public.decide_refund(p_refund uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.refunds%rowtype; v_limit numeric := coalesce((public.setting('pricing_rules')->>'admin_refund_limit')::numeric, 0);
begin
  perform public.app_require('komplain', 'edit'); perform public._rpc_on();
  select * into f from public.refunds where id = p_refund for update;
  if f.status <> 'diajukan' then raise exception 'Refund sudah diproses.'; end if;
  if p_approve and public.app_role() <> 'owner' and f.amount > v_limit then
    raise exception 'FORBIDDEN: Refund di atas Rp% hanya dapat disetujui Owner.', v_limit using errcode = '42501';
  end if;
  if p_approve and f.amount > (select paid_total from public.orders where id = f.order_id) then
    raise exception 'Nominal refund melebihi pembayaran yang telah diterima.';
  end if;
  update public.refunds set status = case when p_approve then 'disetujui' else 'ditolak' end,
    decided_by = auth.uid(), decided_at = now(), note = coalesce(nullif(btrim(p_note), ''), note) where id = p_refund;
end $$;

create or replace function public.pay_refund(p_refund uuid, p_method text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.refunds%rowtype;
begin
  perform public.app_require('komplain', 'edit'); perform public._rpc_on();
  select * into f from public.refunds where id = p_refund for update;
  if f.status <> 'disetujui' then raise exception 'Refund harus disetujui lebih dulu.'; end if;
  update public.refunds set status = 'dibayarkan', paid_at = now(), method = p_method, note = coalesce(nullif(btrim(p_note), ''), note) where id = p_refund;
  perform public._recalc_payment(f.order_id);
end $$;

-- ---------------------------------------------------------------------
-- Stok, pembelian, produksi
-- ---------------------------------------------------------------------
create or replace function public.adjust_stock(p_item_type text, p_item_id uuid, p_delta numeric, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_require('stok', 'edit'); perform public._rpc_on();
  if p_item_type not in ('ingredient', 'variant') then raise exception 'Jenis item tidak valid.'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'Perubahan stok tidak boleh nol.'; end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then raise exception 'Alasan penyesuaian wajib diisi.'; end if;
  perform public._move_stock(p_item_type, p_item_id, p_delta, case when p_delta > 0 then 'masuk' else 'keluar' end, 'penyesuaian', null, btrim(p_reason));
end $$;

create or replace function public.receive_purchase(p_purchase uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pu public.purchases%rowtype; it record;
begin
  perform public.app_require('pembelian', 'edit'); perform public._rpc_on();
  select * into pu from public.purchases where id = p_purchase for update;
  if not found then raise exception 'Pembelian tidak ditemukan.'; end if;
  if pu.status = 'diterima' then raise exception 'Barang sudah diterima.'; end if;
  if pu.status = 'dibatalkan' then raise exception 'Pembelian dibatalkan.'; end if;
  if not exists (select 1 from public.purchase_items where purchase_id = p_purchase) then raise exception 'Pembelian belum memiliki barang.'; end if;
  for it in select * from public.purchase_items where purchase_id = p_purchase loop
    perform public._move_stock('ingredient', it.ingredient_id, it.qty, 'masuk', 'pembelian', p_purchase, 'Pembelian ' || pu.purchase_no);
    update public.ingredients set unit_cost = it.unit_price where id = it.ingredient_id;
    insert into public.ingredient_price_history(ingredient_id, unit_cost, supplier_id, source) values (it.ingredient_id, it.unit_price, pu.supplier_id, pu.purchase_no);
  end loop;
  update public.purchases set status = 'diterima', received_at = now() where id = p_purchase;
end $$;

create or replace function public.add_purchase_payment(p_purchase uuid, p_amount numeric, p_method text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare pu public.purchases%rowtype; v_paid numeric;
begin
  perform public.app_require('pembelian', 'edit'); perform public._rpc_on();
  select * into pu from public.purchases where id = p_purchase for update;
  if not found then raise exception 'Pembelian tidak ditemukan.'; end if;
  if pu.status = 'dibatalkan' then raise exception 'Pembelian dibatalkan.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal harus lebih dari 0.'; end if;
  if pu.paid_amount + round(p_amount) > pu.total then raise exception 'Pembayaran melebihi total pembelian (Rp%).', pu.total; end if;
  insert into public.purchase_payments(purchase_id, amount, method, note, created_by) values (p_purchase, round(p_amount), p_method, p_note, auth.uid());
  v_paid := pu.paid_amount + round(p_amount);
  update public.purchases set paid_amount = v_paid, payment_status = case when v_paid >= total then 'lunas' else 'sebagian' end where id = p_purchase;
end $$;

create or replace function public.start_production(p_production uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pr public.production_orders%rowtype; rc public.recipes%rowtype; it record; v_snap jsonb := '[]'::jsonb; v_need numeric;
begin
  perform public.app_require('produksi', 'edit'); perform public._rpc_on();
  select * into pr from public.production_orders where id = p_production for update;
  if not found then raise exception 'Perintah produksi tidak ditemukan.'; end if;
  if pr.status <> 'direncanakan' then raise exception 'Produksi sudah % dan tidak dapat dimulai.', pr.status; end if;
  select * into rc from public.recipes where id = pr.recipe_id;
  if not found then raise exception 'Pilih resep untuk produksi ini terlebih dahulu.'; end if;
  for it in select ri.ingredient_id, ri.qty, i.name, i.unit, i.unit_cost from public.recipe_items ri join public.ingredients i on i.id = ri.ingredient_id where ri.recipe_id = rc.id loop
    v_need := round(it.qty * pr.target_qty / rc.yield_qty, 3);
    perform public._move_stock('ingredient', it.ingredient_id, -v_need, 'keluar', 'produksi', p_production, 'Produksi ' || pr.production_no);
    v_snap := v_snap || jsonb_build_object('ingredient_id', it.ingredient_id, 'name', it.name, 'unit', it.unit, 'qty', v_need, 'unit_cost', it.unit_cost);
  end loop;
  update public.production_orders set status = 'berjalan', started_at = now(), materials_snapshot = v_snap,
    hpp_unit_snapshot = public.recipe_unit_cost(pr.product_id, pr.variant_id) where id = p_production;
  if pr.order_id is not null then
    if (select status from public.orders where id = pr.order_id) = 'menunggu_diproses' then
      perform public._set_status(pr.order_id, 'dalam_produksi', 'Produksi ' || pr.production_no || ' dimulai');
    end if;
  end if;
end $$;

create or replace function public.complete_production(p_production uuid, p_produced numeric, p_defect numeric, p_failed numeric, p_passed numeric, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare pr public.production_orders%rowtype;
begin
  perform public.app_require('produksi', 'edit'); perform public._rpc_on();
  select * into pr from public.production_orders where id = p_production for update;
  if not found then raise exception 'Perintah produksi tidak ditemukan.'; end if;
  if pr.status <> 'berjalan' then raise exception 'Produksi belum dimulai atau sudah selesai.'; end if;
  if least(p_produced, p_defect, p_failed, p_passed) < 0 then raise exception 'Jumlah tidak boleh negatif.'; end if;
  if p_passed + p_defect + p_failed <> p_produced then raise exception 'Lolos QC + rusak + gagal harus sama dengan jumlah hasil produksi.'; end if;
  insert into public.production_results(production_id, produced_qty, defect_qty, failed_qty, passed_qty, qc_notes, created_by)
  values (p_production, p_produced, p_defect, p_failed, p_passed, p_notes, auth.uid());
  if p_passed > 0 and pr.variant_id is not null then
    perform public._move_stock('variant', pr.variant_id, p_passed, 'masuk', 'produksi', p_production, 'Lolos QC ' || pr.production_no);
  end if;
  update public.production_orders set status = 'selesai', finished_at = now() where id = p_production;
  if pr.order_id is not null and (select status from public.orders where id = pr.order_id) = 'dalam_produksi' then
    perform public._set_status(pr.order_id, 'quality_control', 'Produksi ' || pr.production_no || ' selesai');
  end if;
  insert into public.notifications(type, title, body, link) values ('produksi_selesai', 'Produksi selesai ' || pr.production_no, 'Lolos QC ' || p_passed || ' dari ' || p_produced, '/admin/produksi');
end $$;

-- ---------------------------------------------------------------------
-- Pengguna admin
-- ---------------------------------------------------------------------
create or replace function public.owner_link_admin(p_email text, p_role text, p_name text default null)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid;
begin
  if public.app_role() <> 'owner' then raise exception 'FORBIDDEN: Hanya Owner.' using errcode = '42501'; end if;
  if p_role not in ('owner', 'admin', 'staff') then raise exception 'Peran tidak valid.'; end if;
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then raise exception 'Akun % belum dibuat di Supabase Authentication. Buat dulu di Authentication > Users.', p_email; end if;
  insert into public.admin_users(user_id, email, full_name, role) values (v_uid, lower(btrim(p_email)), p_name, p_role)
  on conflict (user_id) do update set role = excluded.role, full_name = coalesce(excluded.full_name, public.admin_users.full_name), is_active = true;
end $$;

create or replace function public.guard_last_owner() returns trigger language plpgsql as $$
begin
  if old.role = 'owner' and old.is_active and (new.role <> 'owner' or not new.is_active)
     and not exists (select 1 from public.admin_users where role = 'owner' and is_active and user_id <> old.user_id) then
    raise exception 'Harus ada minimal satu Owner aktif.';
  end if;
  return new;
end $$;
create trigger trg_last_owner before update on public.admin_users for each row execute function public.guard_last_owner();

-- Dipanggil sekali dari SQL Editor untuk membuat Owner pertama.
create or replace function public.bootstrap_owner(p_email text) returns text
language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid;
begin
  if exists (select 1 from public.admin_users where role = 'owner') then raise exception 'Owner sudah ada. Gunakan menu Pengaturan > Pengguna.'; end if;
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then raise exception 'Akun % belum dibuat di Authentication > Users.', p_email; end if;
  insert into public.admin_users(user_id, email, role) values (v_uid, lower(btrim(p_email)), 'owner');
  return 'Owner dibuat untuk ' || p_email;
end $$;

-- ---------------------------------------------------------------------
-- Login: pencatatan percobaan (hanya dipanggil Edge Function dengan service_role)
-- ---------------------------------------------------------------------
create or replace function public.login_lock_status(p_email text, p_ip text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_key text := md5(lower(btrim(p_email))); v_ipk text := case when p_ip is null then null else md5(p_ip) end;
  v_last_ok timestamptz; v_fails int; v_last_fail timestamptz; v_ip_fails int; v_until timestamptz;
begin
  select max(created_at) into v_last_ok from public.login_attempts where email_key = v_key and success;
  select count(*), max(created_at) into v_fails, v_last_fail from public.login_attempts
   where email_key = v_key and not success and created_at > now() - interval '15 minutes' and created_at > coalesce(v_last_ok, '-infinity');
  if v_fails >= 5 then v_until := v_last_fail + interval '15 minutes'; end if;
  if v_ipk is not null then
    select count(*) into v_ip_fails from public.login_attempts where ip_key = v_ipk and not success and created_at > now() - interval '15 minutes';
    if v_ip_fails >= 20 then v_until := greatest(coalesce(v_until, now()), now() + interval '15 minutes'); end if;
  end if;
  return jsonb_build_object('locked', v_until is not null and v_until > now(),
    'retry_after_seconds', case when v_until is not null and v_until > now() then ceil(extract(epoch from v_until - now())) else 0 end,
    'remaining_attempts', greatest(5 - coalesce(v_fails, 0), 0));
end $$;

create or replace function public.login_record(p_email text, p_ip text, p_success boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.login_attempts(email_key, ip_key, success) values (md5(lower(btrim(p_email))), case when p_ip is null then null else md5(p_ip) end, p_success);
  delete from public.login_attempts where created_at < now() - interval '2 days';
end $$;

create or replace function public.my_profile() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('user_id', user_id, 'email', email, 'full_name', full_name, 'role', role,
    'permissions', coalesce((select jsonb_object_agg(module, jsonb_build_object('view', can_view or can_edit, 'edit', can_edit)) from public.role_permissions rp where rp.role = au.role), '{}'::jsonb))
    from public.admin_users au where user_id = auth.uid() and is_active), 'null'::jsonb);
$$;
