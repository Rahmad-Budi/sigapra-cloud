import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardList, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { canWrite, fmtDate, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Material, Opname, OpnameStatus, OpnameSummary } from "@/lib/types";

export const OPNAME_STATUS: Record<OpnameStatus, { label: string; cls: string }> = {
  DRAFT: { label: "Penghitungan", cls: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300" },
  SUBMITTED: { label: "Menunggu Persetujuan", cls: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300" },
  APPROVED: { label: "Disetujui", cls: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-300" },
};

export default function OpnameList() {
  const { t } = useT();
  const nav = useNavigate();
  const { data: me } = useMe();
  const list = useQuery({ queryKey: ["opnames"], queryFn: () => apiGet<OpnameSummary[]>("/opnames") });
  const mats = useQuery({ queryKey: ["materials", {}], queryFn: () => apiGet<Material[]>("/materials") });
  const [title, setTitle] = useState("");
  const [wh, setWh] = useState("ALL");
  const warehouses = [...new Set((mats.data ?? []).map((m) => m.warehouse.trim().toUpperCase()).filter(Boolean))].sort();
  const create = useMutation({
    mutationFn: () => apiPost<Opname>("/opnames", { title, warehouse: wh === "ALL" ? "" : wh }),
    onSuccess: (o) => { toast.success(`Sesi ${o.number} dibuat`); nav(`/opname/${o.id}`); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const rows = list.isError ? [] : list.data ?? [];
  return (
    <div>
      <PageHeader title={t("opname")} subtitle="Hitung fisik per gudang/rak/bin, lihat selisih, lalu Admin menyetujui penyesuaian stok" />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3" data-testid="opname-list">
          {rows.length === 0 && <Card className="p-10 text-center text-muted-foreground">{list.isLoading ? "Memuat…" : "Belum ada sesi stock opname."}</Card>}
          {rows.map((o) => (
            <Link key={o.id} to={`/opname/${o.id}`} data-testid={`opname-row-${o.number}`}>
              <Card className="gap-2 p-4 transition-[border-color,box-shadow] duration-200 hover:border-sky-300 hover:shadow-md">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold">{o.number}</span>
                  <span className={cn("rounded px-2 py-0.5 text-[11px] font-bold", OPNAME_STATUS[o.status].cls)}>{OPNAME_STATUS[o.status].label}</span>
                  {o.discrepancies > 0 && <span className="rounded bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800 dark:bg-red-950 dark:text-red-300">{`${o.discrepancies} selisih`}</span>}
                </div>
                <p className="font-semibold">{o.title} <span className="text-sm font-normal text-muted-foreground">· {o.warehouse || "Semua Gudang"}</span></p>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${(o.counted / Math.max(o.total, 1)) * 100}%` }} /></div>
                <p className="text-xs text-muted-foreground">{o.counted}/{o.total} dihitung · {o.created_by} · {fmtDate(o.created_at)}</p>
              </Card>
            </Link>
          ))}
        </div>
        {canWrite(me?.role) && (
          <Card className="h-fit">
            <CardHeader><CardTitle className="flex items-center gap-2"><ClipboardList className="size-4" /> Sesi Opname Baru</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1"><Label>Judul</Label><Input data-testid="opname-title-input" placeholder="Opname Bulanan November" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="space-y-1"><Label>Cakupan Gudang</Label>
                <SimpleSelect testid="opname-warehouse-select" value={wh} onChange={setWh} options={[{ value: "ALL", label: "Semua Gudang" }, ...warehouses.map((w) => ({ value: w, label: w }))]} />
              </div>
              <p className="text-xs text-muted-foreground">Stok sistem saat ini dicatat sebagai acuan (snapshot). Stok belum berubah sampai Admin menyetujui.</p>
              <Button data-testid="opname-create-button" className="w-full bg-brand text-white hover:bg-sky-700" disabled={!title.trim() || create.isPending} onClick={() => create.mutate()}><Plus /> Mulai Hitung</Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
