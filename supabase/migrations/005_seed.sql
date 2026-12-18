-- =====================================================================
-- Data contoh untuk demo. Password semua akun demo: MegahAbadi2026!
-- =====================================================================
select set_config('erp.rpc', '1', false);

-- berat FG: karat dikonversi ke gram (1 ct = 0,2 g)
create or replace function internal.hitung_berat_bom() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_bom text := coalesce(new.id_bom, old.id_bom); v_prev text;
begin
  v_prev := current_setting('erp.rpc', true);
  perform internal.rpc_mode(true);
  update bom set berat_fg_hitung = coalesce((
    select round(sum(case when i.satuan_2 = 'karat' then d.berat * 0.2 else d.berat end), 3)
    from bom_detail d join item i on i.id_item = d.id_item_komponen where d.id_bom = v_bom), 0)
  where id_bom = v_bom;
  perform set_config('erp.rpc', coalesce(v_prev,''), true);
  return null;
end $$;

-- ---------- Lokasi & rak ----------
insert into lokasi(id_lokasi, nama_lokasi, tipe) values
 ('LOK-001','Gudang Pusat','Gudang'),
 ('LOK-002','Toko Pusat Bandung','Toko Pusat'),
 ('LOK-003','Cabang Jakarta','Cabang'),
 ('LOK-004','Cabang Surabaya','Cabang'),
 ('LOK-005','Event Pameran Desember','Event');
insert into rak(id_rak, id_lokasi, kode_rak) values
 ('RAK-001','LOK-001','A-01'),('RAK-002','LOK-001','A-02'),('RAK-003','LOK-001','A-03'),
 ('RAK-004','LOK-001','B-01'),('RAK-005','LOK-001','B-02'),('RAK-006','LOK-001','C-01'),('RAK-007','LOK-001','C-02');

-- ---------- Akun demo (8 peran + 1 staf cabang) ----------
do $$
declare u record; v_id uuid;
begin
  for u in select * from (values
    ('kepala.sales@gmail.com','Rina Kartika','Sales & Distribution','Kepala', null),
    ('staf.sales@gmail.com','Dimas Pratama','Sales & Distribution','Staf','LOK-002'),
    ('staf.cabang@gmail.com','Sinta Maharani','Sales & Distribution','Staf','LOK-003'),
    ('kepala.production@gmail.com','Budi Santoso','Production','Kepala', null),
    ('staf.production@gmail.com','Agus Wibowo','Production','Staf', null),
    ('kepala.procurement@gmail.com','Lestari Ayu','Procurement','Kepala', null),
    ('staf.procurement@gmail.com','Fajar Nugroho','Procurement','Staf', null),
    ('kepala.inventory@gmail.com','Hendra Wijaya','Inventory','Kepala', null),
    ('staf.inventory@gmail.com','Putri Amelia','Inventory','Staf', null)
  ) v(email, nama, modul, peran, lok) loop
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('MegahAbadi2026!', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('nama', u.nama), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now());
    insert into pengguna(id_pengguna, email, nama, modul, peran, id_lokasi) values (v_id, u.email, u.nama, u.modul, u.peran, u.lok);
  end loop;
end $$;

-- ---------- Pelanggan ----------
insert into pelanggan(id_pelanggan, nama, kontak, alamat) values
 ('PLG-0001','Pelanggan Umum (walk-in)', '-', '-'),
 ('PLG-0002','Toko Mas Sumber Rejeki','0812-1111-2222','Jl. Pasar Baru 12, Bandung'),
 ('PLG-0003','Ibu Sri Wahyuni','0813-3333-4444','Jl. Melati 5, Jakarta'),
 ('PLG-0004','CV Berlian Sejahtera','022-555-6677','Jl. Asia Afrika 88, Bandung');

