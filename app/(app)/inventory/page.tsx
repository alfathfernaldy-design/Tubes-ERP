"use client";
import { sb } from "@/lib/supabase/client";
import { fmtNum } from "@/lib/format";
import { ModuleHome } from "@/components/home";
import { useData } from "@/components/ui";

export default function InventoryHome() {
  const { data } = useData(async () => {
    const c = sb();
    const [stok, po, spk, karantina] = await Promise.all([
      c.from("stok").select("berat, status_stok, lokasi!inner(tipe)").eq("lokasi.tipe", "Gudang"),
      c.from("po").select("id_po", { count: "exact", head: true }).eq("status_persetujuan", "Disetujui").neq("status_po", "Ditutup"),
      c.from("spk").select("id_spk", { count: "exact", head: true }).eq("status_spk", "Dirilis"),
      c.from("stok").select("id_stok", { count: "exact", head: true }).eq("status_stok", "Karantina QC"),
    ]);
    const tot = (stok.data ?? []).filter((s) => s.status_stok === "Tersedia").reduce((a, s) => a + Number(s.berat), 0);
    return [
      { label: "Stok gudang tersedia", value: fmtNum(tot, 1) + " g", sub: "Semua lot, satuan berat" },
      { label: "PO akan datang", value: po.count ?? 0, sub: "Disetujui, belum ditutup", tone: "amber" as const },
      { label: "SPK menunggu bahan", value: spk.count ?? 0, sub: "Dirilis Production", tone: "amber" as const },
      { label: "Lot karantina QC", value: karantina.count ?? 0, sub: "Menunggu inspeksi / rak" },
    ];
  });
  return <ModuleHome stats={data} />;
}
