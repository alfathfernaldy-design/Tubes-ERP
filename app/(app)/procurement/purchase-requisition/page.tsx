"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase/client";
import { fmtDate, fmtNum } from "@/lib/format";
import { q, useLookups, useRealtime } from "@/lib/lookups";
import { ApprovalActions, ApprovalHistory, RejectNote, STATUS_FILTER } from "@/components/approval";
import { DataTable } from "@/components/table";
import { Badge, Card, PageHeader, useData } from "@/components/ui";

type Det = { id_pr_detail: number; id_mr: string | null; id_item: string; qty: number; berat: number };
type Pr = { id_pr: string; tgl_pr: string; status_persetujuan: string; catatan_tolak: string | null; pr_detail: Det[]; po: { id_po: string; status_persetujuan: string }[] };

export default function PrPage() {
  const L = useLookups();
  const { data, loading, reload } = useData(() => q<Pr>(sb().from("pr").select("*, pr_detail(*), po(id_po, status_persetujuan)").order("id_pr", { ascending: false })));
  useRealtime(["pr"], reload);
  const [sel, setSel] = useState<string | null>(null);
  const cur = data?.find((p) => p.id_pr === sel) ?? null;

  return (
    <>
      <PageHeader crumb="Procurement" title="Purchase Requisition"
        desc="PR dibuat dari gabungan MR. PR wajib disetujui Kepala Procurement sebelum dilanjutkan ke RFQ & PO." />
      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card pad={false}>
          <DataTable rows={data} loading={loading} rowKey={(r) => r.id_pr} selected={sel} onRowClick={(r) => setSel(r.id_pr)} statusKey="status_persetujuan" statusOptions={STATUS_FILTER}
            cols={[
              { key: "id_pr", label: "PR", render: (r) => <span className="mono text-fg">{r.id_pr}</span> },
              { key: "tgl_pr", label: "Tanggal", render: (r) => fmtDate(r.tgl_pr) },
              { key: "item", label: "Item", render: (r) => <span className="text-muted">{r.pr_detail.map((d) => L.itemName(d.id_item)).join(", ")}</span> },
              { key: "berat", label: "Total berat (g)", num: true, render: (r) => fmtNum(r.pr_detail.reduce((a, d) => a + Number(d.berat), 0)) },
              { key: "po", label: "PO", render: (r) => <span className="mono text-xs text-muted">{r.po.map((p) => p.id_po).join(", ") || "—"}</span> },
              { key: "status_persetujuan", label: "Persetujuan", render: (r) => <Badge>{r.status_persetujuan}</Badge> },
            ]} />
        </Card>
        <Card title={cur ? cur.id_pr : "Detail PR"} className="xl:sticky xl:top-6 xl:self-start">
          {!cur ? <p className="text-sm text-faint">Pilih PR untuk melihat detail.</p> : (
            <div className="space-y-4">
              <table className="tbl">
                <thead><tr><th>Item</th><th>MR</th><th className="!text-right">Qty</th><th className="!text-right">Berat</th></tr></thead>
                <tbody>{cur.pr_detail.map((d) => (
                  <tr key={d.id_pr_detail}><td className="text-fg">{L.itemName(d.id_item)}</td><td className="mono text-xs text-muted">{d.id_mr}</td><td className="num">{fmtNum(d.qty)}</td><td className="num">{fmtNum(d.berat)} g</td></tr>
                ))}</tbody>
              </table>
              <RejectNote doc={cur} />
              <ApprovalActions tabel="pr" id={cur.id_pr} doc={cur} onDone={reload} />
              {cur.status_persetujuan === "Disetujui" && <p className="text-xs text-emerald-300">PR disetujui. Lanjutkan ke halaman RFQ & Purchase Order.</p>}
              <div className="border-t border-white/[0.06] pt-4"><ApprovalHistory tabel="pr" id={cur.id_pr} refreshKey={cur.status_persetujuan} /></div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
