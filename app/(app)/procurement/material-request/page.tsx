"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, XCircle } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtNum, today } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Modal, PageHeader, ReadOnlyNote, Textarea, useData, useToast } from "@/components/ui";

type Mr = { id_mr: string; id_mrp: string | null; id_item: string; sumber: string; qty: number; berat: number; tgl_butuh: string; status_mr: string; catatan: string | null; created_at: string;
  hasil_mrp: { id_so: string; kebutuhan: number; kebutuhan_berat: number } | null; item: { stok_minimum: number } | null };
type StokRow = { qty: number; berat: number; status_stok: string; lot: { id_item: string } | null; lokasi: { tipe: string } | null };
type PoRow = { id_po: string; id_item: string; qty: number; berat: number; qty_diterima: number; berat_diterima: number; po: { status_po: string; status_persetujuan: string } | null };
type Posisi = { sq: number; sb: number; kq: number; kb: number; pq: number; pb: number; po: string[] };

// Bahan tinjauan MR (BPMN "Tinjau MR; cek stok & PO berjalan"): stok gudang + sisa PO yang belum diterima,
// dihitung sama seperti MRP dan pengecekan stok minimum di database.
function posisiItem(stok: StokRow[], pos: PoRow[]) {
  const m = new Map<string, Posisi>();
  const get = (id: string) => { if (!m.has(id)) m.set(id, { sq: 0, sb: 0, kq: 0, kb: 0, pq: 0, pb: 0, po: [] }); return m.get(id)!; };
  for (const s of stok) {
    if (!s.lot || s.lokasi?.tipe !== "Gudang") continue;
    const p = get(s.lot.id_item);
    if (s.status_stok === "Tersedia") { p.sq += Number(s.qty); p.sb += Number(s.berat); }
    else if (s.status_stok === "Karantina QC") { p.kq += Number(s.qty); p.kb += Number(s.berat); }
  }
  for (const d of pos) {
    if (d.po?.status_persetujuan !== "Disetujui" || d.po.status_po === "Ditutup") continue;
    const sq = Math.max(Number(d.qty) - Number(d.qty_diterima), 0), sbr = Math.max(Number(d.berat) - Number(d.berat_diterima), 0);
    if (!sq && !sbr) continue;
    const p = get(d.id_item);
    p.pq += sq; p.pb += sbr;
    if (!p.po.includes(d.id_po)) p.po.push(d.id_po);
  }
  return m;
}

// Kekurangan saat ini. MRP: kebutuhan SO − stok tersedia − PO berjalan.
// Stok minimum: minimum − (stok gudang termasuk karantina QC + PO berjalan), dalam gram.
function kekurangan(r: Mr, p: Posisi | undefined) {
  const x = p ?? { sq: 0, sb: 0, kq: 0, kb: 0, pq: 0, pb: 0, po: [] };
  if (r.sumber === "MRP" && r.hasil_mrp) {
    return { q: Math.max(Number(r.hasil_mrp.kebutuhan) - x.sq - x.pq, 0), b: Math.max(Number(r.hasil_mrp.kebutuhan_berat) - x.sb - x.pb, 0) };
  }
  return { q: 0, b: Math.max(Number(r.item?.stok_minimum ?? 0) - (x.sb + x.kb + x.pb), 0) };
}

const jumlah = (q: number, b: number) => (
  <span className="whitespace-nowrap">{q > 0 && <>{fmtNum(q)} <span className="text-faint">pcs</span> · </>}{fmtNum(b)} <span className="text-faint">g</span></span>
);

export default function MaterialRequestPage() {
  const toast = useToast();
  const router = useRouter();
  const L = useLookups();
  const { data, loading, reload } = useData(() => q<Mr>(sb().from("material_request").select("*, hasil_mrp(id_so, kebutuhan, kebutuhan_berat), item(stok_minimum)").order("tgl_butuh")));
  const posisi = useData(async () => posisiItem(
    await q<StokRow>(sb().from("stok").select("qty, berat, status_stok, lot(id_item), lokasi(tipe)").in("status_stok", ["Tersedia", "Karantina QC"])),
    await q<PoRow>(sb().from("po_detail").select("id_po, id_item, qty, berat, qty_diterima, berat_diterima, po(status_po, status_persetujuan)")),
  ));
  const reloadPosisi = posisi.reload;
  useRealtime(["material_request"], reload);
  useRealtime(["stok", "po"], reloadPosisi);
  const pos = (id: string) => posisi.data?.get(id);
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
        desc="MR masuk otomatis dari MRP Production dan dari stok minimum Inventory. Tinjau stok gudang & PO berjalan, lalu gabungkan MR yang perlu dibeli menjadi Purchase Requisition atau tutup yang sudah tercukupi." />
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
            { key: "stok", label: "Stok gudang", render: (r) => {
              const p = pos(r.id_item);
              if (!p) return <span className="text-faint">{posisi.loading ? "…" : "0 g"}</span>;
              return <div>{jumlah(p.sq, p.sb)}{(p.kq > 0 || p.kb > 0) && <div className="text-[11px] text-faint">+ {fmtNum(p.kb)} g karantina QC</div>}</div>;
            } },
            { key: "po", label: "PO berjalan", render: (r) => {
              const p = pos(r.id_item);
              if (!p || !p.po.length) return <span className="text-faint">—</span>;
              return <div>{jumlah(p.pq, p.pb)}<div className="mono text-[11px] text-faint">{p.po.join(", ")}</div></div>;
            } },
            { key: "saran", label: "Saran", render: (r) => {
              if (r.status_mr !== "Terbuka" || posisi.loading) return null;
              const k = kekurangan(r, pos(r.id_item));
              return k.q > 0 || k.b > 0
                ? <div><Badge tone="amber">Perlu dibeli</Badge><div className="mt-0.5 text-[11px] text-faint">kurang {k.q > 0 ? `${fmtNum(k.q)} pcs · ` : ""}{fmtNum(k.b)} g</div></div>
                : <div><Badge tone="green">Cukup, bisa ditutup</Badge><div className="mt-0.5 text-[11px] text-faint">stok + PO sudah memenuhi</div></div>;
            } },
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
