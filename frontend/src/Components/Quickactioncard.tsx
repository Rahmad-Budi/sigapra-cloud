import { useNavigate } from "react-router-dom";
import { ArrowDownToLine, ArrowUpFromLine, BookOpen, Printer, Wrench } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Barcode, CodeBadge, LocationTag, QR, StatusBadge, Thumb } from "@/components/MaterialBits";
import { canWrite, fmtNum, useMe } from "@/lib/app";
import { useT } from "@/lib/i18n";
import type { Material } from "@/lib/types";

export default function QuickActionCard({ m, onClose }: { m: Material | null; onClose: () => void }) {
  const nav = useNavigate();
  const { data: me } = useMe();
  const { t } = useT();
  const go = (to: string) => { onClose(); nav(to); };
  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg" data-testid="quick-action-card">
        {m && (
          <>
            <DialogHeader><DialogTitle className="sr-only">{m.name}</DialogTitle></DialogHeader>
            <div className="flex gap-4">
              <Thumb m={m} className="size-24" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <CodeBadge code={m.stockcode} testid="quick-card-stockcode" />
                <h3 className="text-lg font-semibold leading-tight" data-testid="quick-card-name">{m.name}</h3>
                <p className="text-sm text-muted-foreground">{m.spec || "-"} · {m.category}</p>
                <LocationTag loc={m.location} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border bg-muted/50 p-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Stok saat ini</p>
                <p className="font-heading text-3xl font-black" data-testid="quick-card-stock">{fmtNum(m.stock)} <span className="text-base font-medium">{m.unit}</span></p>
                <p className="text-xs text-muted-foreground">Min. {fmtNum(m.min_stock)} {m.unit}</p>
              </div>
              <StatusBadge status={m.status} testid="quick-card-status" />
            </div>
            <div className="flex items-center justify-around gap-2 rounded-lg border bg-white p-2">
              <Barcode value={m.stockcode} height={40} />
              <QR value={m.stockcode} size={84} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {canWrite(me?.role) && (
                <>
                  <Button data-testid="quick-action-in" className="bg-brand text-white hover:bg-sky-700 active:scale-[0.98]" onClick={() => go(`/transactions/new?type=IN&material=${m.id}`)}>
                    <ArrowDownToLine /> {t("in")}
                  </Button>
                  <Button data-testid="quick-action-out" className="bg-signal text-navy hover:bg-amber-400 active:scale-[0.98]" onClick={() => go(`/transactions/new?type=OUT&material=${m.id}`)}>
                    <ArrowUpFromLine /> {t("out")}
                  </Button>
                  <Button data-testid="quick-action-loan" variant="outline" onClick={() => go(`/transactions/new?type=LOAN&material=${m.id}`)}>
                    <Wrench /> {t("loan")}
                  </Button>
                </>
              )}
              <Button data-testid="quick-action-bincard" variant="outline" onClick={() => go(`/bincard/${m.id}`)}><BookOpen /> {t("bincard")}</Button>
              {canWrite(me?.role) && (
                <Button data-testid="quick-action-label" variant="outline" onClick={() => go(`/labels?ids=${m.id}`)}><Printer /> {t("labels")}</Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
