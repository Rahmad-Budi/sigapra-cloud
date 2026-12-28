import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarRange, ClipboardList, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiDelete, apiGet, apiPost, errMsg } from "@/lib/api";
import { canWrite, fmtDate, isAdmin, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Material, Opname, OpnameStatus, OpnameSummary } from "@/lib/types";

export const OPNAME_STATUS: Record<OpnameStatus, { label: string; cls: string }> = {
  DRAFT: { label: "Penghitungan", cls: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300" },
  SUBMITTED: { label: "Menunggu Persetujuan", cls: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300" },
  APPROVED: { label: "Disetujui", cls: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-300" },
};

function monthRange(offsetMonths = 0): [string, string] {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const last = new Date(now.getFullYear(), now.getMonth() + offsetMonths + 1, 0);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return [iso(first), iso(last)];
}

export default function OpnameList() {
  const { t } = useT();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const list = useQuery({ queryKey: ["opnames"], queryFn: () => apiGet<OpnameSummary[]>("/opnames") });
  const mats = useQuery({ queryKey: ["materials", {}], queryFn: () => apiGet<Material[]>("/materials") });
  const [defaultFrom, defaultTo] = monthRange(0);
  const [title, setTitle] = useState("");
  const [wh, setWh] = useState("ALL");
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(defaultTo);
  const [deleteTarget, setDeleteTarget] = useState<OpnameSummary | null>(null);
  const warehouses = [...new Set((mats.data ?? []).map((m) => m.warehouse.trim().toUpperCase()).filter(Boolean))].sort();
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const admin = isAdmin(me?.role);

  const create = useMutation({
    mutationFn: () =>
      apiPost<Opname>("/opnames", {
        title,
        warehouse: wh === "ALL" ? "" : wh,
        date_from: dateFrom,
        date_to: dateTo,
      }),
    onSuccess: (o) => {
      qc.invalidateQueries({ queryKey: ["opnames"] });
      toast.success(`Sesi ${o.number} dibuat`);
      nav(`/opname/${o.id}`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const remove = useMutation({
    mutationFn: (opnameId: string) => apiDelete(`/opnames/${opnameId}`),
    onSuccess: (_, opnameId) => {
      qc.invalidateQueries({ queryKey: ["opnames"] });
      qc.removeQueries({ queryKey: ["opname", opnameId] });
      toast.success("Riwayat stock opname dihapus");
      setDeleteTarget(null);
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const applyPreset = (offsetMonths: number, label: string) => {
    const [from, to] = monthRange(offsetMonths);
    setDateFrom(from);
    setDateTo(to);
    if (!title.trim()) setTitle(`Opname ${label}`);
  };

  const rows = list.isError ? [] : list.data ?? [];
  return (
    <div>
      <PageHeader
        title={t("opname")}
        subtitle="Rekonsiliasi stok awal & mutasi per rentang waktu, cek selisih fisik, lalu Admin menyetujui penyesuaian"
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3" data-testid="opname-list">
          {rows.length === 0 && (
            <Card className="p-10 text-center text-muted-foreground">
              {list.isLoading ? "Memuat…" : "Belum ada sesi stock opname."}
            </Card>
          )}
          {rows.map((o) => (
            <Card
              key={o.id}
              data-testid={`opname-row-${o.number}`}
              className="gap-2 p-4 transition-[border-color,box-shadow] duration-200 hover:border-sky-300 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <Link to={`/opname/${o.id}`} className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold">{o.number}</span>
                    <span className={cn("rounded px-2 py-0.5 text-[11px] font-bold", OPNAME_STATUS[o.status].cls)}>
                      {OPNAME_STATUS[o.status].label}
                    </span>
                    {o.discrepancies > 0 && (
                      <span className="rounded bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800 dark:bg-red-950 dark:text-red-300">
                        {`${o.discrepancies} selisih`}
                      </span>
                    )}
                    {(o.date_from || o.date_to) && (
                      <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                        <CalendarRange className="size-3" />
                        {o.date_from || "…"} s/d {o.date_to || "…"}
                      </span>
                    )}
                  </div>
                  <p className="font-semibold">
                    {o.title}{" "}
                    <span className="text-sm font-normal text-muted-foreground">· {o.warehouse || "Semua Gudang"}</span>
                  </p>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-brand transition-[width] duration-300"
                      style={{ width: `${(o.counted / Math.max(o.total, 1)) * 100}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {o.counted}/{o.total} dihitung · {o.created_by} · {fmtDate(o.created_at)}
                  </p>
                </Link>
                {admin && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="shrink-0 text-muted-foreground hover:text-red-600"
                    title="Hapus riwayat opname (Admin Logistik)"
                    data-testid={`opname-delete-${o.number}`}
                    onClick={() => setDeleteTarget(o)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
        {canWrite(me?.role) && (
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="size-4" /> Sesi Opname Baru
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>Judul</Label>
                <Input
                  data-testid="opname-title-input"
                  placeholder="Opname Bulanan Desember"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Cakupan Gudang</Label>
                <SimpleSelect
                  testid="opname-warehouse-select"
                  value={wh}
                  onChange={setWh}
                  options={[
                    { value: "ALL", label: "Semua Gudang" },
                    ...warehouses.map((w) => ({ value: w, label: w })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Rentang Waktu Periode</Label>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => applyPreset(-1, "Bulan Lalu")}
                      className="rounded border px-1.5 py-0.5 text-[10px] hover:bg-muted"
                    >
                      Bulan Lalu
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(0, "Bulan Ini")}
                      className="rounded border px-1.5 py-0.5 text-[10px] hover:bg-muted"
                    >
                      Bulan Ini
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">Dari Tanggal</span>
                    <Input
                      type="date"
                      data-testid="opname-date-from"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">Sampai Tanggal</span>
                    <Input
                      type="date"
                      data-testid="opname-date-to"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
                  </div>
                </div>
                {invalidRange && (
                  <p className="text-xs text-red-600">Tanggal mulai tidak boleh melebihi tanggal akhir.</p>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Sistem otomatis menghitung stok awal, mutasi masuk/keluar, dan saldo teoretis pada rentang terpilih. Stok belum berubah sampai Admin menyetujui.
              </p>
              <Button
                data-testid="opname-create-button"
                className="w-full bg-brand text-white hover:bg-sky-700"
                disabled={!title.trim() || invalidRange || create.isPending}
                onClick={() => create.mutate()}
              >
                <Plus /> Mulai Hitung
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md" data-testid="opname-delete-dialog">
          <DialogHeader>
            <DialogTitle>Hapus Riwayat Stock Opname?</DialogTitle>
            <DialogDescription>
              Sesi <b>{deleteTarget?.number}</b> ({deleteTarget?.title}) akan dihapus permanen dari daftar riwayat.
              Mutasi stok yang sudah disetujui sebelumnya tidak ikut dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              data-testid="opname-delete-confirm"
              onClick={() => deleteTarget && remove.mutate(deleteTarget.id)}
            >
              {remove.isPending ? "Menghapus…" : "Ya, Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
