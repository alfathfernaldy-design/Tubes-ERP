"use client";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ScanLine, X } from "lucide-react";
import JsBarcode from "jsbarcode";
import { Button, Modal, cn } from "./ui";

/**
 * Input scan barcode (FR-U06): scanner USB/Bluetooth (mengetik + Enter),
 * kamera perangkat (html5-qrcode), atau ketik manual.
 */
export function ScanInput({ onScan, placeholder = "Scan atau ketik kode lalu Enter", label, autoFocus, className }: {
  onScan: (code: string) => void; placeholder?: string; label?: string; autoFocus?: boolean; className?: string;
}) {
  const [val, setVal] = useState("");
  const [cam, setCam] = useState(false);
  const closeCam = useCallback(() => setCam(false), []);
  const submit = (code: string) => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    onScan(c);
    setVal("");
  };
  return (
    <div className={className}>
      {label && <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <ScanLine className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-accent" />
          <input value={val} autoFocus={autoFocus} onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(val); } }}
            placeholder={placeholder} className="field !pl-9 font-mono" />
        </div>
        <Button type="button" onClick={() => submit(val)} disabled={!val.trim()}>OK</Button>
        <Button type="button" variant="secondary" onClick={() => setCam(true)} title="Scan dengan kamera" aria-label="Scan dengan kamera">
          <Camera className="size-4" />
        </Button>
      </div>
      {cam && <CameraScanner onClose={closeCam} onResult={(c) => { setCam(false); submit(c); }} />}
    </div>
  );
}

/** terjemahkan error kamera jadi petunjuk yang bisa ditindaklanjuti */
function pesanKamera(e: unknown) {
  const m = String((e as Error)?.message ?? e);
  if (/NotAllowed|Permission/i.test(m)) return "Izin kamera ditolak. Ketuk ikon gembok/info di sebelah alamat situs → Izin → Kamera → Izinkan, lalu coba lagi.";
  if (/NotFound|Requested device not found|no camera/i.test(m)) return "Kamera tidak ditemukan di perangkat ini. Ketik kode manual atau pakai scanner.";
  if (/NotReadable|in use|Could not start/i.test(m)) return "Kamera sedang dipakai aplikasi lain. Tutup aplikasi kamera/video call, lalu coba lagi.";
  if (/streaming not supported|mediaDevices/i.test(m)) return "Browser ini tidak mendukung kamera. Buka ERP lewat link https di Chrome/Safari terbaru, atau ketik kode manual.";
  return "Kamera tidak dapat dibuka. Ketik kode manual atau pakai scanner. (" + m + ")";
}

function CameraScanner({ onClose, onResult }: { onClose: () => void; onResult: (c: string) => void }) {
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const done = useRef(false);
  // simpan callback di ref supaya kamera tidak di-restart tiap parent render
  const cb = useRef(onResult);
  useEffect(() => { cb.current = onResult; });
  useEffect(() => {
    let scanner: { stop: () => Promise<void>; clear: () => void } | null = null;
    let running = false;
    let cancelled = false;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (async () => {
      // kamera browser hanya diizinkan di https / localhost
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setErr(`Kamera hanya bisa dipakai di alamat https. Alamat ini (${location.host}) tidak aman, jadi browser memblokir kamera. Buka ERP lewat link https (mis. link ngrok), atau ketik kode manual / pakai scanner.`);
        return;
      }
      const { Html5Qrcode } = await import("html5-qrcode");
      if (cancelled) return;
      const s = new Html5Qrcode("cam-reader");
      scanner = s;
      try {
        await s.start({ facingMode: "environment" }, {
          fps: 10,
          aspectRatio: 1, // video persegi: muat di layar HP tanpa perlu scroll
          qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.7); return { width: s, height: s }; }, // bingkai persegi untuk QR
        }, (text) => { if (!done.current) { done.current = true; cb.current(text); } }, () => {});
        running = true;
        if (cancelled) { s.stop().then(() => s.clear()).catch(() => {}); return; }
        setReady(true);
      } catch (e) {
        setErr(pesanKamera(e));
      }
    })();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      cancelled = true;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", esc);
      if (scanner && running) scanner.stop().then(() => scanner?.clear()).catch(() => {});
    };
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal aria-label="Scan barcode dengan kamera"
      className="fixed inset-0 z-[60] flex flex-col bg-black/90 backdrop-blur-sm">
      <header className="flex shrink-0 items-center justify-between px-4 py-3">
        <h3 className="text-sm font-medium">Scan barcode dengan kamera</h3>
        <button type="button" onClick={onClose} className="rounded-md p-2 text-muted hover:bg-white/10 hover:text-fg" aria-label="Tutup kamera">
          <X className="size-5" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 pb-6">
        <div className="cam-box relative aspect-square w-full max-w-[min(440px,calc(100dvh-180px))] overflow-hidden rounded-xl border border-white/15 bg-black">
          <div id="cam-reader" className="size-full" />
          {!ready && !err && <p className="absolute inset-0 grid place-items-center text-xs text-faint">Membuka kamera…</p>}
        </div>
        {err ? <p className="max-w-md text-center text-xs text-rose-300">{err}</p>
          : <p className="text-center text-xs text-faint">Arahkan kamera ke barcode/QR. Hasil terbaca otomatis.</p>}
        <Button type="button" variant="secondary" onClick={onClose}>Batal, ketik manual</Button>
      </div>
    </div>,
    document.body,
  );
}

/** Label barcode Code128 untuk lot/FG (SN1, OM4) */
export function Barcode({ value, height = 46, className }: { value: string; height?: number; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) JsBarcode(ref.current, value, { format: "CODE128", height, width: 1.6, displayValue: true, fontSize: 12, margin: 6, background: "#ffffff", lineColor: "#000000" });
  }, [value, height]);
  return <svg ref={ref} className={cn("rounded bg-white", className)} />;
}

export function LabelSheet({ open, onClose, labels }: { open: boolean; onClose: () => void; labels: { code: string; title: string; sub?: string }[] }) {
  return (
    <Modal open={open} onClose={onClose} title="Label barcode" wide
      footer={<><Button variant="ghost" onClick={onClose}>Tutup</Button><Button variant="primary" onClick={() => window.print()}>Cetak label</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {labels.map((l) => (
          <div key={l.code} className="rounded-lg bg-white p-3 text-black">
            <p className="text-xs font-semibold">{l.title}</p>
            {l.sub && <p className="text-[10px] text-zinc-600">{l.sub}</p>}
            <Barcode value={l.code} className="mt-1 w-full" />
          </div>
        ))}
      </div>
    </Modal>
  );
}
