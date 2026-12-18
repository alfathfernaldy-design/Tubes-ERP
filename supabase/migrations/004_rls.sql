-- =====================================================================
-- Row Level Security: isolasi modul (AK-04), baca-saja antarmodul (AK-05),
-- akses per lokasi Sales & Distribution (AK-06, AK-07)
-- Penulisan langsung hanya untuk modul pemilik; transaksi stok & persetujuan lewat RPC.
-- =====================================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- helper singkat
create or replace function internal.sd_lokasi_ok(p_lok text) returns boolean
language sql stable security definer set search_path = public as $$
  select internal.me_modul() <> 'Sales & Distribution' or internal.me_peran() = 'Kepala' or p_lok = internal.me_lokasi()
$$;
grant execute on function internal.sd_lokasi_ok(text) to authenticated;

-- ---------- Baca (SELECT) ----------
do $$
declare
  semua text := 'array[''Sales & Distribution'',''Production'',''Procurement'',''Inventory'']';
  r record;
begin
  for r in select * from (values
    ('pengguna', semua), ('lokasi', semua), ('rak', semua), ('item', semua), ('lot', semua), ('stok', semua),
    ('pelanggan', 'array[''Sales & Distribution'',''Production'']'),
    ('template_bom', 'array[''Production'']'), ('template_bom_detail', 'array[''Production'']'), ('routing', 'array[''Production'']'),
    ('sumber_daya', 'array[''Production'']'), ('kalender_kerja', 'array[''Production'']'), ('pemakaian_kapasitas', 'array[''Production'']'),
    ('bom', 'array[''Production'',''Inventory'']'), ('bom_detail', 'array[''Production'',''Inventory'']'),
    ('vendor', 'array[''Procurement'',''Production'',''Inventory'']'), ('harga_vendor', 'array[''Procurement'',''Production'']'),
    ('hasil_mrp', 'array[''Production'',''Procurement'']'), ('material_request', 'array[''Production'',''Procurement'']'),
    ('spk', 'array[''Production'',''Inventory'',''Sales & Distribution'']'),
    ('spk_bahan', 'array[''Production'',''Inventory'']'),
    ('hasil_spk', 'array[''Production'',''Inventory'',''Sales & Distribution'']'),
    ('pr', 'array[''Procurement'']'), ('pr_detail', 'array[''Procurement'']'), ('rfq', 'array[''Procurement'']'),
    ('invoice_vendor', 'array[''Procurement'']'),
    ('po', 'array[''Procurement'',''Inventory'',''Production'']'), ('po_detail', 'array[''Procurement'',''Inventory'',''Production'']'),
    ('penerimaan', 'array[''Inventory'',''Procurement'']'), ('penerimaan_detail', 'array[''Inventory'',''Procurement'']'),
    ('retur_vendor', 'array[''Inventory'',''Procurement'']'),
    ('mutasi_stok', 'array[''Inventory'',''Sales & Distribution'',''Production'']'),
    ('stock_opname', 'array[''Inventory'']'), ('opname_detail', 'array[''Inventory'']')
  ) v(t, mods) loop
    execute format('create policy baca on %I for select to authenticated using (internal.can_read(%s))', r.t, r.mods);
  end loop;
end $$;

-- tabel Sales & Distribution dengan filter lokasi
create policy baca on sales_order for select to authenticated
  using (internal.can_read(array['Sales & Distribution','Production','Inventory']) and internal.sd_lokasi_ok(id_lokasi));
create policy baca on so_detail for select to authenticated
  using (exists (select 1 from sales_order s where s.id_so = so_detail.id_so));
create policy baca on transfer_fg for select to authenticated
  using (internal.can_read(array['Sales & Distribution','Inventory'])
         and (internal.sd_lokasi_ok(lokasi_asal) or internal.sd_lokasi_ok(lokasi_tujuan)));
create policy baca on transfer_detail for select to authenticated
  using (exists (select 1 from transfer_fg t where t.id_transfer = transfer_detail.id_transfer));
create policy baca on penjualan for select to authenticated
  using (internal.can_read(array['Sales & Distribution','Inventory']) and internal.sd_lokasi_ok(id_lokasi));
create policy baca on penjualan_detail for select to authenticated
  using (exists (select 1 from penjualan p where p.id_jual = penjualan_detail.id_jual));
create policy baca on piutang for select to authenticated
  using (internal.can_read(array['Sales & Distribution']) and internal.sd_lokasi_ok(id_lokasi));

