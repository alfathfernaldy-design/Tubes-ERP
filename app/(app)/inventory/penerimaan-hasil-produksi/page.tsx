"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDateTime, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { LabelSheet, ScanInput } from "@/components/scan";
import { Badge, Button, Card, Empty, Field, Input, PageHeader, Select, useData, useToast } from "@/components/ui";

type Lot = { id_lot: string; id_item: string; id_spk: string; tgl_dibuat: string; diterima_gudang: boolean };
type Hasil = { id_spk: string; qty_fg: number; berat_fg: number; berat_sisa_bahan: number; kadar: number | null; susut_persen: number | null; hasil_qc: string };

export default function PenerimaanHasilPage() {
  const toast = useToast();
  const L = useLookups();
  const { data, reload } = useData(async () => {
    const c = sb();
    const [lots, hasil, done] = await Promise.all([
      q<Lot>(c.from("lot").select("*").eq("sumber", "Hasil SPK").eq("diterima_gudang", false).order("tgl_dibuat")),
      q<Hasil>(c.from("hasil_spk").select("id_spk, qty_fg, berat_fg, berat_sisa_bahan, kadar, susut_persen, hasil_qc").eq("diserahkan", true)),
      q<Lot>(c.from("lot").select("*").eq("sumber", "Hasil SPK").eq("diterima_gudang", true).order("tgl_dibuat", { ascending: false }).limit(15)),
    ]);
    return { lots, hasil, done };
  });
  useRealtime(["lot"], reload);
  const [cur, setCur] = useState<Lot | null>(null);
  const [rak, setRak] = useState("");
  const [qty, setQty] = useState("");
  const [berat, setBerat] = useState("");
  const [busy, setBusy] = useState(false);
  const [labels, setLabels] = useState<{ code: string; title: string; sub?: string }[]>([]);

  const pick = (l: Lot) => {
    const h = data?.hasil.find((x) => x.id_spk === l.id_spk);
    const sisa = l.id_lot.endsWith("-SB");
    setCur(l);
    setQty(sisa ? "0" : String(h?.qty_fg ?? 0));
    setBerat(String(sisa ? h?.berat_sisa_bahan ?? 0 : h?.berat_fg ?? 0));
  };
  const scan = (code: string) => {
    const l = data?.lots.find((x) => x.id_lot === code);
    if (!l) return toast(`Barcode ${code} bukan FG/sisa bahan yang menunggu diterima`, "err");
    pick(l);
  };
  const submit = async () => {
    if (!cur || !rak) return toast("Pilih atau scan rak penyimpanan", "err");
    setBusy(true);
    const { error } = await sb().rpc("rpc_terima_hasil", { p_id_lot: cur.id_lot, p_id_rak: rak, p_qty: Number(qty) || 0, p_berat: Number(berat) || 0 });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`${cur.id_lot} diterima di rak ${L.rakName(rak)}. Stok gudang bertambah.`);
    setLabels([{ code: cur.id_lot, title: L.itemName(cur.id_item), sub: `${fmtNum(Number(qty))} pcs · ${fmtNum(Number(berat))} g · ${cur.id_spk}` }]);
    setCur(null); setRak("");
    reload();
  };

  const h = cur && data?.hasil.find((x) => x.id_spk === cur.id_spk);

  return (
    <>
      <PageHeader crumb="Inventory" title="Penerimaan Hasil Produksi"
        desc="Terima FG (barcode = nomor SPK) dan sisa bahan (nomor SPK + -SB) yang diserahkan Production setelah lolos QC, lalu simpan ke rak." />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <Card pad={false} title="Menunggu diterima gudang">
          {!data?.lots.length ? <Empty>Tidak ada hasil produksi yang menunggu.</Empty> : (
            <table className="tbl">
              <thead><tr><th>Barcode lot</th><th>Item</th><th>Jenis</th><th className="!text-right">Qty</th><th className="!text-right">Berat (g)</th><th>Diserahkan</th></tr></thead>
              <tbody>
                {data.lots.map((l) => {
                  const hh = data.hasil.find((x) => x.id_spk === l.id_spk);
                  const sisa = l.id_lot.endsWith("-SB");
                  return (
                    <tr key={l.id_lot} className="cursor-pointer" onClick={() => pick(l)}>
                      <td className="mono text-fg">{l.id_lot}</td>
                      <td>{L.itemName(l.id_item)}</td>
                      <td><Badge tone={sisa ? "blue" : "violet"}>{sisa ? "Sisa bahan" : "FG"}</Badge></td>
                      <td className="num">{sisa ? "—" : fmtNum(hh?.qty_fg)}</td>
                      <td className="num">{fmtNum(sisa ? hh?.berat_sisa_bahan : hh?.berat_fg)}</td>
                      <td className="text-muted">{fmtDateTime(l.tgl_dibuat)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Terima ke gudang">
          <div className="space-y-4">
            <ScanInput label="Barcode FG / sisa bahan" onScan={scan} autoFocus />
            {cur && (
              <div className="space-y-4 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.04] p-4">
                <div>
                  <p className="mono text-accent">{cur.id_lot}</p>
                  <p className="text-sm text-fg">{L.itemName(cur.id_item)}</p>
                  {h && <p className="mt-1 text-xs text-faint">QC {h.hasil_qc}{h.kadar ? ` · kadar ${h.kadar}%` : ""} · susut {fmtNum(h.susut_persen)}%</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Qty"><Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
                  <Field label="Berat timbang (g)"><Input type="number" step="0.001" value={berat} onChange={(e) => setBerat(e.target.value)} /></Field>
                </div>
                <Field label="Rak">
                  <Select placeholder="Pilih rak…" value={rak} onChange={(e) => setRak(e.target.value)} options={L.rak.map((r) => ({ value: r.id_rak, label: `${r.kode_rak} · ${L.lokName(r.id_lokasi)}` }))} />
                </Field>
                <ScanInput placeholder="…atau scan barcode rak" onScan={(c) => {
                  const r = L.rak.find((x) => x.id_rak === c || x.kode_rak === c);
                  if (!r) return toast(`Rak ${c} tidak dikenal`, "err");
                  setRak(r.id_rak);
                }} />
                <Button variant="primary" className="w-full" loading={busy} onClick={submit}>Terima & simpan</Button>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card pad={false} title="Riwayat diterima" className="mt-5">
        {!data?.done.length ? <Empty /> : (
          <table className="tbl">
            <thead><tr><th>Lot</th><th>Item</th><th>SPK</th><th /></tr></thead>
            <tbody>{data.done.map((l) => (
              <tr key={l.id_lot}><td className="mono text-fg">{l.id_lot}</td><td>{L.itemName(l.id_item)}</td><td className="mono text-muted">{l.id_spk}</td>
                <td className="text-right"><Button size="sm" variant="ghost" onClick={() => setLabels([{ code: l.id_lot, title: L.itemName(l.id_item), sub: l.id_spk }])}>Cetak label</Button></td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
      <LabelSheet open={labels.length > 0} onClose={() => setLabels([])} labels={labels} />
    </>
  );
}
