// ระบบขอความอนุเคราะห์อาหารว่างและอาหารกลางวัน : API (Cloudflare Pages Functions + D1 + R2)
import { SCHEMA, SCHEMA_VERSION, MIGRATIONS } from "./schema.js";

const ROLE_NAMES = {
  admin: "ผู้ดูแลระบบ",
  office: "เจ้าหน้าที่สำนักงาน",
  director: "ผู้อำนวยการ",
  deputy: "รองผู้อำนวยการกลุ่มบริหารทั่วไป",
  staff: "เจ้าหน้าที่ผู้ดำเนินการ",
  user: "ครู/บุคลากร"
};
const STATUS_NAMES = {
  pending_office: "รอเจ้าหน้าที่สำนักงานตรวจสอบ",
  pending_deputy: "รอรองผู้อำนวยการพิจารณา",
  pending_director: "รอผู้อำนวยการพิจารณา",
  approved: "อนุมัติแล้ว รอดำเนินการ",
  done: "ดำเนินการเรียบร้อย",
  rejected: "ไม่อนุมัติ",
  returned: "ส่งคืนผู้ขอ",
  cancelled: "ยกเลิก"
};
const TYPES = ["อาหารว่าง", "อาหารกลางวัน", "รับรองการประชุม/สัมมนา", "รับรองผู้มาศึกษาดูงาน", "ประชุมครู", "อื่นๆ"];
const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
// PBKDF2 รอบน้อยพอให้อยู่ในงบ CPU 10 ms ของ Workers แผนฟรี แต่ยังมี salt ต่อผู้ใช้
const PBKDF2_ITER = 10000;
const CONFIG_KEYS = ["systemName", "schoolName", "orgUnit", "subject", "reqNoPrefix", "deputyName", "deputyTitle", "directorName", "directorTitle", "sessionHours", "telegramEnabled", "telegramToken", "telegramChatId", "telegramStaffChatId", "siteUrl", "emailEnabled", "emailGasUrl", "emailSecret", "emailSenderName"];
const PUBLIC_CONFIG_KEYS = ["systemName", "schoolName", "orgUnit", "subject", "reqNoPrefix", "deputyName", "deputyTitle", "directorName", "directorTitle", "emailEnabled"];
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
// รับเฉพาะลิงก์ Web app ของ Google Apps Script (กันการส่งข้อมูลไปที่อื่น)
const GAS_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/[\w.-]+\/)?macros\/s\/[\w-]+\/exec$/;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (msg, status = 400) => { throw new HttpError(status, msg); };
// เจ้าหน้าที่สำนักงาน มีสิทธิ์เท่าผู้ดูแลระบบ ยกเว้นตั้งค่าระบบ และจัดการบัญชีผู้ดูแลระบบ
const MANAGERS = ["admin", "office"];

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) fail("ยังไม่ได้ผูกฐานข้อมูล D1 (binding ชื่อ DB) กับโปรเจกต์ Pages", 500);
  let ver = null;
  try {
    const r = await env.DB.prepare("SELECT value FROM config WHERE key = 'schemaVersion'").first();
    ver = r ? r.value : null;
  } catch (e) { ver = null; }
  if (ver !== SCHEMA_VERSION) {
    if (ver === null) await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
    for (const sql of MIGRATIONS) {
      try { await env.DB.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    }
    await env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('schemaVersion', ?)").bind(SCHEMA_VERSION).run();
  }
  schemaReady = true;
}

export async function handle(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const c = {
    request, env, url,
    method: request.method,
    parts: url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean).map(decodeURIComponent),
    waitUntil: (p) => context.waitUntil(p)
  };
  try {
    await ensureSchema(env);
    const res = await route(c);
    return res instanceof Response ? res : json({ ok: true, data: res });
  } catch (e) {
    if (e instanceof HttpError) return json({ ok: false, message: e.message, auth: e.status === 401 ? false : undefined }, e.status);
    return json({ ok: false, message: "เกิดข้อผิดพลาดในระบบ: " + (e && e.message ? e.message : String(e)) }, 500);
  }
}

async function route(c) {
  const [a, b, d] = c.parts;
  const m = c.method;
  if (a === "bootstrap" && m === "GET") return bootstrap(c);
  if (a === "setup" && m === "POST") return setup(c);
  if (a === "login" && m === "POST") return login(c);
  if (a === "logout" && m === "POST") return logout(c);
  if (a === "calendar" && m === "GET") return calendar(c);
  if (a === "file" && m === "GET") return serveFile(c, c.parts.slice(1).join("/"));
  if (a === "requests") {
    if (!b && m === "GET") return listRequests(c);
    if (!b && m === "POST") return createRequest(c);
    if (b && !d && m === "GET") return getRequest(c, b);
    if (b && !d && m === "DELETE") return deleteRequest(c, b);
    if (b && !d && m === "PUT") return editRequest(c, b);
    if (b && d === "office" && m === "POST") return officeAction(c, b);
    if (b && d === "deputy" && m === "POST") return deputyAction(c, b);
    if (b && d === "director" && m === "POST") return directorAction(c, b);
    if (b && d === "done" && m === "POST") return doneAction(c, b);
    if (b && d === "cancel" && m === "POST") return cancelRequest(c, b);
  }
  if (a === "staff" && m === "GET") return staffList(c);
  if (a === "users") {
    if (!b && m === "GET") return listUsers(c);
    if (!b && m === "POST") return saveUser(c);
    if (b && m === "DELETE") return deleteUser(c, b);
  }
  if (a === "profile" && m === "POST") return saveProfile(c);
  if (a === "settings") {
    if (!b && m === "GET") return getSettings(c);
    if (!b && m === "POST") return saveSettings(c);
    if (b === "telegram-test" && m === "POST") return testTelegram(c);
    if (b === "email-test" && m === "POST") return testEmail(c);
  }
  fail("ไม่พบ API ที่เรียก", 404);
}

