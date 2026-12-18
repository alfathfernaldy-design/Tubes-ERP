# ERP PT Megah Abadi

Aplikasi web ERP terintegrasi untuk PT Megah Abadi (perhiasan emas & perak), mencakup 4 modul yang berbagi satu database:
**Sales & Distribution**, **Production**, **Procurement**, dan **Inventory**.

- Frontend: Next.js 16 (App Router) + Tailwind CSS v4, siap di-hosting di **Vercel**
- Backend: **Supabase** (Postgres, Auth, Row Level Security, Realtime)
- Seluruh logika bisnis (approval, stok, MRP, susut, penjualan) berjalan di fungsi Postgres `rpc_*`, sehingga aturan peran Staf/Kepala ditegakkan di server, bukan hanya di UI.

## Akun demo

Semua akun memakai password **`MegahAbadi2026!`**.

| Modul | Kepala | Staf |
|---|---|---|
| Sales & Distribution | `kepala.sales@gmail.com` | `staf.sales@gmail.com` (Toko Pusat Bandung), `staf.cabang@gmail.com` (Cabang) |
| Production | `kepala.production@gmail.com` | `staf.production@gmail.com` |
| Procurement | `kepala.procurement@gmail.com` | `staf.procurement@gmail.com` |
| Inventory | `kepala.inventory@gmail.com` | `staf.inventory@gmail.com` |

Aturan akses:
- Staf dan Kepala melihat halaman yang sama; hanya **Kepala** yang punya tombol Setujui/Tolak. Penolakan wajib diberi catatan.
- Setiap pengguna hanya bisa membuka halaman modulnya sendiri. Data dari modul lain tampil read-only.
- Staf S&D hanya melihat data di lokasinya sendiri.

## Menjalankan secara lokal

```bash
cp .env.example .env.local   # isi URL & publishable key Supabase
npm install
npm run dev                   # http://localhost:3000
```

## Menyiapkan database Supabase baru

1. Buat project baru di supabase.com.
2. Buka **SQL Editor**, lalu jalankan file di `supabase/migrations/` **berurutan**:
   `000_internal` → `001_schema` → `002_logic` → `003_rpc` → `004_rls` → `005_seed` → `006_search_path` → `007_telusur_fg` → `008a_demo_penjualan` → `008b_demo_alur`.
   - `005_seed.sql` membuat akun demo dan data master (item, vendor, BOM, stok awal).
   - `008a`/`008b` (opsional) mengisi data demo: riwayat penjualan 6 bulan di 3 toko, piutang, SO/SPK/PO di berbagai tahap, dan dokumen yang menunggu persetujuan setiap Kepala. Semua dibuat lewat fungsi bisnis asli, jadi stok dan mutasinya konsisten. Lewati kedua file ini jika ingin database kosong.
3. Di **Project Settings → API**, salin *Project URL* dan *Publishable key* ke `.env.local`.
4. (Disarankan) **Authentication → Settings**: aktifkan *Leaked password protection*.

## Deploy ke Vercel

1. Push folder `web/` ke repository GitHub.
2. Di vercel.com: **Add New → Project**, lalu import repository tersebut. Jika repo berisi folder induk, set *Root Directory* = `web`.
3. Tambahkan Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
4. Klik **Deploy**.
5. Di Supabase **Authentication → URL Configuration**, isi *Site URL* dengan domain Vercel.

## Peta halaman

| Modul | Halaman |
|---|---|
| Sales & Distribution | Lokasi & Akses · Sales Order · Ketersediaan FG · Alokasi & Transfer FG · Penjualan & Piutang · Laporan Penjualan & Stok · Penelusuran FG |
| Production | Template BOM & Routing · Data Kapasitas · Permintaan Produksi · Sampel & BOM · MRP / ASCP Timeline · SPK · Dashboard SPK & Kapasitas |
| Procurement | Vendor, Harga & Leadtime · Material Request · Purchase Requisition · RFQ & Purchase Order · Pemantauan PO & Retur · Invoice & Three-Way Match · Kinerja Vendor |
| Inventory | Master Item · Penerimaan & QC · Pengeluaran Bahan SPK · Penerimaan Hasil Produksi · Transfer FG · Stock Opname · Laporan Stok & Forecast |

Ditambah `/login` dan `/notifikasi` (notifikasi in-app realtime).

## Alur end-to-end untuk demo

1. **S&D**: Staf membuat Sales Order → Ajukan → Kepala S&D menyetujui.
2. **Production**: buka *MRP / ASCP Timeline* → Jalankan MRP. Jika bahan kurang, otomatis terbentuk Material Request.
3. **Procurement**: MR → Purchase Requisition (approval) → RFQ & PO (approval).
4. **Inventory**: Penerimaan PO (lot masuk ke Karantina QC) → QC → simpan ke rak (scan barcode lot + rak).
5. **Production**: buat SPK → Kepala merilis.
6. **Inventory**: keluarkan bahan sesuai SPK.
7. **Production**: lapor hasil (susut dihitung; jika melebihi toleransi 2% perlu persetujuan Kepala).
8. **Inventory**: terima hasil produksi. Lot FG memakai nomor SPK.
9. **S&D**: alokasi transfer FG (approval) → Inventory picking & surat jalan → toko menerima → kasir menjual (piutang jatuh tempo +30 hari).
10. **S&D**: *Penelusuran FG*, scan nomor SPK, untuk melihat jejak dari pesanan, bahan, PO & vendor, QC & susut, transfer, hingga penjualan.

Barcode bisa dipindai dengan scanner USB, kamera (tombol ikon kamera), atau diketik manual.
