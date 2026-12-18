"use client";
import { useState } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDateTime, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ScanInput } from "@/components/scan";
import { SuratJalan, type SjData } from "@/components/surat-jalan";
import { DataTable } from "@/components/table";
import { Badge, Button, Card, Empty, PageHeader, ReadOnlyNote, Tabs, cn, useData, useToast } from "@/components/ui";

type Det = { id_transfer_detail: number; id_lot: string; qty: number; berat: number; sudah_dipick: boolean; lot: { id_item: string } | null };
type Trf = { id_transfer: string; id_so: string | null; lokasi_asal: string; lokasi_tujuan: string; no_surat_jalan: string | null; status_transfer: string; status_persetujuan: string; created_at: string; transfer_detail: Det[] };

export default function TransferFgPage() {
  const toast = useToast();
  const L = useLookups();
  const [tab, setTab] = useState<"picking" | "riwayat">("picking");
  const { data, reload } = useData(() =>
    q<Trf>(sb().from("transfer_fg").select("*, transfer_detail(id_transfer_detail, id_lot, qty, berat, sudah_dipick, lot(id_item))").eq("status_persetujuan", "Disetujui").order("created_at", { ascending: false })));
  useRealtime(["transfer_fg"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const [scanned, setScanned] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [sj, setSj] = useState<SjData | null>(null);

  const antre = (data ?? []).filter((t) => t.status_transfer === "Diajukan");
  const cur = antre.find((t) => t.id_transfer === sel);

  const scan = (code: string) => {
    if (!cur) {
      if (antre.some((t) => t.id_transfer === code)) { setSel(code); setScanned([]); return; }
      return toast("Pilih / scan nomor transfer terlebih dahulu", "err");
    }
    if (!cur.transfer_detail.some((d) => d.id_lot === code)) return toast(`Lot ${code} tidak ada di daftar transfer ini`, "err");
    if (scanned.includes(code)) return toast(`Lot ${code} sudah di-scan`, "err");
    setScanned([...scanned, code]);
  };
  const toSj = (t: Trf, no: string): SjData => ({
    no_surat_jalan: no, id_transfer: t.id_transfer, id_so: t.id_so, lokasi_asal: t.lokasi_asal, lokasi_tujuan: t.lokasi_tujuan,
    tanggal: new Date().toISOString(), lines: t.transfer_detail.map((d) => ({ id_lot: d.id_lot, id_item: d.lot?.id_item ?? "", qty: d.qty, berat: d.berat })),
  });
  const submit = async () => {
    if (!cur) return;
    setBusy(true);
    const { data: no, error } = await sb().rpc("rpc_picking", { p_id_transfer: cur.id_transfer, p_lots: scanned });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`Surat jalan ${no} dibuat. Stok dalam perjalanan ke ${L.lokName(cur.lokasi_tujuan)}.`);
    setSj(toSj(cur, no));
    setSel(null); setScanned([]);
    reload();
  };

  return (
    <>
      <PageHeader crumb="Inventory" title="Transfer FG"
        desc="Proses transfer FG yang disetujui Kepala Sales & Distribution: picking dengan scan setiap lot, packing, lalu cetak surat jalan." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: "picking", label: "Antrean picking", count: antre.length }, { value: "riwayat", label: "Riwayat transfer" }]} /></div>

      {tab === "picking" ? (
        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          <Card pad={false} title="Disetujui, menunggu picking">
            {!antre.length ? <Empty>Tidak ada antrean.</Empty> : (
              <ul className="divide-y divide-white/[0.05]">
                {antre.map((t) => (
                  <li key={t.id_transfer}>
                    <button onClick={() => { setSel(t.id_transfer); setScanned([]); }} className={cn("w-full px-5 py-3 text-left hover:bg-white/[0.03]", sel === t.id_transfer && "bg-emerald-400/[0.06]")}>
                      <div className="flex justify-between"><span className="mono text-[13px] text-fg">{t.id_transfer}</span><span className="text-[11px] text-faint">{t.transfer_detail.length} lot</span></div>
                      <p className="mt-1 text-xs text-muted">{L.lokName(t.lokasi_asal)} → {L.lokName(t.lokasi_tujuan)}</p>
                      {t.id_so && <p className="mt-0.5 text-[11px] text-faint">{t.id_so}</p>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={cur ? `Picking ${cur.id_transfer}` : "Picking"}
            actions={cur && <Button variant="primary" loading={busy} disabled={scanned.length !== cur.transfer_detail.length} onClick={submit}>Packing & buat surat jalan</Button>}>
            <ScanInput onScan={scan} autoFocus placeholder={cur ? "Scan barcode lot FG…" : "Scan nomor transfer…"} />
            {cur && (
              <>
                <ReadOnlyNote>Data transfer dari Sales & Distribution (hanya baca). Semua lot wajib di-scan.</ReadOnlyNote>
                <ul className="space-y-2">
                  {cur.transfer_detail.map((d) => {
                    const ok = scanned.includes(d.id_lot);
                    return (
                      <li key={d.id_transfer_detail} className={cn("flex items-center gap-3 rounded-lg border px-3 py-2.5 text-[13px]", ok ? "border-emerald-400/30 bg-emerald-400/[0.06]" : "border-white/[0.07] bg-white/[0.02]")}>
                        {ok ? <CheckCircle2 className="size-4 text-emerald-400" /> : <Circle className="size-4 text-faint" />}
                        <span className="mono text-fg">{d.id_lot}</span>
                        <span className="flex-1 text-muted">{L.itemName(d.lot?.id_item)}</span>
                        <span className="mono text-xs text-muted">{fmtNum(d.qty)} pcs · {fmtNum(d.berat)} g</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-xs text-faint">{scanned.length} / {cur.transfer_detail.length} lot ter-scan</p>
              </>
            )}
          </Card>
        </div>
      ) : (
        <Card pad={false}>
          <DataTable rows={data} rowKey={(r) => r.id_transfer} statusKey="status_transfer" statusOptions={["Diajukan", "Dalam perjalanan", "Diterima"].map((v) => ({ value: v, label: v }))}
            cols={[
              { key: "id_transfer", label: "Transfer", render: (r) => <span className="mono text-fg">{r.id_transfer}</span> },
              { key: "rute", label: "Rute", render: (r) => `${L.lokName(r.lokasi_asal)} → ${L.lokName(r.lokasi_tujuan)}` },
              { key: "id_so", label: "SO", render: (r) => <span className="mono text-muted">{r.id_so ?? "—"}</span> },
              { key: "lot", label: "Lot", num: true, render: (r) => r.transfer_detail.length },
              { key: "no_surat_jalan", label: "Surat jalan", render: (r) => <span className="mono">{r.no_surat_jalan ?? "—"}</span> },
              { key: "status_transfer", label: "Status", render: (r) => <Badge>{r.status_transfer}</Badge> },
              { key: "created_at", label: "Dibuat", render: (r) => fmtDateTime(r.created_at) },
              { key: "a", label: "", render: (r) => r.no_surat_jalan && <Button size="sm" variant="ghost" onClick={() => setSj(toSj(r, r.no_surat_jalan!))}>Surat jalan</Button> },
            ]} />
        </Card>
      )}
      <SuratJalan sj={sj} onClose={() => setSj(null)} />
    </>
  );
}
