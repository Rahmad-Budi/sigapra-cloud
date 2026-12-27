// Typed fetch layer over the FastAPI backend. Base is the relative "/api" prefix so the
// same code works in dev (Vite proxies /api → :8001) and behind a single origin in prod.
const BASE = "/api";

// Fields are declared, not constructor parameter properties: tsconfig sets
// erasableSyntaxOnly, which rejects `constructor(readonly status: number)`.
export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    super(`request failed with ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

type JsonBody = unknown;

async function request<T>(method: string, path: string, body?: JsonBody): Promise<T> {
  // Auth rides the httpOnly session cookie automatically — never add auth headers here.
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  // FastAPI reports request-validation failures as 422 with a {detail: [...]} body.
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new ApiError(res.status, errBody);
  
  if (res.status === 401) {
  handleUnauthorized(path, "Sesi tidak valid atau sudah kedaluwarsa.");
  throw new Error("Sesi berakhir");
  }

  
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// The response type is yours to declare: nothing infers across the Python boundary, so a
// TS interface here mirrors the endpoint's Pydantic model by hand — keep the two in sync.
export const apiGet = <T>(path: string) => request<T>("GET", path);
export const apiPost = <T>(path: string, body?: JsonBody) => request<T>("POST", path, body ?? null);
export const apiPut = <T>(path: string, body?: JsonBody) => request<T>("PUT", path, body ?? null);
export const apiPatch = <T>(path: string, body?: JsonBody) =>
  request<T>("PATCH", path, body ?? null);
export const apiDelete = <T>(path: string) => request<T>("DELETE", path);

// Multipart upload (files) — browser sets the multipart boundary itself.
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { method: "POST", body: form });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  return (await res.json()) as T;
}

// Binary download (xlsx/pdf/docx): saves the response using the server's filename.
export async function apiDownload(path: string, body?: JsonBody, fallbackName = "download"): Promise<void> {
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const name = /filename="?([^"]+)"?/.exec(cd)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) {
    const d = (e.body as { detail?: unknown } | null)?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d[0]?.msg) return `${d[0].loc?.slice(-1)[0] ?? ""}: ${d[0].msg}`;
    return `Permintaan gagal (${e.status})`;
  }
  return "Tidak dapat terhubung ke server";
}

const AUTH_CHANNEL = "sigapra_auth_channel";
const LOGOUT_KEY = "sigapra_force_logout";
const REASON_KEY = "sigapra_logout_reason";

let handling401 = false;

export function broadcastLogout(reason = "Sesi berakhir, silakan login ulang.") {
  const stamp = String(Date.now());
  try {
    sessionStorage.setItem(REASON_KEY, reason);
    localStorage.setItem(LOGOUT_KEY, stamp);
  } catch {}

  try {
    const bc = new BroadcastChannel(AUTH_CHANNEL);
    bc.postMessage({ type: "FORCE_LOGOUT", stamp, reason });
    bc.close();
  } catch {}
}

export function consumeLogoutReason(): string | null {
  try {
    const reason = sessionStorage.getItem(REASON_KEY);
    if (reason) sessionStorage.removeItem(REASON_KEY);
    return reason;
  } catch {
    return null;
  }
}

export function handleUnauthorized(path: string, reason = "Sesi berakhir, silakan login ulang.") {
  if (path.includes("/auth/login") || handling401) return;
  handling401 = true;
  broadcastLogout(reason);

  if (window.location.pathname !== "/login") {
    window.location.replace("/login");
  }
  window.setTimeout(() => {
    handling401 = false;
  }, 1500);
}

