# SIGAPRA — App Spec

Warehouse & material inventory app for ULPLTD Sei Raya (PT PLN Nusantara Power UP Kapuas).
FastAPI + MongoDB backend (`/api`), React 19 + Vite + Tailwind v4 frontend.

## Auth & roles
- Cookie session (`sigapra_session`, httpOnly JWT). "Ingat saya" = 30-day persistent cookie, else 1-day session cookie.
- No public registration. Seeded on first boot (lib/seed.py, run in lifespan): see memory/test_credentials.md.
- Roles: `admin` (Admin Logistik, full), `operator` (transactions, labels, photo upload, WA share; no master CRUD/settings/users), `viewer` (read-only + exports).

## Data model (Mongo collections)
- users, materials (stockcode unique-by-check, soft delete `deleted`), transactions (type IN/OUT/LOAN, items with stock_before/after, loan_status ACTIVE/RETURNED),
  stock_moves (bin card ledger: OPENING/IN/OUT/LOAN/ADJUST/IMPORT), audit_logs (immutable; no edit/delete endpoints),
  settings (id=branding: branding fields + cloud_backup_enabled), files (local in backend/uploads + optional cloud_path), templates (kind report|form).
- Stock status: CRITICAL if stock<=0 or stock<=min*0.5; LOW if stock<=min; else SAFE.

## Key flows
- Dashboard KPIs + 14-day movement chart + alerts + recent.
- Materials: card/table switcher, filters, CRUD (admin), bulk import xlsx/csv (preview → mapping → commit), template download.
- Global search + scanner (camera html5-qrcode, USB keyboard-wedge, manual) → Quick Action Card (/materials/lookup/{code}).
- Transaction cart (/transactions/new): real-time WO duplicate check (/transactions/check-wo) against OUT/LOAN; hard block (409) unless admin + override_reason>=5 chars; review modal with mandatory checkbox; photo evidence; success → WA report (wa.me).
- Loan return: POST /transactions/{id}/return.
- Bin card /bincard/:id. Label Studio → POST /labels/pdf (A5 default, A4, T50x30, T80; barcode/qr/both).
- Reports: GET /reports/{stock|transactions|logs}?fmt=xlsx|pdf&paper=A4P|A4L|A5&start&end&status&type&action.
- Documents: upload .docx/.xlsx templates with {{PLACEHOLDERS}} → GET /templates/{id}/generate; blank forms download.
- Settings (admin): branding text + logo/favicon uploads; cloud backup toggle + "backup now" (Emergent object storage).
- i18n: id (source, default), en, ms, zh, ja for the WHOLE UI. `lib/autoTranslate.ts` (MutationObserver) swaps rendered text/placeholder/title/confirm()
  with `src/locales/<lang>.json`; keys are the Indonesian strings, `{0}` placeholders for template strings. After adding/changing UI text run:
  `cd /app/frontend && node scripts/extract-i18n.mjs && cd ../backend && python scripts/translate_ui.py` (incremental, Emergent LLM key).
  Nav/headings also use `t()` keys in lib/i18n.tsx. Official PDF/Excel documents and WA messages stay Indonesian. Dark mode toggle (localStorage).
- Loan due dates: LOAN requires `due_date` (YYYY-MM-DD, >= server today, default today+7 in form). Dashboard returns `today`, `overdue_loans`,
  `loans` (active, sorted by due date) → overdue / due-today / days-left badges (LoanDue). Return sets `returned_at`. GET /api/today = server date (WIB).
- Stock Opname (/opname): POST /opnames {title, warehouse} snapshots system stock → DRAFT; PUT /opnames/{id}/count {material_id, counted, note}
  (scan/type stockcode or barcode); POST submit → SUBMITTED ("Menunggu Persetujuan", stock unchanged, export /opnames/{id}/export?fmt=xlsx|pdf&only_diff=true);
  admin POST approve {note} → APPROVED, applies diff (counted − snapshot) to current stock, OPNAME move in bin card + OPNAME_APPROVE audit; admin POST reject {note} → DRAFT.
  Writers (admin/operator) create/count/submit; only admin approves/rejects; viewers read + export.

## Seed data
13 materials (e.g. 300101001 Bearing SKF 6312-2Z, 300102010 Filter Oli = 0 stock CRITICAL), 7 transactions over the last 7 days
(WO numbers used for OUT/LOAN: WO-24051001, WO-24051007, WO-24051015 (active loan), WO-24051022, WO-24051030).
