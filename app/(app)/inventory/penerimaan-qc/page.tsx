"use client";
import { useState } from "react";
import { Check, X, Undo2 } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtDateTime, fmtNum, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { LabelSheet, ScanInput } from "@/components/scan";
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Tabs, Textarea, useData, useToast } from "@/components/ui";

type PoD = { id_po_detail: number; id_item: string; qty: number; berat: number; qty_diterima: number; berat_diterima: number };
type Po = { id_po: string; eta: string | null; tgl_kirim: string | null; status_po: string; vendor: { nama_vendor: string } | null; po_detail: PoD[] };
type GrD = { id_gr_detail: number; id_gr: string; id_lot: string; qty: number; berat: number; hasil_qc: string | null; catatan_qc: string | null;
  penerimaan: { id_po: string; tgl_terima: string; no_surat_jalan_vendor: string | null } | null; lot: { id_item: string } | null; retur_vendor: { id_retur: string }[] };
type Retur = { id_retur: string; id_gr_detail: number; qty: number; berat: number; alasan: string; status_penggantian: string; status_persetujuan: string; catatan_tolak: string | null;
  penerimaan_detail: { id_lot: string } | null };
type Kar = { id_stok: number; id_lot: string; qty: number; berat: number; lot: { id_item: string; status_qc: string } | null };

type T = "datang" | "qc" | "rak" | "retur";