-- ---------- Item (dua satuan; stok minimum dalam satuan_2) ----------
insert into item(id_item, kode_item, nama_item, kategori, family_produk, kelompok_item, satuan_1, satuan_2, stok_minimum, harga_jual,
                 aktif, status_persetujuan, tgl_persetujuan) values
 ('ITM-0001','RM-AU999','Emas murni 99,9%','RM',null,'Logam emas','pcs','gram',200,0,true,'Disetujui',now()),
 ('ITM-0002','RM-AG925','Perak 925','RM',null,'Logam perak','pcs','gram',300,0,true,'Disetujui',now()),
 ('ITM-0003','RM-ALY01','Logam campuran (alloy)','RM',null,'Logam campuran','pcs','gram',50,0,true,'Disetujui',now()),
 ('ITM-0004','RM-CZ02','Batu zirkonia 2 mm','RM',null,'Batu permata','butir','karat',10,0,true,'Disetujui',now()),
 ('ITM-0005','SC-KAIT01','Kait kalung emas','SC','Kalung','Komponen emas','pcs','gram',5,0,true,'Disetujui',now()),
 ('ITM-0006','SC-RNT45','Rantai emas 45 cm','FG+SC','Kalung','Rantai emas','pcs','gram',0,6500000,true,'Disetujui',now()),
 ('ITM-0007','FG-CIN001','Cincin emas solitaire','FG','Cincin','Cincin emas','pcs','gram',0,4200000,true,'Disetujui',now()),
 ('ITM-0008','FG-KAL001','Kalung emas liontin hati','FG','Kalung','Kalung emas','pcs','gram',0,7800000,true,'Disetujui',now()),
 ('ITM-0009','FG-GLG001','Gelang perak ukir','FG','Gelang','Gelang perak','pcs','gram',0,850000,true,'Disetujui',now()),
 ('ITM-0010','FG-ANT001','Anting emas tusuk','FG','Anting','Anting emas','pcs','gram',0,2100000,true,'Disetujui',now());

-- ---------- Kapasitas ----------
insert into sumber_daya(id_sumber_daya, jenis, nama, kapasitas_per_hari, satuan_kapasitas, aktif, status_persetujuan, tgl_persetujuan) values
 ('SDY-001','Mesin','Mesin casting',40,'pcs/hari',true,'Disetujui',now()),
 ('SDY-002','Molding','Molding karet',30,'pcs/hari',true,'Disetujui',now()),
 ('SDY-003','Tenaga kerja','Tim pengrajin finishing',20,'pcs/hari',true,'Disetujui',now()),
 ('SDY-004','R&D','Tim R&D desain',4,'desain/hari',true,'Disetujui',now()),
 ('SDY-005','Mesin','Mesin poles',50,'pcs/hari',true,'Disetujui',now());
insert into kalender_kerja(tanggal, hari_kerja, jam_kerja, aktif, status_persetujuan, tgl_persetujuan)
select g::date, extract(isodow from g) < 6, case when extract(isodow from g) < 6 then 8 else 0 end, true, 'Disetujui', now()
from generate_series(current_date - 30, current_date + 90, interval '1 day') g;

-- ---------- Template BOM & routing ----------
insert into template_bom(id_template, nama_template, kategori, family_produk, aktif, status_persetujuan, tgl_persetujuan) values
 ('TPL-001','Cincin emas standar','FG','Cincin',true,'Disetujui',now()),
 ('TPL-002','Kalung emas liontin','FG','Kalung',true,'Disetujui',now()),
 ('TPL-003','Gelang perak ukir','FG','Gelang',true,'Disetujui',now());
insert into template_bom_detail(id_template, id_item_komponen, komposisi_qty, komposisi_berat) values
 ('TPL-001','ITM-0001',0,2.8),('TPL-001','ITM-0003',0,0.4),('TPL-001','ITM-0004',1,0.05),
 ('TPL-002','ITM-0001',0,4.5),('TPL-002','ITM-0003',0,0.6),('TPL-002','ITM-0005',1,0.3),('TPL-002','ITM-0004',3,0.15),
 ('TPL-003','ITM-0002',0,11.5),('TPL-003','ITM-0003',0,0.5);
