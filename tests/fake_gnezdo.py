"""Answers like GNEZDO's API for other apps, as far as DETEL uses it: which sheets are cut. For tests where the real GNEZDO is not at hand.
python3 fake_gnezdo.py PORT   (keys: gzcut_test may mark sheets as cut, gz_test only reads)
It knows the programs of the jobs 21 and 0148 (sample.py), and 40_1.CNC. GET /test: what it was told; POST /test {"away": true}: it stops answering properly; {"seconds": 3600}: how long a sheet takes; {"broken": "21_1.CNC"}: it fails at this one only."""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
KNOWN = {"21_1.CNC", "21_2.CNC", "0148P1.NCP", "40_1.CNC"}; CUT, CUTTING, CALLS, SET = {}, {}, [], {"away": False, "seconds": None, "broken": None}
class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def out(self, code, r):
        b = json.dumps(r).encode(); self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def handle_(self):
        n = int(self.headers.get("Content-Length") or 0); d = json.loads(self.rfile.read(n)) if n else {}; key = self.headers.get("X-Api-Key")
        if self.path == "/test": SET.update(d); return self.out(200, {"cut": CUT, "cutting": CUTTING, "calls": CALLS})
        if SET["away"]: return self.out(503, {})
        if key not in ("gzcut_test", "gz_test"): return self.out(401, {"message": "no such key"})
        if self.path == "/api/v1" and self.command == "GET": return self.out(200, {"app": "GNEZDO", "readOnly": key == "gz_test"})
        if self.path != "/api/v1/sheets/state" or self.command != "PUT": return self.out(404, {})
        if key != "gzcut_test": return self.out(403, {"message": "only reads"})
        CALLS.append(d)
        if d["file"] == SET["broken"]: return self.out(500, {})
        if d["file"] not in KNOWN: return self.out(404, {"message": f"GNEZDO sent no program {d['file']} to a machine."})
        for k, m in (("cut", CUT), ("cutting", CUTTING)):
            if d["state"] == k: m[d["file"]] = d["by"]
            else: m.pop(d["file"], None)
        self.out(200, {"isCut": d["state"] == "cut", "seconds": SET["seconds"]})
    do_GET = do_PUT = do_POST = handle_
if __name__ == "__main__": ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
