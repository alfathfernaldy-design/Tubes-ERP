"use client";
import { useRef, useState } from "react";
import { Download, FileUp, Upload } from "lucide-react";
import { errMsg, parseCsv } from "@/lib/format";
import { Button, Modal, cn, useToast } from "./ui";

/**
 * Wishlist BM4 "Sistem upload database yang mudah": unggah massal lewat CSV.
 * Alur: unduh contoh → isi di Excel → pilih file → pratinjau + cek per baris → impor.
 */
export type CsvCol = { key: string; label: string; wajib?: boolean; ket?: string };
export type CsvCheck<T> = { ok: true; value: T } | { ok: false; error: string };

export function CsvImport<T>({ title, desc, cols, contoh, fileName, check, onImport, onDone, label = "Impor CSV" }: {
  title: string;
  desc?: string;
  cols: CsvCol[];
  contoh: string[][];
  fileName: string;
  check: (row: Record<string, string>, i: number) => CsvCheck<T>;
  onImport: (rows: T[]) => Promise<string>;
  onDone?: () => void;
  label?: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ raw: Record<string, string>; res: CsvCheck<T> }[] | null>(null);
  const [nama, setNama] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const close = () => { setOpen(false); setRows(null); setNama(""); };
  const unduhContoh = () => {
    const s = [cols.map((c) => c.key), ...contoh].map((r) => r.join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + s], { type: "text/csv" }));
    a.download = fileName; a.click();
  };
  const baca = async (f: File) => {
    const raw = parseCsv((await f.text()).replace(/^﻿/, ""));
    setNama(f.name);
    setRows(raw.map((r, i) => ({ raw: r, res: check(r, i) })));
  };
  const valid = (rows ?? []).filter((r) => r.res.ok).map((r) => (r.res as { value: T }).value);
  const salah = (rows ?? []).filter((r) => !r.res.ok).length;
  const impor = async () => {
    setBusy(true);
    try {
      const msg = await onImport(valid);
      toast(msg);
      close();
      onDone?.();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally { setBusy(false); }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}><Upload className="size-3.5" /> {label}</Button>
      <Modal open={open} onClose={close} title={title} wide
        footer={<>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button variant="primary" disabled={!valid.length || busy} onClick={impor}>
            {busy ? "Mengimpor…" : `Impor ${valid.length} baris`}
          </Button>
        </>}>
        <div className="space-y-4">
          {desc && <p className="text-[13px] text-muted">{desc}</p>}
          <div className="rounded-lg border border-white/[0.07] bg-white/[0.02]">
            <p className="border-b border-white/[0.06] px-3 py-2 text-xs font-medium text-muted">Kolom file (baris pertama = header, pemisah ; atau ,)</p>
            <div className="overflow-x-auto"><table className="tbl">
              <tbody>{cols.map((c) => (
                <tr key={c.key}>
                  <td className="mono whitespace-nowrap text-fg">{c.key}{c.wajib && <span className="text-rose-300"> *</span>}</td>
                  <td className="text-muted">{c.label}{c.ket && <span className="block text-[11px] text-faint">{c.ket}</span>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={unduhContoh}><Download className="size-3.5" /> Unduh contoh CSV</Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) baca(f); e.target.value = ""; }} />
            <Button variant="primary" onClick={() => fileRef.current?.click()}><FileUp className="size-3.5" /> Pilih file CSV</Button>
            {nama && <span className="self-center text-xs text-faint">{nama}</span>}
          </div>
          {rows && (
            rows.length === 0 ? <p className="text-sm text-rose-300">File kosong atau hanya berisi header.</p> : (
              <div>
                <p className="mb-2 text-xs text-muted">
                  <span className="text-emerald-300">{valid.length} baris siap</span>
                  {salah > 0 && <span className="text-rose-300"> · {salah} baris bermasalah (dilewati)</span>}
                </p>
                <div className="max-h-[38vh] overflow-auto rounded-lg border border-white/[0.07]">
                  <table className="tbl">
                    <thead><tr><th>#</th>{cols.map((c) => <th key={c.key}>{c.key}</th>)}<th>Cek</th></tr></thead>
                    <tbody>{rows.map((r, i) => (
                      <tr key={i} className={cn(!r.res.ok && "bg-rose-500/[0.06]")}>
                        <td className="text-faint">{i + 2}</td>
                        {cols.map((c) => <td key={c.key} className="whitespace-nowrap">{r.raw[c.key] || <span className="text-faint">—</span>}</td>)}
                        <td className={cn("whitespace-nowrap text-xs", r.res.ok ? "text-emerald-300" : "text-rose-300")}>{r.res.ok ? "OK" : r.res.error}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </div>
      </Modal>
    </>
  );
}

/** cari item dari kode_item / id_item / nama_item (tidak peka huruf besar) */
export function cariItem<I extends { id_item: string; kode_item: string; nama_item: string }>(items: I[], v: string) {
  const s = v.trim().toLowerCase();
  if (!s) return undefined;
  return items.find((i) => i.kode_item.toLowerCase() === s || i.id_item.toLowerCase() === s) ?? items.find((i) => i.nama_item.toLowerCase() === s);
}

/** angka dari CSV/Excel Indonesia: "1.250.000", "1250000", "1,4", "0.2" */
export function angka(v: string | undefined, def = 0): number {
  let s = (v ?? "").trim().replace(/[^\d.,-]/g, "");
  if (!s) return def;
  if ((s.match(/\./g) ?? []).length > 1 || (s.includes(".") && s.includes(","))) s = s.replace(/\./g, "");
  return Number(s.replace(",", "."));
}
