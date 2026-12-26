import csv
import io
import re
import uuid

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from openpyxl import Workbook, load_workbook

from lib.auth import ADMIN, ANY, audit, now_iso
from lib.db import db
from lib.storage import read_file, save_upload
from models.schemas import BinCard, ImportCommit, ImportPreview, ImportResult, Material, MaterialIn, Message, StockMove
from models.schemas import BulkDeleteRequest
from bson import ObjectId
from pydantic import BaseModel
from pymongo import UpdateOne
from typing import List
from pydantic import BaseModel

router = APIRouter()
FIELDS = ["stockcode", "barcode", "name", "spec", "category", "warehouse", "rack", "bin", "location", "unit", "stock", "min_stock"]
SYNONYMS = {
    "stockcode": ["stockcode", "stock code", "kode", "sap", "kode sap", "kode material"],
    "barcode": ["barcode", "barcode pabrikan", "manufacturer barcode"],
    "name": ["nama", "nama material", "material", "material name", "name", "deskripsi"],
    "spec": ["spesifikasi", "spec", "part number", "specification", "p/n"],
    "category": ["kategori", "category", "jenis"],
    "warehouse": ["gudang", "warehouse"],
    "rack": ["rak", "rack"],
    "bin": ["bin", "slot"],
    "location": ["lokasi", "location", "lokasi penyimpanan"],
    "unit": ["satuan", "unit", "uom"],
    "stock": ["stok", "stock", "jumlah", "qty", "stok saat ini", "current stock"],
    "min_stock": ["stok minimum", "min stock", "minimum", "min", "reorder", "minimum stock"],
}


def stock_status(stock: float, mn: float) -> str:
    if stock <= 0 or (mn > 0 and stock <= mn * 0.5):
        return "CRITICAL"
    if stock <= mn:
        return "LOW"
    return "SAFE"


def location_of(d: dict) -> str:
    parts = [d.get("warehouse", ""), d.get("rack", ""), d.get("bin", "")]
    return " - ".join(p.strip().upper() for p in parts if p and p.strip())


def to_material(d: dict) -> Material:
    return Material(**d, location=location_of(d), status=stock_status(d.get("stock", 0), d.get("min_stock", 0)))


async def add_move(material_id: str, kind: str, ref: str, qty_in: float, qty_out: float, balance: float,
                   user_name: str, note: str = "", when: str | None = None) -> None:
    await db.stock_moves.insert_one({"id": str(uuid.uuid4()), "material_id": material_id, "created_at": when or now_iso(),
                                     "ref": ref, "kind": kind, "qty_in": qty_in, "qty_out": qty_out,
                                     "balance": balance, "user_name": user_name, "note": note})


async def find_materials(q: str = "", category: str = "", status: str = "") -> list[Material]:
    f: dict = {"deleted": {"$ne": True}}
    if q:
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        f["$or"] = [{"name": rx}, {"stockcode": rx}, {"spec": rx}, {"barcode": rx}, {"warehouse": rx}, {"rack": rx}, {"bin": rx}]
    if category:
        f["category"] = category
    docs = await db.materials.find(f, {"_id": 0}).sort("stockcode", 1).to_list(5000)
    items = [to_material(d) for d in docs]
    return [m for m in items if m.status == status] if status else items


@router.get("/materials", response_model=list[Material])
async def list_materials(q: str = "", category: str = "", status: str = "", _: dict = ANY):
    return await find_materials(q, category, status)


@router.get("/materials/lookup/{code}", response_model=Material)
async def lookup(code: str, _: dict = ANY):
    c = code.strip()
    d = await db.materials.find_one({"deleted": {"$ne": True}, "$or": [{"stockcode": c}, {"barcode": c}, {"id": c}]}, {"_id": 0})
    if not d:
        d = await db.materials.find_one({"deleted": {"$ne": True}, "stockcode": {"$regex": f"^{re.escape(c)}$", "$options": "i"}}, {"_id": 0})
    if not d:
        raise HTTPException(404, f"Material dengan kode '{c}' tidak ditemukan")
    return to_material(d)