/* ---------- utilities ---------- */
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array((s.match(/.{2}/g) || []).map((h) => parseInt(h, 16)));
const uid = () => crypto.randomUUID();
const str = (v, max = 500) => String(v == null ? "" : v).trim().slice(0, max);
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0; };
async function sha256hex(s) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(s))); }
async function body(c) {
  try { return await c.request.json(); } catch (e) { fail("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
}
function bkk(d = new Date()) { return new Date(d.getTime() + 7 * 3600000); }
function nowText() { return bkk().toISOString().slice(0, 16).replace("T", " "); } // YYYY-MM-DD HH:mm (เวลาไทย)
function thDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
  if (!m) return "-";
  return parseInt(m[3], 10) + " " + TH_MONTHS[parseInt(m[2], 10) - 1] + " " + (parseInt(m[1], 10) + 543);
}
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z"));
const validTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const fullName = (u) => ((u.prefix || "") + (u.first_name || "") + " " + (u.last_name || "")).trim();

async function hashPassword(pw, saltHex, iter = PBKDF2_ITER) {
  const salt = saltHex ? unhex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
  return "pbkdf2$" + iter + "$" + hex(salt) + "$" + hex(bits);
}
async function verifyPassword(pw, stored) {
  const p = String(stored || "").split("$");
  if (p.length !== 4 || p[0] !== "pbkdf2") return false;
  const calc = await hashPassword(pw, p[2], parseInt(p[1], 10));
  if (calc.length !== stored.length) return false;
  let diff = 0;
  for (let i = 0; i < calc.length; i++) diff |= calc.charCodeAt(i) ^ stored.charCodeAt(i);
  return diff === 0;
}
function checkPassword(pw) {
  if (String(pw || "").length < 6) fail("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร");
}

async function getConfig(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM config").all();
  const cfg = {};
  results.forEach((r) => { cfg[r.key] = r.value; });
  return cfg;
}
function parseLocations(cfg) {
  try {
    const a = JSON.parse(cfg.locations || "[]");
    return Array.isArray(a) ? a.filter((x) => typeof x === "string" && x) : [];
  } catch (e) { return []; }
}
function fileUrl(key) { return key ? "/api/file/" + key : ""; }
function publicConfig(cfg) {
  const o = {};
  PUBLIC_CONFIG_KEYS.forEach((k) => { o[k] = cfg[k] || ""; });
  o.garudaUrl = cfg.garudaKey ? fileUrl(cfg.garudaKey) : "/assets/garuda.png";
  return o;
}

/* ---------- files (R2 ถ้าผูกไว้ ไม่เช่นนั้นเก็บใน D1) ---------- */
function parseDataUrl(dataUrl, maxBytes = 400 * 1024) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) fail("รูปแบบไฟล์รูปภาพไม่ถูกต้อง");
  const bin = atob(m[2]);
  if (bin.length > maxBytes) fail("ไฟล์รูปภาพมีขนาดใหญ่เกินไป");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { type: m[1], bytes };
}
async function putFile(env, prefix, dataUrl) {
  const f = parseDataUrl(dataUrl);
  const ext = f.type === "image/jpeg" ? "jpg" : f.type.split("/")[1];
  const key = prefix + "/" + uid() + "." + ext;
  if (env.BUCKET) await env.BUCKET.put(key, f.bytes, { httpMetadata: { contentType: f.type } });
  else await env.DB.prepare("INSERT INTO files (key, content_type, data, created_at) VALUES (?, ?, ?, ?)").bind(key, f.type, f.bytes, nowText()).run();
  return key;
}
async function deleteFile(env, key) {
  if (!key) return;
  if (env.BUCKET) await env.BUCKET.delete(key);
  await env.DB.prepare("DELETE FROM files WHERE key = ?").bind(key).run();
}
async function serveFile(c, key) {
  if (!/^(sign|garuda)\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(key)) fail("ไม่พบไฟล์", 404);
  const headers = { "Cache-Control": "public, max-age=31536000, immutable" };
  if (c.env.BUCKET) {
    const obj = await c.env.BUCKET.get(key);
    if (obj) {
      headers["Content-Type"] = (obj.httpMetadata && obj.httpMetadata.contentType) || "image/png";
      return new Response(obj.body, { headers });
    }
  }
  const row = await c.env.DB.prepare("SELECT content_type, data FROM files WHERE key = ?").bind(key).first();
  if (!row) fail("ไม่พบไฟล์", 404);
  headers["Content-Type"] = row.content_type;
  return new Response(new Uint8Array(row.data), { headers });
}

/* ---------- sessions ---------- */
async function sessionUser(c) {
  if (c.user !== undefined) return c.user;
  const h = c.request.headers.get("Authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  c.user = null;
  if (!tok) return null;
  const th = await sha256hex(tok);
  const row = await c.env.DB.prepare("SELECT u.*, s.expires_at AS s_exp FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?").bind(th).first();
  if (!row || row.s_exp < Date.now() || !row.active) return null;
  c.user = row;
  c.tokenHash = th;
  return row;
}
async function requireUser(c, roles) {
  const u = await sessionUser(c);
  if (!u) fail("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่", 401);
  if (roles && !roles.includes(u.role)) fail("คุณไม่มีสิทธิ์ดำเนินการนี้", 403);
  return u;
}
function pubUser(u) {
  return {
    id: u.id, username: u.username, prefix: u.prefix || "", firstName: u.first_name || "", lastName: u.last_name || "",
    fullName: fullName(u), position: u.position || "", department: u.department || "", phone: u.phone || "",
    role: u.role, roleName: ROLE_NAMES[u.role] || u.role, active: !!u.active, email: u.email || "",
    signatureUrl: fileUrl(u.signature_key), createdAt: u.created_at
  };
}
async function createSession(env, userId) {
  const cfg = await getConfig(env);
  const hours = Math.max(1, Math.min(720, parseInt(cfg.sessionHours, 10) || 12));
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(await sha256hex(token), userId, now + hours * 3600000, now)
  ]);
  return token;
}

async function counts(env, u) {
  const out = { pending: 0, tasks: 0 };
  if (!u) return out;
  const pendingOf = { office: "pending_office", deputy: "pending_deputy", director: "pending_director" };
  if (pendingOf[u.role]) {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM requests WHERE status = ?").bind(pendingOf[u.role]).first();
    out.pending = r ? r.n : 0;
  }
  if (u.role === "staff") {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM requests WHERE status = 'approved' AND assignees LIKE ?").bind('%"' + u.id + '"%').first();
    out.tasks = r ? r.n : 0;
  }
  return out;
}

/* ---------- public ---------- */
async function bootstrap(c) {
  const env = c.env;
  const cfg = await getConfig(env);
  const [deps, nUsers, staff] = await Promise.all([
    env.DB.prepare("SELECT name FROM departments ORDER BY sort, id").all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM users").first(),
    env.DB.prepare("SELECT id, prefix, first_name, last_name FROM users WHERE role = 'staff' AND active = 1 ORDER BY first_name").all()
  ]);
  const u = await sessionUser(c);
  return {
    config: publicConfig(cfg),
    departments: deps.results.map((r) => r.name),
    locations: parseLocations(cfg),
    staff: staff.results.map((s) => ({ id: s.id, name: fullName(s) })),
    types: TYPES,
    roles: ROLE_NAMES,
    statuses: STATUS_NAMES,
    needsSetup: !nUsers || nUsers.n === 0,
    user: u ? pubUser(u) : null,
    counts: await counts(env, u)
  };
}

async function setup(c) {
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
  if (n && n.n > 0) fail("ระบบถูกตั้งค่าเรียบร้อยแล้ว", 403);
  const d = await body(c);
  const username = str(d.username, 60).toLowerCase();
  if (!/^[a-z0-9._@-]{3,60}$/.test(username)) fail("ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - @ อย่างน้อย 3 ตัว");
  checkPassword(d.password);
  if (!str(d.firstName)) fail("กรุณากรอกชื่อ");
  const id = uid();
  const t = nowText();
  await c.env.DB.prepare("INSERT INTO users (id, username, password_hash, prefix, first_name, last_name, position, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'admin', 1, ?, ?)")
    .bind(id, username, await hashPassword(String(d.password)), str(d.prefix, 30), str(d.firstName, 100), str(d.lastName, 100), str(d.position, 100), t, t).run();
  const token = await createSession(c.env, id);
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  return { token, user: pubUser(u) };
}

