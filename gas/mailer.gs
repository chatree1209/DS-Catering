/**
 * ตัวส่งอีเมลของระบบขอความอนุเคราะห์อาหารว่างและอาหารกลางวัน
 * ทำงานบน Google Apps Script ส่งอีเมลด้วย Gmail ของบัญชีที่ Deploy (บัญชีทั่วไปส่งได้ประมาณ 100 ฉบับ/วัน)
 *
 * วิธีติดตั้ง (ทำครั้งเดียว)
 * 1. เปิด https://script.google.com → New project แล้ววางโค้ดนี้แทนของเดิมทั้งหมด
 * 2. Project Settings (รูปเฟือง) → Script Properties → Add script property
 *      Property: SECRET   Value: รหัสลับเดียวกับช่อง "รหัสลับ (Secret)" ในหน้าตั้งค่าระบบ
 * 3. Deploy → New deployment → Select type: Web app
 *      Execute as: Me   |   Who has access: Anyone   → Deploy แล้วกด Authorize access
 * 4. คัดลอก Web app URL (ลงท้ายด้วย /exec) ไปวางในหน้าตั้งค่าระบบ แล้วกด "ส่งอีเมลทดสอบ"
 *
 * ถ้าแก้โค้ดภายหลัง: Deploy → Manage deployments → แก้ไข (รูปดินสอ) → Version: New version → Deploy
 */
function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret) return out_({ ok: false, message: 'ยังไม่ได้ตั้ง Script Property ชื่อ SECRET ใน Apps Script' });
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (String(d.secret || '') !== secret) return out_({ ok: false, message: 'รหัสลับ (Secret) ไม่ตรงกับใน Apps Script' });
    var to = String(d.to || '').trim();
    if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(to)) return out_({ ok: false, message: 'อีเมลผู้รับไม่ถูกต้อง' });
    if (MailApp.getRemainingDailyQuota() < 1) return out_({ ok: false, message: 'ส่งอีเมลครบโควตาของวันนี้แล้ว' });
    MailApp.sendEmail({
      to: to,
      subject: String(d.subject || '').slice(0, 200),
      body: String(d.text || ''),
      htmlBody: String(d.html || ''),
      name: String(d.name || '').slice(0, 100)
    });
    return out_({ ok: true, remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return out_({ ok: false, message: String(err && err.message ? err.message : err) });
  }
}

// เปิดลิงก์ /exec ในเบราว์เซอร์เพื่อตรวจว่า Deploy สำเร็จ
function doGet() {
  return out_({ ok: true, message: 'ตัวส่งอีเมลพร้อมใช้งาน', remaining: MailApp.getRemainingDailyQuota() });
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
