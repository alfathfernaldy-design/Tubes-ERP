"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, Loader2 } from "lucide-react";

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------------- Panel kaca ---------------- */
export function Card({ children, className, title, actions, pad = true }: {
  children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; pad?: boolean;
}) {
  return (
    <section className={cn("glass fade-up", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
          <h2 className="text-[13px] font-medium text-fg">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={cn("overflow-x-auto", pad && "p-4 sm:p-5")}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, desc, actions, crumb }: { title: string; desc?: string; actions?: ReactNode; crumb?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 fade-up">
      <div>
        {crumb && <p className="mb-1.5 text-xs text-faint">{crumb}</p>}
        <h1 className="font-display text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{title}</h1>
        {desc && <p className="mt-1.5 max-w-2xl text-sm text-muted">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------------- Tombol ---------------- */
type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
export function Button({ variant = "secondary", size = "md", loading, className, children, ...rest }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md"; loading?: boolean }) {
  const v: Record<BtnVariant, string> = {
    primary: "bg-white text-[#08090a] hover:bg-white/90 shadow-[0_1px_0_rgba(255,255,255,.4)_inset,0_8px_24px_-8px_rgba(255,255,255,.35)]",
    secondary: "bg-white/[0.05] text-fg border border-white/[0.1] hover:bg-white/[0.09]",
    ghost: "text-muted hover:text-fg hover:bg-white/[0.05]",
    danger: "bg-rose-500/15 text-rose-300 border border-rose-400/25 hover:bg-rose-500/25",
    success: "bg-emerald-400/15 text-emerald-300 border border-emerald-400/30 hover:bg-emerald-400/25",
  };
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-[9px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-9 px-3.5 text-[13px]",
        v[variant], className,
      )}
    >
      {loading && <Loader2 className="size-3.5 animate-spin" />}
      {children}
    </button>
  );
}

/* ---------------- Badge status ---------------- */
const TONE: Record<string, string> = {
  gray: "text-zinc-300 bg-white/[0.05] border-white/[0.08] [--dot:var(--color-zinc-400)]",
  green: "text-emerald-300 bg-emerald-400/10 border-emerald-400/25 [--dot:var(--color-emerald-400)]",
  amber: "text-amber-200 bg-amber-400/10 border-amber-400/25 [--dot:var(--color-amber-400)]",
  red: "text-rose-300 bg-rose-400/10 border-rose-400/25 [--dot:var(--color-rose-400)]",
  blue: "text-sky-300 bg-sky-400/10 border-sky-400/25 [--dot:var(--color-sky-400)]",
  violet: "text-violet-300 bg-violet-400/10 border-violet-400/25 [--dot:var(--color-violet-400)]",
};
const STATUS_TONE: Record<string, keyof typeof TONE> = {
  Draf: "gray", "Menunggu persetujuan": "amber", Disetujui: "green", Ditolak: "red",
  Terbuka: "blue", Sebagian: "amber", Ditutup: "gray", "Diproses menjadi PR": "violet",
  Lolos: "green", "Tidak lolos": "red", Rework: "amber", "Belum QC": "amber",
  Tersedia: "green", "Karantina QC": "amber", "Dalam perjalanan": "blue",
  Diajukan: "amber", Diterima: "green", Cocok: "green", Selisih: "red", "Siap bayar": "green", "Belum diverifikasi": "gray",
  Sementara: "amber", Final: "green", "Belum lunas": "amber", Lunas: "green",
  Baru: "gray", "Stok tersedia": "green", "Permintaan produksi": "violet", Dijadwalkan: "blue", "Dalam produksi": "blue",
  "FG siap": "green", "Dalam pengiriman": "blue", "Siap jual": "green", Terjual: "gray",
  Rencana: "gray", Dirilis: "blue", "Bahan keluar": "violet", QC: "amber", Selesai: "green", Diserahkan: "green",
  "Belum diserahkan": "gray", "Diserahkan ke vendor": "blue", "Penggantian diminta": "amber", Diganti: "green",
  Terlambat: "red", "Mendekati due date": "amber", "Tepat waktu": "green", Aktif: "green", Nonaktif: "gray",
};
export function Badge({ children, tone }: { children: ReactNode; tone?: keyof typeof TONE }) {
  const t = tone ?? STATUS_TONE[String(children)] ?? "gray";
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE[t])}>
      <span className="size-1.5 rounded-full bg-[var(--dot)]" />
      {children}
    </span>
  );
}

