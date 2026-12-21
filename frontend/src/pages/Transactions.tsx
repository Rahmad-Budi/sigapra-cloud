import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ExportBar from "@/components/ExportBar";
import { LoanDue, PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { canWrite, fmtDate, fmtNum, openWA, txWaMessage, TYPE_LABEL, TYPE_STYLE, useBranding, useMe, useToday } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { useDebounced } from "@/lib/scan";
import { cn } from "@/lib/utils";
import type { Transaction } from "@/lib/types";
import { apiDelete } from "@/lib/api";
import ConfirmDialog from "@/components/ConfirmDialog";
export default function Transactions() {
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

const clearAllTx = useMutation({
  mutationFn: () => apiDelete<{ deleted_count: number }>("/transactions"),
  onSuccess: (res) => {
    setClearConfirmOpen(false);
    qc.invalidateQueries({ queryKey: ["transactions"] });
    qc.invalidateQueries({ queryKey: ["materials"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    toast.success(`${res.deleted_count} riwayat transaksi dibersihkan & stok disesuaikan`);
  },
  onError: (e) => toast.error(errMsg(e)),
});
  const { t } = useT();
  const b = useBranding();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const today = useToday();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [type, setType] = useState("ALL");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 300);
  const params = { start, end, type: type === "ALL" ? "" : type === "LOAN_ACTIVE" ? "LOAN" : type, q: dq };
  const list = useQuery({ queryKey: ["transactions", params], queryFn: () => apiGet<Transaction[]>(`/transactions?${new URLSearchParams(params)}`) });
  const ret = useMutation({
    mutationFn: (id: string) => apiPost<Transaction>(`/transactions/${id}/return`),
    onSuccess: (tx) => { toast.success(`Pengembalian tercatat (${tx.number})`); ["transactions", "materials", "dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const rows = (list.isError ? [] : list.data ?? []).filter((x) => type !== "LOAN_ACTIVE" || x.loan_status === "ACTIVE");
  return (
    <div>
      <PageHeader title={t("history")} subtitle="Seluruh transaksi barang masuk, keluar dan peminjaman" />
      <Card className="mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]">
        <Input data-testid="tx-history-search" placeholder="Cari No. WO, No. transaksi, penerima, stockcode…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Input type="date" data-testid="tx-history-start" value={start} onChange={(e) => setStart(e.target.value)} />
        <Input type="date" data-testid="tx-history-end" value={end} onChange={(e) => setEnd(e.target.value)} />
        <SimpleSelect value={type} onChange={setType} testid="tx-history-type" className="lg:w-44"
          options={[{ value: "ALL", label: "Semua Jenis" }, { value: "IN", label: "Barang Masuk" }, { value: "OUT", label: "Barang Keluar" }, { value: "LOAN", label: "Peminjaman" }, { value: "LOAN_ACTIVE", label: "Pinjaman Aktif" }]} />
      </Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
  <p className="text-sm text-muted-foreground">{rows.length} transaksi</p>
  <div className="flex flex-wrap items-center gap-2">
    <ExportBar module="transactions" params={{ start, end, type: params.type }} />
    <Button
      type="button"
      variant="destructive"
      size="sm"
      disabled={rows.length === 0 || clearAllTx.isPending}
      onClick={() => setClearConfirmOpen(true)}
    >
      Clear Riwayat
    </Button>
  </div>
</div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{rows.length} transaksi</p>
        <ExportBar module="transactions" params={{ start, end, type: params.type }} />
      </div>
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/60"><TableHead>Waktu</TableHead><TableHead>No. Transaksi</TableHead><TableHead>Jenis</TableHead><TableHead>No. WO</TableHead><TableHead>Penerima</TableHead><TableHead>Material</TableHead><TableHead>Petugas</TableHead><TableHead>Aksi</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">{list.isLoading ? "Memuat…" : "Tidak ada transaksi."}</TableCell></TableRow>}
            {rows.map((tx) => (
              <TableRow key={tx.id} data-testid={`tx-row-${tx.number}`}>
                <TableCell className="whitespace-nowrap text-xs">{fmtDate(tx.created_at)}</TableCell>
                <TableCell className="font-mono text-xs font-bold">{tx.number}</TableCell>
                <TableCell>
                  <span className={cn("rounded px-2 py-0.5 text-[11px] font-bold", TYPE_STYLE[tx.type])}>{TYPE_LABEL[tx.type]}</span>
                  {tx.type === "LOAN" && <div className="mt-1"><LoanDue tx={tx} today={today} /></div>}
                </TableCell>
                <TableCell className="font-mono text-xs">{tx.wo_number}{tx.override_reason && <p className="text-[10px] text-red-600">override</p>}</TableCell>
                <TableCell className="text-sm">{tx.recipient}<p className="text-xs text-muted-foreground">{tx.unit_dept}</p></TableCell>
                <TableCell className="max-w-64 text-xs">{tx.items.map((i) => `${i.stockcode} (${fmtNum(i.qty)} ${i.unit})`).join(", ")}</TableCell>
                <TableCell className="text-xs">{tx.officer_name}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Link to={`/transactions/${tx.id}`} data-testid={`tx-detail-${tx.number}`} className="inline-flex size-8 items-center justify-center rounded-md border hover:bg-muted"><Eye className="size-4" /></Link>
                    <Button size="icon-sm" variant="outline" title="Kirim ke WA" data-testid={`tx-wa-${tx.number}`} onClick={() => openWA(txWaMessage(tx, b))}>📲</Button>
                    {tx.type === "LOAN" && tx.loan_status === "ACTIVE" && canWrite(me?.role) && (
                      <Button size="icon-sm" variant="outline" title="Kembalikan" data-testid={`tx-return-${tx.number}`} onClick={() => window.confirm("Catat pengembalian semua item pinjaman ini?") && ret.mutate(tx.id)}><Undo2 /></Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    <ConfirmDialog
  open={clearConfirmOpen}
  title="Hapus Semua Riwayat Transaksi?"
  description={
    <span>
      Peringatan: Seluruh <strong>riwayat transaksi</strong> dan catatan kartu stok terkait akan dihapus permanen, serta stok material akan dikembalikan ke posisi sebelum transaksi. Lanjutkan?
    </span>
  }
  confirmText="Ya, Hapus Semua"
  cancelText="Batal"
  loading={clearAllTx.isPending}
  onConfirm={() => clearAllTx.mutate()}
  onOpenChange={(next) => {
    if (!clearAllTx.isPending) setClearConfirmOpen(next);
  }}
/>
    </div>
  );
}
