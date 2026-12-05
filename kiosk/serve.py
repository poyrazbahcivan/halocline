# Local static server for the showcase: no caching, so edits reach the monitor on the next reload.
import functools, http.server, sys
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass
    def do_POST(self):
        # the showcase reports frame rate / render scale here (local only); written to data/perf.json
        if self.path != '/perf': self.send_error(404); return
        n = min(int(self.headers.get('Content-Length', 0)), 65536)
        body = self.rfile.read(n)
        try:
            import json, os
            json.loads(body)
            d = os.path.join(self.directory, 'data'); os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, 'perf.json.tmp'), 'wb') as f: f.write(body)
            os.replace(os.path.join(d, 'perf.json.tmp'), os.path.join(d, 'perf.json'))
        except Exception: self.send_error(400); return
        self.send_response(204); self.end_headers()
root, port = sys.argv[1], int(sys.argv[2])
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(H, directory=root)).serve_forever()
