"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase/client";
import { daysBetween, errMsg, fmtDate, fmtDateTime, fmtNum, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, ReadOnlyNote, Stat, Tabs, useData, useToast } from "@/components/ui";

type Gr = { id_gr: string; tgl_terima: string; no_surat_jalan_vendor: string | null; penerimaan_detail: { id_lot: string; berat: number; hasil_qc: string | null }[] };
type Po = { id_po: string; tgl_po: string; tgl_kirim: string; eta: string | null; status_po: string; vendor: { nama_vendor: string } | null;
  po_detail: { id_item: string; berat: number; berat_diterima: number }[]; penerimaan: Gr[] };
type Ret = { id_retur: string; qty: number; berat: number; alasan: string; status_penggantian: string; status_persetujuan: string;
  penerimaan_detail: { id_lot: string; lot: { id_item: string } | null; penerimaan: { id_po: string } | null } | null };

export default function PemantauanPage() {
  const toast = useToast();
  const L = useLookups();
  const [tab, setTab] = useState<"po" | "retur">("po");
  const { data, reload } = useData(async () => {
    const c = sb();
    const [po, ret] = await Promise.all([
      q<Po>(c.from("po").select("id_po, tgl_po, tgl_kirim, eta, status_po, vendor(nama_vendor), po_detail(id_item, berat, berat_diterima), penerimaan(id_gr, tgl_terima, no_surat_jalan_vendor, penerimaan_detail(id_lot, berat, hasil_qc))")
        .eq("status_persetujuan", "Disetujui").order("eta")),
      q<Ret>(c.from("retur_vendor").select("*, penerimaan_detail(id_lot, lot(id_item), penerimaan(id_po))").order("id_retur", { ascending: false })),
    ]);
    return { po, ret };
  });
  useRealtime(["po", "retur_vendor"], reload);
  const [eta, setEta] = useState<{ po: Po; val: string } | null>(null);

  const status = (p: Po) => {
    if (p.status_po === "Ditutup") return "Ditutup";
    const e = p.eta ?? p.tgl_kirim;
    if (e < today()) return "Terlambat";
    if (daysBetween(today(), e) <= 2) return "Mendekati due date";
    return "Tepat waktu";
  };
  const saveEta = async () => {
    if (!eta) return;
    const { error } = await sb().rpc("rpc_po_eta", { p_id_po: eta.po.id_po, p_eta: eta.val });
    if (error) return toast(errMsg(error), "err");
    toast(`ETA ${eta.po.id_po} diperbarui. Production & Inventory diberi tahu.`);
    setEta(null); reload();
  };
  const ganti = async (r: Ret, s: string) => {
    const { error } = await sb().rpc("rpc_retur_penggantian", { p_id_retur: r.id_retur, p_status: s });
    if (error) return toast(errMsg(error), "err");
    toast(`${r.id_retur}: ${s}`); reload();
  };
  const open = (data?.po ?? []).filter((p) => p.status_po !== "Ditutup");

  return (
    <>
      <PageHeader crumb="Procurement" title="Pemantauan PO & Retur"
        desc="Pantau PO berjalan terhadap ETA, perbarui ETA (otomatis diteruskan ke Production & Inventory), lihat penerimaan, dan tindak lanjuti retur vendor." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="PO berjalan" value={open.length} />
        <Stat label="Terlambat" value={open.filter((p) => status(p) === "Terlambat").length} tone="red" />
        <Stat label="Mendekati due date" value={open.filter((p) => status(p) === "Mendekati due date").length} tone="amber" />
        <Stat label="Retur belum diganti" value={(data?.ret ?? []).filter((r) => r.status_persetujuan === "Disetujui" && r.status_penggantian !== "Diganti").length} tone="amber" />
      </div>
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "po", label: "Status PO" }, { value: "retur", label: "Retur vendor", count: data?.ret.length }]} /></div>
      {tab === "po" ? (
        <Card pad={false}>
          <DataTable rows={data?.po.map((p) => ({ ...p, _st: status(p) })) ?? null} rowKey={(r) => r.id_po} statusKey="_st"
            statusOptions={["Terlambat", "Mendekati due date", "Tepat waktu", "Ditutup"].map((v) => ({ value: v, label: v }))}
            cols={[
              { key: "id_po", label: "PO", render: (r) => <span className="mono text-fg">{r.id_po}</span> },
              { key: "vendor", label: "Vendor", render: (r) => r.vendor?.nama_vendor },
              { key: "item", label: "Item", render: (r) => <span className="text-muted">{r.po_detail.map((d) => L.itemName(d.id_item)).join(", ")}</span> },
              { key: "terima", label: "Diterima (g)", num: true, render: (r) => `${fmtNum(r.po_detail.reduce((a, d) => a + Number(d.berat_diterima), 0))} / ${fmtNum(r.po_detail.reduce((a, d) => a + Number(d.berat), 0))}` },
              { key: "eta", label: "ETA", render: (r) => fmtDate(r.eta ?? r.tgl_kirim) },
              { key: "gr", label: "Penerimaan", render: (r) => <span className="text-xs text-muted">{r.penerimaan.map((g) => `${g.id_gr} (${fmtDateTime(g.tgl_terima)})`).join(", ") || "—"}</span> },
              { key: "status_po", label: "Status PO", render: (r) => <Badge>{r.status_po}</Badge> },
              { key: "_st", label: "Ketepatan", render: (r) => <Badge>{r._st}</Badge> },
              { key: "a", label: "", render: (r) => r.status_po !== "Ditutup" && <Button size="sm" variant="ghost" onClick={() => setEta({ po: r, val: r.eta ?? r.tgl_kirim })}>Ubah ETA</Button> },
            ]} />
        </Card>
      ) : (
        <Card pad={false}>
          <div className="px-4 pt-3"><ReadOnlyNote>Retur dibuat & disetujui oleh Inventory. Procurement memperbarui status penggantian.</ReadOnlyNote></div>
          <DataTable rows={data?.ret ?? null} rowKey={(r) => r.id_retur} statusKey="status_penggantian" statusOptions={["Belum diserahkan", "Diserahkan ke vendor", "Penggantian diminta", "Diganti"].map((v) => ({ value: v, label: v }))}
            cols={[
              { key: "id_retur", label: "Retur", render: (r) => <span className="mono text-fg">{r.id_retur}</span> },
              { key: "po", label: "PO", render: (r) => <span className="mono">{r.penerimaan_detail?.penerimaan?.id_po}</span> },
              { key: "lot", label: "Lot / item", render: (r) => <span>{r.penerimaan_detail?.id_lot} · {L.itemName(r.penerimaan_detail?.lot?.id_item)}</span> },
              { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat) },
              { key: "alasan", label: "Alasan", render: (r) => <span className="text-muted">{r.alasan}</span> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
              { key: "status_penggantian", label: "Penggantian", render: (r) => <Badge>{r.status_penggantian}</Badge> },
              { key: "a", label: "", render: (r) => r.status_persetujuan === "Disetujui" && (
                <div className="flex justify-end gap-1.5">
                  {r.status_penggantian === "Diserahkan ke vendor" && <Button size="sm" onClick={() => ganti(r, "Penggantian diminta")}>Minta ganti</Button>}
                  {r.status_penggantian === "Penggantian diminta" && <Button size="sm" variant="success" onClick={() => ganti(r, "Diganti")}>Sudah diganti</Button>}
                </div>) },
            ]} />
        </Card>
      )}
      <Modal open={!!eta} onClose={() => setEta(null)} title={`Perbarui ETA ${eta?.po.id_po}`}
        footer={<><Button variant="ghost" onClick={() => setEta(null)}>Batal</Button><Button variant="primary" onClick={saveEta}>Simpan ETA</Button></>}>
        {eta && <Field label="ETA baru dari vendor"><Input type="date" value={eta.val} onChange={(e) => setEta({ ...eta, val: e.target.value })} /></Field>}
      </Modal>
    </>
  );
}
