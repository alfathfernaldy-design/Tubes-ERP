"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, Download } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDateTime, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { DataTable } from "@/components/table";
import { StokBanding } from "@/components/stok-banding";
import { Badge, Button, Card, PageHeader, Select, Stat, Tabs, cn, useData, useToast } from "@/components/ui";

type Stok = { id_lot: string; id_lokasi: string; id_rak: string | null; qty: number; berat: number; status_stok: string; lot: { id_item: string } | null };
type Mut = { id_mutasi: number; id_lot: string; jenis_mutasi: string; no_dokumen_ref: string | null; lokasi_asal: string | null; lokasi_tujuan: string | null; qty: number; berat: number; tgl_mutasi: string; lot: { id_item: string } | null };

const KELUAR = ["Keluar SPK", "Jual"];
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (k: string) => new Date(k + "-01T00:00:00").toLocaleDateString("id-ID", { month: "short", year: "2-digit" });

function exportCsv(name: string, head: string[], rows: (string | number)[][]) {
  const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
  a.download = name;
  a.click();
}

export default function LaporanStokPage() {
  const toast = useToast();
  const L = useLookups();
  const [tab, setTab] = useState<"posisi" | "banding" | "kartu" | "forecast">("posisi");
  const [lok, setLok] = useState("");
  const [itemF, setItemF] = useState("");
  const { data, reload } = useData(async () => {
    const since = new Date(); since.setMonth(since.getMonth() - 7); since.setDate(1);
    const [stok, mut] = await Promise.all([
      q<Stok>(sb().from("stok").select("id_lot, id_lokasi, id_rak, qty, berat, status_stok, lot(id_item)")),
      q<Mut>(sb().from("mutasi_stok").select("*, lot(id_item)").gte("tgl_mutasi", since.toISOString()).order("tgl_mutasi", { ascending: false }).limit(3000)),
    ]);
    return { stok, mut };
  });
  useRealtime(["stok"], reload);

  const posisi = useMemo(() => {
    const m = new Map<string, { id_item: string; tersedia_q: number; tersedia_b: number; karantina_b: number; jalan_b: number; lots: Set<string> }>();
    (data?.stok ?? []).filter((s) => !lok || s.id_lokasi === lok).forEach((s) => {
      const id = s.lot?.id_item ?? "?";
      const r = m.get(id) ?? { id_item: id, tersedia_q: 0, tersedia_b: 0, karantina_b: 0, jalan_b: 0, lots: new Set<string>() };
      if (s.status_stok === "Tersedia") { r.tersedia_q += Number(s.qty); r.tersedia_b += Number(s.berat); }
      if (s.status_stok === "Karantina QC") r.karantina_b += Number(s.berat);
      if (s.status_stok === "Dalam perjalanan") r.jalan_b += Number(s.berat);
      if (Number(s.berat) > 0 || Number(s.qty) > 0) r.lots.add(s.id_lot);
      m.set(id, r);
    });
    return [...m.values()].map((r) => {
      const it = L.item(r.id_item);
      return { ...r, nama: it?.nama_item ?? r.id_item, kategori: it?.kategori ?? "", kelompok: it?.kelompok_item ?? "", min: Number(it?.stok_minimum ?? 0), lot_n: r.lots.size, bawah: !!it && Number(it.stok_minimum) > 0 && r.tersedia_b < Number(it.stok_minimum) };
    }).sort((a, b) => a.id_item.localeCompare(b.id_item));
  }, [data, lok, L]);

  const kartu = useMemo(() => (data?.mut ?? []).filter((m) => !itemF || m.lot?.id_item === itemF), [data, itemF]);

  const months = useMemo(() => {
    const out: string[] = []; const d = new Date(); d.setDate(1);
    for (let i = 6; i >= 1; i--) { const x = new Date(d); x.setMonth(d.getMonth() - i); out.push(monthKey(x)); }
    return out;
  }, []);
  const forecast = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    (data?.mut ?? []).filter((x) => KELUAR.includes(x.jenis_mutasi)).forEach((x) => {
      const it = L.item(x.lot?.id_item);
      const k = it?.kelompok_item || it?.nama_item || "Lainnya";
      const mk = monthKey(new Date(x.tgl_mutasi));
      const row = m.get(k) ?? {};
      row[mk] = (row[mk] ?? 0) + Math.abs(Number(x.berat));
      m.set(k, row);
    });
    return [...m.entries()].map(([kelompok, row]) => {
      const vals = months.map((mk) => row[mk] ?? 0);
      const ma = (vals.at(-1)! + vals.at(-2)! + vals.at(-3)!) / 3;
      return { kelompok, vals, ma, max: Math.max(...vals, ma, 1) };
    }).sort((a, b) => b.ma - a.ma);
  }, [data, months, L]);

  const cekMin = async () => {
    const { data: n, error } = await sb().rpc("rpc_cek_stok_minimum");
    if (error) return toast(errMsg(error), "err");
    toast(n ? `${n} material request dibuat otomatis ke Procurement` : "Semua item di atas stok minimum / sudah ada MR berjalan");
  };

  const totTersedia = posisi.reduce((a, r) => a + r.tersedia_b, 0);
  const totKar = posisi.reduce((a, r) => a + r.karantina_b, 0);

  return (
    <>
      <PageHeader crumb="Inventory" title="Laporan Stok & Forecast"
        desc="Posisi stok per item (qty & berat), kartu stok/mutasi per lot, dan forecast kebutuhan per kelompok item dengan moving average 3 bulan."
        actions={<Button onClick={cekMin}><AlertTriangle className="size-3.5" /> Cek stok minimum</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Stok tersedia" value={fmtNum(totTersedia, 1) + " g"} sub={lok ? L.lokName(lok) : "Semua lokasi"} tone="green" />
        <Stat label="Karantina QC" value={fmtNum(totKar, 1) + " g"} tone="amber" />
        <Stat label="Item di bawah minimum" value={posisi.filter((p) => p.bawah).length} tone={posisi.some((p) => p.bawah) ? "red" : "green"} />
        <Stat label="Mutasi 6 bulan" value={fmtNum(data?.mut.length ?? 0, 0)} sub="transaksi tercatat" />
      </div>
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "posisi", label: "Posisi stok" }, { value: "banding", label: "Produksi vs Marketing" }, { value: "kartu", label: "Kartu stok / mutasi" }, { value: "forecast", label: "Forecast" }]} /></div>

      {tab === "posisi" && (
        <Card pad={false}>
          <DataTable rows={posisi as unknown as Record<string, unknown>[]} rowKey={(r) => String(r.id_item)}
            toolbar={<>
              <Select className="!h-8 !w-auto !py-1 text-xs" placeholder="Semua lokasi" value={lok} onChange={(e) => setLok(e.target.value)} options={L.lokasi.map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }))} />
              <Button size="sm" onClick={() => exportCsv("posisi-stok.csv", ["ID", "Item", "Kategori", "Qty tersedia", "Berat tersedia", "Karantina", "Dalam perjalanan", "Minimum"],
                posisi.map((r) => [r.id_item, r.nama, r.kategori, r.tersedia_q, r.tersedia_b, r.karantina_b, r.jalan_b, r.min]))}><Download className="size-3.5" /> CSV</Button>
            </>}
            cols={[
              { key: "id_item", label: "ID", render: (r) => <span className="mono text-fg">{String(r.id_item)}</span> },
              { key: "nama", label: "Item", render: (r) => <span className={cn(r.bawah ? "text-rose-300" : "text-fg")}>{String(r.nama)}</span> },
              { key: "kategori", label: "Kat.", render: (r) => <Badge>{String(r.kategori)}</Badge> },
              { key: "lot_n", label: "Lot", num: true },
              { key: "tersedia_q", label: "Qty tersedia", num: true, render: (r) => fmtNum(r.tersedia_q as number) },
              { key: "tersedia_b", label: "Berat tersedia (g)", num: true, render: (r) => fmtNum(r.tersedia_b as number) },
              { key: "karantina_b", label: "Karantina (g)", num: true, render: (r) => fmtNum(r.karantina_b as number) },
              { key: "jalan_b", label: "Perjalanan (g)", num: true, render: (r) => fmtNum(r.jalan_b as number) },
              { key: "min", label: "Minimum", num: true, render: (r) => (r.min ? fmtNum(r.min as number) : "—") },
              { key: "bawah", label: "", render: (r) => r.bawah ? <Badge tone="red">Di bawah min</Badge> : null },
            ]} />
        </Card>
      )}

      {tab === "banding" && <StokBanding />}
      {tab === "kartu" && (
        <Card pad={false}>
          <DataTable rows={kartu} rowKey={(r) => String(r.id_mutasi)} searchKeys={["id_lot", "jenis_mutasi", "no_dokumen_ref"]}
            statusKey="jenis_mutasi" statusOptions={["Terima PO", "Simpan rak", "Keluar SPK", "Terima hasil produksi", "Transfer keluar", "Transfer masuk", "Jual", "Retur vendor", "Penyesuaian"].map((v) => ({ value: v, label: v }))}
            toolbar={<Select className="!h-8 !w-auto !py-1 text-xs" placeholder="Semua item" value={itemF} onChange={(e) => setItemF(e.target.value)} options={L.items.map((i) => ({ value: i.id_item, label: i.nama_item }))} />}
            cols={[
              { key: "tgl_mutasi", label: "Waktu", render: (r) => <span className="text-muted">{fmtDateTime(r.tgl_mutasi)}</span> },
              { key: "id_lot", label: "Lot", render: (r) => <span className="mono text-fg">{r.id_lot}</span> },
              { key: "item", label: "Item", render: (r) => L.itemName(r.lot?.id_item) },
              { key: "jenis_mutasi", label: "Jenis", render: (r) => <Badge tone={KELUAR.includes(r.jenis_mutasi) || r.jenis_mutasi === "Transfer keluar" || r.jenis_mutasi === "Retur vendor" ? "amber" : r.jenis_mutasi === "Penyesuaian" ? "violet" : "green"}>{r.jenis_mutasi}</Badge> },
              { key: "no_dokumen_ref", label: "Dokumen", render: (r) => <span className="mono text-muted">{r.no_dokumen_ref ?? "—"}</span> },
              { key: "rute", label: "Asal → tujuan", render: (r) => <span className="text-xs text-muted">{r.lokasi_asal ? L.lokName(r.lokasi_asal) : "—"} → {r.lokasi_tujuan ? L.lokName(r.lokasi_tujuan) : "—"}</span> },
              { key: "qty", label: "Qty", num: true, render: (r) => fmtNum(r.qty) },
              { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat, 3) },
            ]} />
        </Card>
      )}

      {tab === "forecast" && (
        <Card title="Pemakaian (berat, g) per kelompok item & forecast bulan depan" pad={false}>
          <p className="px-5 pt-4 text-xs text-faint">Pemakaian = mutasi Keluar SPK + Jual. Forecast = rata-rata 3 bulan terakhir (moving average). Dipakai sebagai dasar stok minimum & pembelian.</p>
          <div className="overflow-x-auto p-2">
            <table className="tbl">
              <thead><tr><th>Kelompok</th>{months.map((m) => <th key={m} className="!text-right">{monthLabel(m)}</th>)}<th className="!text-right text-emerald-300">Forecast</th><th className="w-48">Tren</th></tr></thead>
              <tbody>
                {forecast.map((f) => (
                  <tr key={f.kelompok}>
                    <td className="text-fg">{f.kelompok}</td>
                    {f.vals.map((v, i) => <td key={i} className="num">{v ? fmtNum(v, 1) : "—"}</td>)}
                    <td className="num font-semibold text-emerald-300">{fmtNum(f.ma, 1)}</td>
                    <td>
                      <div className="flex h-8 items-end gap-1" aria-label={`Tren ${f.kelompok}`}>
                        {f.vals.map((v, i) => <div key={i} className="w-4 rounded-t bg-white/20" style={{ height: `${Math.max(4, (v / f.max) * 100)}%` }} title={`${monthLabel(months[i])}: ${fmtNum(v, 1)} g`} />)}
                        <div className="w-4 rounded-t bg-emerald-400/80" style={{ height: `${Math.max(4, (f.ma / f.max) * 100)}%` }} title={`Forecast: ${fmtNum(f.ma, 1)} g`} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!forecast.length && <p className="p-6 text-center text-sm text-faint">Belum ada data pemakaian.</p>}
          </div>
        </Card>
      )}
    </>
  );
}
