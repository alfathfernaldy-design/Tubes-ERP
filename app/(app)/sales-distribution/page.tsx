"use client";
import { sb } from "@/lib/supabase/client";
import { fmtRp } from "@/lib/format";
import { ModuleHome } from "@/components/home";
import { useData } from "@/components/ui";

export default function SalesHome() {
  const { data } = useData(async () => {
    const c = sb();
    const awal = new Date(); awal.setDate(1);
    const [so, jual, ar, siap] = await Promise.all([
      c.from("sales_order").select("id_so", { count: "exact", head: true }).neq("status_so", "Terjual"),
      c.from("penjualan").select("total").gte("tgl_jual", awal.toISOString()),
      c.from("piutang").select("jumlah").eq("status_piutang", "Belum lunas"),
      c.from("sales_order").select("id_so", { count: "exact", head: true }).in("status_so", ["FG siap", "Stok tersedia"]),
    ]);
    const sum = (r: { data: { [k: string]: unknown }[] | null }, k: string) => (r.data ?? []).reduce((a, x) => a + Number(x[k]), 0);
    return [
      { label: "SO aktif", value: so.count ?? 0, sub: "Belum terjual" },
      { label: "Penjualan bulan ini", value: fmtRp(sum(jual, "total")), tone: "green" as const },
      { label: "Piutang berjalan", value: fmtRp(sum(ar, "jumlah")), sub: "Untuk Finance", tone: "amber" as const },
      { label: "FG siap dialokasikan", value: siap.count ?? 0, sub: "Ajukan alokasi & transfer" },
    ];
  });
  return <ModuleHome stats={data} />;
}
