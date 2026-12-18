"""Launcher contract without binding fixed ports in the CI runner."""

from contextlib import redirect_stderr, redirect_stdout
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import json
import mimetypes
import os
import unittest
from unittest.mock import MagicMock, patch

spec = spec_from_file_location('trial_launcher', Path(__file__).with_name('play-trial.py'))
launcher = module_from_spec(spec)
spec.loader.exec_module(launcher)


class TrialLauncherTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / 'assets').mkdir()
        entries = ('index.html', 'game.html', 'play-trial.py', 'assets/example.js',
                   'ecg.mp4', 'room.mp3', 'icon.png', 'TRIAL_README.md')
        hashes = {}
        for entry in entries:
            (root / entry).write_text(entry, encoding='utf-8')
            hashes[entry] = hashlib.sha256(entry.encode()).hexdigest()
        (root / 'trial-manifest.json').write_text(json.dumps({'hashes': hashes}), encoding='utf-8')
        self.package_files = launcher.check_extraction(root)
        directories = patch.object(launcher, 'ROOT', root)
        directories.start()
        self.addCleanup(directories.stop)

    def launch(self, *args, failure=False):
        server = MagicMock()
        server.server_port = 4178
        factory = MagicMock(side_effect=OSError() if failure else None, return_value=server)
        out = StringIO()
        with patch.object(launcher, 'ThreadingHTTPServer', factory), \
                patch('sys.argv', ['play-trial.py', *args]), \
                redirect_stdout(out), redirect_stderr(out):
            if failure:
                with self.assertRaises(SystemExit) as error:
                    launcher.main()
                self.assertEqual(error.exception.code, 2)
            else:
                launcher.main()
        self.assertEqual(factory.call_count, 1)
        return factory.call_args.args[0], out.getvalue()

    def assert_extract_again(self, message):
        out = StringIO()
        with patch.object(launcher, 'ThreadingHTTPServer') as listen, \
                patch('sys.argv', ['play-trial.py']), redirect_stdout(out), redirect_stderr(out), \
                self.assertRaises(SystemExit) as stop:
            launcher.main()
        self.assertEqual(stop.exception.code, 2)
        listen.assert_not_called()
        self.assertIn(message, out.getvalue())
        self.assertIn('new folder', out.getvalue())
        self.assertNotIn('http://', out.getvalue())

    def test_partial_and_mixed_extractions_do_not_advertise_a_playable_url(self):
        asset = launcher.ROOT / 'assets/example.js'
        asset.unlink()
        self.assert_extract_again('Missing package file: assets/example.js')
        asset.write_text('earlier version', encoding='utf-8')
        self.assert_extract_again('does not match this release: assets/example.js')

    def test_missing_or_incomplete_manifest_gives_extraction_instructions(self):
        manifest = launcher.ROOT / 'trial-manifest.json'
        manifest.unlink()
        self.assert_extract_again('trial-manifest.json')
        for contents in ('{}', '{', 'null', '{"hashes": {}}'):
            with self.subTest(contents=contents):
                manifest.write_text(contents, encoding='utf-8')
                self.assert_extract_again('trial-manifest.json')

    def test_browser_entry_types_do_not_depend_on_host_mime_settings(self):
        # Python can load MIME associations from the OS (including the
        # Windows registry). A JS module served as plain text won't execute.
        expected = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
                    '.webmanifest': 'application/manifest+json'}
        mimetypes.init()
        handler = object.__new__(launcher.TrialFiles)
        with patch.dict(mimetypes.types_map, dict.fromkeys(expected, 'text/plain')):
            for extension, media_type in expected.items():
                with self.subTest(extension=extension):
                    self.assertEqual(handler.guess_type('file' + extension), media_type)

    def request(self, method, target, headers=None):
        fields = ''.join(f'{k}: {v}\r\n' for k, v in (headers or {}).items())
        raw = f'{method} {target} HTTP/1.0\r\n{fields}\r\n'.encode()
        sock, response = MagicMock(), BytesIO()
        sock.makefile.return_value = BytesIO(raw)
        sock.sendall.side_effect = response.write
        with patch.object(launcher.TrialFiles, 'log_message'):
            launcher.TrialFiles(sock, ('127.0.0.1', 1), MagicMock(), directory=str(launcher.ROOT),
                               package_files=self.package_files)
        head, body = response.getvalue().split(b'\r\n\r\n', 1)
        status, *lines = head.decode().split('\r\n')
        return int(status.split()[1]), dict(line.split(': ', 1) for line in lines), body

    def test_only_current_package_files_resolve_after_extracting_over_an_old_folder(self):
        leftover = launcher.ROOT / 'assets' / 'lesson-old.js'
        leftover.write_text('old revision', encoding='utf-8')
        for method in ('GET', 'HEAD'):
            for url in ('/assets/lesson-old.js', '/assets/lesson-old.js?v=previous', '/assets/'):
                with self.subTest(method=method, url=url):
                    status, _, body = self.request(method, url)
                    self.assertEqual(status, 404)
                    self.assertNotIn(b'old revision', body)
            for url in ('/', '/game.html?case=case-02', '/assets/example.js?v=current',
                        '/TRIAL_README.md', '/trial-manifest.json'):
                self.assertEqual(self.request(method, url)[0], 200)
        self.assertEqual(leftover.read_text(encoding='utf-8'), 'old revision')

    def test_media_probe_seek_and_full_fallback(self):
        data = bytes(range(256)) * 513  # larger than one transfer chunk
        for target in ('/ecg.mp4', '/room.mp3'):
            (launcher.ROOT / target[1:]).write_bytes(data)
            for spec, start, end in [('0-1', 0, 2), ('1000-90000', 1000, 90001),
                                     ('80000-', 80000, len(data)), ('-512', len(data) - 512, len(data)),
                                     ('12-999999', 12, len(data))]:
                with self.subTest(target=target, spec=spec):
                    status, headers, body = self.request('GET', target + '?v=trial', {'Range': 'bytes=' + spec})
                    self.assertEqual(status, 206)
                    self.assertEqual(headers['Content-Range'], f'bytes {start}-{end - 1}/{len(data)}')
                    self.assertEqual(int(headers['Content-Length']), end - start)
                    self.assertEqual(headers['Accept-Ranges'], 'bytes')
                    self.assertEqual(headers['Cache-Control'], 'no-store')
                    self.assertEqual(body, data[start:end])
            for spec in ('999999-', '3-1', '-0'):
                status, headers, body = self.request('GET', target, {'Range': 'bytes=' + spec})
                self.assertEqual((status, headers['Content-Range'], body), (416, f'bytes */{len(data)}', b''))
            for headers in ({}, {'Range': 'bytes=0-1,8-9'}, {'Range': 'bytes=-'},
                            {'Range': 'bytes=0-1', 'If-Range': '"earlier-version"'}):
                status, fields, body = self.request('GET', target, headers)
                self.assertEqual((status, fields['Accept-Ranges'], body), (200, 'bytes', data))
            status, headers, body = self.request('HEAD', target, {'Range': 'bytes=0-1'})
            self.assertEqual((status, int(headers['Content-Length']), body), (200, len(data), b''))
        status, _, body = self.request('GET', '/', {'Range': 'bytes=0-1'})
        self.assertEqual((status, body), (200, b'index.html'))

    def test_upgrade_with_identical_zip_mtimes_serves_new_bytes(self):
        # Exercise the real GET/HEAD handler without requiring a listening port.
        for target, filename in (('/', 'index.html'), ('/game.html?case=case-02', 'game.html'),
                                 ('/icon.png', 'icon.png')):
            with self.subTest(target=target):
                file = launcher.ROOT / filename
                file.write_bytes(b'before')
                os.utime(file, (315532800, 315532800))
                status, headers, body = self.request('GET', target)
                self.assertEqual(status, 200)
                self.assertEqual(body, b'before')
                old_date = headers['Last-Modified']
                file.write_bytes(b'after!')
                os.utime(file, (315532800, 315532800))
                for method in ('GET', 'HEAD'):
                    status, headers, body = self.request(method, target, {'If-Modified-Since': old_date})
                    self.assertEqual(status, 200)
                    self.assertEqual(body, b'after!' if method == 'GET' else b'')
                    self.assertEqual(headers.get('Cache-Control'), 'no-store')

    def test_restart_preserves_origin(self):
        for _ in range(2):
            address, output = self.launch()
            self.assertEqual(address, ('127.0.0.1', 4178))
            self.assertIn('http://127.0.0.1:4178/', output)

    def test_explicit_ports_remain_available(self):
        for port in (0, 49153):
            address, _ = self.launch('--port', str(port))
            self.assertEqual(address, ('127.0.0.1', port))

    def test_busy_port_does_not_silently_choose_another_origin(self):
        address, output = self.launch(failure=True)
        self.assertEqual(address, ('127.0.0.1', 4178))
        self.assertIn('same port', output)


if __name__ == '__main__':
    unittest.main()
