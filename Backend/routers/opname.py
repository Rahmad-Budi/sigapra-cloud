import uuid
from datetime import datetime

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from lib.auth import ADMIN, ANY, TZ, WRITERS, audit, now_iso
from lib.db import db
from models.schemas import Opname, OpnameCount, OpnameCreate, OpnameDecision, OpnameSummary
from routers.materials import add_move, find_materials
from routers.reports import XLSX, brand_ctx, build_pdf, build_xlsx, fmt_num

router = APIRouter()


async def load(id: str) -> dict:
    d = await db.stock_opnames.find_one({"id": id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Sesi stock opname tidak ditemukan")
    return d


def summary(d: dict) -> OpnameSummary:
    counted = [i for i in d["items"] if i.get("counted") is not None]
    return OpnameSummary(id=d["id"], number=d["number"], title=d["title"], warehouse=d.get("warehouse", ""), status=d["status"],
                         total=len(d["items"]), counted=len(counted), discrepancies=sum(1 for i in counted if i["diff"] != 0),
                         created_by=d["created_by"], created_at=d["created_at"])


@router.get("/opnames", response_model=list[OpnameSummary])
async def list_opnames(_: dict = ANY):
    return [summary(d) for d in await db.stock_opnames.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)]


@router.post("/opnames", response_model=Opname)
async def create_opname(body: OpnameCreate, u: dict = WRITERS):
    mats = await find_materials()
    if body.warehouse:
        mats = [m for m in mats if m.warehouse.strip().upper() == body.warehouse.strip().upper()]
    if not mats:
        raise HTTPException(400, "Tidak ada material pada cakupan ini")
    doc = {"id": str(uuid.uuid4()), "number": f"SO-{datetime.now(TZ).strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}",
           "title": body.title, "warehouse": body.warehouse.strip().upper(), "status": "DRAFT", "created_by": u["full_name"], "created_at": now_iso(),
           "items": [{"material_id": m.id, "stockcode": m.stockcode, "name": m.name, "unit": m.unit, "location": m.location,
                      "system_stock": m.stock, "counted": None, "diff": 0, "note": "", "counted_by": "", "counted_at": ""} for m in mats]}
    await db.stock_opnames.insert_one(dict(doc))
    await audit(u, "OPNAME_CREATE", "opname", doc["id"], f"Mulai stock opname {doc['number']} ({len(mats)} item, {doc['warehouse'] or 'semua gudang'})")
    return Opname(**doc)


@router.get("/opnames/{id}", response_model=Opname)
async def get_opname(id: str, _: dict = ANY):
    return Opname(**await load(id))


@router.put("/opnames/{id}/count", response_model=Opname)
async def count_item(id: str, body: OpnameCount, u: dict = WRITERS):
    d = await load(id)
    if d["status"] != "DRAFT":
        raise HTTPException(400, "Sesi sudah diajukan, penghitungan dikunci")
    for it in d["items"]:
        if it["material_id"] == body.material_id:
            it.update(counted=body.counted, diff=body.counted - it["system_stock"], note=body.note, counted_by=u["full_name"], counted_at=now_iso())
            break
    else:
        raise HTTPException(404, "Material tidak termasuk dalam sesi opname ini")
    await db.stock_opnames.update_one({"id": id}, {"$set": {"items": d["items"]}})
    return Opname(**d)


@router.post("/opnames/{id}/submit", response_model=Opname)
async def submit_opname(id: str, u: dict = WRITERS):
    d = await load(id)
    if d["status"] != "DRAFT":
        raise HTTPException(400, "Sesi tidak dalam status penghitungan")
    s = summary(d)
    if s.counted == 0:
        raise HTTPException(400, "Belum ada material yang dihitung")
    upd = {"status": "SUBMITTED", "submitted_by": u["full_name"], "submitted_at": now_iso(), "reject_note": ""}
    await db.stock_opnames.update_one({"id": id}, {"$set": upd})
    await audit(u, "OPNAME_SUBMIT", "opname", id, f"Ajukan {d['number']}: {s.counted}/{s.total} dihitung, {s.discrepancies} selisih")
    return Opname(**(d | upd))


@router.post("/opnames/{id}/reject", response_model=Opname)
async def reject_opname(id: str, body: OpnameDecision, u: dict = ADMIN):
    d = await load(id)
    if d["status"] != "SUBMITTED":
        raise HTTPException(400, "Hanya sesi berstatus Menunggu Persetujuan yang dapat dikembalikan")
    upd = {"status": "DRAFT", "reject_note": body.note}
    await db.stock_opnames.update_one({"id": id}, {"$set": upd})
    await audit(u, "OPNAME_REJECT", "opname", id, f"Kembalikan {d['number']} untuk hitung ulang: {body.note}")
    return Opname(**(d | upd))


@router.post("/opnames/{id}/approve", response_model=Opname)
async def approve_opname(id: str, body: OpnameDecision, u: dict = ADMIN):
    d = await load(id)
    if d["status"] != "SUBMITTED":
        raise HTTPException(400, "Sesi belum diajukan atau sudah disetujui")
    changes = []
    for it in d["items"]:
        if it.get("counted") is None or it["diff"] == 0:
            continue
        m = await db.materials.find_one({"id": it["material_id"]}, {"_id": 0})
        if not m:
            continue
        before = m.get("stock", 0)
        after = max(before + it["diff"], 0)  # apply delta so movements after the snapshot are preserved
        await db.materials.update_one({"id": m["id"]}, {"$set": {"stock": after, "updated_at": now_iso()}})
        await add_move(m["id"], "OPNAME", d["number"], max(it["diff"], 0), max(-it["diff"], 0), after, u["full_name"],
                       f"Penyesuaian stock opname (fisik {fmt_num(it['counted'])}, sistem {fmt_num(it['system_stock'])})")
        changes.append({"stockcode": it["stockcode"], "before": before, "after": after, "diff": it["diff"]})
    upd = {"status": "APPROVED", "approved_by": u["full_name"], "approved_at": now_iso(), "approval_note": body.note}
    await db.stock_opnames.update_one({"id": id}, {"$set": upd})
    await audit(u, "OPNAME_APPROVE", "opname", id, f"Setujui & sesuaikan stok {d['number']}: {len(changes)} material disesuaikan. {body.note}",
                None, {"adjustments": changes})
    return Opname(**(d | upd))


@router.get("/opnames/{id}/export")
async def export_opname(id: str, fmt: str = "pdf", paper: str = "A4L", only_diff: bool = False, u: dict = ANY):
    d = await load(id)
    status_label = {"DRAFT": "Penghitungan", "SUBMITTED": "Menunggu Persetujuan", "APPROVED": "Disetujui"}[d["status"]]
    hdr = ["No", "Stockcode", "Nama Material", "Lokasi", "Satuan", "Stok Sistem", "Stok Fisik", "Selisih", "Keterangan", "Dihitung Oleh"]
    items = [i for i in d["items"] if not only_diff or (i.get("counted") is not None and i["diff"] != 0)]
    rows = [[n + 1, i["stockcode"], i["name"], i["location"], i["unit"], fmt_num(i["system_stock"]),
             "-" if i.get("counted") is None else fmt_num(i["counted"]),
             "-" if i.get("counted") is None else (f"+{fmt_num(i['diff'])}" if i["diff"] > 0 else fmt_num(i["diff"])),
             i.get("note", ""), i.get("counted_by", "")] for n, i in enumerate(items)]
    b, files = await brand_ctx()
    title = f"LAPORAN SELISIH STOCK OPNAME {d['number']}"
    period = f"{d['title']} - Status: {status_label}"
    if fmt == "xlsx":
        data, mt, name = build_xlsx(b, title, period, hdr, rows), XLSX, f"{d['number']}.xlsx"
    else:
        data, mt, name = build_pdf(b, files, title, period, hdr, rows, paper, u["full_name"]), "application/pdf", f"{d['number']}.pdf"
    await audit(u, "EXPORT_REPORT", "opname", id, f"Export selisih {d['number']} ({fmt.upper()})")
    return Response(data, media_type=mt, headers={"Content-Disposition": f'attachment; filename="{name}"'})
