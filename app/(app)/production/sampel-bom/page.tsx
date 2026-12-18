"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { useQueryParam } from "@/lib/use-param";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Textarea, useData, useToast } from "@/components/ui";

type Bom = { id_bom: string; id_item_fg: string | null; id_template: string | null; id_so: string | null; usul_kode_item: string | null; usul_nama_item: string | null;
  usul_kategori: string | null; usul_family: string | null; usul_kelompok: string | null; status_bom: string; versi: number; berat_fg_hitung: number | null;
  toleransi_susut: number; catatan_validasi: string | null; status_persetujuan: string; catatan_tolak: string | null };
type Det = { id_bom_detail: number; id_item_komponen: string; qty: number; berat: number };

export default function SampelBomPage() {
  const toast = useToast();
  const L = useLookups();
  const soParam = useQueryParam("so");
  const { data, loading, reload } = useData(async () => {
    const [bom, tpl, so] = await Promise.all([
      q<Bom>(sb().from("bom").select("*").order("id_bom", { ascending: false })),
      q<{ id_template: string; nama_template: string }>(sb().from("template_bom").select("id_template, nama_template").eq("aktif", true)),
      q<{ id_so: string; so_detail: { deskripsi: string | null; id_item: string | null }[] }>(sb().from("sales_order").select("id_so, so_detail(deskripsi, id_item)").eq("status_persetujuan", "Disetujui").in("status_so", ["Permintaan produksi", "Dijadwalkan"])),
    ]);
    return { bom, tpl, so };
  });
  useRealtime(["bom"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.bom.find((b) => b.id_bom === sel) ?? null;
  const [det, setDet] = useState<Det[]>([]);
  const [nf, setNf] = useState<{ mode: "baru" | "existing"; id_template: string; id_item_fg: string; id_so: string; kode: string; nama: string; kategori: string; family: string; kelompok: string; tol: string } | null>(null);
  const [df, setDf] = useState<{ id_item_komponen: string; qty: string; berat: string } | null>(null);
  const [valid, setValid] = useState("");

  useEffect(() => {
    if (soParam && data) {
      const s = data.so.find((x) => x.id_so === soParam);
      const baru = s?.so_detail.find((d) => !d.id_item);
      setNf({ mode: baru ? "baru" : "existing", id_template: "", id_item_fg: "", id_so: soParam, kode: "", nama: baru?.deskripsi ?? "", kategori: "FG", family: "", kelompok: "", tol: "2" });
    }
  }, [soParam, data]);
  const loadDet = async (id: string) => setDet(await q<Det>(sb().from("bom_detail").select("*").eq("id_bom", id).order("id_bom_detail")));
  useEffect(() => { if (sel) loadDet(sel); setValid(cur?.catatan_validasi ?? ""); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const editable = cur && (cur.status_persetujuan === "Draf" || cur.status_persetujuan === "Ditolak");
  const create = async () => {
    if (!nf) return;
    const { data: id, error } = await sb().rpc("rpc_bom_buat", {
      p_id_template: nf.id_template || null, p_id_item_fg: nf.mode === "existing" ? nf.id_item_fg || null : null, p_id_so: nf.id_so || null,
      p_usul: nf.mode === "baru" ? { kode: nf.kode.toUpperCase(), nama: nf.nama, kategori: nf.kategori, family: nf.family, kelompok: nf.kelompok } : {},
      p_toleransi: Number(nf.tol) || 2,
    });
    if (error) return toast(errMsg(error), "err");
    toast(`${id} dibuat (BOM sementara). Sesuaikan komponen dari hasil sampel.`);
    setNf(null); setSel(id); reload();
  };
  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    const { error } = await p;
    if (error) { toast(errMsg(error), "err"); return false; }
    toast(ok); if (sel) loadDet(sel); reload(); return true;
  };

  return (
    <>
      <PageHeader crumb="Production" title="Sampel & BOM"
        desc="Buat BOM dari template, validasi dengan hasil sampel (berat & komposisi), lalu ajukan sebagai BOM final. Item desain baru otomatis diajukan ke Inventory setelah BOM final disetujui."
        actions={<Button variant="primary" onClick={() => setNf({ mode: "existing", id_template: "", id_item_fg: "", id_so: "", kode: "", nama: "", kategori: "FG", family: "", kelompok: "", tol: "2" })}><Plus className="size-3.5" /> BOM baru</Button>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_480px]">
        <Card pad={false}>
          <DataTable rows={data?.bom ?? null} loading={loading} rowKey={(r) => r.id_bom} selected={sel} onRowClick={(r) => setSel(r.id_bom)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_bom", label: "BOM", render: (r) => <span className="mono text-fg">{r.id_bom}</span> },
              { key: "fg", label: "Item FG", render: (r) => r.id_item_fg ? L.itemName(r.id_item_fg) : <span className="text-violet-300">✦ {r.usul_nama_item}</span> },
              { key: "id_so", label: "SO", render: (r) => <span className="mono text-muted">{r.id_so ?? "—"}</span> },
              { key: "versi", label: "Versi", num: true },
              { key: "berat_fg_hitung", label: "Berat FG (g)", num: true, render: (r) => fmtNum(r.berat_fg_hitung, 3) },
              { key: "toleransi_susut", label: "Tol. susut", num: true, render: (r) => `${fmtNum(r.toleransi_susut)}%` },
              { key: "status_bom", label: "BOM", render: (r) => <Badge>{r.status_bom}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>
        <Card title={cur ? `${cur.id_bom} · v${cur.versi}` : "Detail BOM"} className="xl:sticky xl:top-6 xl:self-start">
          {!cur ? <p className="text-sm text-faint">Pilih BOM.</p> : (
            <div className="space-y-4">
              {!cur.id_item_fg && <div className="rounded-lg border border-violet-400/25 bg-violet-400/[0.06] px-3 py-2 text-xs text-violet-200">Usulan item baru: <b>{cur.usul_nama_item}</b> ({cur.usul_kode_item}, {cur.usul_kategori}, {cur.usul_family}/{cur.usul_kelompok}). Item dibuat & diajukan ke Inventory setelah BOM final disetujui.</div>}
              <div>
                <div className="mb-2 flex items-center justify-between"><p className="text-xs font-medium text-muted">Komponen per 1 pcs</p>
                  {editable && <Button size="sm" onClick={() => setDf({ id_item_komponen: "", qty: "1", berat: "" })}><Plus className="size-3.5" /> Komponen</Button>}</div>
                <table className="tbl"><thead><tr><th>Komponen</th><th>Qty</th><th>Berat</th><th /></tr></thead>
                  <tbody>{det.map((d) => (
                    <tr key={d.id_bom_detail}>
                      <td className="text-fg">{L.itemName(d.id_item_komponen)}</td>
                      <td>{editable ? <Input type="number" step="0.01" className="!w-20" defaultValue={d.qty} onBlur={(e) => Number(e.target.value) !== d.qty && run(sb().from("bom_detail").update({ qty: Number(e.target.value) }).eq("id_bom_detail", d.id_bom_detail), "Qty diperbarui")} /> : fmtNum(d.qty)}</td>
                      <td>{editable ? <Input type="number" step="0.001" className="!w-24" defaultValue={d.berat} onBlur={(e) => Number(e.target.value) !== d.berat && run(sb().from("bom_detail").update({ berat: Number(e.target.value) }).eq("id_bom_detail", d.id_bom_detail), "Berat diperbarui")} /> : `${fmtNum(d.berat, 3)} ${L.item(d.id_item_komponen)?.satuan_2 ?? ""}`}</td>
                      <td className="text-right">{editable && <button className="p-1 text-faint hover:text-rose-300" aria-label="Hapus" onClick={() => run(sb().from("bom_detail").delete().eq("id_bom_detail", d.id_bom_detail), "Komponen dihapus")}><Trash2 className="size-3.5" /></button>}</td>
                    </tr>
                  ))}</tbody></table>
                <p className="mt-2 text-right text-xs text-muted">Berat FG terhitung: <span className="mono text-accent">{fmtNum(cur.berat_fg_hitung, 3)} g</span> (batu karat × 0,2)</p>
              </div>
              <Field label="Catatan validasi sampel">
                <Textarea disabled={!editable} value={valid} onChange={(e) => setValid(e.target.value)} placeholder="Hasil uji sampel: berat aktual, kadar, catatan desain…" />
              </Field>
              {editable && <div className="flex flex-wrap items-end gap-3">
                <Field label="Toleransi susut (%)"><Input type="number" step="0.1" className="!w-24" defaultValue={cur.toleransi_susut} id="tol" /></Field>
                <Button size="sm" onClick={() => run(sb().from("bom").update({ catatan_validasi: valid, toleransi_susut: Number((document.getElementById("tol") as HTMLInputElement).value) || 2 }).eq("id_bom", cur.id_bom), "Validasi tersimpan")}>Simpan validasi</Button>
              </div>}
              <RejectNote doc={cur} />
              <ApprovalActions tabel="bom" id={cur.id_bom} doc={cur} onDone={reload} />
              {cur.status_persetujuan === "Draf" && <p className="text-[11px] text-faint">Mengajukan = mengusulkan BOM sebagai final. Setelah disetujui Kepala Production, status BOM menjadi Final.</p>}
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="bom" id={cur.id_bom} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!nf} onClose={() => setNf(null)} title="BOM baru"
        footer={<><Button variant="ghost" onClick={() => setNf(null)}>Batal</Button><Button variant="primary" onClick={create}>Buat BOM sementara</Button></>}>
        {nf && <div className="grid grid-cols-2 gap-4">
          <Field label="Jenis" className="col-span-2"><Select value={nf.mode} onChange={(e) => setNf({ ...nf, mode: e.target.value as "baru" | "existing" })} options={[{ value: "existing", label: "Item FG yang sudah ada (versi BOM baru)" }, { value: "baru", label: "Desain baru — usulkan item FG baru" }]} /></Field>
          <Field label="Template BOM"><Select placeholder="Tanpa template" value={nf.id_template} onChange={(e) => setNf({ ...nf, id_template: e.target.value })} options={(data?.tpl ?? []).map((t) => ({ value: t.id_template, label: t.nama_template }))} /></Field>
          <Field label="Untuk SO (opsional)"><Select placeholder="—" value={nf.id_so} onChange={(e) => setNf({ ...nf, id_so: e.target.value })} options={(data?.so ?? []).map((s) => ({ value: s.id_so, label: s.id_so }))} /></Field>
          {nf.mode === "existing" ? (
            <Field label="Item FG" className="col-span-2"><Select placeholder="Pilih…" value={nf.id_item_fg} onChange={(e) => setNf({ ...nf, id_item_fg: e.target.value })} options={L.items.filter((i) => i.kategori.startsWith("FG") || i.kategori === "SC").map((i) => ({ value: i.id_item, label: i.nama_item }))} /></Field>
          ) : (<>
            <Field label="Kode item usulan"><Input value={nf.kode} onChange={(e) => setNf({ ...nf, kode: e.target.value })} placeholder="FG-CCN-…" /></Field>
            <Field label="Kategori"><Select value={nf.kategori} onChange={(e) => setNf({ ...nf, kategori: e.target.value })} options={["FG", "SC", "FG+SC"].map((v) => ({ value: v, label: v }))} /></Field>
            <Field label="Nama item usulan" className="col-span-2"><Input value={nf.nama} onChange={(e) => setNf({ ...nf, nama: e.target.value })} /></Field>
            <Field label="Family produk"><Input value={nf.family} onChange={(e) => setNf({ ...nf, family: e.target.value })} placeholder="Emas" /></Field>
            <Field label="Kelompok item"><Input value={nf.kelompok} onChange={(e) => setNf({ ...nf, kelompok: e.target.value })} placeholder="Cincin" /></Field>
          </>)}
          <Field label="Toleransi susut (%)"><Input type="number" step="0.1" value={nf.tol} onChange={(e) => setNf({ ...nf, tol: e.target.value })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!df} onClose={() => setDf(null)} title="Tambah komponen"
        footer={<><Button variant="ghost" onClick={() => setDf(null)}>Batal</Button><Button variant="primary" onClick={async () => {
          if (!df?.id_item_komponen || !cur) return toast("Pilih item", "err");
          if (await run(sb().from("bom_detail").insert({ id_bom: cur.id_bom, id_item_komponen: df.id_item_komponen, qty: Number(df.qty) || 0, berat: Number(df.berat) || 0 }), "Komponen ditambahkan")) setDf(null);
        }}>Tambah</Button></>}>
        {df && <div className="grid grid-cols-2 gap-4">
          <Field label="Item komponen" className="col-span-2"><Select placeholder="Pilih…" value={df.id_item_komponen} onChange={(e) => setDf({ ...df, id_item_komponen: e.target.value })} options={L.items.filter((i) => i.kategori !== "FG").map((i) => ({ value: i.id_item, label: `${i.nama_item} (${i.satuan_2})` }))} /></Field>
          <Field label="Qty"><Input type="number" value={df.qty} onChange={(e) => setDf({ ...df, qty: e.target.value })} /></Field>
          <Field label="Berat"><Input type="number" step="0.001" value={df.berat} onChange={(e) => setDf({ ...df, berat: e.target.value })} /></Field>
        </div>}
      </Modal>
    </>
  );
}
