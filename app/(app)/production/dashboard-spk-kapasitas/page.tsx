"use client";
import { useMemo } from "react";
import { sb } from "@/lib/supabase/client";
import { addDays, fmtDate, fmtNum, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { Badge, Card, Empty, PageHeader, Progress, Stat, cn, useData } from "@/components/ui";

type Spk = { id_spk: string; id_so: string | null; status_spk: string; progres: number; tgl_selesai_rencana: string; bom: { id_item_fg: string | null } | null };
type Pk = { id_sumber_daya: string; tanggal: string; beban_rencana: number; beban_realisasi: number };
type Sd = { id_sumber_daya: string; nama: string; jenis: string; kapasitas_per_hari: number; satuan_kapasitas: string | null };
type H = { id_hasil: string; id_spk: string; susut_persen: number | null; melebihi_toleransi: boolean; berat_fg: number; created_at: string };
const ORDER = ["Rencana", "Dirilis", "Bahan keluar", "Dalam produksi", "QC", "Selesai", "Diserahkan"];

export default function DashboardPage() {
  const L = useLookups();
  const end = addDays(today(), 13);
  const { data, reload } = useData(async () => {
    const [spk, pk, sd, h] = await Promise.all([
      q<Spk>(sb().from("spk").select("id_spk, id_so, status_spk, progres, tgl_selesai_rencana, bom(id_item_fg)").order("tgl_selesai_rencana")),
      q<Pk>(sb().from("pemakaian_kapasitas").select("id_sumber_daya, tanggal, beban_rencana, beban_realisasi").gte("tanggal", today()).lte("tanggal", end)),
      q<Sd>(sb().from("sumber_daya").select("id_sumber_daya, nama, jenis, kapasitas_per_hari, satuan_kapasitas").eq("aktif", true).order("id_sumber_daya")),
      q<H>(sb().from("hasil_spk").select("id_hasil, id_spk, susut_persen, melebihi_toleransi, berat_fg, created_at").eq("hasil_qc", "Lolos").order("created_at", { ascending: false }).limit(20)),
    ]);
    return { spk, pk, sd, h };
  });
  useRealtime(["spk"], reload);

  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today(), i)), []);
  const load = (sd: string, d: string) => (data?.pk ?? []).filter((p) => p.id_sumber_daya === sd && p.tanggal === d).reduce((a, p) => a + Number(p.beban_rencana), 0);
  const aktif = (data?.spk ?? []).filter((s) => !["Selesai", "Diserahkan"].includes(s.status_spk));
  const late = aktif.filter((s) => s.tgl_selesai_rencana < today());
  const avgSusut = (data?.h ?? []).filter((h) => h.susut_persen != null);

  return (
    <>
      <PageHeader crumb="Production" title="Dashboard SPK & Kapasitas" desc="Status SPK, keterlambatan, beban sumber daya 14 hari ke depan, dan susut produksi." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="SPK aktif" value={aktif.length} />
        <Stat label="Melewati target" value={late.length} tone={late.length ? "red" : "green"} />
        <Stat label="Rata-rata susut" value={avgSusut.length ? fmtNum(avgSusut.reduce((a, h) => a + Number(h.susut_persen), 0) / avgSusut.length, 2) + "%" : "—"} />
        <Stat label="Susut di atas toleransi" value={(data?.h ?? []).filter((h) => h.melebihi_toleransi).length} tone="amber" sub="20 hasil terakhir" />
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {ORDER.map((s) => (
          <div key={s} className="glass p-3"><p className="text-[11px] text-faint">{s}</p><p className="mono mt-1 text-xl text-fg">{(data?.spk ?? []).filter((x) => x.status_spk === s).length}</p></div>
        ))}
      </div>
      <Card title="Beban kapasitas per sumber daya (14 hari)" pad={false} className="mb-5">
        <div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>Sumber daya</th>{days.map((d) => <th key={d} className="!px-1 !text-center">{fmtDate(d).slice(0, 6)}</th>)}</tr></thead>
            <tbody>{(data?.sd ?? []).map((s) => (
              <tr key={s.id_sumber_daya}>
                <td className="whitespace-nowrap"><p className="text-fg">{s.nama}</p><p className="text-[10px] text-faint">{fmtNum(s.kapasitas_per_hari)} {s.satuan_kapasitas}/hari</p></td>
                {days.map((d) => {
                  const pct = s.kapasitas_per_hari ? (load(s.id_sumber_daya, d) / s.kapasitas_per_hari) * 100 : 0;
                  return <td key={d} className="!px-1">
                    <div title={`${fmtNum(load(s.id_sumber_daya, d))} / ${fmtNum(s.kapasitas_per_hari)} (${fmtNum(pct, 0)}%)`}
                      className={cn("mx-auto grid h-8 w-10 place-items-center rounded text-[10px]", pct === 0 ? "bg-white/[0.03] text-faint" : pct > 100 ? "bg-rose-500/40 text-rose-100" : pct > 80 ? "bg-amber-400/30 text-amber-100" : "bg-emerald-400/25 text-emerald-100")}>
                      {pct ? fmtNum(pct, 0) + "%" : "·"}
                    </div>
                  </td>;
                })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="SPK aktif" pad={false}>
          {!aktif.length ? <Empty>Tidak ada SPK aktif.</Empty> : (
            <table className="tbl"><thead><tr><th>SPK</th><th>FG</th><th>Target</th><th>Progres</th><th>Status</th></tr></thead>
              <tbody>{aktif.map((s) => (
                <tr key={s.id_spk}><td className="mono text-fg">{s.id_spk}</td><td>{L.itemName(s.bom?.id_item_fg)}</td>
                  <td className={s.tgl_selesai_rencana < today() ? "text-rose-300" : ""}>{fmtDate(s.tgl_selesai_rencana)}</td>
                  <td><div className="flex w-28 items-center gap-2"><Progress value={s.progres} tone={s.tgl_selesai_rencana < today() ? "red" : "green"} /><span className="text-[10px]">{s.progres}%</span></div></td>
                  <td><Badge>{s.status_spk}</Badge></td></tr>
              ))}</tbody></table>
          )}
        </Card>
        <Card title="Susut hasil produksi terbaru" pad={false}>
          {!data?.h.length ? <Empty /> : (
            <table className="tbl"><thead><tr><th>Hasil</th><th>SPK</th><th className="!text-right">Berat FG</th><th className="!text-right">Susut</th><th>Tanggal</th></tr></thead>
              <tbody>{data.h.map((h) => (
                <tr key={h.id_hasil}><td className="mono text-fg">{h.id_hasil}</td><td className="mono text-muted">{h.id_spk}</td><td className="num">{fmtNum(h.berat_fg, 3)} g</td>
                  <td className={cn("num", h.melebihi_toleransi ? "text-rose-300" : "text-emerald-300")}>{fmtNum(h.susut_persen, 2)}%</td><td>{fmtDate(h.created_at)}</td></tr>
              ))}</tbody></table>
          )}
        </Card>
      </div>
    </>
  );
}
