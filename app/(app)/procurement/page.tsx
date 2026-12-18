"use client";
import { sb } from "@/lib/supabase/client";
import { today } from "@/lib/format";
import { ModuleHome } from "@/components/home";
import { useData } from "@/components/ui";

export default function ProcurementHome() {
  const { data } = useData(async () => {
    const c = sb();
    const [mr, po, late, inv] = await Promise.all([
      c.from("material_request").select("id_mr", { count: "exact", head: true }).eq("status_mr", "Terbuka"),
      c.from("po").select("id_po", { count: "exact", head: true }).eq("status_persetujuan", "Disetujui").neq("status_po", "Ditutup"),
      c.from("po").select("id_po", { count: "exact", head: true }).eq("status_persetujuan", "Disetujui").neq("status_po", "Ditutup").lt("eta", today()),
      c.from("invoice_vendor").select("id_invoice", { count: "exact", head: true }).eq("status_bayar", "Siap bayar"),
    ]);
    return [
      { label: "MR terbuka", value: mr.count ?? 0, sub: "Dari MRP & stok minimum", tone: "amber" as const },
      { label: "PO berjalan", value: po.count ?? 0, sub: "Terbuka / sebagian" },
      { label: "PO terlambat", value: late.count ?? 0, sub: "ETA terlewati", tone: (late.count ? "red" : "green") as "red" | "green" },
      { label: "Tagihan siap bayar", value: inv.count ?? 0, sub: "Diteruskan ke Finance", tone: "green" as const },
    ];
  });
  return <ModuleHome stats={data} />;
}
