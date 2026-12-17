"""Small synthetic fixtures for packaging, independent of course data."""

import hashlib
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from trial_zip import create, verify


class TrialZipTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.stage = root / 'stage'
        self.stage.mkdir()
        self.path = root / 'trial.zip'
        entries = {'index.html': 'ทดสอบ', 'game.html': 'Game', 'TRIAL_README.md': 'Trial'}
        for name, text in entries.items():
            (self.stage / name).write_bytes(text.encode())
        manifest = {
            'clinicalApproval': 'pending', 'intendedUse': 'trial-and-review', 'hostingBase': '/',
            'hashes': {name: hashlib.sha256(text.encode()).hexdigest() for name, text in entries.items()},
        }
        (self.stage / 'trial-manifest.json').write_text(json.dumps(manifest), encoding='utf-8')
        create(self.stage, self.path)
        checksum = hashlib.sha256(self.path.read_bytes()).hexdigest()
        self.sidecar = self.path.with_suffix('.zip.sha256')
        self.sidecar.write_text(f'{checksum}  trial.zip\n', encoding='utf-8')

    def test_repack_ignores_filesystem_dates_and_permissions(self):
        original = self.path.read_bytes()
        page = self.stage / 'game.html'
        os.utime(page, (1577836800, 1577836800))
        page.chmod(0o755)
        create(self.stage, self.path)
        self.assertEqual(self.path.read_bytes(), original)
        verify(self.path)

    def test_outer_checksum(self):
        verify(self.path)
        self.sidecar.write_text('stale', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'Archive SHA-256'):
            verify(self.path)

    def test_changed_entry_preserves_last_good_download(self):
        (self.stage / 'game.html').write_bytes(b'incomplete')
        with self.assertRaisesRegex(ValueError, 'game.html'):
            create(self.stage, self.path)
        verify(self.path)
        self.assertEqual(list(self.path.parent.glob('*.partial')), [])

    def test_unlisted_file_is_not_packaged(self):
        (self.stage / 'leftover.txt').write_text('stale', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'different file lists'):
            create(self.stage, self.path)
        verify(self.path)


if __name__ == '__main__':
    unittest.main()
