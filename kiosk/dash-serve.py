#!/usr/bin/env python3
"""Halocline Observatory server: the science dashboard and a live video of the kiosk screen, on the TAILNET ONLY.

Binds to this machine's Tailscale IPv4 address (never 0.0.0.0), so only Poyraz's own Tailscale devices can reach it.
Serves a fixed whitelist of files (no directory listing, no tank snapshot) and /stream.mjpg: the HDMI monitor
(X display :7) grabbed with Pillow, halved to 960x540, JPEG, ~6 fps. The grabber runs only while a viewer is
connected (at most 3), so the server pays nothing when nobody watches.
usage: dash-serve.py <project root> <port>
"""
import io, os, re, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT, PORT = sys.argv[1], int(sys.argv[2])
FILES = {'/': ('dashboard.html', 'text/html; charset=utf-8'), '/dashboard.html': ('dashboard.html', 'text/html; charset=utf-8'),
         '/css/dash.css': ('css/dash.css', 'text/css'), '/js/dash.js': ('js/dash.js', 'text/javascript'),
         '/data/dash.json': ('data/dash.json', 'application/json'), '/data/specimens.json': ('data/specimens.json', 'application/json'),
         '/data/lab.json': ('data/lab.json', 'application/json')}
# the page's own ES modules (simulation source: no secrets); the specimen viewer imports the monitor's shaders
JS_OK = re.compile(r'^/js/(?:evo/)?[A-Za-z0-9_-]+\.js$')
FPS, MAXV = 6, 3


class Grabber:
    def __init__(self):
        self.cv, self.frame, self.n, self.viewers, self.thread = threading.Condition(), None, 0, 0, None

    def join(self):
        with self.cv:
            if self.viewers >= MAXV: return False
            self.viewers += 1
            if not self.thread or not self.thread.is_alive():
                self.thread = threading.Thread(target=self.run, daemon=True); self.thread.start()
        return True

    def leave(self):
        with self.cv: self.viewers -= 1

    def run(self):
        from PIL import ImageGrab
        while True:
            with self.cv:
                if self.viewers <= 0: self.frame = None; return
            t0 = time.time()
            try:
                im = ImageGrab.grab(xdisplay=':7')
                if im.width >= 1600: im = im.reduce(2)
                b = io.BytesIO(); im.convert('RGB').save(b, 'JPEG', quality=72)
                with self.cv: self.frame, self.n = b.getvalue(), self.n + 1; self.cv.notify_all()
            except Exception:
                time.sleep(1)
            time.sleep(max(0, 1 / FPS - (time.time() - t0)))


G = Grabber()


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/stream.mjpg': return self.stream()
        if path in FILES: rel, ctype = FILES[path]
        elif JS_OK.match(path): rel, ctype = path[1:], 'text/javascript'
        else: self.send_error(404); return
        try:
            with open(os.path.join(ROOT, rel), 'rb') as fh: body = fh.read()
        except OSError:
            self.send_error(503, 'not ready'); return
        self.send_response(200); self.send_header('Content-Type', ctype); self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

    def stream(self):
        if not G.join(): self.send_error(503, 'too many viewers'); return
        try:
            self.send_response(200); self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=frame')
            self.send_header('Cache-Control', 'no-store'); self.end_headers()
            last = -1
            while True:
                with G.cv:
                    G.cv.wait_for(lambda: G.n != last and G.frame is not None, timeout=5)
                    f, last = G.frame, G.n
                if f is None: continue
                self.wfile.write(b'--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ' + str(len(f)).encode() + b'\r\n\r\n' + f + b'\r\n')
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        finally:
            G.leave()


ip = subprocess.run(['tailscale', 'ip', '-4'], capture_output=True, text=True, timeout=10).stdout.split()
if not ip: sys.exit('tailscale has no IPv4 address yet')
ThreadingHTTPServer((ip[0], PORT), H).serve_forever()
