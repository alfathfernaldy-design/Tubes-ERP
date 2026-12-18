"use client";
import { useState } from "react";
import { Check, X, Send } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { errMsg, fmtDateTime } from "@/lib/format";
import { useMe } from "./me";
import { Badge, Button, Field, Modal, Textarea, useData, useToast } from "./ui";

export type Approvable = { status_persetujuan: string; catatan_tolak?: string | null };

/**
 * Tombol persetujuan (FR-U03, FR-U04, AK-03).
 * Staf & Kepala: Ajukan (Draf/Ditolak). Setujui/Tolak hanya dirender untuk Kepala
 * pada dokumen "Menunggu persetujuan". Server (RPC) juga menolak permintaan Staf.
 */
export function ApprovalActions({ tabel, id, doc, onDone, canSubmit = true, size = "sm" }: {
  tabel: string; id: string; doc: Approvable; onDone?: () => void; canSubmit?: boolean; size?: "sm" | "md";
}) {
  const me = useMe();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [note, setNote] = useState("");

  const call = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(fn);
    const { error } = await sb().rpc(fn, args);
    setBusy(null);
    if (error) return toast(errMsg(error), "err");
    toast(ok);
    onDone?.();
  };

  const s = doc.status_persetujuan;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canSubmit && (s === "Draf" || s === "Ditolak") && (
        <Button size={size} variant="secondary" loading={busy === "rpc_ajukan"}
          onClick={() => call("rpc_ajukan", { p_tabel: tabel, p_id: id }, `${id} diajukan untuk persetujuan`)}>
          <Send className="size-3.5" /> {s === "Ditolak" ? "Ajukan ulang" : "Ajukan"}
        </Button>
      )}
      {me.peran === "Kepala" && s === "Menunggu persetujuan" && (
        <>
          <Button size={size} variant="success" loading={busy === "rpc_setujui"}
            onClick={() => call("rpc_setujui", { p_tabel: tabel, p_id: id }, `${id} disetujui`)}>
            <Check className="size-3.5" /> Setujui
          </Button>
          <Button size={size} variant="danger" onClick={() => { setNote(""); setRejectOpen(true); }}>
            <X className="size-3.5" /> Tolak
          </Button>
        </>
      )}
      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title={`Tolak ${id}`}
        footer={<>
          <Button variant="ghost" onClick={() => setRejectOpen(false)}>Batal</Button>
          <Button variant="danger" disabled={!note.trim()} loading={busy === "rpc_tolak"}
            onClick={async () => { await call("rpc_tolak", { p_tabel: tabel, p_id: id, p_catatan: note }, `${id} ditolak`); setRejectOpen(false); }}>
            Tolak dokumen
          </Button>
        </>}>
        <Field label="Catatan penolakan (wajib)" hint="Catatan dikirim ke Staf pengaju untuk revisi.">
          <Textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Jelaskan apa yang perlu diperbaiki…" />
        </Field>
      </Modal>
    </div>
  );
}

export function RejectNote({ doc }: { doc: Approvable }) {
  if (doc.status_persetujuan !== "Ditolak" || !doc.catatan_tolak) return null;
  return (
    <div className="rounded-lg border border-rose-400/25 bg-rose-500/[0.08] px-3 py-2 text-xs text-rose-200">
      <b>Ditolak:</b> {doc.catatan_tolak}
    </div>
  );
}

type Riwayat = { id: number; aksi: string; catatan: string | null; waktu: string; pengguna: { nama: string } | null };
export function ApprovalHistory({ tabel, id, refreshKey }: { tabel: string; id: string; refreshKey?: unknown }) {
  const { data } = useData(async () => {
    const { data } = await sb().from("riwayat_persetujuan").select("id, aksi, catatan, waktu, pengguna:oleh(nama)")
      .eq("tabel", tabel).eq("id_dok", id).order("waktu");
    return (data ?? []) as unknown as Riwayat[];
  }, [tabel, id, refreshKey]);
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-muted">Riwayat persetujuan</p>
      {!data?.length ? <p className="text-xs text-faint">Belum ada riwayat.</p> : (
        <ol className="space-y-2 border-l border-white/10 pl-4">
          {data.map((r) => (
            <li key={r.id} className="relative text-xs">
              <span className="absolute -left-[21px] top-1 size-2.5 rounded-full border border-white/20 bg-[#0d0f12]" />
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={r.aksi.startsWith("Disetujui") ? "green" : r.aksi === "Ditolak" ? "red" : "amber"}>{r.aksi}</Badge>
                <span className="text-muted">{r.pengguna?.nama ?? "Sistem"}</span>
                <span className="text-faint">{fmtDateTime(r.waktu)}</span>
              </div>
              {r.catatan && <p className="mt-1 text-faint">{r.catatan}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export const STATUS_FILTER = ["Draf", "Menunggu persetujuan", "Disetujui", "Ditolak"].map((s) => ({ value: s, label: s }));
