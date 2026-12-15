"""Local-first file storage with optional Emergent Object Storage cloud backup."""

import asyncio
import logging
import os
import uuid
from pathlib import Path

import requests
from fastapi import HTTPException, UploadFile

from lib.auth import now_iso
from lib.db import db

logger = logging.getLogger(__name__)
UPLOAD_DIR = Path(__file__).parent.parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
MAX_BYTES = 15 * 1024 * 1024
APP_NAME = "sigapra"
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
_storage_key: str | None = None


def _init(force: bool = False) -> str:
    global _storage_key
    if _storage_key and not force:
        return _storage_key
    r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": os.environ.get("EMERGENT_LLM_KEY")}, timeout=30)
    r.raise_for_status()
    _storage_key = r.json()["storage_key"]
    return _storage_key


def _put(path: str, data: bytes, ct: str) -> str:
    for attempt in (0, 1):
        r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": _init(force=attempt == 1), "Content-Type": ct},
                         data=data, timeout=120)
        if r.status_code == 404 and attempt == 0:
            continue
        r.raise_for_status()
        return r.json()["path"]
    raise RuntimeError("upload failed")


def _get(path: str) -> bytes:
    r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": _init()}, timeout=60)
    r.raise_for_status()
    return r.content


async def cloud_enabled() -> bool:
    s = await db.settings.find_one({"id": "branding"})
    return bool(s and s.get("cloud_backup_enabled"))


async def backup_file(rec: dict, data: bytes) -> str | None:
    try:
        path = await asyncio.to_thread(_put, f"{APP_NAME}/{rec['kind']}/{rec['local_name']}", data, rec["content_type"])
        await db.files.update_one({"id": rec["id"]}, {"$set": {"cloud_path": path}})
        return path
    except Exception as exc:
        logger.warning("cloud backup failed for %s: %s", rec["id"], exc)
        await db.settings.update_one({"id": "branding"}, {"$set": {"last_backup_error": str(exc)[:200]}})
        return None


async def save_bytes(data: bytes, filename: str, content_type: str, kind: str, user_id: str = "") -> dict:
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Ukuran file maksimal 15MB")
    fid = str(uuid.uuid4())
    ext = Path(filename or "file").suffix.lower()[:10]
    local_name = f"{fid}{ext}"
    (UPLOAD_DIR / local_name).write_bytes(data)
    rec = {"id": fid, "filename": filename or local_name, "content_type": content_type or "application/octet-stream",
           "size": len(data), "kind": kind, "local_name": local_name, "cloud_path": "", "uploaded_by": user_id,
           "created_at": now_iso(), "is_deleted": False}
    await db.files.insert_one(dict(rec))
    if await cloud_enabled():
        rec["cloud_path"] = await backup_file(rec, data) or ""
    return rec


async def save_upload(file: UploadFile, kind: str, user_id: str = "") -> dict:
    data = await file.read()
    return await save_bytes(data, file.filename or "file", file.content_type or "", kind, user_id)


async def read_file(fid: str) -> tuple[dict, bytes]:
    rec = await db.files.find_one({"id": fid, "is_deleted": False}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "File tidak ditemukan")
    p = UPLOAD_DIR / rec["local_name"]
    if p.exists():
        return rec, p.read_bytes()
    if rec.get("cloud_path"):
        data = await asyncio.to_thread(_get, rec["cloud_path"])
        p.write_bytes(data)  # restore local copy from cloud backup
        return rec, data
    raise HTTPException(404, "File fisik tidak ditemukan")


def local_bytes(fid: str | None, recs: dict) -> bytes | None:
    rec = recs.get(fid or "")
    if not rec:
        return None
    p = UPLOAD_DIR / rec["local_name"]
    return p.read_bytes() if p.exists() else None
