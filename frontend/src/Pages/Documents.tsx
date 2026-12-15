import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileCog, FileText, Trash2, Upload, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiDelete, apiDownload, apiGet, apiUpload, errMsg } from "@/lib/api";
import { fmtDate, isAdmin, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import type { Template } from "@/lib/types";

const TAGS: [string, string][] = [
  ["{{TANGGAL_CETAK}}", "Tanggal laporan dibuat"], ["{{PERIODE}}", "Rentang tanggal laporan"], ["{{NAMA_UNIT}}", "Nama unit (Branding)"],
  ["{{NAMA_PERUSAHAAN}}", "Nama perusahaan"], ["{{ALAMAT_UNIT}}", "Alamat unit"], ["{{NAMA_APLIKASI}}", "Judul aplikasi"],
  ["{{TABEL_STOK}}", "Tabel monitoring stok (paragraf/sel sendiri)"], ["{{TABEL_TRANSAKSI}}", "Tabel transaksi periode"], ["{{TABEL_LOG}}", "Tabel log aktivitas periode"],
  ["{{NAMA_ADMIN}}", "Nama admin gudang"], ["{{JABATAN_ADMIN}}", "Jabatan admin"], ["{{NAMA_SUPERVISOR}}", "Nama supervisor/manager"],
  ["{{JABATAN_SUPERVISOR}}", "Jabatan supervisor"], ["{{NAMA_PENCETAK}}", "User yang mencetak"], ["{{TOTAL_ITEM}}", "Jumlah SKU"],
];

export default function Documents() {
  const { t } = useT();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const admin = isAdmin(me?.role);
  const list = useQuery({ queryKey: ["templates"], queryFn: () => apiGet<Template[]>("/templates") });
  const [name, setName] = useState("");
  const [kind, setKind] = useState("report");
  const [desc, setDesc] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [range, setRange] = useState({ start: "", end: "" });
  const up = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append("file", file as File);
      fd.append("name", name);
      fd.append("kind", kind);
      fd.append("description", desc);
      return apiUpload<Template>("/templates", fd);
    },
    onSuccess: () => { toast.success("Dokumen diunggah"); setName(""); setDesc(""); setFile(null); qc.invalidateQueries({ queryKey: ["templates"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/templates/${id}`),
    onSuccess: () => { toast.success("Dihapus"); qc.invalidateQueries({ queryKey: ["templates"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const dl = (path: string) => apiDownload(path).then(() => toast.success("File diunduh")).catch((e) => toast.error(errMsg(e)));
  const items = list.isError ? [] : list.data ?? [];
  const reports = items.filter((x) => x.kind === "report");
  const forms = items.filter((x) => x.kind === "form");
  return (
    <div>
      <PageHeader title={t("documents")} subtitle="Template laporan resmi (.docx/.xlsx) dengan placeholder otomatis & form master kosong (BSTB, dll.)" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2"><FileCog className="size-4" /> Template Laporan Kustom</CardTitle>
              <div className="flex gap-2">
                <Input type="date" className="w-38" data-testid="template-start" value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} />
                <Input type="date" className="w-38" data-testid="template-end" value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} />
              </div>
            </CardHeader>
            <CardContent className="space-y-2" data-testid="report-template-list">
              {reports.length === 0 && <p className="text-sm text-muted-foreground">Belum ada template. {admin ? "Unggah template resmi unit di panel kanan." : ""}</p>}
              {reports.map((x) => (
                <div key={x.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3" data-testid={`template-${x.id}`}>
                  <span className="rounded bg-navy px-2 py-1 font-mono text-[10px] font-bold uppercase text-white">{x.ext}</span>
                  <div className="min-w-0 flex-1"><p className="font-semibold">{x.name}</p><p className="text-xs text-muted-foreground">{x.description || "-"} · {x.uploaded_by} · {fmtDate(x.created_at, false)}</p></div>
                  <Button size="sm" data-testid={`template-generate-${x.id}`} className="bg-brand text-white hover:bg-sky-700" onClick={() => dl(`/templates/${x.id}/generate?${new URLSearchParams(range)}`)}><Wand2 /> Generate</Button>
                  <Button size="sm" variant="outline" onClick={() => dl(`/templates/${x.id}/download`)}><Download /> Asli</Button>
                  {admin && <Button size="icon-sm" variant="outline" className="text-red-600" onClick={() => window.confirm("Hapus template?") && del.mutate(x.id)}><Trash2 /></Button>}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><FileText className="size-4" /> Form Master Kosong</CardTitle></CardHeader>
            <CardContent className="space-y-2" data-testid="form-master-list">
              {forms.length === 0 && <p className="text-sm text-muted-foreground">Belum ada form master.</p>}
              {forms.map((x) => (
                <div key={x.id} className="flex items-center gap-3 rounded-lg border p-3">
                  <span className="rounded bg-signal px-2 py-1 font-mono text-[10px] font-bold uppercase text-navy">{x.ext}</span>
                  <div className="min-w-0 flex-1"><p className="font-semibold">{x.name}</p><p className="text-xs text-muted-foreground">{x.description || "-"}</p></div>
                  <Button size="sm" variant="outline" data-testid={`form-download-${x.id}`} onClick={() => dl(`/templates/${x.id}/download`)}><Download /> Unduh</Button>
                  {admin && <Button size="icon-sm" variant="outline" className="text-red-600" onClick={() => window.confirm("Hapus form?") && del.mutate(x.id)}><Trash2 /></Button>}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-4">
          {admin && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><Upload className="size-4" /> Unggah Dokumen</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1"><Label>Jenis</Label><SimpleSelect testid="template-kind-select" value={kind} onChange={setKind} options={[{ value: "report", label: "Template Laporan (.docx/.xlsx)" }, { value: "form", label: "Form Master Kosong" }]} /></div>
                <div className="space-y-1"><Label>Nama</Label><Input data-testid="template-name-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Laporan Stok Bulanan" /></div>
                <div className="space-y-1"><Label>Keterangan</Label><Input data-testid="template-desc-input" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
                <Input type="file" data-testid="template-file-input" accept={kind === "report" ? ".docx,.xlsx" : undefined} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <Button className="w-full" data-testid="template-upload-button" disabled={!file || !name || up.isPending} onClick={() => up.mutate()}>Unggah</Button>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>Panduan Placeholder</CardTitle></CardHeader>
            <CardContent className="space-y-1.5 text-xs" data-testid="placeholder-guide">
              <p className="mb-2 text-muted-foreground">Ketik tag berikut di dokumen Word/Excel resmi Anda. Kop surat & blok tanda tangan tetap dipertahankan. Tag tabel harus berdiri sendiri di satu paragraf (Word) atau satu sel (Excel).</p>
              {TAGS.map(([k, d]) => (
                <div key={k} className="flex items-start justify-between gap-2 border-b pb-1">
                  <code className="cursor-pointer font-mono font-bold text-brand" onClick={() => navigator.clipboard?.writeText(k).then(() => toast.success(`${k} disalin`))}>{k}</code>
                  <span className="text-right text-muted-foreground">{d}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