async function login(c) {
  const d = await body(c);
  const username = str(d.username, 100).toLowerCase();
  const u = await c.env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
  if (!u || !(await verifyPassword(String(d.password || ""), u.password_hash))) fail("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
  if (!u.active) fail("บัญชีผู้ใช้นี้ถูกระงับการใช้งาน");
  const token = await createSession(c.env, u.id);
  return { token, user: pubUser(u), counts: await counts(c.env, u) };
}

async function logout(c) {
  const u = await sessionUser(c);
  if (u) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(c.tokenHash).run();
  return true;
}

async function calendar(c) {
  const from = c.url.searchParams.get("from") || "";
  const to = c.url.searchParams.get("to") || "";
  if (!validDate(from) || !validDate(to)) fail("ช่วงวันที่ไม่ถูกต้อง");
  // ผู้ใช้ทั่วไปเห็นเฉพาะภาพรวม ไม่ได้รับ id (id ใช้เปิดรายละเอียดคำขอ)
  const showId = !!(await sessionUser(c));
  const { results } = await c.env.DB.prepare(
    "SELECT id, req_no, use_date, time_start, time_end, activity, location, department, teachers, students, types, status FROM requests WHERE use_date BETWEEN ? AND ? AND status != 'cancelled' ORDER BY use_date, time_start LIMIT 1000"
  ).bind(from, to).all();
  return results.map((r) => ({
    id: showId ? r.id : "", reqNo: r.req_no, date: r.use_date, timeStart: r.time_start, timeEnd: r.time_end, activity: r.activity,
    location: r.location, department: r.department, total: (r.teachers || 0) + (r.students || 0),
    types: safeJson(r.types, []), status: r.status
  }));
}

/* ---------- requests ---------- */
function safeJson(s, dflt) { try { return JSON.parse(s); } catch (e) { return dflt; } }
function outRequest(r) {
  return {
    id: r.id, reqNo: r.req_no, yearBe: r.year_be, requesterId: r.requester_id, requesterName: r.requester_name,
    position: r.position, department: r.department, phone: r.phone, email: r.email || "", types: safeJson(r.types, []), otherDetail: r.other_detail,
    activity: r.activity, teachers: r.teachers, students: r.students, total: (r.teachers || 0) + (r.students || 0),
    date: r.use_date, timeStart: r.time_start, timeEnd: r.time_end, location: r.location, note: r.note,
    requesterSign: fileUrl(r.requester_sign), status: r.status, statusName: STATUS_NAMES[r.status] || r.status,
    deputyResult: r.deputy_result, deputyNote: r.deputy_note, assignees: safeJson(r.assignees, []),
    deputyName: r.deputy_name, deputySign: fileUrl(r.deputy_sign), deputyAt: r.deputy_at,
    directorResult: r.director_result, directorNote: r.director_note, directorName: r.director_name,
    directorSign: fileUrl(r.director_sign), directorAt: r.director_at,
    doneBy: r.done_by, doneAt: r.done_at, doneNote: r.done_note,
    history: safeJson(r.history, []), createdAt: r.created_at, updatedAt: r.updated_at
  };
}
function addHistory(r, by, action, note) {
  const h = safeJson(r.history, []);
  h.push({ at: nowText(), by, action, note: note || "" });
  return JSON.stringify(h);
}
async function loadRequest(env, id) {
  const r = await env.DB.prepare("SELECT * FROM requests WHERE id = ?").bind(id).first();
  if (!r) fail("ไม่พบคำขอนี้", 404);
  return r;
}

// ตรวจและจัดรูปแบบข้อมูลคำขอ (ใช้ทั้งตอนยื่นคำขอและตอนเจ้าหน้าที่สำนักงานแก้ไข)
function readRequestFields(d, u) {
  const v = {
    requester_name: str(d.requesterName, 150), position: str(d.position, 150), department: str(d.department, 150),
    phone: str(d.phone, 30), other_detail: str(d.otherDetail, 300), activity: str(d.activity, 500),
    teachers: int(d.teachers), students: int(d.students), use_date: str(d.date, 10),
    time_start: str(d.timeStart, 5), time_end: str(d.timeEnd, 5), location: str(d.location, 200), note: str(d.note, 500),
    email: str(d.email, 150).toLowerCase()
  };
  if (!v.email && u && u.email) v.email = u.email;
  if (v.email && !EMAIL_RE.test(v.email)) fail("รูปแบบอีเมลไม่ถูกต้อง");
  const types = Array.isArray(d.types) ? d.types.filter((t) => TYPES.includes(t)) : [];
  if (!v.requester_name) fail("กรุณากรอกชื่อ-นามสกุลผู้ขอ");
  if (!v.position) fail("กรุณากรอกตำแหน่ง");
  if (!v.department) fail("กรุณาเลือกกลุ่ม/งาน/กลุ่มสาระการเรียนรู้");
  if (!types.length) fail("กรุณาเลือกประเภทที่ขอความอนุเคราะห์อย่างน้อย 1 รายการ");
  if (types.includes("อื่นๆ") && !v.other_detail) fail("กรุณาระบุรายละเอียดของ 'อื่นๆ'");
  if (!types.includes("อื่นๆ")) v.other_detail = "";
  if (!v.activity) fail("กรุณากรอกชื่อกิจกรรม");
  if (v.teachers + v.students <= 0) fail("กรุณาระบุจำนวนครูหรือนักเรียน");
  if (!validDate(v.use_date)) fail("กรุณาเลือกวันที่ต้องการใช้");
  if (!validTime(v.time_start) || !validTime(v.time_end)) fail("กรุณาระบุเวลาเริ่มและเวลาสิ้นสุด");
  if (v.time_end < v.time_start) fail("เวลาสิ้นสุดต้องไม่น้อยกว่าเวลาเริ่ม");
  if (!v.location) fail("กรุณากรอกสถานที่");
  v.types = types;
  return v;
}

async function createRequest(c) {
  const d = await body(c);
  if (str(d.website)) fail("ไม่สามารถส่งคำขอได้"); // honeypot กันบอท
  const u = await sessionUser(c);
  const v = readRequestFields(d, u);
  const types = v.types;

  let signKey = "";
  if (d.sign) {
    signKey = await putFile(c.env, "sign", d.sign);
    if (u && d.saveSign) await c.env.DB.prepare("UPDATE users SET signature_key = ?, updated_at = ? WHERE id = ?").bind(signKey, nowText(), u.id).run();
  } else if (u && u.signature_key) signKey = u.signature_key;
  if (!signKey) fail("กรุณาลงลายมือชื่อผู้ขอ");

  const cfg = await getConfig(c.env);
  const yearBe = bkk().getUTCFullYear() + 543;
  // มีเจ้าหน้าที่สำนักงานที่ใช้งานอยู่ = ต้องผ่านการตรวจสอบก่อน ไม่มี = ส่งตรงถึงรองผู้อำนวยการ
  const hasOffice = await c.env.DB.prepare("SELECT 1 AS x FROM users WHERE role = 'office' AND active = 1 LIMIT 1").first();
  const startStatus = hasOffice ? "pending_office" : "pending_deputy";
  const t = nowText();
  const id = uid();
  const by = v.requester_name + (u ? "" : " (ผู้ใช้ทั่วไป)");
  const history = JSON.stringify([{ at: t, by, action: "ยื่นคำขอ", note: "" }]);
  let reqNo = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await c.env.DB.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM requests WHERE year_be = ?").bind(yearBe).first();
    const seq = r.n + attempt;
    reqNo = (cfg.reqNoPrefix || "") + seq + "/" + yearBe;
    try {
      await c.env.DB.prepare(
        "INSERT INTO requests (id, year_be, seq, req_no, requester_id, requester_name, position, department, phone, types, other_detail, activity, teachers, students, use_date, time_start, time_end, location, note, requester_sign, email, status, history, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(id, yearBe, seq, reqNo, u ? u.id : null, v.requester_name, v.position, v.department, v.phone, JSON.stringify(types), v.other_detail,
        v.activity, v.teachers, v.students, v.use_date, v.time_start, v.time_end, v.location, v.note, signKey, v.email, startStatus, history, t, t).run();
      break;
    } catch (e) {
      if (attempt === 3 || !/UNIQUE/i.test(String(e && e.message))) throw e;
    }
  }
  const row = await loadRequest(c.env, id);
  notify(c, cfg, row, "📝 <b>คำขอใหม่</b>", "ยื่นคำขอเมื่อ " + t + " • " + STATUS_NAMES[startStatus]);
  return outRequest(row);
}

