-- CIMAU SNACK, migrasi 005: data awal konfigurasi (bukan data transaksi).
-- Tidak ada produk, pelanggan, rekening, atau QRIS palsu. Semua diisi pemilik dari dashboard.

insert into public.settings(key, value, is_public) values
 ('identity', jsonb_build_object('name','CIMAU SNACK','tagline','Cicipi ini, mau lagi!','contact_name','Admin CIMAU Snack',
    'description','','whatsapp','','email','','address','','hours','','instagram','','tiktok','','facebook',''), true),
 ('assets', jsonb_build_object('logo_header_path',null,'logo_footer_path',null,'favicon_path',null,'logo_invoice_path',null), true),
 ('website', jsonb_build_object('status','aktif','closed_title','Pemesanan sedang ditutup','closed_message','Kami belum menerima pesanan baru saat ini. Pesanan yang sudah dibuat tetap bisa dilacak.','reopen_estimate',''), true),
 ('delivery_public', jsonb_build_object('pickup_enabled',false,'pickup_note','','shipping_note','Ongkos kirim dihitung admin setelah pesanan siap dan ditagih terpisah dari harga produk.'), true),
 ('dp_rule', jsonb_build_object('enabled',true,'percent',50,'min_amount',0), true),
 ('policies', jsonb_build_object('sections', jsonb_build_array(
    jsonb_build_object('title','Harga dan ongkos kirim','body','Harga produk belum termasuk ongkos kirim. Ongkos kirim ditagih lewat invoice pengiriman yang terpisah setelah pesanan selesai dibuat.'),
    jsonb_build_object('title','Pembayaran','body','Pembayaran dapat dilunasi di awal atau dibayar DP lebih dulu. Biaya tambahan pembayaran, jika ada, ditampilkan sebelum Anda mengonfirmasi pesanan. Bukti transfer baru dianggap sah setelah diverifikasi admin.'),
    jsonb_build_object('title','Komplain dan refund','body','Komplain diajukan lewat halaman pelacakan pesanan beserta foto pendukung. Refund diproses setelah ditinjau dan disetujui admin.'))), true),
 ('pricing_rules', jsonb_build_object('promo_mode','best_only','promo_on_tier',true,'promo_on_special',false,'admin_adjust_limit',50000,'admin_refund_limit',0), false),
 ('invoice', jsonb_build_object('prefix','INV','shipping_prefix','SHP','date_format','YYMMDD','pad',4,'timezone','Asia/Jakarta',
    'notes', jsonb_build_array('Harga belum termasuk ongkos kirim.'), 'shipping_notes', jsonb_build_array(), 'payment_terms','','issuer','CIMAU SNACK','address',''), false),
 ('shipping', jsonb_build_object('origin_address','','couriers', jsonb_build_array('JNE','J&T','SiCepat','Gojek','Grab')), false)
on conflict (key) do nothing;

-- Alur status pesanan yang boleh dilakukan manual. Status pembayaran awal berubah otomatis mengikuti verifikasi.
insert into public.order_status_flow(from_status, to_status) values
 ('menunggu_pembayaran','dibatalkan'),
 ('menunggu_verifikasi','dibatalkan'),
 ('pembayaran_sebagian','menunggu_diproses'),('pembayaran_sebagian','dibatalkan'),
 ('menunggu_diproses','dalam_produksi'),('menunggu_diproses','dibatalkan'),
 ('dalam_produksi','quality_control'),('dalam_produksi','menunggu_diproses'),('dalam_produksi','dibatalkan'),
 ('quality_control','siap_dikemas'),('quality_control','dalam_produksi'),('quality_control','dibatalkan'),
 ('siap_dikemas','menunggu_pembayaran_pengiriman'),('siap_dikemas','siap_dikirim'),('siap_dikemas','quality_control'),('siap_dikemas','dibatalkan'),
 ('menunggu_pembayaran_pengiriman','siap_dikirim'),('menunggu_pembayaran_pengiriman','siap_dikemas'),('menunggu_pembayaran_pengiriman','dibatalkan'),
 ('siap_dikirim','dalam_pengiriman'),('siap_dikirim','menunggu_pembayaran_pengiriman'),
 ('dalam_pengiriman','selesai'),('dalam_pengiriman','siap_dikirim')
on conflict do nothing;

-- Hak akses bawaan. Owner selalu punya akses penuh. Owner dapat mengubah tabel ini dari Pengaturan > Pengguna.
insert into public.role_permissions(role, module, can_view, can_edit) values
 ('admin','dashboard',true,false),('admin','produk',true,true),('admin','kategori',true,true),('admin','pesanan',true,true),
 ('admin','transaksi',true,true),('admin','stok',true,true),('admin','produksi',true,true),('admin','supplier',true,true),
 ('admin','pembelian',true,true),('admin','customer',true,true),('admin','pengiriman',true,true),('admin','komplain',true,true),
 ('admin','keuangan',true,true),('admin','laporan',true,false),('admin','konten',true,true),('admin','pengaturan',false,false),('admin','pengguna',false,false),
 ('staff','dashboard',true,false),('staff','produk',true,false),('staff','kategori',true,false),('staff','pesanan',true,false),
 ('staff','transaksi',false,false),('staff','stok',true,true),('staff','produksi',true,true),('staff','supplier',true,false),
 ('staff','pembelian',false,false),('staff','customer',false,false),('staff','pengiriman',true,true),('staff','komplain',false,false),
 ('staff','keuangan',false,false),('staff','laporan',false,false),('staff','konten',false,false),('staff','pengaturan',false,false),('staff','pengguna',false,false)
on conflict (role, module) do nothing;

-- Contoh konfigurasi biaya tambahan sesuai Blueprint. Nonaktif sampai nomor rekening/QRIS diisi pemilik.
-- Nominal hanya contoh dan dapat diubah kapan saja dari Pengaturan > Pembayaran.
insert into public.payment_methods(name, kind, product_fee_type, product_fee_value, shipping_fee_type, shipping_fee_value, is_active, show_to_customer, sort_order, note) values
 ('DANA','ewallet','fixed',2500,'fixed',0,false,true,1,'Isi nomor DANA lalu aktifkan.'),
 ('QRIS','qris','fixed',2000,'fixed',0,false,true,2,'Unggah gambar QRIS resmi lalu aktifkan.'),
 ('BCA','bank','fixed',5000,'fixed',0,false,true,3,'Isi nomor rekening lalu aktifkan.'),
 ('SeaBank','bank','fixed',0,'fixed',0,false,true,4,'Isi nomor rekening lalu aktifkan.'),
 ('Bank Jago','bank','fixed',0,'fixed',0,false,true,5,'Isi nomor rekening lalu aktifkan.'),
 ('Tunai','cash','fixed',0,'fixed',0,true,false,6,'Dipakai untuk pesanan yang diinput admin.')
on conflict do nothing;
