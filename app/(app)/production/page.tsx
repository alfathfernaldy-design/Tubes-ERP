"use client";
import { sb } from "@/lib/supabase/client";
import { ModuleHome } from "@/components/home";
import { useData } from "@/components/ui";

export default function ProductionHome() {
  const { data } = useData(async () => {
    const c = sb();
    const [req, aktif, mr, susut] = await Promise.all([
      c.from("sales_order").select("id_so", { count: "exact", head: true }).eq("status_so", "Permintaan produksi"),
      c.from("spk").select("id_spk", { count: "exact", head: true }).in("status_spk", ["Dirilis", "Bahan keluar", "Dalam produksi", "QC"]),
      c.from("material_request").select("id_mr", { count: "exact", head: true }).in("status_mr", ["Terbuka", "Diproses menjadi PR"]),
      c.from("hasil_spk").select("id_hasil", { count: "exact", head: true }).eq("status_persetujuan", "Menunggu persetujuan"),
    ]);
    return [
      { label: "Permintaan produksi baru", value: req.count ?? 0, sub: "SO dari Sales & Distribution", tone: "amber" as const },
      { label: "SPK berjalan", value: aktif.count ?? 0, sub: "Dirilis s.d. QC" },
      { label: "MR belum terpenuhi", value: mr.count ?? 0, sub: "Menunggu Procurement" },
      { label: "Susut di atas toleransi", value: susut.count ?? 0, sub: "Perlu persetujuan Kepala", tone: (susut.count ? "red" : "green") as "red" | "green" },
    ];
  });
  return <ModuleHome stats={data} />;
}
