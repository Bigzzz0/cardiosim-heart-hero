"""Serve the extracted CardioSim trial on this computer only."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# Browser storage (including the offline course history) belongs to an origin.
# Changing the port hides earlier rounds even though they have not been deleted.
DEFAULT_PORT = 4178


class TrialFiles(SimpleHTTPRequestHandler):
    # System MIME associations vary by computer. Browsers strictly check
    # module and stylesheet MIME types even on the loopback origin.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
        '.webmanifest': 'application/manifest+json',
    }

    # Never show a directory listing when a player follows a broken link.
    def list_directory(self, path):
        self.send_error(404, 'Page not found')
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=DEFAULT_PORT, help=f'local port (default: {DEFAULT_PORT}; 0 selects a temporary port)')
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error('port must be between 0 and 65535')
    if not all((ROOT / filename).is_file() for filename in ('index.html', 'game.html')):
        parser.error('Extract the entire ZIP before running this file.')
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(TrialFiles, directory=str(ROOT)))
    except OSError:
        parser.error(f'Could not start on port {args.port}. Close the other listener or use --port N. '
                     'Use the same port each time to see your saved rounds.')
    with server:
        url = f'http://127.0.0.1:{server.server_port}'
        print(f'CardioSim: {url}/', flush=True)
        print(f'Case 1:   {url}/game.html?case=case-01', flush=True)
        print(f'Case 2:   {url}/game.html?case=case-02', flush=True)
        print('Press Ctrl+C to close.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
