import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api";
import type { Branding, Material, Role, StockStatus, Today, Transaction, TxType, UserOut } from "./types";

export const DEFAULT_BRANDING: Branding = {
  app_title: "SIGAPRA",
  app_subtitle: "Sistem Informasi Management Gudang dan Material Sungai Raya",
  unit_name: "ULPLTD Sei Raya",
  company_name: "PT PLN Nusantara Power UP Kapuas",
  unit_address: "",
  admin_name: "",
  admin_title: "",
  supervisor_name: "",
  supervisor_title: "",
  app_logo_id: "",
  unit_logo_id: "",
  favicon_id: "",
  cloud_backup_enabled: false,
};

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => apiGet<UserOut>("/auth/me"), retry: false, staleTime: 60_000 });
}

export function useBranding(): Branding {
  const { data, isError } = useQuery({ queryKey: ["branding"], queryFn: () => apiGet<Branding>("/settings/branding"), staleTime: 300_000 });
  const b = data && !isError ? data : DEFAULT_BRANDING;
  useEffect(() => {
    document.title = `${b.app_title} - ${b.unit_name}`;
    if (b.favicon_id) {
      document.querySelectorAll<HTMLLinkElement>("link[rel~='icon']").forEach((l) => (l.href = fileUrl(b.favicon_id)));
    }
  }, [b.app_title, b.unit_name, b.favicon_id]);
  return b;
}

export const fileUrl = (id: string) => `/api/files/${id}`;
export const canWrite = (r?: Role) => r === "admin" || r === "operator";
export const isAdmin = (r?: Role) => r === "admin";

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin Logistik", operator: "Operator Gudang", viewer: "Viewer / Manajemen" };
export const TYPE_LABEL: Record<TxType, string> = { IN: "Barang Masuk", OUT: "Barang Keluar", LOAN: "Peminjaman" };
export const SUBTYPES: Record<TxType, string[]> = {
  IN: ["PO / Pengadaan", "Transfer Antar Unit", "Retur / Pengembalian"],
  OUT: ["Pemeliharaan", "Operasi"],
  LOAN: ["Peminjaman Perbaikan"],
};
export const CATEGORIES = ["Mechanical", "Electrical", "Instrument", "Consumable", "Lubricant/Fuel", "Spare Part", "Safety/K3", "Tools", "Lainnya"];
export const UNITS = ["PCS", "SET", "UNIT", "LITER", "DRUM", "METER", "KG", "BOX", "ROLL", "PAIL", "LEMBAR"];
export const STATUS_STYLE: Record<StockStatus, string> = {
  SAFE: "bg-green-100 text-green-900 border-green-300 dark:bg-green-950 dark:text-green-300 dark:border-green-800",
  LOW: "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800",
  CRITICAL: "bg-red-100 text-red-900 border-red-300 dark:bg-red-950 dark:text-red-300 dark:border-red-800",
};
export const TYPE_STYLE: Record<TxType, string> = {
  IN: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300",
  OUT: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  LOAN: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-300",
};

export const fmtNum = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
const LOCALES: Record<string, string> = { id: "id-ID", en: "en-GB", ms: "ms-MY", zh: "zh-CN", ja: "ja-JP" };
const curLocale = () => LOCALES[localStorage.getItem("sigapra_lang") ?? "id"] ?? "id-ID";

export function useToday(): string {
  const { data, isError } = useQuery({ queryKey: ["today"], queryFn: () => apiGet<Today>("/today"), staleTime: 600_000 });
  return data && !isError ? data.today : "";
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000);
}

export function fmtDate(iso: string, withTime = true): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(curLocale(), {
    day: "2-digit", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export const waLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const openWA = (text: string) => window.open(waLink(text), "_blank", "noopener");

export function txWaMessage(tx: Transaction, b: Branding): string {
  const lines = tx.items.map((i, n) => `${n + 1}. [${i.stockcode}] ${i.name} — *${fmtNum(i.qty)} ${i.unit}* (sisa ${fmtNum(i.stock_after)})`);
  return [
    `*📦 LAPORAN ${TYPE_LABEL[tx.type].toUpperCase()} — ${b.app_title}*`,
    `*${b.unit_name}* | ${b.company_name}`,
    "━━━━━━━━━━━━━━━",
    `🧾 No. Transaksi: ${tx.number}`,
    `🔖 No. WO/Ref: *${tx.wo_number}*`,
    `📂 Jenis: ${TYPE_LABEL[tx.type]} (${tx.subtype})`,
    `👤 Penerima/Unit: ${tx.recipient}${tx.unit_dept ? " / " + tx.unit_dept : ""}`,
    tx.purpose ? `🎯 Keperluan: ${tx.purpose}` : "",
    `🕒 Waktu: ${fmtDate(tx.created_at)} WIB`,
    "",
    "*Daftar Material:*",
    ...lines,
    "",
    `👷 Petugas Gudang: ${tx.officer_name}`,
    tx.photo_ids.length ? `📷 Foto bukti: ${tx.photo_ids.length} lampiran` : "",
    `🔗 Detail & foto: ${window.location.origin}/transactions/${tx.id}`,
  ].filter((l) => l !== "").join("\n");
}

export function accountWaMessage(u: { full_name: string; username: string; role: Role }, password: string, b: Branding): string {
  return [
    `*Info Akun ${b.app_title} — ${b.unit_name}*`,
    `Halo ${u.full_name}, akun Anda telah dibuat.`,
    "",
    `🌐 Aplikasi: ${window.location.origin}/login`,
    `👤 Username: *${u.username}*`,
    `🔑 Password sementara: *${password}*`,
    `🛡️ Peran: ${ROLE_LABEL[u.role]}`,
    "",
    `Setelah login, segera ganti password Anda melalui menu *"Profil Saya"*.`,
  ].join("\n");
}

export type { Material };