export default function PenerimaanQcPage() {
  const toast = useToast();
  const L = useLookups();
  const [tab, setTab] = useState<T>("datang");
  const { data, reload } = useData(async () => {
    const c = sb();
    const [po, qc, kar, ret] = await Promise.all([
      q<Po>(c.from("po").select("id_po, eta, tgl_kirim, status_po, vendor(nama_vendor), po_detail(*)").eq("status_persetujuan", "Disetujui").neq("status_po", "Ditutup").order("eta")),
      q<GrD>(c.from("penerimaan_detail").select("*, penerimaan(id_po, tgl_terima, no_surat_jalan_vendor), lot(id_item), retur_vendor(id_retur)").order("id_gr_detail", { ascending: false }).limit(200)),
      q<Kar>(c.from("stok").select("id_stok, id_lot, qty, berat, lot(id_item, status_qc)").eq("status_stok", "Karantina QC")),
      q<Retur>(c.from("retur_vendor").select("*, penerimaan_detail(id_lot)").order("id_retur", { ascending: false })),
    ]);
    return { po, qc, kar, ret };
  });
  useRealtime(["po", "stok"], reload);

  const [recv, setRecv] = useState<Po | null>(null);
  const [lines, setLines] = useState<Record<number, { qty: string; berat: string }>>({});
  const [sj, setSj] = useState("");
  const [busy, setBusy] = useState(false);
  const [labels, setLabels] = useState<{ code: string; title: string; sub?: string }[]>([]);
  const [qcRow, setQcRow] = useState<{ d: GrD; hasil: "Lolos" | "Tidak lolos" } | null>(null);
  const [qcNote, setQcNote] = useState("");
  const [rakLot, setRakLot] = useState("");
  const [returRow, setReturRow] = useState<GrD | null>(null);
  const [alasan, setAlasan] = useState("");

  const openRecv = (p: Po) => {
    setRecv(p); setSj("");
    setLines(Object.fromEntries(p.po_detail.map((d) => [d.id_po_detail, { qty: "", berat: "" }])));
  };
  const scanPo = (code: string) => {
    const p = data?.po.find((x) => x.id_po === code);
    if (!p) return toast(`PO ${code} tidak ada di daftar PO akan datang`, "err");
    openRecv(p);
  };
  const submitRecv = async () => {
    if (!recv) return;
    setBusy(true);
    const items = Object.entries(lines).map(([id, v]) => ({ id_po_detail: Number(id), qty: Number(v.qty) || 0, berat: Number(v.berat) || 0 }));
    const { data: gr, error } = await sb().rpc("rpc_terima_po", { p_id_po: recv.id_po, p_no_sj: sj || null, p_items: items });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    const { data: det } = await sb().from("penerimaan_detail").select("id_lot, qty, berat, lot(id_item)").eq("id_gr", gr);
    toast(`Penerimaan ${gr} tercatat. Stok masuk Karantina QC.`);
    setLabels((det ?? []).map((d) => ({ code: d.id_lot, title: L.itemName((d.lot as unknown as { id_item: string })?.id_item), sub: `${recv.id_po} · ${fmtNum(d.qty)} pcs · ${fmtNum(d.berat)} g` })));
    setRecv(null);
    reload();
  };
  const submitQc = async () => {
    if (!qcRow) return;
    setBusy(true);
    const { error } = await sb().rpc("rpc_qc_terima", { p_id_gr_detail: qcRow.d.id_gr_detail, p_hasil: qcRow.hasil, p_catatan: qcNote || null });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`QC ${qcRow.d.id_lot}: ${qcRow.hasil}`);
    setQcRow(null); setQcNote("");
    reload();
  };
  const simpanRak = async (rak: string) => {
    if (!rakLot) return toast("Scan barcode lot terlebih dahulu", "err");
    const { error } = await sb().rpc("rpc_simpan_rak", { p_id_lot: rakLot, p_id_rak: rak });
    if (error) return toast(errMsg(error), "err");
    toast(`${rakLot} disimpan di rak ${rak}. Stok kini Tersedia.`);
    setRakLot("");
    reload();
  };
  const buatRetur = async () => {
    if (!returRow || !alasan.trim()) return toast("Alasan retur wajib diisi", "err");
    const { data: r, error } = await sb().from("retur_vendor").insert({ id_gr_detail: returRow.id_gr_detail, qty: returRow.qty, berat: returRow.berat, alasan }).select("id_retur").single();
    if (error) return toast(errMsg(error), "err");
    await sb().rpc("rpc_ajukan", { p_tabel: "retur_vendor", p_id: r.id_retur });
    toast(`Retur ${r.id_retur} dibuat & diajukan ke Kepala Inventory`);
    setReturRow(null); setAlasan("");
    reload();
  };

  const pendingQc = (data?.qc ?? []).filter((d) => !d.hasil_qc);
  const lolosKarantina = (data?.kar ?? []).filter((k) => k.lot?.status_qc === "Lolos");
  const gagal = (data?.qc ?? []).filter((d) => d.hasil_qc === "Tidak lolos" && !d.retur_vendor?.length);

  return (
    <>
      <PageHeader crumb="Inventory" title="Penerimaan & QC"
        desc="Terima barang PO (scan nomor PO, timbang qty & berat), lot dibuat otomatis, inspeksi QC, simpan ke rak, dan retur barang tidak lolos." />
      <div className="mb-4">
        <Tabs value={tab} onChange={setTab} items={[
          { value: "datang", label: "PO akan datang", count: data?.po.length },
          { value: "qc", label: "Inspeksi QC", count: pendingQc.length },
          { value: "rak", label: "Simpan ke rak", count: lolosKarantina.length },
          { value: "retur", label: "Retur vendor", count: gagal.length + (data?.ret.filter((r) => r.status_persetujuan !== "Disetujui").length ?? 0) },
        ]} />
      </div>

      {tab === "datang" && (
        <Card pad={false} title="PO disetujui yang belum ditutup" actions={<div className="w-72"><ScanInput onScan={scanPo} placeholder="Scan nomor PO…" /></div>}>
          {!data?.po.length ? <Empty>Tidak ada PO yang akan datang.</Empty> : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>PO</th><th>Vendor</th><th>Item</th><th className="!text-right">Sisa qty</th><th className="!text-right">Sisa berat</th><th>ETA</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {data.po.map((p) => {
                    const late = p.eta && p.eta < today();
                    return (
                      <tr key={p.id_po}>
                        <td className="mono text-fg">{p.id_po}</td>
                        <td>{p.vendor?.nama_vendor}</td>
                        <td>{p.po_detail.map((d) => L.itemName(d.id_item)).join(", ")}</td>
                        <td className="num">{fmtNum(p.po_detail.reduce((a, d) => a + d.qty - d.qty_diterima, 0))}</td>
                        <td className="num">{fmtNum(p.po_detail.reduce((a, d) => a + d.berat - d.berat_diterima, 0))} g</td>
                        <td className={late ? "text-rose-300" : ""}>{fmtDate(p.eta ?? p.tgl_kirim)}{late && " · terlambat"}</td>
                        <td><Badge>{p.status_po}</Badge></td>
                        <td className="text-right"><Button size="sm" variant="primary" onClick={() => openRecv(p)}>Terima</Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "qc" && (
        <Card pad={false} title="Lot menunggu inspeksi QC">
          <DataTable rows={pendingQc} rowKey={(r) => String(r.id_gr_detail)} empty="Semua lot sudah diinspeksi."
            cols={[
              { key: "id_lot", label: "Lot", render: (r) => <span className="mono text-fg">{r.id_lot}</span> },
              { key: "item", label: "Item", render: (r) => L.itemName(r.lot?.id_item) },
              { key: "po", label: "PO / GR", render: (r) => <span className="mono text-muted">{r.penerimaan?.id_po} · {r.id_gr}</span> },
              { key: "qty", label: "Qty", num: true, render: (r) => fmtNum(r.qty) },
              { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat) },
              { key: "tgl", label: "Diterima", render: (r) => fmtDateTime(r.penerimaan?.tgl_terima) },
              { key: "aksi", label: "", render: (r) => (
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="success" onClick={() => setQcRow({ d: r, hasil: "Lolos" })}><Check className="size-3.5" /> Lolos</Button>
                  <Button size="sm" variant="danger" onClick={() => setQcRow({ d: r, hasil: "Tidak lolos" })}><X className="size-3.5" /> Tidak lolos</Button>
                </div>) },
            ]} />
        </Card>
      )}

      {tab === "rak" && (
        <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
          <Card title="Scan lot lalu scan rak">
            <div className="space-y-4">
              <ScanInput label="1. Barcode lot" onScan={(c) => {
                if (!lolosKarantina.some((k) => k.id_lot === c)) return toast(`Lot ${c} tidak ada di karantina lolos QC`, "err");
                setRakLot(c);
              }} autoFocus />
              {rakLot && <p className="text-sm">Lot terpilih: <span className="mono text-accent">{rakLot}</span></p>}
              <ScanInput label="2. Barcode / kode rak" onScan={simpanRak} placeholder="mis. A-01" />
              <p className="text-[11px] text-faint">Rak tersedia: {L.rak.map((r) => r.kode_rak).join(", ")}</p>
            </div>
          </Card>
          <Card pad={false} title="Lot lolos QC menunggu penyimpanan">
            <DataTable rows={lolosKarantina} rowKey={(r) => String(r.id_stok)} empty="Tidak ada lot di karantina."
              onRowClick={(r) => setRakLot(r.id_lot)} selected={rakLot ? lolosKarantina.find((k) => k.id_lot === rakLot)?.id_stok.toString() : null}
              cols={[
                { key: "id_lot", label: "Lot", render: (r) => <span className="mono text-fg">{r.id_lot}</span> },
                { key: "item", label: "Item", render: (r) => L.itemName(r.lot?.id_item) },
                { key: "qty", label: "Qty", num: true, render: (r) => fmtNum(r.qty) },
                { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat) },
              ]} />
          </Card>
        </div>
      )}

      {tab === "retur" && (
        <div className="space-y-5">
          <Card pad={false} title="Lot tidak lolos QC (belum dibuat retur)">
            <DataTable rows={gagal} rowKey={(r) => String(r.id_gr_detail)} empty="Tidak ada lot gagal QC."
              cols={[
                { key: "id_lot", label: "Lot", render: (r) => <span className="mono text-fg">{r.id_lot}</span> },
                { key: "item", label: "Item", render: (r) => L.itemName(r.lot?.id_item) },
                { key: "po", label: "PO", render: (r) => <span className="mono">{r.penerimaan?.id_po}</span> },
                { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat) },
                { key: "catatan_qc", label: "Catatan QC", render: (r) => <span className="text-muted">{r.catatan_qc || "—"}</span> },
                { key: "a", label: "", render: (r) => <div className="text-right"><Button size="sm" onClick={() => { setReturRow(r); setAlasan(r.catatan_qc ?? ""); }}><Undo2 className="size-3.5" /> Buat retur</Button></div> },
              ]} />
          </Card>
          <Card pad={false} title="Dokumen retur vendor">
            <DataTable rows={data?.ret ?? null} rowKey={(r) => r.id_retur} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
              cols={[
                { key: "id_retur", label: "Retur", render: (r) => <span className="mono text-fg">{r.id_retur}</span> },
                { key: "lot", label: "Lot", render: (r) => <span className="mono">{r.penerimaan_detail?.id_lot}</span> },
                { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat) },
                { key: "alasan", label: "Alasan", render: (r) => <div><span className="text-muted">{r.alasan}</span><RejectNote doc={r} /></div> },
                { key: "status_penggantian", label: "Penggantian", render: (r) => <Badge>{r.status_penggantian}</Badge> },
                { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
                { key: "a", label: "", render: (r) => <ApprovalActions tabel="retur_vendor" id={r.id_retur} doc={r} onDone={reload} /> },
              ]} />
          </Card>
        </div>
      )}

      <Modal open={!!recv} onClose={() => setRecv(null)} wide title={`Terima barang ${recv?.id_po ?? ""} · ${recv?.vendor?.nama_vendor ?? ""}`}
        footer={<><Button variant="ghost" onClick={() => setRecv(null)}>Batal</Button><Button variant="primary" loading={busy} onClick={submitRecv}>Simpan penerimaan</Button></>}>
        {recv && (
          <div className="space-y-4">
            <Field label="No. surat jalan vendor" className="max-w-xs"><Input value={sj} onChange={(e) => setSj(e.target.value)} placeholder="SJV-…" /></Field>
            <table className="tbl">
              <thead><tr><th>Item</th><th className="!text-right">Sisa qty</th><th className="!text-right">Sisa berat</th><th>Qty diterima</th><th>Berat timbang (g)</th></tr></thead>
              <tbody>
                {recv.po_detail.map((d) => (
                  <tr key={d.id_po_detail}>
                    <td className="text-fg">{L.itemName(d.id_item)}</td>
                    <td className="num">{fmtNum(d.qty - d.qty_diterima)}</td>
                    <td className="num">{fmtNum(d.berat - d.berat_diterima)}</td>
                    <td><Input type="number" step="0.01" className="!w-28" value={lines[d.id_po_detail]?.qty ?? ""} onChange={(e) => setLines({ ...lines, [d.id_po_detail]: { ...lines[d.id_po_detail], qty: e.target.value } })} /></td>
                    <td><Input type="number" step="0.01" className="!w-32" value={lines[d.id_po_detail]?.berat ?? ""} onChange={(e) => setLines({ ...lines, [d.id_po_detail]: { ...lines[d.id_po_detail], berat: e.target.value } })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[11px] text-faint">Setiap baris yang diisi menjadi satu lot baru (LOT-xxxxxx) berstatus Karantina QC di Gudang Pusat.</p>
          </div>
        )}
      </Modal>

      <Modal open={!!qcRow} onClose={() => setQcRow(null)} title={`Hasil QC ${qcRow?.d.id_lot}: ${qcRow?.hasil}`}
        footer={<><Button variant="ghost" onClick={() => setQcRow(null)}>Batal</Button><Button variant={qcRow?.hasil === "Lolos" ? "success" : "danger"} loading={busy} onClick={submitQc}>Simpan hasil QC</Button></>}>
        <Field label="Catatan inspeksi (kadar, kondisi, dll.)"><Textarea value={qcNote} onChange={(e) => setQcNote(e.target.value)} /></Field>
      </Modal>

      <Modal open={!!returRow} onClose={() => setReturRow(null)} title={`Retur lot ${returRow?.id_lot}`}
        footer={<><Button variant="ghost" onClick={() => setReturRow(null)}>Batal</Button><Button variant="primary" onClick={buatRetur}>Buat & ajukan retur</Button></>}>
        <Field label="Alasan retur (wajib)"><Textarea value={alasan} onChange={(e) => setAlasan(e.target.value)} /></Field>
      </Modal>

      <LabelSheet open={labels.length > 0} onClose={() => setLabels([])} labels={labels} />
    </>
  );
}
