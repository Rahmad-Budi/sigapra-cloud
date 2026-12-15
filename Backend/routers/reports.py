import io
import uuid
from datetime import datetime
from xml.sax.saxutils import escape

from docx import Document
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from reportlab.graphics import renderPDF
from reportlab.graphics.barcode import code128, qr
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, A5, landscape, portrait
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from lib.auth import ADMIN, ANY, TZ, audit, fmt_local, now_iso, range_bounds
from lib.db import db
from lib.storage import local_bytes, read_file, save_upload
from models.schemas import Branding, LabelReq, Message, Template
from routers.materials import find_materials, to_material
from routers.settings import get_branding

router = APIRouter()
NAVY = colors.HexColor("#0F294A")
CYAN = colors.HexColor("#0284C7")
PAPERS = {"A4P": portrait(A4), "A4L": landscape(A4), "A5": portrait(A5)}
STATUS_LABEL = {"SAFE": "Aman", "LOW": "Menipis", "CRITICAL": "Kritis"}
TYPE_LABEL = {"IN": "Barang Masuk", "OUT": "Barang Keluar", "LOAN": "Peminjaman"}
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
MODULE_TITLE = {"stock": "LAPORAN MONITORING MATERIAL", "transactions": "LAPORAN RIWAYAT TRANSAKSI MATERIAL", "logs": "LAPORAN LOG AKTIVITAS SISTEM"}


async def brand_ctx() -> tuple[Branding, dict]:
    b = await get_branding()
    ids = [i for i in (b.app_logo_id, b.unit_logo_id) if i]
    files = {f["id"]: f for f in await db.files.find({"id": {"$in": ids}}, {"_id": 0}).to_list(5)}
    return b, files


def fmt_num(v: float) -> str:
    return f"{v:g}"


async def stock_data(status: str = "", category: str = "", q: str = ""):
    mats = await find_materials(q, category, status)
    hdr = ["No", "Stockcode", "Nama Material", "Spesifikasi", "Kategori", "Lokasi", "Stok", "Min", "Satuan", "Status"]
    rows = [[i + 1, m.stockcode, m.name, m.spec, m.category, m.location, fmt_num(m.stock), fmt_num(m.min_stock), m.unit,
             STATUS_LABEL[m.status]] for i, m in enumerate(mats)]
    return hdr, rows


async def tx_data(start: str = "", end: str = "", type: str = ""):
    f = range_bounds(start or None, end or None)
    if type:
        f["type"] = type
    txs = await db.transactions.find(f, {"_id": 0}).sort("created_at", 1).to_list(5000)
    hdr = ["No", "Tanggal", "No. Transaksi", "Jenis", "No. WO/Ref", "Penerima / Unit", "Stockcode", "Material", "Qty", "Satuan", "Petugas"]
    rows, n = [], 0
    for t in txs:
        for it in t["items"]:
            n += 1
            rows.append([n, fmt_local(t["created_at"]), t["number"], f"{TYPE_LABEL[t['type']]} ({t['subtype']})", t["wo_number"],
                         f"{t['recipient']} {('/ ' + t['unit_dept']) if t.get('unit_dept') else ''}".strip(), it["stockcode"], it["name"],
                         fmt_num(it["qty"]), it["unit"], t["officer_name"]])
    return hdr, rows


async def log_data(start: str = "", end: str = "", action: str = ""):
    f = range_bounds(start or None, end or None)
    if action:
        f["action"] = action
    logs = await db.audit_logs.find(f, {"_id": 0}).sort("created_at", -1).to_list(5000)
    hdr = ["No", "Waktu", "Pengguna", "Peran", "Aksi", "Detail"]
    return hdr, [[i + 1, fmt_local(x["created_at"]), x["user_name"], x["role"], x["action"], x["detail"]] for i, x in enumerate(logs)]


def period_text(start: str, end: str) -> str:
    def f(d: str) -> str:
        return datetime.fromisoformat(d).strftime("%d/%m/%Y")
    if not start and not end:
        return "Semua Periode"
    return f"{f(start) if start else 'Awal'} s/d {f(end) if end else datetime.now(TZ).strftime('%d/%m/%Y')}"


