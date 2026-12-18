const nf = (d = 2) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: d });

export const fmtNum = (v: number | null | undefined, d = 2) => (v == null ? "—" : nf(d).format(Number(v)));
export const fmtRp = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(v));
export const fmtDate = (v: string | null | undefined) =>
  v ? new Date(v.length <= 10 ? v + "T00:00:00" : v).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "—";
export const fmtDateTime = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => {
  const x = new Date(d + "T00:00:00");
  x.setDate(x.getDate() + n);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000);

export function errMsg(e: unknown): string {
  if (!e) return "Terjadi kesalahan";
  if (typeof e === "string") return e;
  const m = (e as { message?: string }).message;
  return m || "Terjadi kesalahan";
}

/** CSV sederhana: baris pertama header, pemisah koma atau titik koma */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(";") ? ";" : ",";
  const head = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((l) => {
    const cols = l.split(sep);
    return Object.fromEntries(head.map((h, i) => [h, (cols[i] ?? "").trim()]));
  });
}
