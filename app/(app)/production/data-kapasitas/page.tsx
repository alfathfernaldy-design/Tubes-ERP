"use client";
import { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum, today } from "@/lib/format";
import { q, useRealtime } from "@/lib/lookups";
import { ApprovalActions, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Tabs, cn, useData, useToast } from "@/components/ui";

type Sd = { id_sumber_daya: string; jenis: string; nama: string; kapasitas_per_hari: number; satuan_kapasitas: string | null; aktif: boolean; status_persetujuan: string; catatan_tolak: string | null };
type Kal = { tanggal: string; hari_kerja: boolean; jam_kerja: number; aktif: boolean; status_persetujuan: string; catatan_tolak: string | null };
const JENIS = ["Mesin", "Molding", "Tenaga kerja", "R&D"].map((v) => ({ value: v, label: v }));

export default function KapasitasPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"sd" | "kal">("sd");
  const { data, loading, reload } = useData(async () => {
    const [sd, kal] = await Promise.all([
      q<Sd>(sb().from("sumber_daya").select("*").order("id_sumber_daya")),
      q<Kal>(sb().from("kalender_kerja").select("*").gte("tanggal", today()).order("tanggal").limit(70)),
    ]);
    return { sd, kal };
  });
  useRealtime(["sumber_daya", "kalender_kerja"], reload);
  const [f, setF] = useState<Partial<Sd> | null>(null);
  const [kd, setKd] = useState<Kal | null>(null);

  const save = async () => {
    if (!f?.nama?.trim()) return toast("Nama wajib", "err");
    const row = { jenis: f.jenis ?? "Mesin", nama: f.nama, kapasitas_per_hari: Number(f.kapasitas_per_hari) || 0, satuan_kapasitas: f.satuan_kapasitas || "pcs" };
    const res = f.id_sumber_daya ? await sb().from("sumber_daya").update(row).eq("id_sumber_daya", f.id_sumber_daya) : await sb().from("sumber_daya").insert(row);
    if (res.error) return toast(errMsg(res.error), "err");
    toast("Sumber daya tersimpan sebagai Draf"); setF(null); reload();
  };
  const saveKal = async () => {
    if (!kd) return;
    const { error } = await sb().from("kalender_kerja").update({ hari_kerja: kd.hari_kerja, jam_kerja: kd.jam_kerja }).eq("tanggal", kd.tanggal);
    if (error) return toast(errMsg(error), "err");
    toast("Kalender diperbarui (Draf, ajukan untuk persetujuan)"); setKd(null); reload();
  };

  return (
    <>
      <PageHeader crumb="Production" title="Data Kapasitas"
        desc="Sumber daya produksi (mesin, molding, tenaga kerja, R&D) dan kalender kerja. Perubahan berlaku untuk MRP setelah disetujui Kepala Production."
        actions={tab === "sd" && <Button variant="primary" onClick={() => setF({ jenis: "Mesin", satuan_kapasitas: "pcs" })}><Plus className="size-3.5" /> Sumber daya</Button>} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "sd", label: "Sumber daya" }, { value: "kal", label: "Kalender kerja" }]} /></div>
      {tab === "sd" ? (
        <Card pad={false}>
          <DataTable rows={data?.sd ?? null} loading={loading} rowKey={(r) => r.id_sumber_daya} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_sumber_daya", label: "ID", render: (r) => <span className="mono text-fg">{r.id_sumber_daya}</span> },
              { key: "nama", label: "Nama", render: (r) => <span className="text-fg">{r.nama}</span> },
              { key: "jenis", label: "Jenis", render: (r) => <Badge tone="blue">{r.jenis}</Badge> },
              { key: "kapasitas_per_hari", label: "Kapasitas/hari", num: true, render: (r) => `${fmtNum(r.kapasitas_per_hari)} ${r.satuan_kapasitas ?? ""}` },
              { key: "aktif", label: "Aktif", render: (r) => <Badge>{r.aktif ? "Aktif" : "Nonaktif"}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <div className="space-y-1"><Badge>{r.status_persetujuan}</Badge><RejectNote doc={r} /></div> },
              { key: "a", label: "", render: (r) => (
                <div className="flex justify-end gap-1.5">
                  {r.status_persetujuan !== "Menunggu persetujuan" && <Button size="sm" variant="ghost" onClick={() => setF(r)}><Pencil className="size-3.5" /></Button>}
                  <ApprovalActions tabel="sumber_daya" id={r.id_sumber_daya} doc={r} onDone={reload} />
                </div>) },
            ]} />
        </Card>
      ) : (
        <Card title="Kalender kerja (10 minggu ke depan)">
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-faint">{["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => <div key={d}>{d}</div>)}</div>
          <div className="mt-1.5 grid grid-cols-7 gap-1.5">
            {data?.kal.length ? Array.from({ length: (new Date(data.kal[0].tanggal + "T00:00:00").getDay() + 6) % 7 }).map((_, i) => <div key={"e" + i} />) : null}
            {(data?.kal ?? []).map((k) => (
              <button key={k.tanggal} onClick={() => setKd(k)} title={`${k.tanggal}: ${k.status_persetujuan}`}
                className={cn("rounded-lg border p-1.5 text-left transition-colors hover:border-white/25",
                  k.hari_kerja ? "border-emerald-400/20 bg-emerald-400/[0.06]" : "border-white/[0.06] bg-white/[0.02]",
                  k.status_persetujuan === "Menunggu persetujuan" && "ring-1 ring-amber-400/50", k.status_persetujuan === "Ditolak" && "ring-1 ring-rose-400/50", k.status_persetujuan === "Draf" && "ring-1 ring-white/30")}>
                <p className="text-xs text-fg">{Number(k.tanggal.slice(8))}</p>
                <p className="text-[10px] text-faint">{k.hari_kerja ? `${fmtNum(k.jam_kerja)} jam` : "Libur"}</p>
              </button>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-faint">Hijau = hari kerja. Bingkai kuning = menunggu persetujuan, merah = ditolak, putih = draf.</p>
        </Card>
      )}

      <Modal open={!!f} onClose={() => setF(null)} title={f?.id_sumber_daya ? `Ubah ${f.id_sumber_daya}` : "Sumber daya baru"}
        footer={<><Button variant="ghost" onClick={() => setF(null)}>Batal</Button><Button variant="primary" onClick={save}>Simpan sebagai Draf</Button></>}>
        {f && <div className="grid grid-cols-2 gap-4">
          <Field label="Nama" className="col-span-2"><Input value={f.nama ?? ""} onChange={(e) => setF({ ...f, nama: e.target.value })} /></Field>
          <Field label="Jenis"><Select options={JENIS} value={f.jenis} onChange={(e) => setF({ ...f, jenis: e.target.value })} /></Field>
          <Field label="Satuan kapasitas"><Input value={f.satuan_kapasitas ?? ""} onChange={(e) => setF({ ...f, satuan_kapasitas: e.target.value })} /></Field>
          <Field label="Kapasitas per hari"><Input type="number" value={f.kapasitas_per_hari ?? ""} onChange={(e) => setF({ ...f, kapasitas_per_hari: Number(e.target.value) })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!kd} onClose={() => setKd(null)} title={`Kalender ${kd?.tanggal ?? ""}`}
        footer={kd && <>
          <ApprovalActions tabel="kalender_kerja" id={kd.tanggal} doc={kd} onDone={() => { setKd(null); reload(); }} />
          {kd.status_persetujuan !== "Menunggu persetujuan" && <Button variant="primary" onClick={saveKal}>Simpan</Button>}
        </>}>
        {kd && <div className="space-y-4">
          <div className="flex items-center gap-2"><Badge>{kd.status_persetujuan}</Badge></div>
          <RejectNote doc={kd} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-emerald-400" checked={kd.hari_kerja} disabled={kd.status_persetujuan === "Menunggu persetujuan"} onChange={(e) => setKd({ ...kd, hari_kerja: e.target.checked, jam_kerja: e.target.checked ? kd.jam_kerja || 8 : 0 })} /> Hari kerja</label>
          <Field label="Jam kerja"><Input type="number" value={kd.jam_kerja} disabled={!kd.hari_kerja || kd.status_persetujuan === "Menunggu persetujuan"} onChange={(e) => setKd({ ...kd, jam_kerja: Number(e.target.value) })} /></Field>
        </div>}
      </Modal>
    </>
  );
}
