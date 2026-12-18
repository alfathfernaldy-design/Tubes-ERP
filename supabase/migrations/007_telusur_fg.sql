-- Penelusuran FG (S&D): asal-usul FG dari SO -> SPK -> bahan (lot, PO, vendor) -> hasil QC -> transfer -> penjualan.
-- Read-only, lintas modul, sehingga dibuat security definer dengan pemeriksaan modul.
create or replace function public.rpc_telusur_fg(p_id_lot text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l lot; s spk; v jsonb;
begin
  if internal.me_modul() not in ('Sales & Distribution','Inventory','Production') then raise exception 'Akses ditolak'; end if;
  select * into l from lot where id_lot = upper(trim(p_id_lot));
  if not found then raise exception 'Barcode % tidak dikenal', p_id_lot; end if;
  select * into s from spk where id_spk = l.id_spk;

  select jsonb_build_object(
    'lot', jsonb_build_object('id_lot', l.id_lot, 'sumber', l.sumber, 'tgl_dibuat', l.tgl_dibuat, 'status_qc', l.status_qc,
            'item', (select jsonb_build_object('id_item', i.id_item, 'nama_item', i.nama_item, 'kategori', i.kategori, 'family', i.family_produk, 'kelompok', i.kelompok_item) from item i where i.id_item = l.id_item)),
    'so', (select jsonb_build_object('id_so', so.id_so, 'tgl_so', so.tgl_so, 'tgl_janji', so.tgl_janji, 'status_so', so.status_so,
            'pelanggan', (select nama from pelanggan where id_pelanggan = so.id_pelanggan), 'lokasi', (select nama_lokasi from lokasi where id_lokasi = so.id_lokasi))
           from sales_order so where so.id_so = s.id_so),
    'spk', case when s.id_spk is null then null else jsonb_build_object('id_spk', s.id_spk, 'id_bom', s.id_bom, 'qty_rencana', s.qty_rencana,
            'tgl_mulai', s.tgl_mulai, 'tgl_selesai_rencana', s.tgl_selesai_rencana, 'status_spk', s.status_spk,
            'toleransi', (select toleransi_susut from bom where id_bom = s.id_bom)) end,
    'hasil', (select jsonb_build_object('id_hasil', h.id_hasil, 'hasil_qc', h.hasil_qc, 'kadar', h.kadar, 'qty_fg', h.qty_fg, 'berat_fg', h.berat_fg,
            'berat_keluar', h.berat_keluar, 'susut', h.susut, 'susut_persen', h.susut_persen, 'melebihi_toleransi', h.melebihi_toleransi, 'tgl', h.created_at)
           from hasil_spk h where h.id_spk = s.id_spk and h.hasil_qc = 'Lolos' order by h.created_at desc limit 1),
    'bahan', coalesce((select jsonb_agg(jsonb_build_object('id_lot', m.id_lot, 'item', i.nama_item, 'qty', m.qty, 'berat', m.berat, 'tgl', m.tgl_mutasi,
            'sumber', bl.sumber, 'status_qc', bl.status_qc, 'id_po', pn.id_po, 'id_gr', pn.id_gr, 'tgl_terima', pn.tgl_terima,
            'vendor', (select v.nama_vendor from po join vendor v using (id_vendor) where po.id_po = pn.id_po),
            'catatan_qc', pd.catatan_qc) order by m.tgl_mutasi)
           from mutasi_stok m join lot bl on bl.id_lot = m.id_lot join item i on i.id_item = bl.id_item
           left join penerimaan_detail pd on pd.id_lot = bl.id_lot left join penerimaan pn on pn.id_gr = pd.id_gr
           where m.jenis_mutasi = 'Keluar SPK' and m.no_dokumen_ref = s.id_spk), '[]'::jsonb),
    'mutasi', coalesce((select jsonb_agg(jsonb_build_object('jenis', m.jenis_mutasi, 'ref', m.no_dokumen_ref, 'tgl', m.tgl_mutasi,
            'asal', (select nama_lokasi from lokasi where id_lokasi = m.lokasi_asal), 'tujuan', (select nama_lokasi from lokasi where id_lokasi = m.lokasi_tujuan),
            'qty', m.qty, 'berat', m.berat) order by m.tgl_mutasi)
           from mutasi_stok m where m.id_lot = l.id_lot), '[]'::jsonb),
    'jual', coalesce((select jsonb_agg(jsonb_build_object('id_jual', p.id_jual, 'tgl', p.tgl_jual, 'pelanggan', (select nama from pelanggan where id_pelanggan = p.id_pelanggan),
            'lokasi', (select nama_lokasi from lokasi where id_lokasi = p.id_lokasi), 'qty', d.qty, 'harga', d.harga))
           from penjualan_detail d join penjualan p using (id_jual) where d.id_lot = l.id_lot), '[]'::jsonb),
    'stok', coalesce((select jsonb_agg(jsonb_build_object('lokasi', (select nama_lokasi from lokasi where id_lokasi = st.id_lokasi), 'status', st.status_stok, 'qty', st.qty, 'berat', st.berat))
           from stok st where st.id_lot = l.id_lot and (st.qty <> 0 or st.berat <> 0)), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke execute on function public.rpc_telusur_fg(text) from public, anon;
grant execute on function public.rpc_telusur_fg(text) to authenticated;