create policy baca on riwayat_persetujuan for select to authenticated using (modul = internal.me_modul());
create policy baca on notifikasi for select to authenticated
  using (modul = internal.me_modul()
         and (untuk_peran is null or untuk_peran = internal.me_peran())
         and (untuk_pengguna is null or untuk_pengguna = auth.uid())
         and (id_lokasi is null or internal.sd_lokasi_ok(id_lokasi)));

-- ---------- Tulis (modul pemilik) ----------
create or replace function internal.boleh_tulis(p_modul text) returns boolean
language sql stable security definer set search_path = public as $$ select internal.me_modul() = p_modul $$;
grant execute on function internal.boleh_tulis(text) to authenticated;

do $$
declare r record;
begin
  for r in select * from (values
    ('rak','Inventory'), ('item','Inventory'), ('retur_vendor','Inventory'), ('opname_detail','Inventory'), ('stock_opname','Inventory'),
    ('sumber_daya','Production'), ('kalender_kerja','Production'), ('template_bom','Production'), ('template_bom_detail','Production'),
    ('routing','Production'), ('bom','Production'), ('bom_detail','Production'), ('spk','Production'),
    ('vendor','Procurement'), ('harga_vendor','Procurement'), ('rfq','Procurement'), ('invoice_vendor','Procurement'),
    ('pr_detail','Procurement'), ('po_detail','Procurement'), ('po','Procurement'), ('pr','Procurement'),
    ('pelanggan','Sales & Distribution')
  ) v(t, m) loop
    execute format('create policy tulis_ins on %I for insert to authenticated with check (internal.boleh_tulis(%L))', r.t, r.m);
    execute format('create policy tulis_upd on %I for update to authenticated using (internal.boleh_tulis(%L)) with check (internal.boleh_tulis(%L))', r.t, r.m, r.m);
    execute format('create policy tulis_del on %I for delete to authenticated using (internal.boleh_tulis(%L))', r.t, r.m);
  end loop;
end $$;

-- lokasi jual: hanya Kepala Sales & Distribution (FR-SD01)
create policy tulis_ins on lokasi for insert to authenticated
  with check (internal.me_modul() = 'Sales & Distribution' and internal.me_peran() = 'Kepala');
create policy tulis_upd on lokasi for update to authenticated
  using (internal.me_modul() = 'Sales & Distribution' and internal.me_peran() = 'Kepala');

-- SO & transfer: Staf hanya di lokasinya
create policy tulis_ins on sales_order for insert to authenticated
  with check (internal.boleh_tulis('Sales & Distribution') and internal.sd_lokasi_ok(id_lokasi));
create policy tulis_upd on sales_order for update to authenticated
  using (internal.boleh_tulis('Sales & Distribution') and internal.sd_lokasi_ok(id_lokasi));
create policy tulis_del on sales_order for delete to authenticated
  using (internal.boleh_tulis('Sales & Distribution') and internal.sd_lokasi_ok(id_lokasi));
create policy tulis_all on so_detail for all to authenticated
  using (internal.boleh_tulis('Sales & Distribution') and exists (select 1 from sales_order s where s.id_so = so_detail.id_so))
  with check (internal.boleh_tulis('Sales & Distribution') and exists (select 1 from sales_order s where s.id_so = so_detail.id_so));
create policy tulis_ins on transfer_fg for insert to authenticated
  with check (internal.boleh_tulis('Sales & Distribution') and (internal.sd_lokasi_ok(lokasi_asal) or internal.sd_lokasi_ok(lokasi_tujuan)));
create policy tulis_upd on transfer_fg for update to authenticated
  using (internal.boleh_tulis('Sales & Distribution') and (internal.sd_lokasi_ok(lokasi_asal) or internal.sd_lokasi_ok(lokasi_tujuan)));
create policy tulis_del on transfer_fg for delete to authenticated
  using (internal.boleh_tulis('Sales & Distribution') and (internal.sd_lokasi_ok(lokasi_asal) or internal.sd_lokasi_ok(lokasi_tujuan)));
create policy tulis_all on transfer_detail for all to authenticated
  using (internal.boleh_tulis('Sales & Distribution') and exists (select 1 from transfer_fg t where t.id_transfer = transfer_detail.id_transfer))
  with check (internal.boleh_tulis('Sales & Distribution') and exists (select 1 from transfer_fg t where t.id_transfer = transfer_detail.id_transfer));

-- ---------- Realtime: stok & notifikasi tampil langsung ----------
alter publication supabase_realtime add table notifikasi, stok, sales_order, spk, po;