def build_pdf(b: Branding, files: dict, title: str, period: str, hdr: list, rows: list, paper: str, printed_by: str) -> bytes:
    buf = io.BytesIO()
    size = PAPERS.get(paper, PAPERS["A4L"])
    doc = SimpleDocTemplate(buf, pagesize=size, leftMargin=10 * mm, rightMargin=10 * mm, topMargin=10 * mm, bottomMargin=14 * mm, title=title)
    avail = size[0] - 20 * mm
    st = getSampleStyleSheet()
    fs = 6.5 if paper == "A5" else 7.5
    cell = ParagraphStyle("c", parent=st["Normal"], fontSize=fs, leading=fs + 2)
    hcell = ParagraphStyle("h", parent=cell, textColor=colors.white, fontName="Helvetica-Bold")

    def logo(fid: str):
        data = local_bytes(fid, files)
        return Image(io.BytesIO(data), width=16 * mm, height=16 * mm, kind="proportional") if data else ""

    head_txt = Paragraph(
        f"<font size=8>{escape(b.company_name)}</font><br/><font size=13 color='#0F294A'><b>{escape(b.unit_name.upper())}</b></font><br/>"
        f"<font size=7>{escape(b.unit_address)}</font><br/><font size=7 color='#0284C7'>{escape(b.app_title)} - {escape(b.app_subtitle)}</font>",
        ParagraphStyle("hd", parent=st["Normal"], alignment=1, leading=11))
    head = Table([[logo(b.app_logo_id), head_txt, logo(b.unit_logo_id)]], colWidths=[22 * mm, avail - 44 * mm, 22 * mm])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LINEBELOW", (0, 0), (-1, 0), 1.5, NAVY)]))
    els = [head, Spacer(1, 4 * mm),
           Paragraph(f"<b>{escape(title)}</b>", ParagraphStyle("t", parent=st["Heading3"], alignment=1, textColor=NAVY, spaceAfter=1)),
           Paragraph(f"Periode: {escape(period)}", ParagraphStyle("p", parent=st["Normal"], alignment=1, fontSize=8)), Spacer(1, 3 * mm)]
    data = [[Paragraph(escape(str(h)), hcell) for h in hdr]] + [[Paragraph(escape(str(v)), cell) for v in r] for r in rows]
    if not rows:
        data.append([Paragraph("Tidak ada data", cell)] + [""] * (len(hdr) - 1))
    weights = {"No": 0.5, "Qty": 0.7, "Stok": 0.7, "Min": 0.6, "Satuan": 0.8, "Status": 0.9, "Nama Material": 2.2, "Material": 2.0,
               "Spesifikasi": 1.8, "Detail": 4.0, "Lokasi": 1.7}
    w = [weights.get(h, 1.3) for h in hdr]
    tbl = Table(data, colWidths=[avail * x / sum(w) for x in w], repeatRows=1)
    tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), NAVY), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                             ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5F9")]), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    els += [tbl, Spacer(1, 8 * mm)]
    today = datetime.now(TZ).strftime("%d/%m/%Y")
    sig = ParagraphStyle("sg", parent=st["Normal"], alignment=1, fontSize=8, leading=10)
    sign = Table([[Paragraph(f"Mengetahui,<br/>{escape(b.supervisor_title)}<br/><br/><br/><br/><b><u>{escape(b.supervisor_name)}</u></b>", sig),
                   Paragraph(f"Sungai Raya, {today}<br/>{escape(b.admin_title)}<br/><br/><br/><br/><b><u>{escape(b.admin_name)}</u></b>", sig)]],
                 colWidths=[avail / 2, avail / 2])
    els.append(sign)

    def footer(c: canvas.Canvas, d):
        c.saveState()
        c.setFont("Helvetica", 6.5)
        c.setFillColor(colors.HexColor("#64748B"))
        c.drawString(10 * mm, 7 * mm, f"Dicetak dari {b.app_title} oleh {printed_by} - {datetime.now(TZ).strftime('%d/%m/%Y %H:%M')} WIB")
        c.drawRightString(size[0] - 10 * mm, 7 * mm, f"Hal. {d.page}")
        c.restoreState()

    doc.build(els, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()


def build_xlsx(b: Branding, title: str, period: str, hdr: list, rows: list) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Laporan"
    thin = Side(style="thin", color="CBD5E1")
    for i, txt in enumerate([b.company_name, b.unit_name.upper(), b.unit_address, title, f"Periode: {period}"], start=1):
        ws.cell(i, 1, txt).font = Font(bold=i in (2, 4), size=13 if i in (2, 4) else 10, color="0F294A")
        ws.merge_cells(start_row=i, start_column=1, end_row=i, end_column=len(hdr))
        ws.cell(i, 1).alignment = Alignment(horizontal="center")
    r0 = 7
    for j, h in enumerate(hdr, start=1):
        c = ws.cell(r0, j, h)
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="0F294A")
        c.border = Border(top=thin, bottom=thin, left=thin, right=thin)
    for i, row in enumerate(rows, start=r0 + 1):
        for j, v in enumerate(row, start=1):
            c = ws.cell(i, j, v)
            c.border = Border(top=thin, bottom=thin, left=thin, right=thin)
    for j, h in enumerate(hdr, start=1):
        width = max([len(str(h))] + [len(str(r[j - 1])) for r in rows[:300]]) + 2
        ws.column_dimensions[ws.cell(r0, j).column_letter].width = min(width, 60)
    s = r0 + len(rows) + 3
    ws.cell(s, 2, "Mengetahui,")
    ws.cell(s + 1, 2, b.supervisor_title)
    ws.cell(s + 5, 2, b.supervisor_name).font = Font(bold=True, underline="single")
    col = max(len(hdr) - 2, 4)
    ws.cell(s, col, f"Sungai Raya, {datetime.now(TZ).strftime('%d/%m/%Y')}")
    ws.cell(s + 1, col, b.admin_title)
    ws.cell(s + 5, col, b.admin_name).font = Font(bold=True, underline="single")
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


