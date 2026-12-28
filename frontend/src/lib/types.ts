// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type Role = "admin" | "operator" | "viewer";
export type TxType = "IN" | "OUT" | "LOAN";
export type StockStatus = "SAFE" | "LOW" | "CRITICAL";

export interface UserOut {
  id: string;
  username: string;
  full_name: string;
  job_title: string;
  nip: string;
  phone: string;
  role: Role;
  active: boolean;
  created_at: string;
  photo_id?: string | null;
}

export interface MaterialIn {
  stockcode: string;
  barcode: string;
  name: string;
  spec: string;
  category: string;
  warehouse: string;
  rack: string;
  bin: string;
  unit: string;
  stock: number;
  min_stock: number;
  photo_id: string | null;
}

export interface Material extends MaterialIn {
  id: string;
  location: string;
  status: StockStatus;
  created_at: string;
  updated_at: string;
}

export interface TxItem {
  material_id: string;
  stockcode: string;
  name: string;
  unit: string;
  qty: number;
  stock_before: number;
  stock_after: number;
}

export interface Transaction {
  id: string;
  number: string;
  type: TxType;
  subtype: string;
  wo_number: string;
  recipient: string;
  unit_dept: string;
  purpose: string;
  notes: string;
  items: TxItem[];
  photo_ids: string[];
  officer_id: string;
  officer_name: string;
  officer_role: string;
  override_reason: string;
  loan_status: string;
  due_date: string;
  returned_at: string;
  created_at: string;
}

export interface TxIn {
  type: TxType;
  subtype: string;
  wo_number: string;
  recipient: string;
  unit_dept: string;
  purpose: string;
  notes: string;
  items: { material_id: string; qty: number }[];
  photo_ids: string[];
  override_reason: string;
  due_date: string;
}

export interface WoCheck {
  exists: boolean;
  matches: Transaction[];
}

export interface StockMove {
  id: string;
  material_id: string;
  created_at: string;
  ref: string;
  kind: string;
  qty_in: number;
  qty_out: number;
  balance: number;
  user_name: string;
  note: string;
}

export interface BinCard {
  material: Material;
  moves: StockMove[];
}

export interface Dashboard {
  total_skus: number;
  low_count: number;
  critical_count: number;
  today_tx: number;
  active_loans: number;
  chart: { date: string; masuk: number; keluar: number }[];
  categories: { name: string; count: number }[];
  alerts: Material[];
  recent: Transaction[];
  today: string;
  overdue_loans: number;
  loans: Transaction[];
}

export interface Today {
  today: string;
}

export type OpnameStatus = "DRAFT" | "SUBMITTED" | "APPROVED";

export interface OpnameItem {
  material_id: string;
  stockcode: string;
  name: string;
  unit: string;
  location: string;
  system_stock: number;
  opening_stock: number;
  qty_in: number;
  qty_out: number;
  expected_stock: number | null;
  counted: number | null;
  diff: number;
  note: string;
  counted_by: string;
  counted_at: string;
}

export interface Opname {
  id: string;
  number: string;
  title: string;
  warehouse: string;
  date_from: string;
  date_to: string;
  status: OpnameStatus;
  items: OpnameItem[];
  created_by: string;
  created_at: string;
  submitted_by: string;
  submitted_at: string;
  approved_by: string;
  approved_at: string;
  approval_note: string;
  reject_note: string;
}

export interface OpnameSummary {
  id: string;
  number: string;
  title: string;
  warehouse: string;
  date_from: string;
  date_to: string;
  status: OpnameStatus;
  total: number;
  counted: number;
  discrepancies: number;
  created_by: string;
  created_at: string;
}

export interface OpnameItemMovesResponse {
  material_id: string;
  stockcode: string;
  name: string;
  unit: string;
  date_from: string;
  date_to: string;
  opening_stock: number;
  qty_in: number;
  qty_out: number;
  expected_stock: number;
  system_stock: number;
  moves: StockMove[];
}


export interface AuditLog {
  id: string;
  created_at: string;
  user_name: string;
  role: string;
  action: string;
  entity: string;
  entity_id: string;
  detail: string;
  before: unknown;
  after: unknown;
}

export interface Branding {
  app_title: string;
  app_subtitle: string;
  unit_name: string;
  company_name: string;
  unit_address: string;
  admin_name: string;
  admin_title: string;
  supervisor_name: string;
  supervisor_title: string;
  app_logo_id: string;
  unit_logo_id: string;
  favicon_id: string;
  cloud_backup_enabled: boolean;
}

export interface FileOut {
  id: string;
  filename: string;
  content_type: string;
  size: number;
  cloud_path: string;
}

export interface Template {
  id: string;
  name: string;
  kind: "report" | "form";
  report_type: string;
  ext: string;
  file_id: string;
  description: string;
  uploaded_by: string;
  created_at: string;
}

export interface ImportPreview {
  file_id: string;
  headers: string[];
  sample: string[][];
  total_rows: number;
  suggested: Record<string, string>;
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export interface BackupStatus {
  enabled: boolean;
  total: number;
  backed_up: number;
  last_error: string;
}

export interface Message {
  message: string;
}
