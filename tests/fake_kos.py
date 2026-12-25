"""Answers like KOS's MCP connector, with the sample orders: for tests where the real KOS is not at hand.
python3 fake_kos.py PORT   (key: kos_test)"""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from orders import DRAWINGS, ORDERS
UPDATED = {}; GONE = set()
NO = list(DRAWINGS); NR = list(ORDERS)
def order(i):
    n = NR[i - 1]; name, cust, sk, lines = ORDERS[n]
    return {"id": i, "number": n, "name": name, "customer": cust, "status": "osnutek", "sklopi": sk, "url": f"http://kos/#/narocilo/{i}",
            "updated": UPDATED.get(n, "2026-12-01 08:00"), "lines": [{"pos": str(k + 1), "drawing_no": d, "name": DRAWINGS[d][0], "artikel_id": NO.index(d) + 1, "qty": float(q), **({} if s is None else {"sklop": sk[s]})} for k, (d, q, s) in enumerate(lines)]}
def artikel(i):
    d = NO[i - 1]; name, lines = DRAWINGS[d]
    def row(l):
        if l[1] == "sub": return {"pos": l[0], "type": "sub-assembly", "qty": float(l[3]), "drawing_no": l[2], "name": DRAWINGS[l[2]][0], "artikel_id": NO.index(l[2]) + 1}
        r = {"pos": l[0], "type": "material", "qty": float(l[3]), "name": l[2], "mat": "S235JR", "kind": l[1], "length_mm": l[4], "width_mm": l[5]}
        return {k: v for k, v in r.items() if v is not None}
    return {"id": i, "drawing_no": d, "name": name, "lines": [row(l) for l in lines], "url": f"http://kos/#/artikel/{i}"}
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        m = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        code, out = 200, None
        if self.path == "/test-change":   # somebody edits the order in KOS
            ORDERS["N26-0668"][3].append(("1605-10-01", 1, 0)); UPDATED["N26-0668"] = "2026-12-02 09:00"
            out = {}
        elif self.path == "/test-gone": GONE.clear(); GONE.update(m); out = {}   # orders deleted in KOS
        elif self.path != "/mcp": code, out = 404, {}
        elif self.headers.get("Authorization") != "Bearer kos_test": code, out = 401, {}
        else:
            t, a = m["params"]["name"], m["params"]["arguments"]
            r = order(a["id"]) if t == "get_order" else artikel(a["id"]) if t == "get_artikel" else \
                {"found": len(NR) - len(GONE), "orders": [{k: o[k] for k in ("id", "number", "name", "customer", "status", "updated", "url")} | {"lines": len(o["lines"])} for o in map(order, range(1, len(NR) + 1)) if o["number"] not in GONE and a.get("query", "").lower() in (o["number"] + o["name"]).lower()]}
            out = {"jsonrpc": "2.0", "id": m["id"], "result": {"content": [{"type": "text", "text": json.dumps(r)}], "isError": False}}
        b = json.dumps(out).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
if __name__ == "__main__": ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
