import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  CalendarRange,
  CheckCheck,
  FileSpreadsheet,
  FileText,
  History,
  RotateCcw,
  ScanLine,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ScannerModal from "@/components/ScannerModal";
import { CodeBadge, LocationTag, PageHeader } from "@/components/MaterialBits";
import { apiDownload, apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import { canWrite, fmtDate, fmtNum, isAdmin, useMe } from "@/lib/app";
import { beep } from "@/lib/scan";
import { cn } from "@/lib/utils";
import { OPNAME_STATUS } from "@/pages/Opname";
import type { Material, Opname, OpnameItem, OpnameItemMovesResponse } from "@/lib/types";

type Filter = "all" | "pending" | "diff" | "match";
const FILTERS: [Filter, string][] = [
  ["all", "Semua"],
  ["pending", "Belum Dihitung"],
  ["diff", "Ada Selisih"],
  ["match", "Sesuai"],
];

function expectedOf(it: OpnameItem): number {
  return it.expected_stock ?? it.system_stock;
}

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
  const setDecide = (m: "approve" | "reject" | null) => {
    if (m) setDecideMode(m);
    setDecOpen(!!m);
  };
  const [decisionNote, setDecisionNote] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(true);

  const [movesTarget, setMovesTarget] = useState<OpnameItem | null>(null);
  const movesQ = useQuery({
    queryKey: ["opname-moves", id, movesTarget?.material_id],
    queryFn: () => apiGet<OpnameItemMovesResponse>(`/opnames/${id}/items/${movesTarget!.material_id}/moves`),
    enabled: Boolean(id && movesTarget?.material_id),
  });

  const o = q.isError ? undefined : q.data;
  const refresh = (d: Opname) => {
    qc.setQueryData(["opname", id], d);
    qc.invalidateQueries({ queryKey: ["opnames"] });
  };

  const count = useMutation({
    mutationFn: () =>
      apiPut<Opname>(`/opnames/${id}/count`, {
        material_id: target?.material_id,
        counted: Number(qty),
        note,
      }),
    onSuccess: (d) => {
      refresh(d);
      toast.success(`${target?.stockcode} tercatat`);
      setTarget(null);
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const action = useMutation({
    mutationFn: (a: "submit" | "approve" | "reject") =>
      apiPost<Opname>(`/opnames/${id}/${a}`, a === "submit" ? undefined : { note: decisionNote }),
    onSuccess: (d, a) => {
      refresh(d);
      setSubmitOpen(false);
      setDecide(null);
      if (a === "approve") ["materials", "dashboard", "bincard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success(
        a === "submit"
          ? "Diajukan untuk persetujuan Admin"
          : a === "approve"
            ? "Disetujui — stok sistem telah disesuaikan"
            : "Dikembalikan untuk hitung ulang"
      );
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const openCount = (it: OpnameItem) => {
    setTarget(it);
    setQty(it.counted === null ? "" : String(it.counted));
    setNote(it.note);
  };

  const findAndOpen = async (raw: string) => {
    setScan(false);
    const c = raw.trim();
    if (!o || !c) return;
    let it = o.items.find((i) => i.stockcode.toLowerCase() === c.toLowerCase());
    if (!it) {
      try {
        const m = await apiGet<Material>(`/materials/lookup/${encodeURIComponent(c)}`);
        it = o.items.find((i) => i.material_id === m.id);
      } catch {
        /* not found */
      }
    }
    setCode("");
    if (!it) return toast.error(`Kode "${c}" tidak ada dalam sesi opname ini`);
    beep();
    openCount(it);
  };

  const exp = (fmt: "xlsx" | "pdf") =>
    apiDownload(`/opnames/${id}/export?fmt=${fmt}&only_diff=${onlyDiff}`)
      .then(() => toast.success("Laporan selisih diunduh"))
      .catch((e) => toast.error(errMsg(e)));

  if (!o) return <p className="text-sm text-muted-foreground">{q.isLoading ? "Memuat…" : "Sesi tidak dapat dimuat."}</p>;

  const counted = o.items.filter((i) => i.counted !== null);
  const diffs = counted.filter((i) => i.diff !== 0);
  const net = diffs.reduce((s, i) => s + i.diff, 0);
  const shown = o.items.filter((i) =>
    filter === "all"
      ? true
      : filter === "pending"
        ? i.counted === null
        : filter === "diff"
          ? i.counted !== null && i.diff !== 0
          : i.counted !== null && i.diff === 0
  );
  const draft = o.status === "DRAFT";
  const writer = canWrite(me?.role);
  const targetExpected = target ? expectedOf(target) : 0;

  return (
    <div>
      <Link to="/opname" className="mb-3 inline-flex items-center gap-1 text-sm text-brand hover:underline">
        <ArrowLeft className="size-4" /> Stock Opname
      </Link>
      <PageHeader title={o.title} subtitle={`${o.number} · ${o.warehouse || "Semua Gudang"} · ${o.created_by}`}>
        <div className="flex flex-wrap items-center gap-2">
          {(o.date_from || o.date_to) && (
            <span className="inline-flex items-center gap-1 rounded bg-muted px-2.5 py-1 font-mono text-xs text-muted-foreground">
              <CalendarRange className="size-3.5" />
              {o.date_from || "…"} s/d {o.date_to || "…"}
            </span>
          )}
          <span data-testid="opname-status" className={cn("rounded px-2.5 py-1 text-xs font-bold", OPNAME_STATUS[o.status].cls)}>
            {OPNAME_STATUS[o.status].label}
          </span>
        </div>
      </PageHeader>

      {o.reject_note && draft && (
        <div className="mb-4 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm dark:bg-amber-950">
          Dikembalikan oleh Admin: {o.reject_note}
        </div>
      )}
      {o.status === "APPROVED" && (
        <div
          className="mb-4 rounded-lg border border-green-400 bg-green-50 p-3 text-sm dark:bg-green-950"
          data-testid="opname-approved-info"
        >
          Disetujui oleh <b>{o.approved_by}</b> pada {fmtDate(o.approved_at)}. {o.approval_note}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Total Item", o.items.length, ""],
          ["Sudah Dihitung", counted.length, "text-brand"],
          ["Ada Selisih", diffs.length, diffs.length ? "text-red-600" : ""],
          ["Selisih Bersih", (net > 0 ? "+" : "") + fmtNum(net), net ? "text-amber-600" : ""],
        ].map(([l, v, c]) => (
          <Card
            key={l as string}
            className="gap-1 p-4"
            data-testid={`opname-stat-${(l as string).toLowerCase().replace(/\s/g, "-")}`}
          >
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{l}</p>
            <p className={cn("font-heading text-3xl font-black", c as string)}>{v}</p>
          </Card>
        ))}
      </div>

      <Card className="mb-4 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        {draft && writer && (
          <div className="flex flex-1 gap-2">
            <Input
              data-testid="opname-scan-input"
              autoFocus
              className="font-mono"
              placeholder="Scan / ketik stockcode bin + Enter"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && findAndOpen(code)}
            />
            <Button variant="outline" data-testid="opname-camera-button" onClick={() => setScan(true)}>
              <ScanLine /> Kamera
            </Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs">
            <Checkbox checked={onlyDiff} onCheckedChange={(c) => setOnlyDiff(Boolean(c))} data-testid="opname-only-diff" />{" "}
            Hanya selisih
          </label>
          <Button variant="outline" size="sm" data-testid="opname-export-xlsx" onClick={() => exp("xlsx")}>
            <FileSpreadsheet className="text-green-600" /> Excel
          </Button>
          <Button variant="outline" size="sm" data-testid="opname-export-pdf" onClick={() => exp("pdf")}>
            <FileText className="text-red-600" /> PDF
          </Button>
          {draft && writer && (
            <Button
              size="sm"
              data-testid="opname-submit-button"
              disabled={!counted.length || action.isPending}
              onClick={() => setSubmitOpen(true)}
            >
              <Send /> Ajukan Persetujuan
            </Button>
          )}
          {o.status === "SUBMITTED" && isAdmin(me?.role) && (
            <>
              <Button
                size="sm"
                variant="outline"
                data-testid="opname-reject-button"
                onClick={() => {
                  setDecisionNote("");
                  setDecide("reject");
                }}
              >
                <RotateCcw /> Hitung Ulang
              </Button>
              <Button
                size="sm"
                data-testid="opname-approve-button"
                className="bg-green-600 text-white hover:bg-green-700"
                onClick={() => {
                  setDecisionNote("");
                  setDecide("approve");
                }}
              >
                <CheckCheck /> Setujui & Sesuaikan Stok
              </Button>
            </>
          )}
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap gap-1" data-testid="opname-filter">
        {FILTERS.map(([k, l]) => (
          <button
            key={k}
            data-testid={`opname-filter-${k}`}
            onClick={() => setFilter(k)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              filter === k ? "border-navy bg-navy text-white dark:border-brand dark:bg-brand" : "hover:bg-muted"
            )}
          >
            {l}
          </button>
        ))}
      </div>

      <Card className="p-0" data-testid="opname-table">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/60">
              <TableHead>Stockcode</TableHead>
              <TableHead>Material</TableHead>
              <TableHead>Lokasi</TableHead>
              <TableHead className="text-right">Awal</TableHead>
              <TableHead className="text-right">Masuk</TableHead>
              <TableHead className="text-right">Keluar</TableHead>
              <TableHead className="text-right">Teoretis</TableHead>
              <TableHead className="text-right">Sistem</TableHead>
              <TableHead className="text-right">Fisik</TableHead>
              <TableHead className="text-right">Selisih</TableHead>
              <TableHead>Keterangan</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((i) => {
              const theo = expectedOf(i);
              return (
                <TableRow
                  key={i.material_id}
                  data-testid={`opname-item-${i.stockcode}`}
                  className={cn(i.counted !== null && i.diff !== 0 && "bg-red-50/70 dark:bg-red-950/30")}
                >
                  <TableCell>
                    <CodeBadge code={i.stockcode} />
                  </TableCell>
                  <TableCell className="max-w-48 truncate font-medium">{i.name}</TableCell>
                  <TableCell>
                    <LocationTag loc={i.location} />
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{fmtNum(i.opening_stock ?? i.system_stock)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-green-700 dark:text-green-400">
                    +{fmtNum(i.qty_in ?? 0)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-amber-700 dark:text-amber-400">
                    -{fmtNum(i.qty_out ?? 0)}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    {fmtNum(theo)} <span className="text-[11px] text-muted-foreground">{i.unit}</span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-muted-foreground">
                    {fmtNum(i.system_stock)}
                  </TableCell>
                  <TableCell className="text-right font-mono font-bold">
                    {i.counted === null ? (
                      <span className="text-xs font-normal text-muted-foreground">belum</span>
                    ) : (
                      fmtNum(i.counted)
                    )}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-mono font-bold",
                      i.diff > 0 ? "text-green-600" : i.diff < 0 ? "text-red-600" : ""
                    )}
                  >
                    {i.counted === null ? "-" : i.diff === 0 ? "✓" : (i.diff > 0 ? "+" : "") + fmtNum(i.diff)}
                  </TableCell>
                  <TableCell className="max-w-44 text-xs">
                    {i.note}
                    {i.counted_by && <p className="text-muted-foreground">{i.counted_by}</p>}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Lihat mutasi periode"
                        data-testid={`opname-moves-${i.stockcode}`}
                        onClick={() => setMovesTarget(i)}
                      >
                        <History className="size-4" />
                      </Button>
                      {draft && writer && (
                        <Button
                          size="sm"
                          variant="outline"
                          data-testid={`opname-count-${i.stockcode}`}
                          onClick={() => openCount(i)}
                        >
                          Hitung
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!target} onOpenChange={(v) => !v && setTarget(null)}>
        <DialogContent className="sm:max-w-md" data-testid="opname-count-dialog">
          {target && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CodeBadge code={target.stockcode} /> {target.name}
                </DialogTitle>
                <DialogDescription>{target.location}</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-2.5 text-center text-xs">
                <div>
                  <p className="text-muted-foreground">Awal</p>
                  <p className="font-mono font-bold">{fmtNum(target.opening_stock ?? target.system_stock)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Masuk / Keluar</p>
                  <p className="font-mono font-bold">
                    +{fmtNum(target.qty_in ?? 0)} / -{fmtNum(target.qty_out ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Teoretis</p>
                  <p className="font-mono font-bold text-brand">{fmtNum(targetExpected)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-muted p-3">
                  <p className="text-xs text-muted-foreground">Stok sistem saat ini</p>
                  <p className="font-heading text-2xl font-black">
                    {fmtNum(target.system_stock)} {target.unit}
                  </p>
                </div>
                <div className="space-y-1">
                  <Label>Jumlah fisik ({target.unit})</Label>
                  <Input
                    type="number"
                    min={0}
                    autoFocus
                    data-testid="opname-count-qty"
                    className="h-12 text-center font-mono text-xl"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && qty !== "" && count.mutate()}
                  />
                </div>
              </div>
              {qty !== "" && Number(qty) !== targetExpected && (
                <p
                  className="rounded border border-red-300 bg-red-50 p-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300"
                  data-testid="opname-count-diff"
                >
                  {`Selisih vs teoretis: ${Number(qty) - targetExpected > 0 ? "+" : ""}${fmtNum(Number(qty) - targetExpected)} ${target.unit}`}
                </p>
              )}
              <div className="space-y-1">
                <Label>Keterangan selisih / catatan</Label>
                <Textarea
                  data-testid="opname-count-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="mis. 1 unit rusak, mutasi WO belum tercatat"
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setTarget(null)}>
                  Batal
                </Button>
                <Button
                  data-testid="opname-count-save"
                  disabled={qty === "" || Number(qty) < 0 || count.isPending}
                  onClick={() => count.mutate()}
                >
                  Simpan Hitungan
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!movesTarget} onOpenChange={(v) => !v && setMovesTarget(null)}>
        <DialogContent className="sm:max-w-2xl" data-testid="opname-moves-dialog">
          {movesTarget && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CodeBadge code={movesTarget.stockcode} /> Riwayat Mutasi Periode
                </DialogTitle>
                <DialogDescription>
                  {movesTarget.name} · {o.date_from || "…"} s/d {o.date_to || "…"}
                </DialogDescription>
              </DialogHeader>
              {movesQ.isLoading ? (
                <p className="text-sm text-muted-foreground">Memuat mutasi…</p>
              ) : movesQ.isError || !movesQ.data ? (
                <p className="text-sm text-red-600">Gagal memuat mutasi periode.</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-4 gap-2 rounded-lg bg-muted p-3 text-center text-xs">
                    <div>
                      <p className="text-muted-foreground">Stok Awal</p>
                      <p className="font-mono font-bold">{fmtNum(movesQ.data.opening_stock)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Masuk</p>
                      <p className="font-mono font-bold text-green-600">+{fmtNum(movesQ.data.qty_in)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Keluar</p>
                      <p className="font-mono font-bold text-amber-600">-{fmtNum(movesQ.data.qty_out)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Teoretis</p>
                      <p className="font-mono font-bold text-brand">{fmtNum(movesQ.data.expected_stock)}</p>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/60">
                          <TableHead>Tanggal</TableHead>
                          <TableHead>Ref</TableHead>
                          <TableHead className="text-right">Masuk</TableHead>
                          <TableHead className="text-right">Keluar</TableHead>
                          <TableHead>Catatan</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movesQ.data.moves.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center text-xs text-muted-foreground">
                              Tidak ada mutasi pada rentang waktu ini.
                            </TableCell>
                          </TableRow>
                        ) : (
                          movesQ.data.moves.map((m, idx) => (
                            <TableRow key={m.id || idx}>
                              <TableCell className="text-xs">{fmtDate(m.created_at)}</TableCell>
                              <TableCell className="font-mono text-xs">{m.ref || m.kind}</TableCell>
                              <TableCell className="text-right font-mono text-xs text-green-600">
                                {m.qty_in ? `+${fmtNum(m.qty_in)}` : "-"}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs text-amber-600">
                                {m.qty_out ? `-${fmtNum(m.qty_out)}` : "-"}
                              </TableCell>
                              <TableCell className="text-xs">{m.note || m.user_name}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={submitOpen} onOpenChange={(v) => !v && setSubmitOpen(false)}>
        <DialogContent className="sm:max-w-md" data-testid="opname-submit-dialog">
          <DialogHeader>
            <DialogTitle>Ajukan Persetujuan Stock Opname</DialogTitle>
            <DialogDescription>
              Ajukan hasil hitung untuk persetujuan Admin? Penghitungan akan dikunci.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSubmitOpen(false)}>
              Batal
            </Button>
            <Button
              data-testid="opname-submit-confirm"
              disabled={action.isPending}
              onClick={() => action.mutate("submit")}
            >
              Ya, Ajukan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={decOpen} onOpenChange={(v) => !v && setDecide(null)}>
        <DialogContent className="sm:max-w-md" data-testid="opname-decision-dialog">
          <DialogHeader>
            <DialogTitle>
              {decide === "approve" ? "Setujui & Sesuaikan Stok" : "Kembalikan untuk Hitung Ulang"}
            </DialogTitle>
            <DialogDescription>
              {decide === "approve"
                ? `${diffs.length} material akan disesuaikan. Penyesuaian dicatat di Kartu Stok & Log Aktivitas.`
                : "Sesi kembali ke status Penghitungan."}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            data-testid="opname-decision-note"
            placeholder={decide === "approve" ? "Catatan verifikasi (opsional)" : "Alasan hitung ulang"}
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecide(null)}>
              Batal
            </Button>
            <Button
              data-testid="opname-decision-confirm"
              disabled={action.isPending || (decide === "reject" && !decisionNote.trim())}
              onClick={() => action.mutate(decide)}
              className={decide === "approve" ? "bg-green-600 text-white hover:bg-green-700" : ""}
            >
              Konfirmasi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ScannerModal open={scan} onOpenChange={setScan} onDetected={findAndOpen} />
    </div>
  );
}
