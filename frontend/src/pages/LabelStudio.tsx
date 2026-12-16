import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Barcode, CodeBadge, PageHeader, QR, SimpleSelect } from "@/components/MaterialBits";
import { apiDownload, apiGet, errMsg } from "@/lib/api";
import { useBranding } from "@/lib/app";
import { useT } from "@/lib/i18n";
import type { Material } from "@/lib/types";

const PAPERS = [
  { value: "A5", label: "A5 (default) — 10 label/lembar" },
  { value: "A4", label: "A4 — 21 label/lembar" },
  { value: "T50x30", label: "Thermal 50 x 30 mm" },
  { value: "T80", label: "Thermal 80 mm (80 x 50)" },
];
const CODES = [{ value: "both", label: "Barcode + QR" }, { value: "barcode", label: "Barcode Code-128" }, { value: "qr", label: "QR Code" }];

export default function LabelStudio() {
  const { t } = useT();
  const b = useBranding();
  const [sp] = useSearchParams();
  const [sel, setSel] = useState<Set<string>>(() => new Set((sp.get("ids") ?? "").split(",").filter(Boolean)));
  const [q, setQ] = useState("");
  const [paper, setPaper] = useState("A5");
  const [code, setCode] = useState("both");
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: ["materials", {}], queryFn: () => apiGet<Material[]>("/materials") });
  const all = data ?? [];
  const shown = all.filter((m) => `${m.stockcode} ${m.name} ${m.location}`.toLowerCase().includes(q.toLowerCase()));
  const chosen = all.filter((m) => sel.has(m.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const gen = async () => {
    setBusy(true);
    try {
      await apiDownload("/labels/pdf", { material_ids: chosen.map((m) => m.id), paper, code }, "label.pdf");
      toast.success(`${chosen.length} label PDF siap dicetak`);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader title={t("labels")} subtitle="Batch Label Print Studio — barcode Code-128 & QR otomatis dari stockcode">
        <SimpleSelect value={paper} onChange={setPaper} options={PAPERS} testid="label-paper-select" className="w-64" />
        <SimpleSelect value={code} onChange={setCode} options={CODES} testid="label-code-select" className="w-44" />
        <Button data-testid="label-generate-pdf" disabled={!chosen.length || busy} onClick={gen} className="bg-brand text-white hover:bg-sky-700"><FileDown /> {busy ? "Membuat…" : `Buat PDF (${chosen.length})`}</Button>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <Card className="h-fit p-3">
          <div className="relative mb-2">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input data-testid="label-search" className="pl-9" placeholder="Filter material…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="mb-2 flex justify-between text-xs">
            <button className="text-brand hover:underline" data-testid="label-select-all" onClick={() => setSel(new Set([...sel, ...shown.map((m) => m.id)]))}>Pilih semua ({shown.length})</button>
            <button className="text-muted-foreground hover:underline" data-testid="label-clear" onClick={() => setSel(new Set())}>Kosongkan</button>
          </div>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {shown.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded p-2 hover:bg-muted" data-testid={`label-item-${m.stockcode}`}>
                <Checkbox checked={sel.has(m.id)} onCheckedChange={() => toggle(m.id)} />
                <CodeBadge code={m.stockcode} /><span className="truncate text-sm">{m.name}</span>
              </label>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader><CardTitle>Pratinjau Label ({chosen.length})</CardTitle></CardHeader>
          <CardContent>
            {!chosen.length && <p className="py-10 text-center text-sm text-muted-foreground">Pilih material di panel kiri.</p>}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="label-preview-grid">
              {chosen.slice(0, 12).map((m) => (
                <div key={m.id} className="overflow-hidden rounded-md border-2 border-slate-300 bg-white text-slate-900">
                  <div className="truncate bg-navy px-2 py-1 text-[10px] font-bold text-white">{b.app_title} | {b.unit_name}</div>
                  <div className="flex gap-2 p-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm font-bold">{m.stockcode}</p>
                      <p className="line-clamp-2 text-xs font-semibold">{m.name}</p>
                      <p className="truncate text-[10px] text-sky-700">{m.location}</p>
                    </div>
                    {code !== "barcode" && <QR value={m.stockcode} size={64} />}
                  </div>
                  {code !== "qr" && <div className="px-2 pb-1"><Barcode value={m.stockcode} height={28} /></div>}
                </div>
              ))}
            </div>
            {chosen.length > 12 && <p className="mt-3 text-xs text-muted-foreground">+{chosen.length - 12} label lainnya akan disertakan di PDF.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
