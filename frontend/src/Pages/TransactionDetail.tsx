import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CodeBadge, LoanDue, PageHeader } from "@/components/MaterialBits";
import { apiGet } from "@/lib/api";
import { fileUrl, fmtDate, fmtNum, openWA, txWaMessage, TYPE_LABEL, TYPE_STYLE, useBranding, useToday } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Transaction } from "@/lib/types";

export default function TransactionDetail() {
  const { id } = useParams();
  const { t } = useT();
  const b = useBranding();
  const today = useToday();
  const [zoom, setZoom] = useState<string | null>(null);
  const { data: tx, isError, isLoading } = useQuery({ queryKey: ["transaction", id], queryFn: () => apiGet<Transaction>(`/transactions/${id}`) });
  return (
    <div>
      <Link to="/transactions" className="mb-3 inline-flex items-center gap-1 text-sm text-brand hover:underline"><ArrowLeft className="size-4" /> {t("history")}</Link>
      <PageHeader title="Rekaman Digital Transaksi" subtitle={tx ? `${tx.number} · ${fmtDate(tx.created_at)}` : isError ? "Transaksi tidak dapat dimuat" : "Memuat…"}>
        {tx && <Button data-testid="detail-wa-button" onClick={() => openWA(txWaMessage(tx, b))} className="bg-[#25D366] font-bold text-white hover:bg-[#1fb457]">📲 {t("wa_report")}</Button>}
      </PageHeader>
      {isLoading && <p className="text-sm text-muted-foreground">Memuat…</p>}
      {tx && !isError && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader><CardTitle>Informasi</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm" data-testid="tx-detail-info">
              <p><span className={cn("rounded px-2 py-0.5 text-xs font-bold", TYPE_STYLE[tx.type])}>{TYPE_LABEL[tx.type]}</span> <span className="text-muted-foreground">{tx.subtype}</span></p>
              <p>No. WO/Ref: <b className="font-mono" data-testid="tx-detail-wo">{tx.wo_number}</b></p>
              <p>Penerima/Unit: <b>{tx.recipient}{tx.unit_dept && ` / ${tx.unit_dept}`}</b></p>
              {tx.purpose && <p>Keperluan: {tx.purpose}</p>}
              {tx.notes && <p>Catatan: {tx.notes}</p>}
              <p>Petugas: <b>{tx.officer_name}</b> <span className="text-muted-foreground">({tx.officer_role})</span></p>
              {tx.type === "LOAN" && <p>Status pinjaman: <b>{tx.loan_status === "ACTIVE" ? "Masih dipinjam" : "Sudah dikembalikan"}</b></p>}
              {tx.type === "LOAN" && <p className="flex flex-wrap items-center gap-2">Batas pengembalian: <LoanDue tx={tx} today={today} /></p>}
              {tx.returned_at && <p>Dikembalikan pada: <b>{fmtDate(tx.returned_at)}</b></p>}
              {tx.override_reason && <p className="rounded border border-red-300 bg-red-50 p-2 text-red-800 dark:bg-red-950 dark:text-red-200">Override WO duplikat: {tx.override_reason}</p>}
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Daftar Material ({tx.items.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {tx.items.map((i) => (
                <div key={i.material_id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                  <CodeBadge code={i.stockcode} />
                  <Link to={`/bincard/${i.material_id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{i.name}</Link>
                  <b className="font-mono">{tx.type === "IN" ? "+" : "−"}{fmtNum(i.qty)} {i.unit}</b>
                  <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">{fmtNum(i.stock_before)} <ArrowRight className="size-3" /> {fmtNum(i.stock_after)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card className="lg:col-span-3">
            <CardHeader><CardTitle>Foto Bukti ({tx.photo_ids.length})</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-3" data-testid="tx-detail-photos">
              {tx.photo_ids.length === 0 && <p className="text-sm text-muted-foreground">Tidak ada lampiran foto.</p>}
              {tx.photo_ids.map((p) => (
                <button key={p} onClick={() => setZoom(p)} className="overflow-hidden rounded-lg border transition-transform hover:scale-[1.02]">
                  <img src={fileUrl(p)} alt="bukti" className="size-36 object-cover" />
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
      <Dialog open={!!zoom} onOpenChange={(o) => !o && setZoom(null)}>
        <DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Foto Bukti</DialogTitle></DialogHeader>{zoom && <img src={fileUrl(zoom)} alt="bukti" className="max-h-[75vh] w-full object-contain" />}</DialogContent>
      </Dialog>
    </div>
  );
}
