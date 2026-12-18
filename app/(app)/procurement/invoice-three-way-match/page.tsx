"use client";
import { useEffect, useState } from "react";
import { Plus, Scale } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum, fmtRp } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Textarea, useData, useToast } from "@/components/ui";

type Inv = { id_invoice: string; id_po: string; no_invoice: string; jumlah: number; nilai_seharusnya: number | null; hasil_match: string | null; status_bayar: string; catatan_selisih: string | null; status_persetujuan: string; catatan_tolak: string | null };
type PoD = { id_po_detail: number; id_item: string; qty: number; berat: number; harga: number; qty_diterima: number; berat_diterima: number };

export default function InvoicePage() {
  const toast = useToast();
  const L = useLookups();
  const { data, loading, reload } = useData(async () => {
    const [inv, po] = await Promise.all([
      q<Inv>(sb().from("invoice_vendor").select("*").order("id_invoice", { ascending: false })),
      q<{ id_po: string; vendor: { nama_vendor: string } | null }>(sb().from("po").select("id_po, vendor(nama_vendor)").eq("status_persetujuan", "Disetujui").order("id_po", { ascending: false })),
    ]);
    return { inv, po };
  });
  useRealtime(["invoice_vendor"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.inv.find((i) => i.id_invoice === sel) ?? null;
  const [det, setDet] = useState<PoD[]>([]);
  const [grs, setGrs] = useState<{ id_gr: string; berat: number; hasil_qc: string | null }[]>([]);
  const [nf, setNf] = useState<{ id_po: string; no_invoice: string; jumlah: string } | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!cur) return;
    setNote(cur.catatan_selisih ?? "");
    (async () => {
      setDet(await q<PoD>(sb().from("po_detail").select("*").eq("id_po", cur.id_po)));
      const g = await q<{ id_gr: string; penerimaan_detail: { berat: number; hasil_qc: string | null }[] }>(sb().from("penerimaan").select("id_gr, penerimaan_detail(berat, hasil_qc)").eq("id_po", cur.id_po));
      setGrs(g.flatMap((x) => x.penerimaan_detail.map((d) => ({ id_gr: x.id_gr, ...d }))));
    })();
  }, [cur?.id_invoice, cur?.hasil_match]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async () => {
    if (!nf?.id_po || !nf.no_invoice.trim()) return toast("PO dan nomor invoice wajib", "err");
    const { data: r, error } = await sb().from("invoice_vendor").insert({ id_po: nf.id_po, no_invoice: nf.no_invoice, jumlah: Number(nf.jumlah) || 0 }).select("id_invoice").single();
    if (error) return toast(errMsg(error), "err");
    const m = await sb().rpc("rpc_invoice_match", { p_id_invoice: r.id_invoice });
    toast(`${r.id_invoice} dicatat · three-way match: ${m.data ?? "-"}`);
    setNf(null); setSel(r.id_invoice); reload();
  };
  const match = async () => {
    if (!cur) return;
    const { data: h, error } = await sb().rpc("rpc_invoice_match", { p_id_invoice: cur.id_invoice });
    if (error) return toast(errMsg(error), "err");
    toast(`Hasil three-way match: ${h}`, h === "Cocok" ? "ok" : "err"); reload();
  };
  const saveNote = async () => {
    if (!cur) return;
    const { error } = await sb().from("invoice_vendor").update({ catatan_selisih: note }).eq("id_invoice", cur.id_invoice);
    if (error) return toast(errMsg(error), "err");
    toast("Catatan selisih tersimpan (diteruskan ke vendor)"); reload();
  };
  const editable = cur && (cur.status_persetujuan === "Draf" || cur.status_persetujuan === "Ditolak");

  return (
    <>
      <PageHeader crumb="Procurement" title="Invoice & Three-way Match"
        desc="Cocokkan tagihan vendor dengan PO dan penerimaan barang lolos QC (toleransi 0,5%). Tagihan Cocok diajukan ke Kepala lalu berstatus Siap bayar untuk Finance."
        actions={<Button variant="primary" onClick={() => setNf({ id_po: "", no_invoice: "", jumlah: "" })}><Plus className="size-3.5" /> Catat tagihan</Button>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_480px]">
        <Card pad={false}>
          <DataTable rows={data?.inv ?? null} loading={loading} rowKey={(r) => r.id_invoice} selected={sel} onRowClick={(r) => setSel(r.id_invoice)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_invoice", label: "ID", render: (r) => <span className="mono text-fg">{r.id_invoice}</span> },
              { key: "no_invoice", label: "No. invoice" },
              { key: "id_po", label: "PO", render: (r) => <span className="mono text-muted">{r.id_po}</span> },
              { key: "jumlah", label: "Tagihan", num: true, render: (r) => fmtRp(r.jumlah) },
              { key: "hasil_match", label: "Match", render: (r) => r.hasil_match ? <Badge>{r.hasil_match}</Badge> : "—" },
              { key: "status_bayar", label: "Bayar", render: (r) => <Badge>{r.status_bayar}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>
        <Card title={cur ? `${cur.id_invoice} · ${cur.no_invoice}` : "Three-way match"} className="xl:sticky xl:top-6 xl:self-start"
          actions={cur && editable && <Button size="sm" onClick={match}><Scale className="size-3.5" /> Cocokkan ulang</Button>}>
          {!cur ? <p className="text-sm text-faint">Pilih tagihan.</p> : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  ["PO", fmtRp(det.reduce((a, d) => a + d.harga * d.berat, 0)), "nilai dipesan"],
                  ["Penerimaan", fmtRp(cur.nilai_seharusnya), "lolos QC × harga"],
                  ["Invoice", fmtRp(cur.jumlah), "tagihan vendor"],
                ].map(([k, v, s]) => (
                  <div key={k} className="glass-soft p-3"><p className="text-[11px] text-faint">{k}</p><p className="mono mt-1 text-[13px] text-fg">{v}</p><p className="text-[10px] text-faint">{s}</p></div>
                ))}
              </div>
              {cur.hasil_match && <div className={`rounded-lg border px-3 py-2 text-xs ${cur.hasil_match === "Cocok" ? "border-emerald-400/25 bg-emerald-400/[0.06] text-emerald-200" : "border-rose-400/25 bg-rose-500/[0.08] text-rose-200"}`}>
                {cur.hasil_match === "Cocok" ? "Tagihan cocok dengan PO & penerimaan." : `Selisih ${fmtRp(Number(cur.jumlah) - Number(cur.nilai_seharusnya ?? 0))}. Catat selisih dan teruskan ke vendor.`}
              </div>}
              <table className="tbl"><thead><tr><th>Item</th><th className="!text-right">Dipesan</th><th className="!text-right">Diterima lolos</th><th className="!text-right">Harga/g</th></tr></thead>
                <tbody>{det.map((d) => <tr key={d.id_po_detail}><td className="text-fg">{L.itemName(d.id_item)}</td><td className="num">{fmtNum(d.berat)} g</td><td className="num">{fmtNum(d.berat_diterima)} g</td><td className="num">{fmtRp(d.harga)}</td></tr>)}</tbody></table>
              <p className="text-[11px] text-faint">Penerimaan: {grs.map((g) => `${g.id_gr} ${fmtNum(g.berat)} g (${g.hasil_qc ?? "belum QC"})`).join(" · ") || "—"}</p>
              {cur.hasil_match === "Selisih" && editable && (
                <div className="space-y-2"><Field label="Catatan selisih untuk vendor"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field><Button size="sm" onClick={saveNote}>Simpan catatan</Button></div>
              )}
              <RejectNote doc={cur} />
              <ApprovalActions tabel="invoice_vendor" id={cur.id_invoice} doc={cur} onDone={reload} canSubmit={cur.hasil_match === "Cocok"} />
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="invoice_vendor" id={cur.id_invoice} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>
      <Modal open={!!nf} onClose={() => setNf(null)} title="Catat tagihan vendor"
        footer={<><Button variant="ghost" onClick={() => setNf(null)}>Batal</Button><Button variant="primary" onClick={create}>Simpan & cocokkan</Button></>}>
        {nf && <div className="grid grid-cols-2 gap-4">
          <Field label="PO" className="col-span-2"><Select placeholder="Pilih PO…" value={nf.id_po} onChange={(e) => setNf({ ...nf, id_po: e.target.value })} options={(data?.po ?? []).map((p) => ({ value: p.id_po, label: `${p.id_po} · ${p.vendor?.nama_vendor ?? ""}` }))} /></Field>
          <Field label="No. invoice vendor"><Input value={nf.no_invoice} onChange={(e) => setNf({ ...nf, no_invoice: e.target.value })} /></Field>
          <Field label="Jumlah tagihan (Rp)"><Input type="number" value={nf.jumlah} onChange={(e) => setNf({ ...nf, jumlah: e.target.value })} /></Field>
        </div>}
      </Modal>
    </>
  );
}
