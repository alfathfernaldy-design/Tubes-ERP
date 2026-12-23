"use client";
import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { sb } from "@/lib/supabase/client";
import { cn } from "@/components/ui";
import { errMsg } from "@/lib/format";

// gumpalan cairan emas & perak; `hp: false` tidak ditampilkan di layar kecil supaya ringan
const CAIRAN = [
  // letaknya sengaja berdekatan supaya saling menyatu seperti cairan
  { warna: "perak", ukuran: 320, kiri: "2%", atas: "4%", geser: 20, mulai: -3, durasi: 22, hp: true },
  { warna: "emas", ukuran: 260, kiri: "10%", atas: "36%", geser: 45, mulai: -7, durasi: 19, hp: false },
  { warna: "emas", ukuran: 340, kiri: "70%", atas: "28%", geser: 30, mulai: -4, durasi: 26, hp: true },
  { warna: "perak", ukuran: 280, kiri: "76%", atas: "62%", geser: 60, mulai: -12, durasi: 24, hp: true },
  { warna: "perak", ukuran: 200, kiri: "62%", atas: "72%", geser: 80, mulai: -15, durasi: 17, hp: false },
] as const;

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [lihat, setLihat] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const latar = useRef<HTMLDivElement>(null);

  // cairan bergeser mengikuti kursor (hanya mouse, bukan sentuhan)
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      latar.current?.style.setProperty("--mx", (e.clientX / window.innerWidth).toFixed(3));
      latar.current?.style.setProperty("--my", (e.clientY / window.innerHeight).toFixed(3));
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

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

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#060707] px-6 py-10">
      <svg aria-hidden className="absolute size-0">
        <filter id="login-goo">
          <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur" />
          <feColorMatrix in="blur" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9" />
        </filter>
      </svg>

      <div ref={latar} aria-hidden className="login-stage pointer-events-none absolute inset-0">
        {CAIRAN.map((c, i) => (
          <div key={i} className={cn("login-blob", c.warna === "emas" ? "login-blob-emas" : "login-blob-perak", !c.hp && "max-sm:hidden")}
            style={{
              "--ukuran": `${c.ukuran}px`, "--geser": `${c.geser}px`,
              left: c.kiri, top: c.atas, animationDelay: `${c.mulai}s`, animationDuration: `${c.durasi}s`,
            } as React.CSSProperties} />
        ))}
      </div>
      {/* penggelap supaya tulisan tetap terbaca saat cairan lewat di belakangnya */}
      <div aria-hidden className="login-scrim pointer-events-none absolute inset-0" />

      <div className="login-rise relative z-10 w-full max-w-[360px]">
        <header className="mb-9 sm:mb-12">
          <p className="mb-2 text-[13px] text-white/75">ERP PT Megah Abadi</p>
          <h1 className="font-display text-[2.6rem] font-bold leading-none tracking-tight text-white sm:text-5xl">Selamat<br />datang</h1>
        </header>

        <form onSubmit={submit}>
          <div className="login-group">
            <label htmlFor="email" className="block text-xs text-white/75">Email</label>
            <input id="email" type="email" autoComplete="username" required placeholder="Masukkan email"
              value={email} onChange={(e) => setEmail(e.target.value)} className="login-input" />
            <span aria-hidden className="login-line" />
          </div>

          <div className="login-group">
            <label htmlFor="password" className="block text-xs text-white/75">Password</label>
            <input id="password" type={lihat ? "text" : "password"} autoComplete="current-password" required placeholder="Masukkan password"
              value={password} onChange={(e) => setPassword(e.target.value)} className="login-input pr-11" />
            <span aria-hidden className="login-line" />
            <button type="button" onClick={() => setLihat((v) => !v)}
              aria-label={lihat ? "Sembunyikan password" : "Lihat password"} title={lihat ? "Sembunyikan password" : "Lihat password"}
              className="absolute bottom-0 right-0 grid size-11 place-items-center rounded-lg text-white/70 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-accent">
              {lihat ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
            </button>
          </div>

          {err && <p role="alert" className="text-[13px] text-rose-300">{err}</p>}

          <div className="login-submit relative mt-8">
            <div aria-hidden className="login-drop absolute inset-0 rounded-full" />
            <button type="submit" disabled={busy}
              className="login-btn relative flex h-[52px] w-full items-center justify-center rounded-full bg-white text-[15px] font-semibold text-black focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent disabled:cursor-wait">
              {busy
                ? <span role="status" aria-label="Memproses" className="size-5 animate-spin rounded-full border-2 border-black/70 border-t-transparent" />
                : "Masuk"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
