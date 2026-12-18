"use client";
import { useState } from "react";
import { ClipboardList, Factory, FlaskConical, Package, Truck, Store, Gem } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtDateTime, fmtNum, fmtRp } from "@/lib/format";
import { ScanInput } from "@/components/scan";
import { Badge, Card, PageHeader, useToast } from "@/components/ui";

type Trace = {
  lot: { id_lot: string; sumber: string; tgl_dibuat: string; status_qc: string; item: { nama_item: string; kategori: string; family: string | null; kelompok: string | null } | null };
  so: { id_so: string; tgl_so: string; tgl_janji: string | null; status_so: string; pelanggan: string; lokasi: string } | null;
  spk: { id_spk: string; id_bom: string; qty_rencana: number; tgl_mulai: string; tgl_selesai_rencana: string; status_spk: string; toleransi: number } | null;
  hasil: { id_hasil: string; hasil_qc: string; kadar: number | null; qty_fg: number; berat_fg: number; berat_keluar: number; susut: number; susut_persen: number; melebihi_toleransi: boolean; tgl: string } | null;
  bahan: { id_lot: string; item: string; qty: number; berat: number; tgl: string; sumber: string; id_po: string | null; id_gr: string | null; tgl_terima: string | null; vendor: string | null; catatan_qc: string | null }[];
  mutasi: { jenis: string; ref: string | null; tgl: string; asal: string | null; tujuan: string | null; qty: number; berat: number }[];
  jual: { id_jual: string; tgl: string; pelanggan: string; lokasi: string; qty: number; harga: number }[];
  stok: { lokasi: string; status: string; qty: number; berat: number }[];
};

function Step({ icon: I, title, children }: { icon: typeof Gem; title: string; children: React.ReactNode }) {
  return (
    <li className="relative pl-10">
      <span className="absolute left-0 top-0 grid size-7 place-items-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-emerald-300"><I className="size-3.5" /></span>
      <p className="text-[13px] font-medium text-fg">{title}</p>
      <div className="mt-1.5 text-xs text-muted">{children}</div>
    </li>
  );
}

export default function PenelusuranPage() {
  const toast = useToast();
  const [t, setT] = useState<Trace | null>(null);
  const cari = async (code: string) => {
    const { data, error } = await sb().rpc("rpc_telusur_fg", { p_id_lot: code });
    if (error) { setT(null); return toast(errMsg(error), "err"); }
    setT(data as Trace);
  };

  return (
    <>
      <PageHeader crumb="Sales & Distribution" title="Penelusuran FG"
        desc="Scan barcode FG untuk menelusuri asal-usulnya: pesanan, SPK, bahan baku beserta lot, PO & vendor, hasil QC & susut, perpindahan lokasi, hingga penjualan." />
      <Card className="mb-5"><ScanInput onScan={cari} autoFocus placeholder="Scan / ketik barcode FG, mis. SPK-0001" /></Card>
      {t && (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <Card title={`${t.lot.id_lot} · ${t.lot.item?.nama_item ?? ""}`}>
            <ol className="space-y-6 border-l border-white/10 pl-0 [&>li]:-ml-3.5">
              <Step icon={Gem} title="Barang jadi">
                <p>{t.lot.item?.kategori} · {t.lot.item?.family} / {t.lot.item?.kelompok} · sumber {t.lot.sumber} · dibuat {fmtDateTime(t.lot.tgl_dibuat)}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">{t.stok.map((s, i) => <Badge key={i} tone="green">{s.lokasi}: {fmtNum(s.qty)} pcs ({s.status})</Badge>)}{!t.stok.length && <Badge>Stok habis</Badge>}</div>
              </Step>
              {t.so && <Step icon={ClipboardList} title={`Pesanan ${t.so.id_so}`}>
                <p>{t.so.pelanggan} · {t.so.lokasi} · SO {fmtDate(t.so.tgl_so)} · janji {fmtDate(t.so.tgl_janji)}</p><Badge>{t.so.status_so}</Badge>
              </Step>}
              {t.spk && <Step icon={Factory} title={`SPK ${t.spk.id_spk}`}>
                <p>BOM {t.spk.id_bom} · {fmtNum(t.spk.qty_rencana)} pcs · {fmtDate(t.spk.tgl_mulai)} → {fmtDate(t.spk.tgl_selesai_rencana)}</p><Badge>{t.spk.status_spk}</Badge>
              </Step>}
              {t.hasil && <Step icon={FlaskConical} title={`QC ${t.hasil.id_hasil}: ${t.hasil.hasil_qc}`}>
                <p>Kadar {t.hasil.kadar ?? "—"}% · FG {fmtNum(t.hasil.qty_fg)} pcs / {fmtNum(t.hasil.berat_fg, 3)} g · bahan keluar {fmtNum(t.hasil.berat_keluar, 3)} g</p>
                <p className={t.hasil.melebihi_toleransi ? "text-rose-300" : "text-emerald-300"}>Susut {fmtNum(t.hasil.susut, 3)} g ({fmtNum(t.hasil.susut_persen, 2)}%) · toleransi {fmtNum(t.spk?.toleransi)}%</p>
              </Step>}
              {t.mutasi.map((m, i) => (
                <Step key={i} icon={m.jenis === "Jual" ? Store : m.jenis.startsWith("Transfer") ? Truck : Package} title={`${m.jenis}${m.ref ? " · " + m.ref : ""}`}>
                  <p>{fmtDateTime(m.tgl)} · {m.asal ?? "—"} → {m.tujuan ?? "—"} · {fmtNum(m.qty)} pcs / {fmtNum(m.berat, 3)} g</p>
                </Step>
              ))}
              {t.jual.map((j) => (
                <Step key={j.id_jual} icon={Store} title={`Terjual ${j.id_jual}`}><p>{j.pelanggan} · {j.lokasi} · {fmtDateTime(j.tgl)} · {fmtNum(j.qty)} pcs · {fmtRp(j.harga)}</p></Step>
              ))}
            </ol>
          </Card>
          <Card title="Bahan baku yang dipakai" pad={false}>
            {!t.bahan.length ? <p className="p-5 text-sm text-faint">Tidak ada data bahan (lot bukan hasil SPK).</p> : (
              <table className="tbl"><thead><tr><th>Lot bahan</th><th>Item</th><th className="!text-right">Berat</th><th>Asal</th></tr></thead>
                <tbody>{t.bahan.map((b, i) => (
                  <tr key={i}><td className="mono text-fg">{b.id_lot}</td><td>{b.item}</td><td className="num">{fmtNum(b.berat, 3)}</td>
                    <td className="text-xs">{b.id_po ? <><p className="text-fg">{b.vendor}</p><p className="text-faint">{b.id_po} · {b.id_gr} · {fmtDate(b.tgl_terima)}</p></> : <span className="text-faint">{b.sumber}</span>}</td></tr>
                ))}</tbody></table>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
