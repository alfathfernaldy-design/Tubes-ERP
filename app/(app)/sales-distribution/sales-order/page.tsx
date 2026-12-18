"use client";
import { useState } from "react";
import { Plus, Trash2, UserPlus } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtNum, fmtRp } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { useMe } from "@/components/me";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Textarea, useData, useToast } from "@/components/ui";

type Det = { id_so_detail?: number; id_item: string | null; deskripsi: string | null; qty: number; berat: number };
type So = { id_so: string; id_pelanggan: string; id_lokasi: string; tgl_so: string; tgl_janji: string | null; status_so: string; desain_baru: boolean; catatan: string | null;
  status_persetujuan: string; catatan_tolak: string | null; pelanggan: { nama: string } | null; so_detail: Det[] };
type Plg = { id_pelanggan: string; nama: string; kontak: string | null };
const FLOW = ["Baru", "Stok tersedia", "Permintaan produksi", "Dijadwalkan", "Dalam produksi", "FG siap", "Dalam pengiriman", "Siap jual", "Terjual"];

export default function SalesOrderPage() {
  const me = useMe();
  const toast = useToast();
  const L = useLookups();
  const { data, loading, reload } = useData(async () => {
    const [so, plg] = await Promise.all([
      q<So>(sb().from("sales_order").select("*, pelanggan(nama), so_detail(*)").order("id_so", { ascending: false })),
      q<Plg>(sb().from("pelanggan").select("*").order("nama")),
    ]);
    return { so, plg };
  });
  useRealtime(["sales_order"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.so.find((s) => s.id_so === sel) ?? null;
  const [f, setF] = useState<{ id_so?: string; id_pelanggan: string; id_lokasi: string; catatan: string; lines: Det[] } | null>(null);
  const [pf, setPf] = useState<{ nama: string; kontak: string; alamat: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fg = L.items.filter((i) => i.kategori.startsWith("FG") && i.aktif);
  const lokOpts = L.lokasi.filter((l) => l.tipe !== "Gudang" && l.status_aktif && (me.peran === "Kepala" || l.id_lokasi === me.id_lokasi)).map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }));
  const editable = (s: So) => s.status_persetujuan === "Draf" || s.status_persetujuan === "Ditolak";

  const save = async () => {
    if (!f?.id_pelanggan || !f.id_lokasi) return toast("Pelanggan dan lokasi wajib", "err");
    const lines = f.lines.filter((l) => (l.id_item || l.deskripsi?.trim()) && l.qty > 0);
    if (!lines.length) return toast("Tambahkan minimal satu item", "err");
    setBusy(true);
    let id = f.id_so;
    const head = { id_pelanggan: f.id_pelanggan, id_lokasi: f.id_lokasi, catatan: f.catatan || null, desain_baru: lines.some((l) => !l.id_item) };
    if (id) {
      const r = await sb().from("sales_order").update(head).eq("id_so", id);
      if (r.error) { setBusy(false); return toast(errMsg(r.error), "err"); }
      await sb().from("so_detail").delete().eq("id_so", id);
    } else {
      const r = await sb().from("sales_order").insert(head).select("id_so").single();
      if (r.error) { setBusy(false); return toast(errMsg(r.error), "err"); }
      id = r.data.id_so;
    }
    const r2 = await sb().from("so_detail").insert(lines.map((l) => ({ id_so: id, id_item: l.id_item || null, deskripsi: l.deskripsi || null, qty: l.qty, berat: l.berat })));
    setBusy(false);
    if (r2.error) return toast(errMsg(r2.error), "err");
    toast(`${id} tersimpan sebagai Draf`); setF(null); setSel(id!); reload();
  };
  const savePlg = async () => {
    if (!pf?.nama.trim()) return toast("Nama pelanggan wajib", "err");
    const { data: p, error } = await sb().from("pelanggan").insert({ nama: pf.nama, kontak: pf.kontak || null, alamat: pf.alamat || null }).select("id_pelanggan").single();
    if (error) return toast(errMsg(error), "err");
    toast(`Pelanggan ${p.id_pelanggan} ditambahkan`); setPf(null); reload();
    if (f) setF({ ...f, id_pelanggan: p.id_pelanggan });
  };
  const hapus = async (s: So) => {
    const { error } = await sb().from("sales_order").delete().eq("id_so", s.id_so);
    if (error) return toast(errMsg(error), "err");
    toast(`${s.id_so} dihapus`); setSel(null); reload();
  };
  const setLine = (i: number, p: Partial<Det>) => f && setF({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });

  return (
    <>
      <PageHeader crumb="Sales & Distribution" title="Sales Order"
        desc="Catat pesanan pelanggan (item existing atau desain baru). Setelah disetujui Kepala, sistem cek stok FG: tersedia → alokasi, tidak → permintaan produksi."
        actions={<Button variant="primary" onClick={() => setF({ id_pelanggan: "", id_lokasi: me.peran === "Staf" ? me.id_lokasi ?? "" : lokOpts[0]?.value ?? "", catatan: "", lines: [{ id_item: "", deskripsi: "", qty: 1, berat: 0 }] })}><Plus className="size-3.5" /> SO baru</Button>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_460px]">
        <Card pad={false}>
          <DataTable rows={data?.so ?? null} loading={loading} rowKey={(r) => r.id_so} selected={sel} onRowClick={(r) => setSel(r.id_so)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            searchKeys={["id_so", "pelanggan.nama", "status_so"]}
            cols={[
              { key: "id_so", label: "SO", render: (r) => <span className="mono text-fg">{r.id_so}</span> },
              { key: "pelanggan", label: "Pelanggan", render: (r) => <span className="text-fg">{r.pelanggan?.nama}</span> },
              { key: "lokasi", label: "Lokasi", render: (r) => <span className="text-muted">{L.lokName(r.id_lokasi)}</span> },
              { key: "tgl_so", label: "Tgl SO", render: (r) => fmtDate(r.tgl_so) },
              { key: "tgl_janji", label: "Janji", render: (r) => fmtDate(r.tgl_janji) },
              { key: "status_so", label: "Status pesanan", render: (r) => <Badge>{r.status_so}</Badge> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>
        <Card title={cur ? `${cur.id_so} · ${cur.pelanggan?.nama}` : "Detail SO"} className="xl:sticky xl:top-6 xl:self-start"
          actions={cur && editable(cur) && <>
            <Button size="sm" variant="ghost" onClick={() => setF({ id_so: cur.id_so, id_pelanggan: cur.id_pelanggan, id_lokasi: cur.id_lokasi, catatan: cur.catatan ?? "", lines: cur.so_detail.map((d) => ({ ...d, id_item: d.id_item ?? "", deskripsi: d.deskripsi ?? "" })) })}>Ubah</Button>
            <Button size="sm" variant="ghost" onClick={() => hapus(cur)}><Trash2 className="size-3.5" /></Button></>}>
          {!cur ? <p className="text-sm text-faint">Pilih SO.</p> : (
            <div className="space-y-4">
              <ol className="flex flex-wrap gap-1">{FLOW.map((s, i) => {
                const at = FLOW.indexOf(cur.status_so);
                return <li key={s} className={`rounded px-1.5 py-0.5 text-[10px] ${i < at ? "bg-emerald-400/10 text-emerald-300/70" : i === at ? "bg-emerald-400/25 text-emerald-200" : "bg-white/[0.03] text-faint"}`}>{s}</li>;
              })}</ol>
              <table className="tbl"><thead><tr><th>Item</th><th className="!text-right">Qty</th><th className="!text-right">Berat</th><th className="!text-right">Harga</th></tr></thead>
                <tbody>{cur.so_detail.map((d) => (
                  <tr key={d.id_so_detail}><td className="text-fg">{d.id_item ? L.itemName(d.id_item) : <span className="text-violet-300">✦ {d.deskripsi}</span>}</td><td className="num">{fmtNum(d.qty)}</td><td className="num">{fmtNum(d.berat)} g</td>
                    <td className="num">{d.id_item ? fmtRp((L.item(d.id_item)?.harga_jual ?? 0) * d.qty) : "—"}</td></tr>
                ))}</tbody></table>
              {cur.tgl_janji && <p className="text-sm">Tanggal janji: <span className="text-accent">{fmtDate(cur.tgl_janji)}</span></p>}
              {cur.catatan && <p className="text-xs text-muted">{cur.catatan}</p>}
              <RejectNote doc={cur} />
              <ApprovalActions tabel="sales_order" id={cur.id_so} doc={cur} onDone={reload} />
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="sales_order" id={cur.id_so} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!f} onClose={() => setF(null)} wide title={f?.id_so ? `Ubah ${f.id_so}` : "Sales order baru"}
        footer={<><Button variant="ghost" onClick={() => setF(null)}>Batal</Button><Button variant="primary" loading={busy} onClick={save}>Simpan sebagai Draf</Button></>}>
        {f && <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pelanggan"><div className="flex gap-2"><Select placeholder="Pilih…" value={f.id_pelanggan} onChange={(e) => setF({ ...f, id_pelanggan: e.target.value })} options={(data?.plg ?? []).map((p) => ({ value: p.id_pelanggan, label: p.nama }))} />
              <Button type="button" onClick={() => setPf({ nama: "", kontak: "", alamat: "" })} aria-label="Pelanggan baru"><UserPlus className="size-4" /></Button></div></Field>
            <Field label="Lokasi penjualan"><Select disabled={me.peran === "Staf"} value={f.id_lokasi} onChange={(e) => setF({ ...f, id_lokasi: e.target.value })} options={lokOpts} /></Field>
          </div>
          <table className="tbl"><thead><tr><th>Item FG (kosongkan = desain baru)</th><th>Deskripsi desain baru</th><th>Qty</th><th>Berat (g)</th><th /></tr></thead>
            <tbody>{f.lines.map((l, i) => (
              <tr key={i}>
                <td><Select placeholder="✦ Desain baru" value={l.id_item ?? ""} onChange={(e) => setLine(i, { id_item: e.target.value })} options={fg.map((x) => ({ value: x.id_item, label: x.nama_item }))} /></td>
                <td><Input disabled={!!l.id_item} value={l.deskripsi ?? ""} onChange={(e) => setLine(i, { deskripsi: e.target.value })} placeholder="Cincin custom ukir nama…" /></td>
                <td><Input type="number" className="!w-20" value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} /></td>
                <td><Input type="number" step="0.01" className="!w-24" value={l.berat} onChange={(e) => setLine(i, { berat: Number(e.target.value) })} /></td>
                <td><button className="p-1 text-faint hover:text-rose-300" aria-label="Hapus baris" onClick={() => setF({ ...f, lines: f.lines.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></button></td>
              </tr>
            ))}</tbody></table>
          <Button size="sm" onClick={() => setF({ ...f, lines: [...f.lines, { id_item: "", deskripsi: "", qty: 1, berat: 0 }] })}><Plus className="size-3.5" /> Baris</Button>
          <Field label="Catatan"><Textarea value={f.catatan} onChange={(e) => setF({ ...f, catatan: e.target.value })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!pf} onClose={() => setPf(null)} title="Pelanggan baru"
        footer={<><Button variant="ghost" onClick={() => setPf(null)}>Batal</Button><Button variant="primary" onClick={savePlg}>Simpan</Button></>}>
        {pf && <div className="space-y-4">
          <Field label="Nama"><Input value={pf.nama} onChange={(e) => setPf({ ...pf, nama: e.target.value })} /></Field>
          <Field label="Kontak"><Input value={pf.kontak} onChange={(e) => setPf({ ...pf, kontak: e.target.value })} /></Field>
          <Field label="Alamat"><Textarea value={pf.alamat} onChange={(e) => setPf({ ...pf, alamat: e.target.value })} /></Field>
        </div>}
      </Modal>
    </>
  );
}
