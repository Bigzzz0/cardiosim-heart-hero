"""Launcher contract without binding fixed ports in the CI runner."""

from contextlib import redirect_stderr, redirect_stdout
from importlib.util import module_from_spec, spec_from_file_location
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
import mimetypes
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
        for entry in ('index.html', 'game.html'):
            (root / entry).touch()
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
