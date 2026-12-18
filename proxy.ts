import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { MODULES } from "@/lib/modules";

// AK-04: halaman modul lain ditolak di server (sebelum halaman dirender).
// Data tetap dilindungi RLS di database.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;

  const redirect = (to: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = "";
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  if (!user) {
    return path.startsWith("/login") ? response : redirect("/login");
  }

  const { data: me } = await supabase.from("pengguna").select("modul").eq("id_pengguna", user.id).maybeSingle();
  const own = MODULES.find((m) => m.modul === me?.modul);
  if (!own) return path.startsWith("/login") ? response : redirect("/login");

  if (path === "/" || path.startsWith("/login")) return redirect(`/${own.slug}`);

  const target = MODULES.find((m) => path === `/${m.slug}` || path.startsWith(`/${m.slug}/`));
  if (target && target.slug !== own.slug) {
    const url = request.nextUrl.clone();
    url.pathname = `/${own.slug}`;
    url.search = `?ditolak=${encodeURIComponent(target.modul)}`;
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
