// Extracts every user-facing Indonesian UI string (JSX text, labels, toasts, template messages)
// from src/**/*.tsx|ts and backend error messages into src/locales/source.json.
// Run: cd /app/frontend && node scripts/extract-i18n.mjs  → then python ../backend/scripts/translate_ui.py
import fs from "node:fs";
import path from "node:path";
import ts from "ts5"; // TS 7 (native) has no JS compiler API — the 5.x line is aliased as ts5 for this script

const SRC = path.resolve("src");
const SKIP_FILES = [/components[\\/]ui[\\/]/, /lib[\\/]i18n\.tsx$/, /lib[\\/]autoTranslate\.ts$/, /lib[\\/]recharts\.tsx$/, /lib[\\/]lucide-react\.tsx$/];
const SKIP_ATTR = new Set(["className", "data-testid", "testid", "key", "href", "to", "type", "value", "id", "accept", "src", "variant", "size", "side",
  "align", "htmlFor", "autoComplete", "capture", "rel", "target", "orientation", "role", "inputMode", "min", "max", "step", "stroke", "fill",
  "dataKey", "stopColor", "layout", "defaultValue", "path", "element", "mode"]);
const out = new Set();

const norm = (s) => s.replace(/\s+/g, " ").trim();
function looksUI(s) {
  const t = norm(s);
  if (t.length < 2 || !/[A-Za-zÀ-ÿ]/.test(t)) return false;
  if (/^(\/|@\/|https?:|\.|#|sigapra_|image\/|application\/)/.test(t) || t.includes("{{")) return false;
  if (!t.includes(" ") && /^[A-Z0-9_\-/.]+$/.test(t)) return false;
  if (/^[a-z][a-zA-Z0-9_]*$/.test(t)) return false;
  if (t === t.toLowerCase() && t.split(" ").some((w) => /[-:[\]/=!]/.test(w))) return false;
  if (/^(bg|text|border|flex|grid|size|rounded|font|px|py|p|m|w|h)-/.test(t)) return false;
  if (/^(GUDANG|RAK|BIN) /.test(t)) return false; // storage location identifiers are data, not UI text
  return true;
}
function attrName(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxAttribute(p)) return p.name.getText();
    if (ts.isJsxElement(p) || ts.isJsxSelfClosingElement(p) || ts.isBlock(p)) return null;
  }
  return null;
}
function skipLiteral(node) {
  const p = node.parent;
  if (!p) return true;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isExternalModuleReference(p)) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p)) && p.name === node) return true;
  if (ts.isElementAccessExpression(p)) return true;
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind)) return true;
  if (ts.isCaseClause(p)) return true;
  const a = attrName(node);
  if (a && SKIP_ATTR.has(a)) return true;
  if (ts.isCallExpression(p) && /^(cn|apiGet|apiPost|apiPut|apiPatch|apiDelete|apiUpload|apiDownload|localStorage\.\w+|querySelector\w*|setAttribute|getAttribute|closest|includes|startsWith|endsWith|split|replace|toLocaleString|addEventListener|removeEventListener|createElement|append)$/.test(p.expression.getText().split(".").slice(-2).join(".").replace(/^\w+\.(?=\w+\.)/, ""))) return true;
  return false;
}
function visit(node) {
  if (ts.isJsxText(node)) {
    const t = norm(node.text);
    if (t && /[A-Za-zÀ-ÿ]{2}/.test(t) && !/^[A-Z0-9_\-/.]+$/.test(t)) out.add(t); // JSX text is always user-facing
  } else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !skipLiteral(node)) {
    if (looksUI(node.text)) out.add(norm(node.text));
  } else if (ts.isTemplateExpression(node) && !skipLiteral(node)) {
    let key = node.head.text;
    node.templateSpans.forEach((s, i) => { key += `{${i}}` + s.literal.text; });
    const statics = key.replace(/\{\d+\}/g, " ");
    const st = norm(statics);
    const ui = looksUI(statics) || (/[A-Za-zÀ-ÿ]{3}/.test(st) && !st.split(" ").some((w) => /[-:[\]/=?&]/.test(w)) && !/^(bg|text|border|size|w|h)-/.test(st));
    if (ui && !/^\{0\}$/.test(norm(key))) out.add(norm(key));
  }
  ts.forEachChild(node, visit);
}
function walkDir(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walkDir(p);
    else if (/\.(tsx|ts)$/.test(f) && !SKIP_FILES.some((r) => r.test(p))) {
      visit(ts.createSourceFile(p, fs.readFileSync(p, "utf8"), ts.ScriptTarget.Latest, true, p.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
    }
  }
}
walkDir(SRC);

// Backend messages surfaced in toasts: HTTPException details (incl. f-strings → {n} placeholders).
const BACK = path.resolve("../backend/routers");
for (const f of fs.readdirSync(BACK).filter((x) => x.endsWith(".py"))) {
  const code = fs.readFileSync(path.join(BACK, f), "utf8");
  for (const m of code.matchAll(/HTTPException\(\d+,\s*(f?)"([^"]+)"/g)) {
    let i = 0;
    const key = m[1] ? m[2].replace(/\{[^{}]*\}/g, () => `{${i++}}`) : m[2];
    if (looksUI(key.replace(/\{\d+\}/g, " "))) out.add(norm(key));
  }
}
fs.mkdirSync("src/locales", { recursive: true });
const list = [...out].sort();
fs.writeFileSync("src/locales/source.json", JSON.stringify(list, null, 1));
console.log(`extracted ${list.length} strings`);
