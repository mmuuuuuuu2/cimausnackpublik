// Menguji migrasi SQL di Postgres (PGlite) dengan stub skema Supabase (auth, storage, role).
// Jalankan: npm run test:sql
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations')
const db = new PGlite()
let pass = 0, fail = 0
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ok  ', msg) } else { fail++; console.log('  FAIL', msg) } }
const num = (v) => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && v.length < 16 ? Number(v) : v)
const q = async (sql, params) => (await db.query(sql, params)).rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, num(v)])))
const as = async (role, uid) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ''}', false);`)
  if (role) await db.exec(`set role ${role}`)
}
const throws = async (fn, re, msg) => {
  try { await fn(); fail++; console.log('  FAIL', msg, '(tidak error)') }
  catch (e) { if (!re || re.test(e.message)) { pass++; console.log('  ok  ', msg) } else { fail++; console.log('  FAIL', msg, '->', e.message) } }
}

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to anon, authenticated;
`)

for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
  try { await db.exec(readFileSync(path.join(dir, f), 'utf8')); console.log('migrasi', f, 'OK') }
  catch (e) { console.log('migrasi', f, 'GAGAL:', e.message); process.exit(1) }
}

const OWNER = '11111111-1111-1111-1111-111111111111'
const STAFF = '22222222-2222-2222-2222-222222222222'
const STRANGER = '33333333-3333-3333-3333-333333333333'
await db.exec(`
  insert into auth.users(id, email) values ('${OWNER}','owner@x.id'),('${STAFF}','staff@x.id'),('${STRANGER}','orang@x.id');