insert into routing(id_template, urutan, nama_proses, id_sumber_daya) values
 ('TPL-001',1,'Pembuatan molding','SDY-002'),('TPL-001',2,'Casting','SDY-001'),('TPL-001',3,'Pemasangan batu & finishing','SDY-003'),('TPL-001',4,'Poles','SDY-005'),
 ('TPL-002',1,'Pembuatan molding','SDY-002'),('TPL-002',2,'Casting','SDY-001'),('TPL-002',3,'Perakitan & finishing','SDY-003'),('TPL-002',4,'Poles','SDY-005'),
 ('TPL-003',1,'Casting','SDY-001'),('TPL-003',2,'Ukir & finishing','SDY-003'),('TPL-003',3,'Poles','SDY-005');

-- ---------- BOM final ----------
insert into bom(id_bom, id_item_fg, id_template, status_bom, versi, toleransi_susut, status_persetujuan, tgl_persetujuan) values
 ('BOM-0001','ITM-0007','TPL-001','Final',1,2,'Disetujui',now()),
 ('BOM-0002','ITM-0008','TPL-002','Final',1,2,'Disetujui',now()),
 ('BOM-0003','ITM-0009','TPL-003','Final',1,1.5,'Disetujui',now());
insert into bom_detail(id_bom, id_item_komponen, qty, berat)
select 'BOM-000' || right(id_template, 1), id_item_komponen, komposisi_qty, komposisi_berat from template_bom_detail;

-- ---------- Vendor & harga ----------
insert into vendor(id_vendor, nama_vendor, kontak, email, aktif, status_persetujuan, tgl_persetujuan) values
 ('VND-001','CV Sinar Logam Mulia','022-700-1001','sales@sinarlogam.test',true,'Disetujui',now()),
 ('VND-002','UD Perak Nusantara','0274-500-2002','order@peraknusantara.test',true,'Disetujui',now()),
 ('VND-003','PT Permata Kilau','021-800-3003','po@permatakilau.test',true,'Disetujui',now()),
 ('VND-004','CV Komponen Perhiasan Jaya','031-600-4004','cs@komponenjaya.test',true,'Disetujui',now());
insert into harga_vendor(id_vendor, id_item, harga, leadtime_standar) values
 ('VND-001','ITM-0001',1350000,5),('VND-001','ITM-0003',25000,7),
 ('VND-002','ITM-0002',15000,7),
 ('VND-003','ITM-0004',150000,10),
 ('VND-004','ITM-0005',1400000,7),('VND-004','ITM-0001',1365000,3),('VND-004','ITM-0003',27000,4);

-- ---------- Riwayat pembelian (PO tertutup) ----------
insert into material_request(id_mr, id_item, sumber, qty, berat, tgl_butuh, status_mr, created_at) values
 ('MR-0001','ITM-0001','Stok minimum',0,500,current_date - 35,'Diproses menjadi PR', now() - interval '42 days'),
 ('MR-0002','ITM-0004','Stok minimum',400,20,current_date - 20,'Diproses menjadi PR', now() - interval '32 days');
insert into pr(id_pr, tgl_pr, status_persetujuan, tgl_persetujuan) values ('PR-0001', current_date - 41, 'Disetujui', now() - interval '41 days');
insert into pr_detail(id_pr, id_mr, id_item, qty, berat) values ('PR-0001','MR-0001','ITM-0001',0,500),('PR-0001','MR-0002','ITM-0004',400,20);
insert into po(id_po, id_pr, id_vendor, tgl_po, tgl_kirim, eta, status_po, status_persetujuan, tgl_persetujuan) values
 ('PO-0001','PR-0001','VND-001',current_date - 40,current_date - 35,current_date - 35,'Ditutup','Disetujui',now() - interval '40 days'),
 ('PO-0002','PR-0001','VND-003',current_date - 30,current_date - 20,current_date - 20,'Ditutup','Disetujui',now() - interval '30 days');