async function getRequest(c, id) {
  // id เป็น UUID ที่เดาไม่ได้ ใช้เป็นลิงก์ติดตามคำขอสำหรับผู้ใช้ทั่วไปได้
  const r = await loadRequest(c.env, id);
  return outRequest(r);
}

async function listRequests(c) {
  const u = await requireUser(c);
  const q = c.url.searchParams;
  const scope = q.get("scope") || "mine";
  let sql = "SELECT * FROM requests WHERE 1=1";
  const args = [];
  if (scope === "mine") { sql += " AND requester_id = ?"; args.push(u.id); }
  else if (scope === "pending") {
    if (u.role === "office") sql += " AND status = 'pending_office'";
    else if (u.role === "deputy") sql += " AND status = 'pending_deputy'";
    else if (u.role === "director") sql += " AND status = 'pending_director'";
    else fail("คุณไม่มีสิทธิ์ดำเนินการนี้", 403);
  } else if (scope === "tasks") {
    if (u.role !== "staff") fail("คุณไม่มีสิทธิ์ดำเนินการนี้", 403);
    sql += " AND status IN ('approved', 'done') AND assignees LIKE ?"; args.push('%"' + u.id + '"%');
  } else if (scope === "all") {
    if (u.role === "user") fail("คุณไม่มีสิทธิ์ดำเนินการนี้", 403);
  } else fail("ขอบเขตข้อมูลไม่ถูกต้อง");
  const from = q.get("from"), to = q.get("to"), status = q.get("status");
  if (from && validDate(from)) { sql += " AND use_date >= ?"; args.push(from); }
  if (to && validDate(to)) { sql += " AND use_date <= ?"; args.push(to); }
  if (status && STATUS_NAMES[status]) { sql += " AND status = ?"; args.push(status); }
  sql += scope === "pending" ? " ORDER BY use_date, time_start LIMIT 500" : " ORDER BY use_date DESC, time_start DESC LIMIT 2000";
  const { results } = await c.env.DB.prepare(sql).bind(...args).all();
  return results.map(outRequest);
}

async function signFor(c, u, d) {
  if (d.sign) {
    const key = await putFile(c.env, "sign", d.sign);
    await c.env.DB.prepare("UPDATE users SET signature_key = ?, updated_at = ? WHERE id = ?").bind(key, nowText(), u.id).run();
    return key;
  }
  if (!u.signature_key) fail("กรุณาลงลายมือชื่อก่อนพิจารณา");
  return u.signature_key;
}

async function officeAction(c, id) {
  const u = await requireUser(c, MANAGERS);
  const d = await body(c);
  const r = await loadRequest(c.env, id);
  if (r.status !== "pending_office") fail("คำขอนี้ไม่ได้อยู่ในขั้นตอนตรวจสอบของเจ้าหน้าที่สำนักงาน");
  const result = d.result === "forward" ? "forward" : d.result === "return" ? "return" : "";
  if (!result) fail("กรุณาเลือกผลการตรวจสอบ");
  const note = str(d.note, 300);
  if (result === "return" && !note) fail("กรุณาระบุเหตุผลที่ส่งคืนผู้ขอ");
  const name = fullName(u);
  const status = result === "forward" ? "pending_deputy" : "returned";
  const h = safeJson(r.history, []);
  h.push({ at: nowText(), by: name + " (" + ROLE_NAMES[u.role] + ")", action: result === "forward" ? "ตรวจสอบแล้ว เสนอรองผู้อำนวยการ" : "ส่งคืนผู้ขอ", note, step: "office", result });
  const res = await c.env.DB.prepare("UPDATE requests SET status = ?, history = ?, updated_at = ? WHERE id = ? AND status = 'pending_office'")
    .bind(status, JSON.stringify(h), nowText(), id).run();
  if (!res.meta || res.meta.changes === 0) fail("คำขอนี้ถูกดำเนินการไปแล้ว กรุณารีเฟรชหน้า");
  const row = await loadRequest(c.env, id);
  const cfg = await getConfig(c.env);
  if (result === "forward") notify(c, cfg, row, "📋 <b>เจ้าหน้าที่สำนักงานตรวจสอบแล้ว</b>", "รอรองผู้อำนวยการพิจารณา" + (note ? " • หมายเหตุ: " + note : ""));
  else notify(c, cfg, row, "↩️ <b>ส่งคืนผู้ขอ</b> (เจ้าหน้าที่สำนักงาน)", "เหตุผล: " + note);
  return outRequest(row);
}

// เจ้าหน้าที่สำนักงาน/ผู้ดูแลระบบ แก้ไขข้อมูลคำขอระหว่างรอตรวจสอบ (ก่อนเสนอรองผู้อำนวยการ)
const EDIT_FIELDS = [
  ["requester_name", "ชื่อ-นามสกุล"], ["position", "ตำแหน่ง"], ["department", "กลุ่ม/งาน"], ["phone", "เบอร์โทรศัพท์"], ["email", "อีเมล"],
  ["types", "ประเภทที่ขอ"], ["other_detail", "รายละเอียด อื่นๆ"], ["activity", "กิจกรรม"], ["teachers", "จำนวนครู"], ["students", "จำนวนนักเรียน"],
  ["use_date", "วันที่"], ["time_start", "เวลาเริ่ม"], ["time_end", "เวลาสิ้นสุด"], ["location", "สถานที่"], ["note", "หมายเหตุ"]
];
async function editRequest(c, id) {
  const u = await requireUser(c, MANAGERS);
  const d = await body(c);
  const r = await loadRequest(c.env, id);
  if (r.status !== "pending_office") fail("แก้ไขได้เฉพาะคำขอที่รอเจ้าหน้าที่สำนักงานตรวจสอบเท่านั้น");
  const rev = safeJson(r.history, []).length; // ทุกการแก้ไข/พิจารณาจะเพิ่มประวัติ 1 รายการ ใช้เป็นเลขรุ่นของคำขอ
  if (d.rev != null && Number(d.rev) !== rev) fail("คำขอนี้ถูกแก้ไขโดยผู้อื่นระหว่างที่คุณกำลังแก้ไข กรุณาเปิดหน้าใหม่แล้วแก้ไขอีกครั้ง");
  const v = readRequestFields(d, null);
  const reason = str(d.editReason, 300);
  const nv = Object.assign({}, v, { types: JSON.stringify(v.types) });
  const changed = EDIT_FIELDS.filter((f) => String(nv[f[0]] == null ? "" : nv[f[0]]) !== String(r[f[0]] == null ? "" : r[f[0]]));
  if (!changed.length) fail("ไม่มีข้อมูลที่เปลี่ยนแปลง");
  const h = safeJson(r.history, []);
  const what = "แก้ไข: " + changed.map((f) => f[1]).join(", ");
  h.push({ at: nowText(), by: fullName(u) + " (" + ROLE_NAMES[u.role] + ")", action: "แก้ไขข้อมูลคำขอ", note: (what + (reason ? " • เหตุผล: " + reason : "")).slice(0, 500) });
  const t = nowText();
  const res = await c.env.DB.prepare(
    "UPDATE requests SET requester_name = ?, position = ?, department = ?, phone = ?, email = ?, types = ?, other_detail = ?, activity = ?, teachers = ?, students = ?, use_date = ?, time_start = ?, time_end = ?, location = ?, note = ?, history = ?, updated_at = ? WHERE id = ? AND status = 'pending_office' AND json_array_length(history) = ?"
  ).bind(v.requester_name, v.position, v.department, v.phone, v.email, nv.types, v.other_detail, v.activity, v.teachers, v.students, v.use_date,
    v.time_start, v.time_end, v.location, v.note, JSON.stringify(h), t, id, rev).run();
  if (!res.meta || res.meta.changes === 0) fail("คำขอนี้ถูกแก้ไขหรือดำเนินการไปแล้ว กรุณารีเฟรชหน้าแล้วลองใหม่");
  return outRequest(await loadRequest(c.env, id));
}