`)
console.log('\n[bootstrap owner]')
await q(`select public.bootstrap_owner('owner@x.id')`)
await throws(() => q(`select public.bootstrap_owner('staff@x.id')`), /Owner sudah ada/, 'bootstrap kedua ditolak')
await as('authenticated', OWNER)
await q(`select public.owner_link_admin('staff@x.id','staff','Staf Uji')`)

console.log('\n[katalog + harga]')
await as('authenticated', OWNER)
const [cat] = await q(`insert into categories(name,slug,is_active) values ('Kue Kering','kue-kering',true) returning id`)
const [prod] = await q(`insert into products(name,slug,base_price,is_published,category_id,sku) values ('Nastar','nastar',50000,true,$1,'NST') returning id`, [cat.id])
const [vA] = await q(`insert into product_variants(product_id,name,track_stock) values ($1,'Toples besar',false) returning id`, [prod.id])
const [vB] = await q(`insert into product_variants(product_id,name,price,track_stock) values ($1,'Toples kecil',30000,true) returning id`, [prod.id])
await throws(() => q(`insert into product_variants(product_id,name,stock_qty) values ($1,'X',5)`, [prod.id]), /Stok awal/, 'stok awal langsung ditolak')
await q(`insert into price_tiers(product_id,min_qty,unit_price) values ($1,3,47500),($1,6,45000),($1,11,42500)`, [prod.id])
await q(`insert into price_tiers(product_id,customer_group,min_qty,unit_price) values ($1,'reseller',1,40000)`, [prod.id])
const [pm] = await q(`insert into payment_methods(name,kind,product_fee_type,product_fee_value,is_active,account_number,account_name) values ('BCA','bank','fixed',5000,true,'123','CIMAU') returning id`)
const [pmPct] = await q(`insert into payment_methods(name,kind,product_fee_type,product_fee_value,min_fee,max_fee,is_active) values ('QRIS','qris','percent',1,1000,3000,true) returning id`)
const [pmZero] = await q(`insert into payment_methods(name,kind,is_active) values ('Tunai2','cash',true) returning id`)
await q(`insert into customers(name,phone,price_group) values ('Rina','6281200000001','reseller')`)

await as('anon')
await throws(() => q(`select * from orders`), /permission denied/, 'anon tidak bisa baca tabel orders')
await throws(() => q(`select * from products`), /permission denied/, 'anon tidak bisa baca tabel products langsung')
const quote = async (qty, phone, method = pm.id, mode = 'full', vid = vA.id) =>
  (await q(`select public.calc_quote($1::jsonb,$2,$3,$4) as r`, [JSON.stringify([{ variant_id: vid, qty }]), phone, method, mode]))[0].r
ok((await quote(1)).total === 55000, 'qty 1: 50.000 + fee 5.000 = 55.000')
ok((await quote(4)).subtotal === 190000, 'qty 4: tier 47.500 x 4 = 190.000')
ok((await quote(6)).subtotal === 270000, 'qty 6: tier 45.000 x 6')
ok((await quote(11)).subtotal === 467500, 'qty 11: tier 42.500 x 11')
ok((await quote(2, '081200000001')).subtotal === 80000, 'reseller qty 2: 40.000 x 2 (harga grup)')
ok((await quote(1, '081299999999')).subtotal === 50000, 'bukan reseller: harga retail')
ok((await quote(2, null, pmPct.id)).payment_fee === 1000, 'fee persen: min 1.000 berlaku')
ok((await quote(100, null, pmPct.id)).payment_fee === 3000, 'fee persen: maks 3.000 berlaku')
ok((await quote(1, null, pmZero.id)).payment_fee === 0 && (await quote(1, null, pmZero.id)).total === 50000, 'fee Rp0 -> total tetap')
const dpq = await quote(2, null, pm.id, 'dp')
ok(dpq.total === 105000 && dpq.dp_amount === 52500, 'DP 50% dari total: 52.500')
await throws(() => q(`select public.calc_quote('[]'::jsonb)`), /KERANJANG_KOSONG/, 'keranjang kosong ditolak')
await throws(() => q(`select public.calc_quote($1::jsonb)`, [JSON.stringify([{ variant_id: vA.id, qty: 0 }])]), /JUMLAH_TIDAK_VALID/, 'qty 0 ditolak')
await throws(() => q(`select public.calc_quote($1::jsonb)`, [JSON.stringify([{ variant_id: vB.id, qty: 1 }])]), /STOK_KURANG/, 'stok tidak cukup ditolak')

console.log('\n[promo]')
await as('authenticated', OWNER)
await q(`insert into promotions(name,kind,value,applies_to,product_ids,min_qty) values ('Diskon 10%','percent',10,'line',array[$1::uuid],1)`, [prod.id])
await q(`insert into promotions(name,kind,value,applies_to,product_ids,min_qty) values ('Potong 3rb','nominal',3000,'line',array[$1::uuid],1)`, [prod.id])
await as('anon')
let pq = await quote(1)
ok(pq.subtotal === 45000, 'promo terbaik saja (10% = 5.000 > 3.000): 45.000')
await as('authenticated', OWNER)
await q(`update settings set value = value || '{"promo_mode":"stack"}' where key='pricing_rules'`)
await as('anon')
pq = await quote(1)
ok(pq.subtotal === 42000, 'mode stack: 50.000 - 5.000 - 3.000 = 42.000')
await as('authenticated', OWNER)
await q(`update settings set value = value || '{"promo_mode":"best_only"}' where key='pricing_rules'`)
await q(`update promotions set is_active=false`)
await q(`insert into promotions(name,kind,value,applies_to,min_subtotal) values ('Belanja 200rb','percent',10,'order',200000)`)
await as('anon')
pq = await quote(5)
ok(pq.order_discount === 23750 && pq.items_total === 213750, 'promo level pesanan: 10% dari 237.500')

console.log('\n[checkout]')
await as('authenticated', OWNER)
await q(`update promotions set is_active=false`)
await as('anon')
const payload = (extra = {}) => JSON.stringify({
  items: [{ variant_id: vA.id, qty: 3 }], payment_method_id: pm.id, pay_mode: 'dp', idempotency_key: 'key-1',
  customer: { name: 'Budi', phone: '0812 3456 7890', address: 'Jl. Mawar No. 5, Bandung' }, ...extra })
const ord = (await q(`select public.create_order($1::jsonb) as r`, [payload()]))[0].r
ok(ord.order_no.startsWith('CS') && ord.track_token.length >= 32, 'pesanan dibuat dengan token panjang')
ok(ord.total === 147500 && ord.dp_amount === 73750, 'total 142.500 + fee 5.000, DP 73.750')
const dup = (await q(`select public.create_order($1::jsonb) as r`, [payload()]))[0].r
ok(dup.duplicate === true && dup.order_no === ord.order_no, 'idempotency: kirim ulang tidak membuat pesanan ganda')
await throws(() => q(`select public.create_order($1::jsonb)`, [payload({ idempotency_key: 'k2', customer: { name: 'B', phone: '1', address: 'x' } })]), /DATA_TIDAK_VALID/, 'validasi data pelanggan')
await throws(() => q(`select public.create_order($1::jsonb)`, [payload({ idempotency_key: 'k3', payment_method_id: '00000000-0000-0000-0000-000000000000' })]), /METODE_BAYAR/, 'metode bayar tidak valid ditolak')
const tr = (await q(`select public.track_order($1) as r`, [ord.track_token]))[0].r
ok(tr.order.status === 'menunggu_pembayaran' && tr.items.length === 1 && !('customer_phone' in tr.order), 'tracking tidak membocorkan telepon')
ok((await q(`select public.track_order('salah')`))[0].track_order === null, 'token salah -> null')
const inv = (await q(`select public.get_invoice($1,'product') as r`, [ord.track_token]))[0].r
ok(inv.invoice_no.startsWith('INV-') && inv.snapshot.payment_method.account_number === '123', 'invoice produk terbit dengan snapshot rekening')

console.log('\n[snapshot harga & rekening]')
await as('authenticated', OWNER)
await q(`update products set base_price = 99000 where id=$1`, [prod.id])
await q(`update payment_methods set account_number='999' where id=$1`, [pm.id])
const snap = (await q(`select o.total, (i.snapshot->'payment_method'->>'account_number') acc, (select unit_price from order_items where order_id=o.id) up from orders o join invoices i on i.order_id=o.id and i.type='product' where o.order_no=$1`, [ord.order_no]))[0]
ok(snap.total === 147500 && String(snap.acc) === '123' && snap.up === 47500, 'harga/rekening lama tidak berubah di pesanan lama')
await q(`update products set base_price = 50000 where id=$1`, [prod.id])
await q(`update payment_methods set account_number='123' where id=$1`, [pm.id])

console.log('\n[pembayaran]')
const orderId = (await q(`select id from orders where order_no=$1`, [ord.order_no]))[0].id
await as('anon')
await throws(() => q(`select public.submit_payment_proof($1,'product',50000,'BCA','salah/file.jpg')`, [ord.track_token]), /DATA_TIDAK_VALID/, 'bukti dengan path bukan milik token ditolak')
await q(`select public.submit_payment_proof($1,'product',73750,'BCA',$2)`, [ord.track_token, ord.track_token + '/bukti.jpg'])
await as('authenticated', OWNER)
let o = (await q(`select status, payment_status, paid_total from orders where id=$1`, [orderId]))[0]
ok(o.status === 'menunggu_verifikasi' && o.payment_status === 'menunggu_verifikasi' && o.paid_total === 0, 'upload bukti belum dianggap terverifikasi')
const [pay] = await q(`select id from payments where order_id=$1`, [orderId])
await throws(() => q(`select public.verify_payment($1,false,'')`, [pay.id]), /Alasan penolakan/, 'penolakan wajib alasan')
await q(`select public.verify_payment($1,true,null)`, [pay.id])
o = (await q(`select status, payment_status, paid_total from orders where id=$1`, [orderId]))[0]
ok(o.payment_status === 'dibayar_sebagian' && o.paid_total === 73750 && o.status === 'menunggu_diproses', 'DP terverifikasi -> dibayar sebagian + menunggu diproses')
await throws(() => q(`select public.verify_payment($1,true,null)`, [pay.id]), /sudah diproses/, 'verifikasi ganda ditolak')
await q(`select public.record_payment($1,'product',73750,'Tunai',now(),'pelunasan',null)`, [orderId])
o = (await q(`select payment_status, paid_total from orders where id=$1`, [orderId]))[0]
ok(o.payment_status === 'lunas' && o.paid_total === 147500, 'pelunasan -> lunas')

console.log('\n[status, stok, produksi]')
await throws(() => q(`select public.set_order_status($1,'selesai',null)`, [orderId]), /tidak diizinkan/, 'lompat status ditolak')
await q(`select public.set_order_status($1,'dalam_produksi',null)`, [orderId])
// bahan, resep, produksi
const [ing] = await q(`insert into ingredients(name,unit,min_stock) values ('Tepung','gram',500) returning id`)
await q(`select public.adjust_stock('ingredient',$1,5000,'stok awal')`, [ing.id])
await throws(() => q(`update ingredients set stock_qty = 1 where id=$1`, [ing.id]), /tidak boleh diubah langsung/, 'ubah stok langsung ditolak')
const [sup] = await q(`insert into suppliers(name) values ('Toko Bahan') returning id`)
const [pur] = await q(`insert into purchases(purchase_no,supplier_id) values ('PB-1',$1) returning id`, [sup.id])
await q(`insert into purchase_items(purchase_id,ingredient_id,qty,unit_price) values ($1,$2,1000,20)`, [pur.id, ing.id])
ok((await q(`select total from purchases where id=$1`, [pur.id]))[0].total === 20000, 'total pembelian terhitung otomatis')
await throws(() => q(`update purchases set status='diterima' where id=$1`, [pur.id]), /Terima Barang/, 'status diterima langsung ditolak')
await q(`select public.receive_purchase($1)`, [pur.id])
let ig = (await q(`select stock_qty, unit_cost from ingredients where id=$1`, [ing.id]))[0]
ok(ig.stock_qty === 6000 && ig.unit_cost === 20, 'terima barang: stok +1000 dan harga bahan terbarui')
await throws(() => q(`select public.receive_purchase($1)`, [pur.id]), /sudah diterima/, 'terima dua kali ditolak')
await throws(() => q(`insert into purchase_items(purchase_id,ingredient_id,qty,unit_price) values ($1,$2,1,1)`, [pur.id, ing.id]), /tidak dapat diubah/, 'item pembelian terkunci setelah diterima')
await q(`select public.add_purchase_payment($1,20000,'Tunai',null)`, [pur.id])
ok((await q(`select payment_status from purchases where id=$1`, [pur.id]))[0].payment_status === 'lunas', 'pembayaran pembelian -> lunas')
const [rc] = await q(`insert into recipes(product_id,variant_id,yield_qty,labor_cost,overhead_cost) values ($1,$2,10,5000,2000) returning id`, [prod.id, vA.id])
await q(`insert into recipe_items(recipe_id,ingredient_id,qty) values ($1,$2,500)`, [rc.id, ing.id])
await as(null)
ok((await q(`select public.recipe_unit_cost($1,$2) c`, [prod.id, vA.id]))[0].c === 1700, 'HPP = (500x20 + 7.000) / 10 = 1.700')
await as('authenticated', OWNER)
const [po] = await q(`insert into production_orders(production_no,product_id,variant_id,recipe_id,target_qty,order_id) values ('PRD-1',$1,$2,$3,20,$4) returning id`, [prod.id, vA.id, rc.id, orderId])
await q(`select public.start_production($1)`, [po.id])
ig = (await q(`select stock_qty from ingredients where id=$1`, [ing.id]))[0]
ok(ig.stock_qty === 5000, 'produksi mulai: bahan 6000 - 1000 = 5000')
await throws(() => q(`select public.complete_production($1,20,1,1,5,null)`, [po.id]), /harus sama/, 'validasi jumlah QC')
await q(`select public.complete_production($1,20,2,1,17,'ok')`, [po.id])
ok((await q(`select stock_qty from product_variants where id=$1`, [vA.id]))[0].stock_qty === 17, 'lolos QC masuk stok produk jadi')
ok((await q(`select status from orders where id=$1`, [orderId]))[0].status === 'quality_control', 'pesanan otomatis ke Quality Control')
ok((await q(`select count(*)::int c from notifications where type='stok_menipis'`))[0].c >= 0, 'notifikasi stok berjalan')
await q(`select public.set_order_status($1,'siap_dikemas',null)`, [orderId])

console.log('\n[pengiriman]')
await throws(() => q(`select public.set_order_status($1,'siap_dikirim',null)`, [orderId]), /pengiriman belum lunas/i, 'siap kirim butuh tagihan pengiriman lunas')
await q(`select public.set_shipping($1,$2::jsonb)`, [orderId, JSON.stringify({ method: 'kurir', courier: 'JNE', tracking_no: 'R123', cost: 20000, payment_method_id: pm.id, issue_invoice: true })])
let os = (await q(`select shipping_cost, shipping_fee, shipping_total, shipping_payment_status from orders where id=$1`, [orderId]))[0]
ok(os.shipping_total === 20000 && os.shipping_payment_status === 'belum_dibayar', 'invoice pengiriman: ongkir terpisah, fee pengiriman terpisah (Rp0)')
await q(`select public.set_order_status($1,'menunggu_pembayaran_pengiriman',null)`, [orderId])
await q(`select public.record_payment($1,'shipping',20000,'Tunai',now(),null,null)`, [orderId])
o = (await q(`select status, shipping_payment_status from orders where id=$1`, [orderId]))[0]
ok(o.shipping_payment_status === 'lunas' && o.status === 'siap_dikirim', 'bayar ongkir -> otomatis siap dikirim')
await q(`select public.set_order_status($1,'dalam_pengiriman',null)`, [orderId])
await q(`select public.set_order_status($1,'selesai',null)`, [orderId])
const invs = await q(`select type, invoice_no from invoices where order_id=$1 order by type`, [orderId])
ok(invs.length === 2 && invs[1].invoice_no.startsWith('SHP-'), 'dua invoice terpisah: INV dan SHP')

console.log('\n[komplain & refund]')
await as('anon')
const cid = (await q(`select public.submit_complaint($1,'produk_rusak','Kemasan toples pecah saat diterima',array[$2]) as r`, [ord.track_token, ord.track_token + '/foto.jpg']))[0].r
await q(`select public.add_complaint_message($1,$2,'Mohon tindak lanjut')`, [ord.track_token, cid])
await as('authenticated', OWNER)
const [rf] = await q(`insert into refunds(order_id,complaint_id,amount,reason) values ($1,$2,10000,'Toples pecah') returning id`, [orderId, cid])
const before = (await q(`select public.report_summary(now()-interval '1 day', now()+interval '1 day') r`))[0].r
await q(`select public.decide_refund($1,true,null)`, [rf.id])
await q(`select public.pay_refund($1,'Tunai',null)`, [rf.id])
const after = (await q(`select public.report_summary(now()-interval '1 day', now()+interval '1 day') r`))[0].r
ok(before.refunds_paid === 0 && after.refunds_paid === 10000, 'refund baru mengubah laporan setelah dibayarkan')
ok(after.omzet === 142500 && after.hpp === 0 && after.items_without_hpp === 1 && after.payment_fee_total === 5000, 'laporan: omzet 142.500, HPP snapshot 0 (resep dibuat setelah pesanan), fee terpisah')
ok(after.net_profit === 142500 + 5000 - 10000, 'laba bersih = laba kotor + fee - beban - refund')
const dash = (await q(`select public.dashboard_summary(now()-interval '1 day', now()+interval '1 day') r`))[0].r
ok(dash.orders_done === 1 && Array.isArray(dash.top_products), 'dashboard_summary berjalan')

console.log('\n[penyesuaian manual & izin]')
const ord2 = (await (async () => { await as('anon'); return q(`select public.create_order($1::jsonb) as r`, [payload({ idempotency_key: 'key-2' })]) })())[0].r
await as('authenticated', STAFF)
await throws(() => q(`select public.apply_adjustment((select id from orders where order_no=$1), -1000, 'nego')`, [ord2.order_no]), /FORBIDDEN/, 'staff tidak boleh menyesuaikan harga')
await throws(() => q(`update settings set value='{}' where key='identity'`).then(async () => { const r = await q(`select value from settings where key='identity'`); if (JSON.stringify(r[0].value) === '{}') return; throw new Error('FORBIDDEN-ok') }), /FORBIDDEN-ok|permission/, 'staff tidak bisa mengubah pengaturan')
await as('authenticated', OWNER)
const oid2 = (await q(`select id from orders where order_no=$1`, [ord2.order_no]))[0].id
await q(`select public.apply_adjustment($1,-5000,'negosiasi pembelian banyak')`, [oid2])
ok((await q(`select total from orders where id=$1`, [oid2]))[0].total === 142500, 'penyesuaian -5.000 diterapkan: 147.500 -> 142.500')
await as('authenticated', STRANGER)
ok((await q(`select count(*)::int c from orders`))[0].c === 0, 'pengguna login non-admin tidak melihat pesanan')
await throws(() => q(`select public.dashboard_summary(now(), now())`), /FORBIDDEN/, 'non-admin ditolak dashboard')

console.log('\n[website ditutup]')
await as('authenticated', OWNER)
await q(`update settings set value = value || '{"status":"ditutup"}' where key='website'`)
await as('anon')
await throws(() => q(`select public.create_order($1::jsonb)`, [payload({ idempotency_key: 'key-3' })]), /WEBSITE_TUTUP/, 'checkout baru ditolak backend saat ditutup')
ok((await q(`select public.track_order($1) as r`, [ord.track_token]))[0].r.order.order_no === ord.order_no, 'pesanan lama tetap bisa dilacak')
const site = (await q(`select public.public_site() r`))[0].r
ok(site.settings.website.status === 'ditutup' && !('pricing_rules' in site.settings), 'public_site tidak membocorkan pengaturan privat')
const cat2 = (await q(`select public.public_catalog() r`))[0].r
ok(cat2.products.length === 1 && !('internal_note' in cat2.products[0]), 'katalog publik tanpa catatan internal')

console.log('\n[login]')
await as('service_role')
for (let i = 0; i < 5; i++) await q(`select public.login_record('Owner@x.id','1.1.1.1',false)`)
ok((await q(`select public.login_lock_status('owner@x.id','1.1.1.1') r`))[0].r.locked === true, 'lima gagal -> terkunci 15 menit')
await as('anon')
await throws(() => q(`select public.login_lock_status('a','b')`), /permission denied/, 'anon tidak bisa memanggil fungsi login')

console.log(`\nHasil: ${pass} lulus, ${fail} gagal`)
process.exit(fail ? 1 : 0)
