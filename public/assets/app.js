/* ระบบขอความอนุเคราะห์อาหารว่างและอาหารกลางวัน : หน้าเว็บ (SPA) */
(function () {
  "use strict";

  var COPYRIGHT = "Copyright © 2027 ระบบขอความอนุเคราะห์อาหารว่างและอาหารกลางวัน.";
  var DEV = "Dev by Cholawin Dechahiranyapat.";
  var TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
  var TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  // [ป้าย, จุดสี, ไอคอน, แถบซ้าย] ชุดสี st-* อยู่ใน tw-config.js
  function stl(k, ic) { return ["bg-st-" + k + "-bg text-st-" + k + "-fg ring-1 ring-inset ring-st-" + k + "-line", "bg-st-" + k, ic, "border-l-st-" + k]; }
  var STATUS_STYLE = {
    pending_office: stl("office", "fact_check"),
    pending_deputy: stl("wait", "hourglass_top"),
    pending_director: stl("wait", "hourglass_bottom"),
    approved: stl("ok", "task_alt"),
    done: stl("done", "check_circle"),
    rejected: stl("no", "cancel"),
    returned: stl("no", "undo"),
    cancelled: stl("off", "block")
  };

  var S = { boot: null, token: localStorage.getItem("dsc_token") || "", cal: null };
  var app = document.getElementById("app");

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function icon(n, cls) { return "<span class='material-symbols-outlined " + (cls || "") + "' aria-hidden='true'>" + n + "</span>"; }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function iso(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function todayIso() { return iso(new Date()); }
  function dparts(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null; }
  function thDate(s) { var p = dparts(s); return p ? p.d + " " + TH_MONTHS[p.m] + " " + (p.y + 543) : "-"; }
  function thShort(s) { var p = dparts(s); return p ? p.d + " " + TH_MON[p.m] + " " + String(p.y + 543).slice(2) : "-"; }
  function thDateTime(s) { if (!s) return "-"; var t = String(s).slice(11, 16); return thDate(s) + (t ? " " + t + " น." : ""); }
  function user() { return S.boot && S.boot.user; }
  function role() { return user() ? user().role : ""; }
  // เจ้าหน้าที่สำนักงาน = สิทธิ์เท่าผู้ดูแลระบบ ยกเว้นตั้งค่าระบบ
  function isManager(r) { r = r === undefined ? role() : r; return r === "admin" || r === "office"; }
  function cfg() { return S.boot.config; }
  function statusName(s) { return (S.boot.statuses || {})[s] || s; }
  function badge(s) {
    var st = STATUS_STYLE[s] || STATUS_STYLE.cancelled;
    return "<span class='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-sm whitespace-nowrap " + st[0] + "'>" + icon(st[2], "!text-[14px]") + esc(statusName(s)) + "</span>";
  }
  function go(h) { if (location.hash === "#/" + h) render(); else location.hash = "#/" + h; }
  function loading(on) { $("#loading").classList.toggle("hidden", !on); }

  function toast(msg, type) {
    var t = document.createElement("div");
    var cls = type === "error" ? "bg-light-error text-light-on-error" : type === "warn" ? "bg-warning text-on-warning" : "bg-light-inverse-surface text-light-inverse-on-surface";
    t.className = "toast-in pointer-events-auto max-w-md w-full sm:w-auto rounded px-4 py-3 shadow-lg flex items-center gap-2 font-body text-body-md " + cls;
    t.innerHTML = icon(type === "error" ? "error" : type === "warn" ? "warning" : "check_circle") + "<span>" + esc(msg) + "</span>";
    $("#toast-root").appendChild(t);
    setTimeout(function () { t.remove(); }, type === "error" ? 6000 : 3500);
  }

  function api(path, opt) {
    opt = opt || {};
    var headers = { "Content-Type": "application/json" };
    if (S.token) headers.Authorization = "Bearer " + S.token;
    return fetch("/api/" + path, { method: opt.method || "GET", headers: headers, body: opt.body ? JSON.stringify(opt.body) : undefined })
      .then(function (res) { return res.json().catch(function () { return { ok: false, message: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (HTTP " + res.status + ")" }; }); },
        function () { return { ok: false, message: "เชื่อมต่อเครือข่ายไม่ได้ กรุณาลองใหม่" }; })
      .then(function (j) {
        if (j.auth === false && S.token) {
          setToken("");
          S.boot.user = null;
          go("login");
        }
        if (!j.ok) throw new Error(j.message || "เกิดข้อผิดพลาด");
        return j.data;
      });
  }
  function run(promise, okMsg) {
    loading(true);
    return promise.then(function (d) { loading(false); if (okMsg) toast(okMsg); return d; },
      function (e) { loading(false); toast(e.message, "error"); throw e; });
  }
  function setToken(t) { S.token = t; if (t) localStorage.setItem("dsc_token", t); else localStorage.removeItem("dsc_token"); }
  function refreshBoot() { return api("bootstrap").then(function (b) { S.boot = b; return b; }); }

  /* ---------- modal & confirm ---------- */
  function modal(title, bodyHtml, opts) {
    opts = opts || {};
    var root = $("#modal-root");
    var el = document.createElement("div");
    el.className = "fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-light-on-surface/40 sm:p-4";
    el.innerHTML = "<div role='dialog' aria-modal='true' class='w-full " + (opts.wide ? "sm:max-w-2xl" : "sm:max-w-md") + " max-h-[92vh] flex flex-col rounded-t-lg sm:rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-lg toast-in'>" +
      "<header class='px-5 py-3 border-b border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3 rounded-t-lg sm:rounded-t-md'>" +
      "<h2 class='font-headline text-headline-md'>" + esc(title) + "</h2>" +
      "<button type='button' data-close class='w-9 h-9 inline-flex items-center justify-center rounded hover:bg-light-surface-container-high' aria-label='ปิด'>" + icon("close") + "</button></header>" +
      "<div class='p-5 overflow-y-auto'>" + bodyHtml + "</div></div>";
    root.appendChild(el);
    var close = function () { el.remove(); };
    el.addEventListener("click", function (e) { if (e.target === el || e.target.closest("[data-close]")) close(); });
    el.close = close;
    return el;
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      var m = modal(title, "<p class='font-body text-body-md text-light-on-surface-variant whitespace-pre-line'>" + esc(text || "") + "</p>" +
        "<div class='flex justify-end gap-2 mt-5'><button type='button' data-close class='" + BTN2 + "'>ยกเลิก</button>" +
        "<button type='button' data-ok class='" + (danger ? BTN_DANGER : BTN1) + "'>" + esc(okLabel || "ยืนยัน") + "</button></div>");
      var done = false;
      $("[data-ok]", m).addEventListener("click", function () { done = true; m.close(); resolve(true); });
      new MutationObserver(function (_, obs) { if (!m.isConnected) { obs.disconnect(); if (!done) resolve(false); } }).observe($("#modal-root"), { childList: true });
    });
  }

  /* ---------- UI atoms ---------- */
  var BTN1 = "inline-flex items-center justify-center gap-2 px-5 py-2 min-h-[44px] rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-state-change disabled:opacity-60";
  var BTN2 = "inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg transition-colors duration-state-change";
  var BTN3 = "inline-flex items-center justify-center gap-2 px-5 py-2 min-h-[44px] rounded bg-light-secondary text-light-on-secondary hover:opacity-90 font-label text-label-lg transition-colors duration-state-change";
  // ปุ่มเน้นสีเหลืองทอง (สีประจำโรงเรียน) สำหรับการยื่นคำขอ
  var BTN_ACCENT = "inline-flex items-center justify-center gap-2 px-5 py-2 min-h-[44px] rounded bg-accent text-on-accent hover:bg-accent-strong font-label text-label-lg shadow-sm transition-colors duration-state-change";
  var BTN_OK = "inline-flex items-center justify-center gap-2 px-5 py-2 min-h-[44px] rounded bg-success text-on-success hover:opacity-90 font-label text-label-lg";
  var BTN_DANGER = "inline-flex items-center justify-center gap-2 px-5 py-2 min-h-[44px] rounded bg-light-error text-light-on-error hover:opacity-90 font-label text-label-lg";
  var INPUT = "w-full px-3 py-2 min-h-[44px] rounded border border-light-outline bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/70 focus:border-light-primary focus:ring-1 focus:ring-light-primary";
  var CARD = "rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-sm";
  var REQ = " <span class='text-light-error'>*</span>";

  function field(label, inner, cls) {
    return "<label class='flex flex-col gap-1 " + (cls || "") + "'><span class='font-label text-label-lg text-light-on-surface'>" + label + "</span>" + inner + "</label>";
  }
  function input(name, val, attrs) {
    return "<input name='" + name + "' value='" + esc(val == null ? "" : val) + "' class='" + INPUT + "' " + (attrs || "") + ">";
  }
  function select(name, options, val, attrs) {
    return "<select name='" + name + "' class='" + INPUT + "' " + (attrs || "") + ">" + options.map(function (o) {
      var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o;
      return "<option value='" + esc(v) + "'" + (String(v) === String(val) ? " selected" : "") + ">" + esc(t) + "</option>";
    }).join("") + "</select>";
  }
  function section(iconName, title, inner, extraHead) {
    return "<article class='" + CARD + " p-5 sm:p-8 flex flex-col gap-5'>" +
      "<header class='flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant'><div class='flex items-center gap-2.5'><span class='w-9 h-9 rounded-md bg-light-secondary-container flex items-center justify-center shrink-0'>" + icon(iconName, "!text-[22px] text-light-primary") + "</span>" +
      "<h2 class='font-headline text-headline-md'>" + title + "</h2></div>" + (extraHead || "") + "</header>" + inner + "</article>";
  }
  function pageHead(title, sub, actions) {
    return "<div class='flex flex-wrap items-end justify-between gap-3'><div class='flex flex-col gap-1'><span class='block w-12 h-1.5 rounded-full bg-accent mb-1'></span><h1 class='font-headline text-display-lg-mobile md:text-headline-lg text-navy'>" + esc(title) + "</h1>" +
      (sub ? "<p class='font-body text-body-md text-light-on-surface-variant'>" + sub + "</p>" : "") + "</div>" + (actions || "") + "</div>";
  }
  function empty(text, ic) {
    return "<div class='" + CARD + " p-10 flex flex-col items-center gap-2 text-center text-light-on-surface-variant'>" + icon(ic || "inbox", "!text-[40px] text-light-outline") + "<p class='font-body text-body-md'>" + esc(text) + "</p></div>";
  }
  function formData(form) {
    var o = {};
    $$("[name]", form).forEach(function (el) {
      if (el.type === "checkbox") { if (!o[el.name]) o[el.name] = []; if (el.checked) o[el.name].push(el.value); }
      else if (el.type === "radio") { if (el.checked) o[el.name] = el.value; else if (!(el.name in o)) o[el.name] = ""; }
      else o[el.name] = el.value.trim();
    });
    return o;
  }

  /* ---------- signature pad ---------- */
  function signPadHtml(id) {
    return "<div id='" + id + "' class='flex flex-col gap-2'>" +
      "<div class='relative rounded border-2 border-dashed border-light-outline-variant bg-white overflow-hidden'>" +
      "<img data-existing class='hidden absolute inset-0 w-full h-full object-contain p-2' alt='ลายเซ็นที่บันทึกไว้'>" +
      "<span data-hint class='absolute inset-0 flex items-center justify-center font-body text-body-md text-light-outline pointer-events-none'>วาดลายเซ็นที่นี่</span>" +
      "<div class='absolute left-6 right-6 bottom-[22%] border-b border-light-outline-variant pointer-events-none'></div>" +
      "<canvas width='900' height='300' class='sign-canvas relative'></canvas></div>" +
      "<div class='flex flex-wrap items-center gap-2'>" +
      "<button type='button' data-clear class='" + BTN2 + " !min-h-[36px] !py-1'>" + icon("ink_eraser", "!text-[18px]") + "ล้าง/วาดใหม่</button>" +
      "<label class='" + BTN2 + " !min-h-[36px] !py-1 cursor-pointer'>" + icon("upload", "!text-[18px]") + "อัปโหลดรูปลายเซ็น<input type='file' accept='image/*' class='hidden'></label>" +
      "<span data-status class='font-body text-label-sm text-light-on-surface-variant'></span></div></div>";
  }
  function signPad(root, existingUrl) {
    var cv = $("canvas", root), ctx = cv.getContext("2d"), img = $("[data-existing]", root), hint = $("[data-hint]", root), status = $("[data-status]", root);
    var dirty = false, drawing = false, last = null, useExisting = !!existingUrl;
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b2e83"; ctx.lineWidth = 5;
    function showExisting() {
      img.classList.toggle("hidden", !useExisting);
      hint.classList.toggle("hidden", useExisting || dirty);
      status.textContent = useExisting ? "ใช้ลายเซ็นที่บันทึกไว้ (วาดทับเพื่อเปลี่ยน)" : "";
    }
    if (existingUrl) img.src = existingUrl;
    showExisting();
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; }
    function start() { if (useExisting) { useExisting = false; showExisting(); } }
    cv.addEventListener("pointerdown", function (e) { e.preventDefault(); start(); drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 2, 0, 7); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); dirty = true; hint.classList.add("hidden"); });
    cv.addEventListener("pointermove", function (e) { if (!drawing) return; var p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { cv.addEventListener(ev, function () { drawing = false; }); });
    $("[data-clear]", root).addEventListener("click", function () { ctx.clearRect(0, 0, cv.width, cv.height); dirty = false; useExisting = false; showExisting(); });
    $("input[type=file]", root).addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var im = new Image();
        im.onload = function () {
          ctx.clearRect(0, 0, cv.width, cv.height);
          var k = Math.min(cv.width / im.width, cv.height / im.height);
          ctx.drawImage(im, (cv.width - im.width * k) / 2, (cv.height - im.height * k) / 2, im.width * k, im.height * k);
          dirty = true; useExisting = false; showExisting(); hint.classList.add("hidden");
        };
        im.src = rd.result;
      };
      rd.readAsDataURL(f);
      e.target.value = "";
    });
    return {
      hasExisting: function () { return useExisting; },
      isEmpty: function () { return !dirty && !useExisting; },
      // คืนค่า dataURL ของลายเซ็นใหม่ (ตัดขอบว่าง) หรือ null ถ้าไม่ได้วาดใหม่
      value: function () {
        if (!dirty) return null;
        var d = ctx.getImageData(0, 0, cv.width, cv.height).data, x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
        for (var y = 0; y < cv.height; y += 2) for (var x = 0; x < cv.width; x += 2) {
          if (d[(y * cv.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0) return null;
        x0 = Math.max(0, x0 - 8); y0 = Math.max(0, y0 - 8); x1 = Math.min(cv.width, x1 + 8); y1 = Math.min(cv.height, y1 + 8);
        var out = document.createElement("canvas"); out.width = x1 - x0; out.height = y1 - y0;
        out.getContext("2d").drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
        return out.toDataURL("image/png");
      }
    };
  }

  /* ---------- layout ---------- */
  var MENU = [
    { id: "calendar", label: "ปฏิทินภาพรวม", icon: "calendar_month", show: function () { return true; } },
    { id: "new", label: "ยื่นคำขอ", icon: "edit_document", show: function () { return true; } },
    { id: "track", label: "ติดตามคำขอ", icon: "manage_search", show: function (u) { return !u; } },
    { id: "my", label: "คำขอของฉัน", icon: "receipt_long", show: function (u) { return !!u; } },
    { id: "approvals", label: function (u) { return u.role === "office" ? "รอตรวจสอบ" : "รอพิจารณา"; }, icon: "approval", badge: "pending", show: function (u) { return u && (u.role === "office" || u.role === "deputy" || u.role === "director"); } },
    { id: "tasks", label: "งานที่ได้รับมอบหมาย", icon: "assignment_turned_in", badge: "tasks", show: function (u) { return u && u.role === "staff"; } },
    { id: "all", label: "คำขอทั้งหมด", icon: "list_alt", show: function (u) { return u && u.role !== "user"; } },
    { id: "report", label: "รายงานสรุป", icon: "bar_chart", show: function (u) { return u && u.role !== "user"; } },
    { head: "การจัดการระบบ", show: function (u) { return u && isManager(u.role); } },
    { id: "users", label: "จัดการผู้ใช้", icon: "group", show: function (u) { return u && isManager(u.role); } },
    { id: "settings", label: "ตั้งค่าระบบ", icon: "settings", show: function (u) { return u && u.role === "admin"; } },
    { head: "บัญชีผู้ใช้", show: function (u) { return !!u; } },
    { id: "profile", label: "ข้อมูลส่วนตัว / ลายเซ็น", icon: "account_circle", show: function (u) { return !!u; } }
  ];
  function footerHtml(cls) {
    return "<div class='font-body text-label-sm text-light-on-surface-variant " + (cls || "") + "'><p>" + esc(COPYRIGHT) + "</p><p>" + esc(DEV) + "</p></div>";
  }
  function brandHtml() {
    return "<div class='flex items-center gap-3'><div class='w-10 h-10 rounded-md bg-accent text-navy flex items-center justify-center shrink-0 shadow-sm'>" + icon("restaurant", "!text-[22px]") + "</div>" +
      "<div class='flex flex-col min-w-0'><span class='font-headline text-title-md leading-tight text-white'>ขอความอนุเคราะห์อาหาร</span>" +
      "<span class='font-body text-label-sm text-blue-100 truncate'>" + esc(cfg().schoolName || "") + "</span></div></div>";
  }
  var NAVY_BAR = "bg-gradient-to-r from-navy to-navy-2 border-b-4 border-accent";
  function sidebarHtml(active) {
    var u = user(), counts = S.boot.counts || {};
    var h = "<div class='px-5 py-4 " + NAVY_BAR + "'>" + brandHtml() + "</div>";
    if (u) {
      h += "<div class='mx-3 mt-3 p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex items-center gap-3'>" +
        "<div class='w-9 h-9 rounded-full bg-accent text-navy flex items-center justify-center shrink-0'>" + icon("person") + "</div>" +
        "<div class='min-w-0'><p class='font-label text-label-lg truncate'>" + esc(u.fullName) + "</p><p class='font-body text-label-sm text-light-on-surface-variant truncate'>" + esc(u.roleName) + "</p></div></div>";
    } else {
      h += "<div class='mx-3 mt-3 p-3 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center gap-2 font-label text-label-sm'>" + icon("person_off", "!text-[18px]") + "ผู้ใช้ทั่วไป (ไม่ต้องล็อกอิน)</div>";
    }
    h += "<nav class='flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-0.5' aria-label='เมนูหลัก'>";
    MENU.forEach(function (m) {
      if (!m.show(u)) return;
      if (m.head) { h += "<p class='px-3 pt-4 pb-1 font-label text-label-sm text-light-on-surface-variant'>" + m.head + "</p>"; return; }
      var on = m.id === active, n = m.badge ? counts[m.badge] : 0;
      h += "<a href='#/" + m.id + "' class='flex items-center gap-3 px-3 py-2.5 rounded font-label text-label-lg transition-colors duration-state-change " +
        (on ? "bg-light-primary text-light-on-primary shadow-[inset_4px_0_0_#FACC15]" : "text-light-on-surface hover:bg-light-surface-container-high") + "'>" +
        icon(m.icon, on ? "fill-1" : "text-light-primary") + "<span class='flex-1'>" + (typeof m.label === "function" ? m.label(u) : m.label) + "</span>" +
        (n ? "<span class='min-w-[22px] h-[22px] px-1.5 rounded-full " + (on ? "bg-accent text-navy" : "bg-light-error text-light-on-error") + " text-[12px] font-mono flex items-center justify-center'>" + n + "</span>" : "") + "</a>";
    });
    h += "</nav><div class='px-3 py-3 border-t border-light-outline-variant flex flex-col gap-3'>";
    h += u ? "<button type='button' data-logout class='" + BTN2 + " w-full'>" + icon("logout", "text-light-error") + "ออกจากระบบ</button>"
      : "<a href='#/login' class='" + BTN1 + " w-full'>" + icon("login") + "เข้าสู่ระบบ (บุคลากร)</a>";
    h += footerHtml("px-2") + "</div>";
    return h;
  }
  function shell(active, content) {
    app.innerHTML =
      "<div class='min-h-screen lg:pl-72'>" +
      "<aside id='sidebar' class='fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] bg-light-surface-container-lowest border-r border-light-outline-variant flex flex-col -translate-x-full lg:translate-x-0 transition-transform duration-surface-enter ease-surface-enter'>" + sidebarHtml(active) + "</aside>" +
      "<div id='scrim' class='hidden fixed inset-0 z-30 bg-light-on-surface/40 lg:hidden'></div>" +
      "<header class='lg:hidden sticky top-0 z-20 " + NAVY_BAR + " px-3 py-2 flex items-center gap-2 shadow-md'>" +
      "<button type='button' id='menu-btn' class='w-11 h-11 inline-flex items-center justify-center rounded text-white hover:bg-white/10' aria-label='เปิดเมนู'>" + icon("menu") + "</button>" +
      "<div class='flex-1 min-w-0'>" + brandHtml() + "</div></header>" +
      "<main id='main' class='w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8 flex flex-col gap-6'>" + content + "</main>" +
      "<div class='lg:hidden px-4 pb-6 text-center'>" + footerHtml() + "</div></div>";
    var sb = $("#sidebar"), scrim = $("#scrim");
    var toggle = function (open) { sb.classList.toggle("-translate-x-full", !open); scrim.classList.toggle("hidden", !open); document.body.classList.toggle("drawer-open", open); };
    $("#menu-btn").addEventListener("click", function () { toggle(true); });
    scrim.addEventListener("click", function () { toggle(false); });
    $$("#sidebar a").forEach(function (a) { a.addEventListener("click", function () { toggle(false); }); });
    var lo = $("[data-logout]");
    if (lo) lo.addEventListener("click", function () {
      confirmBox("ออกจากระบบ", "ต้องการออกจากระบบใช่หรือไม่?", "ออกจากระบบ").then(function (ok) {
        if (!ok) return;
        api("logout", { method: "POST" }).catch(function () {}).then(function () { setToken(""); S.boot.user = null; S.boot.counts = {}; go("login"); });
      });
    });
    document.body.classList.remove("drawer-open");
    window.scrollTo(0, 0);
    return $("#main");
  }

  /* ---------- router ---------- */
  function parseHash() {
    var h = location.hash.replace(/^#\/?/, "");
    var q = h.split("?");
    var p = q[0].split("/").filter(Boolean);
    return { name: p[0] || "", arg: p[1] ? decodeURIComponent(p[1]) : "", q: new URLSearchParams(q[1] || "") };
  }
  function home() {
    var r = role();
    if (r === "office" || r === "deputy" || r === "director") return "approvals";
    if (r === "staff") return "tasks";
    return user() ? "calendar" : "login";
  }
  var VIEWS = {};
  var NEED = { edit: ["admin", "office"], my: 1, approvals: ["office", "deputy", "director"], tasks: ["staff"], all: ["admin", "office", "deputy", "director", "staff"], report: ["admin", "office", "deputy", "director", "staff"], users: ["admin", "office"], settings: ["admin"], profile: 1 };
  function render() {
    var r = parseHash();
    if (S.boot.needsSetup && r.name !== "setup") return go("setup");
    if (!r.name) return go(home());
    var need = NEED[r.name];
    if (need && !user()) return go("login");
    if (Array.isArray(need) && need.indexOf(role()) < 0) return go(home());
    var v = VIEWS[r.name];
    if (!v) return go(home());
    v(r);
  }
  window.addEventListener("hashchange", render);

  /* ---------- views: login / setup ---------- */
  VIEWS.login = function () {
    if (user()) return go(home());
    var c = cfg();
    app.innerHTML =
      "<div class='min-h-screen flex flex-col bg-light-surface'>" +
      "<header class='w-full " + NAVY_BAR + " shadow-md'><div class='max-w-6xl mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-4'>" +
      "<div class='flex items-center gap-3 min-w-0'><div class='w-11 h-11 rounded-md bg-accent text-navy flex items-center justify-center shrink-0 shadow-sm'>" + icon("restaurant", "!text-[24px]") + "</div>" +
      "<div class='flex flex-col min-w-0'><span class='font-headline text-title-md sm:text-headline-md leading-tight text-white'>" + esc(c.systemName) + "</span><span class='font-body text-label-sm text-blue-100'>" + esc(c.orgUnit) + "</span></div></div>" +
      "<a href='#/calendar' class='hidden sm:inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-white/10 border border-white/30 font-label text-label-sm text-white hover:bg-white/20 shrink-0'>" + icon("calendar_month", "!text-[16px] text-accent") + "ดูปฏิทินภาพรวม</a></div></header>" +
      "<main class='flex-1 w-full max-w-5xl mx-auto px-4 sm:px-8 py-8 sm:py-10 flex flex-col justify-center gap-8'>" +
      "<div class='flex flex-col gap-1'><span class='block w-14 h-1.5 rounded-full bg-accent mb-2'></span><h1 class='font-headline text-display-lg-mobile md:text-display-lg text-balance text-navy'>เข้าสู่ระบบบริการอาหารว่างและอาหารกลางวัน</h1>" +
      "<p class='font-body text-body-lg text-light-on-surface-variant'>สำหรับบุคลากร ผู้บริหาร เจ้าหน้าที่ และผู้ดูแลระบบ หรือยื่นคำขอสำหรับผู้ใช้ทั่วไปได้ทันทีโดยไม่ต้องเข้าสู่ระบบ</p></div>" +
      "<div class='grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch'>" +
      "<article class='lg:col-span-7 " + CARD + " p-6 sm:p-8 flex flex-col gap-6'>" +
      "<header class='flex flex-col gap-1'><h2 class='font-headline text-headline-md'>เข้าสู่ระบบสำหรับบุคลากร</h2><p class='font-body text-body-md text-light-on-surface-variant'>ระบบจะแสดงเมนูตามบทบาทของบัญชีโดยอัตโนมัติ</p></header>" +
      // ป้ายบทบาท 4 อัน อยู่บรรทัดเดียวเสมอ ไอคอนขนาดเท่ากันทุกอัน: ย่อขนาด/ซ่อนไอคอน/ใช้ชื่อสั้น ตามความกว้างการ์ด (container query)
      "<div class='@container'><div class='flex flex-nowrap items-center gap-0.5 @xs:gap-1.5 @[31rem]:gap-2'>" + [["badge", "ครู/บุคลากร"], ["engineering", "เจ้าหน้าที่ผู้ดำเนินการ", "เจ้าหน้าที่"], ["verified_user", "รอง ผอ. / ผอ."], ["admin_panel_settings", "Admin"]].map(function (x) {
        var label = x[2] ? "<span class='hidden @[34rem]:inline'>" + x[1] + "</span><span class='@[34rem]:hidden'>" + x[2] + "</span>" : x[1];
        return "<span class='inline-flex shrink-0 items-center gap-1 px-1 @xs:px-2 @[31rem]:px-2.5 py-1 rounded-full whitespace-nowrap bg-light-secondary-container/60 border border-light-outline-variant font-label font-semibold text-[10px] @xs:text-[12px] @[31rem]:text-[13px] text-light-secondary'>" +
          "<span class='hidden @sm:inline-flex w-[18px] h-[18px] items-center justify-center shrink-0'>" + icon(x[0], "fill-1 !text-[17px] !w-[17px] !h-[17px] text-light-primary") + "</span>" + label + "</span>";
      }).join("") + "</div></div>" +
      "<form id='login-form' class='flex flex-col gap-4'>" +
      field("ชื่อผู้ใช้งาน", "<div class='relative flex items-center'>" + icon("person", "absolute left-3 text-light-on-surface-variant pointer-events-none") + "<input name='username' required autocomplete='username' autocapitalize='none' class='" + INPUT + " pl-10'></div>") +
      field("รหัสผ่าน", "<div class='relative flex items-center'>" + icon("lock", "absolute left-3 text-light-on-surface-variant pointer-events-none") + "<input name='password' id='pw' type='password' required autocomplete='current-password' class='" + INPUT + " pl-10 pr-12'>" +
        "<button type='button' id='pw-toggle' class='absolute right-1.5 w-9 h-9 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:bg-light-surface-container-high' aria-label='แสดงรหัสผ่าน'>" + icon("visibility") + "</button></div>") +
      "<button type='submit' class='" + BTN1 + " w-full mt-2'>" + icon("login") + "เข้าสู่ระบบ</button>" +
      "<p class='font-body text-label-sm text-light-on-surface-variant'>ลืมรหัสผ่าน? กรุณาติดต่อผู้ดูแลระบบเพื่อตั้งรหัสผ่านใหม่</p></form></article>" +
      "<article class='lg:col-span-5 rounded-md bg-light-surface-container-low border border-light-outline-variant border-t-4 border-t-accent p-6 sm:p-8 flex flex-col justify-between gap-6'>" +
      "<div class='flex flex-col gap-5'><header class='flex flex-col gap-2'><span class='inline-flex items-center self-start gap-1 px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm'>" + icon("bolt", "!text-[16px]") + "สำหรับผู้ใช้ทั่วไป</span>" +
      "<h2 class='font-headline text-headline-lg'>ยื่นคำขอโดยไม่ต้องล็อกอิน</h2><p class='font-body text-body-md text-light-on-surface-variant'>ครู บุคลากร และกลุ่มสาระการเรียนรู้ สามารถกรอกแบบฟอร์มขอความอนุเคราะห์อาหารว่างและอาหารกลางวันได้ทันที</p></header>" +
      "<ul class='flex flex-col gap-4 border-t border-light-outline-variant pt-5'>" + [["กรอกข้อมูลผู้ขอและกิจกรรม", "ระบุชื่อ ตำแหน่ง กลุ่มสาระฯ จำนวนครูและนักเรียน"], ["ลงลายมือชื่อบนหน้าจอ", "วาดด้วยนิ้วหรือเมาส์ ระบบนำไปแสดงบนบันทึกข้อความ"], ["ติดตามสถานะและพิมพ์ PDF", "รับเลขที่คำขอและลิงก์ติดตามผลการพิจารณา"]].map(function (x) {
        return "<li class='flex items-start gap-2'>" + icon("check_circle", "text-light-secondary mt-0.5") + "<div class='flex flex-col'><span class='font-label text-label-lg'>" + x[0] + "</span><span class='font-body text-body-md text-light-on-surface-variant'>" + x[1] + "</span></div></li>";
      }).join("") + "</ul></div>" +
      "<footer class='flex flex-col gap-2 pt-4 border-t border-light-outline-variant'><a href='#/new' class='" + BTN_ACCENT + " w-full min-h-[48px]'>" + icon("edit_document") + "เข้ากรอกแบบฟอร์มขอความอนุเคราะห์</a>" +
      "<div class='grid grid-cols-2 gap-2'><a href='#/calendar' class='" + BTN2 + "'>" + icon("calendar_month", "!text-[18px]") + "ปฏิทิน</a><a href='#/track' class='" + BTN2 + "'>" + icon("manage_search", "!text-[18px]") + "ติดตามคำขอ</a></div></footer></article></div></main>" +
      "<footer class='border-t border-light-outline-variant bg-light-surface-container-lowest py-4 text-center'>" + footerHtml() + "</footer></div>";
    $("#pw-toggle").addEventListener("click", function () {
      var p = $("#pw"), show = p.type === "password";
      p.type = show ? "text" : "password";
      this.innerHTML = icon(show ? "visibility_off" : "visibility");
    });
    $("#login-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var d = formData(this);
      run(api("login", { method: "POST", body: d })).then(function (res) {
        setToken(res.token);
        return refreshBoot();
      }).then(function () { toast("ยินดีต้อนรับ " + user().fullName); go(home()); }).catch(function () {});
    });
  };

  VIEWS.setup = function () {
    if (!S.boot.needsSetup) return go(home());
    app.innerHTML = "<div class='min-h-screen flex items-center justify-center p-4'><div class='" + CARD + " w-full max-w-lg p-6 sm:p-8 flex flex-col gap-5'>" +
      "<div class='flex items-center gap-3'>" + icon("admin_panel_settings", "!text-[32px] text-light-primary") + "<div><h1 class='font-headline text-headline-lg'>ตั้งค่าครั้งแรก</h1><p class='font-body text-body-md text-light-on-surface-variant'>สร้างบัญชีผู้ดูแลระบบ (Admin) คนแรก</p></div></div>" +
      "<form id='setup-form' class='grid grid-cols-1 sm:grid-cols-6 gap-4'>" +
      field("คำนำหน้า", input("prefix", "", "placeholder='นาย'"), "sm:col-span-2") + field("ชื่อ" + REQ, input("firstName", "", "required"), "sm:col-span-4") +
      field("นามสกุล", input("lastName", ""), "sm:col-span-6") + field("ตำแหน่ง", input("position", "", "placeholder='ครู'"), "sm:col-span-6") +
      field("ชื่อผู้ใช้ (ภาษาอังกฤษ)" + REQ, input("username", "", "required autocapitalize='none' placeholder='admin'"), "sm:col-span-3") +
      field("รหัสผ่าน (อย่างน้อย 6 ตัว)" + REQ, input("password", "", "type='password' required minlength='6' autocomplete='new-password'"), "sm:col-span-3") +
      "<button class='" + BTN1 + " sm:col-span-6'>" + icon("check") + "สร้างบัญชีผู้ดูแลระบบ</button></form>" + footerHtml("text-center") + "</div></div>";
    $("#setup-form").addEventListener("submit", function (e) {
      e.preventDefault();
      run(api("setup", { method: "POST", body: formData(this) }), "สร้างบัญชีผู้ดูแลระบบเรียบร้อย").then(function (res) {
        setToken(res.token);
        return refreshBoot();
      }).then(function () { go("settings"); }).catch(function () {});
    });
  };

  /* ---------- view: calendar ---------- */
  VIEWS.calendar = function () {
    var now = new Date();
    if (!S.cal) S.cal = { y: now.getFullYear(), m: now.getMonth(), sel: todayIso() };
    var main = shell("calendar",
      pageHead("ปฏิทินภาพรวมการขอความอนุเคราะห์อาหาร", "เลือกวันที่บนปฏิทินเพื่อดูรายการ หรือยื่นคำขอสำหรับวันนั้น",
        "<a href='#/new' class='" + BTN_ACCENT + "'>" + icon("add_circle") + "ยื่นคำขอใหม่</a>") +
      "<section id='kpi' class='grid grid-cols-3 gap-3 sm:gap-4'></section>" +
      "<article class='" + CARD + " overflow-hidden flex flex-col'>" +
      "<header class='px-3 sm:px-6 py-3 border-b border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-3'>" +
      "<div class='flex items-center gap-2 sm:gap-4'><h2 id='cal-title' class='font-headline text-headline-md min-w-[150px]'></h2><div class='inline-flex items-center gap-1'>" +
      "<button type='button' id='cal-prev' class='w-9 h-9 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-high' aria-label='เดือนก่อนหน้า'>" + icon("chevron_left") + "</button>" +
      "<button type='button' id='cal-today' class='px-3 min-h-[36px] rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm hover:bg-light-surface-container-high'>วันนี้</button>" +
      "<button type='button' id='cal-next' class='w-9 h-9 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-high' aria-label='เดือนถัดไป'>" + icon("chevron_right") + "</button></div></div>" +
      "<div class='flex flex-wrap items-center gap-3'>" + [["pending_office", "รอตรวจสอบ"], ["pending_deputy", "รอพิจารณา"], ["approved", "อนุมัติ รอดำเนินการ"], ["done", "ดำเนินการแล้ว"], ["rejected", "ไม่อนุมัติ"]].map(function (x) {
        return "<span class='inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface'><span class='w-3 h-3 rounded-full " + STATUS_STYLE[x[0]][1] + "'></span>" + x[1] + "</span>";
      }).join("") + "</div></header>" +
      "<div class='grid grid-cols-7 border-b border-light-outline-variant bg-light-surface-container-low'>" + ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."].map(function (d, i) {
        return "<div class='py-2 text-center font-label text-label-sm " + (i === 0 ? "text-light-error" : i === 6 ? "text-light-secondary" : "text-light-on-surface-variant") + "'>" + d + "</div>";
      }).join("") + "</div><div id='cal-grid' class='grid grid-cols-7'></div></article>" +
      "<section id='day-panel' class='flex flex-col gap-3'></section>");
    var events = [];
    function load() {
      var c = S.cal, first = new Date(c.y, c.m, 1), last = new Date(c.y, c.m + 1, 0);
      $("#cal-title", main).textContent = TH_MONTHS[c.m] + " " + (c.y + 543);
      $("#cal-grid", main).innerHTML = "<div class='col-span-7 py-16 text-center text-light-on-surface-variant'>" + icon("progress_activity", "spin") + " กำลังโหลด...</div>";
      api("calendar?from=" + iso(first) + "&to=" + iso(last)).then(function (rows) { events = rows; draw(); }).catch(function (e) { toast(e.message, "error"); events = []; draw(); });
    }
    function draw() {
      var c = S.cal, first = new Date(c.y, c.m, 1).getDay(), days = new Date(c.y, c.m + 1, 0).getDate();
      var cells = Math.ceil((first + days) / 7) * 7, today = todayIso(), h = "";
      var by = {};
      events.forEach(function (e) { (by[e.date] = by[e.date] || []).push(e); });
      for (var i = 0; i < cells; i++) {
        var dn = i - first + 1, edge = "border-light-outline-variant " + (i % 7 ? "border-l " : "") + (i >= 7 ? "border-t" : "");
        if (dn < 1 || dn > days) { h += "<div class='min-h-[64px] sm:min-h-[112px] bg-light-surface-container-low/60 " + edge + "'></div>"; continue; }
        var ds = c.y + "-" + pad2(c.m + 1) + "-" + pad2(dn), list = by[ds] || [], isT = ds === today, isS = ds === c.sel, wk = i % 7 === 0 || i % 7 === 6;
        h += "<div role='button' tabindex='0' data-day='" + ds + "' class='group min-h-[64px] sm:min-h-[112px] p-1 sm:p-2 flex flex-col gap-1 cursor-pointer hover:bg-light-surface-container-low transition-colors " + (wk ? "bg-light-surface-container-low/40 " : "") + edge + (isS ? " !bg-light-surface-variant/50 ring-2 ring-inset ring-light-primary" : "") + "'>" +
          "<div class='flex items-center justify-between'><span class='" + (isT ? "inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-primary text-light-on-primary" : "px-1") + " font-mono text-label-sm sm:text-body-md tabular-nums'>" + dn + "</span>" +
          "<span class='hidden sm:inline opacity-0 group-hover:opacity-100 font-label text-label-sm text-light-primary'>+ ขออาหาร</span></div>";
        h += "<div class='flex flex-wrap gap-1 sm:hidden px-1'>" + list.slice(0, 4).map(function (e) { return "<span class='w-2 h-2 rounded-full " + (STATUS_STYLE[e.status] || STATUS_STYLE.cancelled)[1] + "'></span>"; }).join("") + "</div>";
        h += "<div class='hidden sm:flex flex-col gap-1'>" + list.slice(0, 3).map(function (e) {
          var st = STATUS_STYLE[e.status] || STATUS_STYLE.cancelled;
          return "<div class='pl-1.5 pr-1 py-0.5 rounded-sm border-l-[3px] text-label-sm font-label truncate " + st[0].replace(/ ring-\S+/g, "") + " " + st[3] + "' title='" + esc(e.activity) + " • " + esc(statusName(e.status)) + "'><span class='font-mono tabular-nums'>" + esc(e.timeStart) + "</span> " + esc(e.activity) + "</div>";
        }).join("") + (list.length > 3 ? "<span class='font-label text-label-sm text-light-on-surface-variant px-1'>+" + (list.length - 3) + " รายการ</span>" : "") + "</div></div>";
      }
      $("#cal-grid", main).innerHTML = h;
      $$("[data-day]", main).forEach(function (el) {
        var pick = function () { S.cal.sel = el.getAttribute("data-day"); draw(); };
        el.addEventListener("click", pick);
        el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      });
      var vis = events.filter(function (e) { return e.status !== "cancelled"; });
      var kpi = [["คำขอทั้งหมดในเดือนนี้", vis.length, "event_note", "text-light-on-surface", "bg-light-surface-container text-light-primary"],
        ["อนุมัติแล้ว", vis.filter(function (e) { return e.status === "approved" || e.status === "done"; }).length, "check_circle", "text-success", "bg-success-container text-on-success-container"],
        ["รอพิจารณา", vis.filter(function (e) { return e.status.indexOf("pending") === 0; }).length, "pending_actions", "text-warning", "bg-warning-container text-on-warning-container"]];
      $("#kpi", main).innerHTML = kpi.map(function (k) {
        return "<article class='" + CARD + " p-3 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2'><div class='flex flex-col gap-1'><span class='font-label text-label-sm text-light-on-surface-variant'>" + k[0] + "</span>" +
          "<span class='font-headline text-headline-md sm:text-display-lg-mobile tabular-nums " + k[3] + "'>" + k[1] + " <span class='text-label-lg font-label'>รายการ</span></span></div>" +
          "<div class='hidden sm:flex w-11 h-11 rounded items-center justify-center shrink-0 " + k[4] + "'>" + icon(k[2], "!text-[24px]") + "</div></article>";
      }).join("");
      var sel = S.cal.sel, inMonth = dparts(sel) && dparts(sel).m === S.cal.m && dparts(sel).y === S.cal.y;
      var dayList = inMonth ? (by[sel] || []) : [];
      var past = sel < todayIso();
      $("#day-panel", main).innerHTML = !inMonth ? "" :
        "<div class='flex flex-wrap items-center justify-between gap-2'><h3 class='font-headline text-headline-md'>รายการวันที่ " + thDate(sel) + "</h3>" +
        (past ? "" : "<a href='#/new?date=" + sel + "' class='" + BTN1 + "'>" + icon("add") + "ยื่นคำขอวันที่นี้</a>") + "</div>" +
        (dayList.length ? "<div class='grid grid-cols-1 md:grid-cols-2 gap-3'>" + dayList.map(eventCard).join("") + "</div>" : empty("ยังไม่มีคำขอในวันนี้", "event_available"));
    }
    function eventCard(e) {
      var inner = "<div class='flex items-start justify-between gap-2'><p class='font-label text-label-lg'>" + esc(e.activity) + "</p>" + badge(e.status) + "</div>" +
        "<div class='flex flex-wrap gap-x-4 gap-y-1 font-body text-body-md text-light-on-surface-variant'>" +
        "<span class='inline-flex items-center gap-1'>" + icon("schedule", "!text-[16px]") + esc(e.timeStart) + " - " + esc(e.timeEnd) + " น.</span>" +
        "<span class='inline-flex items-center gap-1'>" + icon("location_on", "!text-[16px]") + esc(e.location) + "</span>" +
        "<span class='inline-flex items-center gap-1'>" + icon("groups", "!text-[16px]") + e.total + " คน</span></div>" +
        "<p class='font-body text-label-sm text-light-on-surface-variant'>" + esc(e.department) + " • " + esc((e.types || []).join(", ")) + "</p>";
      var stripe = " border-l-4 " + (STATUS_STYLE[e.status] || STATUS_STYLE.cancelled)[3];
      return e.id ? "<a href='#/request/" + e.id + "' class='" + CARD + stripe + " p-4 flex flex-col gap-2 hover:shadow-md transition-shadow'>" + inner + "</a>"
        : "<div class='" + CARD + stripe + " p-4 flex flex-col gap-2'>" + inner + "</div>";
    }
    $("#cal-prev", main).addEventListener("click", function () { S.cal.m--; if (S.cal.m < 0) { S.cal.m = 11; S.cal.y--; } load(); });
    $("#cal-next", main).addEventListener("click", function () { S.cal.m++; if (S.cal.m > 11) { S.cal.m = 0; S.cal.y++; } load(); });
    $("#cal-today", main).addEventListener("click", function () { var n = new Date(); S.cal = { y: n.getFullYear(), m: n.getMonth(), sel: todayIso() }; load(); });
    load();
  };

  /* ---------- view: new request ---------- */
  var OTHER_LOC = "__other__";
  VIEWS.edit = function (r) {
    var main = shell("", "<div class='py-16 text-center text-light-on-surface-variant'>" + icon("progress_activity", "spin") + " กำลังโหลด...</div>");
    api("requests/" + encodeURIComponent(r.arg)).then(function (req) {
      if (req.status !== "pending_office") { toast("แก้ไขได้เฉพาะคำขอที่รอเจ้าหน้าที่สำนักงานตรวจสอบ", "warn"); return go("request/" + req.id); }
      VIEWS["new"]({ q: new URLSearchParams(), edit: req });
    }).catch(function (e) { main.innerHTML = empty(e.message, "error"); });
  };
  VIEWS["new"] = function (r) {
    var E = r.edit || null;
    var u = user(), b = S.boot, date = E ? E.date : (r.q.get("date") || "");
    var P = E ? { name: E.requesterName, position: E.position, department: E.department, phone: E.phone, email: E.email }
      : { name: u ? u.fullName : "", position: u ? u.position : "", department: u ? u.department : "", phone: u ? u.phone : "", email: u ? u.email : "" };
    var deps = b.departments.slice();
    if (P.department && deps.indexOf(P.department) < 0) deps.push(P.department);
    var locs = (b.locations || []).slice();
    var locSel = E ? (locs.indexOf(E.location) > -1 ? E.location : OTHER_LOC) : "";
    var main = shell(E ? "" : "new", (E ? pageHead("แก้ไขคำขอเลขที่ " + E.reqNo, "แก้ไขข้อมูลที่ผู้ขอกรอกผิดหรือต้องปรับเปลี่ยน ก่อนเสนอรองผู้อำนวยการ • ลายมือชื่อผู้ขอยังคงเดิม และระบบจะบันทึกการแก้ไขไว้ในประวัติ",
        "<a href='#/request/" + E.id + "' class='" + BTN2 + "'>" + icon("arrow_back") + "กลับไปหน้าคำขอ</a>") :
      pageHead("แบบฟอร์มขอความอนุเคราะห์อาหารว่าง และอาหารกลางวัน", "กรอกข้อมูลให้ครบถ้วน ระบบจะส่งเรื่องให้รองผู้อำนวยการกลุ่มบริหารทั่วไปและผู้อำนวยการพิจารณา",
        u ? "" : "<span class='inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm'>" + icon("person_off", "!text-[16px]") + "ผู้ใช้ทั่วไป (ไม่ต้องล็อกอิน)</span>")) +
      "<form id='req-form' class='flex flex-col gap-6' novalidate>" +
      section("person_edit", "1. ข้อมูลผู้ขอความอนุเคราะห์",
        "<div class='grid grid-cols-1 md:grid-cols-2 gap-5'>" +
        field("ชื่อ-นามสกุล" + REQ, input("requesterName", P.name, "required placeholder='เช่น นางสาวสมฤดี ใจดี'")) +
        field("ตำแหน่ง" + REQ, input("position", P.position, "required placeholder='เช่น ครู ชำนาญการ'")) +
        field("กลุ่ม / งาน / กลุ่มสาระการเรียนรู้" + REQ, select("department", [["", "-- เลือกกลุ่ม / งาน / กลุ่มสาระการเรียนรู้ --"]].concat(deps), P.department, "required")) +
        field("เบอร์โทรศัพท์ (ถ้ามี)", input("phone", P.phone, "inputmode='tel' placeholder='08x-xxx-xxxx'")) +
        (cfg().emailEnabled === "true" || (E && E.email) ? field("อีเมลสำหรับรับแจ้งผลการอนุมัติ (ถ้ามี)", input("email", P.email, "type='email' inputmode='email' autocomplete='email' autocapitalize='none' placeholder='name@example.com'") +
          "<span class='font-body text-label-sm text-light-on-surface-variant'>ระบบจะส่งอีเมลแจ้งเมื่อผู้อำนวยการอนุมัติคำขอแล้ว</span>", "md:col-span-2") : "") + "</div>") +
      section("lunch_dining", "2. รายละเอียดการขอความอนุเคราะห์และกิจกรรม",
        "<fieldset class='flex flex-col gap-2'><legend class='font-label text-label-lg mb-2'>ขอความอนุเคราะห์ (เลือกได้มากกว่า 1 รายการ)" + REQ + "</legend>" +
        "<div class='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2'>" + b.types.map(function (t, i) {
          return "<label class='inline-flex items-center gap-2 px-3 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low cursor-pointer has-[:checked]:border-light-primary has-[:checked]:bg-light-surface-variant/40'>" +
            "<input type='checkbox' name='types' value='" + esc(t) + "'" + ((E ? E.types.indexOf(t) > -1 : i === 0) ? " checked" : "") + " class='w-5 h-5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary'><span class='font-body text-body-md'>" + esc(t) + "</span></label>";
        }).join("") + "</div><div id='other-wrap' class='" + (E && E.types.indexOf("อื่นๆ") > -1 ? "" : "hidden ") + "pt-1'>" + input("otherDetail", E ? E.otherDetail : "", "placeholder='โปรดระบุรายละเอียด อื่นๆ'") + "</div></fieldset>" +
        field("ในกิจกรรม" + REQ, "<textarea name='activity' rows='2' required class='" + INPUT + "' placeholder='เช่น โครงการอบรมเชิงปฏิบัติการพัฒนาหลักสูตรสถานศึกษา'>" + (E ? esc(E.activity) : "") + "</textarea>") +
        "<div class='grid grid-cols-3 gap-3 p-3 sm:p-4 rounded bg-light-surface-container-low border border-light-outline-variant'>" +
        field("สำหรับครู (คน)", input("teachers", E ? String(E.teachers) : "0", "type='number' min='0' inputmode='numeric'")) +
        field("นักเรียน (คน)", input("students", E ? String(E.students) : "0", "type='number' min='0' inputmode='numeric'")) +
        "<div class='flex flex-col gap-1'><span class='font-label text-label-lg'>รวมทั้งสิ้น</span><div class='min-h-[44px] px-3 rounded bg-light-surface-variant border border-light-outline-variant flex items-center justify-between'><span id='total' class='font-mono text-headline-md tabular-nums'>" + (E ? E.teachers + E.students : 0) + "</span><span class='font-label text-label-sm text-light-on-surface-variant'>คน</span></div></div></div>" +
        "<div class='grid grid-cols-1 sm:grid-cols-3 gap-4'>" +
        field("ต้องการใช้ในวันที่" + REQ, input("date", date, "type='date' required" + (E ? "" : " min='" + todayIso() + "'"))) +
        field("เวลาเริ่ม" + REQ, input("timeStart", E ? E.timeStart : "09:00", "type='time' required")) +
        field("ถึงเวลา" + REQ, input("timeEnd", E ? E.timeEnd : "12:00", "type='time' required")) + "</div>" +
        "<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>" +
        (locs.length ? field("สถานที่" + REQ, select("locationSel", [["", "-- เลือกสถานที่ --"]].concat(locs, [[OTHER_LOC, "อื่นๆ (ระบุเอง)"]]), locSel, "required")) : "") +
        "<div id='loc-other' class='" + (locs.length && locSel !== OTHER_LOC ? "hidden" : "") + "'>" +
        field(locs.length ? "ระบุสถานที่" + REQ : "สถานที่" + REQ, input("locationOther", E && (locSel === OTHER_LOC || !locs.length) ? E.location : "", "placeholder='เช่น ห้องประชุมราชพฤกษ์'")) + "</div></div>" +
        field("หมายเหตุเพิ่มเติม (ถ้ามี)", input("note", E ? E.note : "", "placeholder='เช่น ขอเป็นอาหารมังสวิรัติ 5 ชุด'")) +
        "<input name='website' tabindex='-1' autocomplete='off' class='hidden' aria-hidden='true'>") +
      (E ? section("edit_note", "3. เหตุผลการแก้ไข", field("เหตุผล / สิ่งที่แก้ไข (ถ้ามี)", "<textarea name='editReason' rows='2' class='" + INPUT + "' placeholder='เช่น ผู้ขอแจ้งเปลี่ยนจำนวนนักเรียนเป็น 40 คน'></textarea>") +
        "<p class='font-body text-label-sm text-light-on-surface-variant'>ระบบจะบันทึกชื่อผู้แก้ไข เวลา และรายการที่เปลี่ยนไว้ในประวัติของคำขอ • ลายมือชื่อผู้ขอใช้ของเดิม</p>") :
      section("draw", "3. ลงลายมือชื่อผู้ขออนุญาต", signPadHtml("req-sign") +
        (u ? "<label class='inline-flex items-center gap-2 font-body text-body-md'><input type='checkbox' id='save-sign' checked class='w-5 h-5 rounded-sm border-light-outline text-light-primary'>บันทึกลายเซ็นนี้ไว้ในโปรไฟล์ของฉัน (เมื่อวาดใหม่)</label>" : ""))) +
      "<div class='flex flex-wrap items-center justify-between gap-3'>" +
      "<button type='button' id='preview-btn' class='" + BTN2 + "'>" + icon("print") + "ดูตัวอย่างบันทึกข้อความ</button>" +
      (E ? "<button type='submit' class='" + BTN1 + " min-h-[48px] px-8'>" + icon("save") + "บันทึกการแก้ไข</button>"
        : "<button type='submit' class='" + BTN1 + " min-h-[48px] px-8'>" + icon("send") + "ส่งคำขออนุเคราะห์</button>") + "</div></form>");
    var form = $("#req-form", main);
    var pad = E ? null : signPad($("#req-sign", main), u && u.signatureUrl);
    var calc = function () { $("#total", main).textContent = (Math.max(0, +form.teachers.value || 0) + Math.max(0, +form.students.value || 0)); };
    form.teachers.addEventListener("input", calc); form.students.addEventListener("input", calc);
    if (form.locationSel) form.locationSel.addEventListener("change", function () {
      var on = form.locationSel.value === OTHER_LOC;
      $("#loc-other", main).classList.toggle("hidden", !on);
      if (on) form.locationOther.focus();
    });
    var other = $("input[value='อื่นๆ']", form);
    other.addEventListener("change", function () { $("#other-wrap", main).classList.toggle("hidden", !other.checked); });
    function collect() {
      var d = formData(form);
      d.teachers = +d.teachers || 0; d.students = +d.students || 0;
      d.location = d.locationSel && d.locationSel !== OTHER_LOC ? d.locationSel : (d.locationOther || "");
      delete d.locationSel; delete d.locationOther;
      return d;
    }
    function check(d) {
      var miss = [];
      if (d.email && !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(d.email)) { toast("รูปแบบอีเมลไม่ถูกต้อง", "warn"); return false; }
      if (!d.requesterName) miss.push("ชื่อ-นามสกุล");
      if (!d.position) miss.push("ตำแหน่ง");
      if (!d.department) miss.push("กลุ่ม/งาน");
      if (!d.types.length) miss.push("ประเภทที่ขอ");
      if (d.types.indexOf("อื่นๆ") > -1 && !d.otherDetail) miss.push("รายละเอียด อื่นๆ");
      if (!d.activity) miss.push("กิจกรรม");
      if (d.teachers + d.students <= 0) miss.push("จำนวนคน");
      if (!d.date) miss.push("วันที่");
      if (!d.timeStart || !d.timeEnd) miss.push("เวลา");
      if (!d.location) miss.push("สถานที่");
      if (miss.length) { toast("กรุณากรอก: " + miss.join(", "), "warn"); return false; }
      if (d.timeEnd < d.timeStart) { toast("เวลาสิ้นสุดต้องไม่น้อยกว่าเวลาเริ่ม", "warn"); return false; }
      return true;
    }
    $("#preview-btn", main).addEventListener("click", function () {
      var d = collect();
      var sg = E ? E.requesterSign : pad.value();
      window.printMemo({
        reqNo: E ? E.reqNo : "", createdAt: E ? E.createdAt : todayIso(), requesterName: d.requesterName, position: d.position, department: d.department, types: d.types,
        otherDetail: d.otherDetail, activity: d.activity, note: d.note, teachers: d.teachers, students: d.students, total: d.teachers + d.students,
        date: d.date, timeStart: d.timeStart, timeEnd: d.timeEnd, location: d.location, requesterSign: sg || (pad && pad.hasExisting() ? u.signatureUrl : "")
      }, cfg(), S.boot.staff);
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = collect();
      if (!check(d)) return;
      if (E) {
        delete d.website; d.rev = E.history.length;
        confirmBox("ยืนยันการแก้ไขคำขอ", "เลขที่ " + E.reqNo + "\nกิจกรรม: " + d.activity + "\nวันที่ " + thDate(d.date) + " เวลา " + d.timeStart + " - " + d.timeEnd + " น.\nจำนวน " + (d.teachers + d.students) + " คน", "บันทึกการแก้ไข").then(function (ok) {
          if (!ok) return;
          run(api("requests/" + encodeURIComponent(E.id), { method: "PUT", body: d }), "บันทึกการแก้ไขเรียบร้อย").then(function () { go("request/" + E.id); }).catch(function () {});
        });
        return;
      }
      if (pad.isEmpty()) { toast("กรุณาลงลายมือชื่อผู้ขอ", "warn"); return; }
      d.sign = pad.value();
      d.saveSign = !!(u && $("#save-sign", main) && $("#save-sign", main).checked);
      confirmBox("ยืนยันการส่งคำขอ", "กิจกรรม: " + d.activity + "\nวันที่ " + thDate(d.date) + " เวลา " + d.timeStart + " - " + d.timeEnd + " น.\nจำนวน " + (d.teachers + d.students) + " คน", "ส่งคำขอ").then(function (ok) {
        if (!ok) return;
        run(api("requests", { method: "POST", body: d })).then(function (res) {
          remember(res);
          if (u) refreshBoot();
          showSubmitted(res);
        }).catch(function () {});
      });
    });
  };
  function remember(r) {
    var list = JSON.parse(localStorage.getItem("dsc_mine") || "[]").filter(function (x) { return x.id !== r.id; });
    list.unshift({ id: r.id, reqNo: r.reqNo, activity: r.activity, date: r.date });
    localStorage.setItem("dsc_mine", JSON.stringify(list.slice(0, 30)));
  }
  function showSubmitted(r) {
    var link = location.origin + "/#/request/" + r.id;
    var main = shell("new",
      "<div class='" + CARD + " p-6 sm:p-10 flex flex-col items-center text-center gap-4 max-w-2xl mx-auto w-full'>" +
      "<div class='w-16 h-16 rounded-full bg-success-container text-on-success-container flex items-center justify-center'>" + icon("task_alt", "!text-[36px]") + "</div>" +
      "<h1 class='font-headline text-headline-lg'>ส่งคำขออนุเคราะห์เรียบร้อยแล้ว</h1>" +
      "<p class='font-body text-body-lg text-light-on-surface-variant'>เลขที่คำขอของคุณคือ <strong class='font-mono text-light-primary'>" + esc(r.reqNo) + "</strong><br>ระบบได้ส่งเรื่องไปยังรองผู้อำนวยการกลุ่มบริหารทั่วไปเพื่อพิจารณาแล้ว</p>" +
      "<div class='w-full flex flex-col gap-1 text-left'><span class='font-label text-label-sm text-light-on-surface-variant'>ลิงก์ติดตามสถานะคำขอ (เก็บไว้เพื่อตรวจสอบผล)</span>" +
      "<div class='flex gap-2'><input readonly value='" + esc(link) + "' class='" + INPUT + " font-mono text-[13px]'><button type='button' id='copy' class='" + BTN2 + " shrink-0'>" + icon("content_copy") + "</button></div></div>" +
      "<div class='flex flex-wrap justify-center gap-2 pt-2'><a href='#/request/" + r.id + "' class='" + BTN2 + "'>" + icon("visibility") + "ดูรายละเอียด</a>" +
      "<button type='button' id='print' class='" + BTN2 + "'>" + icon("print") + "พิมพ์ PDF</button><a href='#/new' class='" + BTN_ACCENT + "'>" + icon("add") + "ยื่นคำขอใหม่</a></div></div>");
    $("#copy", main).addEventListener("click", function () {
      (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { toast("คัดลอกลิงก์แล้ว"); }, function () { $("input", main).select(); });
    });
    $("#print", main).addEventListener("click", function () { window.printMemo(r, cfg(), S.boot.staff); });
  }

  /* ---------- request list ---------- */
  function requestCards(rows, emptyText) {
    if (!rows.length) return empty(emptyText || "ไม่พบรายการ");
    return "<div class='flex flex-col gap-3'>" + rows.map(function (r) {
      var p = dparts(r.date);
      return "<a href='#/request/" + r.id + "' class='" + CARD + " border-l-4 " + (STATUS_STYLE[r.status] || STATUS_STYLE.cancelled)[3] + " p-3 sm:p-4 flex gap-3 sm:gap-4 items-start hover:shadow-md transition-shadow'>" +
        "<div class='w-14 sm:w-16 shrink-0 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col items-center py-1.5'>" +
        "<span class='font-label text-label-sm text-light-primary'>" + (p ? TH_MON[p.m] : "") + "</span><span class='font-headline text-headline-md leading-none tabular-nums'>" + (p ? p.d : "") + "</span>" +
        "<span class='font-mono text-[11px] text-light-on-surface-variant'>" + (p ? p.y + 543 : "") + "</span></div>" +
        "<div class='flex-1 min-w-0 flex flex-col gap-1'><div class='flex flex-wrap items-start justify-between gap-2'><p class='font-label text-label-lg'>" + esc(r.activity) + "</p>" + badge(r.status) + "</div>" +
        "<p class='font-body text-body-md text-light-on-surface-variant'>" + esc(r.requesterName) + " • " + esc(r.department) + "</p>" +
        "<div class='flex flex-wrap gap-x-4 gap-y-1 font-body text-label-sm text-light-on-surface-variant'>" +
        "<span class='font-mono'>เลขที่ " + esc(r.reqNo) + "</span><span>" + icon("schedule", "!text-[15px]") + " " + esc(r.timeStart) + "-" + esc(r.timeEnd) + " น.</span>" +
        "<span>" + icon("location_on", "!text-[15px]") + " " + esc(r.location) + "</span><span>" + icon("groups", "!text-[15px]") + " " + r.total + " คน</span>" +
        "<span>" + icon("restaurant", "!text-[15px]") + " " + esc(r.types.join(", ")) + "</span></div></div></a>";
    }).join("") + "</div>";
  }
  function listView(id, title, sub, scope, opts) {
    opts = opts || {};
    var main = shell(id, pageHead(title, sub) + (opts.tabs ? "<div id='tabs' class='flex gap-1 p-1 rounded bg-light-surface-container border border-light-outline-variant self-start overflow-x-auto no-scrollbar max-w-full'></div>" : "") +
      "<div id='list'>" + "<div class='py-10 text-center text-light-on-surface-variant'>" + icon("progress_activity", "spin") + " กำลังโหลด...</div></div>");
    api("requests?scope=" + scope).then(function (rows) {
      var tab = opts.tabs ? opts.tabs[0][0] : null;
      function draw() {
        if (opts.tabs) {
          $("#tabs", main).innerHTML = opts.tabs.map(function (t) {
            var n = rows.filter(t[2]).length;
            return "<button type='button' data-tab='" + t[0] + "' class='px-4 py-2 rounded-sm font-label text-label-lg whitespace-nowrap " + (t[0] === tab ? "bg-light-surface-container-lowest text-light-primary shadow-sm" : "text-light-on-surface-variant") + "'>" + t[1] + " (" + n + ")</button>";
          }).join("");
          $$("[data-tab]", main).forEach(function (b) { b.addEventListener("click", function () { tab = b.getAttribute("data-tab"); draw(); }); });
          var f = opts.tabs.filter(function (t) { return t[0] === tab; })[0][2];
          $("#list", main).innerHTML = requestCards(rows.filter(f), opts.emptyText);
        } else $("#list", main).innerHTML = requestCards(rows, opts.emptyText);
      }
      draw();
    }).catch(function (e) { $("#list", main).innerHTML = empty(e.message, "error"); });
  }
  VIEWS.my = function () {
    listView("my", "คำขอของฉัน", "รายการคำขอที่คุณยื่นผ่านบัญชีนี้", "mine", {
      emptyText: "ยังไม่มีคำขอ",
      tabs: [["all", "ทั้งหมด", function () { return true; }], ["pending", "กำลังพิจารณา", function (r) { return r.status.indexOf("pending") === 0; }],
        ["ok", "อนุมัติแล้ว", function (r) { return r.status === "approved" || r.status === "done"; }], ["no", "ไม่อนุมัติ/ส่งคืน/ยกเลิก", function (r) { return r.status === "rejected" || r.status === "returned" || r.status === "cancelled"; }]]
    });
  };
  VIEWS.approvals = function () {
    if (role() === "office") {
      listView("approvals", "คำขอรอตรวจสอบ", "ตรวจสอบความถูกต้องของคำขอก่อนเสนอรองผู้อำนวยการกลุ่มบริหารทั่วไป เรียงตามวันที่ใช้งาน", "pending", { emptyText: "ไม่มีคำขอที่รอตรวจสอบ" });
      return;
    }
    var who = role() === "deputy" ? "รองผู้อำนวยการกลุ่มบริหารทั่วไป" : "ผู้อำนวยการ";
    listView("approvals", "คำขอรอพิจารณา", "คำขอที่รอความเห็นของ" + who + " เรียงตามวันที่ใช้งาน", "pending", { emptyText: "ไม่มีคำขอที่รอพิจารณา" });
  };
  VIEWS.tasks = function () {
    listView("tasks", "งานที่ได้รับมอบหมาย", "คำขอที่ผู้อำนวยการอนุมัติแล้วและมอบหมายให้คุณดำเนินการ", "tasks", {
      emptyText: "ไม่มีงานในหมวดนี้",
      tabs: [["todo", "รอดำเนินการ", function (r) { return r.status === "approved"; }], ["done", "ดำเนินการแล้ว", function (r) { return r.status === "done"; }]]
    });
  };
  VIEWS.all = function (r) {
    var n = new Date(), from = r.q.get("from") || iso(new Date(n.getFullYear(), n.getMonth(), 1)), to = r.q.get("to") || iso(new Date(n.getFullYear(), n.getMonth() + 1, 0)), st = r.q.get("status") || "";
    var main = shell("all", pageHead("คำขอทั้งหมด", "ค้นหาคำขอตามช่วงวันที่ใช้งานและสถานะ") +
      "<form id='flt' class='" + CARD + " p-4 grid grid-cols-2 md:grid-cols-4 gap-3 items-end'>" +
      field("ตั้งแต่วันที่", input("from", from, "type='date'")) + field("ถึงวันที่", input("to", to, "type='date'")) +
      field("สถานะ", select("status", [["", "ทุกสถานะ"]].concat(Object.keys(S.boot.statuses).map(function (k) { return [k, S.boot.statuses[k]]; })), st), "col-span-2 md:col-span-1") +
      "<button class='" + BTN1 + " col-span-2 md:col-span-1'>" + icon("search") + "ค้นหา</button></form><div id='list'></div>");
    $("#flt", main).addEventListener("submit", function (e) {
      e.preventDefault(); var d = formData(this);
      go("all?from=" + d.from + "&to=" + d.to + "&status=" + d.status);
    });
    $("#list", main).innerHTML = "<div class='py-10 text-center'>" + icon("progress_activity", "spin") + "</div>";
    api("requests?scope=all&from=" + from + "&to=" + to + (st ? "&status=" + st : "")).then(function (rows) {
      $("#list", main).innerHTML = "<p class='font-body text-body-md text-light-on-surface-variant mb-3'>พบ " + rows.length + " รายการ</p>" + requestCards(rows, "ไม่พบคำขอในช่วงที่เลือก");
    }).catch(function (e) { $("#list", main).innerHTML = empty(e.message, "error"); });
  };

  /* ---------- view: track (guest) ---------- */
  VIEWS.track = function () {
    var list = JSON.parse(localStorage.getItem("dsc_mine") || "[]");
    var main = shell("track", pageHead("ติดตามคำขอ", "เปิดลิงก์ติดตามที่ได้รับหลังส่งคำขอ หรือเลือกจากคำขอที่เคยยื่นจากเครื่องนี้") +
      "<form id='trk' class='" + CARD + " p-4 flex flex-col sm:flex-row gap-3 sm:items-end'>" + field("ลิงก์หรือรหัสติดตามคำขอ", input("code", "", "required placeholder='วางลิงก์ติดตามที่นี่'"), "flex-1") +
      "<button class='" + BTN1 + "'>" + icon("search") + "ตรวจสอบ</button></form>" +
      "<h2 class='font-headline text-headline-md'>คำขอที่เคยยื่นจากเครื่องนี้</h2><div id='list'></div>");
    $("#trk", main).addEventListener("submit", function (e) {
      e.preventDefault();
      var m = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(this.code.value);
      if (!m) { toast("รูปแบบลิงก์/รหัสติดตามไม่ถูกต้อง", "warn"); return; }
      go("request/" + m[1].toLowerCase());
    });
    if (!list.length) { $("#list", main).innerHTML = empty("ยังไม่มีคำขอที่บันทึกไว้ในเครื่องนี้"); return; }
    $("#list", main).innerHTML = "<div class='py-6 text-center'>" + icon("progress_activity", "spin") + "</div>";
    Promise.all(list.map(function (x) { return api("requests/" + x.id).catch(function () { return null; }); })).then(function (rows) {
      $("#list", main).innerHTML = requestCards(rows.filter(Boolean));
    });
  };

  /* ---------- view: request detail ---------- */
  VIEWS.request = function (r) {
    var main = shell(user() ? "" : "track", "<div class='py-16 text-center text-light-on-surface-variant'>" + icon("progress_activity", "spin") + " กำลังโหลด...</div>");
    api("requests/" + encodeURIComponent(r.arg)).then(function (req) { drawDetail(main, req); }).catch(function (e) { main.innerHTML = empty(e.message, "error"); });
  };
  function infoRow(label, value) {
    return "<div class='flex flex-col gap-0.5'><dt class='font-label text-label-sm text-light-on-surface-variant'>" + label + "</dt><dd class='font-body text-body-lg break-words'>" + value + "</dd></div>";
  }
  function signImg(url) { return url ? "<img src='" + esc(url) + "' alt='ลายเซ็น' class='h-14 max-w-[220px] object-contain bg-white rounded border border-light-outline-variant p-1'>" : ""; }
  function drawDetail(main, r) {
    var u = user(), rl = role();
    var types = r.types.map(function (t) { return t === "อื่นๆ" && r.otherDetail ? "อื่นๆ (" + r.otherDetail + ")" : t; });
    var h = "<div class='flex flex-wrap items-start justify-between gap-3'><div class='flex flex-col gap-1'>" +
      "<a href='javascript:history.back()' class='inline-flex items-center gap-1 font-label text-label-lg text-light-primary self-start'>" + icon("arrow_back", "!text-[18px]") + "ย้อนกลับ</a>" +
      "<h1 class='font-headline text-display-lg-mobile md:text-headline-lg'>" + esc(r.activity) + "</h1>" +
      "<div class='flex flex-wrap items-center gap-2'>" + badge(r.status) + "<span class='font-mono text-label-sm text-light-on-surface-variant'>เลขที่ " + esc(r.reqNo) + " • ยื่นเมื่อ " + thDateTime(r.createdAt) + "</span></div></div>" +
      "<div class='flex flex-wrap gap-2'>" + (isManager(rl) && r.status === "pending_office" ? "<a href='#/edit/" + r.id + "' class='" + BTN2 + "'>" + icon("edit") + "แก้ไขคำขอ</a>" : "") +
      "<button type='button' id='print' class='" + BTN2 + "'>" + icon("print") + "พิมพ์บันทึกข้อความ (PDF)</button></div></div>";
    h += "<div class='grid grid-cols-1 lg:grid-cols-3 gap-6 items-start'><div class='lg:col-span-2 flex flex-col gap-6'>";
    h += section("person", "ข้อมูลผู้ขอ", "<dl class='grid grid-cols-1 sm:grid-cols-2 gap-4'>" +
      infoRow("ชื่อ-นามสกุล", esc(r.requesterName)) + infoRow("ตำแหน่ง", esc(r.position)) + infoRow("กลุ่ม/งาน/กลุ่มสาระการเรียนรู้", esc(r.department)) +
      infoRow("เบอร์โทรศัพท์", esc(r.phone || "-")) + (r.email ? infoRow("อีเมล", esc(r.email)) : "") + "</dl>" + (r.requesterSign ? "<div class='flex items-center gap-3'><span class='font-label text-label-sm text-light-on-surface-variant'>ลายมือชื่อผู้ขอ</span>" + signImg(r.requesterSign) + "</div>" : ""));
    h += section("lunch_dining", "รายละเอียดการขอความอนุเคราะห์", "<dl class='grid grid-cols-1 sm:grid-cols-2 gap-4'>" +
      infoRow("ขอความอนุเคราะห์", esc(types.join(", "))) + infoRow("กิจกรรม", esc(r.activity)) +
      infoRow("วันที่ต้องการใช้", thDate(r.date)) + infoRow("เวลา", esc(r.timeStart) + " - " + esc(r.timeEnd) + " น.") +
      infoRow("สถานที่", esc(r.location)) + infoRow("จำนวน", "ครู " + r.teachers + " คน / นักเรียน " + r.students + " คน <strong>(รวม " + r.total + " คน)</strong>") +
      (r.note ? infoRow("หมายเหตุ", esc(r.note)) : "") + "</dl>");
    // การพิจารณา
    var dep = r.deputyResult ? "<div class='flex flex-col gap-2'><p class='font-body text-body-md'>" + (r.deputyResult === "approve" ? icon("check_circle", "text-success") + " เห็นควร <strong>อนุเคราะห์</strong>" : icon("cancel", "text-light-error") + " <strong>ไม่อนุเคราะห์</strong> เนื่องจาก " + esc(r.deputyNote)) + "</p>" +
      (r.assignees.length ? "<p class='font-body text-body-md'>มอบหมายให้: <strong>" + esc(r.assignees.map(function (a) { return a.name; }).join(", ")) + "</strong> ดำเนินการ</p>" : "") +
      "<div class='flex flex-wrap items-center gap-3'>" + signImg(r.deputySign) + "<span class='font-body text-label-sm text-light-on-surface-variant'>" + esc(r.deputyName) + "<br>" + thDateTime(r.deputyAt) + "</span></div></div>"
      : "<p class='font-body text-body-md text-light-on-surface-variant'>" + (r.status === "pending_deputy" ? "รอการพิจารณา" : "-") + "</p>";
    var dir = r.directorResult ? "<div class='flex flex-col gap-2'><p class='font-body text-body-md'>" + (r.directorResult === "approve" ? icon("check_circle", "text-success") + " <strong>อนุมัติ</strong>" : icon("cancel", "text-light-error") + " <strong>ไม่อนุมัติ</strong> เนื่องจาก " + esc(r.directorNote)) + "</p>" +
      "<div class='flex flex-wrap items-center gap-3'>" + signImg(r.directorSign) + "<span class='font-body text-label-sm text-light-on-surface-variant'>" + esc(r.directorName) + "<br>" + thDateTime(r.directorAt) + "</span></div></div>"
      : "<p class='font-body text-body-md text-light-on-surface-variant'>" + (r.status === "pending_director" ? "รอการพิจารณา" : "-") + "</p>";
    var offs = r.history.filter(function (x) { return x.step === "office"; });
    var off = offs.length ? offs[offs.length - 1] : null;
    var offHtml = off ? "<p class='font-body text-body-md'>" + (off.result === "forward" ? icon("fact_check", "text-success") + " ตรวจสอบแล้ว <strong>เสนอรองผู้อำนวยการ</strong>" : icon("undo", "text-light-error") + " <strong>ส่งคืนผู้ขอ</strong>") +
      (off.note ? " • " + esc(off.note) : "") + "</p><p class='font-body text-label-sm text-light-on-surface-variant'>" + esc(off.by) + " • " + thDateTime(off.at) + "</p>"
      : "<p class='font-body text-body-md text-light-on-surface-variant'>" + (r.status === "pending_office" ? "รอการตรวจสอบ" : "-") + "</p>";
    var showOff = off || r.status === "pending_office";
    h += section("verified_user", "ผลการพิจารณา",
      (showOff ? "<div class='flex flex-col gap-1 pb-4 border-b border-light-outline-variant'><h3 class='font-label text-label-lg text-light-secondary'>การตรวจสอบของเจ้าหน้าที่สำนักงาน</h3>" + offHtml + "</div>" : "") +
      "<div class='flex flex-col gap-1'><h3 class='font-label text-label-lg text-light-secondary'>ความเห็นรองผู้อำนวยการกลุ่มบริหารทั่วไป</h3>" + dep + "</div>" +
      "<div class='flex flex-col gap-1 pt-4 border-t border-light-outline-variant'><h3 class='font-label text-label-lg text-light-secondary'>ความเห็นผู้อำนวยการโรงเรียน</h3>" + dir + "</div>" +
      (r.doneAt ? "<div class='flex flex-col gap-1 pt-4 border-t border-light-outline-variant'><h3 class='font-label text-label-lg text-success'>การดำเนินการ</h3><p class='font-body text-body-md'>" + icon("check_circle", "text-success") + " ดำเนินการเรียบร้อยโดย " + esc(r.doneBy) + " เมื่อ " + thDateTime(r.doneAt) + (r.doneNote ? "<br>หมายเหตุ: " + esc(r.doneNote) : "") + "</p></div>" : ""));
    h += "<div id='action'></div></div>";
    // timeline
    h += "<aside class='" + CARD + " p-5 flex flex-col gap-4 lg:sticky lg:top-6'><h2 class='font-headline text-title-md flex items-center gap-2'>" + icon("history", "text-light-primary") + "ประวัติการดำเนินการ</h2><ol class='flex flex-col gap-4 border-l-2 border-light-outline-variant ml-2'>" +
      r.history.map(function (x) {
        return "<li class='pl-4 relative'><span class='absolute -left-[7px] top-1.5 w-3 h-3 rounded-full bg-light-primary'></span><p class='font-label text-label-lg'>" + esc(x.action) + "</p>" +
          "<p class='font-body text-label-sm text-light-on-surface-variant'>" + esc(x.by) + "<br>" + thDateTime(x.at) + "</p>" + (x.note ? "<p class='font-body text-body-md mt-1'>" + esc(x.note) + "</p>" : "") + "</li>";
      }).join("") + "</ol></aside></div>";
    main.innerHTML = h;
    $("#print", main).addEventListener("click", function () { window.printMemo(r, cfg(), S.boot.staff); });
    var act = $("#action", main);
    if (isManager(rl) && r.status === "pending_office") officePanel(act, r);
    else if (rl === "deputy" && r.status === "pending_deputy") deputyPanel(act, r);
    else if (rl === "director" && r.status === "pending_director") directorPanel(act, r);
    else if (r.status === "approved" && (isManager(rl) || (rl === "staff" && r.assignees.some(function (a) { return a.id === u.id; })))) donePanel(act, r);
    var canCancel = u && ((isManager(rl) && r.status !== "done" && r.status !== "cancelled") || (r.requesterId === u.id && (r.status === "pending_office" || r.status === "pending_deputy")));
    if (canCancel || isManager(rl)) {
      act.insertAdjacentHTML("beforeend", "<div class='flex flex-wrap justify-end gap-2 mt-6'>" +
        (canCancel ? "<button type='button' id='cancel-req' class='" + BTN2 + "'>" + icon("block", "text-light-error") + "ยกเลิกคำขอ</button>" : "") +
        (isManager(rl) ? "<button type='button' id='del-req' class='" + BTN_DANGER + "'>" + icon("delete") + "ลบคำขอ</button>" : "") + "</div>");
      if ($("#cancel-req", act)) $("#cancel-req", act).addEventListener("click", function () {
        confirmBox("ยกเลิกคำขอ", "ต้องการยกเลิกคำขอ \"" + r.activity + "\" ใช่หรือไม่?", "ยกเลิกคำขอ", true).then(function (ok) {
          if (ok) run(api("requests/" + r.id + "/cancel", { method: "POST", body: {} }), "ยกเลิกคำขอแล้ว").then(function (x) { drawDetail(main, x); }).catch(function () {});
        });
      });
      if ($("#del-req", act)) $("#del-req", act).addEventListener("click", function () {
        confirmBox("ลบคำขอถาวร", "ลบคำขอเลขที่ " + r.reqNo + " ออกจากระบบถาวร ไม่สามารถกู้คืนได้", "ลบถาวร", true).then(function (ok) {
          if (ok) run(api("requests/" + r.id, { method: "DELETE" }), "ลบคำขอแล้ว").then(function () { go("all"); }).catch(function () {});
        });
      });
    }
  }
  function decisionPanel(act, title, options, extra) {
    act.innerHTML = "<article class='rounded-md bg-light-surface-container-low border-2 border-light-secondary p-5 sm:p-8 flex flex-col gap-5'>" +
      "<header class='flex items-center gap-2 pb-2 border-b border-light-outline-variant'>" + icon("edit_note", "!text-[24px] text-light-secondary") + "<h2 class='font-headline text-headline-md'>" + title + "</h2></header>" +
      "<form id='decide' class='flex flex-col gap-4'><div class='flex flex-wrap gap-3'>" + options.map(function (o) {
        return "<label class='inline-flex items-center gap-2 px-4 py-3 rounded border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer has-[:checked]:border-light-secondary has-[:checked]:ring-1 has-[:checked]:ring-light-secondary'>" +
          "<input type='radio' name='result' value='" + o[0] + "' class='w-5 h-5 border-light-outline " + o[2] + "'><span class='font-label text-label-lg'>" + o[1] + "</span></label>";
      }).join("") + "</div>" +
      "<div id='note-wrap' class='hidden'>" + field("เหตุผล" + REQ, input("note", "", "placeholder='ระบุเหตุผล'")) + "</div>" + (extra || "") +
      "<div class='flex flex-col gap-1'><span class='font-label text-label-lg'>ลงลายมือชื่อ" + REQ + "</span>" + signPadHtml("dec-sign") + "</div>" +
      "<div class='flex justify-end'><button class='" + BTN3 + " min-h-[48px] px-8'>" + icon("send") + "บันทึกผลการพิจารณา</button></div></form></article>";
    var form = $("#decide", act);
    $$("input[name=result]", form).forEach(function (x) { x.addEventListener("change", function () { $("#note-wrap", form).classList.toggle("hidden", form.result.value !== "reject"); var ex = $("#assign-wrap", form); if (ex) ex.classList.toggle("hidden", form.result.value !== "approve"); }); });
    return { form: form, pad: signPad($("#dec-sign", act), user().signatureUrl) };
  }
  function submitDecision(p, path, extraCheck) {
    p.form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = formData(p.form);
      if (!d.result) { toast("กรุณาเลือกผลการพิจารณา", "warn"); return; }
      if (d.result === "reject" && !d.note) { toast("กรุณาระบุเหตุผล", "warn"); return; }
      if (extraCheck && !extraCheck(d)) return;
      if (p.pad.isEmpty()) { toast("กรุณาลงลายมือชื่อ", "warn"); return; }
      d.sign = p.pad.value();
      confirmBox("ยืนยันผลการพิจารณา", "เมื่อบันทึกแล้วจะไม่สามารถแก้ไขได้", "บันทึก").then(function (ok) {
        if (!ok) return;
        run(api(path, { method: "POST", body: d }), "บันทึกผลการพิจารณาเรียบร้อย").then(function (x) {
          return refreshBoot().then(function () { var main = shell(user() ? "" : "track", ""); drawDetail(main, x); });
        }).catch(function () {});
      });
    });
  }
  function officePanel(act, r) {
    act.innerHTML = "<article class='rounded-md bg-light-surface-container-low border-2 border-light-secondary p-5 sm:p-8 flex flex-col gap-5'>" +
      "<header class='flex items-center gap-2 pb-2 border-b border-light-outline-variant'>" + icon("fact_check", "!text-[24px] text-light-secondary") + "<h2 class='font-headline text-headline-md'>ตรวจสอบคำขอ (เจ้าหน้าที่สำนักงาน)</h2></header>" +
      "<p class='font-body text-body-md text-light-on-surface-variant'>ตรวจสอบชื่อผู้ขอ กิจกรรม วันเวลา สถานที่ และจำนวนคนให้ถูกต้อง ก่อนเสนอรองผู้อำนวยการกลุ่มบริหารทั่วไป หากข้อมูลผิดเล็กน้อยหรือผู้ขอแจ้งเปลี่ยนแปลง กด <b>แก้ไขคำขอ</b> ได้เลย หรือส่งคืนผู้ขอพร้อมเหตุผล</p>" +
      "<a href='#/edit/" + r.id + "' class='" + BTN2 + " self-start'>" + icon("edit") + "แก้ไขคำขอก่อนเสนอ</a>" +
      "<form id='decide' class='flex flex-col gap-4'><div class='flex flex-wrap gap-3'>" + [["forward", "ตรวจสอบแล้ว เสนอรองผู้อำนวยการ", "text-success"], ["return", "ส่งคืนผู้ขอ (ข้อมูลไม่ถูกต้อง)", "text-light-error"]].map(function (o) {
        return "<label class='inline-flex items-center gap-2 px-4 py-3 rounded border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer has-[:checked]:border-light-secondary has-[:checked]:ring-1 has-[:checked]:ring-light-secondary'>" +
          "<input type='radio' name='result' value='" + o[0] + "' class='w-5 h-5 border-light-outline " + o[2] + "'><span class='font-label text-label-lg'>" + o[1] + "</span></label>";
      }).join("") + "</div>" +
      field("<span id='note-label'>หมายเหตุถึงรองผู้อำนวยการ (ถ้ามี)</span>", input("note", "", "placeholder='เช่น ตรวจสอบงบประมาณแล้ว'")) +
      "<div class='flex justify-end'><button class='" + BTN3 + " min-h-[48px] px-8'>" + icon("send") + "บันทึกผลการตรวจสอบ</button></div></form></article>";
    var form = $("#decide", act);
    $$("input[name=result]", form).forEach(function (x) {
      x.addEventListener("change", function () {
        var back = form.result.value === "return";
        $("#note-label", form).innerHTML = back ? "เหตุผลที่ส่งคืน" + REQ : "หมายเหตุถึงรองผู้อำนวยการ (ถ้ามี)";
        form.note.placeholder = back ? "เช่น จำนวนคนไม่ตรงกับโครงการ กรุณายื่นใหม่" : "เช่น ตรวจสอบงบประมาณแล้ว";
      });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = formData(form);
      if (!d.result) { toast("กรุณาเลือกผลการตรวจสอบ", "warn"); return; }
      if (d.result === "return" && !d.note) { toast("กรุณาระบุเหตุผลที่ส่งคืน", "warn"); return; }
      confirmBox("ยืนยันผลการตรวจสอบ", d.result === "forward" ? "เสนอคำขอนี้ถึงรองผู้อำนวยการกลุ่มบริหารทั่วไป" : "ส่งคืนคำขอนี้ให้ผู้ขอ (ผู้ขอต้องยื่นคำขอใหม่)", "บันทึก").then(function (ok) {
        if (!ok) return;
        run(api("requests/" + r.id + "/office", { method: "POST", body: d }), "บันทึกผลการตรวจสอบเรียบร้อย").then(function (x) {
          return refreshBoot().then(function () { var main = shell("", ""); drawDetail(main, x); });
        }).catch(function () {});
      });
    });
  }
  function deputyPanel(act, r) {
    var staff = S.boot.staff || [];
    var extra = "<div id='assign-wrap' class='hidden flex flex-col gap-2'><span class='font-label text-label-lg'>มอบหมายให้ดำเนินการ" + REQ + "</span>" +
      (staff.length ? "<div class='flex flex-wrap gap-2'>" + staff.map(function (s) {
        return "<label class='inline-flex items-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer has-[:checked]:border-light-secondary'>" +
          "<input type='checkbox' name='assignees' value='" + esc(s.id) + "' class='w-5 h-5 rounded-sm border-light-outline text-light-secondary'><span class='font-body text-body-md'>" + esc(s.name) + "</span></label>";
      }).join("") + "</div>" : "<p class='font-body text-body-md text-light-error'>ยังไม่มีบัญชี \"เจ้าหน้าที่ผู้ดำเนินการ\" ในระบบ กรุณาแจ้งผู้ดูแลระบบให้เพิ่มก่อน</p>") + "</div>";
    var p = decisionPanel(act, "ความเห็นรองผู้อำนวยการกลุ่มบริหารทั่วไป", [["approve", "เห็นควรอนุเคราะห์", "text-success"], ["reject", "ไม่อนุเคราะห์", "text-light-error"]], extra);
    submitDecision(p, "requests/" + r.id + "/deputy", function (d) {
      if (d.result === "approve" && !(d.assignees || []).length) { toast("กรุณาเลือกผู้ดำเนินการอย่างน้อย 1 คน", "warn"); return false; }
      return true;
    });
  }
  function directorPanel(act, r) {
    var p = decisionPanel(act, "ความเห็นผู้อำนวยการโรงเรียน", [["approve", "อนุมัติ", "text-success"], ["reject", "ไม่อนุมัติ", "text-light-error"]]);
    submitDecision(p, "requests/" + r.id + "/director");
  }
  function donePanel(act, r) {
    act.innerHTML = "<article class='rounded-md bg-success-container/40 border-2 border-success p-5 sm:p-8 flex flex-col gap-4'>" +
      "<header class='flex items-center gap-2'>" + icon("room_service", "!text-[24px] text-success") + "<h2 class='font-headline text-headline-md'>บันทึกการดำเนินการ</h2></header>" +
      "<form id='done' class='flex flex-col gap-4'>" + field("หมายเหตุ (ถ้ามี)", input("note", "", "placeholder='เช่น จัดเตรียมอาหารว่าง 45 ชุดเรียบร้อย'")) +
      "<div class='flex justify-end'><button class='" + BTN_OK + " min-h-[48px] px-8'>" + icon("check_circle") + "ดำเนินการเรียบร้อยแล้ว</button></div></form></article>";
    $("#done", act).addEventListener("submit", function (e) {
      e.preventDefault();
      var d = formData(this);
      confirmBox("ยืนยัน", "บันทึกว่าดำเนินการคำขอนี้เรียบร้อยแล้ว?", "ยืนยัน").then(function (ok) {
        if (!ok) return;
        run(api("requests/" + r.id + "/done", { method: "POST", body: d }), "บันทึกเรียบร้อย").then(function (x) {
          return refreshBoot().then(function () { drawDetail(shell("", ""), x); });
        }).catch(function () {});
      });
    });
  }

  /* ---------- view: report ---------- */
  VIEWS.report = function (r) {
    var n = new Date(), from = r.q.get("from") || iso(new Date(n.getFullYear(), n.getMonth(), 1)), to = r.q.get("to") || iso(new Date(n.getFullYear(), n.getMonth() + 1, 0));
    var main = shell("report", pageHead("รายงานสรุป", "สรุปการขอความอนุเคราะห์อาหารว่างและอาหารกลางวันตามช่วงวันที่ใช้งาน") +
      "<form id='flt' class='" + CARD + " p-4 grid grid-cols-2 md:grid-cols-4 gap-3 items-end'>" + field("ตั้งแต่วันที่", input("from", from, "type='date'")) + field("ถึงวันที่", input("to", to, "type='date'")) +
      "<button class='" + BTN1 + "'>" + icon("search") + "แสดงรายงาน</button><button type='button' id='print-rp' class='" + BTN2 + "'>" + icon("print") + "พิมพ์รายงาน</button></form><div id='rp'></div>");
    var rows = [];
    $("#flt", main).addEventListener("submit", function (e) { e.preventDefault(); var d = formData(this); go("report?from=" + d.from + "&to=" + d.to); });
    $("#print-rp", main).addEventListener("click", function () { window.printReport(rows, from, to, cfg(), S.boot.statuses); });
    $("#rp", main).innerHTML = "<div class='py-10 text-center'>" + icon("progress_activity", "spin") + "</div>";
    api("requests?scope=all&from=" + from + "&to=" + to).then(function (res) {
      rows = res;
      var ok = rows.filter(function (x) { return x.status === "approved" || x.status === "done"; });
      var sum = function (a, k) { return a.reduce(function (s, x) { return s + (+x[k] || 0); }, 0); };
      var kpis = [["คำขอทั้งหมด", rows.length, "event_note", "text-light-on-surface"], ["อนุมัติ/ดำเนินการแล้ว", ok.length, "check_circle", "text-success"],
        ["รอพิจารณา", rows.filter(function (x) { return x.status.indexOf("pending") === 0; }).length, "pending_actions", "text-warning"],
        ["จำนวนผู้รับบริการ (คน)", sum(ok, "total"), "groups", "text-light-secondary"]];
      var byType = {}, byDep = {};
      ok.forEach(function (x) {
        x.types.forEach(function (t) { byType[t] = (byType[t] || 0) + 1; });
        var d = byDep[x.department] = byDep[x.department] || { n: 0, p: 0 }; d.n++; d.p += x.total;
      });
      var maxT = Math.max.apply(null, [1].concat(Object.keys(byType).map(function (k) { return byType[k]; })));
      var h = "<div class='grid grid-cols-2 md:grid-cols-4 gap-3'>" + kpis.map(function (k) {
        return "<article class='" + CARD + " p-4 flex flex-col gap-1'><span class='font-label text-label-sm text-light-on-surface-variant'>" + k[0] + "</span><span class='font-headline text-display-lg-mobile tabular-nums " + k[3] + "'>" + k[1] + "</span></article>";
      }).join("") + "</div>";
      h += "<div class='grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6'>" + section("restaurant", "แยกตามประเภท (คำขอที่อนุมัติ)", Object.keys(byType).length ? "<div class='flex flex-col gap-3'>" + S.boot.types.filter(function (t) { return byType[t]; }).map(function (t) {
        return "<div class='flex flex-col gap-1'><div class='flex justify-between font-body text-body-md'><span>" + esc(t) + "</span><span class='font-mono tabular-nums'>" + byType[t] + "</span></div>" +
          "<div class='h-2.5 rounded-full bg-light-surface-container'><div class='h-2.5 rounded-full bg-light-primary' style='width:" + (byType[t] / maxT * 100) + "%'></div></div></div>";
      }).join("") + "</div>" : "<p class='text-light-on-surface-variant'>ไม่มีข้อมูล</p>") +
        section("groups", "แยกตามกลุ่ม/งาน (คำขอที่อนุมัติ)", "<div class='overflow-x-auto'><table class='w-full font-body text-body-md'><thead><tr class='text-left text-light-on-surface-variant border-b border-light-outline-variant'><th class='py-2'>กลุ่ม/งาน</th><th class='py-2 text-right'>ครั้ง</th><th class='py-2 text-right'>คน</th></tr></thead><tbody>" +
          Object.keys(byDep).sort(function (a, b) { return byDep[b].n - byDep[a].n; }).map(function (k) {
            return "<tr class='border-b border-light-outline-variant/60'><td class='py-2'>" + esc(k) + "</td><td class='py-2 text-right font-mono'>" + byDep[k].n + "</td><td class='py-2 text-right font-mono'>" + byDep[k].p + "</td></tr>";
          }).join("") + "</tbody></table></div>") + "</div>";
      h += "<h2 class='font-headline text-headline-md mt-6 mb-3'>รายการคำขอ (" + rows.length + ")</h2>" + requestCards(rows, "ไม่พบคำขอในช่วงที่เลือก");
      $("#rp", main).innerHTML = h;
    }).catch(function (e) { $("#rp", main).innerHTML = empty(e.message, "error"); });
  };

  /* ---------- view: users (admin) ---------- */
  VIEWS.users = function () {
    var main = shell("users", pageHead("จัดการผู้ใช้", "เพิ่ม/แก้ไขบัญชีผู้ใช้และกำหนดบทบาท", "<button type='button' id='add-user' class='" + BTN1 + "'>" + icon("person_add") + "เพิ่มผู้ใช้</button>") +
      "<div class='" + CARD + " p-4 font-body text-body-md text-light-on-surface-variant flex flex-col gap-1'>" +
      "<p><strong>บทบาท:</strong> ครู/บุคลากร = ยื่นคำขอและดูคำขอของตนเอง • เจ้าหน้าที่สำนักงาน = ตรวจสอบคำขอก่อนเสนอรอง ผอ. และมีสิทธิ์เท่าผู้ดูแลระบบ ยกเว้นตั้งค่าระบบ • เจ้าหน้าที่ผู้ดำเนินการ = รับมอบหมายจัดเตรียมอาหาร • รองผู้อำนวยการ / ผู้อำนวยการ = พิจารณาและลงนาม • ผู้ดูแลระบบ = จัดการผู้ใช้และตั้งค่า</p></div>" +
      "<div id='users'></div>");
    var users = [];
    function draw() {
      var groups = ["director", "deputy", "office", "staff", "user", "admin"];
      $("#users", main).innerHTML = groups.map(function (g) {
        var list = users.filter(function (x) { return x.role === g; });
        if (!list.length) return "";
        return "<h2 class='font-headline text-title-md mt-4 mb-2'>" + esc(S.boot.roles[g]) + " (" + list.length + ")</h2><div class='grid grid-cols-1 md:grid-cols-2 gap-3'>" + list.map(function (x) {
          return "<div class='" + CARD + " p-4 flex items-center gap-3" + (x.active ? "" : " opacity-60") + "'><div class='w-10 h-10 rounded-full bg-light-surface-container text-light-primary flex items-center justify-center shrink-0'>" + icon("person") + "</div>" +
            "<div class='flex-1 min-w-0'><p class='font-label text-label-lg truncate'>" + esc(x.fullName) + (x.active ? "" : " <span class='text-light-error'>(ระงับ)</span>") + "</p>" +
            "<p class='font-body text-label-sm text-light-on-surface-variant truncate'>" + esc(x.username) + " • " + esc(x.position || "-") + "</p>" +
            "<p class='font-body text-label-sm " + (x.signatureUrl ? "text-success" : "text-light-on-surface-variant") + "'>" + (x.signatureUrl ? "มีลายเซ็นแล้ว" : "ยังไม่มีลายเซ็น") + "</p></div>" +
            // เจ้าหน้าที่สำนักงานแก้ไข/ลบบัญชีผู้ดูแลระบบไม่ได้
            (x.role === "admin" && role() !== "admin" ? "" : "<button type='button' data-edit='" + x.id + "' class='w-10 h-10 inline-flex items-center justify-center rounded hover:bg-light-surface-container-high' aria-label='แก้ไข'>" + icon("edit", "text-light-secondary") + "</button>") +
            (x.id === user().id || (x.role === "admin" && role() !== "admin") ? "" : "<button type='button' data-del='" + x.id + "' class='w-10 h-10 inline-flex items-center justify-center rounded hover:bg-light-error-container' aria-label='ลบ'>" + icon("delete", "text-light-error") + "</button>") + "</div>";
        }).join("") + "</div>";
      }).join("");
      $$("[data-edit]", main).forEach(function (b) { b.addEventListener("click", function () { edit(users.filter(function (x) { return x.id === b.getAttribute("data-edit"); })[0]); }); });
      $$("[data-del]", main).forEach(function (b) {
        b.addEventListener("click", function () {
          var x = users.filter(function (y) { return y.id === b.getAttribute("data-del"); })[0];
          confirmBox("ลบผู้ใช้", "ลบบัญชี " + x.fullName + " (" + x.username + ")?\nคำขอเดิมของผู้ใช้นี้ยังอยู่ในระบบ", "ลบ", true).then(function (ok) {
            if (ok) run(api("users/" + x.id, { method: "DELETE" }), "ลบผู้ใช้แล้ว").then(function (l) { users = l; draw(); refreshBoot(); }).catch(function () {});
          });
        });
      });
    }
    function edit(x) {
      x = x || { role: "user", active: true };
      var roles = Object.keys(S.boot.roles).filter(function (k) { return k !== "admin" || role() === "admin"; }).map(function (k) { return [k, S.boot.roles[k]]; });
      var m = modal(x.id ? "แก้ไขผู้ใช้" : "เพิ่มผู้ใช้", "<form class='grid grid-cols-1 sm:grid-cols-6 gap-4'>" +
        field("คำนำหน้า", input("prefix", x.prefix, "placeholder='นาง'"), "sm:col-span-2") + field("ชื่อ" + REQ, input("firstName", x.firstName, "required"), "sm:col-span-4") +
        field("นามสกุล", input("lastName", x.lastName), "sm:col-span-6") + field("ตำแหน่ง", input("position", x.position), "sm:col-span-3") + field("เบอร์โทร", input("phone", x.phone), "sm:col-span-3") +
        field("อีเมล", input("email", x.email, "type='email' inputmode='email' autocapitalize='none' placeholder='name@example.com'"), "sm:col-span-6") +
        field("กลุ่ม/งาน", select("department", [["", "-"]].concat(S.boot.departments), x.department), "sm:col-span-6") +
        field("บทบาท" + REQ, select("role", roles, x.role), "sm:col-span-3") + field("สถานะ", select("active", [["1", "ใช้งาน"], ["0", "ระงับการใช้งาน"]], x.active ? "1" : "0"), "sm:col-span-3") +
        field("ชื่อผู้ใช้ (ภาษาอังกฤษ)" + REQ, input("username", x.username, "required autocapitalize='none'"), "sm:col-span-3") +
        field(x.id ? "รหัสผ่านใหม่ (เว้นว่างถ้าไม่เปลี่ยน)" : "รหัสผ่าน" + REQ, input("password", "", "type='password' autocomplete='new-password'" + (x.id ? "" : " required")), "sm:col-span-3") +
        "<div class='sm:col-span-6 flex justify-end gap-2 pt-2'><button type='button' data-close class='" + BTN2 + "'>ยกเลิก</button><button class='" + BTN1 + "'>" + icon("save") + "บันทึก</button></div></form>", { wide: true });
      $("form", m).addEventListener("submit", function (e) {
        e.preventDefault();
        var d = formData(this); d.id = x.id || ""; d.active = d.active === "1";
        run(api("users", { method: "POST", body: d }), "บันทึกผู้ใช้เรียบร้อย").then(function (l) { users = l; m.close(); draw(); refreshBoot(); }).catch(function () {});
      });
    }
    $("#add-user", main).addEventListener("click", function () { edit(null); });
    api("users").then(function (l) { users = l; draw(); }).catch(function (e) { $("#users", main).innerHTML = empty(e.message, "error"); });
  };

  /* ---------- view: settings (admin) ---------- */
  VIEWS.settings = function () {
    var main = shell("settings", pageHead("ตั้งค่าระบบ", "ข้อมูลโรงเรียน ผู้ลงนาม เลขที่บันทึกข้อความ และการแจ้งเตือน Telegram") + "<div id='st'><div class='py-10 text-center'>" + icon("progress_activity", "spin") + "</div></div>");
    api("settings").then(function (s) {
      var garuda = null;
      $("#st", main).innerHTML = "<form id='st-form' class='flex flex-col gap-6'>" +
        section("school", "ข้อมูลโรงเรียนและบันทึกข้อความ", "<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>" +
          field("ชื่อระบบ", input("systemName", s.systemName)) + field("ชื่อโรงเรียน", input("schoolName", s.schoolName)) +
          field("ส่วนราชการ (บรรทัดแรกของบันทึกข้อความ)", input("orgUnit", s.orgUnit), "md:col-span-2") + field("เรื่อง", input("subject", s.subject), "md:col-span-2") +
          field("คำนำหน้าเลขที่บันทึกข้อความ (เช่น ศธ 04xxx/)", input("reqNoPrefix", s.reqNoPrefix, "placeholder='เว้นว่างได้'")) +
          field("ลิงก์เว็บไซต์ (ใช้ในข้อความ Telegram)", input("siteUrl", s.siteUrl, "placeholder='https://ds-catering.pages.dev'")) +
          field("อายุการเข้าสู่ระบบ (ชั่วโมง)", input("sessionHours", s.sessionHours, "type='number' min='1' max='720'")) +
          "<div class='flex flex-col gap-2'><span class='font-label text-label-lg'>ตราครุฑ</span><div class='flex items-center gap-3'><img id='garuda-img' src='" + esc(s.garudaUrl) + "' class='h-16 w-16 object-contain bg-white border border-light-outline-variant rounded p-1' alt=''>" +
          "<label class='" + BTN2 + " cursor-pointer'>" + icon("upload") + "เปลี่ยนรูป<input type='file' id='garuda-file' accept='image/png,image/jpeg' class='hidden'></label></div></div></div>") +
        section("draw", "ผู้ลงนาม (แสดงในบันทึกข้อความเมื่อยังไม่ได้ลงนาม)", "<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>" +
          field("ชื่อรองผู้อำนวยการ", input("deputyName", s.deputyName)) + field("ตำแหน่งรองผู้อำนวยการ", input("deputyTitle", s.deputyTitle)) +
          field("ชื่อผู้อำนวยการ", input("directorName", s.directorName)) + field("ตำแหน่งผู้อำนวยการ", input("directorTitle", s.directorTitle)) + "</div>" +
          "<p class='font-body text-body-md text-light-on-surface-variant'>เจ้าหน้าที่ผู้ดำเนินการ (ที่ให้รอง ผอ. เลือกมอบหมาย) มาจากบัญชีผู้ใช้บทบาท \"เจ้าหน้าที่ผู้ดำเนินการ\" ในเมนูจัดการผู้ใช้</p>") +
        "<div class='grid grid-cols-1 lg:grid-cols-2 gap-6'>" +
        section("list", "กลุ่ม / งาน / กลุ่มสาระการเรียนรู้", field("หนึ่งบรรทัดต่อหนึ่งรายการ", "<textarea name='departments' rows='10' class='" + INPUT + "'>" + esc(s.departments.join("\n")) + "</textarea>")) +
        section("location_on", "สถานที่ (ตัวเลือกในแบบฟอร์มคำขอ)", field("หนึ่งบรรทัดต่อหนึ่งรายการ", "<textarea name='locations' rows='10' class='" + INPUT + "' placeholder='เช่น ห้องประชุมพระยอด&#10;หอประชุมโรงเรียน'>" + esc((s.locations || []).join("\n")) + "</textarea>") +
          "<p class='font-body text-label-sm text-light-on-surface-variant'>ผู้ขอเลือกจากรายการนี้ได้ หากไม่มีสถานที่ที่ต้องการ ให้เลือก \"อื่นๆ (ระบุเอง)\" แล้วพิมพ์เอง</p>") + "</div>" +
        section("send", "แจ้งเตือน Telegram", "<label class='inline-flex items-center gap-2 font-label text-label-lg'><input type='checkbox' name='tg' " + (s.telegramEnabled === "true" ? "checked" : "") + " class='w-5 h-5 rounded-sm border-light-outline text-light-primary'>เปิดใช้งานการแจ้งเตือน</label>" +
          field("Bot Token", input("telegramToken", s.telegramToken, "autocomplete='off' placeholder='123456:ABC...'")) +
          "<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>" +
          "<div class='flex flex-col gap-2 rounded border border-light-outline-variant p-4'>" +
          field("กลุ่มหลัก: Chat ID (หลายกลุ่มคั่นด้วย ,)", input("telegramChatId", s.telegramChatId, "placeholder='-100xxxxxxxxxx'")) +
          "<p class='font-body text-label-sm text-light-on-surface-variant'>แจ้งทันทีเมื่อผู้ใช้ยื่นคำขอใหม่ และแจ้งทุกขั้นตอนต่อจากนั้น ได้แก่ เจ้าหน้าที่ตรวจสอบ รอง ผอ./ผอ. พิจารณา ดำเนินการเรียบร้อย และยกเลิก</p>" +
          "<div><button type='button' id='tg-test' class='" + BTN2 + "'>" + icon("send") + "ทดสอบกลุ่มหลัก</button></div></div>" +
          "<div class='flex flex-col gap-2 rounded border border-light-outline-variant p-4'>" +
          field("กลุ่มย่อยครูผู้ดำเนินการ: Chat ID", input("telegramStaffChatId", s.telegramStaffChatId, "placeholder='-100xxxxxxxxxx (เว้นว่าง = ไม่แจ้ง)'")) +
          "<p class='font-body text-label-sm text-light-on-surface-variant'>แจ้งเมื่อรองผู้อำนวยการมอบหมายครูดำเนินการ (พร้อมรายชื่อครู) เมื่อผู้อำนวยการอนุมัติ/ไม่อนุมัติ และเมื่อคำขอที่มอบหมายแล้วถูกยกเลิก</p>" +
          "<div><button type='button' id='tg-test-staff' class='" + BTN2 + "'>" + icon("send") + "ทดสอบกลุ่มครู</button></div></div></div>" +
          (s.telegramLastError ? "<p class='rounded border border-light-error bg-light-error-container text-light-on-error-container p-3 font-body text-body-md'>" + icon("error") + " ส่งแจ้งเตือนไม่สำเร็จครั้งล่าสุด: " + esc(s.telegramLastError) + "<br><span class='text-label-sm'>ตรวจสอบว่าเพิ่มบอทเข้ากลุ่มแล้ว และ Chat ID ถูกต้อง จากนั้นกดทดสอบ (ข้อความนี้จะหายเมื่อทดสอบสำเร็จ)</span></p>" : "") +
          "<p class='font-body text-label-sm text-light-on-surface-variant'>วิธีหา Chat ID: เพิ่มบอทเข้ากลุ่ม ส่งข้อความในกลุ่ม แล้วเปิด https://api.telegram.org/bot&lt;Token&gt;/getUpdates ดูค่า chat.id (กลุ่มมักขึ้นต้นด้วย -) • ที่เก็บไฟล์ลายเซ็นปัจจุบัน: " + esc(s.storage) + "</p>") +
        section("mail", "แจ้งเตือนทางอีเมลถึงผู้ขอ", "<label class='inline-flex items-center gap-2 font-label text-label-lg'><input type='checkbox' name='em' " + (s.emailEnabled === "true" ? "checked" : "") + " class='w-5 h-5 rounded-sm border-light-outline text-light-primary'>เปิดใช้งาน: ส่งอีเมลถึงผู้ขอเมื่อผู้อำนวยการอนุมัติคำขอ</label>" +
          "<p class='font-body text-body-md text-light-on-surface-variant'>เมื่อเปิดใช้งาน แบบฟอร์มคำขอจะมีช่อง \"อีเมลสำหรับรับแจ้งผล\" (ผู้ที่ล็อกอินจะใช้อีเมลในข้อมูลส่วนตัวอัตโนมัติ) ระบบส่งอีเมลผ่าน Google Apps Script ด้วย Gmail ของโรงเรียน ไม่มีค่าใช้จ่าย (ประมาณ 100 ฉบับ/วัน)</p>" +
          "<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>" +
          field("ลิงก์ Web app ของ Google Apps Script", input("emailGasUrl", s.emailGasUrl, "autocomplete='off' placeholder='https://script.google.com/macros/s/.../exec'"), "md:col-span-2") +
          field("รหัสลับ (Secret) ต้องตรงกับใน Apps Script", "<div class='flex gap-2'>" + input("emailSecret", s.emailSecret, "autocomplete='off' spellcheck='false'") + "<button type='button' id='gen-secret' class='" + BTN2 + " shrink-0'>" + icon("key") + "สุ่มใหม่</button></div>") +
          field("ชื่อผู้ส่งที่แสดงในอีเมล", input("emailSenderName", s.emailSenderName, "placeholder='" + esc(s.systemName || "") + "'")) + "</div>" +
          "<div class='flex flex-col sm:flex-row gap-2 sm:items-end'>" + field("ส่งอีเมลทดสอบไปที่", input("emailTestTo", user().email || "", "type='email' autocapitalize='none' placeholder='name@example.com'"), "flex-1") +
          "<button type='button' id='em-test' class='" + BTN2 + "'>" + icon("send") + "ส่งอีเมลทดสอบ</button></div>" +
          "<details class='rounded border border-light-outline-variant bg-light-surface-container-low p-4'><summary class='font-label text-label-lg cursor-pointer text-light-primary'>วิธีตั้งค่า Google Apps Script (ทำครั้งเดียว)</summary>" +
          "<ol class='list-decimal pl-5 mt-3 flex flex-col gap-1.5 font-body text-body-md'>" +
          "<li>กดปุ่ม \"สุ่มใหม่\" ด้านบนเพื่อสร้างรหัสลับ แล้วกด <b>บันทึกการตั้งค่า</b></li>" +
          "<li>เปิด <a class='text-light-primary underline' href='https://script.google.com' target='_blank' rel='noopener'>script.google.com</a> ด้วยบัญชี Gmail ที่จะใช้ส่ง → <b>New project</b></li>" +
          "<li>วางโค้ดจากไฟล์ <a class='text-light-primary underline' href='https://github.com/chatree1209/DS-Catering/blob/main/gas/mailer.gs' target='_blank' rel='noopener'>gas/mailer.gs</a> แทนโค้ดเดิมทั้งหมด แล้วกดบันทึก</li>" +
          "<li><b>Project Settings</b> (รูปเฟือง) → <b>Script Properties</b> → เพิ่ม Property ชื่อ <span class='font-mono'>SECRET</span> ค่าเป็นรหัสลับเดียวกับด้านบน</li>" +
          "<li><b>Deploy → New deployment</b> → เลือก <b>Web app</b> → Execute as: <b>Me</b> / Who has access: <b>Anyone</b> → Deploy แล้วกดอนุญาตสิทธิ์</li>" +
          "<li>คัดลอก <b>Web app URL</b> มาวางในช่องด้านบน กดบันทึก แล้วกด <b>ส่งอีเมลทดสอบ</b></li></ol></details>") +
        "<div class='flex justify-end sticky bottom-4'><button class='" + BTN1 + " min-h-[48px] px-8 shadow-lg'>" + icon("save") + "บันทึกการตั้งค่า</button></div></form>";
      var form = $("#st-form", main);
      $("#garuda-file", main).addEventListener("change", function (e) {
        var f = e.target.files[0]; if (!f) return;
        var rd = new FileReader();
        rd.onload = function () { garuda = rd.result; $("#garuda-img", main).src = garuda; };
        rd.readAsDataURL(f);
      });
      $("#gen-secret", main).addEventListener("click", function () {
        var a = new Uint8Array(18); crypto.getRandomValues(a);
        form.emailSecret.value = Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
        toast("สร้างรหัสลับใหม่แล้ว อย่าลืมกดบันทึก และนำไปใส่ใน Apps Script ให้ตรงกัน");
      });
      $("#em-test", main).addEventListener("click", function () {
        run(api("settings/email-test", { method: "POST", body: { to: form.emailTestTo.value, emailGasUrl: form.emailGasUrl.value, emailSecret: form.emailSecret.value, emailSenderName: form.emailSenderName.value } }))
          .then(function (x) { toast("ส่งอีเมลทดสอบสำเร็จ กรุณาตรวจกล่องจดหมาย (รวมถึงจดหมายขยะ)" + (x && x.remaining != null ? " • โควตาวันนี้เหลือ " + x.remaining + " ฉบับ" : "")); }).catch(function () {});
      });
      ["", "staff"].forEach(function (target) {
        $(target ? "#tg-test-staff" : "#tg-test", main).addEventListener("click", function () {
          run(api("settings/telegram-test", { method: "POST", body: { target: target, telegramToken: form.telegramToken.value, telegramChatId: form.telegramChatId.value, telegramStaffChatId: form.telegramStaffChatId.value } }), "ส่งข้อความทดสอบสำเร็จ").catch(function () {});
        });
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var d = formData(form);
        d.telegramEnabled = d.tg.length ? "true" : "false"; delete d.tg;
        d.emailEnabled = d.em.length ? "true" : "false"; delete d.em; delete d.emailTestTo;
        if (d.emailEnabled === "true" && (!d.emailGasUrl || !d.emailSecret)) { toast("กรุณากรอกลิงก์ Apps Script และรหัสลับก่อนเปิดใช้งานอีเมล", "warn"); return; }
        d.departments = d.departments.split("\n");
        d.locations = d.locations.split("\n");
        if (garuda) d.garuda = garuda;
        run(api("settings", { method: "POST", body: d }), "บันทึกการตั้งค่าเรียบร้อย").then(function () { garuda = null; return refreshBoot(); }).then(function () { VIEWS.settings(); }).catch(function () {});
      });
    }).catch(function (e) { $("#st", main).innerHTML = empty(e.message, "error"); });
  };

  /* ---------- view: profile ---------- */
  VIEWS.profile = function () {
    var u = user();
    var main = shell("profile", pageHead("ข้อมูลส่วนตัว / ลายเซ็น", "ข้อมูลนี้ใช้กรอกแบบฟอร์มและลงนามในบันทึกข้อความอัตโนมัติ") +
      "<form id='pf' class='flex flex-col gap-6'>" +
      section("badge", "ข้อมูลส่วนตัว", "<div class='grid grid-cols-1 sm:grid-cols-6 gap-4'>" +
        field("คำนำหน้า", input("prefix", u.prefix), "sm:col-span-2") + field("ชื่อ" + REQ, input("firstName", u.firstName, "required"), "sm:col-span-2") + field("นามสกุล", input("lastName", u.lastName), "sm:col-span-2") +
        field("ตำแหน่ง", input("position", u.position), "sm:col-span-3") + field("เบอร์โทร", input("phone", u.phone), "sm:col-span-3") +
        field("อีเมล (ใช้รับแจ้งผลคำขอ)", input("email", u.email, "type='email' inputmode='email' autocomplete='email' autocapitalize='none' placeholder='name@example.com'"), "sm:col-span-6") +
        field("กลุ่ม/งาน/กลุ่มสาระการเรียนรู้", select("department", [["", "-"]].concat(S.boot.departments), u.department), "sm:col-span-6") + "</div>" +
        "<p class='font-body text-label-sm text-light-on-surface-variant'>ชื่อผู้ใช้: <span class='font-mono'>" + esc(u.username) + "</span> • บทบาท: " + esc(u.roleName) + "</p>") +
      section("draw", "ลายมือชื่อ", signPadHtml("pf-sign") + "<p class='font-body text-label-sm text-light-on-surface-variant'>วาดใหม่หรืออัปโหลดรูปแล้วกดบันทึก เพื่อเปลี่ยนลายเซ็นที่ใช้ในคำขอและการพิจารณาครั้งต่อไป</p>") +
      section("password", "เปลี่ยนรหัสผ่าน", "<div class='grid grid-cols-1 sm:grid-cols-2 gap-4'>" +
        field("รหัสผ่านปัจจุบัน", input("currentPassword", "", "type='password' autocomplete='current-password'")) + field("รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)", input("newPassword", "", "type='password' autocomplete='new-password'")) + "</div>") +
      "<div class='flex justify-end'><button class='" + BTN1 + " min-h-[48px] px-8'>" + icon("save") + "บันทึก</button></div></form>");
    var pad = signPad($("#pf-sign", main), u.signatureUrl);
    $("#pf", main).addEventListener("submit", function (e) {
      e.preventDefault();
      var d = formData(this);
      if (d.newPassword && !d.currentPassword) { toast("กรุณากรอกรหัสผ่านปัจจุบัน", "warn"); return; }
      d.sign = pad.value();
      run(api("profile", { method: "POST", body: d }), "บันทึกข้อมูลเรียบร้อย").then(function () { return refreshBoot(); }).then(function () { VIEWS.profile(); }).catch(function () {});
    });
  };

  /* ---------- start ---------- */
  refreshBoot().then(render).catch(function (e) {
    app.innerHTML = "<div class='min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center'>" + icon("cloud_off", "!text-[48px] text-light-error") +
      "<p class='font-headline text-headline-md'>ไม่สามารถเชื่อมต่อระบบได้</p><p class='font-body text-body-md text-light-on-surface-variant'>" + esc(e.message) + "</p>" +
      "<button onclick='location.reload()' class='" + BTN1 + "'>ลองใหม่</button>" + footerHtml("mt-6") + "</div>";
  });
})();
