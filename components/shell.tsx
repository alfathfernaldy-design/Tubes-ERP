"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Menu, X, ShieldAlert } from "lucide-react";
import { Icon } from "./icon";
import { MeProvider } from "./me";
import { ToastProvider, cn } from "./ui";
import { modulDef, type Me } from "@/lib/modules";
import { sb } from "@/lib/supabase/client";

function useUnread(me: Me) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const load = async () => {
      const { data } = await sb().from("notifikasi").select("id, dibaca_oleh").order("created_at", { ascending: false }).limit(100);
      setN((data ?? []).filter((r) => !(r.dibaca_oleh as string[]).includes(me.id_pengguna)).length);
    };
    load();
    const ch = sb().channel(`notif-badge-${Math.random().toString(36).slice(2)}`).on("postgres_changes", { event: "*", schema: "public", table: "notifikasi" }, load).subscribe();
    const onRead = () => load();
    window.addEventListener("notif-read", onRead);
    return () => { sb().removeChannel(ch); window.removeEventListener("notif-read", onRead); };
  }, [me.id_pengguna]);
  return n;
}

function Sidebar({ me, onNavigate }: { me: Me; onNavigate?: () => void }) {
  const path = usePathname();
  const mod = modulDef(me.modul);
  const unread = useUnread(me);
  const item = (href: string, label: string, icon: string, badge?: number) => {
    const active = path === href;
    return (
      <Link key={href} href={href} onClick={onNavigate}
        className={cn("group flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13px] transition-colors",
          active ? "bg-white/[0.08] text-fg" : "text-muted hover:bg-white/[0.04] hover:text-fg")}>
        <Icon name={icon} className={cn("size-4", active ? "text-accent" : "text-faint group-hover:text-muted")} />
        <span className="flex-1 truncate">{label}</span>
        {!!badge && <span className="rounded-md bg-emerald-400/15 px-1.5 text-[10px] font-semibold text-emerald-300">{badge}</span>}
      </Link>
    );
  };
  const logout = async () => {
    await sb().auth.signOut();
    window.location.replace("/login");
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-3 pb-4 pt-1">
        <div className="grid size-8 place-items-center rounded-lg border border-white/10 bg-gradient-to-b from-white/15 to-white/[0.03]">
          <span className="font-display text-sm font-bold text-accent">M</span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold">Megah Abadi ERP</p>
          <p className="truncate text-[11px] text-faint">{me.modul}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-1" aria-label="Menu modul">
        {item(`/${mod.slug}`, "Ringkasan", "dashboard")}
        {item("/notifikasi", "Notifikasi", "bell", unread)}
        <p className="px-2.5 pb-1.5 pt-5 text-[10px] font-medium uppercase tracking-[0.12em] text-faint">{mod.modul}</p>
        {mod.pages.map((p) => item(`/${mod.slug}/${p.slug}`, p.label, p.icon))}
      </nav>
      <div className="mt-3 border-t border-white/[0.06] px-2 pt-3">
        <div className="flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-emerald-400/40 to-sky-400/30 text-xs font-semibold">
            {me.nama.split(" ").map((s) => s[0]).slice(0, 2).join("")}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px]">{me.nama}</p>
            <p className="truncate text-[11px] text-faint">{me.peran}{me.nama_lokasi ? ` · ${me.nama_lokasi}` : ""}</p>
          </div>
          <button onClick={logout} className="rounded-md p-1.5 text-faint hover:bg-white/5 hover:text-fg" title="Keluar" aria-label="Keluar">
            <Icon name="logout" />
          </button>
        </div>
      </div>
    </div>
  );
}

function DeniedBanner() {
  const sp = useSearchParams();
  const d = sp.get("ditolak");
  if (!d) return null;
  return (
    <div className="mb-5 flex items-center gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 fade-up">
      <ShieldAlert className="size-4" /> Akses ditolak: halaman modul <b>{d}</b> hanya untuk pengguna modul tersebut.
    </div>
  );
}

export function AppShell({ me, children }: { me: Me; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <MeProvider value={me}>
      <ToastProvider>
        <div className="flex min-h-screen">
          <aside className="no-print sticky top-0 hidden h-screen w-[248px] shrink-0 border-r border-white/[0.06] bg-[#0a0c0e]/70 p-3 backdrop-blur-xl lg:block">
            <Sidebar me={me} />
          </aside>
          {open && (
            <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)}>
              <aside className="h-full w-[264px] border-r border-white/10 bg-[#0a0c0e]/95 p-3" onClick={(e) => e.stopPropagation()}>
                <Sidebar me={me} onNavigate={() => setOpen(false)} />
              </aside>
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-white/[0.06] bg-[#08090a]/70 px-4 py-2.5 backdrop-blur-xl lg:hidden">
              <button onClick={() => setOpen(true)} aria-label="Buka menu" className="rounded-md p-1.5 hover:bg-white/5">
                {open ? <X className="size-5" /> : <Menu className="size-5" />}
              </button>
              <span className="text-sm font-semibold">Megah Abadi ERP</span>
            </div>
            <main className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              <Suspense fallback={null}><DeniedBanner /></Suspense>
              {children}
            </main>
          </div>
        </div>
      </ToastProvider>
    </MeProvider>
  );
}
