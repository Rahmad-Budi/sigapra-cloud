"""Idempotent first-boot seed: super admin, demo users, branding defaults, sample materials + transactions."""

import logging
import uuid
from datetime import datetime, timedelta, timezone

from lib.auth import hash_pw, now_iso
from lib.db import db
from models.schemas import Branding, TxIn, TxItemIn

logger = logging.getLogger(__name__)

USERS = [
    ("superadmin", "Sigapra@2026", "Super Administrator", "Super Admin / Admin Logistik", "admin"),
    ("operator1", "Operator@2026", "Budi Santoso", "Operator Gudang", "operator"),
    ("viewer1", "Viewer@2026", "Rina Manajemen", "Manajemen / Teknisi", "viewer"),
]

MATERIALS = [
    ("300101001", "8901234500011", "Bearing SKF 6312-2Z", "6312-2Z/C3 - 60x130x31mm", "Mechanical", "GUDANG A", "RAK 01", "BIN A1", "PCS", 20, 10),
    ("300101002", "", "V-Belt Bando B-68", "B68 / 1727mm Li", "Mechanical", "GUDANG A", "RAK 01", "BIN A2", "PCS", 10, 8),
    ("300102010", "", "Filter Oli Mesin Caterpillar", "CAT 1R-0739", "Consumable", "GUDANG A", "RAK 02", "BIN B1", "PCS", 0, 12),
    ("300102011", "", "Filter Udara Donaldson", "P181052 Primary Element", "Consumable", "GUDANG A", "RAK 02", "BIN B2", "PCS", 8, 6),
    ("300102012", "", "Filter Solar Fleetguard", "FS1000 Fuel Water Separator", "Consumable", "GUDANG A", "RAK 02", "BIN B3", "PCS", 6, 10),
    ("300201005", "", "Kabel NYY 4x16mm2", "SUPREME 0.6/1kV", "Electrical", "GUDANG B", "RAK 01", "BIN C1", "METER", 300, 100),
    ("300201006", "", "MCB 3 Phase 63A", "Schneider iC60N C63", "Electrical", "GUDANG B", "RAK 01", "BIN C2", "PCS", 8, 4),
    ("300201007", "", "Kontaktor 3P 40A", "Schneider LC1D40AM7 220VAC", "Electrical", "GUDANG B", "RAK 02", "BIN C1", "PCS", 3, 4),
    ("300301002", "", "Pressure Gauge 0-10 bar", "WIKA 213.53 - Dia 100mm Glycerin", "Instrument", "GUDANG B", "RAK 03", "BIN D1", "PCS", 10, 3),
    ("300301003", "", "Thermocouple Type K", "Dia 6mm L=300mm, 0-1200C", "Instrument", "GUDANG B", "RAK 03", "BIN D2", "PCS", 2, 5),
    ("300401001", "", "Oli Mesin SAE 15W-40", "Shell Rimula R4 X - 209L", "Lubricant/Fuel", "GUDANG C", "RAK 01", "BIN E1", "DRUM", 11, 4),
    ("300401002", "", "Grease EP2", "Shell Gadus S2 V220 2 - 18kg", "Lubricant/Fuel", "GUDANG C", "RAK 01", "BIN E2", "KG", 42, 20),
    ("300501001", "", "Gasket Cylinder Head MTU", "MTU 16V4000 P/N 5410160120", "Spare Part", "GUDANG A", "RAK 03", "BIN B2", "SET", 5, 2),
]

# (days ago, type, subtype, wo, recipient, unit, [(stockcode, qty)])
TXS = [
    (6, "IN", "PO / Pengadaan", "PO-2026-0112", "PT Sumber Teknik", "Vendor", [("300101001", 10), ("300102011", 12)]),
    (5, "OUT", "Pemeliharaan", "WO-24051001", "Andi Pratama", "Har Mesin", [("300101001", 4), ("300401001", 2)]),
    (4, "OUT", "Pemeliharaan", "WO-24051007", "Dedi Kurniawan", "Har Mesin", [("300102012", 2), ("300101002", 3)]),
    (3, "LOAN", "Peminjaman Perbaikan", "WO-24051015", "Yusuf Hidayat", "Har Instrumen", [("300301002", 1)]),
    (2, "IN", "Transfer Antar Unit", "TRF/UPK/0425", "ULPLTD Siantan", "Unit Transfer", [("300201005", 100)]),
    (1, "OUT", "Operasi", "WO-24051022", "Rahmat Hidayat", "Operator Shift B", [("300201005", 50), ("300201006", 1)]),
    (0, "OUT", "Pemeliharaan", "WO-24051030", "Andi Pratama", "Har Mesin", [("300401002", 6), ("300401001", 1)]),
]


async def seed() -> None:
    from routers.materials import add_move
    from routers.transactions import commit_tx

    if not await db.settings.find_one({"id": "branding"}):
        await db.settings.insert_one({"id": "branding"} | Branding().model_dump())
    if await db.users.count_documents({}) == 0:
        for uname, pw, name, title, role in USERS:
            await db.users.insert_one({"id": str(uuid.uuid4()), "username": uname, "full_name": name, "job_title": title,
                                       "nip": "", "phone": "", "role": role, "active": True,
                                       "password_hash": hash_pw(pw), "created_at": now_iso()})
        logger.info("Seeded default users (superadmin / Sigapra@2026)")
    if await db.materials.count_documents({}) == 0:
        admin = await db.users.find_one({"username": "superadmin"}, {"_id": 0})
        opening = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
        ids = {}
        for sc, bc, name, spec, cat, wh, rk, bn, unit, stock, mn in MATERIALS:
            mid = str(uuid.uuid4())
            ids[sc] = mid
            await db.materials.insert_one({"id": mid, "stockcode": sc, "barcode": bc, "name": name, "spec": spec, "category": cat,
                                           "warehouse": wh, "rack": rk, "bin": bn, "unit": unit, "stock": stock, "min_stock": mn,
                                           "photo_id": None, "created_at": opening, "updated_at": opening})
            await add_move(mid, "OPENING", "SALDO AWAL", stock, 0, stock, admin["full_name"], "Saldo awal migrasi", opening)
        operator = await db.users.find_one({"username": "operator1"}, {"_id": 0}) or admin
        for ago, typ, sub, wo, rec, unit, items in TXS:
            when = (datetime.now(timezone.utc) - timedelta(days=ago, hours=1 if ago == 0 else 0)).isoformat()
            body = TxIn(type=typ, subtype=sub, wo_number=wo, recipient=rec, unit_dept=unit, purpose=f"{sub} rutin",
                        items=[TxItemIn(material_id=ids[sc], qty=q) for sc, q in items])
            await commit_tx(body, operator, when)
        logger.info("Seeded sample materials and transactions")
    # Loans recorded before due dates existed get a 2-day deadline (keeps the demo overdue badge meaningful).
    async for t in db.transactions.find({"type": "LOAN", "$or": [{"due_date": {"$exists": False}}, {"due_date": ""}]}, {"_id": 0, "id": 1, "created_at": 1}):
        due = (datetime.fromisoformat(t["created_at"]) + timedelta(days=2)).strftime("%Y-%m-%d")
        await db.transactions.update_one({"id": t["id"]}, {"$set": {"due_date": due}})
