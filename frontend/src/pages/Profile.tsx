import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, KeyRound, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiPut, errMsg } from "@/lib/api";
import { ROLE_LABEL, useMe } from "@/lib/app";
import { LANGS, useT, type Lang } from "@/lib/i18n";
import type { Message, UserOut } from "@/lib/types";

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

function initials(name?: string) {
  if (!name) return "U";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function fileUrl(photoId?: string | null) {
  if (!photoId) return null;
  const base = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
  return `${base}/auth/profile/photo/${encodeURIComponent(photoId)}`;
}

async function uploadPhoto(file: File): Promise<string> {
  const base = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${base}/auth/profile/photo`, {
    method: "POST",
    body: fd,
    credentials: "include",
  });
  if (!res.ok) {
    let msg = `Upload gagal (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const data = (await res.json()) as { id?: string; file_id?: string };
  const id = data.id || data.file_id;
  if (!id) throw new Error("Respons upload tidak menyertakan ID file");
  return id;
}

export default function Profile() {
  const { t, lang, setLang } = useT();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [p, setP] = useState({ full_name: "", job_title: "", nip: "", phone: "", username: "" });
  const [pw, setPw] = useState({ current_password: "", new_password: "", confirm: "" });

  useEffect(() => {
    if (me) {
      setP({
        full_name: me.full_name,
        job_title: me.job_title,
        nip: me.nip,
        phone: me.phone,
        username: me.username,
      });
    }
  }, [me]);

  const save = useMutation({
    mutationFn: () => apiPut<UserOut>("/auth/profile", p),
    onSuccess: (u) => {
      qc.setQueryData(["me"], u);
      toast.success("Profil diperbarui");
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const updatePhoto = useMutation({
    mutationFn: async (file: File | null) => {
      const photo_id = file ? await uploadPhoto(file) : "";
      return apiPut<UserOut>("/auth/profile", { ...p, photo_id });
    },
    onSuccess: (u, file) => {
      qc.setQueryData(["me"], u);
      toast.success(file ? "Foto profil diperbarui" : "Foto profil dihapus");
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const change = useMutation({
    mutationFn: () =>
      apiPut<Message>("/auth/password", {
        current_password: pw.current_password,
        new_password: pw.new_password,
      }),
    onSuccess: (m) => {
      toast.success(m.message);
      setPw({ current_password: "", new_password: "", confirm: "" });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error("Format harus JPG, PNG, atau WebP");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Ukuran foto maksimal 2 MB");
      return;
    }
    updatePhoto.mutate(file);
  };

  const field = (k: keyof typeof p, label: string) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input
        data-testid={`profile-${k}`}
        value={p[k]}
        onChange={(e) =>
          setP({
            ...p,
            [k]: k === "username" ? e.target.value.toLowerCase().replace(/\s/g, "") : e.target.value,
          })
        }
      />
    </div>
  );

  const avatarSrc = fileUrl(me?.photo_id);

  return (
    <div>
      <PageHeader title={t("profile")} subtitle={me ? `${ROLE_LABEL[me.role]} · @${me.username}` : ""} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Foto Profil</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3 sm:flex-row sm:items-center">
              <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted text-xl font-bold text-navy">
                {avatarSrc ? (
                  <img src={avatarSrc} alt={me?.full_name || "Avatar"} className="size-full object-cover" />
                ) : (
                  <span>{initials(me?.full_name)}</span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={onPickFile}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="profile-photo-upload"
                    disabled={updatePhoto.isPending}
                    onClick={() => fileRef.current?.click()}
                  >
                    <Camera className="size-4" />
                    {updatePhoto.isPending ? "Mengunggah…" : "Upload Foto"}
                  </Button>
                  {me?.photo_id && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      data-testid="profile-photo-remove"
                      disabled={updatePhoto.isPending}
                      onClick={() => updatePhoto.mutate(null)}
                    >
                      <Trash2 className="size-4" /> Hapus Foto
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">JPG, PNG, atau WebP · Maksimal 2 MB</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Data Diri</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">{field("full_name", "Nama Lengkap")}</div>
              {field("job_title", "Jabatan")}
              {field("nip", "NIP / NID")}
              {field("phone", "No. WhatsApp")}
              {field("username", "Username")}
              <Button data-testid="profile-save-button" className="sm:col-span-2" disabled={save.isPending} onClick={() => save.mutate()}>
                <Save /> {t("save")}
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Ganti Password</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>Password Lama</Label>
                <Input
                  type="password"
                  data-testid="profile-current-password"
                  value={pw.current_password}
                  onChange={(e) => setPw({ ...pw, current_password: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Password Baru (min. 6)</Label>
                <Input
                  type="password"
                  data-testid="profile-new-password"
                  value={pw.new_password}
                  onChange={(e) => setPw({ ...pw, new_password: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Ulangi Password Baru</Label>
                <Input
                  type="password"
                  data-testid="profile-confirm-password"
                  value={pw.confirm}
                  onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
                />
              </div>
              {pw.confirm && pw.confirm !== pw.new_password && (
                <p className="text-xs text-red-600">Konfirmasi password tidak sama.</p>
              )}
              <Button
                data-testid="profile-password-button"
                disabled={change.isPending || pw.new_password.length < 6 || pw.new_password !== pw.confirm || !pw.current_password}
                onClick={() => change.mutate()}
              >
                <KeyRound /> Ganti Password
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("language")}</CardTitle>
            </CardHeader>
            <CardContent>
              <SimpleSelect
                value={lang}
                onChange={(v) => setLang(v as Lang)}
                options={LANGS.map((l) => ({ value: l.code, label: l.label }))}
                testid="profile-language-select"
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
