import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeftRight, BookOpen, ClipboardList, ChevronsLeft, ChevronsRight, FileStack, History, Languages, LayoutDashboard, LogOut, Menu,
  Moon, Package, Printer, ScanLine, Search, Settings, ShieldCheck, Sun, User, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import ScannerModal from "@/components/ScannerModal";
import QuickActionCard from "@/components/QuickActionCard";
import { CodeBadge, StatusBadge } from "@/components/MaterialBits";
import { ApiError, apiGet } from "@/lib/api";
import { canWrite, fileUrl, isAdmin, ROLE_LABEL, useBranding, useMe } from "@/lib/app";
import { LANGS, useT, type TKey } from "@/lib/i18n";
import { ScanContext, useDebounced } from "@/lib/scan";
import { endSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import type { Material, Role } from "@/lib/types";
import { useIdleLogout } from "@/hooks/useIdleLogout";

import { createPortal } from "react-dom";

function IdleWarningModal({
  open,
  secondsLeft,
  onLogout,
  onStay,
}: {
  open: boolean;
  secondsLeft: number;
  onLogout: () => void;
  onStay: () => void;
}) {
  if (!open) return null;
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-slate-900">Sesi Akan Berakhir</h3>
        <p className="mt-2 text-sm text-slate-600">
          Tidak ada aktivitas. Auto-logout dalam{" "}
          <span className="font-semibold text-red-600">
            {mins}:{secs}
          </span>
          .
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onLogout}
            className="rounded-lg border px-3 py-1.5 text-sm text-slate-700"
          >
            Logout
          </button>
          <button
            type="button"
            onClick={onStay}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white"
          >
            Tetap Login
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

interface NavItem { to: string; key: TKey; icon: typeof Package; roles?: Role[] }
const NAV: NavItem[] = [
  { to: "/", key: "dashboard", icon: LayoutDashboard },
  { to: "/materials", key: "materials", icon: Package },
  { to: "/transactions/new", key: "new_tx", icon: ArrowLeftRight, roles: ["admin", "operator"] },
  { to: "/transactions", key: "history", icon: History },
  { to: "/bincard", key: "bincard", icon: BookOpen },
  { to: "/opname", key: "opname", icon: ClipboardList },
  { to: "/labels", key: "labels", icon: Printer, roles: ["admin", "operator"] },
  { to: "/documents", key: "documents", icon: FileStack },
  { to: "/audit", key: "audit", icon: ShieldCheck },
  { to: "/users", key: "users", icon: Users, roles: ["admin"] },
  { to: "/settings", key: "settings", icon: Settings, roles: ["admin"] },
];

export function useDarkMode(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("sigapra_theme", next ? "dark" : "light");
    setDark(next);
  };
  return [dark, toggle];
}

function BrandMark({ collapsed }: { collapsed?: boolean }) {
  const b = useBranding();
  return (
    <div className="flex items-center gap-3">
      {b.app_logo_id ? (
        <img src={fileUrl(b.app_logo_id)} alt={b.app_title} className="size-10 shrink-0 rounded-md bg-white object-contain p-0.5" />
      ) : (
        <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-signal font-heading text-lg font-black text-navy">S</div>
      )}
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <p className="truncate font-heading text-lg font-bold tracking-wide text-white" data-testid="brand-app-title">{b.app_title}</p>
          <p className="truncate text-[11px] text-slate-300" data-testid="brand-unit-name">{b.unit_name}</p>
        </div>
      )}
    </div>
  );
}

