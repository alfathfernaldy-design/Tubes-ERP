"use client";
import { useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { cn } from "@/components/ui";
import { errMsg } from "@/lib/format";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [lihat, setLihat] = useState(false);
  const [fokus, setFokus] = useState<"email" | "password" | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const tilt = useRef<HTMLDivElement>(null);

  // efek kartu 3D: miring mengikuti kursor (hanya mouse, bukan sentuhan)
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !tilt.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    tilt.current.style.setProperty("--rx", `${(-y * 12).toFixed(2)}deg`);
    tilt.current.style.setProperty("--ry", `${(x * 12).toFixed(2)}deg`);
  };
  const onLeave = () => {
    tilt.current?.style.setProperty("--rx", "0deg");
    tilt.current?.style.setProperty("--ry", "0deg");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setErr(error.message === "Invalid login credentials" ? "Email atau password salah" : errMsg(error));
      setBusy(false);
      return;
    }
    // muat ulang penuh: cache navigasi dari akun sebelumnya ikut terbuang,
    // jadi tidak ada lagi banner "Akses ditolak" palsu saat ganti akun
    window.location.replace("/");
  };

  const field = (name: "email" | "password") => cn(
    "h-11 w-full rounded-lg border bg-white/[0.04] pl-10 text-sm text-fg outline-none transition-all duration-300 placeholder:text-white/30",
    fokus === name ? "border-emerald-300/30 bg-white/[0.08] shadow-[0_0_0_3px_rgba(62,207,142,.12)]" : "border-white/[0.06] hover:border-white/15",
  );

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      {/* latar: cahaya hijau khas ERP Megah Abadi */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/25 via-emerald-900/20 to-transparent" />
        <div className="login-noise absolute inset-0 opacity-[0.035] mix-blend-soft-light" />
        <div className="absolute left-1/2 top-0 h-[60vh] w-[120vh] -translate-x-1/2 rounded-b-[50%] bg-emerald-400/15 blur-[80px]" />
        <div className="login-breathe absolute left-1/2 top-0 h-[60vh] w-[100vh] -translate-x-1/2 rounded-b-full bg-emerald-300/15 blur-[60px]" />
        <div className="login-breathe-2 absolute bottom-0 left-1/2 h-[90vh] w-[90vh] -translate-x-1/2 rounded-t-full bg-amber-300/10 blur-[70px]" />
        <div className="absolute left-1/4 top-1/4 size-96 animate-pulse rounded-full bg-white/5 opacity-40 blur-[100px]" />
        <div className="absolute bottom-1/4 right-1/4 size-96 animate-pulse rounded-full bg-sky-300/5 opacity-40 blur-[100px] [animation-delay:1s]" />
      </div>

      <div className="login-rise relative z-10 w-full max-w-sm [perspective:1500px]">
        <div ref={tilt} onPointerMove={onMove} onPointerLeave={onLeave} className="login-tilt group relative">
          {/* garis cahaya yang berjalan mengelilingi kartu */}
          <div aria-hidden className="pointer-events-none absolute -inset-px overflow-hidden rounded-2xl">
            <span className="login-beam login-beam-top" />
            <span className="login-beam login-beam-right" />
            <span className="login-beam login-beam-bottom" />
            <span className="login-beam login-beam-left" />
            <span className="login-dot left-0 top-0 size-[5px]" />
            <span className="login-dot right-0 top-0 size-2 [animation-delay:.5s]" />
            <span className="login-dot bottom-0 right-0 size-2 [animation-delay:1s]" />
            <span className="login-dot bottom-0 left-0 size-[5px] [animation-delay:1.5s]" />
          </div>
          <div aria-hidden className="pointer-events-none absolute -inset-[0.5px] rounded-2xl bg-gradient-to-r from-white/[0.03] via-white/[0.07] to-white/[0.03] opacity-0 transition-opacity duration-500 group-hover:opacity-70" />

          {/* kartu kaca */}
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-black/40 p-6 shadow-2xl backdrop-blur-xl">
            <div aria-hidden className="login-grid pointer-events-none absolute inset-0 opacity-[0.03]" />

            <div className="relative mb-6 space-y-1 text-center">
              <div className="login-pop relative mx-auto mb-3 grid size-11 place-items-center overflow-hidden rounded-full border border-white/10 shadow-[0_10px_40px_-10px_rgba(62,207,142,.6)]">
                <span className="font-display text-lg font-bold text-accent">M</span>
                <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent opacity-50" />
              </div>
              <h1 className="bg-gradient-to-b from-white to-white/75 bg-clip-text font-display text-xl font-bold text-transparent">Selamat datang</h1>
              <p className="text-xs text-white/60">Masuk ke ERP PT Megah Abadi</p>
            </div>

            <form onSubmit={submit} className="relative space-y-3">
              <label className="relative block">
                <span className="sr-only">Email</span>
                <Mail className={cn("pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 transition-colors duration-300", fokus === "email" ? "text-emerald-300" : "text-white/40")} />
                <input type="email" autoComplete="username" required placeholder="Email"
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  onFocus={() => setFokus("email")} onBlur={() => setFokus(null)} className={cn(field("email"), "pr-3")} />
              </label>

              <label className="relative block">
                <span className="sr-only">Password</span>
                <Lock className={cn("pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 transition-colors duration-300", fokus === "password" ? "text-emerald-300" : "text-white/40")} />
                <input type={lihat ? "text" : "password"} autoComplete="current-password" required placeholder="Password"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  onFocus={() => setFokus("password")} onBlur={() => setFokus(null)} className={cn(field("password"), "pr-11")} />
                <button type="button" onClick={() => setLihat((v) => !v)} aria-pressed={lihat}
                  aria-label={lihat ? "Sembunyikan password" : "Lihat password"} title={lihat ? "Sembunyikan password" : "Lihat password"}
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center text-white/40 transition-colors duration-300 hover:text-white">
                  {lihat ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </label>

              {err && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{err}</p>}

              <button type="submit" disabled={busy}
                className="group/btn relative mt-2 w-full transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] disabled:pointer-events-none">
                <div className="absolute inset-0 rounded-lg bg-emerald-300/20 opacity-0 blur-lg transition-opacity duration-300 group-hover/btn:opacity-70" />
                <div className="relative flex h-11 items-center justify-center overflow-hidden rounded-lg bg-white font-medium text-black">
                  {busy && <div className="login-shine absolute inset-0 bg-gradient-to-r from-transparent via-emerald-200/50 to-transparent" />}
                  {busy
                    ? <div className="relative size-4 animate-spin rounded-full border-2 border-black/70 border-t-transparent" aria-label="Memproses" />
                    : <span className="relative flex items-center gap-1.5 text-sm">Masuk <ArrowRight className="size-3.5 transition-transform duration-300 group-hover/btn:translate-x-1" /></span>}
                </div>
              </button>

            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
