-- 008b: Data demo — alur lintas modul yang selesai, setengah jalan, dan dokumen menunggu persetujuan.
-- Semua lewat RPC/tabel dengan peran pengguna asli. Jalankan setelah 008a.
create or replace function pg_temp.as_user(p text) returns void language plpgsql as $f$
begin
  execute 'reset role';
  perform set_config('erp.rpc', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub',
    (select id_pengguna from public.pengguna where email = split_part(p, '.', 1) || '.' || case split_part(p, '.', 2) when 'sd' then 'sales' when 'pp' then 'production' when 'pr' then 'procurement' when 'in' then 'inventory' else split_part(p, '.', 2) end || '@gmail.com'), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $f$;

-- keluarkan bahan SPK dari gudang utama sesuai rencana (lot terbesar dulu)
create or replace function pg_temp.keluar_semua(p_spk text) returns void language plpgsql as $f$
declare d record; s record; v_items jsonb := '[]'; v_need numeric; v_take numeric;
begin
  for d in select * from spk_bahan where id_spk = p_spk loop
    v_need := d.berat_rencana;
    for s in select st.id_lot, st.qty, st.berat from stok st join lot l using (id_lot)
              where l.id_item = d.id_item and st.id_lokasi = 'LOK-001' and st.status_stok = 'Tersedia' and st.berat > 0
              order by st.berat desc loop
      exit when v_need <= 0;
      v_take := least(v_need, s.berat);
      v_items := v_items || jsonb_build_object('id_spk_bahan', d.id_spk_bahan, 'id_lot', s.id_lot,
        'qty', least(s.qty, case when d.qty_rencana > 0 then round(d.qty_rencana * v_take / d.berat_rencana) else 0 end), 'berat', v_take);
      v_need := v_need - v_take;
    end loop;
  end loop;
  perform rpc_keluar_bahan(p_spk, v_items);
end $f$;

do $$
declare
  step text; v_so text; v_so2 text; v_so3 text; v_so4 text; v_r jsonb; v_pr text; v_po text; v_gr text; v_spk text;
  v_trf text; v_sj text; v_id text; d record; v_items jsonb; v_berat numeric;
begin
  ------------------------------------------------------------------ A. Pesanan Cabang Jakarta: selesai sampai terjual
  step := 'A';
  perform pg_temp.as_user('staf.cabang');
  insert into sales_order(id_pelanggan, id_lokasi, catatan) values ('PLG-0004', 'LOK-003', 'Pesanan reseller, ukuran rantai 45 cm') returning id_so into v_so;
  insert into so_detail(id_so, id_item, qty, berat) values (v_so, 'ITM-0008', 10, 54);
  perform rpc_ajukan('sales_order', v_so);
  perform pg_temp.as_user('kepala.sd'); perform rpc_setujui('sales_order', v_so);
  perform pg_temp.as_user('staf.pp');
  perform rpc_jalankan_mrp(v_so);
  v_spk := rpc_spk_buat(v_so, 'BOM-0002', 10, current_date - 9, current_date - 5);
  perform rpc_ajukan('spk', v_spk);
  perform pg_temp.as_user('kepala.pp'); perform rpc_setujui('spk', v_spk);
  perform pg_temp.as_user('staf.in'); perform pg_temp.keluar_semua(v_spk);
  perform pg_temp.as_user('staf.pp'); perform rpc_spk_progres(v_spk, 100);
  select sum(berat_keluar) into v_berat from spk_bahan where id_spk = v_spk;
  perform pg_temp.as_user('staf.pp');
  perform rpc_lapor_hasil(v_spk, 'Lolos', 75, 10, round(v_berat * 0.975, 3), round(v_berat * 0.012, 3), 'ITM-0003', 'Finishing rapi');
  perform pg_temp.as_user('staf.in');
  perform rpc_terima_hasil(v_spk, 'C-01', 10, (select berat_fg from hasil_spk where id_spk = v_spk));
  perform pg_temp.as_user('staf.in');
  perform rpc_terima_hasil(v_spk || '-SB', 'A-03', 0, (select berat_sisa_bahan from hasil_spk where id_spk = v_spk));
  perform pg_temp.as_user('staf.cabang');
  insert into transfer_fg(id_so, lokasi_asal, lokasi_tujuan) values (v_so, 'LOK-001', 'LOK-003') returning id_transfer into v_trf;
  insert into transfer_detail(id_transfer, id_lot, qty, berat) select v_trf, id_lot, qty, berat from stok where id_lot = v_spk and status_stok = 'Tersedia';
  perform rpc_ajukan('transfer_fg', v_trf);
  perform pg_temp.as_user('kepala.sd'); perform rpc_setujui('transfer_fg', v_trf);
  perform pg_temp.as_user('staf.in'); v_sj := rpc_picking(v_trf, array[v_spk]);
  perform pg_temp.as_user('staf.cabang'); perform rpc_terima_transfer(v_trf, v_sj, array[v_spk]);
  perform pg_temp.as_user('staf.cabang');
  perform rpc_jual('LOK-003', 'PLG-0004', v_so, jsonb_build_array(jsonb_build_object('id_lot', v_spk, 'qty', 6)));

  ------------------------------------------------------------------ B. Pesanan besar Toko Pusat: MRP -> MR -> PR -> PO -> terima sebagian -> retur
  step := 'B';
  perform pg_temp.as_user('staf.sd');
  insert into sales_order(id_pelanggan, id_lokasi, catatan) values ('PLG-0002', 'LOK-002', 'Stok Natal & Tahun Baru') returning id_so into v_so2;
  insert into so_detail(id_so, id_item, qty, berat) values (v_so2, 'ITM-0008', 80, 432);
  perform rpc_ajukan('sales_order', v_so2);
  perform pg_temp.as_user('kepala.sd'); perform rpc_setujui('sales_order', v_so2);
  perform pg_temp.as_user('staf.pp'); perform rpc_jalankan_mrp(v_so2);
  perform pg_temp.as_user('staf.pp');
  v_spk := rpc_spk_buat(v_so2, 'BOM-0002', 80, current_date + 4, current_date + 15);  -- Rencana: kait kalung belum cukup
  step := 'B-PR';
  perform pg_temp.as_user('staf.pr');
  v_pr := rpc_pr_buat((select array_agg(m.id_mr) from material_request m join hasil_mrp h using (id_mrp) where h.id_so = v_so2 and m.status_mr = 'Terbuka'));
  perform rpc_ajukan('pr', v_pr);
  perform pg_temp.as_user('kepala.pr'); perform rpc_setujui('pr', v_pr);
  perform pg_temp.as_user('staf.pr');
  v_po := rpc_po_buat(v_pr, 'VND-004', current_date + 2);
  perform rpc_ajukan('po', v_po);
  perform pg_temp.as_user('kepala.pr'); perform rpc_setujui('po', v_po);
  step := 'B-GR';
  perform pg_temp.as_user('staf.in');
  -- kiriman 1 (separuh): lolos QC, disimpan ke rak
  select jsonb_agg(jsonb_build_object('id_po_detail', id_po_detail, 'qty', floor(qty / 2), 'berat', round(berat / 2, 3))) into v_items from po_detail where id_po = v_po;
  v_gr := rpc_terima_po(v_po, 'SJ-KPJ/12/0408', v_items);
  for d in select * from penerimaan_detail where id_gr = v_gr loop
    perform pg_temp.as_user('staf.in'); perform rpc_qc_terima(d.id_gr_detail, 'Lolos', 'Kadar & dimensi sesuai');
    perform pg_temp.as_user('staf.in'); perform rpc_simpan_rak(d.id_lot, 'A-02');
  end loop;
  -- kiriman 2 (seperempat): gagal QC -> retur menunggu Kepala Inventory
  perform pg_temp.as_user('staf.in');
  select jsonb_agg(jsonb_build_object('id_po_detail', id_po_detail, 'qty', floor(qty / 4), 'berat', round(berat / 4, 3))) into v_items from po_detail where id_po = v_po;
  v_gr := rpc_terima_po(v_po, 'SJ-KPJ/12/0415', v_items);
  for d in select * from penerimaan_detail where id_gr = v_gr loop
    perform pg_temp.as_user('staf.in'); perform rpc_qc_terima(d.id_gr_detail, 'Tidak lolos', 'Kadar kait 70%, di bawah spesifikasi 75%');
    perform pg_temp.as_user('staf.in');
    insert into retur_vendor(id_gr_detail, qty, berat, alasan) values (d.id_gr_detail, d.qty, d.berat, 'Kadar tidak sesuai spesifikasi') returning id_retur into v_id;
    perform rpc_ajukan('retur_vendor', v_id);
  end loop;
  step := 'B-INV';
  perform pg_temp.as_user('staf.pr');
  insert into invoice_vendor(id_po, no_invoice, jumlah) values (v_po, 'INV/KPJ/2026/1207',
    (select round(sum(harga * berat_diterima), 0) from po_detail where id_po = v_po)) returning id_invoice into v_id;
  perform rpc_invoice_match(v_id);                                                      -- Cocok
  perform rpc_ajukan('invoice_vendor', v_id);                                           -- menunggu Kepala Procurement
  insert into invoice_vendor(id_po, no_invoice, jumlah) values ('PO-0002', 'INV/PK/2026/0981',
    (select round(sum(harga * berat_diterima) * 1.03, 0) from po_detail where id_po = 'PO-0002')) returning id_invoice into v_id;
  perform rpc_invoice_match(v_id);                                                      -- Selisih: harus diselesaikan Staf
  update invoice_vendor set catatan_selisih = 'Vendor menagih ongkos kirim 3%, belum ada di PO' where id_invoice = v_id;

  ------------------------------------------------------------------ C. Gelang perak Surabaya: sedang diproduksi
  step := 'C';
  perform pg_temp.as_user('kepala.sd');
  insert into sales_order(id_pelanggan, id_lokasi) values ('PLG-0003', 'LOK-004') returning id_so into v_so3;
  insert into so_detail(id_so, id_item, qty, berat) values (v_so3, 'ITM-0009', 15, 180);
  perform rpc_ajukan('sales_order', v_so3); perform rpc_setujui('sales_order', v_so3);
  perform pg_temp.as_user('staf.pp');
  v_spk := rpc_spk_buat(v_so3, 'BOM-0003', 15, current_date - 3, current_date + 3);
  perform rpc_ajukan('spk', v_spk);
  perform pg_temp.as_user('kepala.pp'); perform rpc_setujui('spk', v_spk);
  perform pg_temp.as_user('staf.in'); perform pg_temp.keluar_semua(v_spk);
  perform pg_temp.as_user('staf.pp'); perform rpc_spk_progres(v_spk, 60);

  ------------------------------------------------------------------ D. Pengadaan stok minimum: PO terlambat + MR terbuka + PR menunggu
  step := 'D';
  execute 'reset role';
  insert into material_request(id_item, sumber, qty, berat, tgl_butuh, catatan) values
    ('ITM-0004', 'Stok minimum', 500, 25, current_date + 7, 'Stok zirkonia di bawah minimum'),
    ('ITM-0002', 'Stok minimum', 0, 400, current_date + 10, 'Persiapan koleksi gelang Imlek'),
    ('ITM-0001', 'Stok minimum', 0, 250, current_date + 14, 'Buffer emas Q1');
  perform pg_temp.as_user('staf.pr');
  v_pr := rpc_pr_buat(array[(select id_mr from material_request where id_item = 'ITM-0004' and status_mr = 'Terbuka' order by created_at desc limit 1)]);
  perform rpc_ajukan('pr', v_pr);
  perform pg_temp.as_user('kepala.pr'); perform rpc_setujui('pr', v_pr);
  perform pg_temp.as_user('staf.pr');
  v_po := rpc_po_buat(v_pr, 'VND-003', current_date + 1);
  perform rpc_ajukan('po', v_po);
  perform pg_temp.as_user('kepala.pr'); perform rpc_setujui('po', v_po);
  execute 'reset role';
  perform set_config('erp.rpc', '1', true);                                            -- penyesuaian tanggal oleh admin
  update po set tgl_po = current_date - 13, eta = current_date - 2 where id_po = v_po;   -- sudah lewat ETA
  perform pg_temp.as_user('staf.in');                                                  -- baru datang sebagian, belum QC
  select jsonb_agg(jsonb_build_object('id_po_detail', id_po_detail, 'qty', floor(qty * 0.6), 'berat', round(berat * 0.6, 3))) into v_items from po_detail where id_po = v_po;
  perform rpc_terima_po(v_po, 'SJ-PK/12/2231', v_items);
  perform pg_temp.as_user('staf.pr');
  v_pr := rpc_pr_buat(array[(select id_mr from material_request where id_item = 'ITM-0002' and status_mr = 'Terbuka' order by created_at desc limit 1)]);
  perform rpc_ajukan('pr', v_pr);                                                       -- menunggu Kepala Procurement
  insert into vendor(nama_vendor, kontak, email) values ('PT Aurum Refinery Indonesia', 'Budi 0812-1111-2222', 'sales@aurum.test') returning id_vendor into v_id;
  perform rpc_ajukan('vendor', v_id);

  ------------------------------------------------------------------ E. Dokumen menunggu persetujuan lainnya
  step := 'E-SD';
  perform pg_temp.as_user('staf.cabang');
  insert into sales_order(id_pelanggan, id_lokasi) values ('PLG-0003', 'LOK-003') returning id_so into v_so4;
  insert into so_detail(id_so, id_item, qty, berat) values (v_so4, 'ITM-0010', 12, 19.2);
  perform rpc_ajukan('sales_order', v_so4);                                             -- menunggu Kepala S&D
  perform pg_temp.as_user('staf.sd');
  insert into sales_order(id_pelanggan, id_lokasi, desain_baru, catatan) values ('PLG-0004', 'LOK-002', true, 'Cincin couple custom ukir nama') returning id_so into v_id;
  insert into so_detail(id_so, deskripsi, qty, berat) values (v_id, 'Cincin couple emas ukir nama', 20, 80);
  perform rpc_ajukan('sales_order', v_id);
  perform pg_temp.as_user('kepala.sd'); perform rpc_tolak('sales_order', v_id, 'Lampirkan sketsa desain & ukuran jari dulu');
  perform pg_temp.as_user('staf.sd');
  insert into sales_order(id_pelanggan, id_lokasi) values ('PLG-0001', 'LOK-002') returning id_so into v_id;   -- draf
  insert into so_detail(id_so, id_item, qty, berat) values (v_id, 'ITM-0007', 5, 16.5);
  perform pg_temp.as_user('staf.sd');
  insert into transfer_fg(lokasi_asal, lokasi_tujuan) values ('LOK-001', 'LOK-002') returning id_transfer into v_trf;
  insert into transfer_detail(id_transfer, id_lot, qty, berat) values (v_trf, 'LOT-000006', 4, 13.2);
  perform rpc_ajukan('transfer_fg', v_trf);                                             -- menunggu Kepala S&D
  perform pg_temp.as_user('kepala.sd');
  insert into transfer_fg(lokasi_asal, lokasi_tujuan) values ('LOK-001', 'LOK-004') returning id_transfer into v_trf;
  insert into transfer_detail(id_transfer, id_lot, qty, berat) select v_trf, id_lot, qty, berat from stok where id_lot = 'LOT-000007' and id_lokasi = 'LOK-001';
  perform rpc_ajukan('transfer_fg', v_trf); perform rpc_setujui('transfer_fg', v_trf);
  perform pg_temp.as_user('staf.in'); perform rpc_picking(v_trf, array['LOT-000007']);   -- dalam perjalanan

  step := 'E-PP';
  perform pg_temp.as_user('staf.sd');
  insert into sales_order(id_pelanggan, id_lokasi) values ('PLG-0002', 'LOK-002') returning id_so into v_id;
  insert into so_detail(id_so, id_item, qty, berat) values (v_id, 'ITM-0007', 25, 82.5);
  perform rpc_ajukan('sales_order', v_id);
  perform pg_temp.as_user('kepala.sd'); perform rpc_setujui('sales_order', v_id);
  perform pg_temp.as_user('staf.pp');
  v_spk := rpc_spk_buat(v_id, 'BOM-0001', 25, current_date + 1, current_date + 6);
  perform rpc_ajukan('spk', v_spk);
  perform pg_temp.as_user('kepala.pp'); perform rpc_setujui('spk', v_spk);           -- Dirilis, menunggu bahan dari gudang
  perform pg_temp.as_user('staf.pp');
  insert into template_bom(nama_template, kategori, family_produk) values ('Liontin emas standar', 'FG', 'Kalung') returning id_template into v_id;
  insert into template_bom_detail(id_template, id_item_komponen, komposisi_qty, komposisi_berat) values
    (v_id, 'ITM-0001', 0, 1.8), (v_id, 'ITM-0003', 0, 0.2), (v_id, 'ITM-0004', 3, 0.15);
  perform rpc_ajukan('template_bom', v_id);                                             -- menunggu Kepala Production
  insert into sumber_daya(jenis, nama, kapasitas_per_hari, satuan_kapasitas) values ('Mesin', 'Mesin laser engraving', 60, 'pcs/hari') returning id_sumber_daya into v_id;
  perform rpc_ajukan('sumber_daya', v_id);

  step := 'E-IN';
  perform pg_temp.as_user('staf.in');
  insert into item(kode_item, nama_item, kategori, family_produk, kelompok_item, harga_jual)
    values ('FG-LIO-BTG', 'Liontin emas bintang', 'FG', 'Kalung', 'Liontin emas', 3600000) returning id_item into v_id;
  perform rpc_ajukan('item', v_id);
  v_id := rpc_opname_buat('LOK-001', to_char(current_date, 'YYYY-MM'));
  update opname_detail set qty_fisik = qty_sistem, berat_fisik = berat_sistem where id_opname = v_id;
  update opname_detail set qty_fisik = qty_sistem - 1, berat_fisik = berat_sistem - 0.8, alasan_penyesuaian = 'Selisih timbang, 1 pcs rusak'
   where id_opname = v_id and id_lot = 'LOT-000004';
  update opname_detail set berat_fisik = berat_sistem - 1.2, alasan_penyesuaian = 'Susut serbuk saat pemotongan'
   where id_opname = v_id and id_lot = 'LOT-000003';
  perform rpc_ajukan('stock_opname', v_id);                                             -- menunggu Kepala Inventory

  execute 'reset role';
  perform set_config('erp.rpc', '1', true);
  -- tanggal dokumen dibuat bervariasi agar terlihat alami
  update sales_order set tgl_so = current_date - 14 where id_so = v_so;
  update sales_order set tgl_so = current_date - 6 where id_so = v_so2;
  update sales_order set tgl_so = current_date - 5 where id_so = v_so3;
exception when others then
  raise exception 'Demo gagal di langkah [%]: %', step, sqlerrm;
end $$;