async function deputyAction(c, id) {
  const u = await requireUser(c, ["deputy"]);
  const d = await body(c);
  const r = await loadRequest(c.env, id);
  if (r.status !== "pending_deputy") fail("คำขอนี้ไม่ได้อยู่ในขั้นตอนของคุณ");
  const result = d.result === "approve" ? "approve" : d.result === "reject" ? "reject" : "";
  if (!result) fail("กรุณาเลือกความเห็น");
  const note = str(d.note, 300);
  if (result === "reject" && !note) fail("กรุณาระบุเหตุผลที่ไม่อนุเคราะห์");
  let assignees = [];
  if (result === "approve") {
    const ids = Array.isArray(d.assignees) ? d.assignees.map(String).slice(0, 20) : [];
    if (!ids.length) fail("กรุณาเลือกผู้ดำเนินการอย่างน้อย 1 คน");
    const { results } = await c.env.DB.prepare("SELECT * FROM users WHERE role = 'staff' AND active = 1").all();
    assignees = results.filter((s) => ids.includes(s.id)).map((s) => ({ id: s.id, name: fullName(s) }));
    if (!assignees.length) fail("ไม่พบผู้ดำเนินการที่เลือก");
  }
  const sign = await signFor(c, u, d);
  const status = result === "approve" ? "pending_director" : "rejected";
  const name = fullName(u);
  await c.env.DB.prepare(
    "UPDATE requests SET status = ?, deputy_result = ?, deputy_note = ?, assignees = ?, deputy_id = ?, deputy_name = ?, deputy_sign = ?, deputy_at = ?, history = ?, updated_at = ? WHERE id = ? AND status = 'pending_deputy'"
  ).bind(status, result, note, JSON.stringify(assignees), u.id, name, sign, nowText(),
    addHistory(r, name + " (รองผู้อำนวยการ)", result === "approve" ? "เห็นควรอนุเคราะห์" : "ไม่อนุเคราะห์", note), nowText(), id).run();
  const row = await loadRequest(c.env, id);
  const cfg = await getConfig(c.env);
  if (result === "approve") {
    notify(c, cfg, row, "📨 <b>รองผู้อำนวยการเห็นควรอนุเคราะห์</b>", "มอบหมายให้ " + assigneeNames(row) + " • รอผู้อำนวยการพิจารณา");
    notifyStaff(c, cfg, row, "📢 <b>มอบหมายงานจัดเตรียมอาหาร</b>", "รองผู้อำนวยการมอบหมายให้: " + assigneeNames(row) + (note ? " • หมายเหตุ: " + note : "") + " • รอผู้อำนวยการอนุมัติ");
  } else notify(c, cfg, row, "⛔ <b>ไม่อนุเคราะห์</b> (รองผู้อำนวยการ)", "เหตุผล: " + note);
  return outRequest(row);
}

async function directorAction(c, id) {
  const u = await requireUser(c, ["director"]);
  const d = await body(c);
  const r = await loadRequest(c.env, id);
  if (r.status !== "pending_director") fail("คำขอนี้ไม่ได้อยู่ในขั้นตอนของคุณ");
  const result = d.result === "approve" ? "approve" : d.result === "reject" ? "reject" : "";
  if (!result) fail("กรุณาเลือกผลการพิจารณา");
  const note = str(d.note, 300);
  if (result === "reject" && !note) fail("กรุณาระบุเหตุผลที่ไม่อนุมัติ");
  const sign = await signFor(c, u, d);
  const name = fullName(u);
  await c.env.DB.prepare(
    "UPDATE requests SET status = ?, director_result = ?, director_note = ?, director_id = ?, director_name = ?, director_sign = ?, director_at = ?, history = ?, updated_at = ? WHERE id = ? AND status = 'pending_director'"
  ).bind(result === "approve" ? "approved" : "rejected", result, note, u.id, name, sign, nowText(),
    addHistory(r, name + " (ผู้อำนวยการ)", result === "approve" ? "อนุมัติ" : "ไม่อนุมัติ", note), nowText(), id).run();
  const row = await loadRequest(c.env, id);
  const cfg = await getConfig(c.env);
  if (result === "approve") {
    notify(c, cfg, row, "✅ <b>ผู้อำนวยการอนุมัติแล้ว</b>", "มอบหมายให้ " + assigneeNames(row) + " ดำเนินการ");
    notifyStaff(c, cfg, row, "✅ <b>ผู้อำนวยการอนุมัติแล้ว เริ่มดำเนินการได้</b>", "ผู้ดำเนินการ: " + assigneeNames(row) + (note ? " • หมายเหตุ: " + note : ""));
    if (cfg.emailEnabled === "true" && row.email) c.waitUntil(emailApproved(c, cfg, row));
  } else {
    notify(c, cfg, row, "⛔ <b>ไม่อนุมัติ</b> (ผู้อำนวยการ)", "เหตุผล: " + note);
    notifyStaff(c, cfg, row, "⛔ <b>ผู้อำนวยการไม่อนุมัติ งานนี้ไม่ต้องดำเนินการ</b>", "เหตุผล: " + note);
  }
  return outRequest(row);
}

async function doneAction(c, id) {
  const u = await requireUser(c, ["staff", ...MANAGERS]);
  const d = await body(c);
  const r = await loadRequest(c.env, id);
  if (r.status !== "approved") fail("คำขอนี้ยังไม่อยู่ในสถานะรอดำเนินการ");
  if (u.role === "staff" && !safeJson(r.assignees, []).some((a) => a.id === u.id)) fail("คุณไม่ได้รับมอบหมายคำขอนี้", 403);
  const note = str(d.note, 300);
  const name = fullName(u);
  await c.env.DB.prepare("UPDATE requests SET status = 'done', done_by = ?, done_at = ?, done_note = ?, history = ?, updated_at = ? WHERE id = ?")
    .bind(name, nowText(), note, addHistory(r, name, "ดำเนินการเรียบร้อย", note), nowText(), id).run();
  const row = await loadRequest(c.env, id);
  const cfg = await getConfig(c.env);
  notify(c, cfg, row, "🍱 <b>ดำเนินการเรียบร้อย</b>", "โดย " + name + (note ? " : " + note : ""));
  return outRequest(row);
}

