import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Camera, CheckCircle2, ClipboardCheck, ImagePlus, Lock, Minus, Plus, ScanLine, Search, ShieldAlert, Trash2, Unlock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ScannerModal from "@/components/ScannerModal";
import { CodeBadge, LocationTag, PageHeader, SimpleSelect, StatusBadge, Thumb } from "@/components/MaterialBits";
import { apiGet, apiPost, apiUpload, errMsg } from "@/lib/api";
import { addDays, fileUrl, fmtDate, fmtNum, isAdmin, useToday, openWA, SUBTYPES, txWaMessage, TYPE_LABEL, useBranding, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { useDebounced } from "@/lib/scan";
import { cn } from "@/lib/utils";
import type { FileOut, Material, StockStatus, Transaction, TxType, WoCheck } from "@/lib/types";

interface Line { m: Material; qty: number }
const statusOf = (stock: number, min: number): StockStatus => (stock <= 0 || (min > 0 && stock <= min * 0.5) ? "CRITICAL" : stock <= min ? "LOW" : "SAFE");

export default function TransactionNew() {
  const { t } = useT();
  const b = useBranding();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [sp] = useSearchParams();
  const [type, setType] = useState<TxType>(() => (["IN", "OUT", "LOAN"].includes(sp.get("type") ?? "") ? (sp.get("type") as TxType) : "OUT"));
  const [subtype, setSubtype] = useState(SUBTYPES[type][0]);
  const [wo, setWo] = useState("");
  const [recipient, setRecipient] = useState("");
  const [unitDept, setUnitDept] = useState("");
  const [purpose, setPurpose] = useState("");
  const [notes, setNotes] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [photos, setPhotos] = useState<FileOut[]>([]);
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState("");
  const today = useToday();
  const [due, setDue] = useState("");
  const dueVal = due || (today ? addDays(today, 7) : "");
  const [review, setReview] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [done, setDone] = useState<Transaction | null>(null);
  const [pickQ, setPickQ] = useState("");
  const [scan, setScan] = useState(false);
  const dpick = useDebounced(pickQ.trim(), 250);
  const dwo = useDebounced(wo.trim(), 400);

  const picks = useQuery({ queryKey: ["pick", dpick], enabled: dpick.length >= 2, queryFn: () => apiGet<Material[]>(`/materials?q=${encodeURIComponent(dpick)}`) });
  const woCheck = useQuery({ queryKey: ["wo", dwo], enabled: type !== "IN" && dwo.length >= 2, queryFn: () => apiGet<WoCheck>(`/transactions/check-wo?wo=${encodeURIComponent(dwo)}`) });
  const pre = sp.get("material");
  const preMat = useQuery({ queryKey: ["material", pre], enabled: !!pre, queryFn: () => apiGet<Material>(`/materials/${pre}`) });
  const added = useRef(false);
  useEffect(() => {
    if (preMat.data && !added.current) {
      added.current = true;
      setCart([{ m: preMat.data, qty: 1 }]);
    }
  }, [preMat.data]);

  const add = (m: Material) => {
    setCart((c) => (c.some((l) => l.m.id === m.id) ? c.map((l) => (l.m.id === m.id ? { ...l, qty: l.qty + 1 } : l)) : [...c, { m, qty: 1 }]));
    setPickQ("");
    toast.success(`${m.stockcode} ditambahkan ke keranjang`);
  };
  const addByCode = async (code: string) => {
    setScan(false);
    try { add(await apiGet<Material>(`/materials/lookup/${encodeURIComponent(code)}`)); } catch (e) { toast.error(errMsg(e)); }
  };
  const setQty = (id: string, qty: number) => setCart((c) => c.map((l) => (l.m.id === id ? { ...l, qty: Math.max(0, qty) } : l)));
  const changeType = (v: TxType) => { setType(v); setSubtype(SUBTYPES[v][0]); setOverride(false); };
  const upload = async (files: FileList) => {
    for (const f of Array.from(files)) {
      const fd = new FormData();
      fd.append("file", f);
      try { const r = await apiUpload<FileOut>("/files?kind=evidence", fd); setPhotos((p) => [...p, r]); } catch (e) { toast.error(errMsg(e)); }
    }
  };

  const admin = isAdmin(me?.role);
  const dup = type !== "IN" && !!woCheck.data?.exists && dwo === wo.trim();
  const dupBlocked = dup && !(admin && override && reason.trim().length >= 5);
  const after = (l: Line) => (type === "IN" ? l.m.stock + l.qty : l.m.stock - l.qty);
  const overStock = cart.some((l) => type !== "IN" && l.qty > l.m.stock);
  const valid = wo.trim() && recipient.trim() && (type !== "LOAN" || !!dueVal) && cart.length > 0 && cart.every((l) => l.qty > 0) && !overStock && !dupBlocked;

  const submit = useMutation({
    mutationFn: () => apiPost<Transaction>("/transactions", {
      type, subtype, wo_number: wo.trim(), recipient, unit_dept: unitDept, purpose, notes,
      items: cart.map((l) => ({ material_id: l.m.id, qty: l.qty })), photo_ids: photos.map((p) => p.id), override_reason: dup ? reason : "", due_date: type === "LOAN" ? dueVal : "",
    }),
    onSuccess: (tx) => {
      setReview(false);
      setDone(tx);
      ["materials", "dashboard", "transactions", "wo", "pick"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success(`Transaksi ${tx.number} tersimpan`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const resetAll = () => { setDone(null); setCart([]); setPhotos([]); setWo(""); setRecipient(""); setPurpose(""); setNotes(""); setReason(""); setOverride(false); setConfirmed(false); setDue(""); };

  if (done)
    return (
      <div className="mx-auto max-w-2xl animate-rise" data-testid="transaction-success">
        <Card className="border-green-300 text-center">
          <CardContent className="space-y-4 py-8">
            <CheckCircle2 className="mx-auto size-14 text-green-600" />
            <h2 className="text-2xl font-bold">Transaksi Berhasil Disimpan</h2>
            <p className="font-mono text-lg font-bold" data-testid="transaction-success-number">{done.number}</p>
            <p className="text-sm text-muted-foreground">{TYPE_LABEL[done.type]} · WO {done.wo_number} · {done.items.length} item · {fmtDate(done.created_at)}</p>
            <Button data-testid="send-wa-report-button" onClick={() => openWA(txWaMessage(done, b))} className="h-14 w-full bg-[#25D366] text-lg font-bold text-white hover:bg-[#1fb457] active:scale-[0.98]">
              📲 {t("wa_report")}
            </Button>
            <div className="flex gap-2">
              <Link to={`/transactions/${done.id}`} className="flex-1"><Button variant="outline" className="w-full" data-testid="view-transaction-detail">Lihat Detail</Button></Link>
              <Button className="flex-1" data-testid="new-transaction-button" onClick={resetAll}>Transaksi Baru</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );

  return (
    <div>
      <PageHeader title={t("new_tx")} subtitle="Form multi-item dengan proteksi duplikat No. WO & verifikasi sebelum simpan" />
      <div className="mb-4 grid grid-cols-3 gap-2" data-testid="tx-type-switch">
        {(["IN", "OUT", "LOAN"] as TxType[]).map((k) => (
          <button key={k} data-testid={`tx-type-${k}`} onClick={() => changeType(k)}
            className={cn("rounded-lg border-2 p-3 text-left transition-[border-color,background-color] duration-150",
              type === k ? (k === "IN" ? "border-brand bg-sky-50 dark:bg-sky-950" : k === "OUT" ? "border-signal bg-amber-50 dark:bg-amber-950" : "border-violet-500 bg-violet-50 dark:bg-violet-950") : "border-border bg-card")}>
            <p className="font-heading font-bold">{k === "IN" ? t("in") : k === "OUT" ? t("out") : t("loan")}</p>
            <p className="hidden text-xs text-muted-foreground sm:block">{SUBTYPES[k].map((x, i) => <span key={x}>{i > 0 && " · "}<span>{x}</span></span>)}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <Card>
          <CardHeader><CardTitle>Informasi Transaksi</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1"><Label>Sub-jenis</Label><SimpleSelect testid="tx-subtype-select" value={subtype} onChange={setSubtype} options={SUBTYPES[type].map((s) => ({ value: s, label: s }))} /></div>
            <div className="space-y-1">
              <Label>No. WO / Referensi *</Label>
              <Input data-testid="tx-wo-input" className={cn("font-mono uppercase", dup && "border-red-500 ring-2 ring-red-200")} value={wo} onChange={(e) => setWo(e.target.value.toUpperCase())} placeholder={type === "IN" ? "PO-2026-xxxx / TRF/..." : "WO-xxxxxxx"} />
              {woCheck.isFetching && <p className="text-xs text-muted-foreground">Memeriksa No. WO…</p>}
              {type !== "IN" && dwo.length >= 2 && woCheck.data && !woCheck.data.exists && dwo === wo.trim() && <p className="text-xs text-green-600" data-testid="wo-unique-ok">✓ No. WO belum pernah digunakan</p>}
            </div>
            {dup && woCheck.data && (
              <div className="rounded-lg border-2 border-red-500 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-200 animate-rise" data-testid="wo-duplicate-alert">
                <p className="flex items-center gap-2 font-bold"><ShieldAlert className="size-4" /> No. WO {wo} SUDAH DIGUNAKAN</p>
                {woCheck.data.matches.slice(0, 3).map((m) => (
                  <div key={m.id} className="mt-2 rounded border border-red-200 bg-white/70 p-2 text-xs dark:bg-red-900/30">
                    <p><b>{m.number}</b> · {fmtDate(m.created_at)} · Petugas: <b>{m.officer_name}</b></p>
                    <p>{m.items.map((i) => `${i.stockcode} ${i.name} (${fmtNum(i.qty)} ${i.unit})`).join("; ")}</p>
                  </div>
                ))}
                {admin ? (
                  <div className="mt-3 space-y-2">
                    <label className="flex items-center gap-2 font-semibold"><Checkbox data-testid="wo-override-checkbox" checked={override} onCheckedChange={(c) => setOverride(Boolean(c))} />
                      {override ? <Unlock className="size-4" /> : <Lock className="size-4" />} Buka override (Admin Logistik)</label>
                    {override && <Textarea data-testid="wo-override-reason" placeholder="Alasan wajib (mis. item susulan untuk WO yang sama)…" value={reason} onChange={(e) => setReason(e.target.value)} />}
                  </div>
                ) : <p className="mt-2 flex items-center gap-1 text-xs font-semibold"><Lock className="size-3" /> Penyimpanan diblokir. Hubungi Admin Logistik untuk override.</p>}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>{type === "IN" ? "Pengirim / Vendor *" : "Penerima / Peminjam *"}</Label><Input data-testid="tx-recipient-input" value={recipient} onChange={(e) => setRecipient(e.target.value)} /></div>
              <div className="space-y-1"><Label>Unit / Bagian</Label><Input data-testid="tx-unit-input" value={unitDept} onChange={(e) => setUnitDept(e.target.value)} /></div>
            </div>
            {type === "LOAN" && (
              <div className="space-y-1 rounded-lg border border-violet-300 bg-violet-50 p-3 dark:bg-violet-950">
                <Label>Batas Waktu Pengembalian *</Label>
                <Input type="date" data-testid="tx-due-date-input" min={today} value={dueVal} onChange={(e) => setDue(e.target.value)} />
                <p className="text-xs text-muted-foreground">Default 7 hari dari hari ini. Peminjaman melewati tanggal ini ditandai Terlambat di dashboard.</p>
              </div>
            )}
            <div className="space-y-1"><Label>Keperluan</Label><Input data-testid="tx-purpose-input" value={purpose} onChange={(e) => setPurpose(e.target.value)} /></div>
            <div className="space-y-1"><Label>Catatan</Label><Textarea data-testid="tx-notes-input" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></div>
            <div className="space-y-2">
              <Label>Foto Bukti (barang fisik / BSTB bertanda tangan)</Label>
              <div className="flex gap-2">
                <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed p-3 text-sm hover:bg-muted">
                  <Camera className="size-4" /> Kamera
                  <input type="file" accept="image/*" capture="environment" className="hidden" data-testid="tx-photo-camera" onChange={(e) => e.target.files && upload(e.target.files)} />
                </label>
                <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed p-3 text-sm hover:bg-muted">
                  <ImagePlus className="size-4" /> Unggah File
                  <input type="file" accept="image/*" multiple className="hidden" data-testid="tx-photo-upload" onChange={(e) => e.target.files && upload(e.target.files)} />
                </label>
              </div>
              {photos.length > 0 && (
                <div className="flex flex-wrap gap-2" data-testid="tx-photo-list">
                  {photos.map((p) => (
                    <div key={p.id} className="relative">
                      <img src={fileUrl(p.id)} alt={p.filename} className="size-16 rounded border object-cover" />
                      <button onClick={() => setPhotos((x) => x.filter((y) => y.id !== p.id))} className="absolute -right-1.5 -top-1.5 rounded-full bg-red-600 p-0.5 text-white"><X className="size-3" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><CardTitle>Keranjang Material ({cart.length})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input data-testid="tx-material-search" className="pl-9" placeholder="Cari / ketik stockcode + Enter" value={pickQ} onChange={(e) => setPickQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && pickQ.trim() && addByCode(pickQ.trim())} />
                {dpick.length >= 2 && pickQ && (picks.data?.length ?? 0) > 0 && (
                  <div className="absolute inset-x-0 top-11 z-20 max-h-72 overflow-y-auto rounded-lg border bg-popover p-1 shadow-xl">
                    {picks.data?.slice(0, 8).map((m) => (
                      <button key={m.id} data-testid={`tx-pick-${m.stockcode}`} onClick={() => add(m)} className="flex w-full items-center gap-2 rounded p-2 text-left text-sm hover:bg-muted">
                        <CodeBadge code={m.stockcode} /><span className="flex-1 truncate">{m.name}</span><span className="font-mono text-xs">{fmtNum(m.stock)} {m.unit}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <Button variant="outline" data-testid="tx-scan-button" onClick={() => setScan(true)}><ScanLine /> Scan</Button>
            </div>
            {cart.length === 0 && <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Belum ada material. Cari atau scan barcode untuk menambahkan.</div>}
            {cart.map((l) => {
              const a = after(l);
              const over = type !== "IN" && l.qty > l.m.stock;
              return (
                <div key={l.m.id} data-testid={`cart-line-${l.m.stockcode}`} className={cn("flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center", over && "border-red-400 bg-red-50 dark:bg-red-950")}>
                  <div className="flex min-w-0 flex-1 gap-3">
                    <Thumb m={l.m} className="size-12" />
                    <div className="min-w-0 space-y-1">
                      <CodeBadge code={l.m.stockcode} />
                      <p className="truncate text-sm font-semibold">{l.m.name}</p>
                      <LocationTag loc={l.m.location} />
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="icon-sm" variant="outline" onClick={() => setQty(l.m.id, l.qty - 1)}><Minus /></Button>
                    <Input type="number" data-testid={`cart-qty-${l.m.stockcode}`} className="w-20 text-center font-mono" value={l.qty} onChange={(e) => setQty(l.m.id, Number(e.target.value))} />
                    <Button size="icon-sm" variant="outline" onClick={() => setQty(l.m.id, l.qty + 1)}><Plus /></Button>
                    <span className="w-10 text-xs text-muted-foreground">{l.m.unit}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-sm">
                    <span>{fmtNum(l.m.stock)}</span><ArrowRight className="size-3" /><b className={cn(over && "text-red-600")}>{fmtNum(a)}</b>
                    <Button size="icon-sm" variant="ghost" className="text-red-600" data-testid={`cart-remove-${l.m.stockcode}`} onClick={() => setCart((c) => c.filter((x) => x.m.id !== l.m.id))}><Trash2 /></Button>
                  </div>
                </div>
              );
            })}
            {overStock && <p className="text-sm font-semibold text-red-600">Jumlah melebihi stok tersedia.</p>}
            <Button data-testid="btn-submit-transaction" disabled={!valid} onClick={() => { setConfirmed(false); setReview(true); }}
              className="h-12 w-full bg-navy text-base text-white hover:bg-[#17375F] active:scale-[0.98] dark:bg-brand">
              <ClipboardCheck /> {t("save_tx")}
            </Button>
            {!valid && <p className="text-center text-xs text-muted-foreground">Lengkapi No. WO, penerima, dan minimal 1 material{dupBlocked ? " — No. WO duplikat diblokir" : ""}.</p>}
          </CardContent>
        </Card>
      </div>

      <Dialog open={review} onOpenChange={setReview}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="review-modal">
          <DialogHeader>
            <DialogTitle>Review & Konfirmasi Transaksi</DialogTitle>
            <DialogDescription>Periksa kembali sebelum data disimpan permanen.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/60 p-3 text-sm">
            <p>Jenis: <b>{TYPE_LABEL[type]} ({subtype})</b></p><p>No. WO: <b className="font-mono">{wo}</b></p>
            <p>Penerima/Unit: <b>{recipient}{unitDept && ` / ${unitDept}`}</b></p><p>Foto bukti: <b>{photos.length}</b></p>
            {type === "LOAN" && <p className="col-span-2">Batas pengembalian: <b>{fmtDate(dueVal, false)}</b></p>}
            {dup && <p className="col-span-2 text-red-600">Override WO duplikat — alasan: {reason}</p>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-muted-foreground"><th className="py-2">Material</th><th className="text-right">Qty</th><th className="text-center">Stok Sebelum → Sesudah</th></tr></thead>
              <tbody>
                {cart.map((l) => (
                  <tr key={l.m.id} className="border-b">
                    <td className="py-2"><CodeBadge code={l.m.stockcode} /><p className="mt-1">{l.m.name}</p></td>
                    <td className="text-right font-mono font-bold">{type === "IN" ? "+" : "−"}{fmtNum(l.qty)} {l.m.unit}</td>
                    <td><div className="flex items-center justify-center gap-2 font-mono"><StatusBadge status={l.m.status} /> {fmtNum(l.m.stock)} <ArrowRight className="size-3" /> <b>{fmtNum(after(l))}</b> <StatusBadge status={statusOf(after(l), l.m.min_stock)} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950">
            <Checkbox data-testid="review-confirm-checkbox" checked={confirmed} onCheckedChange={(c) => setConfirmed(Boolean(c))} className="mt-0.5" />
            Saya telah memverifikasi jumlah fisik material, No. WO, dan penerima sudah sesuai.
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReview(false)}>Kembali</Button>
            <Button data-testid="review-commit-button" disabled={!confirmed || submit.isPending} onClick={() => submit.mutate()} className="bg-green-600 text-white hover:bg-green-700">
              {submit.isPending ? "Menyimpan…" : "Konfirmasi & Simpan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ScannerModal open={scan} onOpenChange={setScan} onDetected={addByCode} />
    </div>
  );
}
