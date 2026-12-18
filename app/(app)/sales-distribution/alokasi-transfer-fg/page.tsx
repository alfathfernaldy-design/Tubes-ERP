"use client";
import { useState } from "react";
import { Plus, CheckCircle2, Circle } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDateTime, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { useMe } from "@/components/me";
import { ScanInput } from "@/components/scan";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Select, Tabs, cn, useData, useToast } from "@/components/ui";

type Det = { id_transfer_detail: number; id_lot: string; qty: number; berat: number; lot: { id_item: string } | null };
type Trf = { id_transfer: string; id_so: string | null; lokasi_asal: string; lokasi_tujuan: string; no_surat_jalan: string | null; status_transfer: string; status_persetujuan: string; catatan_tolak: string | null; created_at: string; transfer_detail: Det[] };
type Stok = { id_lot: string; id_lokasi: string; qty: number; berat: number; lot: { id_item: string } | null };
type So = { id_so: string; id_lokasi: string; status_so: string; so_detail: { id_item: string | null; qty: number }[] };

export default function AlokasiTransferPage() {
  const me = useMe();
  const toast = useToast();
  const L = useLookups();
  const [tab, setTab] = useState<"alokasi" | "terima">("alokasi");
  const { data, loading, reload } = useData(async () => {
    const [trf, stok, so] = await Promise.all([
      q<Trf>(sb().from("transfer_fg").select("*, transfer_detail(id_transfer_detail, id_lot, qty, berat, lot(id_item))").order("created_at", { ascending: false })),
      q<Stok>(sb().from("stok").select("id_lot, id_lokasi, qty, berat, lot(id_item)").eq("status_stok", "Tersedia").gt("qty", 0)),
      q<So>(sb().from("sales_order").select("id_so, id_lokasi, status_so, so_detail(id_item, qty)").eq("status_persetujuan", "Disetujui").in("status_so", ["Stok tersedia", "FG siap"])),
    ]);
    return { trf, stok, so };
  });
  useRealtime(["transfer_fg", "stok"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.trf.find((t) => t.id_transfer === sel) ?? null;
  const [f, setF] = useState<{ id_so: string; asal: string; tujuan: string; lots: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [rcv, setRcv] = useState<Trf | null>(null);
  const [sj, setSj] = useState("");
  const [scanned, setScanned] = useState<string[]>([]);

  const gudang = L.lokasi.find((l) => l.tipe === "Gudang")?.id_lokasi ?? "LOK-001";
  const tujuanOpts = L.lokasi.filter((l) => l.tipe !== "Gudang" && l.status_aktif && (me.peran === "Kepala" || l.id_lokasi === me.id_lokasi)).map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }));
  const isFg = (id?: string) => !!L.item(id)?.kategori.startsWith("FG");
  const avail = f ? (data?.stok ?? []).filter((s) => s.id_lokasi === f.asal && isFg(s.lot?.id_item)
    && (!f.id_so || data!.so.find((x) => x.id_so === f.id_so)?.so_detail.some((d) => d.id_item === s.lot?.id_item))) : [];

  const create = async () => {
    if (!f?.tujuan || !f.lots.length) return toast("Pilih lokasi tujuan dan minimal satu lot FG", "err");
    if (f.asal === f.tujuan) return toast("Lokasi asal dan tujuan sama", "err");
    setBusy(true);
    const r = await sb().from("transfer_fg").insert({ id_so: f.id_so || null, lokasi_asal: f.asal, lokasi_tujuan: f.tujuan }).select("id_transfer").single();
    if (r.error) { setBusy(false); return toast(errMsg(r.error), "err"); }
    const rows = f.lots.map((id) => { const s = avail.find((x) => x.id_lot === id)!; return { id_transfer: r.data.id_transfer, id_lot: id, qty: s.qty, berat: s.berat }; });
    const r2 = await sb().from("transfer_detail").insert(rows);
    setBusy(false);
    if (r2.error) return toast(errMsg(r2.error), "err");
    toast(`${r.data.id_transfer} dibuat sebagai Draf. Ajukan ke Kepala.`); setF(null); setSel(r.data.id_transfer); reload();
  };
  const terima = async () => {
    if (!rcv) return;
    setBusy(true);
    const { error } = await sb().rpc("rpc_terima_transfer", { p_id_transfer: rcv.id_transfer, p_no_sj: sj, p_lots: scanned });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`${rcv.id_transfer} diterima. Stok lokasi bertambah & siap dijual.`); setRcv(null); reload();
  };
  const incoming = (data?.trf ?? []).filter((t) => t.status_transfer === "Dalam perjalanan" && (me.peran === "Kepala" || t.lokasi_tujuan === me.id_lokasi));

  return (
    <>
      <PageHeader crumb="Sales & Distribution" title="Alokasi & Transfer FG"
        desc="Alokasikan lot FG dari gudang ke lokasi penjualan. Setelah disetujui Kepala, Inventory melakukan picking & surat jalan; lokasi tujuan scan saat barang tiba."
        actions={<Button variant="primary" onClick={() => setF({ id_so: "", asal: gudang, tujuan: me.peran === "Staf" ? me.id_lokasi ?? "" : "", lots: [] })}><Plus className="size-3.5" /> Alokasi baru</Button>} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "alokasi", label: "Pengajuan transfer" }, { value: "terima", label: "Terima di lokasi", count: incoming.length }]} /></div>
      {tab === "alokasi" ? (
        <div className="grid gap-5 xl:grid-cols-[1fr_440px]">
          <Card pad={false}>
            <DataTable rows={data?.trf ?? null} loading={loading} rowKey={(r) => r.id_transfer} selected={sel} onRowClick={(r) => setSel(r.id_transfer)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
              cols={[
                { key: "id_transfer", label: "Transfer", render: (r) => <span className="mono text-fg">{r.id_transfer}</span> },
                { key: "rute", label: "Rute", render: (r) => <span className="text-xs">{L.lokName(r.lokasi_asal)} → {L.lokName(r.lokasi_tujuan)}</span> },
                { key: "id_so", label: "SO", render: (r) => <span className="mono text-muted">{r.id_so ?? "—"}</span> },
                { key: "lot", label: "Lot", num: true, render: (r) => r.transfer_detail.length },
                { key: "status_transfer", label: "Pengiriman", render: (r) => <Badge>{r.status_transfer}</Badge> },
                { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
              ]} />
          </Card>
          <Card title={cur?.id_transfer ?? "Detail transfer"} className="xl:sticky xl:top-6 xl:self-start">
            {!cur ? <p className="text-sm text-faint">Pilih transfer.</p> : (
              <div className="space-y-4">
                <p className="text-sm">{L.lokName(cur.lokasi_asal)} → <span className="text-fg">{L.lokName(cur.lokasi_tujuan)}</span></p>
                <div className="flex gap-2"><Badge>{cur.status_transfer}</Badge>{cur.no_surat_jalan && <Badge tone="blue">{cur.no_surat_jalan}</Badge>}</div>
                <table className="tbl"><thead><tr><th>Lot</th><th>Item</th><th className="!text-right">Qty</th><th className="!text-right">Berat</th></tr></thead>
                  <tbody>{cur.transfer_detail.map((d) => <tr key={d.id_transfer_detail}><td className="mono text-fg">{d.id_lot}</td><td>{L.itemName(d.lot?.id_item)}</td><td className="num">{fmtNum(d.qty)}</td><td className="num">{fmtNum(d.berat, 3)} g</td></tr>)}</tbody></table>
                <RejectNote doc={cur} />
                <ApprovalActions tabel="transfer_fg" id={cur.id_transfer} doc={cur} onDone={reload} />
                <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="transfer_fg" id={cur.id_transfer} refreshKey={cur.status_persetujuan} /></div>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <Card pad={false} title="Barang dalam perjalanan ke lokasi Anda">
          {!incoming.length ? <Empty>Tidak ada kiriman yang sedang dalam perjalanan.</Empty> : (
            <table className="tbl"><thead><tr><th>Transfer</th><th>Surat jalan</th><th>Dari</th><th>Ke</th><th className="!text-right">Lot</th><th>Dibuat</th><th /></tr></thead>
              <tbody>{incoming.map((t) => (
                <tr key={t.id_transfer}><td className="mono text-fg">{t.id_transfer}</td><td className="mono">{t.no_surat_jalan}</td><td>{L.lokName(t.lokasi_asal)}</td><td>{L.lokName(t.lokasi_tujuan)}</td><td className="num">{t.transfer_detail.length}</td><td>{fmtDateTime(t.created_at)}</td>
                  <td className="text-right"><Button size="sm" variant="primary" onClick={() => { setRcv(t); setSj(""); setScanned([]); }}>Terima</Button></td></tr>
              ))}</tbody></table>
          )}
        </Card>
      )}

      <Modal open={!!f} onClose={() => setF(null)} wide title="Alokasi & transfer FG"
        footer={<><Button variant="ghost" onClick={() => setF(null)}>Batal</Button><Button variant="primary" loading={busy} onClick={create}>Simpan sebagai Draf</Button></>}>
        {f && <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Untuk SO (opsional)"><Select placeholder="Stok umum" value={f.id_so} onChange={(e) => { const s = data?.so.find((x) => x.id_so === e.target.value); setF({ ...f, id_so: e.target.value, tujuan: s?.id_lokasi ?? f.tujuan, lots: [] }); }} options={(data?.so ?? []).map((s) => ({ value: s.id_so, label: `${s.id_so} · ${s.status_so}` }))} /></Field>
            <Field label="Dari"><Select value={f.asal} onChange={(e) => setF({ ...f, asal: e.target.value, lots: [] })} options={L.lokasi.map((l) => ({ value: l.id_lokasi, label: l.nama_lokasi }))} /></Field>
            <Field label="Ke"><Select placeholder="Pilih…" value={f.tujuan} onChange={(e) => setF({ ...f, tujuan: e.target.value })} options={tujuanOpts} /></Field>
          </div>
          <p className="text-xs font-medium text-muted">Pilih lot FG ({f.lots.length} dipilih)</p>
          {!avail.length ? <p className="text-sm text-faint">Tidak ada FG tersedia di lokasi asal{f.id_so ? " untuk item SO ini" : ""}.</p> : (
            <div className="grid gap-2 sm:grid-cols-2">{avail.map((s) => {
              const on = f.lots.includes(s.id_lot);
              return <button key={s.id_lot} onClick={() => setF({ ...f, lots: on ? f.lots.filter((x) => x !== s.id_lot) : [...f.lots, s.id_lot] })}
                className={cn("flex items-center gap-3 rounded-lg border px-3 py-2 text-left text-[13px]", on ? "border-emerald-400/40 bg-emerald-400/[0.08]" : "border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.04]")}>
                {on ? <CheckCircle2 className="size-4 text-emerald-400" /> : <Circle className="size-4 text-faint" />}
                <div className="min-w-0"><p className="mono text-fg">{s.id_lot}</p><p className="truncate text-xs text-muted">{L.itemName(s.lot?.id_item)} · {fmtNum(s.qty)} pcs · {fmtNum(s.berat, 2)} g</p></div>
              </button>;
            })}</div>
          )}
        </div>}
      </Modal>
      <Modal open={!!rcv} onClose={() => setRcv(null)} title={`Terima ${rcv?.id_transfer ?? ""}`}
        footer={<><Button variant="ghost" onClick={() => setRcv(null)}>Batal</Button><Button variant="primary" loading={busy} disabled={!sj || scanned.length !== rcv?.transfer_detail.length} onClick={terima}>Konfirmasi terima</Button></>}>
        {rcv && <div className="space-y-4">
          <ScanInput label="1. Scan nomor surat jalan" onScan={(c) => c === rcv.no_surat_jalan ? setSj(c) : toast(`Surat jalan ${c} tidak cocok`, "err")} autoFocus />
          {sj && <p className="text-xs text-emerald-300">Surat jalan {sj} cocok.</p>}
          <ScanInput label="2. Scan setiap barcode FG" onScan={(c) => {
            if (!rcv.transfer_detail.some((d) => d.id_lot === c)) return toast(`Lot ${c} tidak ada di kiriman ini`, "err");
            if (!scanned.includes(c)) setScanned([...scanned, c]);
          }} />
          <ul className="space-y-1.5">{rcv.transfer_detail.map((d) => (
            <li key={d.id_lot} className="flex items-center gap-2 text-[13px]">{scanned.includes(d.id_lot) ? <CheckCircle2 className="size-4 text-emerald-400" /> : <Circle className="size-4 text-faint" />}<span className="mono">{d.id_lot}</span><span className="text-muted">{L.itemName(d.lot?.id_item)}</span></li>
          ))}</ul>
        </div>}
      </Modal>
    </>
  );
}
