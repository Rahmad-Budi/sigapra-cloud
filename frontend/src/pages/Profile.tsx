import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiPut, errMsg } from "@/lib/api";
import { ROLE_LABEL, useMe } from "@/lib/app";
import { LANGS, useT, type Lang } from "@/lib/i18n";
import type { Message, UserOut } from "@/lib/types";

export default function Profile() {
  const { t, lang, setLang } = useT();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [p, setP] = useState({ full_name: "", job_title: "", nip: "", phone: "", username: "" });
  const [pw, setPw] = useState({ current_password: "", new_password: "", confirm: "" });
  useEffect(() => { if (me) setP({ full_name: me.full_name, job_title: me.job_title, nip: me.nip, phone: me.phone, username: me.username }); }, [me]);
  const save = useMutation({
    mutationFn: () => apiPut<UserOut>("/auth/profile", p),
    onSuccess: (u) => { qc.setQueryData(["me"], u); toast.success("Profil diperbarui"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const change = useMutation({
    mutationFn: () => apiPut<Message>("/auth/password", { current_password: pw.current_password, new_password: pw.new_password }),
    onSuccess: (m) => { toast.success(m.message); setPw({ current_password: "", new_password: "", confirm: "" }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const field = (k: keyof typeof p, label: string) => (
    <div className="space-y-1"><Label>{label}</Label><Input data-testid={`profile-${k}`} value={p[k]} onChange={(e) => setP({ ...p, [k]: k === "username" ? e.target.value.toLowerCase().replace(/\s/g, "") : e.target.value })} /></div>
  );
  return (
    <div>
      <PageHeader title={t("profile")} subtitle={me ? `${ROLE_LABEL[me.role]} · @${me.username}` : ""} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Data Diri</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{field("full_name", "Nama Lengkap")}</div>
            {field("job_title", "Jabatan")}{field("nip", "NIP / NID")}{field("phone", "No. WhatsApp")}{field("username", "Username")}
            <Button data-testid="profile-save-button" className="sm:col-span-2" disabled={save.isPending} onClick={() => save.mutate()}><Save /> {t("save")}</Button>
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Ganti Password</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1"><Label>Password Lama</Label><Input type="password" data-testid="profile-current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></div>
              <div className="space-y-1"><Label>Password Baru (min. 6)</Label><Input type="password" data-testid="profile-new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></div>
              <div className="space-y-1"><Label>Ulangi Password Baru</Label><Input type="password" data-testid="profile-confirm-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></div>
              {pw.confirm && pw.confirm !== pw.new_password && <p className="text-xs text-red-600">Konfirmasi password tidak sama.</p>}
              <Button data-testid="profile-password-button" disabled={change.isPending || pw.new_password.length < 6 || pw.new_password !== pw.confirm || !pw.current_password} onClick={() => change.mutate()}><KeyRound /> Ganti Password</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t("language")}</CardTitle></CardHeader>
            <CardContent><SimpleSelect value={lang} onChange={(v) => setLang(v as Lang)} options={LANGS.map((l) => ({ value: l.code, label: l.label }))} testid="profile-language-select" /></CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