insert into po_detail(id_po, id_pr_detail, id_item, qty, berat, harga, qty_diterima, berat_diterima)
select 'PO-0001', id_pr_detail, id_item, 5, 500, 1350000, 5, 500 from pr_detail where id_item = 'ITM-0001' and id_pr = 'PR-0001';
insert into po_detail(id_po, id_pr_detail, id_item, qty, berat, harga, qty_diterima, berat_diterima)
select 'PO-0002', id_pr_detail, id_item, 400, 20, 150000, 400, 20 from pr_detail where id_item = 'ITM-0004' and id_pr = 'PR-0001';
insert into penerimaan(id_gr, id_po, tgl_terima, no_surat_jalan_vendor) values
 ('GR-0001','PO-0001', now() - interval '34 days','SJV-SLM-0915'),
 ('GR-0002','PO-0002', now() - interval '18 days','SJV-PK-1120');
insert into invoice_vendor(id_invoice, id_po, no_invoice, jumlah, nilai_seharusnya, hasil_match, status_bayar, status_persetujuan, tgl_persetujuan) values
 ('INV-0001','PO-0001','INV/SLM/2026/0915',675000000,675000000,'Cocok','Siap bayar','Disetujui',now() - interval '30 days');

-- ---------- Lot & stok awal ----------
insert into lot(id_lot, id_item, sumber, status_qc, tgl_dibuat) values
 ('LOT-000001','ITM-0001','Penerimaan PO','Lolos', now() - interval '34 days'),
 ('LOT-000002','ITM-0003','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000003','ITM-0002','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000004','ITM-0004','Penerimaan PO','Lolos', now() - interval '18 days'),
 ('LOT-000005','ITM-0005','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000006','ITM-0007','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000007','ITM-0008','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000008','ITM-0009','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000009','ITM-0007','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000010','ITM-0010','Saldo awal','Lolos', now() - interval '60 days'),
 ('LOT-000011','ITM-0006','Saldo awal','Lolos', now() - interval '60 days');
insert into penerimaan_detail(id_gr, id_po_detail, id_lot, qty, berat, hasil_qc) values
 ('GR-0001',(select id_po_detail from po_detail where id_po='PO-0001'),'LOT-000001',5,500,'Lolos'),
 ('GR-0002',(select id_po_detail from po_detail where id_po='PO-0002'),'LOT-000004',400,20,'Lolos');

insert into stok(id_lot, id_lokasi, id_rak, qty, berat, status_stok) values
 ('LOT-000001','LOK-001','RAK-001',5,489.2,'Tersedia'),
 ('LOT-000002','LOK-001','RAK-002',2,78.8,'Tersedia'),
 ('LOT-000003','LOK-001','RAK-003',4,600,'Tersedia'),
 ('LOT-000004','LOK-001','RAK-004',394,19.7,'Tersedia'),
 ('LOT-000005','LOK-001','RAK-005',48,14.4,'Tersedia'),
 ('LOT-000006','LOK-001','RAK-006',6,19.8,'Tersedia'),
 ('LOT-000007','LOK-001','RAK-007',4,22.4,'Tersedia'),
 ('LOT-000011','LOK-001','RAK-006',5,40,'Tersedia'),
 ('LOT-000008','LOK-002',null,10,120,'Tersedia'),
 ('LOT-000009','LOK-002',null,3,9.9,'Tersedia'),
 ('LOT-000010','LOK-003',null,8,12.8,'Tersedia');

