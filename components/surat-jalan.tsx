"use client";
import { fmtDate, fmtNum } from "@/lib/format";
import { useLookups } from "@/lib/lookups";
import { Barcode } from "./scan";
import { Button, Modal } from "./ui";

export type SjData = {
  no_surat_jalan: string; id_transfer: string; id_so: string | null; lokasi_asal: string; lokasi_tujuan: string; tanggal: string;
  lines: { id_lot: string; id_item: string; qty: number; berat: number }[];
};

export function SuratJalan({ sj, onClose }: { sj: SjData | null; onClose: () => void }) {
  const L = useLookups();
  return (
    <Modal open={!!sj} onClose={onClose} wide title={`Surat jalan ${sj?.no_surat_jalan ?? ""}`}
      footer={<><Button variant="ghost" onClick={onClose}>Tutup</Button><Button variant="primary" onClick={() => window.print()}>Cetak</Button></>}>
      {sj && (
        <div className="rounded-lg bg-white p-6 text-[13px] text-black">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-lg font-bold">PT Megah Abadi</p>
              <p className="text-xs text-zinc-600">Surat Jalan Transfer FG</p>
            </div>
            <Barcode value={sj.no_surat_jalan} height={36} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <p><b>No. transfer:</b> {sj.id_transfer}</p><p><b>Tanggal:</b> {fmtDate(sj.tanggal)}</p>
            <p><b>Dari:</b> {L.lokName(sj.lokasi_asal)}</p><p><b>Ke:</b> {L.lokName(sj.lokasi_tujuan)}</p>
            <p><b>Sales order:</b> {sj.id_so ?? "—"}</p>
          </div>
          <table className="mt-4 w-full border-collapse text-xs">
            <thead><tr className="border-b border-black">{["Lot / barcode", "Item", "Qty", "Berat (g)"].map((h) => <th key={h} className="py-1 text-left">{h}</th>)}</tr></thead>
            <tbody>{sj.lines.map((l) => (
              <tr key={l.id_lot} className="border-b border-zinc-300"><td className="py-1 font-mono">{l.id_lot}</td><td>{L.itemName(l.id_item)}</td><td>{fmtNum(l.qty)}</td><td>{fmtNum(l.berat)}</td></tr>
            ))}</tbody>
          </table>
          <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">{["Gudang", "Pengirim", "Penerima"].map((x) => <div key={x}><div className="h-12" /><div className="border-t border-black pt-1">{x}</div></div>)}</div>
        </div>
      )}
    </Modal>
  );
}
