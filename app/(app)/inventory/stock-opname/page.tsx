"use client";
import { useEffect, useState } from "react";
import { Plus, Save } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { ScanInput } from "@/components/scan";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, cn, useData, useToast } from "@/components/ui";

type Op = { id_opname: string; id_lokasi: string; periode: string; diposting: boolean; status_persetujuan: string; catatan_tolak: string | null };
type Det = { id_opname_detail: number; id_lot: string; id_rak: string | null; qty_sistem: number; berat_sistem: number; qty_fisik: number | null; berat_fisik: number | null; selisih: number | null; selisih_qty: number | null; alasan_penyesuaian: string | null; lot: { id_item: string } | null };

export default function StockOpnamePage() {
  const toast = useToast();
  const L = useLookups();
  const { data, loading, reload } = useData(() => q<Op>(sb().from("stock_opname").select("*").order("id_opname", { ascending: false })));
  useRealtime(["stock_opname"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.find((o) => o.id_opname === sel) ?? null;
  const [rows, setRows] = useState<Det[]>([]);
  const [dirty, setDirty] = useState<Set<number>>(new Set());
  const [hl, setHl] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [lok, setLok] = useState("LOK-001");
  const [periode, setPeriode] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);

  const loadDet = async (id: string) => {
    const d = await q<Det>(sb().from("opname_detail").select("*, lot(id_item)").eq("id_opname", id).order("id_lot"));
    setRows(d); setDirty(new Set());
  };
  useEffect(() => { if (sel) loadDet(sel); }, [sel]);

  const editable = cur && (cur.status_persetujuan === "Draf" || cur.status_persetujuan === "Ditolak");
  const upd = (i: number, patch: Partial<Det>) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDirty(new Set(dirty).add(rows[i].id_opname_detail));
  };
  const save = async () => {
    setBusy(true);
    for (const r of rows.filter((x) => dirty.has(x.id_opname_detail))) {
      const { error } = await sb().from("opname_detail").update({ qty_fisik: r.qty_fisik, berat_fisik: r.berat_fisik, alasan_penyesuaian: r.alasan_penyesuaian || null }).eq("id_opname_detail", r.id_opname_detail);
      if (error) { setBusy(false); return toast(errMsg(error), "err"); }
    }
    setBusy(false);
    toast("Hasil hitung fisik tersimpan");
    if (sel) loadDet(sel);
  };
  const create = async () => {
    setBusy(true);
    const { data: id, error } = await sb().rpc("rpc_opname_buat", { p_id_lokasi: lok, p_periode: periode });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`Opname ${id} dibuat dengan snapshot stok sistem`);
    setNewOpen(false); setSel(id); reload();
  };
  const scan = (code: string) => {
    const i = rows.findIndex((r) => r.id_lot === code);
    if (i < 0) return toast(`Lot ${code} tidak ada dalam daftar opname lokasi ini`, "err");
    setHl(code);
    if (rows[i].qty_fisik == null) upd(i, { qty_fisik: rows[i].qty_sistem, berat_fisik: rows[i].berat_sistem });
    document.getElementById("op-" + code)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const counted = rows.filter((r) => r.qty_fisik != null && r.berat_fisik != null).length;
  const diff = (r: Det) => r.berat_fisik == null ? null : +(Number(r.berat_fisik) - r.berat_sistem).toFixed(3);
  const diffQ = (r: Det) => r.qty_fisik == null ? null : +(Number(r.qty_fisik) - r.qty_sistem).toFixed(3);

  return (
    <>
      <PageHeader crumb="Inventory" title="Stock Opname"
        desc="Hitung fisik stok per lokasi (bulanan). Selisih qty/berat wajib diberi alasan; penyesuaian diposting setelah disetujui Kepala Inventory."
        actions={<Button variant="primary" onClick={() => setNewOpen(true)}><Plus className="size-3.5" /> Opname baru</Button>} />
      <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
        <Card pad={false} title="Dokumen opname">
          <DataTable rows={data} loading={loading} rowKey={(r) => r.id_opname} selected={sel} onRowClick={(r) => setSel(r.id_opname)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_opname", label: "Opname", render: (r) => <div><p className="mono text-fg">{r.id_opname}</p><p className="text-[11px] text-faint">{L.lokName(r.id_lokasi)} · {r.periode}</p></div> },
              { key: "status_persetujuan", label: "Status", render: (r) => <div className="space-y-1"><Badge>{r.status_persetujuan}</Badge>{r.diposting && <div><Badge tone="green">Diposting</Badge></div>}</div> },
            ]} />
        </Card>
        <Card title={cur ? `${cur.id_opname} · ${L.lokName(cur.id_lokasi)} · ${cur.periode}` : "Detail opname"}
          actions={cur && <>
            {editable && <Button size="sm" disabled={!dirty.size} loading={busy} onClick={save}><Save className="size-3.5" /> Simpan</Button>}
            <ApprovalActions tabel="stock_opname" id={cur.id_opname} doc={cur} canSubmit={!dirty.size} onDone={reload} />
          </>}>
          {!cur ? <p className="text-sm text-faint">Pilih dokumen opname atau buat yang baru.</p> : (
            <div className="space-y-4">
              <RejectNote doc={cur} />
              {editable && <ScanInput onScan={scan} placeholder="Scan barcode lot untuk menghitung…" />}
              <p className="text-xs text-faint">{counted} / {rows.length} lot dihitung · {rows.filter((r) => (diff(r) ?? 0) !== 0 || (diffQ(r) ?? 0) !== 0).length} lot selisih</p>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Lot</th><th>Item</th><th>Rak</th><th className="!text-right">Sistem</th><th>Qty fisik</th><th>Berat fisik</th><th className="!text-right">Selisih</th><th>Alasan</th></tr></thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const d = diff(r), dq = diffQ(r);
                      const beda = (d ?? 0) !== 0 || (dq ?? 0) !== 0;
                      return (
                        <tr key={r.id_opname_detail} id={"op-" + r.id_lot} className={cn(hl === r.id_lot && "!bg-emerald-400/[0.07]")}>
                          <td className="mono text-fg">{r.id_lot}</td>
                          <td>{L.itemName(r.lot?.id_item)}</td>
                          <td className="text-muted">{L.rakName(r.id_rak)}</td>
                          <td className="num">{fmtNum(r.qty_sistem)} / {fmtNum(r.berat_sistem)} g</td>
                          <td><Input disabled={!editable} type="number" step="0.01" className="!w-20" value={r.qty_fisik ?? ""} onChange={(e) => upd(i, { qty_fisik: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                          <td><Input disabled={!editable} type="number" step="0.001" className="!w-24" value={r.berat_fisik ?? ""} onChange={(e) => upd(i, { berat_fisik: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                          <td className={cn("num", beda ? "text-rose-300" : "text-faint")}>{d == null ? "—" : `${dq! > 0 ? "+" : ""}${fmtNum(dq)} / ${d > 0 ? "+" : ""}${fmtNum(d, 3)} g`}</td>
                          <td><Input disabled={!editable || !beda} className={cn("!w-40", beda && !r.alasan_penyesuaian && "!border-rose-400/40")} value={r.alasan_penyesuaian ?? ""} placeholder={beda ? "Wajib diisi" : ""} onChange={(e) => upd(i, { alasan_penyesuaian: e.target.value })} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="stock_opname" id={cur.id_opname} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Opname baru"
        footer={<><Button variant="ghost" onClick={() => setNewOpen(false)}>Batal</Button><Button variant="primary" loading={busy} onClick={create}>Buat & ambil snapshot</Button></>}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Lokasi"><Select value={lok} onChange={(e) => setLok(e.target.value)} options={L.lokasi.map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }))} /></Field>
          <Field label="Periode (bulan)"><Input type="month" value={periode} onChange={(e) => setPeriode(e.target.value)} /></Field>
        </div>
      </Modal>
    </>
  );
}
