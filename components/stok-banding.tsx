"use client";
import { useMemo } from "react";
import { Download } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { Badge, Button, Card, Empty, Stat, cn, useData } from "./ui";

/**
 * Wishlist OM5: "Integrasi report onhand stock produksi dibandingkan dengan reporting stock marketing".
 * Membandingkan stok FG di lokasi produksi/gudang dengan stok di lokasi jual (Toko Pusat, Cabang, Event),
 * plus yang sedang dalam perjalanan dan yang masih diproduksi (SPK berjalan).
 */
type Stok = { id_lokasi: string; qty: number; berat: number; status_stok: string; lot: { id_item: string } | null };
type Spk = { id_spk: string; qty_rencana: number; status_spk: string };
type Row = { id_item: string; g_q: number; g_b: number; t_q: number; t_b: number; j_q: number; j_b: number; k_q: number };

const SPK_JALAN = ["Dirilis", "Bahan keluar", "Dalam produksi", "QC"];

function exportCsv(name: string, head: string[], rows: (string | number)[][]) {
  const s = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + s], { type: "text/csv" }));
  a.download = name; a.click();
}

export function StokBanding({ className }: { className?: string }) {
  const L = useLookups();
  const { data, reload } = useData(async () => {
    const [stok, spk] = await Promise.all([
      q<Stok>(sb().from("stok").select("id_lokasi, qty, berat, status_stok, lot(id_item)").or("qty.gt.0,berat.gt.0")),
      q<Spk>(sb().from("spk").select("id_spk, qty_rencana, status_spk").in("status_spk", SPK_JALAN)),
    ]);
    return { stok, spk };
  });
  useRealtime(["stok"], reload);

  const { rows, tot } = useMemo(() => {
    const m = new Map<string, Row>();
    (data?.stok ?? []).forEach((s) => {
      const id = s.lot?.id_item;
      const it = L.item(id);
      if (!id || !it || !it.kategori.startsWith("FG")) return;
      const tipe = L.lokasi.find((l) => l.id_lokasi === s.id_lokasi)?.tipe ?? "Gudang";
      const r = m.get(id) ?? { id_item: id, g_q: 0, g_b: 0, t_q: 0, t_b: 0, j_q: 0, j_b: 0, k_q: 0 };
      const qn = Number(s.qty), bn = Number(s.berat);
      if (s.status_stok === "Dalam perjalanan") { r.j_q += qn; r.j_b += bn; }
      else if (s.status_stok === "Karantina QC") { r.k_q += qn; }
      else if (s.status_stok === "Tersedia") {
        if (tipe === "Gudang") { r.g_q += qn; r.g_b += bn; } else { r.t_q += qn; r.t_b += bn; }
      }
      m.set(id, r);
    });
    const rows = [...m.values()].filter((r) => r.g_q + r.t_q + r.j_q + r.k_q > 0).sort((a, b) => (b.g_q + b.t_q) - (a.g_q + a.t_q));
    const sum = (f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
    return {
      rows,
      tot: { g_q: sum((r) => r.g_q), g_b: sum((r) => r.g_b), t_q: sum((r) => r.t_q), t_b: sum((r) => r.t_b), j_q: sum((r) => r.j_q), k_q: sum((r) => r.k_q) },
    };
  }, [data, L]);
  const wip = (data?.spk ?? []).reduce((a, s) => a + Number(s.qty_rencana), 0);
  const totalQ = tot.g_q + tot.t_q + tot.j_q;

  const status = (r: Row) => {
    if (r.t_q === 0 && r.g_q > 0) return <Badge tone="amber">Belum ada di toko</Badge>;
    if (r.g_q === 0 && r.t_q > 0) return <Badge tone="gray">Gudang kosong</Badge>;
    if (r.t_q > 0 && r.g_q > 0) return <Badge tone="green">Seimbang</Badge>;
    return <Badge tone="blue">Dalam perjalanan</Badge>;
  };

  return (
    <div className={className}>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Stok produksi / gudang" value={`${fmtNum(tot.g_q, 0)} pcs`} sub={`${fmtNum(tot.g_b, 1)} g siap kirim`} />
        <Stat label="Stok marketing (lokasi jual)" value={`${fmtNum(tot.t_q, 0)} pcs`} sub={`${fmtNum(tot.t_b, 1)} g di toko/cabang/event`} tone="green" />
        <Stat label="Dalam perjalanan" value={`${fmtNum(tot.j_q, 0)} pcs`} sub={tot.k_q ? `${fmtNum(tot.k_q, 0)} pcs masih karantina QC` : "transfer belum diterima"} tone="amber" />
        <Stat label="Sedang diproduksi" value={`${fmtNum(wip, 0)} pcs`} sub={`${data?.spk.length ?? 0} SPK berjalan`} />
      </div>
      <Card title="Stok produksi vs stok marketing per item (FG)" pad={false}
        actions={<Button onClick={() => exportCsv("stok-produksi-vs-marketing.csv",
          ["Kode", "Item", "Gudang pcs", "Gudang gram", "Lokasi jual pcs", "Lokasi jual gram", "Dalam perjalanan pcs", "% di lokasi jual"],
          rows.map((r) => [r.id_item, L.itemName(r.id_item), r.g_q, r.g_b, r.t_q, r.t_b, r.j_q, r.g_q + r.t_q + r.j_q ? Math.round((r.t_q / (r.g_q + r.t_q + r.j_q)) * 100) : 0]))}>
          <Download className="size-3.5" /> CSV</Button>}>
        {totalQ > 0 && (
          <div className="border-b border-white/[0.06] px-5 py-3">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]" aria-label="Komposisi stok">
              <div className="bg-sky-400/80" style={{ width: `${(tot.g_q / totalQ) * 100}%` }} title="Gudang" />
              <div className="bg-amber-300/80" style={{ width: `${(tot.j_q / totalQ) * 100}%` }} title="Dalam perjalanan" />
              <div className="bg-emerald-400/80" style={{ width: `${(tot.t_q / totalQ) * 100}%` }} title="Lokasi jual" />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
              <span><i className="mr-1 inline-block size-2 rounded-full bg-sky-400" />Gudang {Math.round((tot.g_q / totalQ) * 100)}%</span>
              <span><i className="mr-1 inline-block size-2 rounded-full bg-amber-300" />Perjalanan {Math.round((tot.j_q / totalQ) * 100)}%</span>
              <span><i className="mr-1 inline-block size-2 rounded-full bg-emerald-400" />Lokasi jual {Math.round((tot.t_q / totalQ) * 100)}%</span>
            </div>
          </div>
        )}
        {!rows.length ? <Empty>Belum ada stok FG.</Empty> : (
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr>
              <th>Item</th>
              <th className="!text-right">Gudang</th>
              <th className="!text-right">Perjalanan</th>
              <th className="!text-right">Lokasi jual</th>
              <th className="w-40">Sebaran</th>
              <th>Status</th>
            </tr></thead>
            <tbody>{rows.map((r) => {
              const t = r.g_q + r.t_q + r.j_q || 1;
              return (
                <tr key={r.id_item}>
                  <td className="text-fg"><span className="block">{L.itemName(r.id_item)}</span><span className="mono text-[11px] text-faint">{r.id_item}</span></td>
                  <td className="num">{fmtNum(r.g_q, 0)}<span className="block text-[11px] text-faint">{fmtNum(r.g_b, 1)} g</span></td>
                  <td className="num">{fmtNum(r.j_q, 0)}</td>
                  <td className="num">{fmtNum(r.t_q, 0)}<span className="block text-[11px] text-faint">{fmtNum(r.t_b, 1)} g</span></td>
                  <td><div className="flex h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="bg-sky-400/80" style={{ width: `${(r.g_q / t) * 100}%` }} />
                    <div className="bg-amber-300/80" style={{ width: `${(r.j_q / t) * 100}%` }} />
                    <div className={cn("bg-emerald-400/80")} style={{ width: `${(r.t_q / t) * 100}%` }} />
                  </div></td>
                  <td>{status(r)}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}
