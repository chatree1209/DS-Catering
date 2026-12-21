/* พิมพ์บันทึกข้อความ (A4) และรายงานสรุป : เปิดหน้าต่างใหม่แล้วสั่งพิมพ์/บันทึกเป็น PDF (ตัวเลขอารบิก) */
(function () {
  var TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
  var TYPE_ROWS = [["อาหารว่าง", "อาหารกลางวัน"], ["รับรองการประชุม/สัมมนา", "รับรองผู้มาศึกษาดูงาน", "ประชุมครู"]];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function parts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? { d: +m[3], m: +m[2] - 1, y: +m[1] + 543 } : null;
  }
  function thDate(iso) { var p = parts(iso); return p ? p.d + " " + TH_MONTHS[p.m] + " " + p.y : ""; }

  var DOTS = new Array(300).join(".");
  var CSS = "@import url('https://fonts.cdnfonts.com/css/th-sarabun-new');" +
    // ขอบกระดาษ 0 เพื่อไม่ให้เบราว์เซอร์พิมพ์ วันที่/ชื่อหน้า/about:blank/เลขหน้า ที่หัว-ท้ายกระดาษ แล้วเว้นขอบด้วย padding แทน
    "@page{size:A4;margin:0}" +
    ".page{padding:12mm 15mm 10mm 25mm}" +
    ".rp{padding:0 15mm 0 25mm}.rp-wrap{margin:0}.rp-wrap>thead>tr>td,.rp-wrap>tfoot>tr>td,.rp-wrap>tbody>tr>td{border:0;padding:0}tr{break-inside:avoid}" +
    "*{box-sizing:border-box}html,body{margin:0;padding:0}" +
    "body{font-family:'TH Sarabun New','Sarabun',sans-serif;font-size:16pt;line-height:1.08;color:#000}" +
    ".top{position:relative;height:1.6cm;margin-bottom:4px}.garuda{position:absolute;left:0;top:0;height:1.5cm}" +
    ".title{text-align:center;font-size:29pt;font-weight:bold;line-height:1.6cm}" +
    ".ln{display:flex;align-items:baseline;white-space:nowrap;padding-top:.14em}" +
    ".ln b.h{font-size:20pt;line-height:1}" +
    ".dl{position:relative;display:inline-block;flex:1 1 0;min-width:6mm;margin:0 3px;white-space:nowrap;overflow:visible}" +
    ".dl:before{content:'" + DOTS + "';position:absolute;left:0;right:0;top:.32em;overflow:hidden;white-space:nowrap;letter-spacing:1px}" +
    ".dl .v{position:relative;display:inline-block;padding-left:8px;background:transparent}" +
    ".dl.c{text-align:center}.dl.c .v{padding:0}" +
    ".dl .sg{position:absolute;left:50%;bottom:.2em;transform:translateX(-50%);width:3.8cm;height:.95cm;object-fit:contain;object-position:center bottom}" +
    ".ind{padding-left:2.2cm}.ind2{padding-left:3.6cm}" +
    ".cb{display:inline-block;position:relative;width:.62em;height:.62em;border:1px solid #000;margin:0 9px 0 4px;vertical-align:baseline;flex:0 0 auto}" +
    // เครื่องหมายถูกตัวหนา ใหญ่กว่ากล่องและยื่นออกมุมขวาบน มองเห็นชัดเมื่อพิมพ์
    ".cb .ck{position:absolute;left:.06em;bottom:.02em;width:.86em;height:.86em;overflow:visible}" +
    ".opt{display:inline-flex;align-items:baseline;min-width:4.6cm}" +
    ".hr{border-top:1px solid #000;margin:6px 0 2px}" +
    ".sig{margin-left:42%;width:58%;text-align:center;margin-top:.6cm}.sig .ln{justify-content:center}.sig .ln .dl{flex:0 0 auto}" +
    // 3 คอลัมน์ [ลงชื่อ | เส้นลายเซ็น/ชื่อ | ผู้ขออนุญาต] ให้ลายเซ็นอยู่กึ่งกลางเหนือชื่อ-นามสกุลพอดี
    ".sig .g{display:grid;grid-template-columns:1fr 5.4cm 1fr;align-items:baseline;padding-top:.14em;white-space:nowrap}" +
    ".sig .g .l{text-align:right}.sig .g .r{text-align:left}.sig .g .dl{display:block;margin:0 3px}" +
    ".sig .role{padding-top:.14em}.b{font-weight:bold}.mt{margin-top:.25cm}" +
    "#memo{transform-origin:top left}" +
    ".rp-head{text-align:center;margin-bottom:8px}.rp-head h3{margin:0;font-size:20pt}" +
    "table{width:100%;border-collapse:collapse;margin:4px 0 10px}th,td{border:1px solid #000;padding:2px 6px;font-size:14pt;vertical-align:top}" +
    "th{background:#eee;text-align:center}td.c{text-align:center}td.r{text-align:right}h4{margin:10px 0 2px;font-size:17pt}";

  function dl(v, w, center) {
    return "<span class='dl" + (center ? " c" : "") + "'" + (w ? " style='flex:0 0 " + w + "'" : "") + "><span class='v'>" + (v === "" || v == null ? "&#8203;" : esc(v)) + "</span></span>";
  }
  function dlSign(url, w) {
    return "<span class='dl'" + (w ? " style='flex:0 0 " + w + "'" : "") + "><span class='v'>&#8203;</span>" + (url ? "<img class='sg' src='" + esc(url) + "' alt=''>" : "") + "</span>";
  }
  var CHECK = "<svg class='ck' viewBox='0 0 24 24' aria-hidden='true'><path fill='#000' stroke='#000' stroke-width='1' stroke-linejoin='round' " +
    "d='M1.6 13.6 L5.2 10.4 L9.4 14.6 C13.4 8.8 17.6 4.4 23.4 0.6 C18.8 5.8 14.8 12.2 11.8 20.2 C11.2 21.9 9.7 22.3 8.6 21.1 Z'/></svg>";
  function cb(on) { return "<span class='cb" + (on ? " on" : "") + "'>" + (on ? CHECK : "") + "</span>"; }
  function sigBlock(o) {
    var h = "<div class='sig'><div class='g'><span class='l'>ลงชื่อ</span>" + dlSign(o.sign) + "<span class='r'>" + (o.suffix || "") + "</span></div>";
    h += "<div class='g'><span class='l'>(</span>" + dl(o.name || "", "", true) + "<span class='r'>)</span></div>";
    if (o.role) h += "<div class='role'>" + esc(o.role) + "</div>";
    if (o.withDate) {
      var p = parts(o.at);
      h += "<div class='ln'>" + dl(p ? p.d : "", "1.3cm", true) + "/" + dl(p ? TH_MONTHS[p.m] : "", "2.9cm", true) + "/" + dl(p ? p.y : "", "1.5cm", true) + "</div>";
    }
    return h + "</div>";
  }

  function open(title, body, memo) {
    var fit = memo
      ? "var p=document.getElementById('memo');var max=(297-12-10-4)*96/25.4;var fitp=function(){p.style.zoom=1;var h=p.scrollHeight;if(h>max){if('zoom' in document.body.style){p.style.zoom=(max/h).toFixed(3);}else{p.style.transform='scale('+(max/h).toFixed(3)+')';}}};"
      : "var fitp=function(){};";
    var html = "<!DOCTYPE html><html lang='th'><head><meta charset='utf-8'><title>" + esc(title) + "</title>" +
      "<link href='https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap' rel='stylesheet'>" +
      "<style>" + CSS + "</style></head><body>" + (memo
        ? "<div class='page'><div id='memo'>" + body + "</div></div>"
        // ตารางครอบ: thead/tfoot ว่างจะซ้ำทุกหน้า ใช้แทนขอบบน/ล่างของรายงานที่ยาวหลายหน้า
        : "<div class='rp'><table class='rp-wrap'><thead><tr><td style='height:12mm'></td></tr></thead><tfoot><tr><td style='height:10mm'></td></tr></tfoot><tbody><tr><td>" + body + "</td></tr></tbody></table></div>") +
      "<scr" + "ipt>" + fit + "window.onload=function(){var go=function(){fitp();setTimeout(function(){window.print();},300);};" +
      "if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){setTimeout(go,400);});}else{setTimeout(go,1000);}};</scr" + "ipt></body></html>";
    var w = window.open("", "_blank");
    if (!w) { alert("กรุณาอนุญาตป๊อปอัปเพื่อเปิดหน้า PDF"); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  // r = คำขอจาก API, cfg = ค่าตั้งค่าสาธารณะ, staff = รายชื่อเจ้าหน้าที่ผู้ดำเนินการ [{id,name}]
  window.printMemo = function (r, cfg, staff) {
    var origin = location.origin;
    var abs = function (u) { return u ? (u.indexOf("http") === 0 || u.indexOf("data:") === 0 ? u : origin + u) : ""; };
    var school = cfg.schoolName || "";
    var types = r.types || [];
    var b = "<div class='top'><img class='garuda' src='" + esc(abs(cfg.garudaUrl)) + "' alt=''><div class='title'>บันทึกข้อความ</div></div>";
    b += "<div class='ln'><b class='h'>ส่วนราชการ</b>" + dl(cfg.orgUnit || school) + "</div>";
    b += "<div class='ln'><b class='h'>ที่</b>" + dl(r.reqNo || "") + "<b class='h'>วันที่</b>" + dl(thDate(r.createdAt), "7.2cm") + "</div>";
    b += "<div class='ln'><b class='h'>เรื่อง</b>" + dl(cfg.subject || "ขอความอนุเคราะห์อาหารว่าง และอาหารกลางวัน") + "</div>";
    b += "<div class='hr'></div>";
    b += "<div class='ln mt'><b class='h' style='font-size:16pt'>เรียน</b>&nbsp;&nbsp;ผู้อำนวยการ" + esc(school) + "</div>";
    b += "<div class='ln ind'>ข้าพเจ้า" + dl(r.requesterName, "", true) + "ตำแหน่ง" + dl(r.position, "", true) + "</div>";
    b += "<div class='ln'>กลุ่ม/งาน/กลุ่มสาระการเรียนรู้" + dl(r.department) + "</div>";
    TYPE_ROWS.forEach(function (row, i) {
      b += "<div class='ln" + (i ? " ind2" : "") + "'>" + (i ? "" : "<span style='flex:0 0 3.6cm'>ขอความอนุเคราะห์</span>");
      row.forEach(function (t) { b += "<span class='opt'>" + cb(types.indexOf(t) > -1) + esc(t) + "</span>"; });
      b += "</div>";
    });
    b += "<div class='ln ind2'>" + cb(types.indexOf("อื่นๆ") > -1) + "อื่นๆ" + dl(r.otherDetail || "") + "</div>";
    b += "<div class='ln'>ในกิจกรรม" + dl(r.activity) + "</div>";
    b += "<div class='ln'>" + dl(r.note ? "หมายเหตุ: " + r.note : "") + "</div>";
    b += "<div class='ln'>สำหรับครู" + dl(r.teachers, "2.6cm", true) + "คน&nbsp;&nbsp;นักเรียน" + dl(r.students, "2.6cm", true) + "คน&nbsp;&nbsp;รวมทั้งสิ้น" + dl(r.total, "2.8cm", true) + "คน</div>";
    b += "<div class='ln'>ต้องการใช้ในวันที่" + dl(thDate(r.date), "", true) + "เวลา" + dl(r.timeStart + " - " + r.timeEnd + " น.", "3.6cm", true) + "สถานที่" + dl(r.location, "", true) + "</div>";
    b += sigBlock({ sign: abs(r.requesterSign), name: r.requesterName, suffix: "ผู้ขออนุญาต" });
    b += "<div class='hr' style='margin-top:.35cm'></div>";

    var dRes = r.deputyResult || "", dirRes = r.directorResult || "";
    b += "<div class='ln b'>ความเห็นรองผู้อำนวยการฝ่ายบริหารทั่วไป</div>";
    b += "<div class='ln'>เรียนผู้อำนวยการ&nbsp;&nbsp;เห็นควร&nbsp;" + cb(dRes === "approve") + "อนุเคราะห์</div>";
    b += "<div class='ln' style='padding-left:4.15cm'>" + cb(dRes === "reject") + "ไม่อนุเคราะห์ เนื่องจาก" + dl(dRes === "reject" ? r.deputyNote : "") + "</div>";
    var chosen = (r.assignees || []).map(function (a) { return a.id; });
    var list = (staff || []).slice();
    (r.assignees || []).forEach(function (a) { if (!list.some(function (s) { return s.id === a.id; })) list.push(a); });
    b += "<div class='ln' style='padding-left:2.4cm;flex-wrap:wrap'>มอบหมายให้&nbsp;";
    if (list.length) list.forEach(function (s) { b += "<span class='opt' style='min-width:0;margin-right:.6cm'>" + cb(chosen.indexOf(s.id) > -1) + esc(s.name) + "</span>"; });
    else b += dl("", "6cm");
    b += "ดำเนินการ</div>";
    b += sigBlock({ sign: abs(r.deputySign), name: r.deputyName || cfg.deputyName, role: cfg.deputyTitle || "รองผู้อำนวยการกลุ่มบริหารทั่วไป", at: r.deputyAt, withDate: true });

    b += "<div class='ln b mt'>ความเห็นผู้อำนวยการโรงเรียน</div>";
    b += "<div class='ln ind'>" + cb(dirRes === "approve") + "อนุมัติ&nbsp;&nbsp;&nbsp;" + cb(dirRes === "reject") + "ไม่อนุมัติ เนื่องจาก" + dl(dirRes === "reject" ? r.directorNote : "") + "</div>";
    b += sigBlock({ sign: abs(r.directorSign), name: r.directorName || cfg.directorName, role: cfg.directorTitle || ("ผู้อำนวยการ" + school), at: r.directorAt, withDate: true });
    open("บันทึกข้อความขอความอนุเคราะห์อาหาร " + (r.reqNo || ""), b, true);
  };

  // รายงานสรุป: rows = รายการคำขอ, from/to = ISO
  window.printReport = function (rows, from, to, cfg, statuses) {
    var ok = rows.filter(function (r) { return r.status === "approved" || r.status === "done"; });
    var sum = function (a, k) { return a.reduce(function (s, r) { return s + (+r[k] || 0); }, 0); };
    var b = "<div class='rp-head'><h3>รายงานสรุปการขอความอนุเคราะห์อาหารว่างและอาหารกลางวัน</h3><div>" + esc(cfg.schoolName || "") + "</div>" +
      "<div>ระหว่างวันที่ " + esc(thDate(from)) + " ถึง " + esc(thDate(to)) + "</div></div>";
    b += "<table><tr><th>คำขอทั้งหมด</th><th>อนุมัติ/ดำเนินการแล้ว</th><th>รอพิจารณา</th><th>ไม่อนุมัติ/ส่งคืน/ยกเลิก</th><th>ครู (คน)</th><th>นักเรียน (คน)</th><th>รวม (คน)</th></tr>" +
      "<tr><td class='c'>" + rows.length + "</td><td class='c'>" + ok.length + "</td><td class='c'>" +
      rows.filter(function (r) { return r.status.indexOf("pending") === 0; }).length + "</td><td class='c'>" +
      rows.filter(function (r) { return r.status === "rejected" || r.status === "returned" || r.status === "cancelled"; }).length + "</td><td class='c'>" +
      sum(ok, "teachers") + "</td><td class='c'>" + sum(ok, "students") + "</td><td class='c'>" + sum(ok, "total") + "</td></tr></table>";
    b += "<div class='small'>* จำนวนคนนับเฉพาะคำขอที่อนุมัติ/ดำเนินการแล้ว</div>";
    var byDep = {};
    ok.forEach(function (r) { var d = byDep[r.department] = byDep[r.department] || { n: 0, p: 0 }; d.n++; d.p += r.total; });
    b += "<h4>แยกตามกลุ่ม/งาน/กลุ่มสาระการเรียนรู้</h4><table><tr><th>ที่</th><th>กลุ่ม/งาน</th><th>จำนวนครั้ง</th><th>จำนวนคน</th></tr>";
    Object.keys(byDep).sort(function (a, c) { return byDep[c].n - byDep[a].n; }).forEach(function (k, i) {
      b += "<tr><td class='c'>" + (i + 1) + "</td><td>" + esc(k) + "</td><td class='c'>" + byDep[k].n + "</td><td class='c'>" + byDep[k].p + "</td></tr>";
    });
    b += "</table><h4>รายการคำขอ</h4><table><thead><tr><th>ที่</th><th>เลขที่</th><th>วันที่ใช้</th><th>กิจกรรม</th><th>ผู้ขอ</th><th>คน</th><th>สถานะ</th></tr></thead><tbody>";
    rows.slice().sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : 0; }).forEach(function (r, i) {
      b += "<tr><td class='c'>" + (i + 1) + "</td><td class='c'>" + esc(r.reqNo) + "</td><td class='c'>" + esc(thDate(r.date)) + "</td><td>" + esc(r.activity) +
        "</td><td>" + esc(r.requesterName) + "</td><td class='c'>" + r.total + "</td><td class='c'>" + esc(statuses[r.status] || r.status) + "</td></tr>";
    });
    b += "</tbody></table>";
    open("รายงานสรุปการขอความอนุเคราะห์อาหาร", b, false);
  };
})();