@router.get("/materials/import/template")
async def import_template(_: dict = ANY):
    wb = Workbook()
    ws = wb.active
    ws.title = "Template Material"
    ws.append(["Stockcode", "Barcode Pabrikan", "Nama Material", "Spesifikasi", "Kategori", "Gudang", "Rak", "Bin", "Satuan", "Stok", "Stok Minimum"])
    ws.append(["300999001", "", "Contoh Bearing 6205", "SKF 6205-2RS", "Mechanical", "GUDANG A", "RAK 01", "BIN A1", "PCS", 10, 4])
    buf = io.BytesIO()
    wb.save(buf)
    return Response(buf.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="template_import_material.xlsx"'})


def parse_rows(rec: dict, data: bytes) -> list[list[str]]:
    name = rec["filename"].lower()
    if name.endswith(".csv"):
        text = data.decode("utf-8-sig", errors="ignore")
        delim = ";" if text.count(";") > text.count(",") else ","
        rows = list(csv.reader(io.StringIO(text), delimiter=delim))
    elif name.endswith(".xlsx"):
        ws = load_workbook(io.BytesIO(data), read_only=True, data_only=True).active
        rows = [["" if c is None else str(c) for c in r] for r in ws.iter_rows(values_only=True)]
    else:
        raise HTTPException(400, "Format harus .xlsx atau .csv")
    return [[c.strip() for c in r] for r in rows if any(str(c).strip() for c in r)]


@router.post("/materials/import/preview", response_model=ImportPreview)
async def import_preview(file: UploadFile = File(...), u: dict = ADMIN):
    rec = await save_upload(file, "import", u["id"])
    _, data = await read_file(rec["id"])
    rows = parse_rows(rec, data)
    if len(rows) < 2:
        raise HTTPException(400, "File kosong atau tidak memiliki baris data")
    headers = rows[0]
    suggested: dict[str, str] = {}
    for field, syns in SYNONYMS.items():
        for h in headers:
            if h.lower().strip() in syns and h not in suggested.values():
                suggested[field] = h
                break
    return ImportPreview(file_id=rec["id"], headers=headers, sample=rows[1:6], total_rows=len(rows) - 1, suggested=suggested)


def num(v: str) -> float:
    try:
        return float(str(v).replace(",", ".")) if str(v).strip() else 0.0
    except ValueError:
        return 0.0


@router.post("/materials/import/commit", response_model=ImportResult)
async def import_commit(body: ImportCommit, u: dict = ADMIN):
    rec, data = await read_file(body.file_id)
    rows = parse_rows(rec, data)
    if not rows:
        raise HTTPException(400, "File import kosong")

    headers = rows[0]
    idx = {f: headers.index(h) for f, h in body.mapping.items() if h in headers and f in FIELDS}
    if "stockcode" not in idx or "name" not in idx:
        raise HTTPException(400, "Kolom Stockcode dan Nama Material wajib dipetakan")

    res = ImportResult(created=0, updated=0, skipped=0, errors=[])
    parsed_items: list[tuple[int, dict, bool, bool]] = []

    for n, r in enumerate(rows[1:], start=2):
        val = {f: (r[i] if i < len(r) else "") for f, i in idx.items()}
        stockcode = str(val.get("stockcode") or "").strip()
        name = str(val.get("name") or "").strip()
        if not stockcode or not name:
            res.skipped += 1
            res.errors.append(f"Baris {n}: stockcode/nama kosong")
            continue

        if val.get("location") and not val.get("warehouse"):
            parts = [p.strip() for p in re.split(r"\s*[-/|]\s*", str(val["location"])) if p.strip()]
            val["warehouse"], val["rack"], val["bin"] = (parts + ["", "", ""])[:3]

        doc = {
            k: val[k]
            for k in ["barcode", "name", "spec", "category", "warehouse", "rack", "bin", "unit"]
            if k in val
        }
        doc["stockcode"] = stockcode
        doc["unit"] = (str(doc.get("unit") or "PCS")).upper()

        has_stock = "stock" in val and val["stock"] != ""
        if has_stock:
            doc["stock"] = num(val["stock"])
        if "min_stock" in val and val["min_stock"] != "":
            doc["min_stock"] = num(val["min_stock"])

        parsed_items.append((n, doc, has_stock, "stock" in doc))

    if not parsed_items:
        return res

    # 1 query untuk ambil semua material aktif berdasarkan stockcode
    all_codes = list({doc["stockcode"] for _, doc, _, _ in parsed_items})
    existing_map: dict[str, dict] = {}
    cursor = db.materials.find(
        {"stockcode": {"$in": all_codes}, "deleted": {"$ne": True}},
        {"_id": 0, "id": 1, "stockcode": 1, "stock": 1},
    )
    async for ex in cursor:
        existing_map[ex["stockcode"]] = ex

    ts = now_iso()
    actor_name = u.get("full_name") or u.get("username") or "admin"
    new_docs: list[dict] = []
    moves_to_insert: list[tuple] = []

    CHUNK_SIZE = 100
    for i in range(0, len(parsed_items), CHUNK_SIZE):
        chunk = parsed_items[i : i + CHUNK_SIZE]
        ops = []
        new_docs.clear()
        moves_to_insert.clear()

        for _, doc, _, has_stock_val in chunk:
            code = doc["stockcode"]
            existing = existing_map.get(code)
            if existing:
                update_fields = doc | {"updated_at": ts}
                ops.append(UpdateOne({"id": existing["id"]}, {"$set": update_fields}))
                if has_stock_val and doc["stock"] != existing.get("stock", 0):
                    diff = doc["stock"] - existing.get("stock", 0)
                    moves_to_insert.append(
                        (
                            existing["id"],
                            "IMPORT",
                            "BULK IMPORT",
                            max(diff, 0),
                            max(-diff, 0),
                            doc["stock"],
                            actor_name,
                            "Penyesuaian via import",
                        )
                    )
                res.updated += 1
            else:
                m = MaterialIn(**({"category": "Mechanical"} | doc)).model_dump()
                new_id = str(uuid.uuid4())
                new_doc = m | {"id": new_id, "created_at": ts, "updated_at": ts}
                new_docs.append(new_doc)
                existing_map[code] = {"id": new_id, "stockcode": code, "stock": new_doc.get("stock", 0)}
                opening_stock = new_doc.get("stock", 0)
                moves_to_insert.append(
                    (
                        new_id,
                        "OPENING",
                        "BULK IMPORT",
                        opening_stock,
                        0,
                        opening_stock,
                        actor_name,
                        "Saldo awal (import)",
                    )
                )
                res.created += 1

        if ops:
            await db.materials.bulk_write(ops, ordered=False)
        if new_docs:
            await db.materials.insert_many(new_docs, ordered=False)
        for mv in moves_to_insert:
            await add_move(*mv)

    await audit(
        u,
        "BULK_IMPORT",
        "material",
        body.file_id,
        f"Import {rec['filename']}: {res.created} baru, {res.updated} diperbarui, {res.skipped} dilewati",
        None,
        {"mapping": body.mapping},
    )
    return res

class RestoreRequest(BaseModel):
    ids: list[str]

class PurgeMaterialsRequest(BaseModel):
    ids: List[str]

@router.get("/materials/recycle-bin")
async def list_recycle_bin(u: dict = ADMIN):
    cursor = db.materials.find(
        {"$or": [{"deleted": True}, {"is_deleted": True}]},
        {"_id": 0},
    )
    items = [doc async for doc in cursor]
    return {"items": items, "count": len(items)}

@router.post("/materials/restore")
async def restore_materials(payload: RestoreRequest, u: dict = ADMIN):
    ids = list(dict.fromkeys(payload.ids or []))
    if not ids:
        return {"restored_count": 0, "restored_ids": []}

    oid_candidates = [ObjectId(x) for x in ids if ObjectId.is_valid(x)]
    res = await db.materials.update_many(
        {
            "$or": [
                {"id": {"$in": ids}},
                {"_id": {"$in": ids + oid_candidates}},
            ]
        },
        {
            "$set": {"deleted": False, "is_deleted": False, "restored_at": now_iso()},
            "$unset": {"deleted_at": "", "deleted_by": ""},
        },
    )
    return {"restored_count": res.modified_count, "restored_ids": ids}

@router.get("/materials/{id}", response_model=Material)
async def get_material(id: str, _: dict = ANY):
    d = await db.materials.find_one({"id": id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Material tidak ditemukan")
    return to_material(d)


@router.post("/materials", response_model=Material)
async def create_material(body: MaterialIn, u: dict = ADMIN):
    if await db.materials.find_one({"stockcode": body.stockcode.strip(), "deleted": {"$ne": True}}):
        raise HTTPException(409, "Stockcode sudah terdaftar")
    doc = body.model_dump() | {"stockcode": body.stockcode.strip(), "id": str(uuid.uuid4()), "created_at": now_iso(), "updated_at": now_iso()}
    await db.materials.insert_one(dict(doc))
    await add_move(doc["id"], "OPENING", "SALDO AWAL", doc["stock"], 0, doc["stock"], u["full_name"], "Saldo awal")
    await audit(u, "CREATE_MATERIAL", "material", doc["id"], f"Tambah material {doc['stockcode']} - {doc['name']}", None, body.model_dump())
    return to_material(doc)


@router.put("/materials/{id}", response_model=Material)
async def update_material(id: str, body: MaterialIn, u: dict = ADMIN):
    old = await db.materials.find_one({"id": id}, {"_id": 0})
    if not old:
        raise HTTPException(404, "Material tidak ditemukan")
    if body.stockcode != old["stockcode"] and await db.materials.find_one({"stockcode": body.stockcode, "deleted": {"$ne": True}}):
        raise HTTPException(409, "Stockcode sudah terdaftar")
    data = body.model_dump() | {"updated_at": now_iso()}
    await db.materials.update_one({"id": id}, {"$set": data})
    if body.stock != old.get("stock", 0):
        diff = body.stock - old.get("stock", 0)
        await add_move(id, "ADJUST", "PENYESUAIAN", max(diff, 0), max(-diff, 0), body.stock, u["full_name"], "Koreksi stok oleh Admin")
    before = {k: old.get(k) for k in body.model_dump()}
    await audit(u, "UPDATE_MATERIAL", "material", id, f"Ubah material {body.stockcode}", before, body.model_dump())
    return to_material(old | data)

from datetime import datetime, timezone

@router.post("/materials/bulk-delete")
async def bulk_delete_materials(payload: BulkDeleteRequest, u: dict = ADMIN):
    deleted_ids: list[str] = []
    blocked_items: list[dict] = []
    now = datetime.now(timezone.utc).isoformat()
    actor = u.get("username") or u.get("email") or u.get("full_name") or "admin"

    for mat_id in payload.ids:
        try:
            has_tx = await db.transactions.count_documents(
                {"$or": [{"material_id": mat_id}, {"items.material_id": mat_id}]}
            )
            if has_tx > 0:
                blocked_items.append({"id": mat_id, "reason": "Masih memiliki riwayat transaksi"})
                continue

            res = await db.materials.update_one(
                {**_material_filter(mat_id), "deleted": {"$ne": True}},
                {
                    "$set": {
                        "deleted": True,
                        "deleted_at": now,
                        "deleted_by": actor,
                    }
                },
            )
            if res.modified_count > 0:
                deleted_ids.append(mat_id)
            else:
                blocked_items.append({"id": mat_id, "reason": "Tidak ditemukan atau sudah terhapus"})
        except Exception as exc:
            blocked_items.append({"id": mat_id, "reason": str(exc)})

    await audit(
        u,
        "BULK_DELETE_MATERIALS",
        "material",
        ",".join(deleted_ids[:10]),
        f"Bulk soft-delete {len(deleted_ids)} material, diblokir {len(blocked_items)}",
        None,
        {"deleted_count": len(deleted_ids), "blocked_count": len(blocked_items)},
    )

    return {
        "deleted_count": len(deleted_ids),
        "deleted_ids": deleted_ids,
        "blocked_items": blocked_items,
    }

from bson import ObjectId

def _material_filter(mat_id: str) -> dict:
    filters = [{"_id": mat_id}, {"id": mat_id}]
    if ObjectId.is_valid(mat_id):
        filters.insert(0, {"_id": ObjectId(mat_id)})
    return {"$or": filters}

@router.post("/materials/bulk-delete")
async def bulk_delete_materials(payload: BulkDeleteRequest, u: dict = ADMIN):
    deleted_ids: list[str] = []
    blocked_items: list[dict] = []
    now = datetime.now(timezone.utc)
    actor = u.get("username") or u.get("email") or u.get("full_name") or "admin"

    for mat_id in payload.ids:
        try:
            has_tx = await db.transactions.count_documents(
                {"$or": [{"material_id": mat_id}, {"items.material_id": mat_id}]}
            )
            if has_tx > 0:
                blocked_items.append({"id": mat_id, "reason": "Masih memiliki riwayat transaksi"})
                continue

            res = await db.materials.update_one(
                {**_material_filter(mat_id), "is_deleted": {"$ne": True}},
                {
                    "$set": {
                        "is_deleted": True,
                        "deleted_at": now,
                        "deleted_by": actor,
                    }
                },
            )
            if res.modified_count > 0:
                deleted_ids.append(mat_id)
            else:
                blocked_items.append({"id": mat_id, "reason": "Tidak ditemukan atau sudah terhapus"})
        except Exception as exc:
            blocked_items.append({"id": mat_id, "reason": str(exc)})

    await audit(
        u,
        "BULK_DELETE_MATERIALS",
        "material",
        ",".join(deleted_ids[:10]),
        f"Bulk soft-delete {len(deleted_ids)} material, diblokir {len(blocked_items)}",
        None,
        {"deleted_count": len(deleted_ids), "blocked_count": len(blocked_items)},
    )

    return {
        "deleted_count": len(deleted_ids),
        "deleted_ids": deleted_ids,
        "blocked_items": blocked_items,
    }

@router.delete("/materials/{id}", response_model=Message)
async def delete_material(id: str, u: dict = ADMIN):
    old = await db.materials.find_one({"id": id}, {"_id": 0})
    if not old:
        raise HTTPException(404, "Material tidak ditemukan")
    await db.materials.update_one({"id": id}, {"$set": {"deleted": True, "updated_at": now_iso()}})
    await audit(u, "DELETE_MATERIAL", "material", id, f"Hapus material {old['stockcode']} - {old['name']}", old, None)
    return Message(message="Material dihapus")


@router.get("/materials/{id}/bincard", response_model=BinCard)
async def bin_card(id: str, _: dict = ANY):
    d = await db.materials.find_one({"id": id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Material tidak ditemukan")
    moves = await db.stock_moves.find({"material_id": id}, {"_id": 0}).sort("created_at", 1).to_list(5000)
    return BinCard(material=to_material(d), moves=[StockMove(**m) for m in moves])

@router.post("/api/materials/recycle-bin/purge")
async def purge_recycle_bin_materials(
    payload: PurgeMaterialsRequest,
    user=ADMIN,
):
    if not payload.ids:
        return {"purged_count": 0, "requested_count": 0}

    # Bangun daftar ID (string + ObjectId jika valid)
    id_values = list(payload.ids)
    try:
        from bson import ObjectId
        for raw_id in payload.ids:
            if ObjectId.is_valid(raw_id):
                id_values.append(ObjectId(raw_id))
    except Exception:
        pass

    # Wajib hanya item yang sudah berstatus soft-delete / masuk Recycle Bin
    query = {
        "$and": [
            {
                "$or": [
                    {"deleted": True},
                    {"is_deleted": True},
                    {"deleted_at": {"$ne": None}},
                ]
            },
            {
                "$or": [
                    {"id": {"$in": id_values}},
                    {"_id": {"$in": id_values}},
                ]
            },
        ]
    }

    result = await db.materials.delete_many(query)
    return {
        "purged_count": result.deleted_count,
        "requested_count": len(payload.ids),
    }