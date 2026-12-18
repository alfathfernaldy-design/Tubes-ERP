import { redirect } from "next/navigation";
import { sbServer } from "@/lib/supabase/server";
import { AppShell } from "@/components/shell";
import type { Me } from "@/lib/modules";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await sbServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase
    .from("pengguna")
    .select("id_pengguna, email, nama, modul, peran, id_lokasi, lokasi(nama_lokasi)")
    .eq("id_pengguna", user.id)
    .maybeSingle();
  if (!data) redirect("/login");
  const lok = data.lokasi as unknown as { nama_lokasi: string } | null;
  const me: Me = { ...data, nama_lokasi: lok?.nama_lokasi ?? null } as Me;
  return <AppShell me={me}>{children}</AppShell>;
}
