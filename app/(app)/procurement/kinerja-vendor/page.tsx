"use client";
import { useMemo } from "react";
import { RefreshCw } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum, fmtRp } from "@/lib/format";
import { q } from "@/lib/lookups";
import { Button, Card, PageHeader, Progress, Stat, useData, useToast } from "@/components/ui";

type Po = { id_po: string; id_vendor: string; tgl_po: string; tgl_kirim: string; status_po: string | null;
  po_detail: { harga: number; berat: number; berat_diterima: number }[];
  penerimaan: { tgl_terima: string; penerimaan_detail: { hasil_qc: string | null; retur_vendor: { id_retur: string }[] }[] }[] };

export default function KinerjaVendorPage() {
  const toast = useToast();
  const { data, reload } = useData(async () => {
    const [ven, po, hv] = await Promise.all([
      q<{ id_vendor: string; nama_vendor: string }>(sb().from("vendor").select("id_vendor, nama_vendor").order("id_vendor")),
      q<Po>(sb().from("po").select("id_po, id_vendor, tgl_po, tgl_kirim, status_po, po_detail(harga, berat, berat_diterima), penerimaan(tgl_terima, penerimaan_detail(hasil_qc, retur_vendor(id_retur)))").eq("status_persetujuan", "Disetujui")),
      q<{ id_vendor: string; leadtime_standar: number; leadtime_aktual: number | null }>(sb().from("harga_vendor").select("id_vendor, leadtime_standar, leadtime_aktual")),
    ]);
    return { ven, po, hv };
  });

  const rows = useMemo(() => (data?.ven ?? []).map((v) => {
    const pos = data!.po.filter((p) => p.id_vendor === v.id_vendor);
    const recv = pos.filter((p) => p.penerimaan.length);
    const ontime = recv.filter((p) => p.penerimaan.map((g) => g.tgl_terima.slice(0, 10)).sort()[0] <= p.tgl_kirim).length;
    const lines = pos.flatMap((p) => p.penerimaan.flatMap((g) => g.penerimaan_detail)).filter((d) => d.hasil_qc);
    const lolos = lines.filter((d) => d.hasil_qc === "Lolos").length;
    const retur = lines.filter((d) => d.retur_vendor?.length).length;
    const hv = data!.hv.filter((h) => h.id_vendor === v.id_vendor);
    const std = hv.length ? hv.reduce((a, h) => a + h.leadtime_standar, 0) / hv.length : null;
    const act = hv.filter((h) => h.leadtime_aktual != null);
    const aktual = act.length ? act.reduce((a, h) => a + Number(h.leadtime_aktual), 0) / act.length : null;
    const nilai = pos.reduce((a, p) => a + p.po_detail.reduce((b, d) => b + d.harga * d.berat, 0), 0);
    return { ...v, po: pos.length, recv: recv.length, ontime: recv.length ? (ontime / recv.length) * 100 : null, qc: lines.length ? (lolos / lines.length) * 100 : null, retur, std, aktual, nilai };
  }), [data]);

  const hitung = async () => {
    const { data: n, error } = await sb().rpc("rpc_hitung_leadtime");
    if (error) return toast(errMsg(error), "err");
    toast(`${n} leadtime aktual diperbarui & dikirim ke Production`); reload();
  };
  const tone = (v: number | null) => (v == null ? "green" : v >= 90 ? "green" : v >= 70 ? "amber" : "red") as "green" | "amber" | "red";

  return (
    <>
      <PageHeader crumb="Procurement" title="Kinerja Vendor"
        desc="Ketepatan waktu pengiriman, tingkat lolos QC, retur, dan leadtime aktual vs standar per vendor."
        actions={<Button onClick={hitung}><RefreshCw className="size-3.5" /> Hitung ulang leadtime aktual</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Vendor dinilai" value={rows.filter((r) => r.po).length} />
        <Stat label="Total nilai PO" value={fmtRp(rows.reduce((a, r) => a + r.nilai, 0))} tone="green" />
        <Stat label="Rata-rata tepat waktu" value={(() => { const x = rows.filter((r) => r.ontime != null); return x.length ? fmtNum(x.reduce((a, r) => a + r.ontime!, 0) / x.length, 0) + "%" : "—"; })()} />
        <Stat label="Total retur" value={rows.reduce((a, r) => a + r.retur, 0)} tone="amber" />
      </div>
      <Card pad={false}>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Vendor</th><th className="!text-right">PO</th><th className="!text-right">Nilai PO</th><th>Tepat waktu</th><th>Lolos QC</th><th className="!text-right">Retur</th><th className="!text-right">LT standar</th><th className="!text-right">LT aktual</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id_vendor}>
                <td><p className="text-fg">{r.nama_vendor}</p><p className="mono text-[11px] text-faint">{r.id_vendor}</p></td>
                <td className="num">{r.po}</td>
                <td className="num">{fmtRp(r.nilai)}</td>
                <td className="w-40">{r.ontime == null ? <span className="text-faint">—</span> : <div className="flex items-center gap-2"><Progress value={r.ontime} tone={tone(r.ontime)} /><span className="mono text-xs">{fmtNum(r.ontime, 0)}%</span></div>}</td>
                <td className="w-40">{r.qc == null ? <span className="text-faint">—</span> : <div className="flex items-center gap-2"><Progress value={r.qc} tone={tone(r.qc)} /><span className="mono text-xs">{fmtNum(r.qc, 0)}%</span></div>}</td>
                <td className="num">{r.retur}</td>
                <td className="num">{r.std != null ? fmtNum(r.std, 1) + " hr" : "—"}</td>
                <td className={`num ${r.aktual != null && r.std != null && r.aktual > r.std ? "text-rose-300" : ""}`}>{r.aktual != null ? fmtNum(r.aktual, 1) + " hr" : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