/* ---------------- Form ---------------- */
export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-faint">{hint}</span>}
    </label>
  );
}
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn("field", p.className)} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cn("field min-h-20", p.className)} />;
export function Select({ options, placeholder, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & {
  options: { value: string; label: string }[]; placeholder?: string;
}) {
  return (
    <select {...p} className={cn("field", p.className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/* ---------------- Modal ---------------- */
export function Modal({ open, onClose, title, children, wide, footer }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // dirender ke <body> lewat portal: elemen induk dengan transform/backdrop-filter
  // (mis. header/kartu kaca) tidak lagi memotong modal di layar kecil
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-start sm:overflow-y-auto sm:p-4 sm:pt-[8vh]" onMouseDown={onClose}>
      <div role="dialog" aria-modal aria-label={title}
        className={cn("glass fade-up flex max-h-[92dvh] w-full flex-col !rounded-b-none !bg-[#0d0f12]/95 sm:max-h-none sm:!rounded-b-2xl", wide ? "sm:max-w-4xl" : "sm:max-w-lg")}
        onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
          <h3 className="text-sm font-medium">{title}</h3>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-white/5 hover:text-fg" aria-label="Tutup"><X className="size-4" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:max-h-[70vh] sm:p-5">{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-white/[0.06] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------------- Tabs pil ---------------- */
export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-[10px] border border-white/[0.07] bg-white/[0.03] p-1">
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={value === it.value} onClick={() => onChange(it.value)}
          className={cn("rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors",
            value === it.value ? "bg-white/[0.1] text-fg shadow-sm" : "text-muted hover:text-fg")}>
          {it.label}
          {it.count != null && <span className="ml-1.5 rounded bg-white/10 px-1 text-[10px] text-muted">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------------- KPI ---------------- */
export function Stat({ label, value, sub, tone = "default" }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "default" | "green" | "amber" | "red" }) {
  const c = { default: "text-fg", green: "text-emerald-300", amber: "text-amber-200", red: "text-rose-300" }[tone];
  return (
    <div className="glass fade-up p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1.5 font-display text-2xl font-semibold tracking-tight mono", c)}>{value}</p>
      {sub && <p className="mt-1 text-[11px] text-faint">{sub}</p>}
    </div>
  );
}

export function Empty({ children = "Belum ada data." }: { children?: ReactNode }) {
  return <div className="px-5 py-10 text-center text-sm text-faint">{children}</div>;
}

export function Progress({ value, tone = "green" }: { value: number; tone?: "green" | "amber" | "red" }) {
  const c = { green: "bg-emerald-400", amber: "bg-amber-400", red: "bg-rose-400" }[tone];
  return (
    <div className="h-1.5 w-full min-w-16 overflow-hidden rounded-full bg-white/[0.07]">
      <div className={cn("h-full rounded-full transition-all", c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ---------------- Toast ---------------- */
type ToastT = { id: number; msg: string; kind: "ok" | "err" };
const ToastCtx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ToastT[]>([]);
  const push = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, msg, kind }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === "err" ? 6500 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={cn("glass fade-up pointer-events-auto px-4 py-3 text-[13px]",
            t.kind === "err" ? "!bg-rose-950/80 text-rose-100" : "!bg-[#0d1512]/90 text-emerald-100")}>
            {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------------- Data hook ---------------- */
export function useData<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, deps);
  return { data, loading, error, reload, setData };
}

export function Loading() {
  return <div className="flex items-center gap-2 px-5 py-10 text-sm text-faint"><Loader2 className="size-4 animate-spin" /> Memuat data…</div>;
}

export function ReadOnlyNote({ children }: { children: ReactNode }) {
  return <p className="mb-3 inline-flex items-center gap-1.5 rounded-md border border-sky-400/20 bg-sky-400/[0.06] px-2 py-1 text-[11px] text-sky-200">{children}</p>;
}
