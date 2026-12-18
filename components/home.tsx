"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { modulDef } from "@/lib/modules";
import { useMe } from "./me";
import { Icon } from "./icon";
import { Badge, Card, Empty, PageHeader, Stat, useData } from "./ui";

const APPROVABLE: Record<string, { tabel: string; pk: string; label: string; page: string }[]> = {
  "Sales & Distribution": [
    { tabel: "sales_order", pk: "id_so", label: "Sales Order", page: "sales-order" },
    { tabel: "transfer_fg", pk: "id_transfer", label: "Alokasi & transfer", page: "alokasi-transfer-fg" },
  ],
  Production: [
    { tabel: "template_bom", pk: "id_template", label: "Template BOM", page: "template-bom-routing" },
    { tabel: "sumber_daya", pk: "id_sumber_daya", label: "Sumber daya", page: "data-kapasitas" },
    { tabel: "kalender_kerja", pk: "tanggal", label: "Kalender kerja", page: "data-kapasitas" },
    { tabel: "bom", pk: "id_bom", label: "BOM final", page: "sampel-bom" },
    { tabel: "spk", pk: "id_spk", label: "Rilis SPK", page: "spk" },
    { tabel: "hasil_spk", pk: "id_hasil", label: "Hasil SPK (susut)", page: "spk" },
  ],
  Procurement: [
    { tabel: "vendor", pk: "id_vendor", label: "Vendor & harga", page: "vendor-harga-leadtime" },
    { tabel: "pr", pk: "id_pr", label: "Purchase Requisition", page: "purchase-requisition" },
    { tabel: "po", pk: "id_po", label: "Purchase Order", page: "rfq-purchase-order" },
    { tabel: "invoice_vendor", pk: "id_invoice", label: "Tagihan vendor", page: "invoice-three-way-match" },
  ],
  Inventory: [
    { tabel: "item", pk: "id_item", label: "Item", page: "master-item" },
    { tabel: "retur_vendor", pk: "id_retur", label: "Retur vendor", page: "penerimaan-qc" },
    { tabel: "stock_opname", pk: "id_opname", label: "Penyesuaian opname", page: "stock-opname" },
  ],
};

export function ModuleHome({ stats }: { stats: { label: string; value: React.ReactNode; sub?: string; tone?: "default" | "green" | "amber" | "red" }[] | null }) {
  const me = useMe();
  const mod = modulDef(me.modul);
  const { data: pending } = useData(async () => {
    const out: { id: string; label: string; page: string; status: string }[] = [];
    for (const a of APPROVABLE[me.modul]) {
      const { data } = await sb().from(a.tabel).select(`${a.pk}, status_persetujuan`)
        .in("status_persetujuan", ["Menunggu persetujuan", "Ditolak"]).limit(20);
      ((data ?? []) as unknown as Record<string, string>[]).forEach((r) => out.push({ id: String(r[a.pk]), label: a.label, page: a.page, status: r.status_persetujuan }));
    }
    return out;
  }, [me.modul]);

  const jam = new Date().getHours();
  const salam = jam < 11 ? "Selamat pagi" : jam < 15 ? "Selamat siang" : jam < 19 ? "Selamat sore" : "Selamat malam";

  return (
    <>
      <PageHeader crumb={`${me.modul} · ${me.peran}${me.nama_lokasi ? " · " + me.nama_lokasi : ""}`}
        title={`${salam}, ${me.nama.split(" ")[0]}`}
        desc={me.peran === "Kepala"
          ? "Pantau dokumen yang menunggu persetujuan Anda dan kondisi modul secara realtime."
          : "Jalankan transaksi harian modul Anda. Dokumen yang Anda ajukan akan diteruskan ke Kepala."} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(stats ?? Array.from({ length: 4 }, () => ({ label: "…", value: "…" }))).map((s, i) => <Stat key={i} {...s} />)}
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card title={me.peran === "Kepala" ? "Menunggu persetujuan & ditolak" : "Status dokumen (menunggu / ditolak)"} pad={false}>
          {!pending?.length ? <Empty>Tidak ada dokumen yang menunggu.</Empty> : (
            <ul className="divide-y divide-white/[0.05]">
              {pending.map((p) => (
                <li key={p.label + p.id}>
                  <Link href={`/${mod.slug}/${p.page}`} className="flex items-center gap-3 px-5 py-3 text-[13px] hover:bg-white/[0.025]">
                    <span className="mono text-fg">{p.id}</span>
                    <span className="flex-1 text-muted">{p.label}</span>
                    <Badge>{p.status}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Halaman modul" pad={false}>
          <ul className="grid grid-cols-1 divide-y divide-white/[0.05]">
            {mod.pages.map((p) => (
              <li key={p.slug}>
                <Link href={`/${mod.slug}/${p.slug}`} className="group flex items-center gap-3 px-5 py-2.5 text-[13px] text-muted hover:bg-white/[0.025] hover:text-fg">
                  <Icon name={p.icon} className="size-4 text-faint group-hover:text-accent" />
                  <span className="flex-1">{p.label}</span>
                  <ArrowUpRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
