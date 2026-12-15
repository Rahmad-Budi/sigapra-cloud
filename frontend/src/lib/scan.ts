import { createContext, useContext, useEffect, useState } from "react";
import type { Material } from "./types";

interface ScanCtx {
  openScanner: () => void;
  showMaterial: (m: Material) => void;
  lookupAndShow: (code: string) => Promise<boolean>;
}
export const ScanContext = createContext<ScanCtx>({ openScanner: () => {}, showMaterial: () => {}, lookupAndShow: async () => false });
export const useScan = () => useContext(ScanContext);

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function beep(): void {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    o.frequency.value = 1200;
    o.connect(ctx.destination);
    o.start();
    setTimeout(() => { o.stop(); ctx.close(); }, 120);
  } catch {
    /* audio not available */
  }
}
