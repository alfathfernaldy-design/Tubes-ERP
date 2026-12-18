"use client";
import { useEffect, useMemo, useState } from "react";
import { Play } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { addDays, daysBetween, errMsg, fmtDate, fmtDateTime, fmtNum, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { useQueryParam } from "@/lib/use-param";
import { Badge, Button, Card, Empty, Field, PageHeader, Select, Stat, Tabs, cn, useData, useToast } from "@/components/ui";

type So = { id_so: string; status_so: string; tgl_janji: string | null; pelanggan: { nama: string } | null };
type Mrp = { id_mrp: string; id_so: string; id_item: string; kebutuhan: number; kebutuhan_berat: number; stok_tersedia: number; stok_berat: number; po_berjalan: number; po_berat: number; kekurangan: number; kekurangan_berat: number; tgl_butuh: string; tgl_run: string };
type Mr = { id_mr: string; id_item: string; berat: number; status_mr: string; tgl_butuh: string; hasil_mrp: { id_so: string } | null };
type Spk = { id_spk: string; id_so: string | null; tgl_mulai: string; tgl_selesai_rencana: string; status_spk: string; progres: number };
type Po = { id_po: string; eta: string | null; tgl_kirim: string; status_po: string; po_detail: { id_item: string; berat: number; berat_diterima: number }[] };

export default function MrpPage() {
  const toast = useToast();
  const L = useLookups();
  const soParam = useQueryParam("so");
  const [tab, setTab] = useState<"mrp" | "timeline">("mrp");
  const [so, setSo] = useState("");
  const [res, setRes] = useState<{ tgl_janji: string; tgl_mulai: string; hari_produksi: number; mr_dibuat: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (soParam) setSo(soParam); }, [soParam]);

  const { data, reload } = useData(async () => {
    const c = sb();
    const [sos, mrp, mr, spk, po] = await Promise.all([
      q<So>(c.from("sales_order").select("id_so, status_so, tgl_janji, pelanggan(nama)").eq("status_persetujuan", "Disetujui").in("status_so", ["Permintaan produksi", "Dijadwalkan", "Dalam produksi"]).order("id_so")),
      q<Mrp>(c.from("hasil_mrp").select("*").order("tgl_run", { ascending: false }).limit(300)),
      q<Mr>(c.from("material_request").select("id_mr, id_item, berat, status_mr, tgl_butuh, hasil_mrp(id_so)").order("id_mr", { ascending: false }).limit(200)),
      q<Spk>(c.from("spk").select("id_spk, id_so, tgl_mulai, tgl_selesai_rencana, status_spk, progres").not("status_spk", "eq", "Diserahkan").order("tgl_mulai")),
      q<Po>(c.from("po").select("id_po, eta, tgl_kirim, status_po, po_detail(id_item, berat, berat_diterima)").eq("status_persetujuan", "Disetujui").neq("status_po", "Ditutup")),
    ]);
    return { sos, mrp, mr, spk, po };
  });
  useRealtime(["material_request", "po", "spk"], reload);

  const run = async () => {
    if (!so) return toast("Pilih SO", "err");
    setBusy(true);
    const { data: r, error } = await sb().rpc("rpc_jalankan_mrp", { p_id_so: so });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    setRes(r);
    toast(`MRP ${so} selesai: tanggal janji ${fmtDate(r.tgl_janji)}${r.mr_dibuat ? `, ${r.mr_dibuat} MR ke Procurement` : ""}`);
    reload();
  };

  const lastRun = useMemo(() => {
    const rows = (data?.mrp ?? []).filter((m) => m.id_so === so);
    if (!rows.length) return [];
    const t = rows[0].tgl_run.slice(0, 16);
    return rows.filter((m) => m.tgl_run.slice(0, 16) === t);
  }, [data, so]);
  const mrSo = (data?.mr ?? []).filter((m) => m.hasil_mrp?.id_so === so);
  const cur = data?.sos.find((s) => s.id_so === so);

  // timeline
  const start = addDays(today(), -7);
  const days = 49;
  const pos = (d: string) => Math.max(0, Math.min(100, (daysBetween(start, d) / days) * 100));

  return (
    <>
      <PageHeader crumb="Production" title="MRP/ASCP & Timeline"
        desc="Hitung kebutuhan material (BOM × pesanan − stok − PO berjalan), buat MR otomatis untuk kekurangan, dan tentukan tanggal janji dari ketersediaan material + kapasitas." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "mrp", label: "Jalankan MRP" }, { value: "timeline", label: "Timeline produksi" }]} /></div>
      {tab === "mrp" ? (
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Sales order" className="min-w-64"><Select placeholder="Pilih SO…" value={so} onChange={(e) => { setSo(e.target.value); setRes(null); }} options={(data?.sos ?? []).map((s) => ({ value: s.id_so, label: `${s.id_so} · ${s.pelanggan?.nama ?? ""} · ${s.status_so}` }))} /></Field>
              <Button variant="primary" loading={busy} onClick={run}><Play className="size-3.5" /> Jalankan MRP/ASCP</Button>
              {cur?.tgl_janji && <p className="text-sm text-muted">Tanggal janji saat ini: <span className="text-fg">{fmtDate(cur.tgl_janji)}</span></p>}
            </div>
          </Card>
          {res && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Tanggal janji" value={fmtDate(res.tgl_janji)} tone="green" sub="dikirim ke Sales & Distribution" />
            <Stat label="Mulai produksi" value={fmtDate(res.tgl_mulai)} sub="material siap" />
            <Stat label="Hari produksi" value={res.hari_produksi} sub="bottleneck + antrean + 1 hari QC" />
            <Stat label="MR dibuat" value={res.mr_dibuat} tone={res.mr_dibuat ? "amber" : "green"} sub="ke Procurement" />
          </div>}
          <Card pad={false} title={so ? `Hasil MRP terakhir ${so}${lastRun[0] ? " · " + fmtDateTime(lastRun[0].tgl_run) : ""}` : "Hasil MRP"}>
            {!lastRun.length ? <Empty>Belum ada hasil MRP untuk SO ini.</Empty> : (
              <div className="overflow-x-auto"><table className="tbl">
                <thead><tr><th>Material</th><th className="!text-right">Kebutuhan</th><th className="!text-right">Stok gudang</th><th className="!text-right">PO berjalan</th><th className="!text-right">Kekurangan</th><th>Tgl butuh</th></tr></thead>
                <tbody>{lastRun.map((m) => (
                  <tr key={m.id_mrp}><td className="text-fg">{L.itemName(m.id_item)}</td>
                    <td className="num">{fmtNum(m.kebutuhan)} / {fmtNum(m.kebutuhan_berat, 3)}</td>
                    <td className="num">{fmtNum(m.stok_tersedia)} / {fmtNum(m.stok_berat, 3)}</td>
                    <td className="num">{fmtNum(m.po_berjalan)} / {fmtNum(m.po_berat, 3)}</td>
                    <td className={cn("num", m.kekurangan_berat > 0 || m.kekurangan > 0 ? "text-rose-300" : "text-emerald-300")}>{fmtNum(m.kekurangan)} / {fmtNum(m.kekurangan_berat, 3)}</td>
                    <td>{fmtDate(m.tgl_butuh)}</td></tr>
                ))}</tbody></table></div>
            )}
          </Card>
          <Card pad={false} title="Material request & status pengadaan">
            {!mrSo.length ? <Empty>Tidak ada MR untuk SO ini.</Empty> : (
              <table className="tbl"><thead><tr><th>MR</th><th>Material</th><th className="!text-right">Berat</th><th>Status</th><th>ETA PO terkait</th></tr></thead>
                <tbody>{mrSo.map((m) => {
                  const po = (data?.po ?? []).filter((p) => p.po_detail.some((d) => d.id_item === m.id_item));
                  return <tr key={m.id_mr}><td className="mono text-fg">{m.id_mr}</td><td>{L.itemName(m.id_item)}</td><td className="num">{fmtNum(m.berat)} g</td><td><Badge>{m.status_mr}</Badge></td>
                    <td className="text-xs text-muted">{po.map((p) => `${p.id_po} (${fmtDate(p.eta ?? p.tgl_kirim)})`).join(", ") || "—"}</td></tr>;
                })}</tbody></table>
            )}
          </Card>
        </div>
      ) : (
        <Card title="Timeline SPK & kedatangan material (7 hari lalu s.d. 6 minggu ke depan)">
          <div className="relative mb-2 h-5 text-[10px] text-faint">
            {Array.from({ length: 8 }).map((_, i) => <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(i * 7 / days) * 100}%` }}>{fmtDate(addDays(start, i * 7)).slice(0, 6)}</span>)}
          </div>
          <div className="relative space-y-1.5">
            <div className="pointer-events-none absolute inset-y-0 w-px bg-emerald-400/60" style={{ left: `${pos(today())}%` }} />
            {(data?.spk ?? []).map((s) => (
              <div key={s.id_spk} className="flex items-center gap-3">
                <span className="mono w-24 shrink-0 text-[11px] text-muted">{s.id_spk}</span>
                <div className="relative h-7 flex-1 rounded bg-white/[0.02]">
                  <div className={cn("absolute inset-y-1 flex items-center overflow-hidden rounded px-2 text-[10px] text-fg", s.status_spk === "Rencana" ? "bg-white/15" : "bg-emerald-400/25 ring-1 ring-emerald-400/40")}
                    style={{ left: `${pos(s.tgl_mulai)}%`, width: `${Math.max(2, pos(addDays(s.tgl_selesai_rencana, 1)) - pos(s.tgl_mulai))}%` }} title={`${s.id_so ?? ""} ${s.status_spk} ${s.progres}%`}>
                    <div className="absolute inset-y-0 left-0 bg-emerald-400/30" style={{ width: `${s.progres}%` }} />
                    <span className="relative truncate">{s.id_so ?? "stok"} · {s.status_spk}</span>
                  </div>
                </div>
              </div>
            ))}
            {(data?.po ?? []).map((p) => (
              <div key={p.id_po} className="flex items-center gap-3">
                <span className="mono w-24 shrink-0 text-[11px] text-sky-300">{p.id_po}</span>
                <div className="relative h-6 flex-1">
                  <div className="absolute top-1 size-4 -translate-x-1/2 rotate-45 rounded-sm bg-sky-400/70" style={{ left: `${pos(p.eta ?? p.tgl_kirim)}%` }} title={`ETA ${fmtDate(p.eta ?? p.tgl_kirim)}`} />
                  <span className="absolute top-1 text-[10px] text-sky-200" style={{ left: `calc(${pos(p.eta ?? p.tgl_kirim)}% + 12px)` }}>ETA {fmtDate(p.eta ?? p.tgl_kirim)} · {p.po_detail.map((d) => L.itemName(d.id_item)).join(", ")}</span>
                </div>
              </div>
            ))}
            {!data?.spk.length && !data?.po.length && <Empty>Belum ada SPK atau PO berjalan.</Empty>}
          </div>
          <p className="mt-4 text-[11px] text-faint">Batang hijau = SPK (isi = progres), belah ketupat biru = ETA PO, garis hijau = hari ini.</p>
        </Card>
      )}
    </>
  );
}
