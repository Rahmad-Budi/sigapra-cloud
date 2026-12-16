import { useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimpleSelect } from "@/components/MaterialBits";
import { apiDownload, errMsg } from "@/lib/api";

const PAPERS = [
  { value: "A4P", label: "A4 Portrait" },
  { value: "A4L", label: "A4 Landscape" },
  { value: "A5", label: "A5" },
];

export default function ExportBar({ module, params }: { module: "stock" | "transactions" | "logs"; params: Record<string, string> }) {
  const [paper, setPaper] = useState(module === "logs" ? "A4P" : "A4L");
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (fmt: "xlsx" | "pdf") => {
    setBusy(fmt);
    const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), fmt, paper });
    try {
      await apiDownload(`/reports/${module}?${qs.toString()}`);
      toast.success(`Laporan ${fmt.toUpperCase()} berhasil diunduh`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={`export-bar-${module}`}>
      <SimpleSelect value={paper} onChange={setPaper} options={PAPERS} testid={`export-paper-${module}`} className="w-36" />
      <Button variant="outline" data-testid={`export-xlsx-${module}`} disabled={!!busy} onClick={() => run("xlsx")}>
        <FileSpreadsheet className="text-green-600" /> {busy === "xlsx" ? "Memproses…" : "Export Excel"}
      </Button>
      <Button variant="outline" data-testid={`export-pdf-${module}`} disabled={!!busy} onClick={() => run("pdf")}>
        <FileText className="text-red-600" /> {busy === "pdf" ? "Memproses…" : "Export PDF"}
      </Button>
    </div>
  );
}
