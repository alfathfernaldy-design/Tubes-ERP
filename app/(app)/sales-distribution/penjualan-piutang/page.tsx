"use client";
import { useState } from "react";
import { Trash2, Receipt } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtDateTime, fmtNum, fmtRp, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { useMe } from "@/components/me";
import { ScanInput } from "@/components/scan";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Tabs, useData, useToast } from "@/components/ui";

type Stok = { id_lot: string; id_lokasi: string; qty: number; berat: number; lot: { id_item: string } | null };
type Jual = { id_jual: string; id_so: string | null; id_lokasi: string; tgl_jual: string; total: number; pelanggan: { nama: string } | null; penjualan_detail: { id_lot: string; qty: number; berat: number; harga: number }[] };
type Ar = { id_piutang: string; id_jual: string; id_lokasi: string; jumlah: number; jatuh_tempo: string; status_piutang: string; pelanggan: { nama: string } | null };
type Cart = { id_lot: string; id_item: string; qty: number; max: number; berat: number };

export default function PenjualanPage() {
  const me = useMe();
  const toast = useToast();
  const L = useLookups();
  const [tab, setTab] = useState<"kasir" | "jual" | "piutang">("kasir");
  const [lok, setLok] = useState(me.id_lokasi ?? "");
  const { data, reload } = useData(async () => {
    const [stok, jual, ar, plg, so] = await Promise.all([
      q<Stok>(sb().from("stok").select("id_lot, id_lokasi, qty, berat, lot(id_item)").eq("status_stok", "Tersedia").gt("qty", 0)),
      q<Jual>(sb().from("penjualan").select("*, pelanggan(nama), penjualan_detail(id_lot, qty, berat, harga)").order("tgl_jual", { ascending: false }).limit(200)),
      q<Ar>(sb().from("piutang").select("*, pelanggan(nama)").order("jatuh_tempo")),
      q<{ id_pelanggan: string; nama: string }>(sb().from("pelanggan").select("id_pelanggan, nama").order("nama")),
      q<{ id_so: string; id_pelanggan: string; id_lokasi: string }>(sb().from("sales_order").select("id_so, id_pelanggan, id_lokasi").eq("status_so", "Siap jual")),
    ]);
    return { stok, jual, ar, plg, so };
  });
  useRealtime(["stok", "penjualan"], reload);
  const [cart, setCart] = useState<Cart[]>([]);
  const [plg, setPlg] = useState("");
  const [so, setSo] = useState("");
  const [busy, setBusy] = useState(false);
  const [nota, setNota] = useState<Jual | null>(null);

  const lokOpts = L.lokasi.filter((l) => l.tipe !== "Gudang" && (me.peran === "Kepala" || l.id_lokasi === me.id_lokasi)).map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }));
  const scan = (code: string) => {
    if (!lok) return toast("Pilih lokasi penjualan", "err");
    const s = data?.stok.find((x) => x.id_lot === code && x.id_lokasi === lok);
    if (!s) return toast(`FG ${code} tidak tersedia di ${L.lokName(lok)}`, "err");
    if (!L.item(s.lot?.id_item)?.kategori.startsWith("FG")) return toast(`${code} bukan barang jadi`, "err");
    const ex = cart.find((c) => c.id_lot === code);
    if (ex) return setCart(cart.map((c) => c.id_lot === code ? { ...c, qty: Math.min(c.max, c.qty + 1) } : c));
    setCart([...cart, { id_lot: code, id_item: s.lot!.id_item, qty: 1, max: Number(s.qty), berat: Number(s.berat) }]);
  };
  const total = cart.reduce((a, c) => a + (L.item(c.id_item)?.harga_jual ?? 0) * c.qty, 0);
  const bayar = async () => {
    if (!plg) return toast("Pilih pelanggan", "err");
    setBusy(true);
    const { data: id, error } = await sb().rpc("rpc_jual", { p_id_lokasi: lok, p_id_pelanggan: plg, p_id_so: so || null, p_items: cart.map((c) => ({ id_lot: c.id_lot, qty: c.qty })) });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`Penjualan ${id} tercatat. Piutang jatuh tempo 30 hari dibuat untuk Finance.`);
    setCart([]); setSo("");
    await reload();
    const { data: j } = await sb().from("penjualan").select("*, pelanggan(nama), penjualan_detail(id_lot, qty, berat, harga)").eq("id_jual", id).single();
    setNota(j as Jual);
  };

  return (
    <>
      <PageHeader crumb="Sales & Distribution" title="Penjualan & Piutang"
        desc="Scan barcode FG untuk mencatat penjualan; stok lokasi berkurang otomatis dan piutang dibuat untuk Finance." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "kasir", label: "Kasir (scan)" }, { value: "jual", label: "Riwayat penjualan" }, { value: "piutang", label: "Piutang", count: data?.ar.filter((a) => a.status_piutang === "Belum lunas").length }]} /></div>
      {tab === "kasir" && (
        <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
          <Card title="Keranjang">
            <div className="mb-4 grid gap-3 sm:grid-cols-[220px_1fr]">
              <Select disabled={me.peran === "Staf"} value={lok} onChange={(e) => { setLok(e.target.value); setCart([]); }} options={lokOpts} placeholder="Lokasi…" />
              <ScanInput onScan={scan} autoFocus placeholder="Scan barcode FG…" />
            </div>
            {!cart.length ? <p className="py-8 text-center text-sm text-faint">Scan barcode FG untuk menambah ke keranjang.</p> : (
              <table className="tbl"><thead><tr><th>Barcode</th><th>Item</th><th>Qty</th><th className="!text-right">Harga</th><th /></tr></thead>
                <tbody>{cart.map((c, i) => (
                  <tr key={c.id_lot}><td className="mono text-fg">{c.id_lot}</td><td>{L.itemName(c.id_item)}</td>
                    <td><Input type="number" min={1} max={c.max} className="!w-20" value={c.qty} onChange={(e) => setCart(cart.map((x, j) => j === i ? { ...x, qty: Math.max(1, Math.min(c.max, Number(e.target.value))) } : x))} /></td>
                    <td className="num">{fmtRp((L.item(c.id_item)?.harga_jual ?? 0) * c.qty)}</td>
                    <td className="text-right"><button className="p-1 text-faint hover:text-rose-300" aria-label="Hapus" onClick={() => setCart(cart.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button></td></tr>
                ))}</tbody></table>
            )}
          </Card>
          <Card title="Pembayaran" className="lg:sticky lg:top-6 lg:self-start">
            <div className="space-y-4">
              <Field label="Sales order (opsional)"><Select placeholder="Penjualan langsung" value={so} onChange={(e) => { setSo(e.target.value); const s = data?.so.find((x) => x.id_so === e.target.value); if (s) setPlg(s.id_pelanggan); }} options={(data?.so ?? []).filter((s) => !lok || s.id_lokasi === lok).map((s) => ({ value: s.id_so, label: s.id_so }))} /></Field>
              <Field label="Pelanggan"><Select placeholder="Pilih…" value={plg} onChange={(e) => setPlg(e.target.value)} options={(data?.plg ?? []).map((p) => ({ value: p.id_pelanggan, label: p.nama }))} /></Field>
              <div className="flex items-baseline justify-between border-t border-white/[0.06] pt-4"><span className="text-sm text-muted">Total</span><span className="mono font-display text-2xl font-semibold text-accent">{fmtRp(total)}</span></div>
              <Button variant="primary" className="w-full" disabled={!cart.length} loading={busy} onClick={bayar}><Receipt className="size-4" /> Catat penjualan</Button>
            </div>
          </Card>
        </div>
      )}
      {tab === "jual" && (
        <Card pad={false}>
          <DataTable rows={data?.jual ?? null} rowKey={(r) => r.id_jual} onRowClick={setNota} searchKeys={["id_jual", "pelanggan.nama", "id_so"]}
            cols={[
              { key: "id_jual", label: "No.", render: (r) => <span className="mono text-fg">{r.id_jual}</span> },
              { key: "tgl_jual", label: "Waktu", render: (r) => fmtDateTime(r.tgl_jual) },
              { key: "pelanggan", label: "Pelanggan", render: (r) => r.pelanggan?.nama },
              { key: "lokasi", label: "Lokasi", render: (r) => <span className="text-muted">{L.lokName(r.id_lokasi)}</span> },
              { key: "id_so", label: "SO", render: (r) => <span className="mono text-muted">{r.id_so ?? "—"}</span> },
              { key: "pcs", label: "Pcs", num: true, render: (r) => fmtNum(r.penjualan_detail.reduce((a, d) => a + Number(d.qty), 0)) },
              { key: "total", label: "Total", num: true, render: (r) => fmtRp(r.total) },
            ]} />
        </Card>
      )}
      {tab === "piutang" && (
        <Card pad={false}>
          <DataTable rows={data?.ar.map((a) => ({ ...a, _st: a.status_piutang === "Lunas" ? "Lunas" : a.jatuh_tempo < today() ? "Terlambat" : "Belum lunas" })) ?? null} rowKey={(r) => r.id_piutang}
            statusKey="_st" statusOptions={["Belum lunas", "Terlambat", "Lunas"].map((v) => ({ value: v, label: v }))}
            cols={[
              { key: "id_piutang", label: "Piutang", render: (r) => <span className="mono text-fg">{r.id_piutang}</span> },
              { key: "id_jual", label: "Penjualan", render: (r) => <span className="mono text-muted">{r.id_jual}</span> },
              { key: "pelanggan", label: "Pelanggan", render: (r) => r.pelanggan?.nama },
              { key: "lokasi", label: "Lokasi", render: (r) => L.lokName(r.id_lokasi) },
              { key: "jumlah", label: "Jumlah", num: true, render: (r) => fmtRp(r.jumlah) },
              { key: "jatuh_tempo", label: "Jatuh tempo", render: (r) => fmtDate(r.jatuh_tempo) },
              { key: "_st", label: "Status", render: (r) => <Badge>{r._st}</Badge> },
            ]} />
          <p className="px-5 py-3 text-[11px] text-faint">Pelunasan dicatat oleh Finance (di luar cakupan 4 modul ini).</p>
        </Card>
      )}
      <Modal open={!!nota} onClose={() => setNota(null)} title={`Nota ${nota?.id_jual ?? ""}`}
        footer={<><Button variant="ghost" onClick={() => setNota(null)}>Tutup</Button><Button variant="primary" onClick={() => window.print()}>Cetak</Button></>}>
        {nota && <div className="rounded-lg bg-white p-5 text-[13px] text-black">
          <p className="font-bold">PT Megah Abadi</p><p className="text-xs text-zinc-600">{L.lokName(nota.id_lokasi)} · {fmtDateTime(nota.tgl_jual)}</p>
          <p className="mt-2 text-xs">No. {nota.id_jual} · {nota.pelanggan?.nama}</p>
          <table className="mt-3 w-full text-xs"><tbody>{nota.penjualan_detail.map((d) => <tr key={d.id_lot} className="border-b border-zinc-200"><td className="py-1">{d.id_lot}<br /><span className="text-zinc-500">{fmtNum(d.qty)} pcs · {fmtNum(d.berat, 3)} g</span></td><td className="text-right">{fmtRp(d.harga)}</td></tr>)}</tbody></table>
          <p className="mt-3 text-right font-semibold">Total {fmtRp(nota.total)}</p>
        </div>}
      </Modal>
    </>
  );
}
