import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, ShieldCheck, User, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SimpleSelect } from "@/components/MaterialBits";
import { apiPost, errMsg } from "@/lib/api";
import { fileUrl, useBranding } from "@/lib/app";
import { LANGS, useT, type Lang } from "@/lib/i18n";
import { beginSession } from "@/lib/session";
import type { UserOut } from "@/lib/types";

const HERO = "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?crop=entropy&cs=srgb&fm=jpg&q=80&w=1600";

export default function Login() {
  const b = useBranding();
  const { t, lang, setLang } = useT();
  const nav = useNavigate();
  const [username, setUsername] = useState(() => localStorage.getItem("sigapra_last_user") ?? "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const login = useMutation({
    mutationFn: () => apiPost<UserOut>("/auth/login", { username, password, remember }),
    onSuccess: (u) => {
      if (remember) localStorage.setItem("sigapra_last_user", u.username);
      else localStorage.removeItem("sigapra_last_user");
      beginSession();
      toast.success(`Selamat datang, ${u.full_name}`);
      nav("/", { replace: true });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden overflow-hidden lg:block">
        <img src={HERO} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(135deg, rgba(15,41,74,0.94) 0%, rgba(11,25,44,0.86) 100%)" }} />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-4">
            {b.unit_logo_id ? <img src={fileUrl(b.unit_logo_id)} alt={b.company_name} className="h-14 rounded bg-white object-contain p-1" />
              : <div className="flex size-14 items-center justify-center rounded-md border border-white/20 bg-white/10"><Warehouse /></div>}
            <div>
              <p className="text-sm text-slate-300">{b.company_name}</p>
              <p className="font-heading text-xl font-semibold" data-testid="login-unit-name">{b.unit_name}</p>
            </div>
          </div>
          <div className="max-w-xl animate-rise">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-signal/40 bg-signal/10 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-signal">
              <span className="size-1.5 rounded-full bg-signal" /> Warehouse Control System
            </p>
            <h1 className="font-heading text-6xl font-black tracking-tight" data-testid="login-app-title">{b.app_title}</h1>
            <p className="mt-4 text-lg leading-relaxed text-slate-300">{b.app_subtitle}</p>
            <div className="mt-10 grid grid-cols-3 gap-4 text-sm">
              {[["Barcode & QR", "Scan cepat di lapangan"], ["Anti Duplikat WO", "Validasi 2 lapis"], ["Audit Trail", "Tercatat permanen"]].map(([a, d]) => (
                <div key={a} className="rounded-lg border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <p className="font-semibold text-sky-300">{a}</p>
                  <p className="mt-1 text-xs text-slate-400">{d}</p>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-400">{b.unit_address}</p>
        </div>
      </section>

      <section className="flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm animate-rise">
          <div className="mb-8 flex items-center gap-3">
            {b.app_logo_id ? <img src={fileUrl(b.app_logo_id)} alt={b.app_title} className="size-12 rounded-md object-contain" />
              : <div className="flex size-12 items-center justify-center rounded-md bg-navy font-heading text-xl font-black text-signal">S</div>}
            <div className="lg:hidden">
              <p className="font-heading text-2xl font-black text-navy dark:text-white">{b.app_title}</p>
              <p className="text-xs text-muted-foreground">{b.unit_name}</p>
            </div>
          </div>
          <h2 className="text-3xl font-bold tracking-tight">{t("login_title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Akses terkontrol — akun dibuat oleh Admin Logistik.</p>
          <form className="mt-8 space-y-4" onSubmit={(e) => { e.preventDefault(); login.mutate(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="u">{t("username")}</Label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="u" data-testid="login-username-input" className="h-11 pl-9" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p">{t("password")}</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="p" data-testid="login-password-input" type={show ? "text" : "password"} className="h-11 px-9" autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" data-testid="login-toggle-password" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox data-testid="login-remember-checkbox" checked={remember} onCheckedChange={(c) => setRemember(Boolean(c))} /> {t("remember")}
            </label>
            <Button type="submit" data-testid="login-submit-button" disabled={login.isPending} className="h-11 w-full bg-navy text-base text-white hover:bg-[#17375F] active:scale-[0.98] dark:bg-brand">
              <ShieldCheck /> {login.isPending ? "Memverifikasi…" : t("sign_in")}
            </Button>
          </form>
          <div className="mt-8 flex items-center justify-between gap-2 border-t pt-4">
            <span className="text-xs text-muted-foreground">{t("language")}</span>
            <SimpleSelect value={lang} onChange={(v) => setLang(v as Lang)} options={LANGS.map((l) => ({ value: l.code, label: l.label }))} testid="login-language-select" className="w-44" />
          </div>
        </div>
      </section>
    </div>
  );
}
