import re
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, HTTPException
from lib.auth import ADMIN, ANY, ROLE_LABEL, TZ, WRITERS, audit, now_iso, range_bounds
from lib.db import db
from models.schemas import CategoryCount, ChartPoint, Dashboard, Today, Transaction, TxIn, TxItemIn, WoCheck
from routers.materials import add_move, find_materials, stock_status, to_material

router = APIRouter()
PREFIX = {"IN": "BM", "OUT": "BK", "LOAN": "PJ"}
KIND = {"IN": "IN", "OUT": "OUT", "LOAN": "LOAN"}


async def wo_matches(wo: str) -> list[dict]:
    rx = {"$regex": f"^{re.escape(wo.strip())}$", "$options": "i"}
    return await db.transactions.find({"wo_number": rx, "type": {"$in": ["OUT", "LOAN"]}}, {"_id": 0}).sort("created_at", -1).to_list(20)


async def commit_tx(body: TxIn, user: dict, when: str | None = None) -> dict:
    when = when or now_iso()
    merged: dict[str, float] = {}
    for it in body.items:
        merged[it.material_id] = merged.get(it.material_id, 0) + it.qty
    mats = {}
    for mid, qty in merged.items():
        m = await db.materials.find_one({"id": mid, "deleted": {"$ne": True}}, {"_id": 0})
        if not m:
            raise HTTPException(404, f"Material {mid} tidak ditemukan")
        if body.type != "IN" and qty > m.get("stock", 0):
            raise HTTPException(400, f"Stok {m['stockcode']} tidak cukup (tersedia {m.get('stock', 0):g} {m['unit']})")
        mats[mid] = m
    local_date = datetime.fromisoformat(when).astimezone(TZ).strftime("%Y%m%d")
    tx_id = str(uuid.uuid4())
    number = f"{PREFIX[body.type]}-{local_date}-{uuid.uuid4().hex[:5].upper()}"
    items = []
    for mid, qty in merged.items():
        m = mats[mid]
        before = m.get("stock", 0)
        after = before + qty if body.type == "IN" else before - qty
        await db.materials.update_one({"id": mid}, {"$set": {"stock": after, "updated_at": when}})
        await add_move(mid, KIND[body.type], f"{number} / {body.wo_number}", qty if body.type == "IN" else 0,
                       0 if body.type == "IN" else qty, after, user["full_name"], f"{body.subtype} - {body.recipient}", when)
        items.append({"material_id": mid, "stockcode": m["stockcode"], "name": m["name"], "unit": m["unit"],
                      "qty": qty, "stock_before": before, "stock_after": after})
    doc = body.model_dump(exclude={"items"}) | {
        "id": tx_id, "number": number, "items": items, "officer_id": user["id"], "officer_name": user["full_name"],
        "officer_role": ROLE_LABEL.get(user["role"], ""), "loan_status": "ACTIVE" if body.type == "LOAN" else "",
        "created_at": when}
    await db.transactions.insert_one(dict(doc))
    await audit(user, "TRANSACTION", "transaction", tx_id, f"{number} ({body.type}/{body.subtype}) WO {body.wo_number} - {len(items)} item",
                None, {"items": [{"stockcode": i["stockcode"], "qty": i["qty"], "before": i["stock_before"], "after": i["stock_after"]} for i in items]})
    return doc


@router.get("/transactions/check-wo", response_model=WoCheck)
async def check_wo(wo: str, _: dict = ANY):
    if not wo.strip():
        return WoCheck(exists=False, matches=[])
    found = await wo_matches(wo)
    return WoCheck(exists=bool(found), matches=[Transaction(**t) for t in found])


@router.post("/transactions", response_model=Transaction)
async def create_tx(body: TxIn, u: dict = WRITERS):
    if body.type == "LOAN":
        if not body.due_date:
            raise HTTPException(400, "Batas waktu pengembalian wajib diisi untuk peminjaman")
        if body.due_date < datetime.now(TZ).strftime("%Y-%m-%d"):
            raise HTTPException(400, "Batas waktu pengembalian tidak boleh sebelum hari ini")
    else:
        body.due_date = ""
    if body.type in ("OUT", "LOAN"):
        dup = await wo_matches(body.wo_number)
        if dup:
            if u["role"] != "admin":
                raise HTTPException(409, f"No. WO {body.wo_number} sudah pernah digunakan ({dup[0]['number']}). Hubungi Admin Logistik untuk override.")
            if len(body.override_reason.strip()) < 5:
                raise HTTPException(409, "No. WO duplikat: alasan override wajib diisi (min. 5 karakter)")
    doc = await commit_tx(body, u)
    if body.override_reason.strip() and body.type in ("OUT", "LOAN"):
        await audit(u, "WO_OVERRIDE", "transaction", doc["id"], f"Override WO duplikat {body.wo_number}: {body.override_reason}")
    return Transaction(**doc)


