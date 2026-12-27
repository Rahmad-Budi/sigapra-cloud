import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCheck, FileSpreadsheet, FileText, RotateCcw, ScanLine, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ScannerModal from "@/components/ScannerModal";
import { CodeBadge, LocationTag, PageHeader } from "@/components/MaterialBits";
import { apiDownload, apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import { canWrite, fmtDate, fmtNum, isAdmin, useMe } from "@/lib/app";
import { beep } from "@/lib/scan";
import { cn } from "@/lib/utils";
import { OPNAME_STATUS } from "@/pages/Opname";
import type { Material, Opname, OpnameItem } from "@/lib/types";

type Filter = "all" | "pending" | "diff" | "match";
const FILTERS: [Filter, string][] = [["all", "Semua"], ["pending", "Belum Dihitung"], ["diff", "Ada Selisih"], ["match", "Sesuai"]];

export default function OpnameDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["opname", id], queryFn: () => apiGet<Opname>(`/opnames/${id}`) });
  const [filter, setFilter] = useState<Filter>("all");
  const [code, setCode] = useState("");
  const [scan, setScan] = useState(false);
  const [target, setTarget] = useState<OpnameItem | null>(null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [decide, setDecideMode] = useState<"approve" | "reject">("approve");
  const [decOpen, setDecOpen] = useState(false);
  const setDecide = (m: "approve" | "reject" | null) => { if (m) setDecideMode(m); setDecOpen(!!m); };
  const [decisionNote, setDecisionNote] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(true);
  const o = q.isError ? undefined : q.data;
  const refresh = (d: Opname) => { qc.setQueryData(["opname", id], d); qc.invalidateQueries({ queryKey: ["opnames"] }); };
  const count = useMutation({
    mutationFn: () => apiPut<Opname>(`/opnames/${id}/count`, { material_id: target?.material_id, counted: Number(qty), note }),
    onSuccess: (d) => { refresh(d); toast.success(`${target?.stockcode} tercatat`); setTarget(null); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const action = useMutation({
    mutationFn: (a: "submit" | "approve" | "reject") => apiPost<Opname>(`/opnames/${id}/${a}`, a === "submit" ? undefined : { note: decisionNote }),
    onSuccess: (d, a) => {
      refresh(d);
      setSubmitOpen(false);
      setDecide(null);
      if (a === "approve") ["materials", "dashboard", "bincard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success(a === "submit" ? "Diajukan untuk persetujuan Admin" : a === "approve" ? "Disetujui — stok sistem telah disesuaikan" : "Dikembalikan untuk hitung ulang");
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const openCount = (it: OpnameItem) => { setTarget(it); setQty(it.counted === null ? "" : String(it.counted)); setNote(it.note); };
  const findAndOpen = async (raw: string) => {
    setScan(false);
    const c = raw.trim();
    if (!o || !c) return;
    let it = o.items.find((i) => i.stockcode.toLowerCase() === c.toLowerCase());
    if (!it) {
      try {
        const m = await apiGet<Material>(`/materials/lookup/${encodeURIComponent(c)}`);
        it = o.items.find((i) => i.material_id === m.id);
      } catch { /* not found */ }
    }
    setCode("");
    if (!it) return toast.error(`Kode "${c}" tidak ada dalam sesi opname ini`);
    beep();
    openCount(it);
  };
  const exp = (fmt: "xlsx" | "pdf") => apiDownload(`/opnames/${id}/export?fmt=${fmt}&only_diff=${onlyDiff}`).then(() => toast.success("Laporan selisih diunduh")).catch((e) => toast.error(errMsg(e)));

  if (!o) return <p className="text-sm text-muted-foreground">{q.isLoading ? "Memuat…" : "Sesi tidak dapat dimuat."}</p>;
  const counted = o.items.filter((i) => i.counted !== null);
  const diffs = counted.filter((i) => i.diff !== 0);
  const net = diffs.reduce((s, i) => s + i.diff, 0);
  const shown = o.items.filter((i) => filter === "all" || (filter === "pending" ? i.counted === null : filter === "diff" ? i.counted !== null && i.diff !== 0 : i.counted !== null && i.diff === 0));
  const draft = o.status === "DRAFT";
  const writer = canWrite(me?.role);
  return (
    <div>
      <Link to="/opname" className="mb-3 inline-flex items-center gap-1 text-sm text-brand hover:underline"><ArrowLeft className="size-4" /> Stock Opname</Link>
      <PageHeader title={o.title} subtitle={`${o.number} · ${o.warehouse || "Semua Gudang"} · ${o.created_by}`}>
        <span data-testid="opname-status" className={cn("rounded px-2.5 py-1 text-xs font-bold", OPNAME_STATUS[o.status].cls)}>{OPNAME_STATUS[o.status].label}</span>
      </PageHeader>
      {o.reject_note && draft && <div className="mb-4 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm dark:bg-amber-950">Dikembalikan oleh Admin: {o.reject_note}</div>}
      {o.status === "APPROVED" && <div className="mb-4 rounded-lg border border-green-400 bg-green-50 p-3 text-sm dark:bg-green-950" data-testid="opname-approved-info">Disetujui oleh <b>{o.approved_by}</b> pada {fmtDate(o.approved_at)}. {o.approval_note}</div>}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["Total Item", o.items.length, ""], ["Sudah Dihitung", counted.length, "text-brand"], ["Ada Selisih", diffs.length, diffs.length ? "text-red-600" : ""], ["Selisih Bersih", (net > 0 ? "+" : "") + fmtNum(net), net ? "text-amber-600" : ""]].map(([l, v, c]) => (
          <Card key={l as string} className="gap-1 p-4" data-testid={`opname-stat-${(l as string).toLowerCase().replace(/\s/g, "-")}`}>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{l}</p>
            <p className={cn("font-heading text-3xl font-black", c as string)}>{v}</p>
          </Card>
        ))}
      </div>

      <Card className="mb-4 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        {draft && writer && (
          <div className="flex flex-1 gap-2">
            <Input data-testid="opname-scan-input" autoFocus className="font-mono" placeholder="Scan / ketik stockcode bin + Enter" value={code}
              onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && findAndOpen(code)} />
            <Button variant="outline" data-testid="opname-camera-button" onClick={() => setScan(true)}><ScanLine /> Kamera</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs"><Checkbox checked={onlyDiff} onCheckedChange={(c) => setOnlyDiff(Boolean(c))} data-testid="opname-only-diff" /> Hanya selisih</label>
          <Button variant="outline" size="sm" data-testid="opname-export-xlsx" onClick={() => exp("xlsx")}><FileSpreadsheet className="text-green-600" /> Excel</Button>
          <Button variant="outline" size="sm" data-testid="opname-export-pdf" onClick={() => exp("pdf")}><FileText className="text-red-600" /> PDF</Button>
          {draft && writer && (
            <Button size="sm" data-testid="opname-submit-button" disabled={!counted.length || action.isPending} onClick={() => setSubmitOpen(true)}>
              <Send /> Ajukan Persetujuan
            </Button>
          )}
          {o.status === "SUBMITTED" && isAdmin(me?.role) && (
            <>
              <Button size="sm" variant="outline" data-testid="opname-reject-button" onClick={() => { setDecisionNote(""); setDecide("reject"); }}><RotateCcw /> Hitung Ulang</Button>
              <Button size="sm" data-testid="opname-approve-button" className="bg-green-600 text-white hover:bg-green-700" onClick={() => { setDecisionNote(""); setDecide("approve"); }}><CheckCheck /> Setujui & Sesuaikan Stok</Button>
            </>
          )}
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap gap-1" data-testid="opname-filter">
        {FILTERS.map(([k, l]) => (
          <button key={k} data-testid={`opname-filter-${k}`} onClick={() => setFilter(k)} className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", filter === k ? "border-navy bg-navy text-white dark:border-brand dark:bg-brand" : "hover:bg-muted")}>{l}</button>
        ))}
      </div>
      <Card className="p-0" data-testid="opname-table">
        <Table>
          <TableHeader><TableRow className="bg-muted/60"><TableHead>Stockcode</TableHead><TableHead>Material</TableHead><TableHead>Lokasi</TableHead><TableHead className="text-right">Sistem</TableHead><TableHead className="text-right">Fisik</TableHead><TableHead className="text-right">Selisih</TableHead><TableHead>Keterangan</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {shown.map((i) => (
              <TableRow key={i.material_id} data-testid={`opname-item-${i.stockcode}`} className={cn(i.counted !== null && i.diff !== 0 && "bg-red-50/70 dark:bg-red-950/30")}>
                <TableCell><CodeBadge code={i.stockcode} /></TableCell>
                <TableCell className="max-w-56 truncate font-medium">{i.name}</TableCell>
                <TableCell><LocationTag loc={i.location} /></TableCell>
                <TableCell className="text-right font-mono">{fmtNum(i.system_stock)} <span className="text-xs text-muted-foreground">{i.unit}</span></TableCell>
                <TableCell className="text-right font-mono font-bold">{i.counted === null ? <span className="text-xs font-normal text-muted-foreground">belum</span> : fmtNum(i.counted)}</TableCell>
                <TableCell className={cn("text-right font-mono font-bold", i.diff > 0 ? "text-green-600" : i.diff < 0 ? "text-red-600" : "")}>{i.counted === null ? "-" : i.diff === 0 ? "✓" : (i.diff > 0 ? "+" : "") + fmtNum(i.diff)}</TableCell>
                <TableCell className="max-w-48 text-xs">{i.note}{i.counted_by && <p className="text-muted-foreground">{i.counted_by}</p>}</TableCell>
                <TableCell>{draft && writer && <Button size="sm" variant="outline" data-testid={`opname-count-${i.stockcode}`} onClick={() => openCount(i)}>Hitung</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!target} onOpenChange={(v) => !v && setTarget(null)}>
        <DialogContent className="sm:max-w-md" data-testid="opname-count-dialog">
          {target && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><CodeBadge code={target.stockcode} /> {target.name}</DialogTitle>
                <DialogDescription>{target.location}</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Stok sistem</p><p className="font-heading text-2xl font-black">{fmtNum(target.system_stock)} {target.unit}</p></div>
                <div className="space-y-1"><Label>Jumlah fisik ({target.unit})</Label>
                  <Input type="number" min={0} autoFocus data-testid="opname-count-qty" className="h-12 text-center font-mono text-xl" value={qty} onChange={(e) => setQty(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && qty !== "" && count.mutate()} />
                </div>
              </div>
              {qty !== "" && Number(qty) !== target.system_stock && (
                <p className="rounded border border-red-300 bg-red-50 p-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300" data-testid="opname-count-diff">
                  {`Selisih ${Number(qty) - target.system_stock > 0 ? "+" : ""}${fmtNum(Number(qty) - target.system_stock)} ${target.unit}`}
                </p>
              )}
              <div className="space-y-1"><Label>Keterangan (opsional)</Label><Textarea data-testid="opname-count-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="mis. 1 unit rusak, label hilang" /></div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setTarget(null)}>Batal</Button>
                <Button data-testid="opname-count-save" disabled={qty === "" || Number(qty) < 0 || count.isPending} onClick={() => count.mutate()}>Simpan Hitungan</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={submitOpen} onOpenChange={(v) => !v && setSubmitOpen(false)}>
        <DialogContent className="sm:max-w-md" data-testid="opname-submit-dialog">
          <DialogHeader>
            <DialogTitle>Ajukan Persetujuan Stock Opname</DialogTitle>
            <DialogDescription>Ajukan hasil hitung untuk persetujuan Admin? Penghitungan akan dikunci.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSubmitOpen(false)}>Batal</Button>
            <Button data-testid="opname-submit-confirm" disabled={action.isPending} onClick={() => action.mutate("submit")}>Ya, Ajukan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={decOpen} onOpenChange={(v) => !v && setDecide(null)}>
        <DialogContent className="sm:max-w-md" data-testid="opname-decision-dialog">
          <DialogHeader>
            <DialogTitle>{decide === "approve" ? "Setujui & Sesuaikan Stok" : "Kembalikan untuk Hitung Ulang"}</DialogTitle>
            <DialogDescription>{decide === "approve" ? `${diffs.length} material akan disesuaikan. Penyesuaian dicatat di Kartu Stok & Log Aktivitas.` : "Sesi kembali ke status Penghitungan."}</DialogDescription>
          </DialogHeader>
          <Textarea data-testid="opname-decision-note" placeholder={decide === "approve" ? "Catatan verifikasi (opsional)" : "Alasan hitung ulang"} value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecide(null)}>Batal</Button>
            <Button data-testid="opname-decision-confirm" disabled={action.isPending || (decide === "reject" && !decisionNote.trim())} onClick={() => action.mutate(decide)}
              className={decide === "approve" ? "bg-green-600 text-white hover:bg-green-700" : ""}>Konfirmasi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ScannerModal open={scan} onOpenChange={setScan} onDetected={findAndOpen} />
    </div>
  );
}
