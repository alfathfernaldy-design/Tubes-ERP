"use client";
import { useEffect, useState } from "react";
import { sb } from "./supabase/client";

export type Item = {
  id_item: string; kode_item: string; nama_item: string; kategori: string; family_produk: string | null;
  kelompok_item: string | null; satuan_1: string; satuan_2: string; stok_minimum: number; harga_jual: number | null;
  aktif: boolean; status_persetujuan: string; catatan_tolak: string | null; sumber_pengajuan: string | null;
};
export type Lokasi = { id_lokasi: string; nama_lokasi: string; tipe: string; status_aktif: boolean };
export type Rak = { id_rak: string; id_lokasi: string; kode_rak: string };

type L = { items: Map<string, Item>; lokasi: Map<string, Lokasi>; rak: Map<string, Rak> };
let cache: Promise<L> | null = null;

async function load(): Promise<L> {
  const c = sb();
  const [i, l, r] = await Promise.all([
    c.from("item").select("*").order("id_item"),
    c.from("lokasi").select("*").order("id_lokasi"),
    c.from("rak").select("*").order("kode_rak"),
  ]);
  return {
    items: new Map((i.data ?? []).map((x: Item) => [x.id_item, x])),
    lokasi: new Map((l.data ?? []).map((x: Lokasi) => [x.id_lokasi, x])),
    rak: new Map((r.data ?? []).map((x: Rak) => [x.id_rak, x])),
  };
}

export function invalidateLookups() { cache = null; }

/** Data master kecil (item, lokasi, rak) dimuat sekali lalu dipakai untuk menampilkan nama */
export function useLookups() {
  const [d, setD] = useState<L | null>(null);
  useEffect(() => {
    let live = true;
    (cache ??= load()).then((x) => live && setD(x));
    return () => { live = false; };
  }, []);
  const itemName = (id?: string | null) => (id ? d?.items.get(id)?.nama_item ?? id : "—");
  const lokName = (id?: string | null) => (id ? d?.lokasi.get(id)?.nama_lokasi ?? id : "—");
  const rakName = (id?: string | null) => (id ? d?.rak.get(id)?.kode_rak ?? id : "—");
  return { ready: !!d, items: d ? [...d.items.values()] : [], lokasi: d ? [...d.lokasi.values()] : [], rak: d ? [...d.rak.values()] : [], itemName, lokName, rakName, item: (id?: string | null) => (id ? d?.items.get(id) : undefined) };
}

/** Refresh saat tabel berubah (Realtime) */
export function useRealtime(tables: string[], onChange: () => void) {
  useEffect(() => {
    const ch = sb().channel("rt-" + tables.join("-") + Math.random().toString(36).slice(2));
    tables.forEach((t) => ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => onChange()));
    ch.subscribe();
    return () => { sb().removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables.join(",")]);
}

export async function q<T = Record<string, unknown>>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
