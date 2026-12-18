"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, XCircle } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtNum, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Modal, PageHeader, ReadOnlyNote, Textarea, useData, useToast } from "@/components/ui";

type Mr = { id_mr: string; id_mrp: string | null; id_item: string; sumber: string; qty: number; berat: number; tgl_butuh: string; status_mr: string; catatan: string | null; created_at: string; hasil_mrp: { id_so: string } | null };

export default function MaterialRequestPage() {
  const toast = useToast();
  const router = useRouter();
  const L = useLookups();
  const { data, loading, reload } = useData(() => q<Mr>(sb().from("material_request").select("*, hasil_mrp(id_so)").order("tgl_butuh")));
  useRealtime(["material_request"], reload);
  const [pick, setPick] = useState<string[]>([]);
  const [tutup, setTutup] = useState<Mr | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const buatPr = async () => {
    setBusy(true);
    const { data: id, error } = await sb().rpc("rpc_pr_buat", { p_mr_ids: pick });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`${id} dibuat dari ${pick.length} MR. Ajukan untuk persetujuan.`);
    setPick([]);
    router.push("/procurement/purchase-requisition");
  };
  const doTutup = async () => {
    if (!tutup || !note.trim()) return toast("Catatan wajib diisi", "err");
    const { error } = await sb().rpc("rpc_mr_tutup", { p_id_mr: tutup.id_mr, p_catatan: note });
    if (error) return toast(errMsg(error), "err");
    toast(`${tutup.id_mr} ditutup`);
    setTutup(null); setNote(""); reload();
  };

  return (
    <>
      <PageHeader crumb="Procurement" title="Material Request"
        desc="MR masuk otomatis dari MRP Production dan dari stok minimum Inventory. Pilih MR terbuka lalu gabungkan menjadi Purchase Requisition." />
      <Card pad={false}>
        <div className="px-4 pt-3"><ReadOnlyNote>MR dibuat oleh sistem (MRP & stok minimum). Procurement hanya memproses menjadi PR atau menutup MR.</ReadOnlyNote></div>
        <DataTable rows={data} loading={loading} rowKey={(r) => r.id_mr} statusKey="status_mr" statusOptions={["Terbuka", "Diproses menjadi PR", "Ditutup"].map((v) => ({ value: v, label: v }))}
          toolbar={<Button variant="primary" size="sm" disabled={!pick.length} loading={busy} onClick={buatPr}><FilePlus2 className="size-3.5" /> Buat PR ({pick.length})</Button>}
          cols={[
            { key: "pick", label: "", render: (r) => r.status_mr === "Terbuka" && (
              <input type="checkbox" aria-label={`Pilih ${r.id_mr}`} className="size-4 accent-emerald-400" checked={pick.includes(r.id_mr)}
                onChange={(e) => setPick(e.target.checked ? [...pick, r.id_mr] : pick.filter((x) => x !== r.id_mr))} />) },
            { key: "id_mr", label: "MR", render: (r) => <span className="mono text-fg">{r.id_mr}</span> },
            { key: "item", label: "Material", render: (r) => <span className="text-fg">{L.itemName(r.id_item)}</span> },
            { key: "sumber", label: "Sumber", render: (r) => <div><Badge tone={r.sumber === "MRP" ? "violet" : "blue"}>{r.sumber}</Badge>{r.hasil_mrp?.id_so && <span className="ml-1.5 mono text-[11px] text-faint">{r.hasil_mrp.id_so}</span>}</div> },
            { key: "qty", label: "Qty", num: true, render: (r) => fmtNum(r.qty) },
            { key: "berat", label: "Berat (g)", num: true, render: (r) => fmtNum(r.berat) },
            { key: "tgl_butuh", label: "Tgl butuh", render: (r) => <span className={r.status_mr === "Terbuka" && r.tgl_butuh < today() ? "text-rose-300" : ""}>{fmtDate(r.tgl_butuh)}</span> },
            { key: "status_mr", label: "Status", render: (r) => <Badge>{r.status_mr}</Badge> },
            { key: "catatan", label: "Catatan", render: (r) => <span className="text-xs text-faint">{r.catatan ?? ""}</span> },
            { key: "a", label: "", render: (r) => r.status_mr === "Terbuka" && <Button size="sm" variant="ghost" onClick={() => setTutup(r)}><XCircle className="size-3.5" /> Tutup</Button> },
          ]} />
      </Card>
      <Modal open={!!tutup} onClose={() => setTutup(null)} title={`Tutup ${tutup?.id_mr}`}
        footer={<><Button variant="ghost" onClick={() => setTutup(null)}>Batal</Button><Button variant="danger" onClick={doTutup}>Tutup MR</Button></>}>
        <Field label="Alasan penutupan (dikirim ke Production)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Modal>
    </>
  );
}
