import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { QRCodeSVG } from "qrcode.react";
import { Box, Cog, Droplet, Gauge, HardHat, Package, Wrench, Zap, MapPin, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { daysBetween, fileUrl, fmtDate, STATUS_STYLE } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Material, StockStatus, Transaction } from "@/lib/types";

const CAT_ICON: Record<string, LucideIcon> = {
  Mechanical: Cog, Electrical: Zap, Instrument: Gauge, Consumable: Package, "Lubricant/Fuel": Droplet,
  "Spare Part": Wrench, "Safety/K3": HardHat,
};

export function StatusBadge({ status, testid }: { status: StockStatus; testid?: string }) {
  const { t } = useT();
  const label = status === "SAFE" ? t("safe") : status === "LOW" ? t("low") : t("critical");
  return (
    <span data-testid={testid} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", STATUS_STYLE[status])}>
      <span className={cn("size-1.5 rounded-full", status === "SAFE" ? "bg-green-600" : status === "LOW" ? "bg-amber-500" : "bg-red-600 animate-pulse")} />
      {label}
    </span>
  );
}

export function CodeBadge({ code, testid }: { code: string; testid?: string }) {
  return (
    <span data-testid={testid} className="inline-block rounded bg-navy px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-white dark:bg-sky-900">
      {code}
    </span>
  );
}

export function LocationTag({ loc }: { loc: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-tight text-sky-800 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-300">
      <MapPin className="size-3" />
      {loc || "BELUM DIATUR"}
    </span>
  );
}

export function Thumb({ m, className }: { m: Pick<Material, "photo_id" | "category" | "name">; className?: string }) {
  const [zoom, setZoom] = useState(false);
  const Icon = CAT_ICON[m.category] ?? Box;
  if (!m.photo_id)
    return (
      <div className={cn("flex shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-slate-100 to-sky-100 text-navy dark:from-slate-800 dark:to-sky-950 dark:text-sky-300", className ?? "size-14")}>
        <Icon className="size-1/2" strokeWidth={1.6} />
      </div>
    );
  return (
    <>
      <button type="button" data-testid="material-thumb-zoom" onClick={() => setZoom(true)}
        className={cn("shrink-0 overflow-hidden rounded-md border bg-muted transition-transform duration-150 hover:scale-[1.03]", className ?? "size-14")}>
        <img src={fileUrl(m.photo_id)} alt={m.name} className="size-full object-cover" loading="lazy" />
      </button>
      <Dialog open={zoom} onOpenChange={setZoom}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>{m.name}</DialogTitle></DialogHeader>
          <img src={fileUrl(m.photo_id)} alt={m.name} className="max-h-[70vh] w-full rounded object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Barcode({ value, height = 48 }: { value: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) {
      try {
        JsBarcode(ref.current, value, { format: "CODE128", height, displayValue: true, fontSize: 12, margin: 4, font: "monospace" });
      } catch {
        /* invalid barcode value */
      }
    }
  }, [value, height]);
  return <svg ref={ref} data-testid="barcode-svg" className="max-w-full bg-white" />;
}

export function QR({ value, size = 96 }: { value: string; size?: number }) {
  return <QRCodeSVG value={value} size={size} className="bg-white p-1" data-testid="qr-svg" />;
}

export interface Opt { value: string; label: string }
export function SimpleSelect({ value, onChange, options, testid, className, placeholder }: {
  value: string; onChange: (v: string) => void; options: Opt[]; testid?: string; className?: string; placeholder?: string;
}) {
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]));
  return (
    <Select value={value} onValueChange={(v: string) => onChange(v)}>
      <SelectTrigger data-testid={testid} className={cn("w-full", className)}>
        <SelectValue>{(v) => labels[v as string] ?? placeholder ?? ""}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between animate-rise">
      <div>
        <h1 data-testid="page-title" className="text-2xl font-bold tracking-tight text-navy md:text-3xl dark:text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function LoanDue({ tx, today }: { tx: Pick<Transaction, "type" | "loan_status" | "due_date">; today: string }) {
  if (tx.type !== "LOAN" || !tx.due_date) return null;
  if (tx.loan_status !== "ACTIVE") return <span className="text-[10px] font-semibold text-green-600">Dikembalikan</span>;
  const left = today ? daysBetween(today, tx.due_date) : null;
  const label = left === null ? "" : left < 0 ? `Terlambat ${-left} hari` : left === 0 ? "Jatuh tempo hari ini" : `${left} hari lagi`;
  const style = left !== null && left < 0 ? "bg-red-600 text-white" : left !== null && left <= 1 ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300" : "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-300";
  return (
    <span data-testid="loan-due-badge" className={cn("inline-flex flex-wrap items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold", style)}>
      <span>{fmtDate(tx.due_date, false)}</span>{label && <span>· {label}</span>}
    </span>
  );
}
