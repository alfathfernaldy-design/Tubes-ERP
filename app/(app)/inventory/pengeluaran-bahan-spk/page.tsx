"use client";
import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDate, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ScanInput } from "@/components/scan";
import { Badge, Button, Card, Empty, Input, PageHeader, Progress, cn, useData, useToast } from "@/components/ui";

type Bahan = { id_spk_bahan: number; id_item: string; qty_rencana: number; berat_rencana: number; qty_keluar: number; berat_keluar: number };
type Spk = { id_spk: string; id_so: string | null; qty_rencana: number; tgl_mulai: string; tgl_selesai_rencana: string; status_spk: string; bom: { id_item_fg: string | null } | null; spk_bahan: Bahan[] };
type StokLot = { id_lot: string; id_rak: string | null; qty: number; berat: number; lot: { id_item: string } | null };
type Pick = { id_spk_bahan: number; id_lot: string; qty: string; berat: string };

export default function PengeluaranBahanPage() {
  const toast = useToast();
  const L = useLookups();
  const { data, reload } = useData(async () => {
    const c = sb();
    const [spk, stok] = await Promise.all([
      q<Spk>(c.from("spk").select("id_spk, id_so, qty_rencana, tgl_mulai, tgl_selesai_rencana, status_spk, bom(id_item_fg), spk_bahan(*)")
        .in("status_spk", ["Dirilis", "Bahan keluar", "Dalam produksi"]).order("tgl_mulai")),
      q<StokLot>(c.from("stok").select("id_lot, id_rak, qty, berat, lot(id_item), lokasi!inner(tipe)").eq("status_stok", "Tersedia").eq("lokasi.tipe", "Gudang")),
    ]);
    return { spk, stok };
  });
  useRealtime(["spk", "stok"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [busy, setBusy] = useState(false);
  const cur = data?.spk.find((s) => s.id_spk === sel);

  const lotsFor = useMemo(() => (id_item: string) => (data?.stok ?? []).filter((s) => s.lot?.id_item === id_item), [data]);

  const scan = (code: string) => {
    if (!cur) {
      if (data?.spk.some((s) => s.id_spk === code)) { setSel(code); setPicks([]); return; }
      return toast("Scan nomor SPK terlebih dahulu", "err");
    }
    const st = data?.stok.find((s) => s.id_lot === code);
    if (!st) return toast(`Lot ${code} tidak tersedia di gudang`, "err");
    const bahan = cur.spk_bahan.find((b) => b.id_item === st.lot?.id_item);
    if (!bahan) return toast(`Lot ${code} (${L.itemName(st.lot?.id_item)}) tidak termasuk bahan SPK ini`, "err");
    if (picks.some((p) => p.id_lot === code)) return toast("Lot sudah di-scan", "err");
    const sisaB = Math.max(0, bahan.berat_rencana - bahan.berat_keluar - picks.filter((p) => p.id_spk_bahan === bahan.id_spk_bahan).reduce((a, p) => a + Number(p.berat || 0), 0));
    const sisaQ = Math.max(0, bahan.qty_rencana - bahan.qty_keluar - picks.filter((p) => p.id_spk_bahan === bahan.id_spk_bahan).reduce((a, p) => a + Number(p.qty || 0), 0));
    setPicks([...picks, { id_spk_bahan: bahan.id_spk_bahan, id_lot: code, qty: String(Math.min(sisaQ, st.qty)), berat: String(+Math.min(sisaB, st.berat).toFixed(3)) }]);
  };

  const submit = async () => {
    if (!cur || !picks.length) return;
    setBusy(true);
    const { error } = await sb().rpc("rpc_keluar_bahan", { p_id_spk: cur.id_spk, p_items: picks.map((p) => ({ ...p, qty: Number(p.qty) || 0, berat: Number(p.berat) || 0 })) });
    setBusy(false);
    if (error) return toast(errMsg(error), "err");
    toast(`Bahan untuk ${cur.id_spk} dikeluarkan. Production telah diberi tahu.`);
    setPicks([]);
    reload();
  };

  return (
    <>
      <PageHeader crumb="Inventory" title="Pengeluaran Bahan SPK"
        desc="Keluarkan bahan sesuai daftar bahan SPK yang dirilis Production. Scan SPK, lalu scan lot yang diambil; stok berkurang otomatis per lot." />
      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <Card pad={false} title="SPK dirilis">
          {!data?.spk.length ? <Empty>Tidak ada SPK yang menunggu bahan.</Empty> : (
            <ul className="divide-y divide-white/[0.05]">
              {data.spk.map((s) => {
                const tot = s.spk_bahan.reduce((a, b) => a + b.berat_rencana, 0);
                const out = s.spk_bahan.reduce((a, b) => a + b.berat_keluar, 0);
                return (
                  <li key={s.id_spk}>
                    <button onClick={() => { setSel(s.id_spk); setPicks([]); }}
                      className={cn("w-full px-5 py-3 text-left transition-colors hover:bg-white/[0.03]", sel === s.id_spk && "bg-emerald-400/[0.06]")}>
                      <div className="flex items-center justify-between"><span className="mono text-[13px] text-fg">{s.id_spk}</span><Badge>{s.status_spk}</Badge></div>
                      <p className="mt-1 text-xs text-muted">{L.itemName(s.bom?.id_item_fg)} · {fmtNum(s.qty_rencana)} pcs · {s.id_so ?? "stok"}</p>
                      <div className="mt-2 flex items-center gap-2"><Progress value={tot ? (out / tot) * 100 : 0} /><span className="text-[10px] text-faint">{fmtNum(tot ? (out / tot) * 100 : 0, 0)}%</span></div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
          <Card title={cur ? `Daftar bahan ${cur.id_spk}` : "Scan SPK"}>
            <ScanInput onScan={scan} autoFocus placeholder={cur ? "Scan barcode lot bahan…" : "Scan nomor SPK…"} />
            {cur && (
              <>
                <p className="mt-3 text-xs text-faint">Mulai {fmtDate(cur.tgl_mulai)} · selesai rencana {fmtDate(cur.tgl_selesai_rencana)}</p>
                <div className="mt-4 overflow-x-auto">
                  <table className="tbl">
                    <thead><tr><th>Bahan</th><th className="!text-right">Rencana</th><th className="!text-right">Sudah keluar</th><th className="!text-right">Sisa</th><th>Lot tersedia di gudang</th></tr></thead>
                    <tbody>
                      {cur.spk_bahan.map((b) => (
                        <tr key={b.id_spk_bahan}>
                          <td className="text-fg">{L.itemName(b.id_item)}</td>
                          <td className="num">{fmtNum(b.qty_rencana)} / {fmtNum(b.berat_rencana)} g</td>
                          <td className="num">{fmtNum(b.qty_keluar)} / {fmtNum(b.berat_keluar)} g</td>
                          <td className="num text-amber-200">{fmtNum(Math.max(0, b.berat_rencana - b.berat_keluar))} g</td>
                          <td>
                            <div className="flex flex-wrap gap-1">
                              {lotsFor(b.id_item).map((s) => (
                                <button key={s.id_lot + s.id_rak} onClick={() => scan(s.id_lot)} title="Klik untuk memilih (sama dengan scan)"
                                  className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] hover:border-emerald-400/40">
                                  {s.id_lot} · {L.rakName(s.id_rak)} · {fmtNum(s.berat)}g
                                </button>
                              ))}
                              {!lotsFor(b.id_item).length && <span className="text-xs text-rose-300">Tidak ada stok</span>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>

          {cur && (
            <Card title="Lot yang di-scan" actions={<Button variant="primary" disabled={!picks.length} loading={busy} onClick={submit}>Keluarkan bahan</Button>}>
              {!picks.length ? <p className="text-sm text-faint">Belum ada lot. Scan barcode lot atau klik lot di atas.</p> : (
                <table className="tbl">
                  <thead><tr><th>Lot</th><th>Bahan</th><th>Qty</th><th>Berat timbang (g)</th><th /></tr></thead>
                  <tbody>
                    {picks.map((p, i) => (
                      <tr key={p.id_lot}>
                        <td className="mono text-fg">{p.id_lot}</td>
                        <td>{L.itemName(cur.spk_bahan.find((b) => b.id_spk_bahan === p.id_spk_bahan)?.id_item)}</td>
                        <td><Input type="number" step="0.01" className="!w-24" value={p.qty} onChange={(e) => setPicks(picks.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} /></td>
                        <td><Input type="number" step="0.001" className="!w-28" value={p.berat} onChange={(e) => setPicks(picks.map((x, j) => j === i ? { ...x, berat: e.target.value } : x))} /></td>
                        <td className="text-right"><button onClick={() => setPicks(picks.filter((_, j) => j !== i))} className="rounded p-1 text-faint hover:text-rose-300" aria-label="Hapus"><Trash2 className="size-4" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
