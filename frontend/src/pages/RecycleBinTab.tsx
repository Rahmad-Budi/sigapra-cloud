import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiPost, errMsg } from "@/lib/api";

interface RecycleItem {
  id?: string;
  _id?: string;
  stockcode?: string;
  name?: string;
  category?: string;
  deleted_at?: string;
  deleted_by?: string;
}

interface Props {
  onRestored?: () => void;
}

export default function RecycleBinTab({ onRestored }: Props) {
  const [items, setItems] = useState<RecycleItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [purging, setPurging] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const getId = (item: RecycleItem) => item.id || item._id || "";

  const loadRecycleBin = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/materials/recycle-bin");
      const data = await res.json();
      setItems(data.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecycleBin();
  }, []);

  const filtered = items.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.stockcode || "").toLowerCase().includes(q) ||
      (item.name || "").toLowerCase().includes(q) ||
      (item.category || "").toLowerCase().includes(q) ||
      (item.deleted_at || "").toLowerCase().includes(q)
    );
  });

  const allFilteredIds = filtered.map(getId).filter(Boolean);
  const allChecked =
    allFilteredIds.length > 0 &&
    allFilteredIds.every((id) => selectedIds.includes(id));

  const toggleAll = () => {
    if (allChecked) {
      setSelectedIds((prev) => prev.filter((id) => !allFilteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...allFilteredIds])));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePurgeSelected = async () => {
    if (selectedIds.length === 0 || confirmText !== "HAPUS") return;
    setPurging(true);
    const chunkSize = 50;
    let purgedTotal = 0;

    try {
      for (let i = 0; i < selectedIds.length; i += chunkSize) {
        const chunk = selectedIds.slice(i, i + chunkSize);
        setProgress(
          `Menghapus permanen ${Math.min(i + chunk.length, selectedIds.length)} / ${selectedIds.length}...`
        );
        const res = await apiPost<{ purged_count: number }>(
          "/materials/recycle-bin/purge",
          { ids: chunk }
        );
        purgedTotal += res.purged_count ?? 0;
      }

      toast.success(`${purgedTotal} material dihapus permanen dari Recycle Bin`);
      setSelectedIds([]);
      setConfirmText("");
      setPurgeOpen(false);
      setProgress("Selesai dihapus permanen.");
      await loadRecycleBin();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPurging(false);
    }
  };

  const restoreSelected = async () => {
    if (!selectedIds.length) return;
    setLoading(true);
    try {
      const chunkSize = 50;
      for (let i = 0; i < selectedIds.length; i += chunkSize) {
        const chunk = selectedIds.slice(i, i + chunkSize);
        setProgress(
          `Merestore ${Math.min(i + chunk.length, selectedIds.length)} / ${selectedIds.length}...`
        );
        await fetch("/api/materials/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: chunk }),
        });
      }
      setSelectedIds([]);
      setProgress("Selesai direstore.");
      await loadRecycleBin();
      onRestored?.();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari stockcode, nama, kategori, atau tanggal hapus..."
          className="w-full max-w-md rounded border px-3 py-2 text-sm"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadRecycleBin}
            disabled={loading || purging}
            className="rounded border px-3 py-2 text-sm"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={restoreSelected}
            disabled={loading || purging || selectedIds.length === 0}
            className="rounded bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            Restore Terpilih ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={loading || purging || selectedIds.length === 0}
            onClick={() => {
              setConfirmText("");
              setPurgeOpen(true);
            }}
            className="rounded bg-red-600 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            Hapus Permanen ({selectedIds.length})
          </button>
        </div>
      </div>

      {progress && <p className="text-sm text-gray-600">{progress}</p>}

      <div className="overflow-x-auto rounded border">
        <table className="min-w-full divide-y text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="p-2 text-left">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={toggleAll}
                />
              </th>
              <th className="p-2 text-left">Stockcode</th>
              <th className="p-2 text-left">Nama Material</th>
              <th className="p-2 text-left">Kategori</th>
              <th className="p-2 text-left">Masuk Recycle Bin</th>
              <th className="p-2 text-left">Dihapus Oleh</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map((item) => {
              const id = getId(item);
              return (
                <tr key={id}>
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(id)}
                      onChange={() => toggleOne(id)}
                    />
                  </td>
                  <td className="p-2">{item.stockcode || "-"}</td>
                  <td className="p-2">{item.name || "-"}</td>
                  <td className="p-2">{item.category || "-"}</td>
                  <td className="p-2">{item.deleted_at || "-"}</td>
                  <td className="p-2">{item.deleted_by || "-"}</td>
                </tr>
              );
            })}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-gray-500">
                  Recycle Bin kosong / tidak ada hasil cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {purgeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-lg bg-white p-5 shadow-lg">
            <h3 className="text-base font-semibold text-red-700">
              Hapus Permanen {selectedIds.length} Material?
            </h3>
            <p className="text-sm text-slate-600">
              Data akan dihapus total dari database dan <b>tidak bisa di-restore lagi</b>.
              Ketik <b>HAPUS</b> untuk melanjutkan:
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Ketik HAPUS"
              className="w-full rounded border px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={purging}
                onClick={() => setPurgeOpen(false)}
                className="rounded border px-3 py-1.5 text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={purging || confirmText !== "HAPUS"}
                onClick={handlePurgeSelected}
                className="rounded bg-red-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
              >
                {purging ? "Menghapus..." : "Ya, Hapus Permanen"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
