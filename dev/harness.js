// ทดสอบในเครื่อง: รัน src/api.js จริงในเบราว์เซอร์ โดยใช้ sql.js แทน D1
import { handle } from "/src/api.js";
const SQL = await window.initSqlJs({ locateFile: (f) => "https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/" + f });
const saved = localStorage.getItem("__devdb");
const db = saved ? new SQL.Database(Uint8Array.from(atob(saved), (c) => c.charCodeAt(0))) : new SQL.Database();
function persist() { const b = db.export(); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); localStorage.setItem("__devdb", btoa(s)); }
window.__db = db;
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v)); return this; }
  _exec() { const st = db.prepare(this.sql); st.bind(this.args); const rows = []; while (st.step()) rows.push(st.getAsObject()); st.free(); return rows; }
  async first() { return this._exec()[0] || null; }
  async all() { return { results: this._exec() }; }
  async run() { this._exec(); return { success: true, meta: { changes: db.getRowsModified() } }; }
}
const DB = {
  prepare: (s) => new Stmt(s),
  batch: async (ss) => { db.run("BEGIN"); try { const r = ss.map((s) => ({ results: s._exec() })); db.run("COMMIT"); return r; } catch (e) { db.run("ROLLBACK"); throw e; } }
};
window.__handle = async (req) => { const r = await handle({ request: req, env: { DB }, waitUntil: () => {} }); if (req.method !== "GET") persist(); return r; };
window.__readyResolve();
// รูปจาก /api/file/... ให้โหลดผ่าน API ในหน้า (เฉพาะตอนทดสอบ)
const cache = {};
async function dataUrl(u) {
  if (!cache[u]) cache[u] = window.__handle(new Request(new URL(u, location.href))).then((r) => r.blob()).then((b) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }));
  return cache[u];
}
function fix(img) { const s = img.getAttribute("src") || ""; if (s.indexOf("/api/file/") === 0) dataUrl(s).then((d) => { img.src = d; }); }
new MutationObserver(() => document.querySelectorAll("img[src^='/api/file/']").forEach(fix)).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
const pm = window.printMemo;
window.printMemo = async (r, c, s) => {
  const r2 = Object.assign({}, r), c2 = Object.assign({}, c);
  for (const k of ["requesterSign", "deputySign", "directorSign"]) if (r2[k] && r2[k].indexOf("/api/file/") === 0) r2[k] = await dataUrl(r2[k]);
  if (c2.garudaUrl && c2.garudaUrl.indexOf("/api/file/") === 0) c2.garudaUrl = await dataUrl(c2.garudaUrl);
  pm(r2, c2, s);
};
