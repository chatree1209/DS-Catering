// โครงสร้างฐานข้อมูล D1 : ระบบจะสร้างตาราง/ค่าเริ่มต้นให้อัตโนมัติเมื่อเรียก API ครั้งแรก (ไม่ต้องรันคำสั่งเอง)
export const SCHEMA_VERSION = "2";
export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users ( id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, prefix TEXT DEFAULT '', first_name TEXT NOT NULL, last_name TEXT DEFAULT '', position TEXT DEFAULT '', department TEXT DEFAULT '', phone TEXT DEFAULT '', role TEXT NOT NULL DEFAULT 'user', active INTEGER NOT NULL DEFAULT 1, signature_key TEXT DEFAULT '', email TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL )",
  "CREATE TABLE IF NOT EXISTS sessions ( token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL )",
  "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)",
  "CREATE TABLE IF NOT EXISTS config ( key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '' )",
  "CREATE TABLE IF NOT EXISTS departments ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, sort INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS files ( key TEXT PRIMARY KEY, content_type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL )",
  "CREATE TABLE IF NOT EXISTS requests ( id TEXT PRIMARY KEY, year_be INTEGER NOT NULL, seq INTEGER NOT NULL, req_no TEXT NOT NULL, requester_id TEXT DEFAULT NULL, requester_name TEXT NOT NULL, position TEXT NOT NULL, department TEXT NOT NULL, phone TEXT DEFAULT '', types TEXT NOT NULL DEFAULT '[]', other_detail TEXT DEFAULT '', activity TEXT NOT NULL, teachers INTEGER NOT NULL DEFAULT 0, students INTEGER NOT NULL DEFAULT 0, use_date TEXT NOT NULL, time_start TEXT NOT NULL, time_end TEXT NOT NULL, location TEXT NOT NULL, note TEXT DEFAULT '', requester_sign TEXT DEFAULT '', email TEXT DEFAULT '', status TEXT NOT NULL, deputy_result TEXT DEFAULT '', deputy_note TEXT DEFAULT '', assignees TEXT DEFAULT '[]', deputy_id TEXT DEFAULT '', deputy_name TEXT DEFAULT '', deputy_sign TEXT DEFAULT '', deputy_at TEXT DEFAULT '', director_result TEXT DEFAULT '', director_note TEXT DEFAULT '', director_id TEXT DEFAULT '', director_name TEXT DEFAULT '', director_sign TEXT DEFAULT '', director_at TEXT DEFAULT '', done_by TEXT DEFAULT '', done_at TEXT DEFAULT '', done_note TEXT DEFAULT '', history TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (year_be, seq) )",
  "CREATE INDEX IF NOT EXISTS idx_requests_date ON requests(use_date)",
  "CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status)",
  "CREATE INDEX IF NOT EXISTS idx_requests_requester ON requests(requester_id)",
  "INSERT OR IGNORE INTO config (key, value) VALUES ('systemName', 'ระบบขอความอนุเคราะห์อาหารว่างและอาหารกลางวัน'), ('schoolName', 'โรงเรียนดำรงราษฎร์สงเคราะห์'), ('orgUnit', 'โรงเรียนดำรงราษฎร์สงเคราะห์ อำเภอเมือง จังหวัดเชียงราย'), ('subject', 'ขอความอนุเคราะห์อาหารว่าง และอาหารกลางวัน'), ('reqNoPrefix', ''), ('deputyName', 'นางสาวณัฏฐณิชา สมจักร'), ('deputyTitle', 'รองผู้อำนวยการกลุ่มบริหารทั่วไป'), ('directorName', 'นายศุภวิศว์ ตาหล้า'), ('directorTitle', 'ผู้อำนวยการโรงเรียนดำรงราษฎร์สงเคราะห์'), ('sessionHours', '12'), ('garudaKey', ''), ('telegramEnabled', 'false'), ('telegramToken', ''), ('telegramChatId', ''), ('siteUrl', '')",
  "INSERT OR IGNORE INTO departments (name, sort) VALUES ('กลุ่มสาระการเรียนรู้ภาษาไทย', 1), ('กลุ่มสาระการเรียนรู้คณิตศาสตร์', 2), ('กลุ่มสาระการเรียนรู้วิทยาศาสตร์และเทคโนโลยี', 3), ('กลุ่มสาระการเรียนรู้สังคมศึกษา ศาสนา และวัฒนธรรม', 4), ('กลุ่มสาระการเรียนรู้สุขศึกษาและพลศึกษา', 5), ('กลุ่มสาระการเรียนรู้ศิลปะ', 6), ('กลุ่มสาระการเรียนรู้การงานอาชีพ', 7), ('กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ', 8), ('กิจกรรมพัฒนาผู้เรียน', 9), ('กลุ่มบริหารงานวิชาการ', 10), ('กลุ่มบริหารงานงบประมาณ', 11), ('กลุ่มบริหารงานบุคคล', 12), ('กลุ่มบริหารงานทั่วไป', 13), ('งานแนะแนว', 14), ('งานกิจการนักเรียน', 15)"
];

// ปรับฐานข้อมูลเดิมให้เป็นรุ่นล่าสุด (รันทุกครั้งที่ SCHEMA_VERSION เปลี่ยน; คอลัมน์ที่มีอยู่แล้วจะถูกข้าม)
// ไม่รัน SCHEMA ซ้ำกับฐานข้อมูลเดิม เพื่อไม่ให้รายการกลุ่ม/งานเริ่มต้นที่ผู้ดูแลลบไปแล้วกลับมา
export const MIGRATIONS = [
  "ALTER TABLE users ADD COLUMN email TEXT DEFAULT ''",
  "ALTER TABLE requests ADD COLUMN email TEXT DEFAULT ''"
];
