"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2, Pencil } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { CsvImport, angka, cariItem } from "@/components/csv-import";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, useData, useToast } from "@/components/ui";

type Tpl = { id_template: string; nama_template: string; kategori: string | null; family_produk: string | null; aktif: boolean; status_persetujuan: string; catatan_tolak: string | null };
type Det = { id_tpl_detail: number; id_item_komponen: string; komposisi_qty: number; komposisi_berat: number };
type TplCsv = { nama: string; kategori: string; family: string; tipe: "komponen" | "proses"; id_item?: string; qty?: number; berat?: number; nama_proses?: string; id_sd?: string };
type Rt = { id_routing: number; urutan: number; nama_proses: string; id_sumber_daya: string | null };

export default function TemplatePage() {
  const toast = useToast();
  const L = useLookups();
  const { data, loading, reload } = useData(async () => {
    const [tpl, sd] = await Promise.all([
      q<Tpl>(sb().from("template_bom").select("*").order("id_template")),
      q<{ id_sumber_daya: string; nama: string; jenis: string }>(sb().from("sumber_daya").select("id_sumber_daya, nama, jenis").order("id_sumber_daya")),
    ]);
    return { tpl, sd };
  });
  useRealtime(["template_bom"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.tpl.find((t) => t.id_template === sel) ?? null;
  const [det, setDet] = useState<Det[]>([]);
  const [rt, setRt] = useState<Rt[]>([]);
  const [tf, setTf] = useState<Partial<Tpl> | null>(null);
  const [df, setDf] = useState<{ id_item_komponen: string; qty: string; berat: string } | null>(null);
  const [rf, setRf] = useState<{ nama_proses: string; id_sumber_daya: string } | null>(null);

  const loadDet = async (id: string) => {
    setDet(await q<Det>(sb().from("template_bom_detail").select("*").eq("id_template", id).order("id_tpl_detail")));
    setRt(await q<Rt>(sb().from("routing").select("*").eq("id_template", id).order("urutan")));
  };
  useEffect(() => { if (sel) loadDet(sel); }, [sel]);
  const editable = cur && (cur.status_persetujuan === "Draf" || cur.status_persetujuan === "Ditolak" || cur.status_persetujuan === "Disetujui");

  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    const { error } = await p;
    if (error) { toast(errMsg(error), "err"); return false; }
    toast(ok); if (sel) loadDet(sel); reload(); return true;
  };
  const saveTpl = async () => {
    if (!tf?.nama_template?.trim()) return toast("Nama template wajib", "err");
    const row = { nama_template: tf.nama_template, kategori: tf.kategori || null, family_produk: tf.family_produk || null };
    const res = tf.id_template ? await sb().from("template_bom").update(row).eq("id_template", tf.id_template).select("id_template").single()
      : await sb().from("template_bom").insert(row).select("id_template").single();
    if (res.error) return toast(errMsg(res.error), "err");
    toast("Template tersimpan sebagai Draf"); setTf(null); setSel(res.data.id_template); reload();
  };

  const sdName = (id: string | null) => data?.sd.find((s) => s.id_sumber_daya === id)?.nama ?? "—";

  return (
    <>
      <PageHeader crumb="Production" title="Template BOM & Routing"
        desc="Template komposisi bahan dan urutan proses per kategori/family produk. Menjadi dasar BOM & perhitungan kapasitas MRP."
        actions={<>
          <CsvImport<TplCsv> title="Impor template BOM & routing (CSV)" fileName="contoh-template-bom-routing.csv"
            desc="Satu baris = satu komponen atau satu proses. Baris dengan nama_template yang sama digabung menjadi satu template. Template hasil impor masuk sebagai Draf dan perlu diajukan ke Kepala Production."
            cols={[
              { key: "nama_template", label: "Nama template", wajib: true, ket: "Harus belum ada di sistem" },
              { key: "kategori", label: "Kategori produk", wajib: true, ket: "Contoh: FG" },
              { key: "family_produk", label: "Family produk", wajib: true, ket: "Contoh: Cincin, Kalung, Anting" },
              { key: "tipe", label: "komponen / proses", wajib: true },
              { key: "kode_item", label: "Kode item komponen (untuk tipe komponen)", ket: "kode_item, ID item, atau nama item — bukan FG" },
              { key: "qty", label: "Qty komponen per 1 pcs FG" },
              { key: "berat", label: "Berat komponen (satuan 2 item)" },
              { key: "nama_proses", label: "Nama proses (untuk tipe proses)", ket: "Urutan proses mengikuti urutan baris" },
              { key: "sumber_daya", label: "Sumber daya proses", ket: "ID (SDY-001) atau nama, mis. Mesin casting" },
            ]}
            contoh={[
              ["Anting emas bulat", "FG", "Anting", "komponen", "RM-AU999", "1", "1.4", "", ""],
              ["Anting emas bulat", "FG", "Anting", "komponen", "RM-ALY01", "1", "0.2", "", ""],
              ["Anting emas bulat", "FG", "Anting", "proses", "", "", "", "Casting", "Mesin casting"],
              ["Anting emas bulat", "FG", "Anting", "proses", "", "", "", "Finishing", "Tim pengrajin finishing"],
              ["Anting emas bulat", "FG", "Anting", "proses", "", "", "", "Poles", "Mesin poles"],
            ]}
            check={(r) => {
              const nama = (r.nama_template ?? "").trim();
              if (!nama) return { ok: false, error: "nama_template kosong" };
              if (data?.tpl.some((t) => t.nama_template.toLowerCase() === nama.toLowerCase())) return { ok: false, error: "Template sudah ada" };
              if (!r.kategori?.trim() || !r.family_produk?.trim()) return { ok: false, error: "kategori/family wajib" };
              const tipe = (r.tipe ?? "").trim().toLowerCase();
              const head = { nama, kategori: r.kategori.trim(), family: r.family_produk.trim() };
              if (tipe === "komponen") {
                const it = cariItem(L.items, r.kode_item ?? "");
                if (!it) return { ok: false, error: `Item "${r.kode_item ?? ""}" tidak ditemukan` };
                if (it.kategori === "FG") return { ok: false, error: "Komponen tidak boleh FG" };
                const qty = angka(r.qty), berat = angka(r.berat);
                if (isNaN(qty) || isNaN(berat) || (qty <= 0 && berat <= 0)) return { ok: false, error: "qty/berat tidak valid" };
                return { ok: true, value: { ...head, tipe: "komponen", id_item: it.id_item, qty, berat } };
              }
              if (tipe === "proses") {
                if (!r.nama_proses?.trim()) return { ok: false, error: "nama_proses kosong" };
                const v = (r.sumber_daya ?? "").trim().toLowerCase();
                const sdr = data?.sd.find((x) => x.id_sumber_daya.toLowerCase() === v || x.nama.toLowerCase() === v);
                if (!sdr) return { ok: false, error: `Sumber daya "${r.sumber_daya ?? ""}" tidak ditemukan` };
                return { ok: true, value: { ...head, tipe: "proses", nama_proses: r.nama_proses.trim(), id_sd: sdr.id_sumber_daya } };
              }
              return { ok: false, error: "tipe harus komponen/proses" };
            }}
            onImport={async (rows) => {
              const groups = new Map<string, TplCsv[]>();
              rows.forEach((r) => groups.set(r.nama, [...(groups.get(r.nama) ?? []), r]));
              let n = 0;
              for (const [nama, g] of groups) {
                const res = await sb().from("template_bom").insert({ nama_template: nama, kategori: g[0].kategori, family_produk: g[0].family }).select("id_template").single();
                if (res.error) throw new Error(`${nama}: ${errMsg(res.error)}`);
                const id = res.data.id_template;
                const kom = g.filter((x) => x.tipe === "komponen").map((x) => ({ id_template: id, id_item_komponen: x.id_item!, komposisi_qty: x.qty!, komposisi_berat: x.berat! }));
                const pro = g.filter((x) => x.tipe === "proses").map((x, i) => ({ id_template: id, urutan: i + 1, nama_proses: x.nama_proses!, id_sumber_daya: x.id_sd! }));
                if (kom.length) { const e = await sb().from("template_bom_detail").insert(kom); if (e.error) throw new Error(`${nama}: ${errMsg(e.error)}`); }
                if (pro.length) { const e = await sb().from("routing").insert(pro); if (e.error) throw new Error(`${nama}: ${errMsg(e.error)}`); }
                n++;
              }
              return `${n} template diimpor sebagai Draf (${rows.length} baris)`;
            }}
            onDone={reload} />
          <Button variant="primary" onClick={() => setTf({})}><Plus className="size-3.5" /> Template baru</Button>
        </>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_480px]">
        <Card pad={false}>
          <DataTable rows={data?.tpl ?? null} loading={loading} rowKey={(r) => r.id_template} selected={sel} onRowClick={(r) => setSel(r.id_template)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_template", label: "ID", render: (r) => <span className="mono text-fg">{r.id_template}</span> },
              { key: "nama_template", label: "Template", render: (r) => <span className="text-fg">{r.nama_template}</span> },
              { key: "kategori", label: "Kategori" },
              { key: "family_produk", label: "Family" },
              { key: "aktif", label: "Aktif", render: (r) => <Badge>{r.aktif ? "Aktif" : "Nonaktif"}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>
        <Card title={cur?.nama_template ?? "Detail template"} className="xl:sticky xl:top-6 xl:self-start"
          actions={cur && editable && <Button size="sm" variant="ghost" onClick={() => setTf(cur)}><Pencil className="size-3.5" /> Ubah</Button>}>
          {!cur ? <p className="text-sm text-faint">Pilih template.</p> : (
            <div className="space-y-5">
              <RejectNote doc={cur} />
              <ApprovalActions tabel="template_bom" id={cur.id_template} doc={cur} onDone={reload} />
              <div>
                <div className="mb-2 flex items-center justify-between"><p className="text-xs font-medium text-muted">Komposisi bahan (per 1 pcs FG)</p>
                  {editable && <Button size="sm" onClick={() => setDf({ id_item_komponen: "", qty: "1", berat: "" })}><Plus className="size-3.5" /> Komponen</Button>}</div>
                <table className="tbl"><thead><tr><th>Komponen</th><th className="!text-right">Qty</th><th className="!text-right">Berat</th><th /></tr></thead>
                  <tbody>{det.map((d) => (
                    <tr key={d.id_tpl_detail}><td className="text-fg">{L.itemName(d.id_item_komponen)}</td><td className="num">{fmtNum(d.komposisi_qty)}</td><td className="num">{fmtNum(d.komposisi_berat, 3)} {L.item(d.id_item_komponen)?.satuan_2}</td>
                      <td className="text-right">{editable && <button className="p-1 text-faint hover:text-rose-300" aria-label="Hapus" onClick={() => run(sb().from("template_bom_detail").delete().eq("id_tpl_detail", d.id_tpl_detail), "Komponen dihapus")}><Trash2 className="size-3.5" /></button>}</td></tr>
                  ))}</tbody></table>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between"><p className="text-xs font-medium text-muted">Routing proses</p>
                  {editable && <Button size="sm" onClick={() => setRf({ nama_proses: "", id_sumber_daya: "" })}><Plus className="size-3.5" /> Proses</Button>}</div>
                <ol className="space-y-1.5">{rt.map((r) => (
                  <li key={r.id_routing} className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[13px]">
                    <span className="grid size-6 place-items-center rounded-full bg-emerald-400/15 text-[11px] font-semibold text-emerald-300">{r.urutan}</span>
                    <span className="flex-1 text-fg">{r.nama_proses}</span><span className="text-xs text-muted">{sdName(r.id_sumber_daya)}</span>
                    {editable && <button className="p-1 text-faint hover:text-rose-300" aria-label="Hapus" onClick={() => run(sb().from("routing").delete().eq("id_routing", r.id_routing), "Proses dihapus")}><Trash2 className="size-3.5" /></button>}
                  </li>
                ))}</ol>
              </div>
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="template_bom" id={cur.id_template} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!tf} onClose={() => setTf(null)} title={tf?.id_template ? `Ubah ${tf.id_template}` : "Template baru"}
        footer={<><Button variant="ghost" onClick={() => setTf(null)}>Batal</Button><Button variant="primary" onClick={saveTpl}>Simpan</Button></>}>
        {tf && <div className="grid grid-cols-2 gap-4">
          <Field label="Nama template" className="col-span-2"><Input value={tf.nama_template ?? ""} onChange={(e) => setTf({ ...tf, nama_template: e.target.value })} /></Field>
          <Field label="Kategori produk"><Input value={tf.kategori ?? ""} onChange={(e) => setTf({ ...tf, kategori: e.target.value })} placeholder="Cincin" /></Field>
          <Field label="Family produk"><Input value={tf.family_produk ?? ""} onChange={(e) => setTf({ ...tf, family_produk: e.target.value })} placeholder="Emas" /></Field>
        </div>}
      </Modal>
      <Modal open={!!df} onClose={() => setDf(null)} title="Tambah komponen"
        footer={<><Button variant="ghost" onClick={() => setDf(null)}>Batal</Button><Button variant="primary" onClick={async () => {
          if (!df?.id_item_komponen || !cur) return toast("Pilih item", "err");
          if (await run(sb().from("template_bom_detail").insert({ id_template: cur.id_template, id_item_komponen: df.id_item_komponen, komposisi_qty: Number(df.qty) || 0, komposisi_berat: Number(df.berat) || 0 }), "Komponen ditambahkan")) setDf(null);
        }}>Tambah</Button></>}>
        {df && <div className="grid grid-cols-2 gap-4">
          <Field label="Item komponen" className="col-span-2"><Select placeholder="Pilih…" value={df.id_item_komponen} onChange={(e) => setDf({ ...df, id_item_komponen: e.target.value })} options={L.items.filter((i) => i.kategori !== "FG").map((i) => ({ value: i.id_item, label: `${i.nama_item} (${i.kategori}, ${i.satuan_2})` }))} /></Field>
          <Field label="Qty"><Input type="number" step="0.01" value={df.qty} onChange={(e) => setDf({ ...df, qty: e.target.value })} /></Field>
          <Field label="Berat (satuan 2 item)"><Input type="number" step="0.001" value={df.berat} onChange={(e) => setDf({ ...df, berat: e.target.value })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!rf} onClose={() => setRf(null)} title="Tambah proses routing"
        footer={<><Button variant="ghost" onClick={() => setRf(null)}>Batal</Button><Button variant="primary" onClick={async () => {
          if (!rf?.nama_proses || !cur) return toast("Nama proses wajib", "err");
          if (await run(sb().from("routing").insert({ id_template: cur.id_template, urutan: rt.length + 1, nama_proses: rf.nama_proses, id_sumber_daya: rf.id_sumber_daya || null }), "Proses ditambahkan")) setRf(null);
        }}>Tambah</Button></>}>
        {rf && <div className="grid grid-cols-2 gap-4">
          <Field label="Nama proses"><Input value={rf.nama_proses} onChange={(e) => setRf({ ...rf, nama_proses: e.target.value })} placeholder="Casting, Finishing…" /></Field>
          <Field label="Sumber daya"><Select placeholder="—" value={rf.id_sumber_daya} onChange={(e) => setRf({ ...rf, id_sumber_daya: e.target.value })} options={(data?.sd ?? []).map((s) => ({ value: s.id_sumber_daya, label: `${s.nama} (${s.jenis})` }))} /></Field>
        </div>}
      </Modal>
    </>
  );
}
