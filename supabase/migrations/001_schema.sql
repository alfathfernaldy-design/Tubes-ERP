-- =====================================================================
-- ERP PT Megah Abadi — Skema database (PRD bagian 11)
-- 41 entitas + tabel pendukung (nomor_urut, dok_meta, notifikasi, riwayat_persetujuan)
-- =====================================================================

-- ---------- MASTER ----------
create table lokasi (
  id_lokasi text primary key default internal.gen_id('LOK', 3),
  nama_lokasi text not null,
  tipe text not null check (tipe in ('Gudang','Toko Pusat','Cabang','Event')),
  status_aktif boolean not null default true
);

create table pengguna (
  id_pengguna uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  nama text not null,
  modul text not null check (modul in ('Sales & Distribution','Production','Procurement','Inventory')),
  peran text not null check (peran in ('Staf','Kepala')),
  id_lokasi text references lokasi(id_lokasi),
  status_aktif boolean not null default true
);

create table rak (
  id_rak text primary key default internal.gen_id('RAK', 3),
  id_lokasi text not null references lokasi(id_lokasi),
  kode_rak text not null,
  unique (id_lokasi, kode_rak)
);

create table pelanggan (
  id_pelanggan text primary key default internal.gen_id('PLG', 4),
  nama text not null,
  kontak text,
  alamat text
);

-- kolom persetujuan standar (bagian 6.1)
-- status_persetujuan, diajukan_oleh, disetujui_oleh, tgl_persetujuan, catatan_tolak

create table item (
  id_item text primary key default internal.gen_id('ITM', 4),
  kode_item text not null unique,
  nama_item text not null,
  kategori text not null check (kategori in ('RM','SC','FG','FG+SC')),
  family_produk text,
  kelompok_item text,
  satuan_1 text not null default 'pcs',
  satuan_2 text not null default 'gram',
  stok_minimum numeric not null default 0,      -- dalam satuan_2 (berat)
  harga_jual numeric not null default 0,         -- untuk FG (nota penjualan)
  sumber_pengajuan text not null default 'Inventory' check (sumber_pengajuan in ('Inventory','Production')),
  aktif boolean not null default false,          -- true setelah pertama kali disetujui
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text,
  created_at timestamptz not null default now()
);

