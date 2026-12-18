"use client";
import Link from "next/link";
import { useEffect } from "react";
import { sb } from "@/lib/supabase/client";
import { fmtDateTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Button, Card, Empty, Loading, PageHeader, cn, useData } from "@/components/ui";

type N = { id: number; judul: string; pesan: string | null; link: string | null; created_at: string; dibaca_oleh: string[]; untuk_peran: string | null };

export default function NotifikasiPage() {
  const me = useMe();
  const { data, loading, reload } = useData(async () => {
    const { data } = await sb().from("notifikasi").select("*").order("created_at", { ascending: false }).limit(150);
    return (data ?? []) as N[];
  });
  useEffect(() => {
    const ch = sb().channel("notif-page").on("postgres_changes", { event: "INSERT", schema: "public", table: "notifikasi" }, reload).subscribe();
    return () => { sb().removeChannel(ch); };
  }, [reload]);

  const unread = (data ?? []).filter((n) => !n.dibaca_oleh.includes(me.id_pengguna));
  const markAll = async () => {
    await sb().rpc("rpc_baca_notif", { p_ids: unread.map((n) => n.id) });
    window.dispatchEvent(new Event("notif-read"));
    reload();
  };
  const markOne = async (n: N) => {
    if (n.dibaca_oleh.includes(me.id_pengguna)) return;
    await sb().rpc("rpc_baca_notif", { p_ids: [n.id] });
    window.dispatchEvent(new Event("notif-read"));
  };

  return (
    <>
      <PageHeader crumb={me.modul} title="Notifikasi"
        desc="Tugas dan kabar dari modul Anda: dokumen menunggu persetujuan, hasil persetujuan, dan data masuk dari modul lain."
        actions={<Button onClick={markAll} disabled={!unread.length}>Tandai semua dibaca</Button>} />
      <Card pad={false}>
        {loading && !data ? <Loading /> : !data?.length ? <Empty>Belum ada notifikasi.</Empty> : (
          <ul className="divide-y divide-white/[0.05]">
            {data.map((n) => {
              const isNew = !n.dibaca_oleh.includes(me.id_pengguna);
              const body = (
                <div className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.025]">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", isNew ? "bg-emerald-400 shadow-[0_0_10px_rgba(62,207,142,.7)]" : "bg-white/10")} />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[13px]", isNew ? "text-fg" : "text-muted")}>{n.judul}</p>
                    {n.pesan && <p className="mt-0.5 text-xs text-faint">{n.pesan}</p>}
                  </div>
                  {n.untuk_peran && <span className="rounded border border-white/10 px-1.5 text-[10px] text-faint">{n.untuk_peran}</span>}
                  <span className="shrink-0 text-[11px] text-faint">{fmtDateTime(n.created_at)}</span>
                </div>
              );
              return <li key={n.id}>{n.link ? <Link href={n.link} onClick={() => markOne(n)}>{body}</Link> : body}</li>;
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