async function cancelRequest(c, id) {
  const u = await requireUser(c);
  const d = await body(c);
  const r = await loadRequest(c.env, id);
  const own = r.requester_id && r.requester_id === u.id;
  if (MANAGERS.includes(u.role)) {
    if (r.status === "done" || r.status === "cancelled") fail("ไม่สามารถยกเลิกคำขอนี้ได้");
  } else if (!own || (r.status !== "pending_office" && r.status !== "pending_deputy")) fail("ยกเลิกได้เฉพาะคำขอของตนเองที่ยังไม่ได้รับการพิจารณา");
  const note = str(d.note, 300);
  const name = fullName(u);
  await c.env.DB.prepare("UPDATE requests SET status = 'cancelled', history = ?, updated_at = ? WHERE id = ?")
    .bind(addHistory(r, name, "ยกเลิกคำขอ", note), nowText(), id).run();
  const row = await loadRequest(c.env, id);
  const cfg = await getConfig(c.env);
  notify(c, cfg, row, "🚫 <b>ยกเลิกคำขอ</b>", "โดย " + name + (note ? " : " + note : ""));
  // ครูได้รับแจ้งมอบหมายไปแล้ว ต้องแจ้งยกเลิกในกลุ่มครูด้วย
  if (r.status === "pending_director" || r.status === "approved") notifyStaff(c, cfg, row, "🚫 <b>ยกเลิกคำขอ งานนี้ไม่ต้องดำเนินการ</b>", "โดย " + name + (note ? " : " + note : ""));
  return outRequest(row);
}

async function deleteRequest(c, id) {
  await requireUser(c, MANAGERS);
  const r = await loadRequest(c.env, id);
  await c.env.DB.prepare("DELETE FROM requests WHERE id = ?").bind(id).run();
  if (!r.requester_id && r.requester_sign) await deleteFile(c.env, r.requester_sign);
  return true;
}

/* ---------- users ---------- */
async function staffList(c) {
  await requireUser(c, ["deputy", "director", ...MANAGERS]);
  const { results } = await c.env.DB.prepare("SELECT * FROM users WHERE role = 'staff' AND active = 1 ORDER BY first_name").all();
  return results.map((u) => ({ id: u.id, name: fullName(u), position: u.position || "" }));
}
async function listUsers(c) {
  await requireUser(c, MANAGERS);
  const { results } = await c.env.DB.prepare("SELECT * FROM users ORDER BY role, first_name").all();
  return results.map(pubUser);
}
async function saveUser(c) {
  const me = await requireUser(c, MANAGERS);
  const d = await body(c);
  if (me.role !== "admin" && d.role === "admin") fail("เฉพาะผู้ดูแลระบบเท่านั้นที่กำหนดบทบาทผู้ดูแลระบบได้", 403);
  const username = str(d.username, 60).toLowerCase();
  if (!/^[a-z0-9._@-]{3,60}$/.test(username)) fail("ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - @ อย่างน้อย 3 ตัว");
  if (!ROLE_NAMES[d.role]) fail("กรุณาเลือกบทบาท");
  if (!str(d.firstName)) fail("กรุณากรอกชื่อ");
  const dup = await c.env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first();
  if (dup && dup.id !== d.id) fail("ชื่อผู้ใช้นี้มีอยู่แล้ว");
  const t = nowText();
  const email = str(d.email, 150).toLowerCase();
  if (email && !EMAIL_RE.test(email)) fail("รูปแบบอีเมลไม่ถูกต้อง");
  const vals = [str(d.prefix, 30), str(d.firstName, 100), str(d.lastName, 100), str(d.position, 150), str(d.department, 150), str(d.phone, 30), email, d.role, d.active === false ? 0 : 1];
  if (d.id) {
    const old = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(d.id).first();
    if (!old) fail("ไม่พบผู้ใช้", 404);
    if (me.role !== "admin" && old.role === "admin") fail("เฉพาะผู้ดูแลระบบเท่านั้นที่แก้ไขบัญชีผู้ดูแลระบบได้", 403);
    if (old.id === me.id && (d.role !== me.role || d.active === false)) fail("ไม่สามารถเปลี่ยนบทบาทหรือระงับบัญชีของตนเองได้");
    await c.env.DB.prepare("UPDATE users SET username = ?, prefix = ?, first_name = ?, last_name = ?, position = ?, department = ?, phone = ?, email = ?, role = ?, active = ?, updated_at = ? WHERE id = ?")
      .bind(username, ...vals, t, d.id).run();
    if (d.password) {
      checkPassword(d.password);
      await c.env.DB.batch([
        c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(String(d.password)), d.id),
        c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(d.id)
      ]);
    }
    if (d.active === false) await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(d.id).run();
  } else {
    checkPassword(d.password);
    await c.env.DB.prepare("INSERT INTO users (id, username, password_hash, prefix, first_name, last_name, position, department, phone, email, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(uid(), username, await hashPassword(String(d.password)), ...vals, t, t).run();
  }
  return listUsers(c);
}
async function deleteUser(c, id) {
  const me = await requireUser(c, MANAGERS);
  if (id === me.id) fail("ไม่สามารถลบบัญชีของตนเองได้");
  const target = await c.env.DB.prepare("SELECT role FROM users WHERE id = ?").bind(id).first();
  if (target && target.role === "admin" && me.role !== "admin") fail("เฉพาะผู้ดูแลระบบเท่านั้นที่ลบบัญชีผู้ดูแลระบบได้", 403);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id)
  ]);
  return listUsers(c);
}
async function saveProfile(c) {
  const u = await requireUser(c);
  const d = await body(c);
  if (!str(d.firstName)) fail("กรุณากรอกชื่อ");
  const email = str(d.email, 150).toLowerCase();
  if (email && !EMAIL_RE.test(email)) fail("รูปแบบอีเมลไม่ถูกต้อง");
  const t = nowText();
  await c.env.DB.prepare("UPDATE users SET prefix = ?, first_name = ?, last_name = ?, position = ?, department = ?, phone = ?, email = ?, updated_at = ? WHERE id = ?")
    .bind(str(d.prefix, 30), str(d.firstName, 100), str(d.lastName, 100), str(d.position, 150), str(d.department, 150), str(d.phone, 30), email, t, u.id).run();
  if (d.newPassword) {
    if (!(await verifyPassword(String(d.currentPassword || ""), u.password_hash))) fail("รหัสผ่านปัจจุบันไม่ถูกต้อง");
    checkPassword(d.newPassword);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(String(d.newPassword)), u.id),
      c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(u.id, c.tokenHash)
    ]);
  }
  if (d.sign) {
    const key = await putFile(c.env, "sign", d.sign);
    await c.env.DB.prepare("UPDATE users SET signature_key = ? WHERE id = ?").bind(key, u.id).run();
  } else if (d.removeSign) {
    await c.env.DB.prepare("UPDATE users SET signature_key = '' WHERE id = ?").bind(u.id).run();
  }
  const row = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(u.id).first();
  return pubUser(row);
}

