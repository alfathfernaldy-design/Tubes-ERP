"use client";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { addDays, fmtNum, fmtRp, today } from "@/lib/format";
import { q, useLookups } from "@/lib/lookups";
import { StokBanding } from "@/components/stok-banding";
import { Button, Card, Empty, Field, Input, PageHeader, Stat, useData } from "@/components/ui";

type Jual = { id_jual: string; id_lokasi: string; tgl_jual: string; total: number; penjualan_detail: { id_lot: string; qty: number; berat: number; harga: number; lot: { id_item: string } | null }[] };
type Stok = { id_lokasi: string; qty: number; berat: number; status_stok: string; lot: { id_item: string } | null };

function csv(name: string, head: string[], rows: (string | number)[][]) {
  const s = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + s], { type: "text/csv" }));
  a.download = name; a.click();
}

export default function LaporanPage() {
  const L = useLookups();
  const [dari, setDari] = useState(addDays(today(), -30));
  const [sampai, setSampai] = useState(today());
  const { data } = useData(async () => {
    const [jual, stok] = await Promise.all([
      q<Jual>(sb().from("penjualan").select("id_jual, id_lokasi, tgl_jual, total, penjualan_detail(id_lot, qty, berat, harga, lot(id_item))").gte("tgl_jual", dari).lte("tgl_jual", sampai + "T23:59:59")),
      q<Stok>(sb().from("stok").select("id_lokasi, qty, berat, status_stok, lot(id_item)").eq("status_stok", "Tersedia").gt("qty", 0)),
    ]);
    return { jual, stok };
  }, [dari, sampai]);

  const perLok = useMemo(() => {
    const m = new Map<string, { n: number; pcs: number; berat: number; total: number }>();
    (data?.jual ?? []).forEach((j) => {
      const r = m.get(j.id_lokasi) ?? { n: 0, pcs: 0, berat: 0, total: 0 };
      r.n++; r.total += Number(j.total);
      j.penjualan_detail.forEach((d) => { r.pcs += Number(d.qty); r.berat += Number(d.berat); });
      m.set(j.id_lokasi, r);
    });
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [data]);
  const perItem = useMemo(() => {
    const m = new Map<string, { pcs: number; total: number }>();
    (data?.jual ?? []).forEach((j) => j.penjualan_detail.forEach((d) => {
      const id = d.lot?.id_item ?? "?"; const r = m.get(id) ?? { pcs: 0, total: 0 };
      r.pcs += Number(d.qty); r.total += Number(d.harga); m.set(id, r);
    }));
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [data]);
  const stokLok = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    (data?.stok ?? []).filter((s) => L.item(s.lot?.id_item)?.kategori.startsWith("FG")).forEach((s) => {
      const mm = m.get(s.id_lokasi) ?? new Map<string, number>();
      mm.set(s.lot!.id_item, (mm.get(s.lot!.id_item) ?? 0) + Number(s.qty));
      m.set(s.id_lokasi, mm);
    });
    return m;
  }, [data, L]);
  const total = perLok.reduce((a, [, r]) => a + r.total, 0);
  const maxLok = Math.max(1, ...perLok.map(([, r]) => r.total));

  return (
    <>
      <PageHeader crumb="Sales & Distribution" title="Laporan Penjualan & Stok"
        desc="Rekap penjualan per lokasi dan per item untuk periode terpilih, serta posisi stok FG di setiap lokasi."
        actions={<Button onClick={() => csv(`penjualan-${dari}-${sampai}.csv`, ["No", "Tanggal", "Lokasi", "Total"], (data?.jual ?? []).map((j) => [j.id_jual, j.tgl_jual.slice(0, 10), L.lokName(j.id_lokasi), j.total]))}><Download className="size-3.5" /> Ekspor CSV</Button>} />
      <Card className="mb-5"><div className="flex flex-wrap gap-4">
        <Field label="Dari"><Input type="date" value={dari} onChange={(e) => setDari(e.target.value)} /></Field>
        <Field label="Sampai"><Input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} /></Field>
      </div></Card>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Omzet" value={fmtRp(total)} tone="green" />
        <Stat label="Transaksi" value={data?.jual.length ?? 0} />
        <Stat label="Pcs terjual" value={fmtNum(perLok.reduce((a, [, r]) => a + r.pcs, 0), 0)} />
        <Stat label="Berat terjual" value={fmtNum(perLok.reduce((a, [, r]) => a + r.berat, 0), 1) + " g"} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Penjualan per lokasi" pad={false}>
          {!perLok.length ? <Empty>Tidak ada penjualan pada periode ini.</Empty> : (
            <table className="tbl"><thead><tr><th>Lokasi</th><th className="!text-right">Trx</th><th className="!text-right">Pcs</th><th className="w-48">Omzet</th></tr></thead>
              <tbody>{perLok.map(([id, r]) => (
                <tr key={id}><td className="text-fg">{L.lokName(id)}</td><td className="num">{r.n}</td><td className="num">{fmtNum(r.pcs, 0)}</td>
                  <td><div className="flex items-center gap-2"><div className="h-1.5 rounded-full bg-emerald-400" style={{ width: `${(r.total / maxLok) * 60}%` }} /><span className="mono text-xs">{fmtRp(r.total)}</span></div></td></tr>
              ))}</tbody></table>
          )}
        </Card>
        <Card title="Item terlaris" pad={false}>
          {!perItem.length ? <Empty /> : (
            <table className="tbl"><thead><tr><th>Item</th><th className="!text-right">Pcs</th><th className="!text-right">Omzet</th></tr></thead>
              <tbody>{perItem.map(([id, r]) => <tr key={id}><td className="text-fg">{L.itemName(id)}</td><td className="num">{fmtNum(r.pcs, 0)}</td><td className="num">{fmtRp(r.total)}</td></tr>)}</tbody></table>
          )}
        </Card>
      </div>
      <h2 className="mb-3 mt-8 text-sm font-semibold">Stok produksi vs stok marketing</h2>
      <StokBanding />
      <Card title="Stok FG per lokasi (pcs)" pad={false} className="mt-5">
        {!stokLok.size ? <Empty /> : (
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Item</th>{[...stokLok.keys()].map((l) => <th key={l} className="!text-right">{L.lokName(l)}</th>)}</tr></thead>
            <tbody>{[...new Set([...stokLok.values()].flatMap((m) => [...m.keys()]))].map((it) => (
              <tr key={it}><td className="text-fg">{L.itemName(it)}</td>{[...stokLok.keys()].map((l) => <td key={l} className="num">{fmtNum(stokLok.get(l)?.get(it) ?? 0, 0)}</td>)}</tr>
            ))}</tbody></table></div>
        )}
      </Card>
    </>
  );
}