insert into mutasi_stok(id_lot, jenis_mutasi, no_dokumen_ref, lokasi_asal, lokasi_tujuan, qty, berat, tgl_mutasi) values
 ('LOT-000001','Terima PO','PO-0001',null,'LOK-001',5,500, now() - interval '34 days'),
 ('LOT-000001','Simpan rak','RAK-001','LOK-001','LOK-001',5,500, now() - interval '34 days'),
 ('LOT-000004','Terima PO','PO-0002',null,'LOK-001',400,20, now() - interval '18 days'),
 ('LOT-000004','Simpan rak','RAK-004','LOK-001','LOK-001',400,20, now() - interval '18 days'),
 ('LOT-000002','Penyesuaian','SALDO-AWAL',null,'LOK-001',2,80, now() - interval '60 days'),
 ('LOT-000003','Penyesuaian','SALDO-AWAL',null,'LOK-001',4,600, now() - interval '60 days'),
 ('LOT-000005','Penyesuaian','SALDO-AWAL',null,'LOK-001',50,15, now() - interval '60 days'),
 ('LOT-000006','Penyesuaian','SALDO-AWAL',null,'LOK-001',6,19.8, now() - interval '60 days'),
 ('LOT-000007','Penyesuaian','SALDO-AWAL',null,'LOK-001',4,22.4, now() - interval '60 days'),
 ('LOT-000011','Penyesuaian','SALDO-AWAL',null,'LOK-001',5,40, now() - interval '60 days'),
 ('LOT-000008','Penyesuaian','SALDO-AWAL',null,'LOK-002',10,120, now() - interval '60 days'),
 ('LOT-000009','Penyesuaian','SALDO-AWAL',null,'LOK-002',3,9.9, now() - interval '60 days'),
 ('LOT-000010','Penyesuaian','SALDO-AWAL',null,'LOK-003',8,12.8, now() - interval '60 days');

-- ---------- Riwayat produksi lengkap (untuk demo penelusuran FG) ----------
insert into sales_order(id_so, id_pelanggan, id_lokasi, tgl_so, tgl_janji, status_so, desain_baru, status_persetujuan, tgl_persetujuan, created_at) values
 ('SO-0001','PLG-0002','LOK-002', current_date - 16, current_date - 8, 'Siap jual', false, 'Disetujui', now() - interval '16 days', now() - interval '16 days');
insert into so_detail(id_so, id_item, qty, berat) values ('SO-0001','ITM-0008',2,10.8);
insert into spk(id_spk, id_so, id_bom, qty_rencana, tgl_mulai, tgl_selesai_rencana, progres, status_spk, status_persetujuan, tgl_persetujuan, created_at) values
 ('SPK-0001','SO-0001','BOM-0002',2, current_date - 14, current_date - 11, 100, 'Diserahkan', 'Disetujui', now() - interval '15 days', now() - interval '15 days');
insert into spk_bahan(id_spk, id_item, qty_rencana, berat_rencana, qty_keluar, berat_keluar) values
 ('SPK-0001','ITM-0001',0,9.0,0,10.8),('SPK-0001','ITM-0003',0,1.2,0,1.2),('SPK-0001','ITM-0005',2,0.6,2,0.6),('SPK-0001','ITM-0004',6,0.3,6,0.3);
insert into hasil_spk(id_hasil, id_spk, hasil_qc, kadar, qty_fg, berat_fg, berat_sisa_bahan, berat_keluar, susut, susut_persen,
                      melebihi_toleransi, diserahkan, status_persetujuan, tgl_persetujuan, created_at) values
 ('HSL-0001','SPK-0001','Lolos',75,2,10.8,1.8,12.9,0.3,2.326,true,true,'Disetujui', now() - interval '11 days', now() - interval '11 days');
insert into lot(id_lot, id_item, sumber, id_spk, status_qc, diterima_gudang, tgl_dibuat) values
 ('SPK-0001','ITM-0008','Hasil SPK','SPK-0001','Lolos',true, now() - interval '11 days');
insert into pemakaian_kapasitas(id_spk, id_sumber_daya, tanggal, beban_rencana, beban_realisasi)
select 'SPK-0001', s, d::date, 0.5, 0.5 from unnest(array['SDY-001','SDY-002','SDY-003','SDY-005']) s,
  generate_series(current_date - 14, current_date - 11, interval '1 day') d;
insert into transfer_fg(id_transfer, id_so, lokasi_asal, lokasi_tujuan, no_surat_jalan, status_transfer, status_persetujuan, tgl_persetujuan, created_at) values
 ('TRF-0001','SO-0001','LOK-001','LOK-002','SJ-0001','Diterima','Disetujui', now() - interval '10 days', now() - interval '10 days');