/* ---------- settings ---------- */
async function getSettings(c) {
  await requireUser(c, ["admin"]);
  const cfg = await getConfig(c.env);
  const o = {};
  CONFIG_KEYS.forEach((k) => { o[k] = cfg[k] || ""; });
  o.garudaUrl = publicConfig(cfg).garudaUrl;
  o.storage = c.env.BUCKET ? "R2" : "D1";
  o.telegramLastError = cfg.telegramLastError || "";
  const deps = await c.env.DB.prepare("SELECT name FROM departments ORDER BY sort, id").all();
  o.departments = deps.results.map((r) => r.name);
  o.locations = parseLocations(cfg);
  return o;
}
async function saveSettings(c) {
  await requireUser(c, ["admin"]);
  const d = await body(c);
  const stmts = [];
  CONFIG_KEYS.forEach((k) => {
    if (d[k] === undefined) return;
    let v = str(d[k], k === "telegramToken" ? 200 : 300);
    if (k === "telegramEnabled" || k === "emailEnabled") v = v === "true" ? "true" : "false";
    if (k === "emailGasUrl" && v && !GAS_URL_RE.test(v)) fail("ลิงก์ Google Apps Script ต้องเป็นลิงก์ Web app รูปแบบ https://script.google.com/macros/s/.../exec");
    if (k === "sessionHours") v = String(Math.max(1, Math.min(720, parseInt(v, 10) || 12)));
    if (k === "siteUrl") v = v.replace(/\/+$/, "");
    stmts.push(c.env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)").bind(k, v));
  });
  if (d.garuda) {
    const key = await putFile(c.env, "garuda", d.garuda);
    stmts.push(c.env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('garudaKey', ?)").bind(key));
  } else if (d.resetGaruda) {
    stmts.push(c.env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('garudaKey', '')"));
  }
  if (Array.isArray(d.departments)) {
    const names = [...new Set(d.departments.map((x) => str(x, 150)).filter(Boolean))].slice(0, 100);
    if (!names.length) fail("กรุณาระบุกลุ่ม/งานอย่างน้อย 1 รายการ");
    stmts.push(c.env.DB.prepare("DELETE FROM departments"));
    names.forEach((n, i) => stmts.push(c.env.DB.prepare("INSERT INTO departments (name, sort) VALUES (?, ?)").bind(n, i + 1)));
  }
  if (Array.isArray(d.locations)) {
    const locs = [...new Set(d.locations.map((x) => str(x, 150)).filter(Boolean))].slice(0, 100);
    stmts.push(c.env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('locations', ?)").bind(JSON.stringify(locs)));
  }
  if (stmts.length) await c.env.DB.batch(stmts);
  return getSettings(c);
}

/* ---------- Telegram ---------- */
const tgEsc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
async function sendTelegram(token, chatIds, text) {
  const ids = String(chatIds || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!token || !ids.length) throw new Error("ยังไม่ได้ตั้งค่า Bot Token หรือ Chat ID");
  for (const id of ids) {
    const res = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: id, text, parse_mode: "HTML", disable_web_page_preview: true })
    });
    const b = await res.json().catch(() => ({}));
    if (!b.ok) throw new Error("Telegram (" + id + "): " + (b.description || "HTTP " + res.status));
  }
}
function requestMessage(cfg, r, title, extra, origin) {
  const types = safeJson(r.types, []).map((t) => (t === "อื่นๆ" && r.other_detail ? "อื่นๆ (" + r.other_detail + ")" : t)).join(", ");
  const total = (r.teachers || 0) + (r.students || 0);
  const site = (cfg.siteUrl || origin || "").replace(/\/+$/, "");
  const lines = [
    title,
    "เลขที่: <b>" + tgEsc(r.req_no) + "</b>",
    "",
    "👤 ผู้ขอ: " + tgEsc(r.requester_name) + " (" + tgEsc(r.position) + ")",
    "🏫 กลุ่ม/งาน: " + tgEsc(r.department),
    "🍽️ ขอ: " + tgEsc(types),
    "📌 กิจกรรม: " + tgEsc(r.activity),
    "👥 ครู " + (r.teachers || 0) + " คน / นักเรียน " + (r.students || 0) + " คน (รวม " + total + " คน)",
    "📅 วันที่: " + thDate(r.use_date) + " เวลา " + tgEsc(r.time_start) + " - " + tgEsc(r.time_end) + " น.",
    "📍 สถานที่: " + tgEsc(r.location)
  ];
  if (extra) lines.push("", "💬 " + tgEsc(extra));
  lines.push("สถานะ: " + tgEsc(STATUS_NAMES[r.status] || r.status));
  if (site) lines.push("", "🔗 " + site + "/#/request/" + r.id);
  return lines.join("\n");
}
const assigneeNames = (r) => safeJson(r.assignees, []).map((a) => a.name).join(", ") || "-";
// ส่งเบื้องหลัง ถ้าส่งไม่สำเร็จให้จดข้อผิดพลาดล่าสุดไว้ แสดงในหน้าตั้งค่า
function tgPost(c, cfg, chatIds, text) {
  if (cfg.telegramEnabled !== "true" || !cfg.telegramToken || !String(chatIds || "").trim()) return;
  c.waitUntil(sendTelegram(cfg.telegramToken, chatIds, text).catch((e) => {
    const msg = String((e && e.message) || e).split(cfg.telegramToken).join("***").slice(0, 300);
    return c.env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('telegramLastError', ?)").bind(nowText() + " • " + msg).run().catch(() => {});
  }));
}
// กลุ่มหลัก: ทุกขั้นตอน ตั้งแต่ยื่นคำขอ
function notify(c, cfg, r, title, extra) {
  tgPost(c, cfg, cfg.telegramChatId, requestMessage(cfg, r, title, extra, c.url.origin));
}
// กลุ่มย่อยครูผู้ดำเนินการ: เมื่อรองผู้อำนวยการมอบหมาย และผลการพิจารณาของผู้อำนวยการ
function notifyStaff(c, cfg, r, title, extra) {
  tgPost(c, cfg, cfg.telegramStaffChatId, requestMessage(cfg, r, title, extra, c.url.origin));
}
async function testTelegram(c) {
  const u = await requireUser(c, ["admin"]);
  const d = await body(c);
  const cfg = await getConfig(c.env);
  const staff = d.target === "staff";
  const token = str(d.telegramToken, 200) || cfg.telegramToken;
  const chat = staff ? (str(d.telegramStaffChatId, 300) || cfg.telegramStaffChatId) : (str(d.telegramChatId, 300) || cfg.telegramChatId);
  if (!chat) fail(staff ? "กรุณากรอก Chat ID ของกลุ่มครูผู้ดำเนินการ" : "กรุณากรอก Chat ID ของกลุ่มหลัก");
  try {
    await sendTelegram(token, chat, "✅ <b>ทดสอบการแจ้งเตือน" + (staff ? " (กลุ่มครูผู้ดำเนินการ)" : " (กลุ่มหลัก)") + "</b>\n" + tgEsc(cfg.systemName || "") + "\nเชื่อมต่อ Telegram สำเร็จ\nโดย " + tgEsc(fullName(u)) + " เมื่อ " + nowText());
  } catch (e) { fail(String(e.message).split(token).join("***")); }
  await c.env.DB.prepare("DELETE FROM config WHERE key = 'telegramLastError'").run();
  return true;
}