async def module_data(module: str, start: str, end: str, status: str, category: str, type: str, action: str):
    if module == "stock":
        return await stock_data(status, category)
    if module == "transactions":
        return await tx_data(start, end, type)
    if module == "logs":
        return await log_data(start, end, action)
    raise HTTPException(404, "Modul laporan tidak dikenal")


@router.get("/reports/{module}")
async def export_report(module: str, fmt: str = "pdf", start: str = "", end: str = "", status: str = "", category: str = "",
                        type: str = "", action: str = "", paper: str = "A4L", u: dict = ANY):
    hdr, rows = await module_data(module, start, end, status, category, type, action)
    b, files = await brand_ctx()
    title = MODULE_TITLE[module]
    period = period_text(start, end) if module != "stock" else f"Per {datetime.now(TZ).strftime('%d/%m/%Y')}"
    stamp = datetime.now(TZ).strftime("%Y%m%d_%H%M")
    if fmt == "xlsx":
        data, mt, name = build_xlsx(b, title, period, hdr, rows), XLSX, f"{module}_{stamp}.xlsx"
    else:
        data, mt, name = build_pdf(b, files, title, period, hdr, rows, paper, u["full_name"]), "application/pdf", f"{module}_{stamp}.pdf"
    await audit(u, "EXPORT_REPORT", "report", module, f"Export {title} ({fmt.upper()}{'/' + paper if fmt != 'xlsx' else ''}) - {len(rows)} baris",
                None, {"start": start, "end": end, "status": status, "type": type})
    return Response(data, media_type=mt, headers={"Content-Disposition": f'attachment; filename="{name}"'})


# ---------- Labels ----------
LABEL_LAYOUT = {  # page size, label w/h, cols, rows, margin, gap (mm)
    "A4": (A4, 64, 38, 3, 7, 8, 3),
    "A5": (A5, 64, 36, 2, 5, 8, 4),
    "T50x30": ((50 * mm, 30 * mm), 48, 28, 1, 1, 1, 0),
    "T80": ((80 * mm, 50 * mm), 78, 48, 1, 1, 1, 0),
}