create table sumber_daya (
  id_sumber_daya text primary key default internal.gen_id('SDY', 3),
  jenis text not null check (jenis in ('Mesin','Molding','Tenaga kerja','R&D')),
  nama text not null,
  kapasitas_per_hari numeric not null default 0,
  satuan_kapasitas text not null default 'pcs/hari',
  aktif boolean not null default false,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table kalender_kerja (
  tanggal date primary key,
  hari_kerja boolean not null default true,
  jam_kerja numeric not null default 8,
  aktif boolean not null default false,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table template_bom (
  id_template text primary key default internal.gen_id('TPL', 3),
  nama_template text not null,
  kategori text not null,
  family_produk text not null,
  aktif boolean not null default false,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table template_bom_detail (
  id_tpl_detail bigint generated always as identity primary key,
  id_template text not null references template_bom(id_template) on delete cascade,
  id_item_komponen text not null references item(id_item),
  komposisi_qty numeric not null default 0,
  komposisi_berat numeric not null default 0
);

create table routing (
  id_routing bigint generated always as identity primary key,
  id_template text not null references template_bom(id_template) on delete cascade,
  urutan integer not null,
  nama_proses text not null,
  id_sumber_daya text not null references sumber_daya(id_sumber_daya)
);

create table sales_order (
  id_so text primary key default internal.gen_id('SO', 4),
  id_pelanggan text not null references pelanggan(id_pelanggan),
  id_lokasi text not null references lokasi(id_lokasi),
  tgl_so date not null default current_date,
  tgl_janji date,
  status_so text not null default 'Baru' check (status_so in ('Baru','Stok tersedia','Permintaan produksi','Dijadwalkan','Dalam produksi','FG siap','Dalam pengiriman','Siap jual','Terjual')),
  desain_baru boolean,
  catatan text,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text,
  created_at timestamptz not null default now()
);

create table so_detail (
  id_so_detail bigint generated always as identity primary key,
  id_so text not null references sales_order(id_so) on delete cascade,
  id_item text references item(id_item),         -- null bila desain baru (item belum terdaftar)
  deskripsi text,
  qty numeric not null default 1,
  berat numeric not null default 0
);

create table bom (
  id_bom text primary key default internal.gen_id('BOM', 4),
  id_item_fg text references item(id_item),
  id_template text references template_bom(id_template),
  id_so text references sales_order(id_so),
  usul_kode_item text, usul_nama_item text, usul_kategori text, usul_family text, usul_kelompok text,
  status_bom text not null default 'Sementara' check (status_bom in ('Sementara','Final')),
  versi integer not null default 1,
  berat_fg_hitung numeric not null default 0,
  toleransi_susut numeric not null default 2,    -- persen
  catatan_validasi text,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text,
  created_at timestamptz not null default now()
);

create table bom_detail (
  id_bom_detail bigint generated always as identity primary key,
  id_bom text not null references bom(id_bom) on delete cascade,
  id_item_komponen text not null references item(id_item),
  qty numeric not null default 0,
  berat numeric not null default 0
);

create table vendor (
  id_vendor text primary key default internal.gen_id('VND', 3),
  nama_vendor text not null,
  kontak text,
  email text,
  aktif boolean not null default false,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table harga_vendor (
  id_harga bigint generated always as identity primary key,
  id_vendor text not null references vendor(id_vendor) on delete cascade,
  id_item text not null references item(id_item),
  harga numeric not null default 0,              -- per satuan_2 (berat)
  leadtime_standar integer not null default 7,   -- hari
  leadtime_aktual numeric,
  unique (id_vendor, id_item)
);

-- ---------- TRANSAKSI ----------
create table lot (
  id_lot text primary key,
  id_item text not null references item(id_item),
  sumber text not null check (sumber in ('Penerimaan PO','Hasil SPK','Saldo awal')),
  id_spk text,
  tgl_dibuat timestamptz not null default now(),
  status_qc text not null default 'Belum QC' check (status_qc in ('Belum QC','Lolos','Tidak lolos')),
  diterima_gudang boolean not null default true
);

create table stok (
  id_stok bigint generated always as identity primary key,
  id_lot text not null references lot(id_lot),
  id_lokasi text not null references lokasi(id_lokasi),
  id_rak text references rak(id_rak),
  qty numeric not null default 0,
  berat numeric not null default 0,
  status_stok text not null check (status_stok in ('Tersedia','Karantina QC','Dalam perjalanan'))
);
create unique index stok_unik on stok (id_lot, id_lokasi, coalesce(id_rak, ''), status_stok);

create table mutasi_stok (
  id_mutasi bigint generated always as identity primary key,
  id_lot text not null references lot(id_lot),
  jenis_mutasi text not null check (jenis_mutasi in ('Terima PO','Keluar SPK','Terima hasil produksi','Transfer keluar','Transfer masuk','Jual','Retur vendor','Penyesuaian','Simpan rak')),
  no_dokumen_ref text,
  lokasi_asal text references lokasi(id_lokasi),
  lokasi_tujuan text references lokasi(id_lokasi),
  qty numeric not null default 0,
  berat numeric not null default 0,
  tgl_mutasi timestamptz not null default now(),
  id_pengguna uuid references pengguna(id_pengguna)
);

create table transfer_fg (
  id_transfer text primary key default internal.gen_id('TRF', 4),
  id_so text references sales_order(id_so),
  lokasi_asal text not null references lokasi(id_lokasi),
  lokasi_tujuan text not null references lokasi(id_lokasi),
  no_surat_jalan text,
  status_transfer text not null default 'Diajukan' check (status_transfer in ('Diajukan','Dalam perjalanan','Diterima')),
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text,
  created_at timestamptz not null default now()
);

create table transfer_detail (
  id_transfer_detail bigint generated always as identity primary key,
  id_transfer text not null references transfer_fg(id_transfer) on delete cascade,
  id_lot text not null references lot(id_lot),
  qty numeric not null default 0,
  berat numeric not null default 0,
  sudah_dipick boolean not null default false
);

create table penjualan (
  id_jual text primary key default internal.gen_id('JL', 5),
  id_so text references sales_order(id_so),
  id_lokasi text not null references lokasi(id_lokasi),
  id_pelanggan text references pelanggan(id_pelanggan),
  tgl_jual timestamptz not null default now(),
  total numeric not null default 0,
  id_pengguna uuid references pengguna(id_pengguna)
);

create table penjualan_detail (
  id_jual_detail bigint generated always as identity primary key,
  id_jual text not null references penjualan(id_jual) on delete cascade,
  id_lot text not null references lot(id_lot),
  qty numeric not null default 0,
  berat numeric not null default 0,
  harga numeric not null default 0
);

create table piutang (
  id_piutang text primary key default internal.gen_id('AR', 5),
  id_jual text not null references penjualan(id_jual),
  id_pelanggan text references pelanggan(id_pelanggan),
  id_lokasi text references lokasi(id_lokasi),
  jumlah numeric not null default 0,
  jatuh_tempo date not null,
  status_piutang text not null default 'Belum lunas' check (status_piutang in ('Belum lunas','Lunas'))
);

create table hasil_mrp (
  id_mrp text primary key default internal.gen_id('MRP', 4),
  id_so text not null references sales_order(id_so),
  id_item text not null references item(id_item),
  kebutuhan numeric not null default 0, kebutuhan_berat numeric not null default 0,
  stok_tersedia numeric not null default 0, stok_berat numeric not null default 0,
  po_berjalan numeric not null default 0, po_berat numeric not null default 0,
  kekurangan numeric not null default 0, kekurangan_berat numeric not null default 0,
  tgl_butuh date,
  tgl_run timestamptz not null default now()
);

create table spk (
  id_spk text primary key default internal.gen_id('SPK', 4),
  id_so text not null references sales_order(id_so),
  id_bom text not null references bom(id_bom),
  qty_rencana numeric not null,
  tgl_mulai date not null,
  tgl_selesai_rencana date not null,
  progres integer not null default 0 check (progres between 0 and 100),
  status_spk text not null default 'Rencana' check (status_spk in ('Rencana','Dirilis','Bahan keluar','Dalam produksi','QC','Selesai','Diserahkan')),
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text,
  created_at timestamptz not null default now()
);
alter table lot add constraint lot_spk_fk foreign key (id_spk) references spk(id_spk);

create table spk_bahan (
  id_spk_bahan bigint generated always as identity primary key,
  id_spk text not null references spk(id_spk) on delete cascade,
  id_item text not null references item(id_item),
  qty_rencana numeric not null default 0, berat_rencana numeric not null default 0,
  qty_keluar numeric not null default 0, berat_keluar numeric not null default 0
);

create table pemakaian_kapasitas (
  id_pemakaian bigint generated always as identity primary key,
  id_spk text not null references spk(id_spk) on delete cascade,
  id_sumber_daya text not null references sumber_daya(id_sumber_daya),
  tanggal date not null,
  beban_rencana numeric not null default 0,
  beban_realisasi numeric not null default 0
);

create table hasil_spk (
  id_hasil text primary key default internal.gen_id('HSL', 4),
  id_spk text not null references spk(id_spk),
  hasil_qc text not null check (hasil_qc in ('Lolos','Rework')),
  kadar numeric,
  qty_fg numeric not null default 0,
  berat_fg numeric not null default 0,
  berat_sisa_bahan numeric not null default 0,
  id_item_sisa text references item(id_item),
  berat_keluar numeric not null default 0,
  susut numeric not null default 0,
  susut_persen numeric not null default 0,
  melebihi_toleransi boolean not null default false,
  diserahkan boolean not null default false,
  catatan text,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text,
  created_at timestamptz not null default now()
);

create table material_request (
  id_mr text primary key default internal.gen_id('MR', 4),
  id_mrp text references hasil_mrp(id_mrp),
  id_item text not null references item(id_item),
  sumber text not null check (sumber in ('MRP','Stok minimum')),
  qty numeric not null default 0,
  berat numeric not null default 0,
  tgl_butuh date,
  status_mr text not null default 'Terbuka' check (status_mr in ('Terbuka','Diproses menjadi PR','Ditutup')),
  catatan text,
  created_at timestamptz not null default now()
);

create table pr (
  id_pr text primary key default internal.gen_id('PR', 4),
  tgl_pr date not null default current_date,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table pr_detail (
  id_pr_detail bigint generated always as identity primary key,
  id_pr text not null references pr(id_pr) on delete cascade,
  id_mr text references material_request(id_mr),
  id_item text not null references item(id_item),
  qty numeric not null default 0,
  berat numeric not null default 0
);

create table rfq (
  id_rfq text primary key default internal.gen_id('RFQ', 4),
  id_pr text not null references pr(id_pr),
  id_vendor text not null references vendor(id_vendor),
  harga_penawaran numeric not null default 0,
  leadtime_penawaran integer not null default 7,
  tgl_rfq date not null default current_date
);

create table po (
  id_po text primary key default internal.gen_id('PO', 4),
  id_pr text not null references pr(id_pr),
  id_vendor text not null references vendor(id_vendor),
  tgl_po date not null default current_date,
  tgl_kirim date not null,
  eta date,
  status_po text not null default 'Terbuka' check (status_po in ('Terbuka','Sebagian','Ditutup')),
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table po_detail (
  id_po_detail bigint generated always as identity primary key,
  id_po text not null references po(id_po) on delete cascade,
  id_pr_detail bigint references pr_detail(id_pr_detail),
  id_item text not null references item(id_item),
  qty numeric not null default 0,
  berat numeric not null default 0,
  harga numeric not null default 0,              -- per satuan berat
  qty_diterima numeric not null default 0,
  berat_diterima numeric not null default 0
);

create table invoice_vendor (
  id_invoice text primary key default internal.gen_id('INV', 4),
  id_po text not null references po(id_po),
  no_invoice text not null,
  jumlah numeric not null default 0,
  nilai_seharusnya numeric,
  hasil_match text check (hasil_match in ('Cocok','Selisih')),
  status_bayar text not null default 'Belum diverifikasi' check (status_bayar in ('Belum diverifikasi','Siap bayar')),
  catatan_selisih text,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table penerimaan (
  id_gr text primary key default internal.gen_id('GR', 4),
  id_po text not null references po(id_po),
  tgl_terima timestamptz not null default now(),
  no_surat_jalan_vendor text,
  id_pengguna uuid references pengguna(id_pengguna)
);

create table penerimaan_detail (
  id_gr_detail bigint generated always as identity primary key,
  id_gr text not null references penerimaan(id_gr) on delete cascade,
  id_po_detail bigint not null references po_detail(id_po_detail),
  id_lot text not null references lot(id_lot),
  qty numeric not null default 0,
  berat numeric not null default 0,
  hasil_qc text check (hasil_qc in ('Lolos','Tidak lolos')),
  catatan_qc text
);

create table retur_vendor (
  id_retur text primary key default internal.gen_id('RTR', 4),
  id_gr_detail bigint not null references penerimaan_detail(id_gr_detail),
  qty numeric not null default 0,
  berat numeric not null default 0,
  alasan text not null,
  status_penggantian text not null default 'Belum diserahkan' check (status_penggantian in ('Belum diserahkan','Diserahkan ke vendor','Penggantian diminta','Diganti')),
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table stock_opname (
  id_opname text primary key default internal.gen_id('OPN', 4),
  id_lokasi text not null references lokasi(id_lokasi),
  periode text not null,                          -- mis. 2026-12 (bulanan)
  diposting boolean not null default false,
  status_persetujuan text not null default 'Draf' check (status_persetujuan in ('Draf','Menunggu persetujuan','Disetujui','Ditolak')),
  diajukan_oleh uuid references pengguna(id_pengguna),
  disetujui_oleh uuid references pengguna(id_pengguna),
  tgl_persetujuan timestamptz,
  catatan_tolak text
);

create table opname_detail (
  id_opname_detail bigint generated always as identity primary key,
  id_opname text not null references stock_opname(id_opname) on delete cascade,
  id_lot text not null references lot(id_lot),
  id_rak text references rak(id_rak),
  qty_sistem numeric not null default 0, berat_sistem numeric not null default 0,
  qty_fisik numeric, berat_fisik numeric,
  selisih numeric generated always as (coalesce(berat_fisik, berat_sistem) - berat_sistem) stored,
  selisih_qty numeric generated always as (coalesce(qty_fisik, qty_sistem) - qty_sistem) stored,
  alasan_penyesuaian text
);

-- ---------- Pendukung ----------
create table internal.dok_meta (
  tabel text primary key,
  pk text not null,
  modul text not null,
  label text not null,
  path text not null
);

create table riwayat_persetujuan (
  id bigint generated always as identity primary key,
  tabel text not null,
  id_dok text not null,
  modul text not null,
  aksi text not null,
  oleh uuid references pengguna(id_pengguna),
  catatan text,
  waktu timestamptz not null default now()
);

create table notifikasi (
  id bigint generated always as identity primary key,
  modul text not null,
  untuk_peran text,
  untuk_pengguna uuid,
  id_lokasi text,
  judul text not null,
  pesan text,
  link text,
  dibaca_oleh uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

-- indeks bantu
create index on stok (id_lokasi);
create index on mutasi_stok (id_lot);
create index on mutasi_stok (no_dokumen_ref);
create index on notifikasi (modul, created_at desc);
create index on riwayat_persetujuan (tabel, id_dok);
