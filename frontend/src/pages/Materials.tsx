import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, Download, Eye, LayoutGrid, Pencil, Plus, Printer, Rows3, Search, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ExportBar from "@/components/ExportBar";
import { CodeBadge, LocationTag, PageHeader, SimpleSelect, StatusBadge, Thumb } from "@/components/MaterialBits";
import { apiDelete, apiDownload, apiGet, apiPost, apiPut, apiUpload, errMsg } from "@/lib/api";
import { canWrite, CATEGORIES, fmtNum, isAdmin, UNITS, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { useDebounced, useScan } from "@/lib/scan";
import { cn } from "@/lib/utils";
import ConfirmDialog from "@/components/ConfirmDialog";
import type { FileOut, ImportPreview, ImportResult, Material, MaterialIn } from "@/lib/types";
import RecycleBinTab from "./RecycleBinTab"; // sesuaikan path jika dipindah ke components/
// di dalam komponen Materials:

const EMPTY: MaterialIn = { stockcode: "", barcode: "", name: "", spec: "", category: "Mechanical", warehouse: "GUDANG A", rack: "", bin: "", unit: "PCS", stock: 0, min_stock: 0, photo_id: null };
const STATUS_OPTS = [{ value: "ALL", label: "Semua Status" }, { value: "SAFE", label: "Aman" }, { value: "LOW", label: "Menipis" }, { value: "CRITICAL", label: "Kritis / Kosong" }];


export default function Materials() {
  const [targetDelete, setTargetDelete] = useState<Material | null>(null);
  const { t } = useT();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const { showMaterial } = useScan();
  const [sp] = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [cat, setCat] = useState("ALL");
  const [status, setStatus] = useState(sp.get("status") ?? "ALL");
  const [view, setView] = useState<"card" | "table">(() => (localStorage.getItem("sigapra_view") as "card" | "table") ?? (window.innerWidth < 768 ? "card" : "table"));
  const [editing, setEditing] = useState<Material | "new" | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const dq = useDebounced(q, 250);
  const params = { q: dq, category: cat === "ALL" ? "" : cat, status: status === "ALL" ? "" : status };
  const list = useQuery({ queryKey: ["materials", params], queryFn: () => apiGet<Material[]>(`/materials?${new URLSearchParams(params)}`) });
    const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/materials/${id}`),
    onSuccess: () => { toast.success("Material dihapus"); setTargetDelete(null); qc.invalidateQueries({ queryKey: ["materials"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

const visibleMaterials = list.data ?? [];

const visibleIds = visibleMaterials.map((m) => m.id);
const allVisibleSelected =
  visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

const toggleSelectOne = (id: string) => {
  setSelectedIds((prev) =>
    prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
  );
};

const toggleSelectAllVisible = () => {
  if (allVisibleSelected) {
    setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
  } else {
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  }
};

const [activeTab, setActiveTab] = useState<"master" | "recycle">("master");

const bulkDelete = useMutation({
  mutationFn: async (ids: string[]) => {
    const chunkSize = 100;
    let deletedCount = 0;
    const failedItems: string[] = [];

    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      try {
        const res = await apiPost<{
          deleted_count: number;
          deleted_ids?: string[];
          blocked_items?: { id: string; reason?: string }[];
        }>("/materials/bulk-delete", { ids: chunk });

        deletedCount += res.deleted_count ?? 0;
        for (const b of res.blocked_items ?? []) {
          const mat = items.find((m) => m.id === b.id);
          failedItems.push(mat?.stockcode ?? b.id);
        }
      } catch {
        for (const id of chunk) {
          const mat = items.find((m) => m.id === id);
          failedItems.push(mat?.stockcode ?? id);
        }
      }
    }

    return { deletedCount, failedItems };
  },
  onSuccess: ({ deletedCount, failedItems }) => {
    setBulkConfirmOpen(false);
    setSelectedIds((prev) => prev.filter((id) => failedItems.includes(id)));
    qc.invalidateQueries({ queryKey: ["materials"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });

    if (deletedCount > 0) {
      toast.success(`${deletedCount} material dipindahkan ke Recycle Bin`);
    }
    if (failedItems.length > 0) {
      toast.error(`Tertahan/gagal ${failedItems.length} item: ${failedItems.join(", ")}`);
    }
  },
  onError: (e) => toast.error(errMsg(e)),
});
  const setV = (v: "card" | "table") => { localStorage.setItem("sigapra_view", v); setView(v); };
  const admin = isAdmin(me?.role);
  const items = list.isError ? [] : list.data ?? [];

  const actions = (m: Material) => (
    <div className="flex flex-wrap gap-1">
      <Button size="icon-sm" variant="outline" title="Detail & aksi cepat" data-testid={`material-view-${m.stockcode}`} onClick={() => showMaterial(m)}><Eye /></Button>
      <Link to={`/bincard/${m.id}`} title="Kartu Stok" data-testid={`material-bincard-${m.stockcode}`} className="inline-flex size-8 items-center justify-center rounded-md border hover:bg-muted"><BookOpen className="size-4" /></Link>
      {canWrite(me?.role) && <Link to={`/labels?ids=${m.id}`} title="Cetak Label" data-testid={`material-label-${m.stockcode}`} className="inline-flex size-8 items-center justify-center rounded-md border hover:bg-muted"><Printer className="size-4" /></Link>}
      {admin && <Button size="icon-sm" variant="outline" title="Ubah" data-testid={`material-edit-${m.stockcode}`} onClick={() => setEditing(m)}><Pencil /></Button>}
      {admin && <Button size="icon-sm" variant="outline" title="Hapus" data-testid={`material-delete-${m.stockcode}`} className="text-red-600"
  onClick={() => setTargetDelete(m)}><Trash2 /></Button>}
    </div>
  );

  return (
    <div>

      {isAdmin(me?.role) && (
  <div className="mb-4 flex gap-2">
    <button
      type="button"
      onClick={() => setActiveTab("master")}
      className={`rounded px-3 py-1.5 text-sm ${
        activeTab === "master" ? "bg-slate-900 text-white" : "border"
      }`}
    >
      Master Material
    </button>
    <button
      type="button"
      onClick={() => setActiveTab("recycle")}
      className={`rounded px-3 py-1.5 text-sm ${
        activeTab === "recycle" ? "bg-slate-900 text-white" : "border"
      }`}
    >
      Recycle Bin
    </button>
  </div>
)}

{activeTab === "master" ? (
  <>
    <PageHeader title={t("materials")} subtitle="Monitoring stok, lokasi penyimpanan & status reorder material gudang">
      {admin && <Button variant="outline" data-testid="material-import-button" onClick={() => setImportOpen(true)}><Upload /> {t("import")}</Button>}
      {admin && <Button data-testid="material-add-button" onClick={() => setEditing("new")} className="bg-brand text-white hover:bg-sky-700"><Plus /> {t("add_material")}</Button>}
    </PageHeader>
    {/* ...Card filter, ExportBar, card/table, dan penutup </Card> tabel aslinya... */}
  </>
) : (
  <RecycleBinTab
    onRestored={() => {
      qc.invalidateQueries({ queryKey: ["materials"] });
    }}
  />
)}

        {activeTab === "master" ? (
  <>
        {/* Pindahkan toolbar, tombol import/bulk delete, dialog, dan tabel lama ke sini */}
  </>
        ) : (
         <RecycleBinTab
    onRestored={() => {
      qc.invalidateQueries({ queryKey: ["materials"] });
    }}
        />
        )}

      <PageHeader title={t("materials")} subtitle="Monitoring stok, lokasi penyimpanan & status reorder material gudang">
        {admin && <Button variant="outline" data-testid="material-import-button" onClick={() => setImportOpen(true)}><Upload /> {t("import")}</Button>}
        {admin && <Button data-testid="material-add-button" onClick={() => setEditing("new")} className="bg-brand text-white hover:bg-sky-700"><Plus /> {t("add_material")}</Button>}
      </PageHeader>

      <Card className="mb-4 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input data-testid="material-search-input" className="pl-9" placeholder={t("search_ph")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <SimpleSelect value={cat} onChange={setCat} testid="material-category-filter" className="lg:w-44" options={[{ value: "ALL", label: "Semua Kategori" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]} />
        <SimpleSelect value={status} onChange={setStatus} testid="material-status-filter" className="lg:w-44" options={STATUS_OPTS} />
        <div className="flex rounded-md border p-0.5" data-testid="view-switcher">
          <button data-testid="view-card-button" onClick={() => setV("card")} className={cn("flex items-center gap-1 rounded px-3 py-1.5 text-sm transition-colors", view === "card" ? "bg-navy text-white dark:bg-brand" : "text-muted-foreground")}><LayoutGrid className="size-4" />{t("card_view")}</button>
          <button data-testid="view-table-button" onClick={() => setV("table")} className={cn("flex items-center gap-1 rounded px-3 py-1.5 text-sm transition-colors", view === "table" ? "bg-navy text-white dark:bg-brand" : "text-muted-foreground")}><Rows3 className="size-4" />{t("table_view")}</button>
        </div>
      </Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" data-testid="material-count">{items.length} material ditampilkan</p>
        <ExportBar module="stock" params={{ status: params.status, category: params.category }} />
      </div>

      {list.isLoading && <p className="text-sm text-muted-foreground">Memuat material…</p>}
      {!list.isLoading && items.length === 0 && <Card className="p-10 text-center text-muted-foreground">Tidak ada material.</Card>}
      {view === "card" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="material-card-grid">
          {items.map((m) => (
            <Card key={m.id} data-testid={`material-card-${m.stockcode}`} className="gap-3 p-4 transition-[box-shadow,border-color] duration-200 hover:border-sky-300 hover:shadow-md">
              <div className="flex gap-3">
                <Thumb m={m} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2"><CodeBadge code={m.stockcode} /><StatusBadge status={m.status} /></div>
                  <p className="truncate font-semibold">{m.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.spec || "-"}</p>
                </div>
              </div>
              <LocationTag loc={m.location} />
              <div className="flex items-end justify-between border-t pt-3">
                <div>
                  <p className="font-heading text-2xl font-black">{fmtNum(m.stock)} <span className="text-sm font-medium text-muted-foreground">{m.unit}</span></p>
                  <p className="text-[11px] text-muted-foreground">Min. {fmtNum(m.min_stock)} · {m.category}</p>
                </div>
                {actions(m)}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="p-0" data-testid="material-table">
          {selectedIds.length > 0 && (
  <div className="mb-3 flex items-center justify-between rounded-xl border border-red-200 bg-red-50/80 px-4 py-2.5 text-sm">
    <span className="font-medium text-red-900">
      {selectedIds.length} material dipilih
    </span>
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={bulkDelete.isPending}
        onClick={() => setSelectedIds([])}
      >
        Batal Pilih
      </Button>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={bulkDelete.isPending}
        onClick={() => setBulkConfirmOpen(true)}
      >
        Hapus Terpilih ({selectedIds.length})
      </Button>
    </div>
  </div>
)}
          <Table>
            <TableHeader>
  <TableRow>
    <TableHead className="w-10">
      <input
        type="checkbox"
        checked={allVisibleSelected}
        onChange={toggleSelectAllVisible}
        aria-label="Pilih semua material"
      />
    </TableHead>
    <TableHead>Foto</TableHead>
    <TableHead>Stockcode</TableHead>
    <TableHead>Material &amp; Spesifikasi</TableHead>
    <TableHead>Kategori</TableHead>
    <TableHead>Lokasi</TableHead>
    <TableHead className="text-right">Stok</TableHead>
    <TableHead>Status</TableHead>
    <TableHead>Aksi</TableHead>
  </TableRow>
</TableHeader>
            
                    <TableBody>
          {items.map((m) => (
            <TableRow key={m.id} data-testid={`material-row-${m.stockcode}`}>
              <TableCell className="w-10">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(m.id)}
                  onChange={() => toggleSelectOne(m.id)}
                  aria-label={`Pilih ${m.name}`}
                />
              </TableCell>
              <TableCell><Thumb m={m} className="size-11" /></TableCell>
              <TableCell><CodeBadge code={m.stockcode} />{m.barcode && <p className="mt-1 font-mono text-[10px] text-muted-foreground">{m.barcode}</p>}</TableCell>
              <TableCell className="max-w-72"><p className="truncate font-semibold">{m.name}</p><p className="truncate text-xs text-muted-foreground">{m.spec}</p></TableCell>
              <TableCell className="text-sm">{m.category}</TableCell>
              <TableCell><LocationTag loc={m.location} /></TableCell>
              <TableCell className="text-right font-mono font-bold">{fmtNum(m.stock)} <span className="text-xs font-normal text-muted-foreground">{m.unit}</span></TableCell>
              <TableCell><StatusBadge status={m.status} /></TableCell>
              <TableCell>{actions(m)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
          </Table>
        </Card>
      )}
    <ConfirmDialog
  open={!!targetDelete}
  loading={del.isPending}
  title="Hapus Material?"
  confirmText="Ya, Hapus"
  cancelText="Batal"
  onOpenChange={(open) => { if (!open && !del.isPending) setTargetDelete(null); }}
  onConfirm={() => { if (targetDelete) del.mutate(targetDelete.id); }}
  description={<>Yakin ingin menghapus material <b>{targetDelete?.stockcode} - {targetDelete?.name}</b>?</>}
/><ConfirmDialog
  open={bulkConfirmOpen}
  loading={bulkDelete.isPending}
  title={`Hapus ${selectedIds.length} Material Terpilih?`}
  confirmText="Ya, Hapus Terpilih"
  cancelText="Batal"
  onOpenChange={(open) => {
    if (!open && !bulkDelete.isPending) setBulkConfirmOpen(false);
  }}
  onConfirm={() => bulkDelete.mutate(selectedIds)}
  description={
    <>
      Yakin ingin menghapus <b>{selectedIds.length}</b> material terpilih secara permanen?
    </>
  }
/>
      {editing && <MaterialForm initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}

function MaterialForm({ initial, onClose }: { initial: Material | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<MaterialIn>(() => (initial ? { ...EMPTY, ...initial } : EMPTY));
  const set = <K extends keyof MaterialIn>(k: K, v: MaterialIn[K]) => setF((p) => ({ ...p, [k]: v }));
  const save = useMutation({
    mutationFn: () => (initial ? apiPut<Material>(`/materials/${initial.id}`, f) : apiPost<Material>("/materials", f)),
    onSuccess: () => {
      toast.success(initial ? "Material diperbarui" : "Material ditambahkan");
      qc.invalidateQueries({ queryKey: ["materials"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const upload = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await apiUpload<FileOut>("/files?kind=material", fd);
      set("photo_id", r.id);
      toast.success("Foto terunggah");
    } catch (e) { toast.error(errMsg(e)); }
  };
  const txt = (k: keyof MaterialIn, label: string, extra?: string) => (
    <div className={cn("space-y-1", extra)}>
      <Label>{label}</Label>
      <Input data-testid={`material-form-${k}`} value={String(f[k] ?? "")} onChange={(e) => set(k, e.target.value as never)} className={k === "stockcode" ? "font-mono" : ""} />
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="material-form-dialog">
        <DialogHeader><DialogTitle>{initial ? `Ubah Material ${initial.stockcode}` : "Tambah Material Baru"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {txt("stockcode", "Stockcode / SAP Code *")}
          {txt("barcode", "Barcode Pabrikan (opsional)")}
          {txt("name", "Nama Material *", "sm:col-span-2")}
          {txt("spec", "Spesifikasi / Part Number", "sm:col-span-2")}
          <div className="space-y-1"><Label>Kategori</Label><SimpleSelect testid="material-form-category" value={f.category} onChange={(v) => set("category", v)} options={CATEGORIES.map((c) => ({ value: c, label: c }))} /></div>
          <div className="space-y-1"><Label>Satuan</Label><SimpleSelect testid="material-form-unit" value={f.unit} onChange={(v) => set("unit", v)} options={UNITS.map((c) => ({ value: c, label: c }))} /></div>
          <div className="grid grid-cols-3 gap-2 sm:col-span-2">{txt("warehouse", "Gudang")}{txt("rack", "Rak")}{txt("bin", "Bin")}</div>
          <div className="space-y-1">
            <Label>Stok Saat Ini {initial && <span className="text-[11px] text-amber-600">(koreksi tercatat di kartu stok)</span>}</Label>
            <Input type="number" data-testid="material-form-stock" value={f.stock} onChange={(e) => set("stock", Number(e.target.value))} />
          </div>
          <div className="space-y-1"><Label>Stok Minimum (Reorder)</Label><Input type="number" data-testid="material-form-min_stock" value={f.min_stock} onChange={(e) => set("min_stock", Number(e.target.value))} /></div>
          <div className="space-y-1 sm:col-span-2">
            <Label>Foto Material</Label>
            <div className="flex items-center gap-3">
              <Thumb m={{ photo_id: f.photo_id, category: f.category, name: f.name }} className="size-16" />
              <Input type="file" accept="image/*" data-testid="material-form-photo" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Batal</Button>
          <Button data-testid="material-form-submit" disabled={save.isPending || !f.stockcode || !f.name} onClick={() => save.mutate()}>Simpan</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const FIELD_LABELS: Record<string, string> = {
  stockcode: "Stockcode *", name: "Nama Material *", barcode: "Barcode", spec: "Spesifikasi", category: "Kategori", warehouse: "Gudang", rack: "Rak", bin: "Bin",
  location: "Lokasi (gabungan)", unit: "Satuan", stock: "Stok", min_stock: "Stok Minimum",
};

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => { setPreview(null); setMapping({}); setResult(null); onClose(); };
  const onFile = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    setBusy(true);
    try {
      const p = await apiUpload<ImportPreview>("/materials/import/preview", fd);
      setPreview(p);
      setMapping(p.suggested);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const commit = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const r = await apiPost<ImportResult>("/materials/import/commit", { file_id: preview.file_id, mapping });
      setResult(r);
      qc.invalidateQueries({ queryKey: ["materials"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`Import selesai: ${r.created} baru, ${r.updated} diperbarui`);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const headerOpts = [{ value: "__none", label: "(abaikan)" }, ...(preview?.headers ?? []).map((h) => ({ value: h, label: h }))];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && reset()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" data-testid="import-dialog">
        <DialogHeader><DialogTitle>Bulk Import Material (Excel / CSV)</DialogTitle></DialogHeader>
        {!preview && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Unggah file .xlsx atau .csv dari spreadsheet lama. Baris pertama harus berisi judul kolom. Stockcode yang sudah ada akan diperbarui.</p>
            <Button variant="outline" data-testid="import-template-download" onClick={() => apiDownload("/materials/import/template").catch((e) => toast.error(errMsg(e)))}><Download /> Unduh Template</Button>
            <Input type="file" accept=".xlsx,.csv" data-testid="import-file-input" disabled={busy} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </div>
        )}
        {preview && !result && (
          <div className="space-y-4">
            <p className="text-sm"><b>{preview.total_rows}</b> baris terdeteksi. Petakan kolom file ke field SIGAPRA:</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {Object.keys(FIELD_LABELS).map((f) => (
                <div key={f} className="space-y-1">
                  <Label className="text-xs">{FIELD_LABELS[f]}</Label>
                  <SimpleSelect testid={`import-map-${f}`} value={mapping[f] ?? "__none"} options={headerOpts}
                    onChange={(v) => setMapping((m) => { const n = { ...m }; if (v === "__none") delete n[f]; else n[f] = v; return n; })} />
                </div>
              ))}
            </div>
            <div className="overflow-x-auto rounded border">
              <table className="w-full text-xs">
                <thead className="bg-muted"><tr>{preview.headers.map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
                <tbody>{preview.sample.map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className="px-2 py-1">{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPreview(null)}>Ganti File</Button>
              <Button data-testid="import-commit-button" disabled={busy || !mapping.stockcode || !mapping.name} onClick={commit}>{busy ? "Mengimpor…" : "Mulai Import"}</Button>
            </DialogFooter>
          </div>
        )}
        {result && (
          <div className="space-y-3" data-testid="import-result">
            <div className="grid grid-cols-3 gap-2 text-center">
              {[["Baru", result.created, "text-green-600"], ["Diperbarui", result.updated, "text-brand"], ["Dilewati", result.skipped, "text-amber-600"]].map(([l, v, c]) => (
                <Card key={l as string} className="p-3"><p className={cn("font-heading text-3xl font-black", c as string)}>{v}</p><p className="text-xs text-muted-foreground">{l}</p></Card>
              ))}
            </div>
            {result.errors.length > 0 && <ul className="max-h-32 overflow-y-auto text-xs text-red-600">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
            <DialogFooter><Button onClick={reset} data-testid="import-close-button">Selesai</Button></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
