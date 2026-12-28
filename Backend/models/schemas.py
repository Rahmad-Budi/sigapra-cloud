from typing import Any, Literal

from pydantic import BaseModel, Field

Role = Literal["admin", "operator", "viewer"]
TxType = Literal["IN", "OUT", "LOAN"]


class UserOut(BaseModel):
    id: str
    username: str
    full_name: str
    job_title: str = ""
    nip: str = ""
    phone: str = ""
    role: Role
    active: bool = True
    created_at: str = ""


class LoginIn(BaseModel):
    username: str
    password: str
    remember: bool = False

from pydantic import BaseModel, Field

class BulkDeleteRequest(BaseModel):
    ids: list[str] = Field(..., min_length=1, max_length=200)

class UserCreate(BaseModel):
    full_name: str = Field(min_length=1)
    job_title: str = ""
    nip: str = ""
    phone: str = ""
    username: str = Field(min_length=3)
    role: Role
    password: str = Field(min_length=6)


class UserUpdate(BaseModel):
    full_name: str
    job_title: str = ""
    nip: str = ""
    phone: str = ""
    role: Role
    active: bool = True
    password: str = ""


class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=1)
    job_title: str = ""
    nip: str = ""
    phone: str = ""
    username: str = Field(min_length=3)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6)


class MaterialIn(BaseModel):
    stockcode: str = Field(min_length=1)
    barcode: str = ""
    name: str = Field(min_length=1)
    spec: str = ""
    category: str = "Mechanical"
    warehouse: str = ""
    rack: str = ""
    bin: str = ""
    unit: str = "PCS"
    stock: float = 0
    min_stock: float = 0
    photo_id: str | None = None


class Material(MaterialIn):
    id: str
    location: str
    status: Literal["SAFE", "LOW", "CRITICAL"]
    created_at: str
    updated_at: str


class TxItemIn(BaseModel):
    material_id: str
    qty: float = Field(gt=0)


class TxIn(BaseModel):
    type: TxType
    subtype: str
    wo_number: str = Field(min_length=1)
    recipient: str = Field(min_length=1)
    unit_dept: str = ""
    purpose: str = ""
    notes: str = ""
    items: list[TxItemIn] = Field(min_length=1)
    photo_ids: list[str] = []
    override_reason: str = ""
    due_date: str = ""


class TxItem(BaseModel):
    material_id: str
    stockcode: str
    name: str
    unit: str
    qty: float
    stock_before: float
    stock_after: float


class Transaction(BaseModel):
    id: str
    number: str
    type: TxType
    subtype: str
    wo_number: str
    recipient: str
    unit_dept: str = ""
    purpose: str = ""
    notes: str = ""
    items: list[TxItem]
    photo_ids: list[str] = []
    officer_id: str
    officer_name: str
    officer_role: str = ""
    override_reason: str = ""
    loan_status: str = ""
    due_date: str = ""
    returned_at: str = ""
    created_at: str


class WoCheck(BaseModel):
    exists: bool
    matches: list[Transaction]


class StockMove(BaseModel):
    id: str
    material_id: str
    created_at: str
    ref: str
    kind: str
    qty_in: float
    qty_out: float
    balance: float
    user_name: str
    note: str = ""


class BinCard(BaseModel):
    material: Material
    moves: list[StockMove]


class ChartPoint(BaseModel):
    date: str
    masuk: float
    keluar: float


class CategoryCount(BaseModel):
    name: str
    count: int


class Dashboard(BaseModel):
    total_skus: int
    low_count: int
    critical_count: int
    today_tx: int
    active_loans: int
    chart: list[ChartPoint]
    categories: list[CategoryCount]
    alerts: list[Material]
    recent: list[Transaction]
    today: str
    overdue_loans: int
    loans: list[Transaction]


class Today(BaseModel):
    today: str


class OpnameItem(BaseModel):
    material_id: str
    stockcode: str
    name: str
    unit: str
    location: str
    system_stock: float
    opening_stock: float = 0
    qty_in: float = 0
    qty_out: float = 0
    expected_stock: float | None = None
    counted: float | None = None
    diff: float = 0
    note: str = ""
    counted_by: str = ""
    counted_at: str = ""


class Opname(BaseModel):
    id: str
    number: str
    title: str
    warehouse: str = ""
    date_from: str = ""
    date_to: str = ""
    status: Literal["DRAFT", "SUBMITTED", "APPROVED"]
    items: list[OpnameItem]
    created_by: str
    created_at: str
    submitted_by: str = ""
    submitted_at: str = ""
    approved_by: str = ""
    approved_at: str = ""
    approval_note: str = ""
    reject_note: str = ""


class OpnameSummary(BaseModel):
    id: str
    number: str
    title: str
    warehouse: str = ""
    date_from: str = ""
    date_to: str = ""
    status: str
    total: int
    counted: int
    discrepancies: int
    created_by: str
    created_at: str


class OpnameCreate(BaseModel):
    title: str = Field(min_length=1)
    warehouse: str = ""
    date_from: str = ""
    date_to: str = ""


class OpnameCount(BaseModel):
    material_id: str
    counted: float = Field(ge=0)
    note: str = ""


class OpnameDecision(BaseModel):
    note: str = ""


class AuditLog(BaseModel):
    id: str
    created_at: str
    user_name: str
    role: str
    action: str
    entity: str
    entity_id: str = ""
    detail: str = ""
    before: Any = None
    after: Any = None


class Branding(BaseModel):
    app_title: str = "SIGAPRA"
    app_subtitle: str = "Sistem Informasi Management Gudang dan Material Sungai Raya"
    unit_name: str = "ULPLTD Sei Raya"
    company_name: str = "PT PLN Nusantara Power UP Kapuas"
    unit_address: str = "Jl. Adisucipto, Sungai Raya, Kubu Raya, Kalimantan Barat"
    admin_name: str = "Admin Gudang"
    admin_title: str = "Admin Logistik"
    supervisor_name: str = "Supervisor"
    supervisor_title: str = "Manager ULPLTD Sei Raya"
    app_logo_id: str = ""
    unit_logo_id: str = ""
    favicon_id: str = ""
    cloud_backup_enabled: bool = False


class FileOut(BaseModel):
    id: str
    filename: str
    content_type: str
    size: int
    cloud_path: str = ""


class Template(BaseModel):
    id: str
    name: str
    kind: Literal["report", "form"]
    report_type: str = ""
    ext: str
    file_id: str
    description: str = ""
    uploaded_by: str = ""
    created_at: str


class ImportPreview(BaseModel):
    file_id: str
    headers: list[str]
    sample: list[list[str]]
    total_rows: int
    suggested: dict[str, str]


class ImportCommit(BaseModel):
    file_id: str
    mapping: dict[str, str]


class ImportResult(BaseModel):
    created: int
    updated: int
    skipped: int
    errors: list[str]


class LabelReq(BaseModel):
    material_ids: list[str] = Field(min_length=1)
    paper: Literal["A5", "A4", "T50x30", "T80"] = "A5"
    code: Literal["barcode", "qr", "both"] = "both"


class BackupStatus(BaseModel):
    enabled: bool
    total: int
    backed_up: int
    last_error: str = ""


class Message(BaseModel):
    message: str


class UserOut(BaseModel):
    id: str
    username: str
    full_name: str
    job_title: str = ""
    nip: str = ""
    phone: str = ""
    role: Role
    active: bool = True
    created_at: str = ""
    photo_id: str | None = None

class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=1)
    job_title: str = ""
    nip: str = ""
    phone: str = ""
    username: str = Field(min_length=3)
    photo_id: str | None = None
