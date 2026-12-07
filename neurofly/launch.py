"""Open a healthy existing server or start the local NEUROFLY dashboard."""
import http.client
import json
import os
import subprocess
import sys
import time
import webbrowser

from .graph import ROOT


def ready():
    con = http.client.HTTPConnection("127.0.0.1",8765,timeout=.8)
    try:
        con.request("GET","/health")
        response = con.getresponse()
        return response.status==200 and json.loads(response.read())=={"service":"neurofly","ready":True}
    except (OSError,ValueError,http.client.HTTPException):
        return False
    finally:
        con.close()


def launch():
    if not ready():
        logs = ROOT/"results"
        logs.mkdir(exist_ok=True)
        with (logs/"dashboard-launch.log").open("ab") as log:
            process = subprocess.Popen([sys.executable,"-u","-m","neurofly.dashboard"],cwd=ROOT,
                stdin=subprocess.DEVNULL,stdout=log,stderr=log,env=dict(os.environ,OPENBLAS_NUM_THREADS="1"),
                creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        for _ in range(45):
            if ready():
                break
            if process.poll() is not None:
                raise SystemExit(f"Dashboard could not bind port 8765. See {logs/'dashboard-launch.log'}")
            time.sleep(.4)
        else:
            raise SystemExit("Dashboard did not respond. Check results/dashboard-launch.log.")
    webbrowser.open("http://127.0.0.1:8765/navigation")


if __name__=="__main__":
    launch()
