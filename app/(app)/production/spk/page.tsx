"use client";
import { useEffect, useState } from "react";
import { Plus, Printer, ClipboardCheck } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { addDays, errMsg, fmtDate, fmtNum, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { Barcode } from "@/components/scan";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, Textarea, useData, useToast } from "@/components/ui";

type Bahan = { id_spk_bahan: number; id_item: string; qty_rencana: number; berat_rencana: number; qty_keluar: number; berat_keluar: number };
type Hasil = { id_hasil: string; hasil_qc: string; kadar: number | null; qty_fg: number; berat_fg: number; berat_sisa_bahan: number; berat_keluar: number | null; susut: number | null; susut_persen: number | null; melebihi_toleransi: boolean; diserahkan: boolean; catatan: string | null; status_persetujuan: string; catatan_tolak: string | null; created_at: string };
type Spk = { id_spk: string; id_so: string | null; id_bom: string; qty_rencana: number; tgl_mulai: string; tgl_selesai_rencana: string; progres: number; status_spk: string; status_persetujuan: string; catatan_tolak: string | null;
  bom: { id_item_fg: string | null; toleransi_susut: number } | null; spk_bahan: Bahan[]; hasil_spk: Hasil[] };

export default function SpkPage() {
  const toast = useToast();
  const L = useLookups();
  const { data, loading, reload } = useData(async () => {
    const [spk, bom, so] = await Promise.all([
      q<Spk>(sb().from("spk").select("*, bom(id_item_fg, toleransi_susut), spk_bahan(*), hasil_spk(*)").order("id_spk", { ascending: false })),
      q<{ id_bom: string; id_item_fg: string; versi: number }>(sb().from("bom").select("id_bom, id_item_fg, versi").eq("status_bom", "Final").eq("status_persetujuan", "Disetujui").order("versi", { ascending: false })),
      q<{ id_so: string; tgl_janji: string | null; so_detail: { id_item: string | null; qty: number }[] }>(sb().from("sales_order").select("id_so, tgl_janji, so_detail(id_item, qty)").eq("status_persetujuan", "Disetujui").in("status_so", ["Permintaan produksi", "Dijadwalkan", "Dalam produksi"])),
    ]);
    return { spk, bom, so };
  });
  useRealtime(["spk", "hasil_spk"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.spk.find((s) => s.id_spk === sel) ?? null;
  const [nf, setNf] = useState<{ id_so: string; id_bom: string; qty: string; mulai: string; selesai: string } | null>(null);
  const [prog, setProg] = useState(0);
  const [hf, setHf] = useState<{ hasil: "Lolos" | "Rework"; kadar: string; qty: string; berat: string; sisa: string; id_item_sisa: string; catatan: string } | null>(null);
  const [print, setPrint] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (cur) setProg(cur.progres); }, [cur?.id_spk, cur?.progres]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickSo = (id_so: string) => {
    const s = data?.so.find((x) => x.id_so === id_so);
    const d = s?.so_detail.find((x) => x.id_item);
    const b = data?.bom.find((x) => x.id_item_fg === d?.id_item);
    const selesai = s?.tgl_janji ? addDays(s.tgl_janji, -1) : addDays(today(), 7);
    setNf({ id_so, id_bom: b?.id_bom ?? "", qty: String(d?.qty ?? 1), mulai: today() > selesai ? selesai : today(), selesai });
  };
  const create = async () => {
    if (!nf?.id_bom) return toast("Pilih BOM final", "err");
    setBusy(true);
    const { data: id, error } = await sb().rpc("rpc_spk_buat", { p_id_so: nf.id_so || null, p_id_bom: nf.id_bom, p_qty: Number(nf.qty), p_mulai: nf.mulai, p_selesai: nf.selesai });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`${id} dibuat (Rencana). Ajukan rilis setelah material tersedia.`);
    setNf(null); setSel(id); reload();
  };
  const saveProg = async () => {
    if (!cur) return;
    const { error } = await sb().rpc("rpc_spk_progres", { p_id_spk: cur.id_spk, p_progres: prog });
    if (error) return toast(errMsg(error), "err");
    toast(`Progres ${cur.id_spk}: ${prog}%`); reload();
  };
  const lapor = async () => {
    if (!cur || !hf) return;
    setBusy(true);
    const { data: r, error } = await sb().rpc("rpc_lapor_hasil", {
      p_id_spk: cur.id_spk, p_hasil_qc: hf.hasil, p_kadar: Number(hf.kadar) || null, p_qty_fg: Number(hf.qty) || 0, p_berat_fg: Number(hf.berat) || 0,
      p_berat_sisa: Number(hf.sisa) || 0, p_id_item_sisa: hf.id_item_sisa || null, p_catatan: hf.catatan || null,
    });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    if (r.hasil === "Rework") toast("Hasil QC: rework. SPK kembali ke tahap produksi.");
    else if (r.perlu_persetujuan) toast(`Susut ${fmtNum(r.susut_persen, 2)}% melebihi toleransi ${fmtNum(r.toleransi)}% — menunggu persetujuan Kepala`, "err");
    else toast(`Susut ${fmtNum(r.susut_persen, 2)}% dalam toleransi. FG diserahkan ke gudang (barcode ${cur.id_spk}).`);
    setHf(null); reload();
  };

  const keluar = cur?.spk_bahan.reduce((a, b) => a + Number(b.berat_keluar), 0) ?? 0;
  const estSusut = hf ? keluar - (Number(hf.berat) || 0) - (Number(hf.sisa) || 0) : 0;

  return (
    <>
      <PageHeader crumb="Production" title="SPK"
        desc="Surat perintah kerja dari BOM final. Rilis SPK butuh persetujuan Kepala & material tersedia. Lapor hasil QC; susut di atas toleransi BOM perlu persetujuan."
        actions={<Button variant="primary" onClick={() => setNf({ id_so: "", id_bom: "", qty: "1", mulai: today(), selesai: addDays(today(), 7) })}><Plus className="size-3.5" /> SPK baru</Button>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_500px]">
        <Card pad={false}>
          <DataTable rows={data?.spk ?? null} loading={loading} rowKey={(r) => r.id_spk} selected={sel} onRowClick={(r) => setSel(r.id_spk)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_spk", label: "SPK", render: (r) => <span className="mono text-fg">{r.id_spk}</span> },
              { key: "fg", label: "FG", render: (r) => L.itemName(r.bom?.id_item_fg) },
              { key: "id_so", label: "SO", render: (r) => <span className="mono text-muted">{r.id_so ?? "—"}</span> },
              { key: "qty_rencana", label: "Qty", num: true, render: (r) => fmtNum(r.qty_rencana) },
              { key: "jadwal", label: "Jadwal", render: (r) => <span className="text-xs text-muted">{fmtDate(r.tgl_mulai)} → {fmtDate(r.tgl_selesai_rencana)}</span> },
              { key: "progres", label: "Progres", render: (r) => <div className="flex w-28 items-center gap-2"><Progress value={r.progres} /><span className="text-[10px] text-faint">{r.progres}%</span></div> },
              { key: "status_spk", label: "Status", render: (r) => <Badge>{r.status_spk}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>
        <Card title={cur ? `${cur.id_spk} · ${L.itemName(cur.bom?.id_item_fg)}` : "Detail SPK"} className="xl:sticky xl:top-6 xl:self-start"
          actions={cur && <Button size="sm" variant="ghost" onClick={() => setPrint(true)}><Printer className="size-3.5" /> Cetak</Button>}>
          {!cur ? <p className="text-sm text-faint">Pilih SPK.</p> : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2"><Badge>{cur.status_spk}</Badge><Badge>{cur.status_persetujuan}</Badge><Badge tone="gray">Toleransi susut {fmtNum(cur.bom?.toleransi_susut)}%</Badge></div>
              <RejectNote doc={cur} />
              <ApprovalActions tabel="spk" id={cur.id_spk} doc={cur} onDone={reload} />
              {cur.status_spk === "Rencana" && cur.status_persetujuan === "Draf" && <p className="text-[11px] text-faint">Mengajukan = meminta rilis SPK. Sistem menolak bila material belum tersedia di gudang.</p>}
              <div>
                <p className="mb-2 text-xs font-medium text-muted">Bahan</p>
                <table className="tbl"><thead><tr><th>Bahan</th><th className="!text-right">Rencana</th><th className="!text-right">Keluar gudang</th></tr></thead>
                  <tbody>{cur.spk_bahan.map((b) => <tr key={b.id_spk_bahan}><td className="text-fg">{L.itemName(b.id_item)}</td><td className="num">{fmtNum(b.qty_rencana)} / {fmtNum(b.berat_rencana, 3)}</td><td className="num">{fmtNum(b.qty_keluar)} / {fmtNum(b.berat_keluar, 3)}</td></tr>)}</tbody></table>
              </div>
              {["Bahan keluar", "Dalam produksi", "QC"].includes(cur.status_spk) && (
                <div className="space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-xs font-medium text-muted">Progres produksi</p>
                  <div className="flex items-center gap-3">
                    <input type="range" min={0} max={100} step={5} value={prog} onChange={(e) => setProg(Number(e.target.value))} className="flex-1 accent-emerald-400" aria-label="Progres" />
                    <span className="mono w-10 text-right text-sm">{prog}%</span>
                    <Button size="sm" onClick={saveProg}>Simpan</Button>
                  </div>
                  {["Dalam produksi", "QC"].includes(cur.status_spk) && <Button size="sm" variant="primary" className="w-full" onClick={() => setHf({ hasil: "Lolos", kadar: "", qty: String(cur.qty_rencana), berat: "", sisa: "0", id_item_sisa: cur.spk_bahan[0]?.id_item ?? "", catatan: "" })}><ClipboardCheck className="size-3.5" /> Lapor hasil QC</Button>}
                </div>
              )}
              {cur.hasil_spk.length > 0 && <div>
                <p className="mb-2 text-xs font-medium text-muted">Hasil SPK</p>
                {cur.hasil_spk.map((h) => (
                  <div key={h.id_hasil} className="mb-2 space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2"><span className="mono text-fg">{h.id_hasil}</span><Badge>{h.hasil_qc}</Badge><Badge>{h.status_persetujuan}</Badge>{h.diserahkan && <Badge tone="green">Diserahkan</Badge>}</div>
                    {h.hasil_qc === "Lolos" && <p className="text-muted">FG {fmtNum(h.qty_fg)} pcs · {fmtNum(h.berat_fg, 3)} g · sisa {fmtNum(h.berat_sisa_bahan, 3)} g · keluar {fmtNum(h.berat_keluar, 3)} g · kadar {h.kadar ?? "—"}%</p>}
                    {h.susut_persen != null && <p className={h.melebihi_toleransi ? "text-rose-300" : "text-emerald-300"}>Susut {fmtNum(h.susut, 3)} g ({fmtNum(h.susut_persen, 2)}%) {h.melebihi_toleransi ? "— melebihi toleransi" : "— dalam toleransi"}</p>}
                    {h.catatan && <p className="text-faint">{h.catatan}</p>}
                    <RejectNote doc={h} />
                    <ApprovalActions tabel="hasil_spk" id={h.id_hasil} doc={h} canSubmit={false} onDone={reload} />
                  </div>
                ))}
              </div>}
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="spk" id={cur.id_spk} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!nf} onClose={() => setNf(null)} title="SPK baru"
        footer={<><Button variant="ghost" onClick={() => setNf(null)}>Batal</Button><Button variant="primary" loading={busy} onClick={create}>Buat SPK</Button></>}>
        {nf && <div className="grid grid-cols-2 gap-4">
          <Field label="Sales order"><Select placeholder="Produksi untuk stok" value={nf.id_so} onChange={(e) => e.target.value ? pickSo(e.target.value) : setNf({ ...nf, id_so: "" })} options={(data?.so ?? []).map((s) => ({ value: s.id_so, label: s.id_so }))} /></Field>
          <Field label="BOM final"><Select placeholder="Pilih…" value={nf.id_bom} onChange={(e) => setNf({ ...nf, id_bom: e.target.value })} options={(data?.bom ?? []).map((b) => ({ value: b.id_bom, label: `${b.id_bom} · ${L.itemName(b.id_item_fg)} v${b.versi}` }))} /></Field>
          <Field label="Qty rencana (pcs)"><Input type="number" value={nf.qty} onChange={(e) => setNf({ ...nf, qty: e.target.value })} /></Field>
          <div />
          <Field label="Tanggal mulai"><Input type="date" value={nf.mulai} onChange={(e) => setNf({ ...nf, mulai: e.target.value })} /></Field>
          <Field label="Selesai rencana"><Input type="date" value={nf.selesai} onChange={(e) => setNf({ ...nf, selesai: e.target.value })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!hf} onClose={() => setHf(null)} title={`Laporan hasil QC ${cur?.id_spk ?? ""}`}
        footer={<><Button variant="ghost" onClick={() => setHf(null)}>Batal</Button><Button variant="primary" loading={busy} onClick={lapor}>Kirim laporan</Button></>}>
        {hf && <div className="grid grid-cols-2 gap-4">
          <Field label="Hasil QC" className="col-span-2"><Select value={hf.hasil} onChange={(e) => setHf({ ...hf, hasil: e.target.value as "Lolos" | "Rework" })} options={[{ value: "Lolos", label: "Lolos QC" }, { value: "Rework", label: "Rework" }]} /></Field>
          <Field label="Kadar (%)"><Input type="number" step="0.01" value={hf.kadar} onChange={(e) => setHf({ ...hf, kadar: e.target.value })} /></Field>
          <Field label="Qty FG (pcs)"><Input type="number" value={hf.qty} onChange={(e) => setHf({ ...hf, qty: e.target.value })} /></Field>
          {hf.hasil === "Lolos" && <>
            <Field label="Berat FG timbang (g)"><Input type="number" step="0.001" value={hf.berat} onChange={(e) => setHf({ ...hf, berat: e.target.value })} /></Field>
            <Field label="Berat sisa bahan (g)"><Input type="number" step="0.001" value={hf.sisa} onChange={(e) => setHf({ ...hf, sisa: e.target.value })} /></Field>
            <Field label="Item sisa bahan" className="col-span-2"><Select value={hf.id_item_sisa} onChange={(e) => setHf({ ...hf, id_item_sisa: e.target.value })} options={(cur?.spk_bahan ?? []).map((b) => ({ value: b.id_item, label: L.itemName(b.id_item) }))} /></Field>
            <div className="col-span-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs text-muted">
              Bahan keluar {fmtNum(keluar, 3)} g − FG − sisa = susut <b className={estSusut / (keluar || 1) * 100 > (cur?.bom?.toleransi_susut ?? 2) ? "text-rose-300" : "text-emerald-300"}>{fmtNum(estSusut, 3)} g ({fmtNum(keluar ? estSusut / keluar * 100 : 0, 2)}%)</b> · toleransi {fmtNum(cur?.bom?.toleransi_susut)}%
            </div>
          </>}
          <Field label="Catatan" className="col-span-2"><Textarea value={hf.catatan} onChange={(e) => setHf({ ...hf, catatan: e.target.value })} /></Field>
        </div>}
      </Modal>
      <Modal open={print && !!cur} onClose={() => setPrint(false)} wide title={`Cetak ${cur?.id_spk ?? ""}`}
        footer={<><Button variant="ghost" onClick={() => setPrint(false)}>Tutup</Button><Button variant="primary" onClick={() => window.print()}>Cetak</Button></>}>
        {cur && <div className="rounded-lg bg-white p-6 text-[13px] text-black">
          <div className="flex items-start justify-between"><div><p className="text-lg font-bold">Surat Perintah Kerja</p><p className="text-xs text-zinc-600">PT Megah Abadi · Production</p></div><Barcode value={cur.id_spk} height={36} /></div>
          <div className="mt-4 grid grid-cols-2 gap-1 text-xs"><p><b>FG:</b> {L.itemName(cur.bom?.id_item_fg)}</p><p><b>BOM:</b> {cur.id_bom}</p><p><b>SO:</b> {cur.id_so ?? "—"}</p><p><b>Qty:</b> {fmtNum(cur.qty_rencana)} pcs</p><p><b>Mulai:</b> {fmtDate(cur.tgl_mulai)}</p><p><b>Selesai:</b> {fmtDate(cur.tgl_selesai_rencana)}</p></div>
          <table className="mt-4 w-full text-xs"><thead><tr className="border-b border-black text-left"><th>Bahan</th><th>Qty</th><th>Berat</th></tr></thead>
            <tbody>{cur.spk_bahan.map((b) => <tr key={b.id_spk_bahan} className="border-b border-zinc-300"><td className="py-1">{L.itemName(b.id_item)}</td><td>{fmtNum(b.qty_rencana)}</td><td>{fmtNum(b.berat_rencana, 3)}</td></tr>)}</tbody></table>
          <p className="mt-4 text-[11px] text-zinc-600">Barcode FG hasil produksi = nomor SPK ({cur.id_spk}); sisa bahan = {cur.id_spk}-SB.</p>
        </div>}
      </Modal>
    </>
  );
}
