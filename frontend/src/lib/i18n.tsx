import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { applyLanguage } from "./autoTranslate";

export const LANGS = [
  { code: "id", label: "Bahasa Indonesia" },
  { code: "en", label: "English" },
  { code: "ms", label: "Bahasa Melayu" },
  { code: "zh", label: "中文" },
  { code: "ja", label: "日本語" },
] as const;
export type Lang = (typeof LANGS)[number]["code"];

// Columns: id | en | ms | zh | ja
const RAW: Record<string, [string, string, string, string, string]> = {
  dashboard: ["Dashboard", "Dashboard", "Papan Pemuka", "仪表板", "ダッシュボード"],
  materials: ["Master Material", "Material Master", "Induk Bahan", "物料主数据", "資材マスタ"],
  new_tx: ["Transaksi Baru", "New Transaction", "Transaksi Baharu", "新建交易", "新規取引"],
  history: ["Riwayat Transaksi", "Transaction History", "Sejarah Transaksi", "交易记录", "取引履歴"],
  bincard: ["Kartu Stok", "Bin Card", "Kad Stok", "库存卡", "在庫カード"],
  labels: ["Cetak Label", "Label Studio", "Cetak Label", "标签打印", "ラベル印刷"],
  documents: ["Dokumen & Template", "Documents & Templates", "Dokumen & Templat", "文档与模板", "文書とテンプレート"],
  opname: ["Stock Opname", "Stock Count", "Kiraan Stok", "库存盘点", "棚卸"],
  audit: ["Log Aktivitas", "Activity Log", "Log Aktiviti", "活动日志", "操作ログ"],
  users: ["Manajemen User", "User Management", "Pengurusan Pengguna", "用户管理", "ユーザー管理"],
  settings: ["Branding & Sistem", "Branding & System", "Penjenamaan & Sistem", "品牌与系统", "ブランドとシステム"],
  profile: ["Profil Saya", "My Profile", "Profil Saya", "我的资料", "マイプロフィール"],
  logout: ["Keluar", "Sign out", "Log keluar", "退出", "ログアウト"],
  search_ph: ["Cari nama, stockcode, spesifikasi, barcode…", "Search name, stockcode, spec, barcode…", "Cari nama, kod stok, spesifikasi…", "搜索名称、库存代码、规格、条码…", "名称・コード・仕様・バーコードで検索…"],
  scan: ["Scan", "Scan", "Imbas", "扫描", "スキャン"],
  language: ["Bahasa", "Language", "Bahasa", "语言", "言語"],
  kpi_sku: ["Total SKU", "Total SKUs", "Jumlah SKU", "SKU总数", "SKU総数"],
  kpi_alert: ["Stok Kritis / Menipis", "Critical / Low Stock", "Stok Kritikal / Rendah", "紧急/低库存", "危険/低在庫"],
  kpi_today: ["Transaksi Hari Ini", "Today's Transactions", "Transaksi Hari Ini", "今日交易", "本日の取引"],
  kpi_loan: ["Peminjaman Aktif", "Active Loans", "Pinjaman Aktif", "进行中借用", "貸出中"],
  chart: ["Pergerakan Material 14 Hari", "14-Day Material Movement", "Pergerakan Bahan 14 Hari", "14天物料流动", "14日間の資材移動"],
  alerts: ["Peringatan Stok", "Stock Alerts", "Amaran Stok", "库存警报", "在庫アラート"],
  recent: ["Transaksi Terbaru", "Recent Transactions", "Transaksi Terkini", "最近交易", "最近の取引"],
  card_view: ["Kartu", "Cards", "Kad", "卡片", "カード"],
  table_view: ["Tabel", "Table", "Jadual", "表格", "表"],
  add_material: ["Tambah Material", "Add Material", "Tambah Bahan", "新增物料", "資材追加"],
  import: ["Import Excel/CSV", "Import Excel/CSV", "Import Excel/CSV", "导入 Excel/CSV", "Excel/CSV取込"],
  in: ["Barang Masuk", "Goods In", "Barang Masuk", "入库", "入庫"],
  out: ["Barang Keluar", "Goods Out", "Barang Keluar", "出库", "出庫"],
  loan: ["Peminjaman", "Loan", "Pinjaman", "借用", "貸出"],
  save_tx: ["Simpan Transaksi", "Save Transaction", "Simpan Transaksi", "保存交易", "取引を保存"],
  wa_report: ["Kirim Laporan ke Grup WA", "Send Report to WA Group", "Hantar Laporan ke Grup WA", "发送报告到WA群", "WAグループへ報告"],
  safe: ["Aman", "Safe", "Selamat", "安全", "安全"],
  low: ["Menipis", "Low", "Rendah", "偏低", "少"],
  critical: ["Kritis", "Critical", "Kritikal", "紧急", "危険"],
  login_title: ["Masuk ke Sistem", "Sign in to the system", "Log masuk ke sistem", "登录系统", "システムにログイン"],
  username: ["Username", "Username", "Nama pengguna", "用户名", "ユーザー名"],
  password: ["Password", "Password", "Kata laluan", "密码", "パスワード"],
  remember: ["Ingat saya", "Remember me", "Ingat saya", "记住我", "ログイン状態を保持"],
  sign_in: ["Masuk", "Sign in", "Log masuk", "登录", "ログイン"],
  dark: ["Mode Gelap", "Dark Mode", "Mod Gelap", "深色模式", "ダークモード"],
  more: ["Lainnya", "More", "Lagi", "更多", "その他"],
  save: ["Simpan", "Save", "Simpan", "保存", "保存"],
  cancel: ["Batal", "Cancel", "Batal", "取消", "キャンセル"],
};

const IDX: Record<Lang, number> = { id: 0, en: 1, ms: 2, zh: 3, ja: 4 };
export type TKey = keyof typeof RAW;

interface Ctx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: TKey) => string;
}
const LangCtx = createContext<Ctx>({ lang: "id", setLang: () => {}, t: (k) => RAW[k]?.[0] ?? k });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem("sigapra_lang") as Lang) || "id");
  // Translate the rendered DOM (all pages, toasts, dialogs) for the active language.
  useEffect(() => {
    void applyLanguage(lang);
  }, [lang]);
  const setLang = (l: Lang) => {
    localStorage.setItem("sigapra_lang", l);
    document.documentElement.lang = l;
    setLangState(l);
  };
  const t = (k: TKey) => RAW[k]?.[IDX[lang]] ?? RAW[k]?.[0] ?? k;
  return <LangCtx.Provider value={{ lang, setLang, t }}>{children}</LangCtx.Provider>;
}

export const useT = () => useContext(LangCtx);
