"use client";
import { useMemo, useState } from "react";
import { sb } from "@/lib/supabase/client";
import { fmtNum, fmtRp } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { DataTable } from "@/components/table";
import { Badge, Card, PageHeader, ReadOnlyNote, Select, Stat, Tabs, useData } from "@/components/ui";

type Stok = { id_stok: number; id_lot: string; id_lokasi: string; qty: number; berat: number; status_stok: string; lot: { id_item: string; id_spk: string | null } | null };

export default function KetersediaanPage() {
  const L = useLookups();
  const [view, setView] = useState<"item" | "lot">("item");
  const [lok, setLok] = useState("");
  const { data, loading, reload } = useData(() => q<Stok>(sb().from("stok").select("id_stok, id_lot, id_lokasi, qty, berat, status_stok, lot!inner(id_item, id_spk)").gt("qty", 0)));
  useRealtime(["stok"], reload);

  const rows = useMemo(() => (data ?? []).filter((s) => L.item(s.lot?.id_item)?.kategori.startsWith("FG") && (!lok || s.id_lokasi === lok)), [data, lok, L]);
  const perItem = useMemo(() => {
    const m = new Map<string, { id_item: string; gudang: number; lokasi: number; jalan: number; berat: number }>();
    rows.forEach((s) => {
      const id = s.lot!.id_item;
      const r = m.get(id) ?? { id_item: id, gudang: 0, lokasi: 0, jalan: 0, berat: 0 };
      const tipe = L.lokasi.find((l) => l.id_lokasi === s.id_lokasi)?.tipe;
      if (s.status_stok === "Dalam perjalanan") r.jalan += Number(s.qty);
      else if (s.status_stok === "Tersedia" && tipe === "Gudang") r.gudang += Number(s.qty);
      else if (s.status_stok === "Tersedia") r.lokasi += Number(s.qty);
      r.berat += Number(s.berat);
      m.set(id, r);
    });
    return [...m.values()];
  }, [rows, L]);

  return (
    <>
      <PageHeader crumb="Sales & Distribution" title="Ketersediaan FG"
        desc="Stok barang jadi per item dan per lokasi (gudang, toko, cabang, event) secara realtime dari Inventory." />
      <ReadOnlyNote>Data stok milik Inventory — hanya baca.</ReadOnlyNote>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Jenis FG tersedia" value={perItem.length} />
        <Stat label="Pcs di gudang" value={fmtNum(perItem.reduce((a, r) => a + r.gudang, 0), 0)} />
        <Stat label="Pcs di lokasi jual" value={fmtNum(perItem.reduce((a, r) => a + r.lokasi, 0), 0)} tone="green" />
        <Stat label="Dalam perjalanan" value={fmtNum(perItem.reduce((a, r) => a + r.jalan, 0), 0)} tone="amber" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={view} onChange={setView} items={[{ value: "item", label: "Per item" }, { value: "lot", label: "Per lot & lokasi" }]} />
        <Select className="!h-9 !w-auto" placeholder="Semua lokasi" value={lok} onChange={(e) => setLok(e.target.value)} options={L.lokasi.map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }))} />
      </div>
      <Card pad={false}>
        {view === "item" ? (
          <DataTable rows={perItem as unknown as Record<string, unknown>[]} loading={loading} rowKey={(r) => String(r.id_item)}
            cols={[
              { key: "id_item", label: "Item", render: (r) => <div><p className="text-fg">{L.itemName(String(r.id_item))}</p><p className="mono text-[11px] text-faint">{String(r.id_item)}</p></div> },
              { key: "harga", label: "Harga jual", num: true, render: (r) => fmtRp(L.item(String(r.id_item))?.harga_jual) },
              { key: "gudang", label: "Gudang", num: true },
              { key: "lokasi", label: "Lokasi jual", num: true },
              { key: "jalan", label: "Perjalanan", num: true },
              { key: "berat", label: "Total berat (g)", num: true, render: (r) => fmtNum(r.berat as number) },
            ]} />
        ) : (
          <DataTable rows={rows} loading={loading} rowKey={(r) => String(r.id_stok)} statusKey="status_stok" statusOptions={["Tersedia", "Dalam perjalanan"].map((v) => ({ value: v, label: v }))}
            cols={[
              { key: "id_lot", label: "Barcode", render: (r) => <span className="mono text-fg">{r.id_lot}</span> },
              { key: "item", label: "Item", render: (r) => L.itemName(r.lot?.id_item) },
              { key: "lokasi", label: "Lokasi", render: (r) => L.lokName(r.id_lokasi) },
              { key: "qty", label: "Qty", num: true, render: (r) => fmtNum(r.qty) },
              { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat, 3) },
              { key: "status_stok", label: "Status", render: (r) => <Badge>{r.status_stok}</Badge> },
            ]} />
        )}
      </Card>
    </>
  );
}