export default function AppShell() {
  const me = useMe();
    const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => {
    setAvatarFailed(false);
  }, [me.data?.photo_id]);

  const avatarSrc =
    !avatarFailed && me.data?.photo_id
      ? `${(import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "")}/auth/profile/photo/${encodeURIComponent(me.data.photo_id)}`
      : null;

  const b = useBranding();
  const { t, lang, setLang } = useT();
  const nav = useNavigate();
  const loc = useLocation();
  const [dark, toggleDark] = useDarkMode();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sigapra_sidebar") === "1");
  const [scanOpen, setScanOpen] = useState(false);
  const [quick, setQuick] = useState<Material | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const dq = useDebounced(q.trim(), 250);
  const results = useQuery({
    queryKey: ["search", dq], enabled: dq.length >= 2,
    queryFn: () => apiGet<Material[]>(`/materials?q=${encodeURIComponent(dq)}`),
  });

  const lookupAndShow = useCallback(async (code: string) => {
    try {
      const m = await apiGet<Material>(`/materials/lookup/${encodeURIComponent(code)}`);
      setQuick(m);
      return true;
    } catch {
      toast.error(`Kode "${code}" tidak ditemukan di master material`);
      return false;
    }
  }, []);

  const onDetected = useCallback((code: string) => {
    setScanOpen(false);
    void lookupAndShow(code);
  }, [lookupAndShow]);

  // USB / Bluetooth handheld scanners type fast and end with Enter.
  const buf = useRef({ s: "", last: 0 });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable) return;
      const now = Date.now();
      if (now - buf.current.last > 60) buf.current.s = "";
      buf.current.last = now;
      if (e.key === "Enter" && buf.current.s.length >= 4) {
        void lookupAndShow(buf.current.s);
        buf.current.s = "";
      } else if (e.key.length === 1) buf.current.s += e.key;
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [lookupAndShow]);

  if (me.isError && me.error instanceof ApiError && me.error.status === 401) {
    return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  }
  const role = me.data?.role;
  const items = NAV.filter((n) => !n.roles || (role && n.roles.includes(role)));
  const toggleCollapse = () => {
    localStorage.setItem("sigapra_sidebar", collapsed ? "0" : "1");
    setCollapsed(!collapsed);
  };
  const onSearchEnter = async () => {
    if (!q.trim()) return;
    const found = (results.data ?? []).find((m) => m.stockcode === q.trim() || m.barcode === q.trim());
    if (found) setQuick(found);
    else nav(`/materials?q=${encodeURIComponent(q.trim())}`);
    setFocus(false);
  };
  const navLink = (n: NavItem, onClick?: () => void) => (
    <NavLink key={n.to} to={n.to} end={n.to === "/" || n.to === "/transactions"} onClick={onClick} data-testid={`nav-${n.key}`}
      className={({ isActive }) => cn(
        "group flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors duration-150",
        isActive ? "bg-brand text-white shadow-sm" : "text-slate-300 hover:bg-sidebar-accent hover:text-white",
        collapsed && !onClick && "justify-center px-0")}>
      <n.icon className="size-[18px] shrink-0" />
      {(!collapsed || onClick) && <span className="truncate">{t(n.key)}</span>}
    </NavLink>
  );

  const navigate = useNavigate();

  const idle = useIdleLogout({
  enabled: true,
  timeoutMs: 60 * 60 * 1000, // 60 menit; tes cepat pakai 20_000
  warningMs: 2 * 60 * 1000,  // 2 menit; tes cepat pakai 10_000
  onLogout: async () => {
    try {
      await endSession();
    } catch {}
    navigate("/login", { replace: true });
  },
});


  return (
    <ScanContext.Provider value={{ openScanner: () => setScanOpen(true), showMaterial: setQuick, lookupAndShow }}>
      <div className="flex min-h-screen bg-background">
        <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col bg-sidebar transition-[width] duration-300 md:flex", collapsed ? "w-20" : "w-64")}>
          <div className={cn("flex h-16 items-center border-b border-sidebar-border px-4", collapsed && "justify-center px-0")}><BrandMark collapsed={collapsed} /></div>
          <nav className="flex-1 space-y-1 overflow-y-auto p-3">{items.map((n) => navLink(n))}</nav>
          <div className="border-t border-sidebar-border p-3">
            {!collapsed && <p className="mb-2 truncate px-1 text-[11px] text-slate-400">{b.company_name}</p>}
            <button data-testid="sidebar-collapse-toggle" onClick={toggleCollapse}
              className="flex w-full items-center justify-center gap-2 rounded-md py-2 text-xs text-slate-300 transition-colors hover:bg-sidebar-accent hover:text-white">
              {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Ciutkan</>}
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-card/85 px-3 backdrop-blur-md md:px-6">
            <div className="md:hidden">
            <Link to="/" className="flex size-9 items-center justify-center overflow-hidden rounded-md bg-white p-0.5">
            {b.app_logo_id ? (
            <img src={fileUrl(b.app_logo_id)} alt={b.app_title} className="size-full object-contain" />
            ) : (
            <span className="flex size-full items-center justify-center rounded bg-navy font-heading font-black text-signal">S</span>
            )}
            </Link>
            </div>


            <div className="relative flex-1 md:max-w-xl">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input data-testid="global-search-input" value={q} placeholder={t("search_ph")} className="h-10 pl-9"
                onChange={(e) => setQ(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 200)}
                onKeyDown={(e) => e.key === "Enter" && onSearchEnter()} />
              {focus && dq.length >= 2 && (
                <div className="absolute inset-x-0 top-12 z-40 max-h-96 overflow-y-auto rounded-lg border bg-popover p-1 shadow-xl animate-rise" data-testid="global-search-results">
                  {results.isLoading && <p className="p-3 text-sm text-muted-foreground">Mencari…</p>}
                  {results.data?.length === 0 && <p className="p-3 text-sm text-muted-foreground">Tidak ada material cocok.</p>}
                  {results.data?.slice(0, 8).map((m) => (
                    <button key={m.id} data-testid={`search-result-${m.stockcode}`} onMouseDown={() => { setQuick(m); setQ(""); }}
                      className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-muted">
                      <CodeBadge code={m.stockcode} />
                      <span className="min-w-0 flex-1 truncate text-sm">{m.name} <span className="text-muted-foreground">· {m.spec}</span></span>
                      <StatusBadge status={m.status} />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Button data-testid="header-scan-button" onClick={() => setScanOpen(true)} className="hidden bg-brand text-white hover:bg-sky-700 sm:inline-flex">
              <ScanLine /> {t("scan")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger data-testid="language-switcher" className="inline-flex size-9 items-center justify-center rounded-md hover:bg-muted" aria-label={t("language")}>
                <Languages className="size-[18px]" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{t("language")}</DropdownMenuLabel>
                  {LANGS.map((l) => (
                    <DropdownMenuItem key={l.code} data-testid={`lang-${l.code}`} onClick={() => setLang(l.code)}>
                      {lang === l.code ? "✓ " : ""}{l.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="ghost" size="icon" data-testid="dark-mode-toggle" onClick={toggleDark} aria-label={t("dark")}>
              {dark ? <Sun /> : <Moon />}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger data-testid="user-menu-trigger" className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted">
                <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy text-xs font-bold text-white">
                {avatarSrc ? (
                <img
                src={avatarSrc}
                alt={me.data?.full_name || "Avatar"}
            className="size-full object-cover"
      onError={() => setAvatarFailed(true)}
    />
  ) : (
    me.data?.full_name?.slice(0, 2).toUpperCase() ?? "··"
  )}
</div>

                <div className="hidden text-left leading-tight lg:block">
                  <p className="max-w-40 truncate text-sm font-semibold" data-testid="header-user-name">{me.data?.full_name ?? "…"}</p>
                  <p className="text-[11px] text-muted-foreground">{role ? ROLE_LABEL[role] : ""}</p>
                </div>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem data-testid="menu-profile" onClick={() => nav("/profile")}><User /> {t("profile")}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem data-testid="menu-logout" variant="destructive" onClick={() => endSession()}><LogOut /> {t("logout")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>

          <main className="flex-1 p-4 pb-28 md:p-8 md:pb-8"><Outlet /></main>
        </div>

        {/* Mobile bottom navigation + floating scanner */}
        <nav className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-5 border-t bg-card/95 backdrop-blur md:hidden" data-testid="mobile-bottom-nav">
          {[NAV[0], NAV[1]].map((n) => (
            <NavLink key={n.to} to={n.to} end data-testid={`mnav-${n.key}`} className={({ isActive }) => cn("flex flex-col items-center justify-center gap-0.5 text-[10px]", isActive ? "text-brand" : "text-muted-foreground")}>
              <n.icon className="size-5" />{t(n.key).split(" ")[0]}
            </NavLink>
          ))}
          <div className="relative flex justify-center">
            <button data-testid="mobile-fab-scan" onClick={() => setScanOpen(true)} aria-label="Scan"
              className="absolute -top-6 flex size-16 items-center justify-center rounded-full border-4 border-background bg-signal text-navy shadow-lg transition-transform active:scale-95">
              <ScanLine className="size-7" />
            </button>
          </div>
          <NavLink to={canWrite(role) ? "/transactions/new" : "/transactions"} end data-testid="mnav-transactions" className={({ isActive }) => cn("flex flex-col items-center justify-center gap-0.5 text-[10px]", isActive ? "text-brand" : "text-muted-foreground")}>
            <ArrowLeftRight className="size-5" />Transaksi
          </NavLink>
          <button data-testid="mnav-more" onClick={() => setMoreOpen(true)} className="flex flex-col items-center justify-center gap-0.5 text-[10px] text-muted-foreground">
            <Menu className="size-5" />{t("more")}
          </button>
        </nav>
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto bg-sidebar text-white">
            <SheetHeader><SheetTitle className="text-white"><BrandMark /></SheetTitle></SheetHeader>
            <div className="grid grid-cols-1 gap-1 p-3">
              {items.map((n) => navLink(n, () => setMoreOpen(false)))}
              <NavLink to="/profile" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-slate-300"><User className="size-[18px]" />{t("profile")}</NavLink>
              <button onClick={() => endSession()} className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-red-300"><LogOut className="size-[18px]" />{t("logout")}</button>
            </div>
          </SheetContent>
        </Sheet>

        <ScannerModal open={scanOpen} onOpenChange={setScanOpen} onDetected={onDetected} />
        <QuickActionCard m={quick} onClose={() => setQuick(null)} />
        <IdleWarningModal
          open={idle.showWarning}
          secondsLeft={idle.secondsLeft}
          onLogout={idle.logoutNow}
          onStay={idle.stayLoggedIn}
        />
      </div>
    </ScanContext.Provider>
  );
}



export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { data } = useMe();
  if (data && !isAdmin(data.role)) return <div className="rounded-lg border bg-card p-10 text-center text-muted-foreground" data-testid="access-denied">Halaman ini hanya untuk Admin Logistik.</div>;
  return <>{children}</>;
}

export function WritersOnly({ children }: { children: React.ReactNode }) {
  const { data } = useMe();
  if (data && !canWrite(data.role)) return <div className="rounded-lg border bg-card p-10 text-center text-muted-foreground" data-testid="access-denied">Peran Viewer hanya memiliki akses baca.</div>;
  return <>{children}</>;
}
