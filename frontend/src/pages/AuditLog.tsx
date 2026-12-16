import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Lock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ExportBar from "@/components/ExportBar";
import { PageHeader, SimpleSelect } from "@/components/MaterialBits";
import { apiGet } from "@/lib/api";
import { fmtDate } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { useDebounced } from "@/lib/scan";
import type { AuditLog } from "@/lib/types";

const ACTIONS = ["LOGIN", "TRANSACTION", "WO_OVERRIDE", "CREATE_MATERIAL", "UPDATE_MATERIAL", "DELETE_MATERIAL", "BULK_IMPORT", "EXPORT_REPORT", "PRINT_LABEL",
  "CREATE_USER", "UPDATE_USER", "UPDATE_PROFILE", "CHANGE_PASSWORD", "UPDATE_SETTINGS", "UPLOAD_TEMPLATE", "DELETE_TEMPLATE", "CLOUD_BACKUP"];

export default function AuditLogPage() {
  const { t } = useT();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [action, setAction] = useState("ALL");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(q, 300);
  const params = { start, end, action: action === "ALL" ? "" : action, q: dq };
  const list = useQuery({ queryKey: ["audit", params], queryFn: () => apiGet<AuditLog[]>(`/audit-logs?${new URLSearchParams(params)}`) });
  const rows = list.isError ? [] : list.data ?? [];
  return (
    <div>
      <PageHeader title={t("audit")} subtitle="Audit trail permanen — tidak dapat diubah atau dihapus oleh peran apa pun">
        <span className="inline-flex items-center gap-1 rounded-full border border-signal/50 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300"><Lock className="size-3" /> Read-only</span>
      </PageHeader>
      <Card className="mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]">
        <Input data-testid="audit-search" placeholder="Cari pengguna atau detail…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Input type="date" data-testid="audit-start" value={start} onChange={(e) => setStart(e.target.value)} />
        <Input type="date" data-testid="audit-end" value={end} onChange={(e) => setEnd(e.target.value)} />
        <SimpleSelect value={action} onChange={setAction} testid="audit-action-filter" className="lg:w-52" options={[{ value: "ALL", label: "Semua Aksi" }, ...ACTIONS.map((a) => ({ value: a, label: a }))]} />
      </Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{rows.length} entri log</p>
        <ExportBar module="logs" params={{ start, end, action: params.action }} />
      </div>
      <Card className="p-0" data-testid="audit-table">
        <Table>
          <TableHeader><TableRow className="bg-muted/60"><TableHead>Waktu</TableHead><TableHead>Pengguna</TableHead><TableHead>Aksi</TableHead><TableHead>Detail</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {rows.map((r) => (
              <Fragment key={r.id}>
                <TableRow data-testid={`audit-row-${r.id}`}>
                  <TableCell className="whitespace-nowrap text-xs">{fmtDate(r.created_at)}</TableCell>
                  <TableCell className="text-sm">{r.user_name}<p className="text-[11px] text-muted-foreground">{r.role}</p></TableCell>
                  <TableCell><span className="rounded bg-navy px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-sky-900">{r.action}</span></TableCell>
                  <TableCell className="max-w-md text-xs whitespace-normal">{r.detail}</TableCell>
                  <TableCell>{(r.before != null || r.after != null) && (
                    <button data-testid={`audit-expand-${r.id}`} onClick={() => setOpen(open === r.id ? null : r.id)} className="rounded p-1 hover:bg-muted"><ChevronDown className="size-4" /></button>
                  )}</TableCell>
                </TableRow>
                {open === r.id && (
                  <TableRow className="bg-muted/40">
                    <TableCell colSpan={5}>
                      <div className="grid gap-2 md:grid-cols-2">
                        <div><p className="mb-1 text-xs font-bold text-red-600">SEBELUM</p><pre className="max-h-60 overflow-auto rounded bg-card p-2 text-[11px]">{JSON.stringify(r.before, null, 2) ?? "-"}</pre></div>
                        <div><p className="mb-1 text-xs font-bold text-green-600">SESUDAH</p><pre className="max-h-60 overflow-auto rounded bg-card p-2 text-[11px]">{JSON.stringify(r.after, null, 2) ?? "-"}</pre></div>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
