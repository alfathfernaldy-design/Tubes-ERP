-- 008a: Data demo — riwayat penjualan 6 bulan di 3 toko (+ piutang, stok toko).
-- Dijalankan SETELAH 000–007. Semua transaksi dibuat lewat rpc_jual asli, lalu tanggalnya dimundurkan.
create or replace function pg_temp.as_user(p text) returns void language plpgsql as $f$
begin
  execute 'reset role';
  perform set_config('erp.rpc', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub',
    (select id_pengguna from public.pengguna where email = split_part(p, '.', 1) || '.' || case split_part(p, '.', 2) when 'sd' then 'sales' when 'pp' then 'production' when 'pr' then 'procurement' when 'in' then 'inventory' else split_part(p, '.', 2) end || '@gmail.com'), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $f$;

do $$
declare
  v_items text[] := array['ITM-0007','ITM-0008','ITM-0009','ITM-0010','ITM-0006'];
  v_gram  numeric[] := array[3.3, 5.4, 12, 1.6, 8];
  v_toko  text[] := array['LOK-002','LOK-003','LOK-004'];
  v_plg   text[] := array['PLG-0001','PLG-0001','PLG-0001','PLG-0002','PLG-0003','PLG-0004'];
  m int; t text; i int; v_lot text; v_start date; v_end date; v_tgl timestamptz; n int; k int;
  v_jual text; v_cart jsonb; r record; v_notif bigint;
begin
  perform setseed(0.42);
  select coalesce(max(id), 0) into v_notif from notifikasi;
  for m in reverse 5..0 loop
    v_start := (date_trunc('month', current_date) - make_interval(months => m))::date;
    v_end := least((v_start + interval '1 month - 1 day')::date, current_date - 1);
    foreach t in array v_toko loop
      -- saldo stok toko awal bulan (lot Saldo awal per item)
      execute 'reset role';
      for i in 1..array_length(v_items, 1) loop
        v_lot := internal.gen_id('LOT', 6);
        insert into lot(id_lot, id_item, sumber, tgl_dibuat, status_qc, diterima_gudang)
          values (v_lot, v_items[i], 'Saldo awal', v_start, 'Lolos', true);
        k := 6 + floor(random() * 8)::int;
        perform internal.stok_ubah(v_lot, t, null, 'Tersedia', k, round(k * v_gram[i], 3));
        insert into mutasi_stok(id_lot, jenis_mutasi, no_dokumen_ref, lokasi_asal, lokasi_tujuan, qty, berat, tgl_mutasi)
          values (v_lot, 'Penyesuaian', 'SALDO-' || to_char(v_start, 'YYYYMM'), null, t, k, round(k * v_gram[i], 3), v_start);
      end loop;
      -- transaksi kasir; makin dekat ke Desember makin ramai
      n := 3 + (5 - m) + floor(random() * 3)::int + case when t = 'LOK-002' then 2 else 0 end;
      for k in 1..n loop
        v_cart := '[]';
        for r in select s.id_lot, s.qty from stok s join lot l using (id_lot)
                  where s.id_lokasi = t and s.status_stok = 'Tersedia' and l.sumber = 'Saldo awal'
                    and l.tgl_dibuat::date = v_start
                  order by random() limit 1 + floor(random() * 2)::int loop
          v_cart := v_cart || jsonb_build_object('id_lot', r.id_lot, 'qty', least(r.qty, 1 + floor(random() * 2)::int));
        end loop;
        continue when jsonb_array_length(v_cart) = 0;
        perform pg_temp.as_user('kepala.sd');
        v_jual := rpc_jual(t, v_plg[1 + floor(random() * 6)::int], null, v_cart);
        execute 'reset role';
        v_tgl := v_start + floor(random() * (v_end - v_start + 1))::int + make_interval(hours => 9 + floor(random() * 11)::int, mins => floor(random() * 60)::int);
        update penjualan set tgl_jual = v_tgl where id_jual = v_jual;
        update mutasi_stok set tgl_mutasi = v_tgl where no_dokumen_ref = v_jual;
        update piutang set jatuh_tempo = (v_tgl + interval '30 days')::date,
               status_piutang = case when (v_tgl + interval '30 days')::date < current_date and random() < 0.85 then 'Lunas'
                                     when (v_tgl + interval '30 days')::date >= current_date and random() < 0.3 then 'Lunas'
                                     else 'Belum lunas' end
         where id_jual = v_jual;
      end loop;
    end loop;
  end loop;
  execute 'reset role';
  delete from notifikasi where id > v_notif;   -- notifikasi historis tidak perlu menumpuk
end $$;

-- piutang lama dianggap sudah dibayar; yang tersisa = piutang berjalan + beberapa terlambat
update piutang set status_piutang = 'Lunas' where status_piutang = 'Belum lunas' and jatuh_tempo < current_date - 45;
