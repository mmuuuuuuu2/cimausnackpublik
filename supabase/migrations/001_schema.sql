-- CIMAU SNACK, migrasi 001: skema tabel.
-- Jalankan berurutan: 001 -> 002 -> 003 -> 004 -> 005.
-- Semua nominal rupiah memakai numeric(14,0) (tanpa pecahan).

-- ---------------------------------------------------------------------
-- Pengguna admin, hak akses, pengaturan
-- ---------------------------------------------------------------------
create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'staff' check (role in ('owner','admin','staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.role_permissions (
  role text not null check (role in ('owner','admin','staff')),
  module text not null,
  can_view boolean not null default false,
  can_edit boolean not null default false,
  primary key (role, module)
);

-- Satu tabel pengaturan: identitas bisnis, pembayaran umum, aturan harga, DP, invoice, pengiriman, status website.
create table public.settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table public.login_attempts (
  id bigserial primary key,
  email_key text not null,
  ip_key text,
  success boolean not null,
  created_at timestamptz not null default now()
);
create index on public.login_attempts (email_key, created_at desc);
create index on public.login_attempts (ip_key, created_at desc);

-- ---------------------------------------------------------------------
-- Katalog
-- ---------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  image_path text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null,
  slug text not null unique,
  short_description text,
  description text,
  category_id uuid references public.categories(id) on delete set null,
  base_price numeric(14,0) not null default 0 check (base_price >= 0),
  unit text not null default 'toples',
  weight_grams int not null default 0 check (weight_grams >= 0),
  is_available boolean not null default true,
  is_published boolean not null default false,
  is_featured boolean not null default false,
  is_archived boolean not null default false,
  internal_note text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.products (category_id);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  sku text unique,
  price numeric(14,0) check (price is null or price >= 0), -- null = pakai harga dasar produk
  stock_qty numeric(14,2) not null default 0,
  track_stock boolean not null default false,
  weight_grams int check (weight_grams is null or weight_grams >= 0),
  is_available boolean not null default true,
  is_archived boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.product_variants (product_id);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  path text not null,
  alt text,
  sort_order int not null default 0,
  is_primary boolean not null default false
);
create index on public.product_images (product_id);

