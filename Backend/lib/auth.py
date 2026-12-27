"""Auth, RBAC dependencies, audit helper and shared time utilities."""

import os
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import jwt
from fastapi import Depends, HTTPException, Request
from passlib.context import CryptContext

from lib.db import db

pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")
SECRET = os.environ.get("JWT_SECRET", "sigapra-dev-secret")
COOKIE = "sigapra_session"
TZ = ZoneInfo(os.environ.get("APP_TZ", "Asia/Pontianak"))
ROLE_LABEL = {"admin": "Admin Logistik", "operator": "Operator Gudang", "viewer": "Viewer / Manajemen"}

SESSION_HOURS = int(os.environ.get("SESSION_HOURS", "12"))
IDLE_TIMEOUT_MINUTES = int(os.environ.get("IDLE_TIMEOUT_MINUTES", "0"))  # 0 = nonaktif, mis. 30 untuk aktifkan


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def range_bounds(start: str | None, end: str | None) -> dict:
    """Local (WIB) YYYY-MM-DD bounds -> Mongo filter on ISO-UTC created_at."""
    q: dict = {}
    if start:
        q["$gte"] = datetime.fromisoformat(start).replace(tzinfo=TZ).astimezone(timezone.utc).isoformat()
    if end:
        e = datetime.fromisoformat(end).replace(tzinfo=TZ) + timedelta(days=1)
        q["$lt"] = e.astimezone(timezone.utc).isoformat()
    return {"created_at": q} if q else {}


def fmt_local(iso: str) -> str:
    try:
        return datetime.fromisoformat(iso).astimezone(TZ).strftime("%d/%m/%Y %H:%M")
    except Exception:
        return iso


def hash_pw(p: str) -> str:
    return pwd.hash(p)


def verify_pw(p: str, h: str) -> bool:
    try:
        return pwd.verify(p, h)
    except Exception:
        return False


def make_token(
    uid: str,
    days: int | None = None,
    hours: int | None = None,
    minutes: int | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    if minutes is not None:
        exp = now + timedelta(minutes=minutes)
    elif hours is not None:
        exp = now + timedelta(hours=hours)
    elif days is not None:
        exp = now + timedelta(days=days)
    else:
        exp = now + timedelta(hours=SESSION_HOURS)

    return jwt.encode({"sub": uid, "iat": int(now.timestamp()), "exp": exp}, SECRET, algorithm="HS256")


async def current_user(request: Request) -> dict:
    tok = request.cookies.get(COOKIE)
    if not tok:
        raise HTTPException(401, "Belum login")
    try:
        uid = jwt.decode(tok, SECRET, algorithms=["HS256"])["sub"]
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Sesi berakhir, silakan login ulang")
    except jwt.PyJWTError:
        raise HTTPException(401, "Sesi tidak valid")

    u = await db.users.find_one({"id": uid, "active": True}, {"_id": 0})
    if not u:
        raise HTTPException(401, "Akun tidak aktif")

    now = datetime.now(timezone.utc)
    if IDLE_TIMEOUT_MINUTES > 0 and u.get("last_seen_at"):
        try:
            last_seen = datetime.fromisoformat(u["last_seen_at"])
            if last_seen.tzinfo is None:
                last_seen = last_seen.replace(tzinfo=timezone.utc)
            if now - last_seen > timedelta(minutes=IDLE_TIMEOUT_MINUTES):
                raise HTTPException(401, "Sesi berakhir karena tidak ada aktivitas")
        except HTTPException:
            raise
        except Exception:
            pass

    await db.users.update_one({"id": uid}, {"$set": {"last_seen_at": now.isoformat()}})
    return u


def require(*roles: str):
    async def dep(u: dict = Depends(current_user)) -> dict:
        if u["role"] not in roles:
            raise HTTPException(403, "Akses ditolak untuk peran Anda")
        return u

    return dep


ANY = Depends(current_user)
WRITERS = Depends(require("admin", "operator"))
ADMIN = Depends(require("admin"))


async def audit(user: dict | None, action: str, entity: str, entity_id: str = "", detail: str = "",
                before=None, after=None) -> None:
    await db.audit_logs.insert_one({
        "id": str(uuid.uuid4()),
        "created_at": now_iso(),
        "user_id": (user or {}).get("id", ""),
        "user_name": (user or {}).get("full_name", "Sistem"),
        "role": ROLE_LABEL.get((user or {}).get("role", ""), "Sistem"),
        "action": action,
        "entity": entity,
        "entity_id": entity_id,
        "detail": detail,
        "before": before,
        "after": after,
    })