def draw_label(c: canvas.Canvas, x: float, y: float, w: float, h: float, m, b: Branding, code: str) -> None:
    c.setStrokeColor(colors.HexColor("#94A3B8"))
    c.setLineWidth(0.5)
    c.roundRect(x, y, w, h, 1.5 * mm)
    band = max(3.6 * mm, h * 0.15)
    fs = max(5.0, min(9.0, h / mm * 0.2))
    pad = 1.5 * mm
    c.setFillColor(NAVY)
    c.rect(x, y + h - band, w, band, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", fs - 0.5)
    c.drawString(x + pad, y + h - band + (band - fs) / 2 + 0.6, f"{b.app_title} | {b.unit_name}"[: int(w / mm * 0.9)])
    qs = 0.0
    if code in ("qr", "both"):
        qs = min(h - band - 2 * pad, w * 0.38)
        wdg = qr.QrCodeWidget(m.stockcode)
        bx = wdg.getBounds()
        d = Drawing(qs, qs, transform=[qs / (bx[2] - bx[0]), 0, 0, qs / (bx[3] - bx[1]), 0, 0])
        d.add(wdg)
        renderPDF.draw(d, c, x + w - pad - qs, y + pad)
    tw = w - 2 * pad - (qs + pad if qs else 0)
    cy = y + h - band - pad - fs - 1
    c.setFillColor(colors.black)
    c.setFont("Courier-Bold", fs + 1.5)
    c.drawString(x + pad, cy, m.stockcode)
    c.setFont("Helvetica-Bold", fs)
    for line in simpleSplit(m.name, "Helvetica-Bold", fs, tw)[:2]:
        cy -= fs + 1.2
        c.drawString(x + pad, cy, line)
    c.setFont("Helvetica", fs - 1)
    c.setFillColor(CYAN)
    cy -= fs + 0.6
    c.drawString(x + pad, cy, (m.location or "-")[:60])
    c.setFillColor(colors.black)
    if code in ("barcode", "both"):
        bh = max(cy - (y + pad) - 1.5 * mm, 3.5 * mm)
        probe = code128.Code128(m.stockcode, barHeight=bh, barWidth=0.3 * mm, humanReadable=False, quiet=False)
        bw = min(0.3 * mm * tw / probe.width, 0.5 * mm)
        code128.Code128(m.stockcode, barHeight=bh, barWidth=bw, humanReadable=False, quiet=False).drawOn(c, x + pad, y + pad)


@router.post("/labels/pdf")
async def labels_pdf(body: LabelReq, u: dict = ANY):
    docs = await db.materials.find({"id": {"$in": body.material_ids}}, {"_id": 0}).to_list(1000)
    order = {mid: i for i, mid in enumerate(body.material_ids)}
    mats = sorted([to_material(d) for d in docs], key=lambda m: order.get(m.id, 0))
    if not mats:
        raise HTTPException(404, "Material tidak ditemukan")
    b = await get_branding()
    page, lw, lh, cols, nrows, margin, gap = LABEL_LAYOUT[body.paper]
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=page)
    c.setTitle("Label Material")
    per = cols * nrows
    for i, m in enumerate(mats):
        if i and i % per == 0:
            c.showPage()
        k = i % per
        col, row = k % cols, k // cols
        x = margin * mm + col * (lw + gap) * mm
        y = page[1] - margin * mm - (row + 1) * lh * mm - row * gap * mm
        draw_label(c, x, y, lw * mm, lh * mm, m, b, body.code)
    c.save()
    await audit(u, "PRINT_LABEL", "label", "", f"Cetak {len(mats)} label ({body.paper}, {body.code})")
    return Response(buf.getvalue(), media_type="application/pdf", headers={"Content-Disposition": 'attachment; filename="label_material.pdf"'})


# ---------- Template manager ----------
@router.get("/templates", response_model=list[Template])
async def list_templates(_: dict = ANY):
    docs = await db.templates.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Template(**d) for d in docs]


@router.post("/templates", response_model=Template)
async def upload_template(file: UploadFile = File(...), name: str = Form(...), kind: str = Form("report"),
                          report_type: str = Form(""), description: str = Form(""), u: dict = ADMIN):
    ext = (file.filename or "").rsplit(".", 1)[-1].lower()
    if kind == "report" and ext not in ("docx", "xlsx"):
        raise HTTPException(400, "Template laporan harus .docx atau .xlsx")
    if kind not in ("report", "form"):
        raise HTTPException(400, "Jenis tidak valid")
    rec = await save_upload(file, "template", u["id"])
    doc = {"id": str(uuid.uuid4()), "name": name, "kind": kind, "report_type": report_type, "ext": ext, "file_id": rec["id"],
           "description": description, "uploaded_by": u["full_name"], "created_at": now_iso()}
    await db.templates.insert_one(dict(doc))
    await audit(u, "UPLOAD_TEMPLATE", "template", doc["id"], f"Upload {'template' if kind == 'report' else 'form'} {name} ({file.filename})")
    return Template(**doc)


