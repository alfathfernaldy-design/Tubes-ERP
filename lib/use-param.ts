"use client";
import { useEffect, useState } from "react";

/** Baca query string di klien tanpa memblokir prerender */
export function useQueryParam(name: string) {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => { setV(new URLSearchParams(window.location.search).get(name)); }, [name]);
  return v;
}
