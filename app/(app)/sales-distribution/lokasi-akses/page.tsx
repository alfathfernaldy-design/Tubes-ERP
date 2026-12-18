"use client";
import { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg } from "@/lib/format";
import { invalidateLookups, q } from "@/lib/lookups";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, ReadOnlyNote, Select, useData, useToast } from "@/components/ui";

type Lok = { id_lokasi: string; nama_lokasi: string; tipe: string; status_aktif: boolean };
type User = { id_pengguna: string; nama: string; email: string; peran: string; id_lokasi: string | null };
const TIPE = ["Gudang", "Toko Pusat", "Cabang", "Event"].map((v) => ({ value: v, label: v }));

export default function LokasiAksesPage() {
  const me = useMe();
  const toast = useToast();
  const kepala = me.peran === "Kepala";
  const { data, reload } = useData(async () => {
    const [lok, users] = await Promise.all([
      q<Lok>(sb().from("lokasi").select("*").order("id_lokasi")),
      q<User>(sb().from("pengguna").select("id_pengguna, nama, email, peran, id_lokasi").eq("modul", "Sales & Distribution").order("peran")),
    ]);
    return { lok, users };
  });
  const [f, setF] = useState<Partial<Lok> | null>(null);

  const save = async () => {
    if (!f?.nama_lokasi?.trim()) return toast("Nama lokasi wajib", "err");
    const row = { nama_lokasi: f.nama_lokasi, tipe: f.tipe ?? "Cabang", status_aktif: f.status_aktif ?? true };
    const res = f.id_lokasi ? await sb().from("lokasi").update(row).eq("id_lokasi", f.id_lokasi) : await sb().from("lokasi").insert(row);
    if (res.error) return toast(errMsg(res.error), "err");
    toast("Lokasi tersimpan"); invalidateLookups(); setF(null); reload();
  };
  const setLok = async (u: User, id: string) => {
    const { error } = await sb().rpc("rpc_set_lokasi_pengguna", { p_id_pengguna: u.id_pengguna, p_id_lokasi: id || null });
    if (error) return toast(errMsg(error), "err");
    toast(`Akses ${u.nama} diatur ke ${data?.lok.find((l) => l.id_lokasi === id)?.nama_lokasi ?? "semua lokasi"}`); reload();
  };
  const lokOpts = (data?.lok ?? []).filter((l) => l.tipe !== "Gudang").map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }));

  return (
    <>
      <PageHeader crumb="Sales & Distribution" title="Lokasi & Akses"
        desc="Daftar lokasi penjualan (toko pusat, cabang, event) dan pembagian akses Staf per lokasi. Staf hanya melihat transaksi lokasinya."
        actions={kepala && <Button variant="primary" onClick={() => setF({ tipe: "Cabang", status_aktif: true })}><Plus className="size-3.5" /> Lokasi</Button>} />
      {!kepala && <ReadOnlyNote>Pengaturan lokasi & akses hanya dapat diubah oleh Kepala Sales & Distribution.</ReadOnlyNote>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Lokasi" pad={false}>
          <table className="tbl"><thead><tr><th>ID</th><th>Nama</th><th>Tipe</th><th>Status</th><th /></tr></thead>
            <tbody>{(data?.lok ?? []).map((l) => (
              <tr key={l.id_lokasi}><td className="mono text-fg">{l.id_lokasi}</td><td className="text-fg">{l.nama_lokasi}</td><td><Badge tone={l.tipe === "Gudang" ? "blue" : l.tipe === "Event" ? "violet" : "gray"}>{l.tipe}</Badge></td>
                <td><Badge>{l.status_aktif ? "Aktif" : "Nonaktif"}</Badge></td>
                <td className="text-right">{kepala && l.tipe !== "Gudang" && <Button size="sm" variant="ghost" onClick={() => setF(l)}><Pencil className="size-3.5" /></Button>}</td></tr>
            ))}</tbody></table>
        </Card>
        <Card title="Akses pengguna Sales & Distribution" pad={false}>
          <table className="tbl"><thead><tr><th>Pengguna</th><th>Peran</th><th>Lokasi akses</th></tr></thead>
            <tbody>{(data?.users ?? []).map((u) => (
              <tr key={u.id_pengguna}><td><p className="text-fg">{u.nama}</p><p className="text-[11px] text-faint">{u.email}</p></td><td><Badge tone={u.peran === "Kepala" ? "green" : "gray"}>{u.peran}</Badge></td>
                <td>{u.peran === "Kepala" ? <span className="text-xs text-muted">Semua lokasi</span> :
                  <Select className="!h-8 !py-1 text-xs" disabled={!kepala} value={u.id_lokasi ?? ""} onChange={(e) => setLok(u, e.target.value)} options={lokOpts} placeholder="— belum diatur —" />}</td></tr>
            ))}</tbody></table>
        </Card>
      </div>
      <Modal open={!!f} onClose={() => setF(null)} title={f?.id_lokasi ? `Ubah ${f.id_lokasi}` : "Lokasi baru"}
        footer={<><Button variant="ghost" onClick={() => setF(null)}>Batal</Button><Button variant="primary" onClick={save}>Simpan</Button></>}>
        {f && <div className="grid grid-cols-2 gap-4">
          <Field label="Nama lokasi" className="col-span-2"><Input value={f.nama_lokasi ?? ""} onChange={(e) => setF({ ...f, nama_lokasi: e.target.value })} /></Field>
          <Field label="Tipe"><Select options={TIPE.filter((t) => t.value !== "Gudang")} value={f.tipe} onChange={(e) => setF({ ...f, tipe: e.target.value })} /></Field>
          <Field label="Status"><Select options={[{ value: "1", label: "Aktif" }, { value: "0", label: "Nonaktif (event selesai)" }]} value={f.status_aktif ? "1" : "0"} onChange={(e) => setF({ ...f, status_aktif: e.target.value === "1" })} /></Field>
        </div>}
      </Modal>
    </>
  );
}
