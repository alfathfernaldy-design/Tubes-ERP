"use client";
import { createContext, useContext } from "react";
import type { Me } from "@/lib/modules";

const MeCtx = createContext<Me | null>(null);
export const MeProvider = MeCtx.Provider;
export function useMe(): Me {
  const me = useContext(MeCtx);
  if (!me) throw new Error("useMe di luar MeProvider");
  return me;
}
export const useIsKepala = () => useMe().peran === "Kepala";
