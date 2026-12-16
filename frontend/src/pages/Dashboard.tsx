import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Boxes, CalendarClock, Handshake } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CodeBadge, LoanDue, PageHeader, StatusBadge } from "@/components/MaterialBits";
import { apiGet } from "@/lib/api";
import { fmtDate, fmtNum, TYPE_LABEL, TYPE_STYLE, useBranding, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { useScan } from "@/lib/scan";
import { cn } from "@/lib/utils";
import type { Dashboard as D } from "@/lib/types";

export default function Dashboard() {
  const { t } = useT();
  const b = useBranding();
  const { data: me } = useMe();
  const { showMaterial } = useScan();
  const { data, isError } = useQuery({ queryKey: ["dashboard"], queryFn: () => apiGet<D>("/dashboard") });
  const d = isError ? undefined : data;
  const kpis = [
    { key: "kpi_sku" as const, v: d?.total_skus, icon: Boxes, accent: "border-l-brand", sub: "item aktif di master" },
    { key: "kpi_alert" as const, v: d ? d.critical_count + d.low_count : undefined, icon: AlertTriangle, accent: "border-l-red-500",
      sub: d ? `${d.critical_count} kritis · ${d.low_count} menipis` : "" },
    { key: "kpi_today" as const, v: d?.today_tx, icon: CalendarClock, accent: "border-l-signal", sub: "masuk, keluar & pinjam" },
    { key: "kpi_loan" as const, v: d?.active_loans, icon: Handshake, accent: d?.overdue_loans ? "border-l-red-600" : "border-l-violet-500", sub: d?.overdue_loans ? `${d.overdue_loans} terlambat dikembalikan` : "belum dikembalikan" },
  ];
  return (
    <div>
      <PageHeader title={t("dashboard")} subtitle={`Selamat bekerja, ${me?.full_name ?? ""} — ${b.unit_name}`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
        {kpis.map((k, i) => (
          <Card key={k.key} className={cn("border-l-4 animate-rise", k.accent)} style={{ animationDelay: `${i * 60}ms` }} data-testid={`kpi-${k.key}`}>
            <CardContent className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t(k.key)}</p>
                <p className="mt-1 font-heading text-3xl font-black tracking-tight md:text-4xl" data-testid={`kpi-${k.key}-value`}>{k.v ?? "–"}</p>
                <p className="mt-1 text-xs text-muted-foreground">{k.sub}</p>
              </div>
              <k.icon className="size-5 text-muted-foreground" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t("chart")}</CardTitle></CardHeader>
          <CardContent className="h-72" data-testid="movement-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d?.chart ?? []} margin={{ left: -20, right: 8 }}>
                <defs>
                  <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0284C7" stopOpacity={0.4} /><stop offset="100%" stopColor="#0284C7" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#F59E0B" stopOpacity={0.4} /><stop offset="100%" stopColor="#F59E0B" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(8) + "/" + v.slice(5, 7)} fontSize={11} stroke="var(--muted-foreground)" />
                <YAxis fontSize={11} stroke="var(--muted-foreground)" />
                <Tooltip labelFormatter={(l: string) => fmtDate(l, false)} />
                <Area type="monotone" dataKey="masuk" name="Masuk" stroke="#0284C7" fill="url(#gIn)" strokeWidth={2} />
                <Area type="monotone" dataKey="keluar" name="Keluar" stroke="#F59E0B" fill="url(#gOut)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>SKU per Kategori</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d?.categories ?? []} layout="vertical" margin={{ left: 10 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={100} fontSize={11} stroke="var(--muted-foreground)" />
                <Tooltip />
                <Bar dataKey="count" name="SKU" fill="#0F294A" radius={[0, 4, 4, 0]} className="dark:fill-sky-500" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6" data-testid="active-loans-card">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2"><Handshake className="size-4 text-violet-600" /> Peminjaman Aktif & Batas Pengembalian
            {!!d?.overdue_loans && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white" data-testid="overdue-count-badge">{`${d.overdue_loans} terlambat`}</span>}
          </CardTitle>
          <Link to="/transactions" className="text-xs font-medium text-brand hover:underline">Riwayat →</Link>
        </CardHeader>
        <CardContent className="grid gap-2 md:grid-cols-2">
          {!d?.loans.length && <p className="text-sm text-muted-foreground">Tidak ada peminjaman aktif.</p>}
          {d?.loans.map((tx) => (
            <Link key={tx.id} to={`/transactions/${tx.id}`} data-testid={`loan-${tx.number}`}
              className={cn("flex items-center gap-3 rounded-md border p-2.5 transition-colors hover:bg-muted/50", tx.due_date && tx.due_date < d.today ? "border-red-400 bg-red-50/60 dark:bg-red-950/40" : "hover:border-sky-300")}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{tx.recipient} · {tx.wo_number}</p>
                <p className="truncate text-xs text-muted-foreground">{tx.items.map((i) => `${i.name} (${fmtNum(i.qty)} ${i.unit})`).join(", ")}</p>
              </div>
              <LoanDue tx={tx} today={d.today} />
            </Link>
          ))}
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-signal" /> {t("alerts")}</CardTitle>
            <Link to="/materials" className="text-xs font-medium text-brand hover:underline">Monitoring →</Link>
          </CardHeader>
          <CardContent className="space-y-2" data-testid="stock-alerts-list">
            {!d?.alerts.length && <p className="text-sm text-muted-foreground">Semua stok dalam kondisi aman.</p>}
            {d?.alerts.map((m) => (
              <button key={m.id} data-testid={`alert-${m.stockcode}`} onClick={() => showMaterial(m)}
                className="flex w-full items-center gap-3 rounded-md border p-2.5 text-left transition-colors hover:border-sky-300 hover:bg-muted/50">
                <CodeBadge code={m.stockcode} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.name}</span>
                <span className="font-mono text-sm font-bold">{fmtNum(m.stock)}/{fmtNum(m.min_stock)} {m.unit}</span>
                <StatusBadge status={m.status} />
              </button>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t("recent")}</CardTitle>
            <Link to="/transactions" className="text-xs font-medium text-brand hover:underline">Semua →</Link>
          </CardHeader>
          <CardContent className="space-y-2" data-testid="recent-transactions-list">
            {!d?.recent.length && <p className="text-sm text-muted-foreground">Belum ada transaksi.</p>}
            {d?.recent.map((tx) => (
              <Link key={tx.id} to={`/transactions/${tx.id}`} className="flex items-center gap-3 rounded-md border p-2.5 transition-colors hover:border-sky-300 hover:bg-muted/50">
                <span className={cn("rounded px-2 py-0.5 text-[11px] font-bold", TYPE_STYLE[tx.type])}>{TYPE_LABEL[tx.type]}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{tx.wo_number} · {tx.recipient}</p>
                  <p className="text-xs text-muted-foreground">{fmtDate(tx.created_at)} · {tx.items.length} item · {tx.officer_name}</p>
                </div>
                <ArrowRight className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
