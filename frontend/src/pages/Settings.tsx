import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CloudUpload, Image as ImageIcon, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/MaterialBits";
import { apiGet, apiPost, apiPut, apiUpload, errMsg } from "@/lib/api";
import { DEFAULT_BRANDING, fileUrl } from "@/lib/app";
import { useT } from "@/lib/i18n";
import type { BackupStatus, Branding } from "@/lib/types";

const FIELDS: [keyof Branding, string][] = [
  ["app_title", "Judul Aplikasi"], ["app_subtitle", "Subjudul / Kepanjangan"], ["unit_name", "Nama Unit"], ["company_name", "Nama Perusahaan / UP"],
  ["unit_address", "Alamat Unit"], ["admin_name", "Nama Admin Gudang (TTD)"], ["admin_title", "Jabatan Admin"], ["supervisor_name", "Nama Supervisor / Manager (TTD)"],
  ["supervisor_title", "Jabatan Supervisor / Manager"],
];
const SLOTS: [string, keyof Branding, string][] = [["app_logo", "app_logo_id", "Logo Aplikasi (SIGAPRA)"], ["unit_logo", "unit_logo_id", "Logo Perusahaan / Unit"], ["favicon", "favicon_id", "Favicon"]];

export default function SettingsPage() {
  const { t } = useT();
  const qc = useQueryClient();
  const br = useQuery({ queryKey: ["branding"], queryFn: () => apiGet<Branding>("/settings/branding") });
  const backup = useQuery({ queryKey: ["backup"], queryFn: () => apiGet<BackupStatus>("/settings/backup") });
  const [f, setF] = useState<Branding>(DEFAULT_BRANDING);
  useEffect(() => { if (br.data) setF(br.data); }, [br.data]);
  const save = useMutation({
    mutationFn: (body: Branding) => apiPut<Branding>("/settings/branding", body),
    onSuccess: (d) => { qc.setQueryData(["branding"], d); qc.invalidateQueries({ queryKey: ["backup"] }); toast.success("Pengaturan disimpan"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const run = useMutation({
    mutationFn: () => apiPost<BackupStatus>("/settings/backup/run"),
    onSuccess: (d) => { qc.setQueryData(["backup"], d); toast.success(`Backup selesai: ${d.backed_up}/${d.total} file di cloud`); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const upload = async (slot: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const d = await apiUpload<Branding>(`/settings/branding/upload/${slot}`, fd);
      qc.setQueryData(["branding"], d);
      toast.success("Logo diperbarui");
    } catch (e) { toast.error(errMsg(e)); }
  };
  const bs = backup.isError ? undefined : backup.data;
  return (
    <div>
      <PageHeader title={t("settings")} subtitle="Branding & identitas unit tersinkron ke login, header, label barcode dan laporan PDF" />
      <Tabs defaultValue="brand">
        <TabsList className="mb-4">
          <TabsTrigger value="brand" data-testid="settings-tab-brand">Branding & Identitas Unit</TabsTrigger>
          <TabsTrigger value="storage" data-testid="settings-tab-storage">Penyimpanan & Backup</TabsTrigger>
        </TabsList>
        <TabsContent value="brand">
          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <Card>
              <CardHeader><CardTitle>Identitas & Penandatangan Default</CardTitle></CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {FIELDS.map(([k, label]) => (
                  <div key={k} className={k === "app_subtitle" || k === "unit_address" ? "space-y-1 sm:col-span-2" : "space-y-1"}>
                    <Label>{label}</Label>
                    <Input data-testid={`branding-${k}`} value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                  </div>
                ))}
                <Button data-testid="branding-save-button" className="sm:col-span-2" disabled={save.isPending} onClick={() => save.mutate(f)}><Save /> Simpan Pengaturan</Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Logo & Favicon</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {SLOTS.map(([slot, key, label]) => (
                  <div key={slot} className="space-y-2">
                    <Label>{label}</Label>
                    <div className="flex items-center gap-3">
                      <div className="flex size-16 items-center justify-center overflow-hidden rounded-md border bg-muted">
                        {f[key] ? <img src={fileUrl(String(f[key]))} alt={label} className="size-full object-contain" /> : <ImageIcon className="size-6 text-muted-foreground" />}
                      </div>
                      <Input type="file" accept="image/*" data-testid={`branding-upload-${slot}`} onChange={(e) => e.target.files?.[0] && upload(slot, e.target.files[0])} />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        <TabsContent value="storage">
          <Card className="max-w-2xl">
            <CardHeader><CardTitle className="flex items-center gap-2"><CloudUpload className="size-5 text-brand" /> Penyimpanan Lokal + Backup Cloud</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">Semua foto material, bukti transaksi, logo & template selalu disimpan di server lokal. Aktifkan backup cloud agar setiap file baru juga disalin otomatis ke object storage (dapat dipulihkan bila file lokal hilang).</p>
              <label className="flex items-center gap-2 font-medium">
                <Checkbox data-testid="cloud-backup-toggle" checked={f.cloud_backup_enabled} onCheckedChange={(c) => { const n = { ...f, cloud_backup_enabled: Boolean(c) }; setF(n); save.mutate(n); }} />
                Backup otomatis ke cloud
              </label>
              <div className="grid grid-cols-2 gap-3">
                <Card className="p-4"><p className="text-xs text-muted-foreground">Total file</p><p className="font-heading text-3xl font-black" data-testid="backup-total">{bs?.total ?? "–"}</p></Card>
                <Card className="p-4"><p className="text-xs text-muted-foreground">Sudah di cloud</p><p className="font-heading text-3xl font-black text-brand" data-testid="backup-done">{bs?.backed_up ?? "–"}</p></Card>
              </div>
              {bs?.last_error && <p className="text-xs text-red-600">Error terakhir: {bs.last_error}</p>}
              <Button data-testid="backup-run-button" disabled={run.isPending} onClick={() => run.mutate()}><CloudUpload /> {run.isPending ? "Membackup…" : "Backup Semua File Sekarang"}</Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
