"use client";
import { useState } from "react";
import { Plus, FileText, Printer } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { addDays, errMsg, fmtDate, fmtNum, fmtRp, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Tabs, cn, useData, useToast } from "@/components/ui";

type Vendor = { id_vendor: string; nama_vendor: string; aktif: boolean };
type Rfq = { id_rfq: string; id_pr: string; id_vendor: string; harga_penawaran: number; leadtime_penawaran: number; tgl_rfq: string };
type Pr = { id_pr: string; tgl_pr: string; pr_detail: { id_pr_detail: number; id_item: string; qty: number; berat: number }[]; po: { id_po: string; status_persetujuan: string }[] };
type PoD = { id_po_detail: number; id_item: string; qty: number; berat: number; harga: number };
type Po = { id_po: string; id_pr: string; id_vendor: string; tgl_po: string; tgl_kirim: string; eta: string | null; status_po: string | null; status_persetujuan: string; catatan_tolak: string | null; po_detail: PoD[] };

export default function RfqPoPage() {
  const toast = useToast();
  const L = useLookups();
  const [tab, setTab] = useState<"rfq" | "po">("rfq");
  const { data, reload } = useData(async () => {
    const c = sb();
    const [pr, rfq, po, ven, hv] = await Promise.all([
      q<Pr>(c.from("pr").select("id_pr, tgl_pr, pr_detail(*), po(id_po, status_persetujuan)").eq("status_persetujuan", "Disetujui").order("id_pr", { ascending: false })),
      q<Rfq>(c.from("rfq").select("*").order("tgl_rfq", { ascending: false })),
      q<Po>(c.from("po").select("*, po_detail(*)").order("id_po", { ascending: false })),
      q<Vendor>(c.from("vendor").select("id_vendor, nama_vendor, aktif").order("id_vendor")),
      q<{ id_vendor: string; id_item: string; harga: number; leadtime_standar: number; leadtime_aktual: number | null }>(c.from("harga_vendor").select("id_vendor, id_item, harga, leadtime_standar, leadtime_aktual")),
    ]);
    return { pr, rfq, po, ven, hv };
  });
  useRealtime(["po", "pr"], reload);
  const vName = (id: string) => data?.ven.find((v) => v.id_vendor === id)?.nama_vendor ?? id;
  const [selPr, setSelPr] = useState<string | null>(null);
  const [rf, setRf] = useState<{ id_vendor: string; harga: string; lt: string } | null>(null);
  const [pf, setPf] = useState<{ id_vendor: string; tgl: string } | null>(null);
  const [selPo, setSelPo] = useState<string | null>(null);
  const [print, setPrint] = useState<Po | null>(null);
  const [busy, setBusy] = useState(false);

  const pr = data?.pr.find((p) => p.id_pr === selPr);
  const prRfq = (data?.rfq ?? []).filter((r) => r.id_pr === selPr);
  const po = data?.po.find((p) => p.id_po === selPo) ?? null;
  const openPr = (data?.pr ?? []).filter((p) => !p.po.some((x) => x.status_persetujuan !== "Ditolak"));

  const saveRfq = async () => {
    if (!rf || !pr || !rf.id_vendor) return toast("Pilih vendor", "err");
    const { error } = await sb().from("rfq").insert({ id_pr: pr.id_pr, id_vendor: rf.id_vendor, harga_penawaran: Number(rf.harga) || 0, leadtime_penawaran: Number(rf.lt) || 0 });
    if (error) return toast(errMsg(error), "err");
    toast("Penawaran vendor dicatat"); setRf(null); reload();
  };
  const buatPo = async () => {
    if (!pf || !pr || !pf.id_vendor) return toast("Pilih vendor", "err");
    setBusy(true);
    const { data: id, error } = await sb().rpc("rpc_po_buat", { p_id_pr: pr.id_pr, p_id_vendor: pf.id_vendor, p_tgl_kirim: pf.tgl });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`${id} dibuat sebagai Draf. Ajukan untuk persetujuan.`);
    setPf(null); setTab("po"); setSelPo(id); reload();
  };
  const totalPo = (p: Po) => p.po_detail.reduce((a, d) => a + Number(d.harga) * Number(d.berat), 0);
  const best = prRfq.length ? prRfq.reduce((a, b) => (b.harga_penawaran < a.harga_penawaran ? b : a)) : null;

  return (
    <>
      <PageHeader crumb="Procurement" title="RFQ & Purchase Order"
        desc="Bandingkan penawaran vendor untuk PR yang disetujui, pilih vendor, lalu buat PO. PO berlaku setelah disetujui Kepala Procurement." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "rfq", label: "PR siap RFQ", count: openPr.length }, { value: "po", label: "Purchase Order", count: data?.po.filter((p) => p.status_persetujuan === "Menunggu persetujuan").length }]} /></div>

      {tab === "rfq" ? (
        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          <Card pad={false} title="PR disetujui">
            {!openPr.length ? <Empty>Tidak ada PR yang menunggu PO.</Empty> : (
              <ul className="divide-y divide-white/[0.05]">{openPr.map((p) => (
                <li key={p.id_pr}><button onClick={() => setSelPr(p.id_pr)} className={cn("w-full px-5 py-3 text-left hover:bg-white/[0.03]", selPr === p.id_pr && "bg-emerald-400/[0.06]")}>
                  <p className="mono text-[13px] text-fg">{p.id_pr}</p>
                  <p className="mt-0.5 text-xs text-muted">{p.pr_detail.map((d) => `${L.itemName(d.id_item)} ${fmtNum(d.berat)} g`).join(", ")}</p>
                </button></li>
              ))}</ul>
            )}
          </Card>
          <Card title={pr ? `Penawaran untuk ${pr.id_pr}` : "Penawaran vendor"}
            actions={pr && <>
              <Button size="sm" onClick={() => setRf({ id_vendor: "", harga: "", lt: "" })}><Plus className="size-3.5" /> Catat penawaran</Button>
              <Button size="sm" variant="primary" onClick={() => setPf({ id_vendor: best?.id_vendor ?? "", tgl: addDays(today(), best?.leadtime_penawaran ?? 7) })}><FileText className="size-3.5" /> Buat PO</Button>
            </>}>
            {!pr ? <p className="text-sm text-faint">Pilih PR di kiri.</p> : (
              <div className="space-y-5">
                <div>
                  <p className="mb-2 text-xs font-medium text-muted">Penawaran (RFQ) diterima</p>
                  {!prRfq.length ? <p className="text-xs text-faint">Belum ada penawaran. Bila kosong, harga PO memakai daftar harga vendor.</p> : (
                    <table className="tbl"><thead><tr><th>Vendor</th><th className="!text-right">Harga/g</th><th className="!text-right">Leadtime</th><th>Tanggal</th><th /></tr></thead>
                      <tbody>{prRfq.map((r) => (
                        <tr key={r.id_rfq}><td className="text-fg">{vName(r.id_vendor)}</td><td className="num">{fmtRp(r.harga_penawaran)}</td><td className="num">{r.leadtime_penawaran} hr</td><td>{fmtDate(r.tgl_rfq)}</td>
                          <td>{best?.id_rfq === r.id_rfq && <Badge tone="green">Termurah</Badge>}</td></tr>
                      ))}</tbody></table>
                  )}
                </div>
                <div>
                  <p className="mb-2 text-xs font-medium text-muted">Referensi daftar harga vendor</p>
                  <table className="tbl"><thead><tr><th>Item</th><th>Vendor</th><th className="!text-right">Harga/g</th><th className="!text-right">LT std / aktual</th></tr></thead>
                    <tbody>{pr.pr_detail.flatMap((d) => (data?.hv ?? []).filter((h) => h.id_item === d.id_item).map((h) => (
                      <tr key={d.id_pr_detail + h.id_vendor}><td className="text-fg">{L.itemName(d.id_item)}</td><td>{vName(h.id_vendor)}</td><td className="num">{fmtRp(h.harga)}</td><td className="num">{h.leadtime_standar} / {h.leadtime_aktual != null ? fmtNum(h.leadtime_aktual, 1) : "—"} hr</td></tr>
                    )))}</tbody></table>
                </div>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
          <Card pad={false}>
            <DataTable rows={data?.po ?? null} rowKey={(r) => r.id_po} selected={selPo} onRowClick={(r) => setSelPo(r.id_po)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
              cols={[
                { key: "id_po", label: "PO", render: (r) => <span className="mono text-fg">{r.id_po}</span> },
                { key: "vendor", label: "Vendor", render: (r) => vName(r.id_vendor) },
                { key: "id_pr", label: "PR", render: (r) => <span className="mono text-muted">{r.id_pr}</span> },
                { key: "total", label: "Nilai", num: true, render: (r) => fmtRp(totalPo(r)) },
                { key: "tgl_kirim", label: "Kirim", render: (r) => fmtDate(r.tgl_kirim) },
                { key: "status_po", label: "Status PO", render: (r) => r.status_po ? <Badge>{r.status_po}</Badge> : <span className="text-faint">—</span> },
                { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
              ]} />
          </Card>
          <Card title={po ? `${po.id_po} · ${vName(po.id_vendor)}` : "Detail PO"} className="xl:sticky xl:top-6 xl:self-start"
            actions={po && <Button size="sm" variant="ghost" onClick={() => setPrint(po)}><Printer className="size-3.5" /> Cetak</Button>}>
            {!po ? <p className="text-sm text-faint">Pilih PO.</p> : (
              <div className="space-y-4">
                <table className="tbl"><thead><tr><th>Item</th><th className="!text-right">Berat</th><th className="!text-right">Harga/g</th><th className="!text-right">Subtotal</th></tr></thead>
                  <tbody>{po.po_detail.map((d) => (
                    <tr key={d.id_po_detail}><td className="text-fg">{L.itemName(d.id_item)}</td><td className="num">{fmtNum(d.berat)} g</td><td className="num">{fmtRp(d.harga)}</td><td className="num">{fmtRp(d.harga * d.berat)}</td></tr>
                  ))}</tbody></table>
                <p className="text-right text-sm">Total <span className="mono font-semibold text-accent">{fmtRp(totalPo(po))}</span></p>
                <RejectNote doc={po} />
                <ApprovalActions tabel="po" id={po.id_po} doc={po} onDone={reload} />
                <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="po" id={po.id_po} refreshKey={po.status_persetujuan} /></div>
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal open={!!rf} onClose={() => setRf(null)} title="Catat penawaran vendor"
        footer={<><Button variant="ghost" onClick={() => setRf(null)}>Batal</Button><Button variant="primary" onClick={saveRfq}>Simpan</Button></>}>
        {rf && <div className="grid grid-cols-2 gap-4">
          <Field label="Vendor" className="col-span-2"><Select placeholder="Pilih vendor…" value={rf.id_vendor} onChange={(e) => setRf({ ...rf, id_vendor: e.target.value })} options={(data?.ven ?? []).filter((v) => v.aktif).map((v) => ({ value: v.id_vendor, label: v.nama_vendor }))} /></Field>
          <Field label="Harga penawaran per g (Rp)"><Input type="number" value={rf.harga} onChange={(e) => setRf({ ...rf, harga: e.target.value })} /></Field>
          <Field label="Leadtime (hari)"><Input type="number" value={rf.lt} onChange={(e) => setRf({ ...rf, lt: e.target.value })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!pf} onClose={() => setPf(null)} title={`Buat PO dari ${pr?.id_pr ?? ""}`}
        footer={<><Button variant="ghost" onClick={() => setPf(null)}>Batal</Button><Button variant="primary" loading={busy} onClick={buatPo}>Buat PO (Draf)</Button></>}>
        {pf && <div className="grid grid-cols-2 gap-4">
          <Field label="Vendor terpilih" className="col-span-2"><Select placeholder="Pilih vendor…" value={pf.id_vendor} onChange={(e) => setPf({ ...pf, id_vendor: e.target.value })} options={(data?.ven ?? []).filter((v) => v.aktif).map((v) => ({ value: v.id_vendor, label: v.nama_vendor }))} /></Field>
          <Field label="Tanggal kirim / ETA" hint="Harga diambil dari RFQ vendor ini, atau daftar harga vendor."><Input type="date" value={pf.tgl} onChange={(e) => setPf({ ...pf, tgl: e.target.value })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!print} onClose={() => setPrint(null)} wide title={`Purchase Order ${print?.id_po ?? ""}`}
        footer={<><Button variant="ghost" onClick={() => setPrint(null)}>Tutup</Button><Button variant="primary" onClick={() => window.print()}>Cetak</Button></>}>
        {print && (
          <div className="rounded-lg bg-white p-6 text-[13px] text-black">
            <p className="text-lg font-bold">PT Megah Abadi — Purchase Order</p>
            <div className="mt-3 grid grid-cols-2 gap-1 text-xs"><p><b>No. PO:</b> {print.id_po}</p><p><b>Tanggal:</b> {fmtDate(print.tgl_po)}</p><p><b>Vendor:</b> {vName(print.id_vendor)}</p><p><b>Tgl kirim:</b> {fmtDate(print.tgl_kirim)}</p><p><b>Status:</b> {print.status_persetujuan}</p></div>
            <table className="mt-4 w-full text-xs"><thead><tr className="border-b border-black text-left"><th>Item</th><th>Qty</th><th>Berat (g)</th><th>Harga/g</th><th>Subtotal</th></tr></thead>
              <tbody>{print.po_detail.map((d) => <tr key={d.id_po_detail} className="border-b border-zinc-300"><td className="py-1">{L.itemName(d.id_item)}</td><td>{fmtNum(d.qty)}</td><td>{fmtNum(d.berat)}</td><td>{fmtRp(d.harga)}</td><td>{fmtRp(d.harga * d.berat)}</td></tr>)}</tbody></table>
            <p className="mt-3 text-right font-semibold">Total {fmtRp(totalPo(print))}</p>
          </div>
        )}
      </Modal>
    </>
  );
}