@router.delete("/templates/{id}", response_model=Message)
async def delete_template(id: str, u: dict = ADMIN):
    t = await db.templates.find_one({"id": id}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Template tidak ditemukan")
    await db.templates.update_one({"id": id}, {"$set": {"deleted": True}})
    await audit(u, "DELETE_TEMPLATE", "template", id, f"Hapus template {t['name']}", t, None)
    return Message(message="Template dihapus")


@router.get("/templates/{id}/download")
async def download_template(id: str, _: dict = ANY):
    t = await db.templates.find_one({"id": id, "deleted": {"$ne": True}}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Template tidak ditemukan")
    rec, data = await read_file(t["file_id"])
    return Response(data, media_type=rec["content_type"], headers={"Content-Disposition": f'attachment; filename="{rec["filename"]}"'})


def fill_docx(data: bytes, values: dict, tables: dict) -> bytes:
    doc = Document(io.BytesIO(data))

    def rep(p, allow_tables: bool) -> None:
        t = p.text
        if "{{" not in t:
            return
        if allow_tables:
            for tag, (hdr, rows) in tables.items():
                if "{{%s}}" % tag in t:
                    tbl = doc.add_table(rows=1, cols=len(hdr))
                    try:
                        tbl.style = "Table Grid"
                    except Exception:
                        pass
                    for i, h in enumerate(hdr):
                        tbl.rows[0].cells[i].text = str(h)
                        for r in tbl.rows[0].cells[i].paragraphs[0].runs:
                            r.bold = True
                    for row in rows:
                        cells = tbl.add_row().cells
                        for i, v in enumerate(row):
                            cells[i].text = str(v)
                    p._p.addnext(tbl._tbl)
                    t = t.replace("{{%s}}" % tag, "")
        for k, v in values.items():
            t = t.replace("{{%s}}" % k, str(v))
        if p.runs:
            p.runs[0].text = t
            for r in p.runs[1:]:
                r.text = ""

    def walk_tables(tbls) -> None:
        for tb in tbls:
            for row in tb.rows:
                for cell in row.cells:
                    for p in cell.paragraphs:
                        rep(p, False)
                    walk_tables(cell.tables)

    for p in list(doc.paragraphs):
        rep(p, True)
    walk_tables(list(doc.tables))
    for s in doc.sections:
        for part in (s.header, s.footer):
            for p in part.paragraphs:
                rep(p, False)
            walk_tables(part.tables)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def fill_xlsx(data: bytes, values: dict, tables: dict) -> bytes:
    wb = load_workbook(io.BytesIO(data))
    thin = Side(style="thin", color="94A3B8")
    for ws in wb.worksheets:
        targets = []
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and "{{" in c.value:
                    s = c.value.strip()
                    if s.startswith("{{") and s.endswith("}}") and s[2:-2] in tables:
                        targets.append((c.row, c.column, s[2:-2]))
                        continue
                    v = c.value
                    for k, val in values.items():
                        v = v.replace("{{%s}}" % k, str(val))
                    c.value = v
        for r, col, tag in sorted(targets, reverse=True):
            hdr, rows = tables[tag]
            if rows:
                ws.insert_rows(r + 1, len(rows))
            for ri, line in enumerate([hdr] + rows):
                for i, v in enumerate(line):
                    try:
                        cell = ws.cell(r + ri, col + i, v)
                        cell.border = Border(top=thin, bottom=thin, left=thin, right=thin)
                        if ri == 0:
                            cell.font = Font(bold=True)
                    except AttributeError:
                        pass
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@router.get("/templates/{id}/generate")
async def generate_from_template(id: str, start: str = "", end: str = "", status: str = "", u: dict = ANY):
    t = await db.templates.find_one({"id": id, "deleted": {"$ne": True}}, {"_id": 0})
    if not t or t["kind"] != "report":
        raise HTTPException(404, "Template laporan tidak ditemukan")
    rec, data = await read_file(t["file_id"])
    b = await get_branding()
    stock = await stock_data(status)
    values = {"TANGGAL_CETAK": datetime.now(TZ).strftime("%d/%m/%Y"), "PERIODE": period_text(start, end), "NAMA_UNIT": b.unit_name,
              "NAMA_PERUSAHAAN": b.company_name, "ALAMAT_UNIT": b.unit_address, "NAMA_APLIKASI": b.app_title,
              "NAMA_ADMIN": b.admin_name, "JABATAN_ADMIN": b.admin_title, "NAMA_SUPERVISOR": b.supervisor_name,
              "JABATAN_SUPERVISOR": b.supervisor_title, "NAMA_PENCETAK": u["full_name"], "TOTAL_ITEM": len(stock[1])}
    tables = {"TABEL_STOK": stock, "TABEL_TRANSAKSI": await tx_data(start, end), "TABEL_LOG": await log_data(start, end)}
    if t["ext"] == "docx":
        out, mt = fill_docx(data, values, tables), DOCX
    else:
        out, mt = fill_xlsx(data, values, tables), XLSX
    await audit(u, "EXPORT_REPORT", "template", id, f"Generate laporan dari template {t['name']} ({values['PERIODE']})")
    fname = f"{t['name'].replace(' ', '_')}_{datetime.now(TZ).strftime('%Y%m%d')}.{t['ext']}"
    return Response(out, media_type=mt, headers={"Content-Disposition": f'attachment; filename="{fname}"'})
