#!/usr/bin/env python3
"""Receive small files from the Pi over the local network (for test results).

Run on the computer:   python3 tools/receive.py
Send from the Pi:      curl -T results.txt http://<this-computer-ip>:8099/results.txt
Or open http://<this-computer-ip>:8099/ in the Pi's browser, paste, and press Send.

Safe by design: one folder (inbox/), file name only (no paths), at most 200 KB per file,
stops by itself after 30 minutes. Not part of the lab, just a helper for tests.
"""
import http.server, os, re, sys, threading, time

PORT = 8099
MAX_BYTES = 200 * 1024
LIFETIME_S = 30 * 60
INBOX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "inbox")


PAGE = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width">
<title>Send results</title>
<body style="font:18px sans-serif;max-width:40em;margin:1em auto;padding:0 1em">
<h2>Paste the results here</h2>
<textarea id=t style="width:100%;height:50vh;font:14px monospace"></textarea><br>
<button id=b style="font-size:22px;padding:.4em 1.2em;margin-top:.5em">Send</button>
<p id=m></p>
<script>
b.onclick=async()=>{
  const r=await fetch('/results-'+Date.now()+'.txt',{method:'PUT',body:t.value});
  m.textContent=r.ok?'Sent. Thank you - you can close this.':'Failed: '+r.status;
};
</script>"""


class Receiver(http.server.BaseHTTPRequestHandler):
    def do_PUT(self):
        name = re.sub(r"[^A-Za-z0-9._-]", "_", os.path.basename(self.path)) or "upload.txt"
        try:
            size = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            size = -1
        if size < 0 or size > MAX_BYTES:
            self.send_response(413); self.end_headers(); return
        data = self.rfile.read(size)
        os.makedirs(INBOX, exist_ok=True)
        with open(os.path.join(INBOX, name), "wb") as f:
            f.write(data)
        print("received", name, size, "bytes", flush=True)
        self.send_response(200); self.end_headers(); self.wfile.write(b"ok\n")

    do_POST = do_PUT

    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(PAGE.encode())

    def log_message(self, *a):
        pass


def main():
    server = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Receiver)
    threading.Timer(LIFETIME_S, server.shutdown).start()
    print("listening on port", PORT, "for 30 minutes; files go to inbox/", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
