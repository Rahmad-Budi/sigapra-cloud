"""Local-cache + Cloudflare R2 object storage for SIGAPRA."""

import asyncio
import logging
import os
import uuid
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException, UploadFile

from lib.auth import now_iso
from lib.db import db

logger = logging.getLogger(__name__)
UPLOAD_DIR = Path(__file__).parent.parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
MAX_BYTES = 15 * 1024 * 1024
APP_NAME = "sigapra"

R2_ENDPOINT = (os.environ.get("R2_ENDPOINT") or "").strip()
R2_ACCESS_KEY_ID = (os.environ.get("R2_ACCESS_KEY_ID") or "").strip()
R2_SECRET_ACCESS_KEY = (os.environ.get("R2_SECRET_ACCESS_KEY") or "").strip()
R2_BUCKET = (os.environ.get("R2_BUCKET") or "").strip()
R2_PUBLIC_BASE_URL = (os.environ.get("R2_PUBLIC_BASE_URL") or "").strip().rstrip("/")

_s3_client = None


def r2_configured() -> bool:
    return bool(R2_ENDPOINT and R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY and R2_BUCKET)


def _get_r2_client():
    global _s3_client
    if not r2_configured():
        raise RuntimeError("Konfigurasi Cloudflare R2 belum lengkap di environment variables")
    if _s3_client is None:
        _s3_client = boto3.client(
            "s3",
            endpoint_url=R2_ENDPOINT,
            aws_access_key_id=R2_ACCESS_KEY_ID,
            aws_secret_access_key=R2_SECRET_ACCESS_KEY,
            region_name="auto",
            config=Config(signature_version="s3v4", retries={"max_attempts": 3, "mode": "standard"}),
        )
    return _s3_client


def _object_key(rec: dict) -> str:
    return f"{APP_NAME}/{rec['kind']}/{rec['local_name']}"


def _put_r2(key: str, data: bytes, content_type: str) -> str:
    client = _get_r2_client()
    client.put_object(
        Bucket=R2_BUCKET,
        Key=key,
        Body=data,
        ContentType=content_type or "application/octet-stream",
    )
    return key


def _get_r2(key: str) -> bytes:
    client = _get_r2_client()
    resp = client.get_object(Bucket=R2_BUCKET, Key=key)
    return resp["Body"].read()


def build_public_url(cloud_path: str | None) -> str | None:
    if not cloud_path or not R2_PUBLIC_BASE_URL:
        return None
    return f"{R2_PUBLIC_BASE_URL}/{cloud_path.lstrip('/')}"


async def cloud_enabled() -> bool:
    if not r2_configured():
        return False
    s = await db.settings.find_one({"id": "branding"})
    return bool(s and s.get("cloud_backup_enabled"))


async def backup_file(rec: dict, data: bytes) -> str | None:
    if not r2_configured():
        msg = "R2 env belum diatur"
        await db.settings.update_one({"id": "branding"}, {"$set": {"last_backup_error": msg}})
        return None
    key = _object_key(rec)
    try:
        saved_key = await asyncio.to_thread(_put_r2, key, data, rec.get("content_type") or "")
        public_url = build_public_url(saved_key)
        update_doc = {"cloud_path": saved_key, "storage_provider": "r2"}
        if public_url:
            update_doc["cloud_url"] = public_url
        await db.files.update_one({"id": rec["id"]}, {"$set": update_doc})
        await db.settings.update_one({"id": "branding"}, {"$set": {"last_backup_error": ""}})
        return saved_key
    except (BotoCoreError, ClientError, Exception) as exc:
        logger.warning("R2 backup failed for %s: %s", rec["id"], exc)
        await db.settings.update_one({"id": "branding"}, {"$set": {"last_backup_error": str(exc)[:200]}})
        return None


async def save_bytes(data: bytes, filename: str, content_type: str, kind: str, user_id: str = "") -> dict:
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Ukuran file maksimal 15MB")
    fid = str(uuid.uuid4())
    ext = Path(filename or "file").suffix.lower()[:10]
    local_name = f"{fid}{ext}"
    (UPLOAD_DIR / local_name).write_bytes(data)

    rec = {
        "id": fid,
        "filename": filename or local_name,
        "content_type": content_type or "application/octet-stream",
        "size": len(data),
        "kind": kind,
        "local_name": local_name,
        "cloud_path": "",
        "cloud_url": "",
        "storage_provider": "local",
        "uploaded_by": user_id,
        "created_at": now_iso(),
        "is_deleted": False,
    }
    await db.files.insert_one(dict(rec))

    if await cloud_enabled():
        key = await backup_file(rec, data)
        if key:
            rec["cloud_path"] = key
            rec["cloud_url"] = build_public_url(key) or ""
            rec["storage_provider"] = "r2"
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

    cloud_key = rec.get("cloud_path") or _object_key(rec)
    if r2_configured():
        try:
            data = await asyncio.to_thread(_get_r2, cloud_key)
            p.write_bytes(data)
            if not rec.get("cloud_path"):
                await db.files.update_one({"id": fid}, {"$set": {"cloud_path": cloud_key, "storage_provider": "r2"}})
            return rec, data
        except Exception as exc:
            logger.warning("R2 restore failed for %s: %s", fid, exc)

    raise HTTPException(404, "File fisik tidak ditemukan")


def local_bytes(fid: str | None, recs: dict) -> bytes | None:
    rec = recs.get(fid or "")
    if not rec:
        return None
    p = UPLOAD_DIR / rec["local_name"]
    return p.read_bytes() if p.exists() else None