-- Harga bertingkat: per jumlah, per jenis pelanggan (customer_group), per produk atau varian.
create table public.price_tiers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  customer_group text check (customer_group in ('retail','reseller','grosir','khusus')),
  min_qty int not null check (min_qty >= 1),
  unit_price numeric(14,0) not null check (unit_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.price_tiers (product_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  email text,
  address text,
  notes text,
  price_group text not null default 'retail' check (price_group in ('retail','reseller','grosir','khusus')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customer_pricing (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  unit_price numeric(14,0) not null check (unit_price >= 0),
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index customer_pricing_uq on public.customer_pricing
  (customer_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('percent','nominal','fixed_price')),
  value numeric(14,2) not null check (value >= 0),
  applies_to text not null default 'line' check (applies_to in ('line','order')),
  product_ids uuid[] not null default '{}',
  bundle_required boolean not null default false,
  min_qty int not null default 1 check (min_qty >= 1),
  min_subtotal numeric(14,0) not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit int check (usage_limit is null or usage_limit > 0),
  used_count int not null default 0,
  is_active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Pembayaran dan pesanan
-- ---------------------------------------------------------------------
create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'bank' check (kind in ('bank','ewallet','qris','cash')),
  account_name text,
  account_number text,
  instructions text,
  qris_path text,
  is_active boolean not null default true,
  show_to_customer boolean not null default true,
  product_fee_type text not null default 'fixed' check (product_fee_type in ('fixed','percent')),
  product_fee_value numeric(14,2) not null default 0 check (product_fee_value >= 0),
  shipping_fee_type text not null default 'fixed' check (shipping_fee_type in ('fixed','percent')),
  shipping_fee_value numeric(14,2) not null default 0 check (shipping_fee_value >= 0),
  min_fee numeric(14,0) not null default 0,
  max_fee numeric(14,0),
  note text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  track_token text not null unique,
  idempotency_key text unique,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  delivery_method text not null default 'kirim' check (delivery_method in ('kirim','pickup')),
  shipping_address text,
  notes text,
  source text not null default 'website' check (source in ('website','admin')),
  status text not null default 'menunggu_pembayaran',
  payment_status text not null default 'belum_dibayar'
    check (payment_status in ('belum_dibayar','menunggu_verifikasi','dibayar_sebagian','lunas','ditolak','dikembalikan')),
  pay_mode text not null default 'full' check (pay_mode in ('full','dp')),
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  payment_method_snapshot jsonb,
  subtotal numeric(14,0) not null default 0,       -- jumlah semua baris setelah diskon baris
  order_discount numeric(14,0) not null default 0, -- diskon level pesanan (promo bundling / minimum belanja)
  adjustment_amount numeric(14,0) not null default 0,  -- penyesuaian manual yang sudah disetujui (+/-)
  adjustment_reason text,
  pending_adjustment numeric(14,0),                -- menunggu persetujuan Owner
  pending_adjustment_reason text,
  payment_fee numeric(14,0) not null default 0,
  total numeric(14,0) not null default 0,
  dp_amount numeric(14,0) not null default 0,
  paid_total numeric(14,0) not null default 0,
  pricing_snapshot jsonb,
  shipping_cost numeric(14,0) not null default 0,
  shipping_fee numeric(14,0) not null default 0,
  shipping_total numeric(14,0) not null default 0,
  shipping_paid numeric(14,0) not null default 0,
  shipping_payment_status text not null default 'belum_ditagih'
    check (shipping_payment_status in ('belum_ditagih','belum_dibayar','menunggu_verifikasi','dibayar_sebagian','lunas','tidak_ada')),
  stock_deducted boolean not null default false,
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.orders (status);
create index on public.orders (created_at desc);
create index on public.orders (customer_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name text not null,
  variant_name text,
  sku text,
  unit text,
  qty int not null check (qty > 0),
  base_price numeric(14,0) not null,
  unit_price numeric(14,0) not null,   -- harga satuan sebelum promo
  discount numeric(14,0) not null default 0, -- total diskon baris
  subtotal numeric(14,0) not null,
  price_rule text,
  promo_name text,
  hpp_unit numeric(14,2) not null default 0
);
create index on public.order_items (order_id);

create table public.order_status_flow (
  from_status text not null,
  to_status text not null,
  primary key (from_status, to_status)
);

create table public.order_status_history (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  note text,
  actor uuid,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.order_status_history (order_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null default 'product' check (kind in ('product','shipping')),
  amount numeric(14,0) not null check (amount > 0),
  method text,
  status text not null default 'menunggu_verifikasi'
    check (status in ('menunggu_verifikasi','terverifikasi','ditolak','dikembalikan')),
  proof_path text,
  paid_at timestamptz not null default now(),
  source text not null default 'customer' check (source in ('customer','admin')),
  verified_by uuid,
  verified_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create index on public.payments (order_id);
create index on public.payments (status);

create table public.invoice_counters (
  key text primary key,
  last_value int not null default 0
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  type text not null check (type in ('product','shipping')),
  order_id uuid not null references public.orders(id) on delete cascade,
  issued_at timestamptz not null default now(),
  snapshot jsonb not null,
  unique (order_id, type)
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  method text not null default 'kurir' check (method in ('kurir','pickup')),
  courier text,
  tracking_no text,
  origin_address text,
  destination_address text,
  cost numeric(14,0) not null default 0,
  packing_photos text[] not null default '{}',
  status text not null default 'menunggu' check (status in ('menunggu','dikemas','siap_dikirim','dalam_pengiriman','diterima','dibatalkan')),
  notes text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Stok, bahan, resep, produksi, supplier, pembelian
-- ---------------------------------------------------------------------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  phone text,
  whatsapp text,
  address text,
  supplies text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'bahan' check (kind in ('bahan','kemasan')),
  unit text not null default 'gram',
  stock_qty numeric(14,3) not null default 0,
  min_stock numeric(14,3) not null default 0,
  unit_cost numeric(14,4) not null default 0, -- harga pembelian terakhir per satuan
  supplier_id uuid references public.suppliers(id) on delete set null,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.ingredient_price_history (
  id bigserial primary key,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  unit_cost numeric(14,4) not null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  source text,
  created_at timestamptz not null default now()
);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  name text,
  yield_qty numeric(14,3) not null default 1 check (yield_qty > 0),
  labor_cost numeric(14,0) not null default 0,
  overhead_cost numeric(14,0) not null default 0, -- gas, listrik, biaya produksi
  other_cost numeric(14,0) not null default 0,
  notes text,
  created_at timestamptz not null default now()
);
create unique index recipes_uq on public.recipes
  (product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.recipe_items (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  qty numeric(14,4) not null check (qty > 0),
  unique (recipe_id, ingredient_id)
);

create table public.inventory_movements (
  id bigserial primary key,
  item_type text not null check (item_type in ('ingredient','variant')),
  item_id uuid not null,
  item_name text,
  direction text not null check (direction in ('masuk','keluar','penyesuaian')),
  qty_change numeric(14,3) not null,
  qty_before numeric(14,3) not null,
  qty_after numeric(14,3) not null,
  source_type text not null check (source_type in ('pembelian','produksi','pesanan','penyesuaian','inventarisasi')),
  source_id uuid,
  reason text,
  actor uuid,
  created_at timestamptz not null default now()
);
create index on public.inventory_movements (item_type, item_id, created_at desc);

create table public.production_orders (
  id uuid primary key default gen_random_uuid(),
  production_no text not null unique,
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete restrict,
  recipe_id uuid references public.recipes(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  target_qty numeric(14,2) not null check (target_qty > 0),
  scheduled_date date,
  status text not null default 'direncanakan' check (status in ('direncanakan','berjalan','selesai','dibatalkan')),
  hpp_unit_snapshot numeric(14,2),
  materials_snapshot jsonb,
  notes text,
  created_by uuid,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.production_results (
  id uuid primary key default gen_random_uuid(),
  production_id uuid not null references public.production_orders(id) on delete cascade,
  produced_qty numeric(14,2) not null check (produced_qty >= 0),
  defect_qty numeric(14,2) not null default 0 check (defect_qty >= 0),
  failed_qty numeric(14,2) not null default 0 check (failed_qty >= 0),
  passed_qty numeric(14,2) not null check (passed_qty >= 0),
  qc_notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_no text not null unique,
  supplier_id uuid references public.suppliers(id) on delete set null,
  purchase_date date not null default current_date,
  status text not null default 'draft' check (status in ('draft','dipesan','diterima','dibatalkan')),
  total numeric(14,0) not null default 0,
  paid_amount numeric(14,0) not null default 0,
  payment_status text not null default 'belum_dibayar' check (payment_status in ('belum_dibayar','sebagian','lunas')),
  proof_path text,
  notes text,
  received_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  qty numeric(14,3) not null check (qty > 0),
  unit_price numeric(14,4) not null check (unit_price >= 0)
);
create index on public.purchase_items (purchase_id);

create table public.purchase_payments (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  amount numeric(14,0) not null check (amount > 0),
  paid_at timestamptz not null default now(),
  method text,
  note text,
  created_by uuid
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null,
  description text,
  amount numeric(14,0) not null check (amount > 0),
  method text,
  proof_path text,
  created_by uuid,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Komplain dan refund
-- ---------------------------------------------------------------------
create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  customer_name text,
  customer_phone text,
  category text not null check (category in ('produk_rusak','produk_kurang','produk_salah','keterlambatan','kesalahan_pengiriman','masalah_pembayaran','lainnya')),
  description text not null,
  attachments text[] not null default '{}',
  status text not null default 'baru' check (status in ('baru','diproses','selesai','ditolak')),
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.complaint_messages (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  author_type text not null check (author_type in ('customer','admin')),
  author_id uuid,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  complaint_id uuid references public.complaints(id) on delete set null,
  amount numeric(14,0) not null check (amount > 0),
  reason text not null,
  status text not null default 'diajukan' check (status in ('diajukan','disetujui','ditolak','dibayarkan')),
  method text,
  requested_by uuid,
  decided_by uuid,
  decided_at timestamptz,
  paid_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Konten, media, aktivitas, notifikasi
-- ---------------------------------------------------------------------
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  path text not null,
  file_name text,
  mime_type text,
  size_bytes bigint,
  kind text not null default 'image' check (kind in ('image','document')),
  alt text,
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  unique (bucket, path)
);

create table public.banners (
  id uuid primary key default gen_random_uuid(),
  title text,
  subtitle text,
  button_label text,
  button_link text,
  desktop_path text,
  mobile_path text,
  sort_order int not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  image_path text,
  placement text not null default 'semua' check (placement in ('semua','katalog','produk','keranjang','checkout')),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.activity_logs (
  id bigserial primary key,
  actor uuid,
  actor_email text,
  action text not null,
  table_name text,
  record_id text,
  summary text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index on public.activity_logs (created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.notifications (is_read, created_at desc);
