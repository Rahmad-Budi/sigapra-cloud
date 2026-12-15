import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Barcode, CodeBadge, LocationTag, PageHeader, StatusBadge, Thumb } from "@/components/MaterialBits";
import { apiGet } from "@/lib/api";
import { fmtDate, fmtNum } from "@/lib/app";
import { useT } from "@/lib/i18n";
import { useDebounced } from "@/lib/scan";
import { cn } from "@/lib/utils";
import type { BinCard, Material } from "@/lib/types";

const KIND_LABEL: Record<string, string> = { OPENING: "Saldo Awal", IN: "Masuk", OUT: "Keluar", LOAN: "Pinjam", ADJUST: "Koreksi", IMPORT: "Import", OPNAME: "Stock Opname" };

export default function BinCardPage() {
  const { id } = useParams();
  const { t } = useT();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 250);
  const mats = useQuery({ queryKey: ["materials", { q: dq }], queryFn: () => apiGet<Material[]>(`/materials?q=${encodeURIComponent(dq)}`) });
  const card = useQuery({ queryKey: ["bincard", id], enabled: !!id, queryFn: () => apiGet<BinCard>(`/materials/${id}/bincard`) });
  const bc = card.isError ? undefined : card.data;
  return (
    <div>
      <PageHeader title={t("bincard")} subtitle="Kartu stok digital — riwayat kronologis masuk/keluar dengan saldo berjalan" />
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card className="h-fit p-3">
          <div className="relative mb-2">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input data-testid="bincard-material-search" className="pl-9" placeholder="Cari material…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {(mats.data ?? []).map((m) => (
              <button key={m.id} data-testid={`bincard-pick-${m.stockcode}`} onClick={() => nav(`/bincard/${m.id}`)}
                className={cn("w-full rounded-md p-2 text-left transition-colors hover:bg-muted", m.id === id && "bg-sky-50 ring-1 ring-brand dark:bg-sky-950")}>
                <CodeBadge code={m.stockcode} /><p className="mt-1 truncate text-sm">{m.name}</p>
              </button>
            ))}
          </div>
        </Card>
        <div>
          {!id && <Card className="p-10 text-center text-muted-foreground">Pilih material untuk melihat kartu stok.</Card>}
          {id && card.isLoading && <p className="text-sm text-muted-foreground">Memuat…</p>}
          {bc && (
            <>
              <Card className="mb-4">
                <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <Thumb m={bc.material} className="size-20" />
                  <div className="flex-1 space-y-1">
                    <CodeBadge code={bc.material.stockcode} testid="bincard-stockcode" />
                    <h2 className="text-xl font-bold">{bc.material.name}</h2>
                    <p className="text-sm text-muted-foreground">{bc.material.spec}</p>
                    <LocationTag loc={bc.material.location} />
                  </div>
                  <div className="text-right">
                    <p className="text-xs uppercase text-muted-foreground">Saldo akhir</p>
                    <p className="font-heading text-4xl font-black" data-testid="bincard-balance">{fmtNum(bc.material.stock)} <span className="text-base">{bc.material.unit}</span></p>
                    <StatusBadge status={bc.material.status} />
                  </div>
                  <div className="hidden 2xl:block"><Barcode value={bc.material.stockcode} height={36} /></div>
                </CardContent>
              </Card>
              <Card className="p-0" data-testid="bincard-ledger">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-navy hover:bg-navy"><TableHead className="text-white">Tanggal</TableHead><TableHead className="text-white">Referensi</TableHead><TableHead className="text-white">Keterangan</TableHead><TableHead className="text-right text-white">Masuk</TableHead><TableHead className="text-right text-white">Keluar</TableHead><TableHead className="text-right text-white">Saldo</TableHead><TableHead className="text-white">Petugas</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {bc.moves.map((m) => {
                      const txRef = m.ref.split(" / ")[0];
                      return (
                        <TableRow key={m.id}>
                          <TableCell className="whitespace-nowrap text-xs">{fmtDate(m.created_at)}</TableCell>
                          <TableCell className="font-mono text-xs">{/^(BM|BK|PJ)-/.test(txRef) ? <Link className="text-brand hover:underline" to={`/transactions?q=${encodeURIComponent(txRef)}`}>{m.ref}</Link> : m.ref}</TableCell>
                          <TableCell className="text-xs"><b>{KIND_LABEL[m.kind] ?? m.kind}</b> · {m.note}</TableCell>
                          <TableCell className="text-right font-mono text-green-700 dark:text-green-400">{m.qty_in ? `+${fmtNum(m.qty_in)}` : ""}</TableCell>
                          <TableCell className="text-right font-mono text-red-600">{m.qty_out ? `−${fmtNum(m.qty_out)}` : ""}</TableCell>
                          <TableCell className="text-right font-mono font-bold">{fmtNum(m.balance)}</TableCell>
                          <TableCell className="text-xs">{m.user_name}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
