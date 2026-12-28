import { Fragment, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Lock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ExportBar from "@/components/ExportBar";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiGet } from "@/lib/api";
import { fmtDate, isAdmin, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { useDebounced } from "@/lib/scan";
import type { AuditLog } from "@/lib/types";

const ACTIONS = [
  "LOGIN", "TRANSACTION", "WO_OVERRIDE", "CREATE_MATERIAL", "UPDATE_MATERIAL", "DELETE_MATERIAL",
  "BULK_IMPORT", "EXPORT_REPORT", "PRINT_LABEL", "CREATE_USER", "UPDATE_USER", "UPDATE_PROFILE",
  "UPDATE_PROFILE_PHOTO", "CHANGE_PASSWORD", "UPDATE_SETTINGS", "UPLOAD_TEMPLATE", "DELETE_TEMPLATE",
  "CLOUD_BACKUP", "CLEAR_AUDIT_LOGS",
];

export default function AuditLogPage() {
  const { t } = useT();
  const qc = useQueryClient();
  const me = useMe();
  const canClearAudit = isAdmin(me.data?.role);

  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [action, setAction] = useState("ALL");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const [clearOpen, setClearOpen] = useState(false);
  const [clearAllMode, setClearAllMode] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const dq = useDebounced(q, 300);
  const params = { start, end, action: action === "ALL" ? "" : action, q: dq };
  const list = useQuery({
    queryKey: ["audit", params],
    queryFn: () => apiGet<AuditLog[]>(`/audit-logs?${new URLSearchParams(params)}`),
  });
  const rows = list.isError ? [] : list.data ?? [];

  async function handleDeleteLogs() {
    if (!canClearAudit) return;
    const hasFilter = Boolean(start || end || (action !== "ALL" && action) || q.trim());
    if (!clearAllMode && !hasFilter) {
      toast.error("Pilih filter tanggal/aksi/kata kunci atau aktifkan bersihkan semua log");
      return;
    }
    if (clearAllMode && confirmText.trim() !== "CLEAR") {
      toast.error('Ketik "CLEAR" untuk mengonfirmasi penghapusan semua log');
      return;
    }

    setDeleting(true);
    try {
      const base = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
      const qs = new URLSearchParams();
      if (clearAllMode) {
        qs.set("clear_all", "true");
      } else {
        if (start) qs.set("start", start);
        if (end) qs.set("end", end);
        if (action !== "ALL" && action) qs.set("action", action);
        if (q.trim()) qs.set("q", q.trim());
      }

      const res = await fetch(`${base}/audit-logs?${qs.toString()}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.detail || data?.message || `Gagal menghapus log (${res.status})`);
      }

      toast.success(data?.message || "Log aktivitas berhasil dihapus");
      setClearOpen(false);
      setConfirmText("");
      setClearAllMode(false);
      await qc.invalidateQueries({ queryKey: ["audit"] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus log aktivitas";
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title={t("audit")}
        subtitle={
          canClearAudit
            ? "Audit trail ULPLTD Sei Raya — penghapusan log hanya tersedia untuk Admin Logistik"
            : "Audit trail permanen — tidak dapat diubah atau dihapus oleh peran apa pun"
        }
      >
        {canClearAudit ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            data-testid="audit-clear-button"
            onClick={() => {
              setClearAllMode(false);
              setConfirmText("");
              setClearOpen(true);
            }}
          >
            <Trash2 className="size-4" /> Hapus Log
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-signal/50 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            <Lock className="size-3" /> Read-only
          </span>
        )}
      </PageHeader>

      <Card className="mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]">
        <Input data-testid="audit-search" placeholder="Cari pengguna atau detail…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Input type="date" data-testid="audit-start" value={start} onChange={(e) => setStart(e.target.value)} />
        <Input type="date" data-testid="audit-end" value={end} onChange={(e) => setEnd(e.target.value)} />
        <SimpleSelect
          value={action}
          onChange={setAction}
          testid="audit-action-filter"
          className="lg:w-52"
          options={[{ value: "ALL", label: "Semua Aksi" }, ...ACTIONS.map((a) => ({ value: a, label: a }))]}
        />
      </Card>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{rows.length} entri log</p>
        <ExportBar module="logs" params={{ start, end, action: params.action }} />
      </div>

      <Card className="p-0" data-testid="audit-table">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/60">
              <TableHead>Waktu</TableHead>
              <TableHead>Pengguna</TableHead>
              <TableHead>Aksi</TableHead>
              <TableHead>Detail</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <Fragment key={r.id}>
                <TableRow data-testid={`audit-row-${r.id}`}>
                  <TableCell className="whitespace-nowrap text-xs">{fmtDate(r.created_at)}</TableCell>
                  <TableCell className="text-sm">
                    {r.user_name}
                    <p className="text-[11px] text-muted-foreground">{r.role}</p>
                  </TableCell>
                  <TableCell>
                    <span className="rounded bg-navy px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-sky-900">
                      {r.action}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal text-xs">{r.detail}</TableCell>
                  <TableCell>
                    {(r.before != null || r.after != null) && (
                      <button
                        data-testid={`audit-expand-${r.id}`}
                        onClick={() => setOpen(open === r.id ? null : r.id)}
                        className="rounded p-1 hover:bg-muted"
                      >
                        <ChevronDown className="size-4" />
                      </button>
                    )}
                  </TableCell>
                </TableRow>
                {open === r.id && (
                  <TableRow className="bg-muted/40">
                    <TableCell colSpan={5}>
                      <div className="grid gap-2 md:grid-cols-2">
                        <div>
                          <p className="mb-1 text-xs font-bold text-red-600">SEBELUM</p>
                          <pre className="max-h-60 overflow-auto rounded bg-card p-2 text-[11px]">
                            {JSON.stringify(r.before, null, 2) ?? "-"}
                          </pre>
                        </div>
                        <div>
                          <p className="mb-1 text-xs font-bold text-green-600">SESUDAH</p>
                          <pre className="max-h-60 overflow-auto rounded bg-card p-2 text-[11px]">
                            {JSON.stringify(r.after, null, 2) ?? "-"}
                          </pre>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </Card>

      {clearOpen && canClearAudit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-card p-5 shadow-xl">
            <h3 className="text-base font-semibold">Hapus Log Aktivitas</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Aksi ini khusus Admin Logistik dan akan mencatat event <code>CLEAR_AUDIT_LOGS</code>.
            </p>
            <div className="mt-4 space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={!clearAllMode}
                  onChange={() => {
                    setClearAllMode(false);
                    setConfirmText("");
                  }}
                />
                <span>Hapus sesuai filter aktif (tanggal / aksi / pencarian)</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={clearAllMode} onChange={() => setClearAllMode(true)} />
                <span>Bersihkan semua log (Reset Go-Live)</span>
              </label>
            </div>
            {clearAllMode && (
              <div className="mt-3">
                <label className="block text-xs text-muted-foreground">
                  Ketik <strong>CLEAR</strong> untuk konfirmasi:
                </label>
                <Input
                  className="mt-1"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="CLEAR"
                />
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setClearOpen(false)} disabled={deleting}>
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleDeleteLogs}
                disabled={deleting || (clearAllMode && confirmText.trim() !== "CLEAR")}
              >
                {deleting ? "Menghapus..." : "Konfirmasi Hapus"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
