"use client";
import Link from "next/link";
import { useState } from "react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, PageHeader, ReadOnlyNote, useData, useToast } from "@/components/ui";

type So = { id_so: string; id_lokasi: string; tgl_so: string; tgl_janji: string | null; status_so: string; desain_baru: boolean; catatan: string | null;
  pelanggan: { nama: string } | null; so_detail: { id_so_detail: number; id_item: string | null; deskripsi: string | null; qty: number; berat: number }[] };
const STATUS = ["Permintaan produksi", "Dijadwalkan", "Dalam produksi", "FG siap"];

export default function PermintaanPage() {
  const toast = useToast();
  const L = useLookups();
  const { data, loading, reload } = useData(() => q<So>(sb().from("sales_order").select("id_so, id_lokasi, tgl_so, tgl_janji, status_so, desain_baru, catatan, pelanggan(nama), so_detail(*)")
    .eq("status_persetujuan", "Disetujui").in("status_so", STATUS).order("tgl_so")));
  useRealtime(["sales_order"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.find((s) => s.id_so === sel);

  const setDesain = async (s: So, v: boolean) => {
    const { error } = await sb().rpc("rpc_set_desain_baru", { p_id_so: s.id_so, p_baru: v });
    if (error) return toast(errMsg(error), "err");
    toast(`${s.id_so} ditandai ${v ? "desain baru (perlu sampel & BOM)" : "desain existing"}`); reload();
  };

  return (
    <>
      <PageHeader crumb="Production" title="Permintaan Produksi"
        desc="Sales order dari Sales & Distribution yang FG-nya tidak tersedia. Tentukan desain baru (sampel & BOM) atau existing, lalu jalankan MRP." />
      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card pad={false}>
          <div className="px-4 pt-3"><ReadOnlyNote>Data SO milik Sales & Distribution — hanya baca.</ReadOnlyNote></div>
          <DataTable rows={data} loading={loading} rowKey={(r) => r.id_so} selected={sel} onRowClick={(r) => setSel(r.id_so)} statusKey="status_so" statusOptions={STATUS.map((v) => ({ value: v, label: v }))}
            cols={[
              { key: "id_so", label: "SO", render: (r) => <span className="mono text-fg">{r.id_so}</span> },
              { key: "pelanggan", label: "Pelanggan", render: (r) => r.pelanggan?.nama },
              { key: "lokasi", label: "Lokasi", render: (r) => <span className="text-muted">{L.lokName(r.id_lokasi)}</span> },
              { key: "item", label: "Item", render: (r) => <span className="text-muted">{r.so_detail.map((d) => d.id_item ? L.itemName(d.id_item) : `✦ ${d.deskripsi}`).join(", ")}</span> },
              { key: "tgl_so", label: "Tgl SO", render: (r) => fmtDate(r.tgl_so) },
              { key: "tgl_janji", label: "Janji", render: (r) => fmtDate(r.tgl_janji) },
              { key: "desain_baru", label: "Desain", render: (r) => <Badge tone={r.desain_baru ? "violet" : "gray"}>{r.desain_baru ? "Baru" : "Existing"}</Badge> },
              { key: "status_so", label: "Status", render: (r) => <Badge>{r.status_so}</Badge> },
            ]} />
        </Card>
        <Card title={cur ? `${cur.id_so} · ${cur.pelanggan?.nama}` : "Detail permintaan"} className="xl:sticky xl:top-6 xl:self-start">
          {!cur ? <p className="text-sm text-faint">Pilih SO.</p> : (
            <div className="space-y-4">
              <table className="tbl"><thead><tr><th>Item</th><th className="!text-right">Qty</th><th className="!text-right">Berat</th></tr></thead>
                <tbody>{cur.so_detail.map((d) => (
                  <tr key={d.id_so_detail}><td className="text-fg">{d.id_item ? L.itemName(d.id_item) : <span className="text-violet-300">Desain baru: {d.deskripsi}</span>}</td><td className="num">{fmtNum(d.qty)}</td><td className="num">{fmtNum(d.berat)} g</td></tr>
                ))}</tbody></table>
              {cur.catatan && <p className="text-xs text-muted">Catatan: {cur.catatan}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={cur.desain_baru ? "primary" : "secondary"} onClick={() => setDesain(cur, true)}>Desain baru</Button>
                <Button size="sm" variant={!cur.desain_baru ? "primary" : "secondary"} onClick={() => setDesain(cur, false)}>Desain existing</Button>
              </div>
              <div className="grid gap-2">
                {(cur.desain_baru || cur.so_detail.some((d) => !d.id_item)) && <Link href={`/production/sampel-bom?so=${cur.id_so}`}><Button className="w-full">Buat sampel & BOM →</Button></Link>}
                <Link href={`/production/mrp-ascp-timeline?so=${cur.id_so}`}><Button variant="primary" className="w-full">Jalankan MRP/ASCP →</Button></Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
