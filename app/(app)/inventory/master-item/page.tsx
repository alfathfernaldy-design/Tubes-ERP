"use client";
import { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtNum, fmtRp } from "@/lib/format";
import { invalidateLookups, q, useRealtime, type Item } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { CsvImport, angka } from "@/components/csv-import";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, useData, useToast } from "@/components/ui";

const KATEGORI = ["RM", "SC", "FG", "FG+SC"].map((v) => ({ value: v, label: v }));
const KAT_LABEL: Record<string, string> = { RM: "Raw material", SC: "Semi-finished", FG: "Finished good", "FG+SC": "FG + SC" };
const empty = { kode_item: "", nama_item: "", kategori: "RM", family_produk: "", kelompok_item: "", satuan_1: "pcs", satuan_2: "gram", stok_minimum: 0, harga_jual: 0 };

export default function MasterItemPage() {
  const toast = useToast();
  const { data, loading, reload } = useData(() => q<Item>(sb().from("item").select("*").order("id_item", { ascending: false })));
  useRealtime(["item"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const [form, setForm] = useState<(typeof empty & { id_item?: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = data?.find((d) => d.id_item === sel) ?? null;

  const save = async () => {
    if (!form) return;
    if (!form.kode_item.trim() || !form.nama_item.trim()) return toast("Kode dan nama item wajib diisi", "err");
    setBusy(true);
    const { id_item, ...row } = form;
    const payload = { ...row, kode_item: row.kode_item.trim().toUpperCase(), stok_minimum: Number(row.stok_minimum) || 0, harga_jual: Number(row.harga_jual) || 0, sumber_pengajuan: "Inventory" };
    const res = id_item
      ? await sb().from("item").update(payload).eq("id_item", id_item).select("id_item").single()
      : await sb().from("item").insert(payload).select("id_item").single();
    setBusy(false);
    if (res.error) return toast(errMsg(res.error), "err");
    toast(id_item ? `${id_item} diperbarui (kembali ke Draf bila sebelumnya disetujui)` : `Item ${res.data.id_item} dibuat sebagai Draf`);
    invalidateLookups();
    setForm(null);
    setSel(res.data.id_item);
    reload();
  };

  const editable = cur && cur.status_persetujuan !== "Menunggu persetujuan";

  return (
    <>
      <PageHeader crumb="Inventory" title="Master Item"
        desc="Kelola item RM, SC, dan FG beserta dua satuan (qty & berat). Item baru/ubahan wajib disetujui Kepala Inventory sebelum aktif."
        actions={<>
          <CsvImport<Record<string, unknown>> title="Impor master item (CSV)" fileName="contoh-master-item.csv"
            desc="Item hasil impor masuk sebagai Draf dan perlu diajukan ke Kepala Inventory sebelum aktif."
            cols={[
              { key: "kode_item", label: "Kode item", wajib: true, ket: "Unik, mis. FG-CIN002" },
              { key: "nama_item", label: "Nama item", wajib: true },
              { key: "kategori", label: "Kategori", wajib: true, ket: "RM, SC, FG, atau FG+SC" },
              { key: "family_produk", label: "Family produk", ket: "Emas, Perak, …" },
              { key: "kelompok_item", label: "Kelompok item", ket: "Cincin, Kalung, Bahan, …" },
              { key: "satuan_1", label: "Satuan 1 (qty)", ket: "Default pcs" },
              { key: "satuan_2", label: "Satuan 2 (berat)", ket: "Default gram" },
              { key: "stok_minimum", label: "Stok minimum (satuan 2)" },
              { key: "harga_jual", label: "Harga jual (FG)" },
            ]}
            contoh={[
              ["FG-CIN002", "Cincin emas polos", "FG", "Emas", "Cincin", "pcs", "gram", "0", "4500000"],
              ["RM-CZ03", "Batu zirkonia 3 mm", "RM", "Batu", "Bahan", "pcs", "pcs", "200", "0"],
            ]}
            check={(r) => {
              const kode = (r.kode_item ?? "").trim().toUpperCase();
              if (!kode || !r.nama_item?.trim()) return { ok: false, error: "kode_item & nama_item wajib" };
              if ((data ?? []).some((i) => i.kode_item.toUpperCase() === kode)) return { ok: false, error: "Kode sudah ada" };
              const kat = (r.kategori ?? "").trim().toUpperCase();
              if (!["RM", "SC", "FG", "FG+SC"].includes(kat)) return { ok: false, error: "kategori harus RM/SC/FG/FG+SC" };
              return { ok: true, value: {
                kode_item: kode, nama_item: r.nama_item.trim(), kategori: kat,
                family_produk: r.family_produk || null, kelompok_item: r.kelompok_item || null,
                satuan_1: r.satuan_1 || "pcs", satuan_2: r.satuan_2 || "gram",
                stok_minimum: angka(r.stok_minimum), harga_jual: angka(r.harga_jual), sumber_pengajuan: "Inventory",
              } };
            }}
            onImport={async (rows) => {
              const { error } = await sb().from("item").insert(rows);
              if (error) throw new Error(errMsg(error));
              invalidateLookups();
              return `${rows.length} item diimpor sebagai Draf`;
            }}
            onDone={reload} />
          <Button variant="primary" onClick={() => setForm({ ...empty })}><Plus className="size-3.5" /> Item baru</Button>
        </>} />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Card pad={false}>
          <DataTable rows={data} loading={loading} rowKey={(r) => r.id_item} selected={sel} onRowClick={(r) => setSel(r.id_item)}
            statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_item", label: "ID", render: (r) => <span className="mono text-fg">{r.id_item}</span> },
              { key: "kode_item", label: "Kode", render: (r) => <span className="mono">{r.kode_item}</span> },
              { key: "nama_item", label: "Nama item", render: (r) => <span className="text-fg">{r.nama_item}</span> },
              { key: "kategori", label: "Kategori", render: (r) => <Badge tone={r.kategori.startsWith("FG") ? "violet" : r.kategori === "SC" ? "blue" : "gray"}>{r.kategori}</Badge> },
              { key: "satuan", label: "Satuan", render: (r) => <span className="text-muted">{r.satuan_1} / {r.satuan_2}</span> },
              { key: "stok_minimum", label: "Min (berat)", num: true, render: (r) => fmtNum(r.stok_minimum) },
              { key: "aktif", label: "Aktif", render: (r) => <Badge>{r.aktif ? "Aktif" : "Nonaktif"}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>

        <Card title={cur ? cur.nama_item : "Detail item"} className="xl:sticky xl:top-6 xl:self-start"
          actions={cur && editable && <Button size="sm" variant="ghost" onClick={() => setForm({
            id_item: cur.id_item, kode_item: cur.kode_item, nama_item: cur.nama_item, kategori: cur.kategori,
            family_produk: cur.family_produk ?? "", kelompok_item: cur.kelompok_item ?? "", satuan_1: cur.satuan_1, satuan_2: cur.satuan_2,
            stok_minimum: cur.stok_minimum, harga_jual: cur.harga_jual ?? 0,
          })}><Pencil className="size-3.5" /> Ubah</Button>}>
          {!cur ? <p className="text-sm text-faint">Pilih item di tabel untuk melihat detail, riwayat, dan tombol persetujuan.</p> : (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                {[
                  ["ID / Kode", <span key="k" className="mono">{cur.id_item} · {cur.kode_item}</span>],
                  ["Kategori", KAT_LABEL[cur.kategori]],
                  ["Family produk", cur.family_produk || "—"],
                  ["Kelompok item", cur.kelompok_item || "—"],
                  ["Satuan", `${cur.satuan_1} / ${cur.satuan_2}`],
                  ["Stok minimum", `${fmtNum(cur.stok_minimum)} ${cur.satuan_2}`],
                  ["Harga jual", fmtRp(cur.harga_jual)],
                  ["Sumber pengajuan", cur.sumber_pengajuan || "—"],
                ].map(([k, v]) => (
                  <div key={String(k)}><dt className="text-[11px] text-faint">{k}</dt><dd className="mt-0.5 text-fg">{v}</dd></div>
                ))}
              </dl>
              <div className="flex items-center gap-2"><Badge>{cur.status_persetujuan}</Badge>{cur.aktif && <Badge tone="green">Aktif</Badge>}</div>
              <RejectNote doc={cur} />
              <ApprovalActions tabel="item" id={cur.id_item} doc={cur} onDone={() => { invalidateLookups(); reload(); }} />
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="item" id={cur.id_item} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id_item ? `Ubah ${form.id_item}` : "Item baru"}
        footer={<><Button variant="ghost" onClick={() => setForm(null)}>Batal</Button><Button variant="primary" loading={busy} onClick={save}>Simpan sebagai Draf</Button></>}>
        {form && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="Kode item"><Input value={form.kode_item} onChange={(e) => setForm({ ...form, kode_item: e.target.value })} placeholder="RM-AU999" /></Field>
            <Field label="Kategori"><Select options={KATEGORI} value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} /></Field>
            <Field label="Nama item" className="col-span-2"><Input value={form.nama_item} onChange={(e) => setForm({ ...form, nama_item: e.target.value })} /></Field>
            <Field label="Family produk"><Input value={form.family_produk} onChange={(e) => setForm({ ...form, family_produk: e.target.value })} placeholder="Emas / Perak" /></Field>
            <Field label="Kelompok item"><Input value={form.kelompok_item} onChange={(e) => setForm({ ...form, kelompok_item: e.target.value })} placeholder="Cincin, Logam mulia…" /></Field>
            <Field label="Satuan 1 (qty)"><Input value={form.satuan_1} onChange={(e) => setForm({ ...form, satuan_1: e.target.value })} /></Field>
            <Field label="Satuan 2 (berat)"><Input value={form.satuan_2} onChange={(e) => setForm({ ...form, satuan_2: e.target.value })} /></Field>
            <Field label="Stok minimum (berat)"><Input type="number" step="0.01" value={form.stok_minimum} onChange={(e) => setForm({ ...form, stok_minimum: Number(e.target.value) })} /></Field>
            <Field label="Harga jual (FG)"><Input type="number" value={form.harga_jual} onChange={(e) => setForm({ ...form, harga_jual: Number(e.target.value) })} /></Field>
          </div>
        )}
      </Modal>
    </>
  );
}
