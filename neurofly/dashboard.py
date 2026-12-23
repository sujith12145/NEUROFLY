"""Local research dashboard. Run with python -m neurofly.dashboard."""
import json
import re
import threading
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from .experiment import experiment
from .city import build_arena
from .graph import GRAPH, ROOT
from .inspection import inspect_report

lock = threading.Lock()


class DashboardServer(ThreadingHTTPServer):
    # Windows allows two SO_REUSEADDR listeners on one port with indeterminate routing.
    allow_reuse_address = False
    request_queue_size = 64

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    def send(self, content, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/health":
            self.send(b'{"service":"neurofly","ready":true}',"application/json")
        elif path == "/":
            self.send(build_arena("/research").encode(),"text/html; charset=utf-8")
        elif path == "/navigation":
            self.send((ROOT/"neurofly/navigation.html").read_bytes(),"text/html; charset=utf-8")
        elif path == "/px4":
            report = ROOT/"results/px4/index.html"
            if report.is_file():
                self.send(report.read_bytes(),"text/html; charset=utf-8")
            else:
                self.send(b"Run the offline PX4 trial suite first.", "text/plain", 404)
        elif path == "/navigation-study":
            study = ROOT/"results/navigation-study.json"
            self.send(study.read_bytes() if study.exists() else b"{}", "application/json")
        elif path == "/research":
            html = (ROOT/"neurofly/dashboard.html").read_text(encoding="utf8").replace("ARENA_URL","/").replace("EXPERT_URL","/expert")
            self.send(html.encode(),"text/html; charset=utf-8")
        elif re.fullmatch(r"/expert/(walk|run|fly)\.gif",path):
            self.send((ROOT/"results"/path[1:]).read_bytes(),"image/gif")
        elif path == "/graph":
            self.send(GRAPH.read_bytes(),"application/json")
        elif path == "/runs":
            files = sorted((ROOT/"results").glob("*/report.json"),key=lambda p:p.stat().st_mtime,reverse=True)
            self.send(json.dumps([p.parent.name for p in files]).encode(),"application/json")
        elif re.fullmatch(r"/results/[0-9a-f]{32}/(report\.json|(healthy|damaged|rewired|fine_tuned|random_rewiring|activity_rewiring)\.(gif|npz))",path):
            f=ROOT/path[1:]
            if f.is_file():
                content = json.dumps(inspect_report(f)).encode() if f.suffix == ".json" else f.read_bytes()
                self.send(content,{".gif":"image/gif",".json":"application/json",".npz":"application/octet-stream"}[f.suffix])
            else:
                self.send_error(404)
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path == "/navigation" and self.headers.get("Content-Type") == "application/json" and self.headers.get("Origin") in (None,"http://127.0.0.1:8765","http://localhost:8765"):
            from .navigation_api import request
            try:
                size = int(self.headers.get("Content-Length",0))
                if not 0 < size <= 4096:
                    raise ValueError("Invalid request size")
                result = request(json.loads(self.rfile.read(size)))
                return self.send(json.dumps(result,allow_nan=False).encode(),"application/json")
            except (KeyError,ValueError,TypeError) as exc:
                return self.send(str(exc).encode(),"text/plain",400)
            except Exception as exc:
                return self.send(str(exc).encode(),"text/plain",500)
        if self.path != "/run" or self.headers.get("Content-Type") != "application/json" or self.headers.get("Origin") not in (None,"http://127.0.0.1:8765","http://localhost:8765"):
            return self.send_error(403)
        if not lock.acquire(blocking=False):
            return self.send(b"Experiment already running","text/plain",409)
        try:
            size = int(self.headers["Content-Length"])
            if not 0<size<2000:
                raise ValueError("Invalid request size")
            args = json.loads(self.rfile.read(size))
            args.setdefault("motor_base","direct")
            args.setdefault("targets","")
            args.setdefault("remaining",.2)
            args.setdefault("trainer","search")
            args.setdefault("objective","displacement")
            if set(args)!={"motor_base","targets","remaining","objective","trainer","seed","kind","fraction","steps","proposals","budget"}:
                raise ValueError("Invalid fields")
            for key, limit in (("seed",1000000),("steps",1000),("proposals",100),("budget",100)):
                if type(args[key]) is not int or not (0 if key=="seed" else 1)<=args[key]<=limit:
                    raise ValueError("Invalid "+key)
            result = experiment(**args)
            self.send(json.dumps(result.name).encode(),"application/json")
        except (ValueError,TypeError) as exc:
            self.send(str(exc).encode(),"text/plain",400)
        except Exception as exc:
            self.send(str(exc).encode(),"text/plain",500)
        finally:
            lock.release()


if __name__=="__main__":
    with DashboardServer(("127.0.0.1",8765),Handler) as server:
        print("NEUROFLY http://127.0.0.1:8765/navigation",flush=True)
        server.serve_forever()
