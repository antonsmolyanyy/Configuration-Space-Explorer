"""Run `python3 serve.py` to open the viewer and local Abrams calculator."""
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser
from abrams import build_model, count_cells

MAX_VIEWER_CELLS = 1000


def model_unavailable_reason(count):
    if count['particles'] > 2:
        return 'The model viewer supports one or two labeled particles.'
    if sum(int(row['count']) for row in count['rows']) > MAX_VIEWER_CELLS:
        return f'The model viewer supports up to {MAX_VIEWER_CELLS:,} cells.'
    return None


class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path not in ('/api/abrams/count', '/api/abrams/model'):
            self.send_error(404)
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 16384:
                raise ValueError('Input must be at most 16 KB.')
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError('Expected a graph object.')
            vertices, edges, n = data.get('vertices'), data.get('edges'), data.get('n', 2)
            count = count_cells(vertices, edges, n)
            reason = model_unavailable_reason(count)
            if self.path == '/api/abrams/count':
                result = count
                result['model_available'] = reason is None
                if reason is not None:
                    result['model_unavailable_reason'] = reason
            else:
                if reason is not None:
                    raise ValueError(reason)
                result = {'cells': build_model(vertices, edges, n)}
            status = 200
        except (ValueError, TypeError, UnicodeError) as error:
            result = {'error': str(error)}
            status = 400

        payload = json.dumps(result).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port',type=int,default=8765);parser.add_argument('--no-open',action='store_true');args=parser.parse_args()
    handler=partial(Handler,directory=str(Path(__file__).resolve().parent))
    with ThreadingHTTPServer(('127.0.0.1',args.port),handler) as server:
        url=f'http://127.0.0.1:{server.server_port}'
        print(f'Configuration Space Explorer: {url}',flush=True)
        if not args.no_open:webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
if __name__=='__main__':main()
