"use client";
import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum, fmtRp } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { CsvImport, angka, cariItem } from "@/components/csv-import";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, useData, useToast } from "@/components/ui";

type Vendor = { id_vendor: string; nama_vendor: string; kontak: string | null; email: string | null; aktif: boolean; status_persetujuan: string; catatan_tolak: string | null };
type VCsv = { nama: string; kontak: string; email: string; id_item: string | null; harga: number; lt: number };
type Harga = { id_harga: number; id_vendor: string; id_item: string; harga: number; leadtime_standar: number; leadtime_aktual: number | null };

export default function VendorPage() {
  const toast = useToast();
  const L = useLookups();
  const { data, loading, reload } = useData(() => q<Vendor>(sb().from("vendor").select("*").order("id_vendor")));
  useRealtime(["vendor"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.find((v) => v.id_vendor === sel) ?? null;
  const [harga, setHarga] = useState<Harga[]>([]);
  const [vf, setVf] = useState<Partial<Vendor> | null>(null);
  const [hf, setHf] = useState<{ id_harga?: number; id_item: string; harga: string; leadtime_standar: string } | null>(null);

  const loadHarga = async (id: string) => setHarga(await q<Harga>(sb().from("harga_vendor").select("*").eq("id_vendor", id).order("id_item")));
  useEffect(() => { if (sel) loadHarga(sel); }, [sel]);

  const saveVendor = async () => {
    if (!vf?.nama_vendor?.trim()) return toast("Nama vendor wajib diisi", "err");
    const row = { nama_vendor: vf.nama_vendor, kontak: vf.kontak || null, email: vf.email || null };
    const res = vf.id_vendor ? await sb().from("vendor").update(row).eq("id_vendor", vf.id_vendor).select("id_vendor").single()
      : await sb().from("vendor").insert(row).select("id_vendor").single();
    if (res.error) return toast(errMsg(res.error), "err");
    toast(vf.id_vendor ? "Vendor diperbarui (perlu persetujuan ulang)" : `Vendor ${res.data.id_vendor} dibuat sebagai Draf`);
    setVf(null); setSel(res.data.id_vendor); reload();
  };
  const saveHarga = async () => {
    if (!hf || !cur || !hf.id_item) return toast("Pilih item", "err");
    const row = { id_vendor: cur.id_vendor, id_item: hf.id_item, harga: Number(hf.harga) || 0, leadtime_standar: Number(hf.leadtime_standar) || 0 };
    const res = hf.id_harga ? await sb().from("harga_vendor").update(row).eq("id_harga", hf.id_harga) : await sb().from("harga_vendor").insert(row);
    if (res.error) return toast(errMsg(res.error), "err");
    toast("Harga vendor tersimpan");
    setHf(null); loadHarga(cur.id_vendor); reload();
  };
  const delHarga = async (h: Harga) => {
    const { error } = await sb().from("harga_vendor").delete().eq("id_harga", h.id_harga);
    if (error) return toast(errMsg(error), "err");
    loadHarga(h.id_vendor);
  };
  const locked = cur?.status_persetujuan === "Menunggu persetujuan";

  return (
    <>
      <PageHeader crumb="Procurement" title="Vendor, Harga & Leadtime"
        desc="Data vendor, harga per item, dan leadtime standar. Leadtime aktual dihitung dari histori PO vs penerimaan dan dipakai MRP Production."
        actions={<>
          <CsvImport<VCsv> title="Impor vendor, harga & leadtime (CSV)" fileName="contoh-vendor-harga.csv"
            desc="Satu baris = satu harga item dari satu vendor. Vendor yang belum ada dibuat sebagai Draf; harga untuk item yang sudah ada di vendor diperbarui. Vendor yang berubah perlu disetujui ulang oleh Kepala Procurement."
            cols={[
              { key: "nama_vendor", label: "Nama vendor", wajib: true, ket: "Dicocokkan dengan nama vendor yang sudah ada" },
              { key: "kontak", label: "Kontak (untuk vendor baru)" },
              { key: "email", label: "Email (untuk vendor baru)" },
              { key: "kode_item", label: "Kode item", ket: "kode_item, ID item, atau nama item. Kosongkan bila hanya menambah vendor" },
              { key: "harga", label: "Harga per satuan 2 (gram/pcs)", ket: "Angka tanpa titik ribuan, mis. 1250000" },
              { key: "leadtime_standar", label: "Leadtime standar (hari)", ket: "Default 7" },
            ]}
            contoh={[
              ["CV Sinar Logam Mulia", "", "", "RM-AU999", "1250000", "5"],
              ["CV Emas Sentosa", "0812-0000-0000", "sales@emassentosa.test", "RM-AU999", "1235000", "7"],
              ["CV Emas Sentosa", "", "", "RM-ALY01", "85000", "7"],
            ]}
            check={(r) => {
              const nama = (r.nama_vendor ?? "").trim();
              if (!nama) return { ok: false, error: "nama_vendor kosong" };
              let id_item: string | null = null;
              const harga = angka(r.harga);
              const lt = angka(r.leadtime_standar, 7);
              if ((r.kode_item ?? "").trim()) {
                const it = cariItem(L.items, r.kode_item);
                if (!it) return { ok: false, error: `Item "${r.kode_item}" tidak ditemukan` };
                if (!(harga > 0)) return { ok: false, error: "harga harus > 0" };
                if (!(lt >= 0) || !Number.isInteger(lt)) return { ok: false, error: "leadtime harus bilangan bulat" };
                id_item = it.id_item;
              }
              return { ok: true, value: { nama, kontak: (r.kontak ?? "").trim(), email: (r.email ?? "").trim(), id_item, harga, lt } };
            }}
            onImport={async (rows) => {
              const vmap = new Map((data ?? []).map((v) => [v.nama_vendor.toLowerCase(), v]));
              let baru = 0, hrg = 0;
              for (const r of rows) {
                let v = vmap.get(r.nama.toLowerCase());
                if (!v) {
                  const res = await sb().from("vendor").insert({ nama_vendor: r.nama, kontak: r.kontak || null, email: r.email || null }).select("*").single();
                  if (res.error) throw new Error(`${r.nama}: ${errMsg(res.error)}`);
                  v = res.data as Vendor; vmap.set(r.nama.toLowerCase(), v); baru++;
                }
                if (v.status_persetujuan === "Menunggu persetujuan") throw new Error(`${v.nama_vendor} sedang menunggu persetujuan, tidak dapat diubah`);
                if (r.id_item) {
                  const e = await sb().from("harga_vendor").upsert({ id_vendor: v.id_vendor, id_item: r.id_item, harga: r.harga, leadtime_standar: r.lt }, { onConflict: "id_vendor,id_item" });
                  if (e.error) throw new Error(`${v.nama_vendor}: ${errMsg(e.error)}`);
                  hrg++;
                }
              }
              if (sel) loadHarga(sel);
              return `${baru} vendor baru, ${hrg} harga diimpor`;
            }}
            onDone={reload} />
          <Button variant="primary" onClick={() => setVf({})}><Plus className="size-3.5" /> Vendor baru</Button>
        </>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_440px]">
        <Card pad={false}>
          <DataTable rows={data} loading={loading} rowKey={(r) => r.id_vendor} selected={sel} onRowClick={(r) => setSel(r.id_vendor)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_vendor", label: "ID", render: (r) => <span className="mono text-fg">{r.id_vendor}</span> },
              { key: "nama_vendor", label: "Vendor", render: (r) => <span className="text-fg">{r.nama_vendor}</span> },
              { key: "kontak", label: "Kontak", render: (r) => <span className="text-muted">{r.kontak ?? "—"}</span> },
              { key: "email", label: "Email", render: (r) => <span className="text-muted">{r.email ?? "—"}</span> },
              { key: "aktif", label: "Aktif", render: (r) => <Badge>{r.aktif ? "Aktif" : "Nonaktif"}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>
        <Card title={cur?.nama_vendor ?? "Detail vendor"} className="xl:sticky xl:top-6 xl:self-start"
          actions={cur && !locked && <Button size="sm" variant="ghost" onClick={() => setVf(cur)}><Pencil className="size-3.5" /> Ubah</Button>}>
          {!cur ? <p className="text-sm text-faint">Pilih vendor untuk melihat harga & leadtime.</p> : (
            <div className="space-y-4">
              <RejectNote doc={cur} />
              <ApprovalActions tabel="vendor" id={cur.id_vendor} doc={cur} onDone={reload} />
              <div>
                <div className="mb-2 flex items-center justify-between"><p className="text-xs font-medium text-muted">Harga & leadtime per item</p>
                  {!locked && <Button size="sm" onClick={() => setHf({ id_item: "", harga: "", leadtime_standar: "7" })}><Plus className="size-3.5" /> Harga</Button>}</div>
                <table className="tbl">
                  <thead><tr><th>Item</th><th className="!text-right">Harga/g</th><th className="!text-right">LT std</th><th className="!text-right">LT aktual</th><th /></tr></thead>
                  <tbody>
                    {harga.map((h) => (
                      <tr key={h.id_harga}>
                        <td className="text-fg">{L.itemName(h.id_item)}</td>
                        <td className="num">{fmtRp(h.harga)}</td>
                        <td className="num">{h.leadtime_standar} hr</td>
                        <td className={`num ${h.leadtime_aktual && h.leadtime_aktual > h.leadtime_standar ? "text-rose-300" : ""}`}>{h.leadtime_aktual != null ? fmtNum(h.leadtime_aktual, 1) + " hr" : "—"}</td>
                        <td className="whitespace-nowrap text-right">{!locked && <>
                          <button className="p-1 text-faint hover:text-fg" aria-label="Ubah" onClick={() => setHf({ id_harga: h.id_harga, id_item: h.id_item, harga: String(h.harga), leadtime_standar: String(h.leadtime_standar) })}><Pencil className="size-3.5" /></button>
                          <button className="p-1 text-faint hover:text-rose-300" aria-label="Hapus" onClick={() => delHarga(h)}><Trash2 className="size-3.5" /></button></>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!harga.length && <p className="py-3 text-xs text-faint">Belum ada harga.</p>}
              </div>
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="vendor" id={cur.id_vendor} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!vf} onClose={() => setVf(null)} title={vf?.id_vendor ? `Ubah ${vf.id_vendor}` : "Vendor baru"}
        footer={<><Button variant="ghost" onClick={() => setVf(null)}>Batal</Button><Button variant="primary" onClick={saveVendor}>Simpan sebagai Draf</Button></>}>
        {vf && <div className="space-y-4">
          <Field label="Nama vendor"><Input value={vf.nama_vendor ?? ""} onChange={(e) => setVf({ ...vf, nama_vendor: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Kontak"><Input value={vf.kontak ?? ""} onChange={(e) => setVf({ ...vf, kontak: e.target.value })} /></Field>
            <Field label="Email"><Input type="email" value={vf.email ?? ""} onChange={(e) => setVf({ ...vf, email: e.target.value })} /></Field>
          </div>
        </div>}
      </Modal>
      <Modal open={!!hf} onClose={() => setHf(null)} title="Harga vendor"
        footer={<><Button variant="ghost" onClick={() => setHf(null)}>Batal</Button><Button variant="primary" onClick={saveHarga}>Simpan</Button></>}>
        {hf && <div className="grid grid-cols-2 gap-4">
          <Field label="Item" className="col-span-2"><Select placeholder="Pilih item…" value={hf.id_item} onChange={(e) => setHf({ ...hf, id_item: e.target.value })} options={L.items.filter((i) => i.kategori === "RM" || i.kategori === "SC" || i.kategori === "FG+SC").map((i) => ({ value: i.id_item, label: `${i.nama_item} (${i.kategori})` }))} /></Field>
          <Field label="Harga per satuan berat (Rp)"><Input type="number" value={hf.harga} onChange={(e) => setHf({ ...hf, harga: e.target.value })} /></Field>
          <Field label="Leadtime standar (hari)"><Input type="number" value={hf.leadtime_standar} onChange={(e) => setHf({ ...hf, leadtime_standar: e.target.value })} /></Field>
        </div>}
      </Modal>
    </>
  );
}