/* ---------- อีเมลแจ้งผู้ขอ (ส่งผ่าน Google Apps Script ของโรงเรียน ใช้ Gmail ส่ง ไม่ต้องมีโดเมน) ---------- */
async function sendEmail(conf, msg) {
  if (!GAS_URL_RE.test(conf.url || "")) throw new Error("ยังไม่ได้ตั้งค่าลิงก์ Google Apps Script หรือรูปแบบลิงก์ไม่ถูกต้อง");
  if (!conf.secret) throw new Error("ยังไม่ได้ตั้งค่ารหัสลับ (Secret)");
  const res = await fetch(conf.url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ secret: conf.secret, name: conf.name || "", to: msg.to, subject: msg.subject, html: msg.html, text: msg.text }),
    redirect: "follow"
  });
  const t = await res.text();
  let b = null;
  try { b = JSON.parse(t); } catch (e) { /* ไม่ใช่ JSON */ }
  if (!b) throw new Error("Apps Script ตอบกลับไม่ถูกต้อง (HTTP " + res.status + ") ตรวจสอบว่า Deploy เป็น Web app และตั้งสิทธิ์ผู้เข้าถึงเป็น Anyone");
  if (!b.ok) throw new Error(b.message || "ส่งอีเมลไม่สำเร็จ");
  return b;
}
function emailConf(cfg) {
  return { url: cfg.emailGasUrl, secret: cfg.emailSecret, name: cfg.emailSenderName || cfg.systemName || "" };
}
function approvedEmail(cfg, r, origin) {
  const types = safeJson(r.types, []).map((t) => (t === "อื่นๆ" && r.other_detail ? "อื่นๆ (" + r.other_detail + ")" : t)).join(", ");
  const who = safeJson(r.assignees, []).map((a) => a.name).join(", ");
  const total = (r.teachers || 0) + (r.students || 0);
  const site = (cfg.siteUrl || origin || "").replace(/\/+$/, "");
  const link = site ? site + "/#/request/" + r.id : "";
  const e = tgEsc;
  const rows = [
    ["เลขที่คำขอ", r.req_no], ["กิจกรรม", r.activity], ["ขอความอนุเคราะห์", types],
    ["วันที่ใช้", thDate(r.use_date) + " เวลา " + r.time_start + " - " + r.time_end + " น."], ["สถานที่", r.location],
    ["จำนวน", "ครู " + (r.teachers || 0) + " คน / นักเรียน " + (r.students || 0) + " คน (รวม " + total + " คน)"],
    ["ผู้อนุมัติ", (r.director_name || "") + " (ผู้อำนวยการ)"], ["ผู้ดำเนินการ", who || "-"]
  ];
  const html = "<div style=\"font-family:Tahoma,'Sarabun',sans-serif;max-width:600px;margin:0 auto;border:1px solid #C3CEE2;border-radius:10px;overflow:hidden\">" +
    "<div style=\"background:#1E3A8A;color:#fff;padding:16px 20px;border-bottom:4px solid #FACC15\"><div style=\"font-size:18px;font-weight:bold\">" + e(cfg.systemName || "") + "</div>" +
    "<div style=\"font-size:13px;color:#DBEAFE\">" + e(cfg.schoolName || "") + "</div></div>" +
    "<div style=\"padding:20px;color:#0F172A;font-size:15px;line-height:1.6\"><p style=\"margin:0 0 12px\">เรียน " + e(r.requester_name) + "</p>" +
    "<p style=\"margin:0 0 16px\">คำขอความอนุเคราะห์ของท่าน <b style=\"color:#15803D\">ได้รับการอนุมัติจากผู้อำนวยการแล้ว</b></p>" +
    "<table style=\"width:100%;border-collapse:collapse;font-size:14px\">" + rows.map((x) =>
      "<tr><td style=\"padding:6px 8px;border-bottom:1px solid #E6EDF9;color:#334155;white-space:nowrap;vertical-align:top\">" + e(x[0]) + "</td><td style=\"padding:6px 8px;border-bottom:1px solid #E6EDF9\">" + e(x[1]) + "</td></tr>").join("") + "</table>" +
    (link ? "<p style=\"margin:20px 0 4px\"><a href=\"" + e(link) + "\" style=\"display:inline-block;background:#FACC15;color:#172554;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px\">ดูรายละเอียด / พิมพ์บันทึกข้อความ</a></p>" : "") +
    "<p style=\"margin:16px 0 0;font-size:12px;color:#64748B\">อีเมลนี้ส่งอัตโนมัติจากระบบ กรุณาอย่าตอบกลับ</p></div></div>";
  const text = "เรียน " + r.requester_name + "\nคำขอความอนุเคราะห์ของท่านได้รับการอนุมัติจากผู้อำนวยการแล้ว\n\n" +
    rows.map((x) => x[0] + ": " + x[1]).join("\n") + (link ? "\n\nดูรายละเอียด: " + link : "");
  return { to: r.email, subject: "คำขอเลขที่ " + r.req_no + " ได้รับการอนุมัติแล้ว - " + r.activity, html, text };
}
async function emailApproved(c, cfg, row) {
  let action, note = "";
  try {
    await sendEmail(emailConf(cfg), approvedEmail(cfg, row, c.url.origin));
    action = "ส่งอีเมลแจ้งผลการอนุมัติถึงผู้ขอแล้ว";
    note = row.email;
  } catch (e) {
    action = "ส่งอีเมลแจ้งผู้ขอไม่สำเร็จ";
    note = row.email + " : " + (e && e.message ? e.message : String(e));
  }
  // ต่อท้ายประวัติแบบ atomic (ไม่ทับประวัติที่อาจถูกบันทึกพร้อมกัน)
  const entry = JSON.stringify({ at: nowText(), by: "ระบบ", action, note: note.slice(0, 300) });
  await c.env.DB.prepare("UPDATE requests SET history = json_insert(history, '$[#]', json(?)) WHERE id = ?").bind(entry, row.id).run().catch(() => {});
}
async function testEmail(c) {
  const u = await requireUser(c, ["admin"]);
  const d = await body(c);
  const cfg = await getConfig(c.env);
  const to = str(d.to, 150).toLowerCase();
  if (!EMAIL_RE.test(to)) fail("กรุณากรอกอีเมลผู้รับทดสอบให้ถูกต้อง");
  const conf = { url: str(d.emailGasUrl, 300) || cfg.emailGasUrl, secret: str(d.emailSecret, 300) || cfg.emailSecret, name: str(d.emailSenderName, 100) || cfg.emailSenderName || cfg.systemName || "" };
  let res;
  try {
    res = await sendEmail(conf, {
      to, subject: "ทดสอบการส่งอีเมล - " + (cfg.systemName || ""),
      html: "<div style=\"font-family:Tahoma,sans-serif;font-size:15px\">✅ เชื่อมต่อการส่งอีเมลสำเร็จ<br>" + tgEsc(cfg.systemName || "") + "<br>ทดสอบโดย " + tgEsc(fullName(u)) + " เมื่อ " + nowText() + "</div>",
      text: "เชื่อมต่อการส่งอีเมลสำเร็จ\nทดสอบโดย " + fullName(u) + " เมื่อ " + nowText()
    });
  } catch (e) { fail(e.message); }
  return { remaining: res && res.remaining != null ? res.remaining : null };
}
