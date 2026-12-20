# เซิร์ฟเวอร์ทดสอบ: python3 dev/server.py  แล้วเปิด http://127.0.0.1:8788
import http.server, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRE = """<script src="https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.js"></script>
<script>
window.__ready = new Promise(function (r) { window.__readyResolve = r; });
var __realFetch = window.fetch.bind(window);
window.fetch = async function (input, init) {
  var url = new URL(typeof input === "string" ? input : input.url, location.href);
  if (url.origin === location.origin && url.pathname.indexOf("/api/") === 0) {
    await window.__ready;
    return window.__handle(new Request(url, init));
  }
  return __realFetch(input, init);
};
</script>
<script type="module" src="/dev/harness.js"></script>
"""
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = path.split("?")[0].split("#")[0]
        if p.startswith("/src/") or p.startswith("/dev/"): return os.path.join(ROOT, p.lstrip("/"))
        return os.path.join(ROOT, "public", p.lstrip("/"))
    def do_GET(self):
        p = self.path.split("?")[0]
        if p in ("/", "/index.html"):
            html = open(os.path.join(ROOT, "public", "index.html"), encoding="utf-8").read()
            html = html.replace('<script src="/assets/print.js"></script>', PRE + '<script src="/assets/print.js"></script>')
            b = html.encode("utf-8")
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
    def end_headers(self):
        self.send_header("Cache-Control", "no-store"); super().end_headers()
    def guess_type(self, path):
        return "text/javascript" if path.endswith(".js") else super().guess_type(path)
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8788), H).serve_forever()
