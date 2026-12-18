"""Serve the extracted CardioSim trial on this computer only."""

import argparse
import hashlib
import json
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# Browser storage (including the offline course history) belongs to an origin.
# Changing the port hides earlier rounds even though they have not been deleted.
DEFAULT_PORT = 4178


class TrialFiles(SimpleHTTPRequestHandler):
    def __init__(self, *args, package_files, **kwargs):
        self.package_files = package_files
        super().__init__(*args, **kwargs)

    def translate_path(self, target):
        path = super().translate_path(target)
        # Only the verified course index is the default entry. Do not let
        # SimpleHTTPRequestHandler choose a leftover index.htm instead.
        if Path(path) == Path(self.directory):
            return os.path.join(self.directory, 'index.html')
        return path

    # System MIME associations vary by computer. Browsers strictly check
    # module and stylesheet MIME types even on the loopback origin.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
        '.webmanifest': 'application/manifest+json',
    }

    # The trial ships ECG videos and bedside audio. Browsers may probe the
    # first two bytes, or resume playback by asking for a later byte range.
    def send_media_range(self, path, first, last):
        source = open(path, 'rb')
        try:
            size = os.fstat(source.fileno()).st_size
            # Huge decimal offsets need not be converted to Python integers.
            def offset(value):
                value = value.lstrip('0') or '0'
                return size if len(value) > len(str(size)) else int(value)
            if first:
                start = offset(first)
                end = min(offset(last), size - 1) if last else size - 1
            else:
                start, end = max(0, size - offset(last)), size - 1
            if start > end:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{size}')
                self.send_header('Content-Length', '0')
                self.end_headers()
                source.close()
                return None
            source.seek(start)
            self._remaining = end - start + 1
            self.send_response(206)
            self.send_header('Content-Type', self.guess_type(path))
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
            self.send_header('Content-Length', str(self._remaining))
            self.end_headers()
            return source
        except BaseException:
            source.close()
            raise

    def copyfile(self, source, output):
        if self._remaining is None:
            return super().copyfile(source, output)
        remaining = self._remaining
        while remaining:
            chunk = source.read(min(64 * 1024, remaining))
            if not chunk:
                break
            output.write(chunk)
            remaining -= len(chunk)

    # Deterministic ZIP entries can all unpack with the same mtime, across
    # different releases. A date from an older install is not a validator.
    def send_head(self):
        del self.headers['If-Modified-Since']
        path = self.translate_path(self.path)
        self._remaining = None
        # Extractors commonly leave old chunks behind when updating in place.
        # The running site must only resolve URLs belonging to this release.
        if Path(path).relative_to(self.directory).as_posix() not in self.package_files:
            self.send_error(404, 'File is not part of this trial')
            return None
        self._media = Path(path).suffix.lower() in {'.mp3', '.mp4'} and os.path.isfile(path)
        if self._media and self.command == 'GET' and 'If-Range' not in self.headers:
            match = re.fullmatch(r'bytes=([0-9]*)-([0-9]*)', self.headers.get('Range', '').strip(), re.I)
            if match and any(match.groups()):
                try:
                    return self.send_media_range(path, *match.groups())
                except (FileNotFoundError, PermissionError):
                    pass
        return super().send_head()

    def end_headers(self):
        # This loopback launcher can switch builds at the same URL. Keep
        # browser storage for saved rounds, but do not retain HTTP responses.
        if getattr(self, '_media', False):
            self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    # Never show a directory listing when a player follows a broken link.
    def list_directory(self, path):
        self.send_error(404, 'Page not found')
        return None


def check_extraction(root):
    """Reject a partial or mixed trial folder before advertising playable URLs."""
    try:
        manifest = json.loads((root / 'trial-manifest.json').read_text(encoding='utf-8'))
        hashes = manifest['hashes']
        if not isinstance(hashes, dict) or not {'index.html', 'game.html', 'play-trial.py'} <= hashes.keys():
            raise ValueError
    except (OSError, ValueError, TypeError, KeyError):
        raise ValueError('Missing or unreadable trial-manifest.json.') from None

    for name, expected in hashes.items():
        path = (root / name).resolve()
        if root not in path.parents or not path.is_file():
            raise ValueError(f'Missing package file: {name}.')
        checksum = hashlib.sha256()
        try:
            with path.open('rb') as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                    checksum.update(chunk)
        except OSError:
            raise ValueError(f'Could not read package file: {name}.') from None
        if checksum.hexdigest() != expected:
            raise ValueError(f'Package file does not match this release: {name}.')
    return frozenset(hashes) | {'trial-manifest.json'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=DEFAULT_PORT, help=f'local port (default: {DEFAULT_PORT}; 0 selects a temporary port)')
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error('port must be between 0 and 65535')
    try:
        package_files = check_extraction(ROOT)
    except (OSError, ValueError) as error:
        parser.error(f'{error} Extract the entire ZIP into a new folder and run its launcher.')
    try:
        handler = partial(TrialFiles, directory=str(ROOT), package_files=package_files)
        server = ThreadingHTTPServer(('127.0.0.1', args.port), handler)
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
