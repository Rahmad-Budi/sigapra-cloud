import uuid

from fastapi import APIRouter, HTTPException, Response

from lib.auth import ADMIN, ANY, COOKIE, SESSION_HOURS, audit, hash_pw, make_token, now_iso, verify_pw
from lib.db import db
from models.schemas import LoginIn, Message, PasswordChange, ProfileUpdate, UserCreate, UserOut, UserUpdate
from pathlib import Path
from fastapi import APIRouter, File, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from lib.storage import backup_file, r2_configured, read_file, save_bytes

router = APIRouter()

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"
ALLOWED_AVATAR_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
MAX_AVATAR_BYTES = 2 * 1024 * 1024


def out(u: dict) -> UserOut:
    return UserOut(**u)


def _norm_photo_id(val: str | None) -> str | None:
    if val is None:
        return None
    cleaned = val.strip()
    return cleaned or None


@router.post("/auth/login", response_model=UserOut)
async def login(body: LoginIn, response: Response):
    u = await db.users.find_one({"username": body.username.strip().lower()}, {"_id": 0})
    if not u or not u.get("active", True) or not verify_pw(body.password, u["password_hash"]):
        raise HTTPException(401, "Username atau password salah")
    hours = SESSION_HOURS if body.remember else max(1, SESSION_HOURS // 2)
    await db.users.update_one({"id": u["id"]}, {"$set": {"last_seen_at": now_iso()}})
    token = make_token(u["id"], hours=hours)
    response.set_cookie(
        key=COOKIE,
        value=token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
        max_age=hours * 3600,
    )
    await audit(
        u,
        "LOGIN",
        "auth",
        u["id"],
        f"Login {u['username']}" + (" (ingat saya)" if body.remember else ""),
    )
    return out(u)


@router.post("/auth/logout", response_model=Message)
async def logout(response: Response):
    response.delete_cookie(COOKIE, path="/")
    return Message(message="ok")


@router.get("/auth/me", response_model=UserOut)
async def me(u: dict = ANY):
    return out(u)


@router.put("/auth/profile", response_model=UserOut)
async def update_profile(body: ProfileUpdate, u: dict = ANY):
    uname = body.username.strip().lower()
    if uname != u["username"] and await db.users.find_one({"username": uname}):
        raise HTTPException(409, "Username sudah dipakai")
    data = body.model_dump() | {"username": uname}
    if body.photo_id is None:
        data.pop("photo_id", None)
    else:
        data["photo_id"] = _norm_photo_id(body.photo_id)
    before = {k: u.get(k) for k in data}
    await db.users.update_one({"id": u["id"]}, {"$set": data})
    await audit(u, "UPDATE_PROFILE", "user", u["id"], "Memperbarui profil", before, data)
    return out(u | data)


@router.post("/auth/profile/photo", response_model=dict)
async def upload_profile_photo(file: UploadFile = File(...), u: dict = ANY):
    ext = ALLOWED_AVATAR_TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(400, "Format harus JPG, PNG, atau WebP")

    content = await file.read()
    if len(content) > MAX_AVATAR_BYTES:
        raise HTTPException(400, "Ukuran foto maksimal 2 MB")

    filename = file.filename or f"avatar_{u['id']}{ext}"
    rec = await save_bytes(content, filename, file.content_type or "image/jpeg", "avatar", u["id"])

    if r2_configured() and not rec.get("cloud_path"):
        await backup_file(rec, content)

    await db.users.update_one({"id": u["id"]}, {"$set": {"photo_id": rec["id"]}})
    await audit(u, "UPDATE_PROFILE_PHOTO", "user", u["id"], "Mengunggah foto profil", None, {"photo_id": rec["id"]})
    return {"id": rec["id"], "photo_id": rec["id"]}


@router.get("/auth/profile/photo/{file_id}")
async def get_profile_photo(file_id: str):
    rec, data = await read_file(file_id)
    return Response(
        data,
        media_type=rec.get("content_type") or "image/jpeg",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.delete("/auth/profile/photo", response_model=Message)
async def delete_profile_photo(u: dict = ANY):
    old_id = _norm_photo_id(u.get("photo_id"))
    await db.users.update_one({"id": u["id"]}, {"$set": {"photo_id": None}})
    if old_id:
        await db.files.update_one({"id": old_id}, {"$set": {"is_deleted": True}})
        await audit(u, "DELETE_PROFILE_PHOTO", "user", u["id"], "Menghapus foto profil", {"photo_id": old_id}, None)
    return Message(message="Foto profil dihapus")


@router.put("/auth/password", response_model=Message)
async def change_password(body: PasswordChange, u: dict = ANY):
    if not verify_pw(body.current_password, u["password_hash"]):
        raise HTTPException(400, "Password lama salah")
    await db.users.update_one({"id": u["id"]}, {"$set": {"password_hash": hash_pw(body.new_password)}})
    await audit(u, "CHANGE_PASSWORD", "user", u["id"], "Mengganti password")
    return Message(message="Password berhasil diganti")


@router.get("/users", response_model=list[UserOut])
async def list_users(include_inactive: bool = False, _: dict = ADMIN):
    query = {} if include_inactive else {"active": {"$ne": False}}
    return [out(x) for x in await db.users.find(query, {"_id": 0}).sort("created_at", 1).to_list(1000)]


@router.post("/users", response_model=UserOut)
async def create_user(body: UserCreate, admin: dict = ADMIN):
    uname = body.username.strip().lower()
    if await db.users.find_one({"username": uname}):
        raise HTTPException(409, "Username sudah dipakai")
    doc = body.model_dump(exclude={"password"}) | {
        "id": str(uuid.uuid4()),
        "username": uname,
        "photo_id": _norm_photo_id(getattr(body, "photo_id", None)),
        "active": True,
        "password_hash": hash_pw(body.password),
        "created_at": now_iso(),
    }
    await db.users.insert_one(dict(doc))
    await audit(
        admin,
        "CREATE_USER",
        "user",
        doc["id"],
        f"Membuat akun {uname} ({body.role})",
        None,
        body.model_dump(exclude={"password"}),
    )
    return out(doc)


@router.delete("/users/{user_id}", response_model=Message)
async def delete_user(user_id: str, force: bool = False, admin: dict = ADMIN):
    if user_id == admin["id"]:
        raise HTTPException(400, "Tidak bisa menghapus akun sendiri")
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(404, "Akun tidak ditemukan")

    if target.get("role") == "admin" and target.get("active", True):
        active_admins = await db.users.count_documents({"role": "admin", "active": True})
        if active_admins <= 1:
            raise HTTPException(400, "Minimal harus ada 1 Admin Logistik aktif")

    has_tx = await db.transactions.count_documents({"$or": [{"created_by": user_id}, {"user_id": user_id}]}) > 0
    now = now_iso()

    if has_tx and not force:
        await db.users.update_one(
            {"id": user_id},
            {"$set": {"active": False, "archived_at": now, "archived_by": admin["id"]}},
        )
        await audit(admin, "ARCHIVE_USER", "user", user_id, f"Mengarsipkan akun {target['username']}", target, {"active": False})
        return Message(message="Akun memiliki riwayat transaksi, jadi diarsipkan & dinonaktifkan")

    await db.users.delete_one({"id": user_id})
    await audit(
        admin,
        "DELETE_USER",
        "user",
        user_id,
        f"Menghapus permanen akun {target['username']}",
        target,
        {"deleted": True, "force": force},
    )
    return Message(message="Akun berhasil dihapus permanen")


@router.put("/users/{id}", response_model=UserOut)
async def update_user(id: str, body: UserUpdate, admin: dict = ADMIN):
    u = await db.users.find_one({"id": id}, {"_id": 0})
    if not u:
        raise HTTPException(404, "User tidak ditemukan")
    if id == admin["id"] and (body.role != "admin" or not body.active):
        raise HTTPException(400, "Tidak dapat menurunkan / menonaktifkan akun sendiri")
    data = body.model_dump(exclude={"password"})
    if getattr(body, "photo_id", None) is None:
        data.pop("photo_id", None)
    else:
        data["photo_id"] = _norm_photo_id(body.photo_id)
    if body.password:
        data["password_hash"] = hash_pw(body.password)
    before = {k: u.get(k) for k in data}
    await db.users.update_one({"id": id}, {"$set": data})
    await audit(
        admin,
        "UPDATE_USER",
        "user",
        id,
        f"Memperbarui akun {u['username']}" + (" + reset password" if body.password else ""),
        before,
        body.model_dump(exclude={"password"}),
    )
    return out(u | data)
