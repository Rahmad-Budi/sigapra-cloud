import re

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.responses import Response

from lib.auth import ADMIN, ANY, WRITERS, audit, current_user, range_bounds
from lib.db import db
from lib.storage import backup_file, read_file, save_upload
from models.schemas import AuditLog, BackupStatus, Branding, FileOut
from models.schemas import AuditLog, BackupStatus, Branding, FileOut, Message

router = APIRouter()
SLOTS = {"app_logo": "app_logo_id", "unit_logo": "unit_logo_id", "favicon": "favicon_id"}


async def get_branding() -> Branding:
    s = await db.settings.find_one({"id": "branding"}, {"_id": 0}) or {}
    return Branding(**{k: v for k, v in s.items() if k in Branding.model_fields})


@router.get("/settings/branding", response_model=Branding)
async def branding():
    return await get_branding()


@router.put("/settings/branding", response_model=Branding)
async def update_branding(body: Branding, u: dict = ADMIN):
    before = (await get_branding()).model_dump()
    await db.settings.update_one({"id": "branding"}, {"$set": body.model_dump()}, upsert=True)
    changed = {k: v for k, v in body.model_dump().items() if before.get(k) != v}
    await audit(u, "UPDATE_SETTINGS", "settings", "branding", f"Ubah branding: {', '.join(changed) or '-'}",
                {k: before[k] for k in changed}, changed)
    return body


@router.post("/settings/branding/upload/{slot}", response_model=Branding)
async def upload_branding(slot: str, file: UploadFile = File(...), u: dict = ADMIN):
    if slot not in SLOTS:
        raise HTTPException(400, "Slot tidak valid")
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(400, "File harus berupa gambar")
    rec = await save_upload(file, "branding", u["id"])
    await db.settings.update_one({"id": "branding"}, {"$set": {SLOTS[slot]: rec["id"]}}, upsert=True)
    await audit(u, "UPDATE_SETTINGS", "settings", "branding", f"Upload {slot}: {rec['filename']}")
    return await get_branding()


@router.post("/files", response_model=FileOut)
async def upload_file(file: UploadFile = File(...), kind: str = "evidence", u: dict = WRITERS):
    if kind not in ("evidence", "material"):
        raise HTTPException(400, "Jenis file tidak valid")
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(400, "Hanya file gambar yang diizinkan")
    return FileOut(**await save_upload(file, kind, u["id"]))


@router.get("/files/{id}")
async def get_file(id: str, request: Request):
    rec, data = await read_file(id)
    if rec["kind"] != "branding":
        await current_user(request)
    disp = "inline" if rec["content_type"].startswith("image/") else f'attachment; filename="{rec["filename"]}"'
    return Response(data, media_type=rec["content_type"], headers={"Content-Disposition": disp, "Cache-Control": "private, max-age=3600"})


@router.get("/audit-logs", response_model=list[AuditLog])
async def audit_logs(start: str = "", end: str = "", action: str = "", q: str = "", _: dict = ANY):
    f = range_bounds(start or None, end or None)
    if action:
        f["action"] = action
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        f["$or"] = [{"user_name": rx}, {"detail": rx}, {"entity": rx}]
    docs = await db.audit_logs.find(f, {"_id": 0}).sort("created_at", -1).to_list(3000)
    return [AuditLog(**d) for d in docs]


@router.delete("/audit-logs", response_model=Message)
async def delete_audit_logs(
    start: str = "",
    end: str = "",
    action: str = "",
    q: str = "",
    clear_all: bool = False,
    u: dict = ADMIN,
):
    has_filter = any([start, end, action, q])
    if not clear_all and not has_filter:
        raise HTTPException(400, "Pilih filter atau aktifkan hapus semua log")

    f: dict = {}
    if not clear_all:
        f = range_bounds(start or None, end or None)
        if action:
            f["action"] = action
        if q:
            rx = {"$regex": re.escape(q), "$options": "i"}
            f["$or"] = [{"user_name": rx}, {"detail": rx}, {"entity": rx}]

    total = await db.audit_logs.count_documents(f)
    if total == 0:
        return Message(message="Tidak ada entri log yang cocok untuk dihapus")

    await db.audit_logs.delete_many(f)
    scope = "semua log" if clear_all else "log terfilter"
    await audit(
        u,
        "CLEAR_AUDIT_LOGS",
        "audit",
        "bulk",
        f"Menghapus {total} entri {scope}",
        {"deleted_count": total, "clear_all": clear_all, "start": start, "end": end, "action": action, "q": q},
        None,
    )
    return Message(message=f"{total} entri log berhasil dihapus")


@router.get("/settings/backup", response_model=BackupStatus)
async def backup_status(_: dict = ADMIN):
    s = await db.settings.find_one({"id": "branding"}) or {}
    total = await db.files.count_documents({"is_deleted": False})
    done = await db.files.count_documents({"is_deleted": False, "cloud_path": {"$ne": ""}})
    return BackupStatus(enabled=bool(s.get("cloud_backup_enabled")), total=total, backed_up=done, last_error=s.get("last_backup_error", ""))


@router.post("/settings/backup/run", response_model=BackupStatus)
async def run_backup(u: dict = ADMIN):
    await db.settings.update_one({"id": "branding"}, {"$set": {"last_backup_error": ""}})
    pending = await db.files.find({"is_deleted": False, "cloud_path": ""}, {"_id": 0}).to_list(2000)
    ok = 0
    for rec in pending:
        try:
            _, data = await read_file(rec["id"])
        except HTTPException:
            continue
        if await backup_file(rec, data):
            ok += 1
    await audit(u, "CLOUD_BACKUP", "settings", "files", f"Backup ke cloud: {ok}/{len(pending)} file")
    return await backup_status(u)
