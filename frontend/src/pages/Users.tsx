import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Pencil, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiDelete, apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import { accountWaMessage, fmtDate, openWA, ROLE_LABEL, useBranding, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import type { Role, UserOut } from "@/lib/types";

interface Form { full_name: string; job_title: string; nip: string; phone: string; username: string; role: Role; password: string; active: boolean }
const BLANK: Form = { full_name: "", job_title: "", nip: "", phone: "", username: "", role: "operator", password: "", active: true };
const ROLE_OPTS = (Object.keys(ROLE_LABEL) as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r] }));
const genPw = () => `Sgp-${Math.random().toString(36).slice(2, 8)}${Math.floor(Math.random() * 90 + 10)}`;

export default function UsersPage() {
  const { t } = useT();
  const b = useBranding();
  const qc = useQueryClient();

  const [includeInactive, setIncludeInactive] = useState(false);
  const [forceDelete, setForceDelete] = useState(false);

  const list = useQuery({
    queryKey: ["users", includeInactive],
    queryFn: () => apiGet<UserOut[]>(`/users${includeInactive ? "?include_inactive=true" : ""}`),
  });

  const me = useMe();
  const isAdminUser = me.data?.role === "admin";
  const [deleteTarget, setDeleteTarget] = useState<UserOut | null>(null);

  const deleteMut = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) =>
      apiDelete<{ message?: string }>(`/users/${id}${force ? "?force=true" : ""}`),
    onSuccess: (res) => {
      toast.success(res?.message || "Akun berhasil diproses");
      qc.invalidateQueries({ queryKey: ["users"] });
      setDeleteTarget(null);
      setForceDelete(false);
    },
    onError: (err) => toast.error(errMsg(err)),
  });

  const [edit, setEdit] = useState<UserOut | "new" | null>(null);
  const [f, setF] = useState<Form>(BLANK);
  const [share, setShare] = useState<{ u: UserOut; pw: string } | null>(null);
  const open = (u: UserOut | "new") => { setEdit(u); setF(u === "new" ? { ...BLANK, password: genPw() } : { ...u, password: "" }); };
  const save = useMutation({
    mutationFn: () => (edit === "new" ? apiPost<UserOut>("/users", f) : apiPut<UserOut>(`/users/${(edit as UserOut).id}`, f)),
    onSuccess: (u) => {
      toast.success(edit === "new" ? "Akun dibuat" : "Akun diperbarui");
      qc.invalidateQueries({ queryKey: ["users"] });
      if (f.password) setShare({ u, pw: f.password });
      setEdit(null);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const users = list.isError ? [] : list.data ?? [];

  const closeDeleteModal = () => {
    setDeleteTarget(null);
    setForceDelete(false);
  };

  return (
    <div>
      <PageHeader title={t("users")} subtitle="Akses terkontrol — tidak ada registrasi publik">
        <Button data-testid="user-add-button" onClick={() => open("new")} className="bg-brand text-white hover:bg-sky-700"><UserPlus /> Tambah Akun</Button>
      </PageHeader>

      <div className="mb-3 flex items-center justify-end">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={includeInactive}
            onCheckedChange={(c) => setIncludeInactive(Boolean(c))}
          />
          Tampilkan akun nonaktif/arsip
        </label>
      </div>

      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/60">
              <TableHead>Nama</TableHead>
              <TableHead>Username</TableHead>
              <TableHead>NIP/NID</TableHead>
              <TableHead>Peran</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Dibuat</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id} data-testid={`user-row-${u.username}`}>
                <TableCell><p className="font-semibold">{u.full_name}</p><p className="text-xs text-muted-foreground">{u.job_title}</p></TableCell>
                <TableCell className="font-mono text-sm">{u.username}</TableCell>
                <TableCell className="text-sm">{u.nip || "-"}</TableCell>
                <TableCell><span className="rounded bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{ROLE_LABEL[u.role]}</span></TableCell>
                <TableCell>{u.active ? <span className="text-xs font-semibold text-green-600">Aktif</span> : <span className="text-xs text-red-600">Nonaktif</span>}</TableCell>
                <TableCell className="text-xs">{fmtDate(u.created_at, false)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button size="icon-sm" variant="outline" data-testid={`user-edit-${u.username}`} onClick={() => open(u)} title="Edit akun">
                      <Pencil className="size-4" />
                    </Button>
                    {isAdminUser && u.id !== me.data?.id && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() => {
                          setForceDelete(false);
                          setDeleteTarget(u);
                        }}
                        title="Hapus / Arsipkan akun"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-lg" data-testid="user-form-dialog">
          <DialogHeader><DialogTitle>{edit === "new" ? "Buat Akun Baru" : "Ubah Akun"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2"><Label>Nama Lengkap *</Label><Input data-testid="user-form-full_name" value={f.full_name} onChange={(e) => set("full_name", e.target.value)} /></div>
            <div className="space-y-1"><Label>Jabatan</Label><Input data-testid="user-form-job_title" value={f.job_title} onChange={(e) => set("job_title", e.target.value)} /></div>
            <div className="space-y-1"><Label>NIP / NID</Label><Input data-testid="user-form-nip" value={f.nip} onChange={(e) => set("nip", e.target.value)} /></div>
            <div className="space-y-1"><Label>Username *</Label><Input data-testid="user-form-username" disabled={edit !== "new"} value={f.username} onChange={(e) => set("username", e.target.value.toLowerCase().replace(/\s/g, ""))} /></div>
            <div className="space-y-1"><Label>Peran *</Label><SimpleSelect testid="user-form-role" value={f.role} onChange={(v) => set("role", v as Role)} options={ROLE_OPTS} /></div>
            <div className="space-y-1 sm:col-span-2">
              <Label>{edit === "new" ? "Password Sementara *" : "Reset Password (kosongkan jika tidak diubah)"}</Label>
              <div className="flex gap-2">
                <Input data-testid="user-form-password" className="font-mono" value={f.password} onChange={(e) => set("password", e.target.value)} />
                <Button variant="outline" type="button" onClick={() => set("password", genPw())}><KeyRound /> Acak</Button>
              </div>
            </div>
            {edit !== "new" && <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.active} onCheckedChange={(c) => set("active", Boolean(c))} /> Akun aktif</label>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Batal</Button>
            <Button data-testid="user-form-submit" disabled={save.isPending || !f.full_name || f.username.length < 3 || (edit === "new" && f.password.length < 6)} onClick={() => save.mutate()}>Simpan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!share} onOpenChange={(o) => !o && setShare(null)}>
        <DialogContent className="sm:max-w-md" data-testid="user-share-dialog">
          <DialogHeader>
            <DialogTitle>Akun Siap Dibagikan</DialogTitle>
            <DialogDescription>Kirim info login ke pengguna. Anda memilih sendiri kontak tujuan di WhatsApp.</DialogDescription>
          </DialogHeader>
          {share && (
            <div className="space-y-3">
              <div className="rounded-lg bg-muted p-3 font-mono text-sm">
                <p>Username: <b data-testid="share-username">{share.u.username}</b></p>
                <p>Password: <b data-testid="share-password">{share.pw}</b></p>
              </div>
              <Button data-testid="share-account-wa-button" onClick={() => openWA(accountWaMessage(share.u, share.pw, b))} className="h-12 w-full bg-[#25D366] font-bold text-white hover:bg-[#1fb457]">
                📲 Bagikan Info Akun via WhatsApp
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) closeDeleteModal();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus / Arsipkan Akun</DialogTitle>
            <DialogDescription>
              Akun <strong>{deleteTarget?.username}</strong> ({deleteTarget?.role}) akan diproses. Jika punya riwayat transaksi, sistem otomatis mengarsipkan & menonaktifkannya.
            </DialogDescription>
          </DialogHeader>

          <label className="flex items-center gap-2 text-xs text-red-700">
            <Checkbox
              checked={forceDelete}
              onCheckedChange={(c) => setForceDelete(Boolean(c))}
            />
            Paksa hapus permanen dari database (meski punya riwayat transaksi)
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeDeleteModal}>
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMut.isPending || !deleteTarget}
              onClick={() => deleteTarget && deleteMut.mutate({ id: deleteTarget.id, force: forceDelete })}
            >
              {deleteMut.isPending ? "Memproses..." : "Ya, Hapus / Arsipkan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
