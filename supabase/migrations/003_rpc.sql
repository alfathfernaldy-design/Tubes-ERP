-- =====================================================================
-- RPC: persetujuan generik (FR-U04) + transaksi tiap modul
-- Semua RPC security definer, memeriksa modul & peran pemanggil di server.
-- =====================================================================

-- ---------- Validasi sebelum diajukan ----------
create or replace function internal.cek_ajukan(p_tabel text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare v int; r record;
begin
  case p_tabel
  when 'sales_order' then
    select count(*) into v from so_detail where id_so = p_id;
    if v = 0 then raise exception 'SO belum memiliki item'; end if;
    if internal.me_peran() = 'Staf' and (select id_lokasi from sales_order where id_so = p_id) is distinct from internal.me_lokasi() then
      raise exception 'Staf hanya dapat mengajukan SO di lokasinya'; end if;
  when 'transfer_fg' then
    select count(*) into v from transfer_detail where id_transfer = p_id;
    if v = 0 then raise exception 'Belum ada lot FG yang dipilih'; end if;
    if internal.me_peran() = 'Staf' and internal.me_lokasi() not in
      (select lokasi_asal from transfer_fg where id_transfer = p_id union select lokasi_tujuan from transfer_fg where id_transfer = p_id) then
      raise exception 'Staf hanya dapat mengajukan transfer untuk lokasinya'; end if;
  when 'template_bom' then
    select count(*) into v from template_bom_detail where id_template = p_id;
    if v = 0 then raise exception 'Template belum memiliki komponen BOM'; end if;
  when 'bom' then
    select count(*) into v from bom_detail where id_bom = p_id;
    if v = 0 then raise exception 'BOM belum memiliki komponen'; end if;
  when 'spk' then
    -- material harus tersedia sebelum rilis SPK (FR-PP14)
    for r in select sb.id_item, i.nama_item, sb.qty_rencana - sb.qty_keluar q, sb.berat_rencana - sb.berat_keluar b,
               coalesce((select sum(s.qty) from stok s join lot l using (id_lot) join lokasi lk using (id_lokasi)
                         where l.id_item = sb.id_item and s.status_stok = 'Tersedia' and lk.tipe = 'Gudang'),0) sq,
               coalesce((select sum(s.berat) from stok s join lot l using (id_lot) join lokasi lk using (id_lokasi)
                         where l.id_item = sb.id_item and s.status_stok = 'Tersedia' and lk.tipe = 'Gudang'),0) sbr
             from spk_bahan sb join item i using (id_item) where sb.id_spk = p_id loop
      if r.sq < r.q - 0.0001 or r.sbr < r.b - 0.0001 then
        raise exception 'Material % belum tersedia di gudang (butuh % / %, tersedia % / %)', r.nama_item, r.q, r.b, r.sq, r.sbr;
      end if;
    end loop;
  when 'hasil_spk' then
    raise exception 'Hasil SPK diajukan otomatis melalui form Laporan hasil SPK';
  when 'pr' then
    select count(*) into v from pr_detail where id_pr = p_id;
    if v = 0 then raise exception 'PR belum memiliki item'; end if;
  when 'po' then
    select count(*) into v from po_detail where id_po = p_id;
    if v = 0 then raise exception 'PO belum memiliki item'; end if;
  when 'invoice_vendor' then
    if (select hasil_match from invoice_vendor where id_invoice = p_id) is distinct from 'Cocok' then
      raise exception 'Tagihan hanya dapat diajukan setelah three-way match berstatus Cocok'; end if;
  when 'stock_opname' then
    if exists (select 1 from opname_detail where id_opname = p_id and (qty_fisik is null or berat_fisik is null)) then
      raise exception 'Masih ada lot yang belum dihitung fisik'; end if;
    if exists (select 1 from opname_detail where id_opname = p_id and (selisih <> 0 or selisih_qty <> 0)
               and coalesce(trim(alasan_penyesuaian),'') = '') then
      raise exception 'Alasan penyesuaian wajib diisi untuk lot yang selisih'; end if;
  else null;
  end case;
end $$;

-- ---------- Efek setelah disetujui ----------
create or replace function internal.cek_ketersediaan_so(p_id_so text) returns void
language plpgsql security definer set search_path = public as $$
declare v_kurang int;
begin
  select count(*) into v_kurang from so_detail d
   where d.id_so = p_id_so and (d.id_item is null or
     coalesce((select sum(s.qty) from stok s join lot l using (id_lot)
               where l.id_item = d.id_item and s.status_stok = 'Tersedia'), 0) < d.qty);
  if v_kurang = 0 then
    update sales_order set status_so = 'Stok tersedia' where id_so = p_id_so;
    perform internal.notif('Sales & Distribution', null, null, 'FG untuk ' || p_id_so || ' tersedia',
      'Ajukan alokasi & transfer FG ke lokasi penjualan.', '/sales-distribution/alokasi-transfer-fg',
      (select id_lokasi from sales_order where id_so = p_id_so));
  else
    update sales_order set status_so = 'Permintaan produksi' where id_so = p_id_so;
    perform internal.notif('Production', null, null, 'Permintaan produksi baru: ' || p_id_so,
      'FG tidak tersedia; SO masuk sebagai permintaan produksi.', '/production/permintaan-produksi');
  end if;
end $$;

create or replace function internal.serah_hasil(p_id_hasil text) returns void
language plpgsql security definer set search_path = public as $$
declare h hasil_spk; s spk; v_fg text;
begin
  select * into h from hasil_spk where id_hasil = p_id_hasil;
  select * into s from spk where id_spk = h.id_spk;
  select id_item_fg into v_fg from bom where id_bom = s.id_bom;
  insert into lot(id_lot, id_item, sumber, id_spk, status_qc, diterima_gudang)
  values (s.id_spk, v_fg, 'Hasil SPK', s.id_spk, 'Lolos', false);
  if h.berat_sisa_bahan > 0 and h.id_item_sisa is not null then
    insert into lot(id_lot, id_item, sumber, id_spk, status_qc, diterima_gudang)
    values (s.id_spk || '-SB', h.id_item_sisa, 'Hasil SPK', s.id_spk, 'Lolos', false);
  end if;
  update hasil_spk set diserahkan = true where id_hasil = p_id_hasil;
  update spk set status_spk = 'Diserahkan', progres = 100 where id_spk = s.id_spk;
  perform internal.notif('Inventory', null, null, 'FG & sisa bahan ' || s.id_spk || ' siap diterima',
    'Barcode FG: ' || s.id_spk || '. Scan untuk menerima ke gudang.', '/inventory/penerimaan-hasil-produksi');
  perform internal.notif('Sales & Distribution', null, null, 'Produksi ' || s.id_so || ' selesai',
    'SPK ' || s.id_spk || ' selesai QC dan diserahkan ke gudang.', '/sales-distribution/sales-order',
    (select id_lokasi from sales_order where id_so = s.id_so));
end $$;

create or replace function internal.cek_stok_minimum() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select i.id_item, i.nama_item, i.stok_minimum,
      coalesce((select sum(s.berat) from stok s join lot l using (id_lot) join lokasi lk using (id_lokasi)
                where l.id_item = i.id_item and lk.tipe = 'Gudang' and s.status_stok in ('Tersedia','Karantina QC')),0)
      + coalesce((select sum(greatest(pd.berat - pd.berat_diterima,0)) from po_detail pd join po p using (id_po)
                  where pd.id_item = i.id_item and p.status_persetujuan = 'Disetujui' and p.status_po <> 'Ditutup'),0) as posisi
    from item i
    where i.aktif and i.stok_minimum > 0 and i.kategori in ('RM','SC')
      and not exists (select 1 from material_request m where m.id_item = i.id_item and m.sumber = 'Stok minimum'
                      and m.status_mr in ('Terbuka','Diproses menjadi PR'))
  loop
    if r.posisi < r.stok_minimum then
      insert into material_request(id_item, sumber, qty, berat, tgl_butuh, catatan)
      values (r.id_item, 'Stok minimum', 0, round(r.stok_minimum * 2 - r.posisi, 2), current_date + 7,
              'Posisi stok ' || round(r.posisi,2) || ' di bawah minimum ' || r.stok_minimum);
      n := n + 1;
      perform internal.notif('Procurement', null, null, 'MR stok minimum: ' || r.nama_item,
        'Stok di bawah minimum; MR dibuat otomatis.', '/procurement/material-request');
    end if;
  end loop;
  return n;
end $$;

create or replace function internal.setelah_setujui(p_tabel text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_item text;
begin
  case p_tabel
  when 'item' then
    update item set aktif = true where id_item = p_id;
    for r in select * from bom where id_item_fg = p_id and id_so is not null loop
      update so_detail set id_item = p_id where id_so = r.id_so and id_item is null;
    end loop;
    if (select sumber_pengajuan from item where id_item = p_id) = 'Production' then
      perform internal.notif('Production', null, null, 'Item baru ' || p_id || ' aktif di master data',
        'Item hasil BOM final sudah disetujui Inventory.', '/production/sampel-bom');
    end if;
  when 'sumber_daya' then update sumber_daya set aktif = true where id_sumber_daya = p_id;
  when 'kalender_kerja' then update kalender_kerja set aktif = true where tanggal::text = p_id;
  when 'template_bom' then update template_bom set aktif = true where id_template = p_id;
  when 'vendor' then update vendor set aktif = true where id_vendor = p_id;
  when 'sales_order' then perform internal.cek_ketersediaan_so(p_id);
  when 'transfer_fg' then
    perform internal.notif('Inventory', null, null, 'Permintaan transfer ' || p_id || ' disetujui',
      'Lakukan picking, packing, dan buat surat jalan.', '/inventory/transfer-fg');
  when 'bom' then
    select * into r from bom where id_bom = p_id;
    update bom set status_bom = 'Final' where id_bom = p_id;
    if r.id_item_fg is null then
      insert into item(kode_item, nama_item, kategori, family_produk, kelompok_item, satuan_1, satuan_2,
                       harga_jual, sumber_pengajuan, status_persetujuan, diajukan_oleh)
      values (r.usul_kode_item, r.usul_nama_item, coalesce(r.usul_kategori,'FG'), r.usul_family, r.usul_kelompok,
              'pcs', 'gram', 0, 'Production', 'Menunggu persetujuan', r.diajukan_oleh)
      returning id_item into v_item;
      update bom set id_item_fg = v_item where id_bom = p_id;
      perform internal.notif('Inventory', null, null, 'Pengajuan item baru dari Production: ' || r.usul_nama_item,
        'BOM final ' || p_id || ' disetujui. Tinjau dan setujui item.', '/inventory/master-item');
    end if;
  when 'spk' then
    update spk set status_spk = 'Dirilis' where id_spk = p_id;
    update sales_order set status_so = 'Dalam produksi' where id_so = (select id_so from spk where id_spk = p_id);
    perform internal.notif('Inventory', null, null, 'SPK ' || p_id || ' dirilis',
      'Keluarkan bahan sesuai daftar bahan SPK.', '/inventory/pengeluaran-bahan-spk');
  when 'hasil_spk' then perform internal.serah_hasil(p_id);
  when 'po' then
    update po set status_po = 'Terbuka', eta = coalesce(eta, tgl_kirim) where id_po = p_id;
    perform internal.notif('Inventory', null, null, 'PO ' || p_id || ' akan datang',
      'ETA ' || (select to_char(coalesce(eta,tgl_kirim),'DD Mon YYYY') from po where id_po = p_id), '/inventory/penerimaan-qc');
    perform internal.notif('Production', null, null, 'ETA material PO ' || p_id,
      'ETA ' || (select to_char(coalesce(eta,tgl_kirim),'DD Mon YYYY') from po where id_po = p_id), '/production/mrp-ascp-timeline');
  when 'invoice_vendor' then
    update invoice_vendor set status_bayar = 'Siap bayar' where id_invoice = p_id;
  when 'retur_vendor' then
    select rv.*, pd.id_lot into r from retur_vendor rv join penerimaan_detail pd using (id_gr_detail) where rv.id_retur = p_id;
    perform internal.stok_ambil(r.id_lot, internal.gudang_utama(), 'Karantina QC', r.qty, r.berat);
    perform internal.mutasi(r.id_lot, 'Retur vendor', p_id, internal.gudang_utama(), null, r.qty, r.berat);
    update retur_vendor set status_penggantian = 'Diserahkan ke vendor' where id_retur = p_id;
    perform internal.notif('Procurement', null, null, 'Retur ' || p_id || ' diserahkan ke vendor',
      'Proses permintaan penggantian ke vendor.', '/procurement/pemantauan-po-retur');
  when 'stock_opname' then
    for r in select d.*, o.id_lokasi from opname_detail d join stock_opname o using (id_opname)
             where d.id_opname = p_id and (d.selisih <> 0 or d.selisih_qty <> 0) loop
      perform internal.stok_ubah(r.id_lot, r.id_lokasi, r.id_rak, 'Tersedia', r.selisih_qty, r.selisih);
      perform internal.mutasi(r.id_lot, 'Penyesuaian', p_id, null, r.id_lokasi, r.selisih_qty, r.selisih);
    end loop;
    update stock_opname set diposting = true where id_opname = p_id;
    perform internal.cek_stok_minimum();
  else null;
  end case;
end $$;

-- ---------- RPC persetujuan generik ----------
create or replace function public.rpc_ajukan(p_tabel text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare m internal.dok_meta; v_status text;
begin
  select * into m from internal.dok_meta where tabel = p_tabel;
  if not found then raise exception 'Jenis dokumen tidak dikenal'; end if;
  perform internal.wajib_modul(m.modul);
  execute format('select status_persetujuan from %I where %I::text = $1', p_tabel, m.pk) into v_status using p_id;
  if v_status is null then raise exception 'Dokumen % tidak ditemukan', p_id; end if;
  if v_status not in ('Draf','Ditolak') then raise exception 'Dokumen berstatus "%" tidak dapat diajukan', v_status; end if;
  perform internal.cek_ajukan(p_tabel, p_id);
  perform internal.rpc_mode(true);
  execute format('update %I set status_persetujuan = ''Menunggu persetujuan'', diajukan_oleh = auth.uid(), disetujui_oleh = null, tgl_persetujuan = null where %I::text = $1', p_tabel, m.pk) using p_id;
  insert into riwayat_persetujuan(tabel, id_dok, modul, aksi, oleh) values (p_tabel, p_id, m.modul, 'Diajukan', auth.uid());
  perform internal.notif(m.modul, 'Kepala', null, m.label || ' ' || p_id || ' menunggu persetujuan',
    'Diajukan oleh ' || coalesce((select nama from pengguna where id_pengguna = auth.uid()), '-'), m.path);
end $$;

create or replace function public.rpc_setujui(p_tabel text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare m internal.dok_meta; v_status text; v_pengaju uuid;
begin
  select * into m from internal.dok_meta where tabel = p_tabel;
  if not found then raise exception 'Jenis dokumen tidak dikenal'; end if;
  perform internal.wajib_modul(m.modul);
  if internal.me_peran() is distinct from 'Kepala' then
    raise exception 'Akses ditolak: hanya Kepala % yang dapat menyetujui', m.modul;
  end if;
  execute format('select status_persetujuan, diajukan_oleh from %I where %I::text = $1', p_tabel, m.pk) into v_status, v_pengaju using p_id;
  if v_status is distinct from 'Menunggu persetujuan' then raise exception 'Dokumen tidak sedang menunggu persetujuan'; end if;
  perform internal.rpc_mode(true);
  execute format('update %I set status_persetujuan = ''Disetujui'', disetujui_oleh = auth.uid(), tgl_persetujuan = now(), catatan_tolak = null where %I::text = $1', p_tabel, m.pk) using p_id;
  insert into riwayat_persetujuan(tabel, id_dok, modul, aksi, oleh) values (p_tabel, p_id, m.modul, 'Disetujui', auth.uid());
  if v_pengaju is not null then
    perform internal.notif(m.modul, null, v_pengaju, m.label || ' ' || p_id || ' disetujui', null, m.path);
  end if;
  perform internal.setelah_setujui(p_tabel, p_id);
end $$;

create or replace function public.rpc_tolak(p_tabel text, p_id text, p_catatan text) returns void
language plpgsql security definer set search_path = public as $$
declare m internal.dok_meta; v_status text; v_pengaju uuid;
begin
  select * into m from internal.dok_meta where tabel = p_tabel;
  if not found then raise exception 'Jenis dokumen tidak dikenal'; end if;
  perform internal.wajib_modul(m.modul);
  if internal.me_peran() is distinct from 'Kepala' then
    raise exception 'Akses ditolak: hanya Kepala % yang dapat menolak', m.modul;
  end if;
  if coalesce(trim(p_catatan), '') = '' then raise exception 'Catatan penolakan wajib diisi'; end if;
  execute format('select status_persetujuan, diajukan_oleh from %I where %I::text = $1', p_tabel, m.pk) into v_status, v_pengaju using p_id;
  if v_status is distinct from 'Menunggu persetujuan' then raise exception 'Dokumen tidak sedang menunggu persetujuan'; end if;
  perform internal.rpc_mode(true);
  execute format('update %I set status_persetujuan = ''Ditolak'', disetujui_oleh = auth.uid(), tgl_persetujuan = now(), catatan_tolak = $2 where %I::text = $1', p_tabel, m.pk) using p_id, p_catatan;
  insert into riwayat_persetujuan(tabel, id_dok, modul, aksi, oleh, catatan) values (p_tabel, p_id, m.modul, 'Ditolak', auth.uid(), p_catatan);
  if v_pengaju is not null then
    perform internal.notif(m.modul, null, v_pengaju, m.label || ' ' || p_id || ' ditolak', 'Catatan: ' || p_catatan, m.path);
  end if;
end $$;

create or replace function public.rpc_baca_notif(p_ids bigint[]) returns void
language sql security definer set search_path = public as $$
  update notifikasi set dibaca_oleh = array_append(dibaca_oleh, auth.uid())
  where id = any(p_ids) and modul = internal.me_modul() and not (auth.uid() = any(dibaca_oleh))
$$;

-- =====================================================================
-- SALES & DISTRIBUTION
-- =====================================================================
create or replace function public.rpc_set_lokasi_pengguna(p_id_pengguna uuid, p_id_lokasi text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform internal.wajib_modul('Sales & Distribution');
  if internal.me_peran() <> 'Kepala' then raise exception 'Hanya Kepala Sales & Distribution yang dapat mengatur akses lokasi'; end if;
  if (select modul from pengguna where id_pengguna = p_id_pengguna) <> 'Sales & Distribution' then
    raise exception 'Akses lokasi hanya untuk pengguna Sales & Distribution'; end if;
  update pengguna set id_lokasi = p_id_lokasi where id_pengguna = p_id_pengguna;
end $$;

create or replace function public.rpc_terima_transfer(p_id_transfer text, p_no_sj text, p_lots text[]) returns void
language plpgsql security definer set search_path = public as $$
declare t transfer_fg; d record;
begin
  perform internal.wajib_modul('Sales & Distribution');
  select * into t from transfer_fg where id_transfer = p_id_transfer;
  if not found then raise exception 'Transfer tidak ditemukan'; end if;
  if internal.me_peran() = 'Staf' and t.lokasi_tujuan is distinct from internal.me_lokasi() then
    raise exception 'Hanya Staf di lokasi tujuan yang dapat menerima transfer ini'; end if;
  if t.status_transfer <> 'Dalam perjalanan' then raise exception 'Transfer berstatus % — belum dikirim gudang', t.status_transfer; end if;
  if upper(trim(p_no_sj)) <> upper(t.no_surat_jalan) then raise exception 'Nomor surat jalan tidak cocok'; end if;
  for d in select * from transfer_detail where id_transfer = p_id_transfer loop
    if not (d.id_lot = any(p_lots)) then raise exception 'Lot % belum di-scan', d.id_lot; end if;
    perform internal.stok_ubah(d.id_lot, t.lokasi_tujuan, null, 'Dalam perjalanan', -d.qty, -d.berat);
    perform internal.stok_ubah(d.id_lot, t.lokasi_tujuan, null, 'Tersedia', d.qty, d.berat);
    perform internal.mutasi(d.id_lot, 'Transfer masuk', p_id_transfer, t.lokasi_asal, t.lokasi_tujuan, d.qty, d.berat);
  end loop;
  perform internal.rpc_mode(true);
  update transfer_fg set status_transfer = 'Diterima' where id_transfer = p_id_transfer;
  if t.id_so is not null then update sales_order set status_so = 'Siap jual' where id_so = t.id_so; end if;
  perform internal.notif('Inventory', null, null, 'Transfer ' || p_id_transfer || ' diterima di lokasi tujuan', null, '/inventory/transfer-fg');
end $$;

create or replace function public.rpc_jual(p_id_lokasi text, p_id_pelanggan text, p_id_so text, p_items jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text; v_lok text := p_id_lokasi; it jsonb; v_lot lot; v_item item; v_q numeric; v_avq numeric; v_avb numeric;
        v_b numeric; v_total numeric := 0; v_harga numeric;
begin
  perform internal.wajib_modul('Sales & Distribution');
  if internal.me_peran() = 'Staf' then v_lok := internal.me_lokasi(); end if;
  if v_lok is null then raise exception 'Lokasi penjualan belum ditentukan'; end if;
  if p_id_pelanggan is null then raise exception 'Pelanggan wajib dipilih'; end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'Belum ada FG yang di-scan'; end if;
  insert into penjualan(id_so, id_lokasi, id_pelanggan, id_pengguna) values (p_id_so, v_lok, p_id_pelanggan, auth.uid()) returning id_jual into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into v_lot from lot where id_lot = upper(trim(it->>'id_lot'));
    if not found then raise exception 'Barcode % tidak dikenal', it->>'id_lot'; end if;
    select * into v_item from item where id_item = v_lot.id_item;
    if v_item.kategori not in ('FG','FG+SC') then raise exception 'Lot % bukan barang jadi (FG)', v_lot.id_lot; end if;
    v_q := coalesce((it->>'qty')::numeric, 1);
    select coalesce(sum(qty),0), coalesce(sum(berat),0) into v_avq, v_avb from stok
      where id_lot = v_lot.id_lot and id_lokasi = v_lok and status_stok = 'Tersedia';
    if v_avq < v_q then raise exception 'Stok % di lokasi ini hanya % pcs', v_lot.id_lot, v_avq; end if;
    v_b := round(v_avb * v_q / v_avq, 3);
    v_harga := v_item.harga_jual * v_q;
    perform internal.stok_ambil(v_lot.id_lot, v_lok, 'Tersedia', v_q, v_b);
    perform internal.mutasi(v_lot.id_lot, 'Jual', v_id, v_lok, null, v_q, v_b);
    insert into penjualan_detail(id_jual, id_lot, qty, berat, harga) values (v_id, v_lot.id_lot, v_q, v_b, v_harga);
    v_total := v_total + v_harga;
  end loop;
  update penjualan set total = v_total where id_jual = v_id;
  insert into piutang(id_jual, id_pelanggan, id_lokasi, jumlah, jatuh_tempo) values (v_id, p_id_pelanggan, v_lok, v_total, current_date + 30);
  if p_id_so is not null then
    perform internal.rpc_mode(true);
    update sales_order set status_so = 'Terjual' where id_so = p_id_so;
  end if;
  perform internal.notif('Inventory', null, null, 'Penjualan ' || v_id || ' tercatat',
    'Stok lokasi berkurang otomatis.', '/inventory/laporan-stok-forecast');
  return v_id;
end $$;

-- =====================================================================
-- PRODUCTION
-- =====================================================================
create or replace function public.rpc_set_desain_baru(p_id_so text, p_baru boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform internal.wajib_modul('Production');
  perform internal.rpc_mode(true);
  update sales_order set desain_baru = p_baru where id_so = p_id_so and status_persetujuan = 'Disetujui';
end $$;

create or replace function public.rpc_bom_buat(p_id_template text, p_id_item_fg text, p_id_so text, p_usul jsonb, p_toleransi numeric)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text; v_versi int;
begin
  perform internal.wajib_modul('Production');
  if p_id_item_fg is null and coalesce(p_usul->>'nama','') = '' then raise exception 'Pilih item FG atau isi usulan item baru'; end if;
  select coalesce(max(versi),0) + 1 into v_versi from bom where id_item_fg = p_id_item_fg and p_id_item_fg is not null;
  insert into bom(id_item_fg, id_template, id_so, usul_kode_item, usul_nama_item, usul_kategori, usul_family, usul_kelompok,
                  versi, toleransi_susut)
  values (p_id_item_fg, p_id_template, p_id_so, p_usul->>'kode', p_usul->>'nama', p_usul->>'kategori', p_usul->>'family',
          p_usul->>'kelompok', coalesce(v_versi,1), coalesce(p_toleransi, 2))
  returning id_bom into v_id;
  if p_id_template is not null then
    insert into bom_detail(id_bom, id_item_komponen, qty, berat)
    select v_id, id_item_komponen, komposisi_qty, komposisi_berat from template_bom_detail where id_template = p_id_template;
  end if;
  return v_id;
end $$;

create or replace function public.rpc_jalankan_mrp(p_id_so text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare so sales_order; r record; v_mrp text; v_sq numeric; v_sb numeric; v_pq numeric; v_pb numeric; v_kq numeric; v_kb numeric;
        v_lt int; v_eta date; v_siap date := current_date; v_mr int := 0; v_hari int := 0; v_h int; v_mulai date; v_janji date;
        v_tgl_butuh date;
begin
  perform internal.wajib_modul('Production');
  select * into so from sales_order where id_so = p_id_so;
  if so.status_persetujuan <> 'Disetujui' then raise exception 'SO belum disetujui'; end if;
  if exists (select 1 from so_detail where id_so = p_id_so and id_item is null) then
    raise exception 'Masih ada item desain baru yang belum terdaftar (selesaikan BOM final & persetujuan item)'; end if;
  if exists (select 1 from so_detail d where d.id_so = p_id_so and not exists
             (select 1 from bom b where b.id_item_fg = d.id_item and b.status_bom = 'Final' and b.status_persetujuan = 'Disetujui')) then
    raise exception 'Ada item SO yang belum memiliki BOM final'; end if;
  v_tgl_butuh := current_date + 3;

  for r in
    select c.id_item_komponen id_item, sum(c.qty * d.qty) kq, sum(c.berat * d.qty) kb
    from so_detail d
    cross join lateral (select b.id_bom from bom b where b.id_item_fg = d.id_item and b.status_bom = 'Final'
                        and b.status_persetujuan = 'Disetujui' order by b.versi desc limit 1) bb
    join bom_detail c on c.id_bom = bb.id_bom
    where d.id_so = p_id_so group by 1
  loop
    select coalesce(sum(s.qty),0), coalesce(sum(s.berat),0) into v_sq, v_sb
      from stok s join lot l using (id_lot) join lokasi lk using (id_lokasi)
      where l.id_item = r.id_item and s.status_stok = 'Tersedia' and lk.tipe = 'Gudang';
    select coalesce(sum(greatest(pd.qty - pd.qty_diterima,0)),0), coalesce(sum(greatest(pd.berat - pd.berat_diterima,0)),0), max(p.eta)
      into v_pq, v_pb, v_eta
      from po_detail pd join po p using (id_po)
      where pd.id_item = r.id_item and p.status_persetujuan = 'Disetujui' and p.status_po <> 'Ditutup';
    v_kq := greatest(r.kq - v_sq - v_pq, 0);
    v_kb := greatest(r.kb - v_sb - v_pb, 0);
    insert into hasil_mrp(id_so, id_item, kebutuhan, kebutuhan_berat, stok_tersedia, stok_berat, po_berjalan, po_berat,
                          kekurangan, kekurangan_berat, tgl_butuh)
    values (p_id_so, r.id_item, r.kq, r.kb, v_sq, v_sb, v_pq, v_pb, v_kq, v_kb, v_tgl_butuh)
    returning id_mrp into v_mrp;
    -- material menunggu PO berjalan
    if (r.kq > v_sq or r.kb > v_sb) and v_eta is not null then v_siap := greatest(v_siap, v_eta); end if;
    if v_kq > 0 or v_kb > 0 then
      select min(coalesce(round(hv.leadtime_aktual)::int, hv.leadtime_standar)) into v_lt
        from harga_vendor hv join vendor v using (id_vendor) where hv.id_item = r.id_item and v.aktif;
      v_siap := greatest(v_siap, current_date + coalesce(v_lt, 14));
      if not exists (select 1 from material_request m join hasil_mrp h using (id_mrp)
                     where h.id_so = p_id_so and m.id_item = r.id_item and m.status_mr in ('Terbuka','Diproses menjadi PR')) then
        insert into material_request(id_mrp, id_item, sumber, qty, berat, tgl_butuh)
        values (v_mrp, r.id_item, 'MRP', v_kq, round(v_kb,3), v_tgl_butuh);
        v_mr := v_mr + 1;
      end if;
    end if;
  end loop;

  -- kapasitas: hari produksi = beban (antrian + pesanan) / kapasitas sumber daya bottleneck pada routing
  for r in
    select rt.id_sumber_daya, sd.kapasitas_per_hari, sum(d.qty) q
    from so_detail d
    cross join lateral (select b.id_template from bom b where b.id_item_fg = d.id_item and b.status_bom = 'Final'
                        and b.status_persetujuan = 'Disetujui' order by b.versi desc limit 1) bb
    join routing rt on rt.id_template = bb.id_template
    join sumber_daya sd on sd.id_sumber_daya = rt.id_sumber_daya and sd.aktif
    where d.id_so = p_id_so group by 1, 2
  loop
    v_h := ceil((r.q + coalesce((select sum(beban_rencana - beban_realisasi) from pemakaian_kapasitas
                                 where id_sumber_daya = r.id_sumber_daya and tanggal >= current_date),0))
               / nullif(r.kapasitas_per_hari,0));
    v_hari := greatest(v_hari, coalesce(v_h, 0));
  end loop;
  if v_hari = 0 then v_hari := 3; end if;
  v_mulai := internal.tambah_hari_kerja(v_siap, 0);
  v_janji := internal.tambah_hari_kerja(v_mulai, v_hari + 1);   -- +1 hari QC & serah gudang

  perform internal.rpc_mode(true);
  update sales_order set tgl_janji = v_janji, status_so = 'Dijadwalkan' where id_so = p_id_so;
  perform internal.notif('Sales & Distribution', null, null, 'Tanggal janji ' || p_id_so || ': ' || to_char(v_janji,'DD Mon YYYY'),
    'Konfirmasi tanggal janji kepada pelanggan.', '/sales-distribution/sales-order', so.id_lokasi);
  if v_mr > 0 then
    perform internal.notif('Procurement', null, null, v_mr || ' MR baru dari MRP ' || p_id_so,
      'Material kurang untuk pesanan ' || p_id_so, '/procurement/material-request');
  end if;
  return jsonb_build_object('tgl_janji', v_janji, 'tgl_mulai', v_mulai, 'hari_produksi', v_hari, 'mr_dibuat', v_mr);
end $$;

create or replace function public.rpc_spk_buat(p_id_so text, p_id_bom text, p_qty numeric, p_mulai date, p_selesai date)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text; b bom; v_days int; d date; r record;
begin
  perform internal.wajib_modul('Production');
  select * into b from bom where id_bom = p_id_bom;
  if b.status_bom <> 'Final' or b.status_persetujuan <> 'Disetujui' then raise exception 'SPK harus memakai BOM final yang disetujui'; end if;
  if p_qty <= 0 then raise exception 'Qty SPK harus lebih dari 0'; end if;
  if p_selesai < p_mulai then raise exception 'Tanggal selesai sebelum tanggal mulai'; end if;
  insert into spk(id_so, id_bom, qty_rencana, tgl_mulai, tgl_selesai_rencana) values (p_id_so, p_id_bom, p_qty, p_mulai, p_selesai)
  returning id_spk into v_id;
  insert into spk_bahan(id_spk, id_item, qty_rencana, berat_rencana)
  select v_id, id_item_komponen, sum(qty) * p_qty, round(sum(berat) * p_qty, 3) from bom_detail where id_bom = p_id_bom group by id_item_komponen;
  select count(*) into v_days from generate_series(p_mulai, p_selesai, interval '1 day') g where internal.hari_kerja(g::date);
  v_days := greatest(v_days, 1);
  for r in select distinct id_sumber_daya from routing where id_template = b.id_template loop
    for d in select g::date from generate_series(p_mulai, p_selesai, interval '1 day') g where internal.hari_kerja(g::date) loop
      insert into pemakaian_kapasitas(id_spk, id_sumber_daya, tanggal, beban_rencana) values (v_id, r.id_sumber_daya, d, round(p_qty / v_days, 2));
    end loop;
  end loop;
  return v_id;
end $$;

create or replace function public.rpc_spk_progres(p_id_spk text, p_progres int) returns void
language plpgsql security definer set search_path = public as $$
declare s spk;
begin
  perform internal.wajib_modul('Production');
  select * into s from spk where id_spk = p_id_spk;
  if s.status_spk not in ('Bahan keluar','Dalam produksi','QC') then
    raise exception 'Progres hanya dapat diperbarui setelah bahan keluar dari gudang (status saat ini: %)', s.status_spk; end if;
  perform internal.rpc_mode(true);
  update spk set progres = p_progres, status_spk = case when p_progres >= 100 then 'QC' else 'Dalam produksi' end where id_spk = p_id_spk;
  update pemakaian_kapasitas set beban_realisasi = round(beban_rencana * p_progres / 100.0, 2) where id_spk = p_id_spk;
end $$;

create or replace function public.rpc_lapor_hasil(p_id_spk text, p_hasil_qc text, p_kadar numeric, p_qty_fg numeric,
  p_berat_fg numeric, p_berat_sisa numeric, p_id_item_sisa text, p_catatan text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s spk; v_keluar numeric; v_susut numeric; v_pct numeric; v_tol numeric; v_id text; v_lebih boolean;
begin
  perform internal.wajib_modul('Production');
  select * into s from spk where id_spk = p_id_spk;
  if s.status_spk not in ('Dalam produksi','QC') then raise exception 'SPK belum dalam tahap produksi/QC'; end if;
  if exists (select 1 from hasil_spk where id_spk = p_id_spk and hasil_qc = 'Lolos' and status_persetujuan in ('Menunggu persetujuan','Disetujui')) then
    raise exception 'Hasil SPK ini sudah dilaporkan'; end if;
  perform internal.rpc_mode(true);
  if p_hasil_qc = 'Rework' then
    insert into hasil_spk(id_spk, hasil_qc, kadar, qty_fg, berat_fg, catatan, status_persetujuan)
    values (p_id_spk, 'Rework', p_kadar, p_qty_fg, p_berat_fg, p_catatan, 'Draf') returning id_hasil into v_id;
    update spk set status_spk = 'Dalam produksi', progres = least(progres, 80) where id_spk = p_id_spk;
    return jsonb_build_object('id_hasil', v_id, 'hasil', 'Rework');
  end if;
  select coalesce(sum(berat_keluar),0) into v_keluar from spk_bahan where id_spk = p_id_spk;
  if v_keluar <= 0 then raise exception 'Belum ada bahan yang dikeluarkan untuk SPK ini'; end if;
  v_susut := round(v_keluar - (p_berat_fg + coalesce(p_berat_sisa,0)), 3);
  v_pct := round(v_susut / v_keluar * 100, 3);
  select toleransi_susut into v_tol from bom where id_bom = s.id_bom;
  v_lebih := v_pct > v_tol;
  insert into hasil_spk(id_spk, hasil_qc, kadar, qty_fg, berat_fg, berat_sisa_bahan, id_item_sisa, berat_keluar, susut, susut_persen,
                        melebihi_toleransi, catatan, status_persetujuan, diajukan_oleh, tgl_persetujuan)
  values (p_id_spk, 'Lolos', p_kadar, p_qty_fg, p_berat_fg, coalesce(p_berat_sisa,0), p_id_item_sisa, v_keluar, v_susut, v_pct,
          v_lebih, p_catatan, case when v_lebih then 'Menunggu persetujuan' else 'Disetujui' end, auth.uid(),
          case when v_lebih then null else now() end)
  returning id_hasil into v_id;
  update spk set status_spk = 'QC', progres = 100 where id_spk = p_id_spk;
  if v_lebih then
    insert into riwayat_persetujuan(tabel, id_dok, modul, aksi, oleh, catatan)
    values ('hasil_spk', v_id, 'Production', 'Diajukan', auth.uid(), 'Susut ' || v_pct || '% melebihi toleransi ' || v_tol || '%');
    perform internal.notif('Production', 'Kepala', null, 'Susut ' || p_id_spk || ' melebihi toleransi (' || v_pct || '%)',
      'Hasil SPK memerlukan persetujuan Kepala.', '/production/spk');
  else
    insert into riwayat_persetujuan(tabel, id_dok, modul, aksi, oleh, catatan)
    values ('hasil_spk', v_id, 'Production', 'Disetujui otomatis', auth.uid(), 'Susut ' || v_pct || '% dalam toleransi');
    perform internal.serah_hasil(v_id);
  end if;
  return jsonb_build_object('id_hasil', v_id, 'susut', v_susut, 'susut_persen', v_pct, 'toleransi', v_tol, 'perlu_persetujuan', v_lebih);
end $$;

-- =====================================================================
-- PROCUREMENT
-- =====================================================================
create or replace function public.rpc_mr_tutup(p_id_mr text, p_catatan text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform internal.wajib_modul('Procurement');
  if (select status_mr from material_request where id_mr = p_id_mr) <> 'Terbuka' then raise exception 'MR tidak berstatus Terbuka'; end if;
  update material_request set status_mr = 'Ditutup', catatan = p_catatan where id_mr = p_id_mr;
  perform internal.notif('Production', null, null, 'MR ' || p_id_mr || ' ditutup Procurement', p_catatan, '/production/mrp-ascp-timeline');
end $$;

create or replace function public.rpc_pr_buat(p_mr_ids text[]) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text; m material_request;
begin
  perform internal.wajib_modul('Procurement');
  if coalesce(array_length(p_mr_ids,1),0) = 0 then raise exception 'Pilih minimal satu MR'; end if;
  insert into pr default values returning id_pr into v_id;
  for m in select * from material_request where id_mr = any(p_mr_ids) loop
    if m.status_mr <> 'Terbuka' then raise exception 'MR % tidak berstatus Terbuka', m.id_mr; end if;
    insert into pr_detail(id_pr, id_mr, id_item, qty, berat) values (v_id, m.id_mr, m.id_item, m.qty, m.berat);
    update material_request set status_mr = 'Diproses menjadi PR' where id_mr = m.id_mr;
  end loop;
  perform internal.notif('Production', null, null, 'MR diproses menjadi ' || v_id, null, '/production/mrp-ascp-timeline');
  return v_id;
end $$;

create or replace function public.rpc_po_buat(p_id_pr text, p_id_vendor text, p_tgl_kirim date) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text; n int;
begin
  perform internal.wajib_modul('Procurement');
  if (select status_persetujuan from pr where id_pr = p_id_pr) <> 'Disetujui' then raise exception 'PR belum disetujui'; end if;
  if not (select aktif from vendor where id_vendor = p_id_vendor) then raise exception 'Vendor belum aktif (belum disetujui)'; end if;
  insert into po(id_pr, id_vendor, tgl_kirim, eta) values (p_id_pr, p_id_vendor, p_tgl_kirim, p_tgl_kirim) returning id_po into v_id;
  insert into po_detail(id_po, id_pr_detail, id_item, qty, berat, harga)
  select v_id, d.id_pr_detail, d.id_item, d.qty, d.berat,
         coalesce((select r.harga_penawaran from rfq r where r.id_pr = p_id_pr and r.id_vendor = p_id_vendor order by r.tgl_rfq desc limit 1),
                  (select hv.harga from harga_vendor hv where hv.id_vendor = p_id_vendor and hv.id_item = d.id_item), 0)
  from pr_detail d
  where d.id_pr = p_id_pr and not exists (select 1 from po_detail x join po p using (id_po)
                                          where x.id_pr_detail = d.id_pr_detail and p.status_persetujuan <> 'Ditolak' and p.id_po <> v_id);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Semua item PR ini sudah dibuatkan PO'; end if;
  return v_id;
end $$;

create or replace function public.rpc_po_eta(p_id_po text, p_eta date) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform internal.wajib_modul('Procurement');
  perform internal.rpc_mode(true);
  update po set eta = p_eta where id_po = p_id_po and status_persetujuan = 'Disetujui' and status_po <> 'Ditutup';
  if not found then raise exception 'PO tidak dapat diperbarui (belum disetujui atau sudah ditutup)'; end if;
  perform internal.notif('Production', null, null, 'ETA PO ' || p_id_po || ' diperbarui: ' || to_char(p_eta,'DD Mon YYYY'), null, '/production/mrp-ascp-timeline');
  perform internal.notif('Inventory', null, null, 'ETA PO ' || p_id_po || ' diperbarui: ' || to_char(p_eta,'DD Mon YYYY'), null, '/inventory/penerimaan-qc');
end $$;

create or replace function public.rpc_retur_penggantian(p_id_retur text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform internal.wajib_modul('Procurement');
  if p_status not in ('Penggantian diminta','Diganti') then raise exception 'Status penggantian tidak valid'; end if;
  perform internal.rpc_mode(true);
  update retur_vendor set status_penggantian = p_status where id_retur = p_id_retur and status_persetujuan = 'Disetujui';
  if not found then raise exception 'Retur belum disetujui Kepala Inventory'; end if;
end $$;

create or replace function public.rpc_invoice_match(p_id_invoice text) returns text
language plpgsql security definer set search_path = public as $$
declare v_nilai numeric; v_jml numeric; v_hasil text; v_po text;
begin
  perform internal.wajib_modul('Procurement');
  select id_po, jumlah into v_po, v_jml from invoice_vendor where id_invoice = p_id_invoice;
  select coalesce(sum(harga * berat_diterima),0) into v_nilai from po_detail where id_po = v_po;
  v_hasil := case when v_nilai > 0 and abs(v_jml - v_nilai) <= greatest(1, v_nilai * 0.005) then 'Cocok' else 'Selisih' end;
  perform internal.rpc_mode(true);
  update invoice_vendor set nilai_seharusnya = round(v_nilai,2), hasil_match = v_hasil where id_invoice = p_id_invoice
    and status_persetujuan in ('Draf','Ditolak');
  return v_hasil;
end $$;

create or replace function public.rpc_hitung_leadtime() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform internal.wajib_modul('Procurement');
  perform internal.rpc_mode(true);
  with lt as (
    select p.id_vendor, pd.id_item, avg(extract(epoch from (g.tgl_terima - p.tgl_po::timestamptz)) / 86400.0) hari
    from po p join po_detail pd using (id_po)
    join lateral (select min(pn.tgl_terima) tgl_terima from penerimaan pn join penerimaan_detail x using (id_gr)
                  where pn.id_po = p.id_po and x.id_po_detail = pd.id_po_detail) g on g.tgl_terima is not null
    group by 1, 2)
  update harga_vendor hv set leadtime_aktual = round(lt.hari::numeric, 1) from lt
   where hv.id_vendor = lt.id_vendor and hv.id_item = lt.id_item;
  get diagnostics n = row_count;
  perform internal.notif('Production', null, null, 'Leadtime aktual vendor diperbarui', n || ' harga vendor diperbarui.', '/production/mrp-ascp-timeline');
  perform internal.notif('Procurement', 'Kepala', null, 'Tinjau leadtime aktual vendor', null, '/procurement/kinerja-vendor');
  return n;
end $$;

-- =====================================================================
-- INVENTORY
-- =====================================================================
create or replace function internal.update_status_po(p_id_po text) returns void
language plpgsql security definer set search_path = public as $$
declare v_belum int; v_terima int;
begin
  select count(*) filter (where qty_diterima < qty - 0.0001 or berat_diterima < berat * 0.999),
         count(*) filter (where qty_diterima > 0 or berat_diterima > 0)
    into v_belum, v_terima from po_detail where id_po = p_id_po;
  perform internal.rpc_mode(true);
  if v_belum = 0 then
    update po set status_po = 'Ditutup' where id_po = p_id_po;
    perform internal.notif('Procurement', null, null, 'PO ' || p_id_po || ' terpenuhi & ditutup otomatis', null, '/procurement/pemantauan-po-retur');
  elsif v_terima > 0 then
    update po set status_po = 'Sebagian' where id_po = p_id_po;
  end if;
end $$;

create or replace function public.rpc_terima_po(p_id_po text, p_no_sj text, p_items jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare p po; v_gr text; it jsonb; pd po_detail; v_lot text; v_q numeric; v_b numeric; v_gd text := internal.gudang_utama();
begin
  perform internal.wajib_modul('Inventory');
  select * into p from po where id_po = upper(trim(p_id_po));
  if not found then raise exception 'PO % tidak ditemukan', p_id_po; end if;
  if p.status_persetujuan <> 'Disetujui' then raise exception 'PO belum disetujui'; end if;
  if p.status_po = 'Ditutup' then raise exception 'PO sudah ditutup'; end if;
  insert into penerimaan(id_po, no_surat_jalan_vendor, id_pengguna) values (p.id_po, p_no_sj, auth.uid()) returning id_gr into v_gr;
  for it in select * from jsonb_array_elements(p_items) loop
    v_q := coalesce((it->>'qty')::numeric,0); v_b := coalesce((it->>'berat')::numeric,0);
    continue when v_q <= 0 and v_b <= 0;
    select * into pd from po_detail where id_po_detail = (it->>'id_po_detail')::bigint and id_po = p.id_po;
    if not found then raise exception 'Baris PO tidak valid'; end if;
    if v_b > (pd.berat - pd.berat_diterima) * 1.05 + 0.01 then
      raise exception 'Berat % melebihi sisa PO (%)', v_b, pd.berat - pd.berat_diterima; end if;
    v_lot := internal.gen_id('LOT', 6);
    insert into lot(id_lot, id_item, sumber, status_qc) values (v_lot, pd.id_item, 'Penerimaan PO', 'Belum QC');
    insert into penerimaan_detail(id_gr, id_po_detail, id_lot, qty, berat) values (v_gr, pd.id_po_detail, v_lot, v_q, v_b);
    perform internal.stok_ubah(v_lot, v_gd, null, 'Karantina QC', v_q, v_b);
    perform internal.mutasi(v_lot, 'Terima PO', p.id_po, null, v_gd, v_q, v_b);
  end loop;
  if not exists (select 1 from penerimaan_detail where id_gr = v_gr) then raise exception 'Isi qty/berat hasil timbang'; end if;
  perform internal.notif('Procurement', null, null, 'Barang ' || p.id_po || ' diterima (' || v_gr || ')', 'Menunggu inspeksi QC.', '/procurement/pemantauan-po-retur');
  return v_gr;
end $$;

create or replace function public.rpc_qc_terima(p_id_gr_detail bigint, p_hasil text, p_catatan text) returns void
language plpgsql security definer set search_path = public as $$
declare d penerimaan_detail; v_po text;
begin
  perform internal.wajib_modul('Inventory');
  select * into d from penerimaan_detail where id_gr_detail = p_id_gr_detail;
  if d.hasil_qc is not null then raise exception 'QC sudah dicatat'; end if;
  if p_hasil not in ('Lolos','Tidak lolos') then raise exception 'Hasil QC tidak valid'; end if;
  update penerimaan_detail set hasil_qc = p_hasil, catatan_qc = p_catatan where id_gr_detail = p_id_gr_detail;
  update lot set status_qc = p_hasil where id_lot = d.id_lot;
  select id_po into v_po from po_detail where id_po_detail = d.id_po_detail;
  if p_hasil = 'Lolos' then
    perform internal.rpc_mode(true);
    update po_detail set qty_diterima = qty_diterima + d.qty, berat_diterima = berat_diterima + d.berat where id_po_detail = d.id_po_detail;
    perform internal.update_status_po(v_po);
  end if;
  perform internal.notif('Procurement', null, null, 'Hasil QC ' || d.id_lot || ' (' || v_po || '): ' || p_hasil,
    coalesce(p_catatan,''), '/procurement/pemantauan-po-retur');
end $$;

create or replace function public.rpc_simpan_rak(p_id_lot text, p_id_rak text) returns void
language plpgsql security definer set search_path = public as $$
declare v_lok text; v_rak text; r record; v_nama text;
begin
  perform internal.wajib_modul('Inventory');
  select id_rak, id_lokasi into v_rak, v_lok from rak where id_rak = upper(trim(p_id_rak)) or kode_rak = upper(trim(p_id_rak)) limit 1;
  if v_lok is null then raise exception 'Rak % tidak dikenal', p_id_rak; end if;
  if (select status_qc from lot where id_lot = p_id_lot) <> 'Lolos' then raise exception 'Hanya lot lolos QC yang dapat disimpan ke rak'; end if;
  select coalesce(sum(qty),0) q, coalesce(sum(berat),0) b into r from stok where id_lot = p_id_lot and id_lokasi = v_lok and status_stok = 'Karantina QC';
  if r.q <= 0 and r.b <= 0 then raise exception 'Tidak ada stok karantina untuk lot % di lokasi rak ini', p_id_lot; end if;
  perform internal.stok_ambil(p_id_lot, v_lok, 'Karantina QC', r.q, r.b);
  perform internal.stok_ubah(p_id_lot, v_lok, v_rak, 'Tersedia', r.q, r.b);
  perform internal.mutasi(p_id_lot, 'Simpan rak', v_rak, v_lok, v_lok, r.q, r.b);
  select i.nama_item into v_nama from lot l join item i using (id_item) where l.id_lot = p_id_lot;
  perform internal.notif('Production', null, null, 'Material tersedia: ' || v_nama, 'Lot ' || p_id_lot || ' siap di gudang.', '/production/mrp-ascp-timeline');
end $$;

create or replace function public.rpc_keluar_bahan(p_id_spk text, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare s spk; it jsonb; sb spk_bahan; v_lot lot; v_q numeric; v_b numeric; v_gd text := internal.gudang_utama();
begin
  perform internal.wajib_modul('Inventory');
  select * into s from spk where id_spk = p_id_spk;
  if s.status_spk not in ('Dirilis','Bahan keluar','Dalam produksi') then raise exception 'SPK belum dirilis'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into sb from spk_bahan where id_spk_bahan = (it->>'id_spk_bahan')::bigint and id_spk = p_id_spk;
    if not found then raise exception 'Baris bahan SPK tidak valid'; end if;
    select * into v_lot from lot where id_lot = upper(trim(it->>'id_lot'));
    if not found then raise exception 'Lot % tidak dikenal', it->>'id_lot'; end if;
    if v_lot.id_item <> sb.id_item then raise exception 'Lot % bukan untuk bahan ini', v_lot.id_lot; end if;
    v_q := coalesce((it->>'qty')::numeric,0); v_b := coalesce((it->>'berat')::numeric,0);
    perform internal.stok_ambil(v_lot.id_lot, v_gd, 'Tersedia', v_q, v_b);
    perform internal.mutasi(v_lot.id_lot, 'Keluar SPK', p_id_spk, v_gd, null, v_q, v_b);
    update spk_bahan set qty_keluar = qty_keluar + v_q, berat_keluar = berat_keluar + v_b where id_spk_bahan = sb.id_spk_bahan;
  end loop;
  perform internal.rpc_mode(true);
  update spk set status_spk = 'Bahan keluar' where id_spk = p_id_spk and status_spk = 'Dirilis';
  perform internal.notif('Production', null, null, 'Bahan keluar untuk ' || p_id_spk, 'Produksi dapat dimulai.', '/production/spk');
  perform internal.cek_stok_minimum();
end $$;

create or replace function public.rpc_terima_hasil(p_id_lot text, p_id_rak text, p_qty numeric, p_berat numeric) returns void
language plpgsql security definer set search_path = public as $$
declare l lot; v_lok text; v_rak text; v_so text;
begin
  perform internal.wajib_modul('Inventory');
  select * into l from lot where id_lot = upper(trim(p_id_lot));
  if not found or l.sumber <> 'Hasil SPK' then raise exception 'Barcode % bukan FG/sisa bahan hasil SPK', p_id_lot; end if;
  if l.diterima_gudang then raise exception 'Lot % sudah diterima gudang', l.id_lot; end if;
  select id_rak, id_lokasi into v_rak, v_lok from rak where id_rak = upper(trim(p_id_rak)) or kode_rak = upper(trim(p_id_rak)) limit 1;
  if v_rak is null then raise exception 'Rak % tidak dikenal', p_id_rak; end if;
  perform internal.stok_ubah(l.id_lot, v_lok, v_rak, 'Tersedia', p_qty, p_berat);
  perform internal.mutasi(l.id_lot, 'Terima hasil produksi', l.id_spk, null, v_lok, p_qty, p_berat);
  update lot set diterima_gudang = true where id_lot = l.id_lot;
  if l.id_lot = l.id_spk then
    select id_so into v_so from spk where id_spk = l.id_spk;
    perform internal.rpc_mode(true);
    update sales_order set status_so = 'FG siap' where id_so = v_so;
    perform internal.notif('Sales & Distribution', null, null, 'FG siap di gudang untuk ' || v_so,
      'Lot FG ' || l.id_lot || '. Ajukan alokasi & transfer.', '/sales-distribution/alokasi-transfer-fg',
      (select id_lokasi from sales_order where id_so = v_so));
  end if;
  perform internal.notif('Production', null, null, 'Gudang menerima ' || l.id_lot, null, '/production/dashboard-spk-kapasitas');
end $$;

create or replace function public.rpc_picking(p_id_transfer text, p_lots text[]) returns text
language plpgsql security definer set search_path = public as $$
declare t transfer_fg; d record; v_sj text;
begin
  perform internal.wajib_modul('Inventory');
  select * into t from transfer_fg where id_transfer = p_id_transfer;
  if t.status_persetujuan <> 'Disetujui' then raise exception 'Transfer belum disetujui Kepala Sales & Distribution'; end if;
  if t.status_transfer <> 'Diajukan' then raise exception 'Transfer sudah diproses'; end if;
  for d in select * from transfer_detail where id_transfer = p_id_transfer loop
    if not (d.id_lot = any(p_lots)) then raise exception 'Lot % belum di-scan saat picking', d.id_lot; end if;
    perform internal.stok_ambil(d.id_lot, t.lokasi_asal, 'Tersedia', d.qty, d.berat);
    perform internal.stok_ubah(d.id_lot, t.lokasi_tujuan, null, 'Dalam perjalanan', d.qty, d.berat);
    perform internal.mutasi(d.id_lot, 'Transfer keluar', p_id_transfer, t.lokasi_asal, t.lokasi_tujuan, d.qty, d.berat);
  end loop;
  v_sj := internal.gen_id('SJ', 4);
  perform internal.rpc_mode(true);
  update transfer_detail set sudah_dipick = true where id_transfer = p_id_transfer;
  update transfer_fg set status_transfer = 'Dalam perjalanan', no_surat_jalan = v_sj where id_transfer = p_id_transfer;
  if t.id_so is not null then update sales_order set status_so = 'Dalam pengiriman' where id_so = t.id_so; end if;
  perform internal.notif('Sales & Distribution', null, null, 'FG dalam perjalanan (' || v_sj || ')',
    'Transfer ' || p_id_transfer || ' dikirim. Scan saat barang tiba.', '/sales-distribution/alokasi-transfer-fg', t.lokasi_tujuan);
  return v_sj;
end $$;

create or replace function public.rpc_opname_buat(p_id_lokasi text, p_periode text) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  perform internal.wajib_modul('Inventory');
  insert into stock_opname(id_lokasi, periode) values (p_id_lokasi, p_periode) returning id_opname into v_id;
  insert into opname_detail(id_opname, id_lot, id_rak, qty_sistem, berat_sistem)
  select v_id, id_lot, id_rak, sum(qty), sum(berat) from stok
  where id_lokasi = p_id_lokasi and status_stok = 'Tersedia' group by id_lot, id_rak;
  return v_id;
end $$;

create or replace function public.rpc_cek_stok_minimum() returns int
language plpgsql security definer set search_path = public as $$
begin
  if internal.me_modul() not in ('Inventory','Procurement') then raise exception 'Akses ditolak'; end if;
  return internal.cek_stok_minimum();
end $$;

-- hanya pengguna login yang boleh memanggil RPC
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
