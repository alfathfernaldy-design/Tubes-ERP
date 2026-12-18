"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Empty, Loading, cn } from "./ui";

export type Col<T> = { key: string; label: string; render?: (r: T) => ReactNode; num?: boolean; className?: string };

/** Tabel daftar dengan pencarian & filter status (bagian 7 PRD: setiap halaman daftar punya filter status persetujuan) */
export function DataTable<T extends Record<string, unknown>>({
  rows, cols, loading, onRowClick, statusKey, statusOptions, searchKeys, toolbar, empty, rowKey, selected,
}: {
  rows: T[] | null; cols: Col<T>[]; loading?: boolean; onRowClick?: (r: T) => void;
  statusKey?: string; statusOptions?: { value: string; label: string }[]; searchKeys?: string[];
  toolbar?: ReactNode; empty?: ReactNode; rowKey: (r: T) => string; selected?: string | null;
}) {
  const [q, setQ] = useState("");
  const [st, setSt] = useState("");
  const filtered = useMemo(() => {
    let r = rows ?? [];
    if (st && statusKey) r = r.filter((x) => String(x[statusKey]) === st);
    if (q.trim()) {
      const s = q.toLowerCase();
      const keys = searchKeys ?? cols.map((c) => c.key);
      r = r.filter((x) => keys.some((k) => String(k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)?.[p], x) ?? "").toLowerCase().includes(s)));
    }
    return r;
  }, [rows, q, st, statusKey, searchKeys, cols]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-3">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari…" aria-label="Cari" className="field !h-8 !py-1 !pl-8 text-xs" />
        </div>
        {statusKey && statusOptions && (
          <select value={st} onChange={(e) => setSt(e.target.value)} aria-label="Filter status" className="field !h-8 !w-auto !py-1 text-xs">
            <option value="">Semua status</option>
            {statusOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">{toolbar}</div>
      </div>
      {loading && !rows ? <Loading /> : !filtered.length ? <Empty>{empty}</Empty> : (
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr>{cols.map((c) => <th key={c.key} className={cn(c.num && "!text-right", c.className)}>{c.label}</th>)}</tr></thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cn(onRowClick && "cursor-pointer", selected === rowKey(r) && "!bg-emerald-400/[0.06]")}>
                  {cols.map((c) => (
                    <td key={c.key} className={cn(c.num && "num", c.className)}>
                      {c.render ? c.render(r) : String(r[c.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
