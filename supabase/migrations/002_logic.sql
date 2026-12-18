-- =====================================================================
-- Logika bisnis: identitas pengguna, guard persetujuan, stok, notifikasi
-- =====================================================================

-- ---------- Identitas pengguna (dipakai RLS & RPC) ----------
create or replace function internal.me_modul() returns text
language sql stable security definer set search_path = public as $$
  select modul from pengguna where id_pengguna = auth.uid() and status_aktif
$$;
create or replace function internal.me_peran() returns text
language sql stable security definer set search_path = public as $$
  select peran from pengguna where id_pengguna = auth.uid() and status_aktif
$$;
create or replace function internal.me_lokasi() returns text
language sql stable security definer set search_path = public as $$
  select id_lokasi from pengguna where id_pengguna = auth.uid() and status_aktif
$$;
create or replace function internal.can_read(mods text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(internal.me_modul() = any(mods), false)
$$;
grant execute on function internal.me_modul(), internal.me_peran(), internal.me_lokasi(), internal.can_read(text[]) to authenticated;

create or replace function internal.wajib_modul(p_modul text) returns void
language plpgsql stable as $$
begin
  if internal.me_modul() is distinct from p_modul then
    raise exception 'Akses ditolak: aksi ini khusus modul %', p_modul;
  end if;
end $$;

create or replace function internal.rpc_mode(p_on boolean) returns void language sql as $$
  select set_config('erp.rpc', case when p_on then '1' else '' end, true)
$$;

create or replace function internal.gudang_utama() returns text language sql stable as $$
  select id_lokasi from public.lokasi where tipe = 'Gudang' and status_aktif order by id_lokasi limit 1
$$;

-- ---------- Notifikasi ----------
create or replace function internal.notif(p_modul text, p_peran text, p_pengguna uuid, p_judul text,
  p_pesan text default null, p_link text default null, p_lokasi text default null)
returns void language sql security definer set search_path = public as $$
  insert into notifikasi(modul, untuk_peran, untuk_pengguna, judul, pesan, link, id_lokasi)
  values (p_modul, p_peran, p_pengguna, p_judul, p_pesan, p_link, p_lokasi)
$$;

-- ---------- Stok & mutasi ----------
create or replace function internal.stok_ubah(p_lot text, p_lokasi text, p_rak text, p_status text, p_dqty numeric, p_dberat numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_q numeric; v_b numeric;
begin
  select id_stok, qty, berat into v_id, v_q, v_b from stok
   where id_lot = p_lot and id_lokasi = p_lokasi and coalesce(id_rak,'') = coalesce(p_rak,'') and status_stok = p_status
   for update;
  if v_id is null then
    if p_dqty < 0 or p_dberat < 0 then
      raise exception 'Stok lot % (%) di lokasi % tidak mencukupi', p_lot, p_status, p_lokasi;
    end if;
    insert into stok(id_lot, id_lokasi, id_rak, qty, berat, status_stok) values (p_lot, p_lokasi, p_rak, p_dqty, p_dberat, p_status);
  else
    if v_q + p_dqty < -0.0001 or v_b + p_dberat < -0.0001 then
      raise exception 'Stok lot % tidak mencukupi (tersedia % / %)', p_lot, v_q, v_b;
    end if;
    if round(v_q + p_dqty, 4) <= 0 and round(v_b + p_dberat, 4) <= 0 then
      delete from stok where id_stok = v_id;
    else
      update stok set qty = round(v_q + p_dqty, 4), berat = round(v_b + p_dberat, 4) where id_stok = v_id;
    end if;
  end if;
end $$;

-- ambil stok lot dari lokasi (semua rak) dengan status tertentu
create or replace function internal.stok_ambil(p_lot text, p_lokasi text, p_status text, p_qty numeric, p_berat numeric)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_q numeric := p_qty; v_b numeric := p_berat; tq numeric; tb numeric;
begin
  if (select coalesce(sum(qty),0) from stok where id_lot=p_lot and id_lokasi=p_lokasi and status_stok=p_status) < p_qty - 0.0001
     or (select coalesce(sum(berat),0) from stok where id_lot=p_lot and id_lokasi=p_lokasi and status_stok=p_status) < p_berat - 0.0001 then
    raise exception 'Stok lot % (%) di lokasi % tidak mencukupi untuk % / %', p_lot, p_status, p_lokasi, p_qty, p_berat;
  end if;
  for r in select * from stok where id_lot=p_lot and id_lokasi=p_lokasi and status_stok=p_status order by berat desc loop
    exit when v_q <= 0 and v_b <= 0;
    tq := least(r.qty, v_q); tb := least(r.berat, v_b);
    perform internal.stok_ubah(p_lot, p_lokasi, r.id_rak, p_status, -tq, -tb);
    v_q := v_q - tq; v_b := v_b - tb;
  end loop;
end $$;

create or replace function internal.mutasi(p_lot text, p_jenis text, p_ref text, p_asal text, p_tujuan text, p_qty numeric, p_berat numeric)
returns void language sql security definer set search_path = public as $$
  insert into mutasi_stok(id_lot, jenis_mutasi, no_dokumen_ref, lokasi_asal, lokasi_tujuan, qty, berat, id_pengguna)
  values (p_lot, p_jenis, p_ref, p_asal, p_tujuan, p_qty, p_berat, auth.uid())
$$;

-- hari kerja: kalender_kerja aktif bila ada, selain itu Senin–Jumat
create or replace function internal.hari_kerja(d date) returns boolean language sql stable as $$
  select coalesce((select hari_kerja from public.kalender_kerja where tanggal = d and aktif), extract(isodow from d) < 6)
$$;
create or replace function internal.tambah_hari_kerja(p_mulai date, p_n int) returns date language plpgsql stable as $$
declare d date := p_mulai; n int := 0;
begin
  while not internal.hari_kerja(d) loop d := d + 1; end loop;
  while n < p_n loop
    d := d + 1;
    if internal.hari_kerja(d) then n := n + 1; end if;
  end loop;
  return d;
end $$;

-- ---------- Guard persetujuan (AK-03): status hanya berubah lewat RPC ----------
create or replace function internal.guard_persetujuan() returns trigger
language plpgsql as $$
begin
  if current_setting('erp.rpc', true) = '1' then return new; end if;
  if tg_op = 'INSERT' then
    new.status_persetujuan := 'Draf';
    new.diajukan_oleh := null; new.disetujui_oleh := null; new.tgl_persetujuan := null; new.catatan_tolak := null;
    return new;
  end if;
  if new.status_persetujuan is distinct from old.status_persetujuan
     or new.disetujui_oleh is distinct from old.disetujui_oleh
     or new.diajukan_oleh is distinct from old.diajukan_oleh
     or new.tgl_persetujuan is distinct from old.tgl_persetujuan then
    raise exception 'Status persetujuan hanya dapat diubah melalui tombol Ajukan / Setujui / Tolak';
  end if;
  if old.status_persetujuan = 'Menunggu persetujuan' then
    raise exception 'Dokumen sedang menunggu persetujuan dan tidak dapat diubah';
  end if;
  if old.status_persetujuan = 'Disetujui' then
    if tg_table_name in ('item','vendor','template_bom','sumber_daya','kalender_kerja') then
      new.status_persetujuan := 'Draf';   -- perubahan data master harus diajukan ulang
      return new;
    end if;
    raise exception 'Dokumen sudah disetujui dan tidak dapat diubah';
  end if;
  return new;
end $$;

create or replace function internal.guard_hapus() returns trigger language plpgsql as $$
begin
  if current_setting('erp.rpc', true) = '1' then return old; end if;
  if old.status_persetujuan not in ('Draf','Ditolak') then
    raise exception 'Hanya dokumen berstatus Draf/Ditolak yang dapat dihapus';
  end if;
  return old;
end $$;

-- guard tabel detail: argumen (tabel induk, kolom FK, kolom PK induk)
create or replace function internal.guard_detail() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_parent text; v_status text; v_prev text;
begin
  if current_setting('erp.rpc', true) = '1' then return coalesce(new, old); end if;
  v_parent := case when tg_op = 'DELETE' then to_jsonb(old) ->> tg_argv[1] else to_jsonb(new) ->> tg_argv[1] end;
  execute format('select status_persetujuan from %I where %I::text = $1', tg_argv[0], tg_argv[2]) into v_status using v_parent;
  if v_status = 'Menunggu persetujuan' then
    raise exception 'Dokumen induk % sedang menunggu persetujuan', v_parent;
  elsif v_status = 'Disetujui' then
    if tg_argv[0] in ('template_bom','vendor') then
      v_prev := current_setting('erp.rpc', true);
      perform internal.rpc_mode(true);
      execute format('update %I set status_persetujuan = ''Draf'' where %I::text = $1', tg_argv[0], tg_argv[2]) using v_parent;
      perform set_config('erp.rpc', coalesce(v_prev,''), true);
    else
      raise exception 'Dokumen induk % sudah disetujui dan tidak dapat diubah', v_parent;
    end if;
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['item','sumber_daya','kalender_kerja','template_bom','sales_order','bom','vendor',
    'transfer_fg','spk','hasil_spk','pr','po','invoice_vendor','retur_vendor','stock_opname'] loop
    execute format('create trigger trg_guard before insert or update on %I for each row execute function internal.guard_persetujuan()', t);
    execute format('create trigger trg_guard_del before delete on %I for each row execute function internal.guard_hapus()', t);
  end loop;
end $$;

create trigger trg_guard before insert or update or delete on so_detail for each row execute function internal.guard_detail('sales_order','id_so','id_so');
create trigger trg_guard before insert or update or delete on template_bom_detail for each row execute function internal.guard_detail('template_bom','id_template','id_template');
create trigger trg_guard before insert or update or delete on routing for each row execute function internal.guard_detail('template_bom','id_template','id_template');
create trigger trg_guard before insert or update or delete on bom_detail for each row execute function internal.guard_detail('bom','id_bom','id_bom');
create trigger trg_guard before insert or update or delete on harga_vendor for each row execute function internal.guard_detail('vendor','id_vendor','id_vendor');
create trigger trg_guard before insert or update or delete on transfer_detail for each row execute function internal.guard_detail('transfer_fg','id_transfer','id_transfer');
create trigger trg_guard before insert or update or delete on pr_detail for each row execute function internal.guard_detail('pr','id_pr','id_pr');
create trigger trg_guard before insert or update or delete on po_detail for each row execute function internal.guard_detail('po','id_po','id_po');
create trigger trg_guard before insert or update or delete on opname_detail for each row execute function internal.guard_detail('stock_opname','id_opname','id_opname');

-- berat FG dihitung otomatis dari komposisi BOM (FR-PP07)
create or replace function internal.hitung_berat_bom() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_bom text := coalesce(new.id_bom, old.id_bom); v_prev text;
begin
  v_prev := current_setting('erp.rpc', true);
  perform internal.rpc_mode(true);
  update bom set berat_fg_hitung = coalesce((select round(sum(berat),3) from bom_detail where id_bom = v_bom), 0) where id_bom = v_bom;
  perform set_config('erp.rpc', coalesce(v_prev,''), true);
  return null;
end $$;
create trigger trg_berat_bom after insert or update or delete on bom_detail for each row execute function internal.hitung_berat_bom();

-- Lokasi SO terisi otomatis dari lokasi akses Staf (FR-SD03)
create or replace function internal.default_lokasi_so() returns trigger language plpgsql as $$
begin
  if internal.me_modul() = 'Sales & Distribution' and internal.me_peran() = 'Staf' then
    new.id_lokasi := internal.me_lokasi();
  end if;
  return new;
end $$;
create trigger trg_lokasi_so before insert on sales_order for each row execute function internal.default_lokasi_so();

-- ---------- Metadata dokumen yang memerlukan persetujuan (14 jenis) ----------
insert into internal.dok_meta(tabel, pk, modul, label, path) values
 ('sales_order','id_so','Sales & Distribution','Sales Order','/sales-distribution/sales-order'),
 ('transfer_fg','id_transfer','Sales & Distribution','Alokasi & transfer FG','/sales-distribution/alokasi-transfer-fg'),
 ('template_bom','id_template','Production','Template BOM & routing','/production/template-bom-routing'),
 ('sumber_daya','id_sumber_daya','Production','Data kapasitas (sumber daya)','/production/data-kapasitas'),
 ('kalender_kerja','tanggal','Production','Data kapasitas (kalender kerja)','/production/data-kapasitas'),
 ('bom','id_bom','Production','BOM final','/production/sampel-bom'),
 ('spk','id_spk','Production','Rilis SPK','/production/spk'),
 ('hasil_spk','id_hasil','Production','Hasil SPK & susut','/production/spk'),
 ('vendor','id_vendor','Procurement','Data vendor & harga','/procurement/vendor-harga-leadtime'),
 ('pr','id_pr','Procurement','Purchase Requisition','/procurement/purchase-requisition'),
 ('po','id_po','Procurement','Purchase Order','/procurement/rfq-purchase-order'),
 ('invoice_vendor','id_invoice','Procurement','Tagihan vendor','/procurement/invoice-three-way-match'),
 ('item','id_item','Inventory','Item','/inventory/master-item'),
 ('retur_vendor','id_retur','Inventory','Retur ke vendor','/inventory/penerimaan-qc'),
 ('stock_opname','id_opname','Inventory','Penyesuaian stock opname','/inventory/stock-opname');