@router.get("/transactions", response_model=list[Transaction])
async def list_tx(start: str = "", end: str = "", type: str = "", q: str = "", _: dict = ANY):
    f = range_bounds(start or None, end or None)
    if type:
        f["type"] = type
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        f["$or"] = [{"wo_number": rx}, {"number": rx}, {"recipient": rx}, {"items.stockcode": rx}, {"items.name": rx}]
    docs = await db.transactions.find(f, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return [Transaction(**d) for d in docs]


@router.get("/transactions/{id}", response_model=Transaction)
async def get_tx(id: str, _: dict = ANY):
    d = await db.transactions.find_one({"id": id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Transaksi tidak ditemukan")
    return Transaction(**d)


async def _rollback_and_delete_tx(tx_id: str, user: dict) -> bool:
    tx = await db.transactions.find_one({"id": tx_id}, {"_id": 0})
    if not tx:
        return False

    tx_type = tx.get("type")
    should_revert_stock = tx_type in ("IN", "OUT") or (
        tx_type == "LOAN" and tx.get("loan_status") == "ACTIVE"
    )

    if should_revert_stock:
        for item in tx.get("items", []):
            mid = item.get("material_id")
            qty = float(item.get("qty", 0))
            if not mid or qty <= 0:
                continue
            mat = await db.materials.find_one({"id": mid}, {"_id": 0})
            if mat:
                current_stock = float(mat.get("stock", 0))
                reverted = current_stock - qty if tx_type == "IN" else current_stock + qty
                reverted = max(0.0, reverted)
                await db.materials.update_one(
                    {"id": mid},
                    {"$set": {"stock": reverted, "updated_at": now_iso()}},
                )

    await db.bin_cards.delete_many({"tx_id": tx_id})
    await db.transactions.delete_one({"id": tx_id})
    await audit(
        user,
        "DELETE",
        "transaction",
        tx_id,
        f"Hapus transaksi {tx.get('number', tx_id)} ({tx_type})",
    )
    return True


@router.delete("/transactions/{id}")
async def delete_tx(id: str, admin: dict = ADMIN):
    ok = await _rollback_and_delete_tx(id, admin)
    if not ok:
        raise HTTPException(404, "Transaksi tidak ditemukan")
    return {"deleted": True, "id": id}


@router.delete("/transactions")
async def clear_all_tx(confirm: bool = False, admin: dict = ADMIN):
    if not confirm:
        raise HTTPException(400, "Konfirmasi diperlukan (confirm=true)")
    all_txs = await db.transactions.find({}, {"_id": 0, "id": 1}).to_list(5000)
    deleted_count = 0
    for t in all_txs:
        if await _rollback_and_delete_tx(t["id"], admin):
            deleted_count += 1
    return {"deleted_count": deleted_count}


@router.post("/transactions/{id}/return", response_model=Transaction)
async def return_loan(id: str, u: dict = WRITERS):
    d = await db.transactions.find_one({"id": id}, {"_id": 0})
    if not d or d["type"] != "LOAN":
        raise HTTPException(404, "Transaksi peminjaman tidak ditemukan")
    if d.get("loan_status") != "ACTIVE":
        raise HTTPException(400, "Peminjaman sudah dikembalikan")
    body = TxIn(type="IN", subtype="Pengembalian Pinjaman", wo_number=d["wo_number"], recipient=d["recipient"],
                unit_dept=d.get("unit_dept", ""), purpose=f"Pengembalian {d['number']}",
                items=[TxItemIn(material_id=i["material_id"], qty=i["qty"]) for i in d["items"]])
    doc = await commit_tx(body, u)
    await db.transactions.update_one({"id": id}, {"$set": {"loan_status": "RETURNED", "returned_at": doc["created_at"]}})
    return Transaction(**doc)


@router.get("/today", response_model=Today)
async def today(_: dict = ANY):
    return Today(today=datetime.now(TZ).strftime("%Y-%m-%d"))


@router.get("/dashboard", response_model=Dashboard)
async def dashboard(_: dict = ANY):
    mats = await find_materials()
    today = datetime.now(TZ).strftime("%Y-%m-%d")
    days = [(datetime.now(TZ) - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(13, -1, -1)]
    txs = await db.transactions.find(range_bounds(days[0], today), {"_id": 0}).to_list(5000)
    pts = {d: ChartPoint(date=d, masuk=0, keluar=0) for d in days}
    today_tx = 0
    for t in txs:
        d = datetime.fromisoformat(t["created_at"]).astimezone(TZ).strftime("%Y-%m-%d")
        if d == today:
            today_tx += 1
        qty = sum(i["qty"] for i in t["items"])
        if d in pts:
            if t["type"] == "IN":
                pts[d].masuk += qty
            else:
                pts[d].keluar += qty
    cats: dict[str, int] = {}
    for m in mats:
        cats[m.category] = cats.get(m.category, 0) + 1
    alerts = sorted([m for m in mats if m.status != "SAFE"], key=lambda m: (m.status != "CRITICAL", m.stock))
    recent = await db.transactions.find({}, {"_id": 0}).sort("created_at", -1).to_list(6)
    loans = await db.transactions.find({"type": "LOAN", "loan_status": "ACTIVE"}, {"_id": 0}).sort("due_date", 1).to_list(50)
    return Dashboard(
        today=today, overdue_loans=sum(1 for t in loans if t.get("due_date") and t["due_date"] < today),
        loans=[Transaction(**t) for t in loans],
        total_skus=len(mats), low_count=sum(m.status == "LOW" for m in mats), critical_count=sum(m.status == "CRITICAL" for m in mats),
        today_tx=today_tx, active_loans=await db.transactions.count_documents({"type": "LOAN", "loan_status": "ACTIVE"}),
        chart=list(pts.values()), categories=[CategoryCount(name=k, count=v) for k, v in cats.items()],
        alerts=alerts[:8], recent=[Transaction(**t) for t in recent])


_ = (timezone, stock_status, to_material)