insert into transfer_detail(id_transfer, id_lot, qty, berat, sudah_dipick) values ('TRF-0001','SPK-0001',2,10.8,true);
insert into stok(id_lot, id_lokasi, id_rak, qty, berat, status_stok) values ('SPK-0001','LOK-002',null,2,10.8,'Tersedia');
insert into mutasi_stok(id_lot, jenis_mutasi, no_dokumen_ref, lokasi_asal, lokasi_tujuan, qty, berat, tgl_mutasi) values
 ('LOT-000001','Keluar SPK','SPK-0001','LOK-001',null,0,10.8, now() - interval '14 days'),
 ('LOT-000002','Keluar SPK','SPK-0001','LOK-001',null,0,1.2, now() - interval '14 days'),
 ('LOT-000005','Keluar SPK','SPK-0001','LOK-001',null,2,0.6, now() - interval '14 days'),
 ('LOT-000004','Keluar SPK','SPK-0001','LOK-001',null,6,0.3, now() - interval '14 days'),
 ('SPK-0001','Terima hasil produksi','SPK-0001',null,'LOK-001',2,10.8, now() - interval '11 days'),
 ('SPK-0001','Transfer keluar','TRF-0001','LOK-001','LOK-002',2,10.8, now() - interval '10 days'),
 ('SPK-0001','Transfer masuk','TRF-0001','LOK-001','LOK-002',2,10.8, now() - interval '9 days');

-- riwayat keluar bahan & penjualan 3 bulan terakhir (dasar forecast per kelompok item)
insert into mutasi_stok(id_lot, jenis_mutasi, no_dokumen_ref, lokasi_asal, qty, berat, tgl_mutasi)
select l, j, 'HISTORIS', lk, q, b, now() - (h || ' days')::interval from (values
 ('LOT-000001','Keluar SPK','LOK-001',0,95.0,85),('LOT-000001','Keluar SPK','LOK-001',0,110.0,55),('LOT-000001','Keluar SPK','LOK-001',0,120.0,25),
 ('LOT-000003','Keluar SPK','LOK-001',0,180.0,80),('LOT-000003','Keluar SPK','LOK-001',0,150.0,50),('LOT-000003','Keluar SPK','LOK-001',0,210.0,20),
 ('LOT-000004','Keluar SPK','LOK-001',60,3.0,70),('LOT-000004','Keluar SPK','LOK-001',90,4.5,40),
 ('LOT-000006','Jual','LOK-002',4,13.2,75),('LOT-000006','Jual','LOK-002',6,19.8,45),('LOT-000006','Jual','LOK-002',5,16.5,15),
 ('LOT-000008','Jual','LOK-002',8,96.0,70),('LOT-000008','Jual','LOK-002',10,120.0,40),('LOT-000008','Jual','LOK-002',12,144.0,12),
 ('LOT-000007','Jual','LOK-003',2,11.2,60),('LOT-000007','Jual','LOK-003',3,16.8,30)
) v(l, j, lk, q, b, h);

insert into riwayat_persetujuan(tabel, id_dok, modul, aksi, catatan, waktu) values
 ('sales_order','SO-0001','Sales & Distribution','Disetujui',null, now() - interval '16 days'),
 ('spk','SPK-0001','Production','Disetujui',null, now() - interval '15 days'),
 ('hasil_spk','HSL-0001','Production','Disetujui','Susut 2,33% sedikit di atas toleransi; disetujui', now() - interval '11 days'),
 ('transfer_fg','TRF-0001','Sales & Distribution','Disetujui',null, now() - interval '10 days');

-- ---------- Penomoran lanjut ----------
insert into internal.nomor_urut(prefix, n) values
 ('LOK',5),('RAK',7),('ITM',10),('SDY',5),('TPL',3),('BOM',3),('VND',4),('PLG',4),('LOT',11),
 ('SO',1),('SPK',1),('HSL',1),('MR',2),('PR',1),('PO',2),('GR',2),('INV',1),('TRF',1),('SJ',1)
on conflict (prefix) do update set n = excluded.n;

select set_config('erp.rpc', '', false);
