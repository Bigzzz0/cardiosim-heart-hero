"""Produce real ZIPs on systems where tar -a does not support ZIP output."""

import argparse
import hashlib
import json
import os
from pathlib import Path
from shutil import copyfileobj
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

ALREADY_COMPRESSED = {'.webp', '.png', '.jpg', '.jpeg', '.mp3', '.mp4', '.woff2'}
REQUIRED = {'index.html', 'game.html', 'TRIAL_README.md', 'trial-manifest.json'}


def digest(file) -> str:
    sha = hashlib.sha256()
    for chunk in iter(lambda: file.read(1024 * 1024), b''):
        sha.update(chunk)
    return sha.hexdigest()


def verify(path: Path, check_sidecar: bool = True) -> None:
    """Check all trial bytes in place; never extract files to the current folder."""
    if check_sidecar:
        with path.open('rb') as f:
            expected = f'{digest(f)}  {path.name}'
        if Path(str(path) + '.sha256').read_text(encoding='utf-8').strip() != expected:
            raise ValueError('Archive SHA-256 mismatch')
    with ZipFile(path) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)) or not REQUIRED.issubset(names):
            raise ValueError('Incomplete or duplicate trial entries')
        manifest = json.loads(archive.read('trial-manifest.json'))
        if (manifest.get('clinicalApproval') != 'pending' or
                manifest.get('intendedUse') != 'trial-and-review' or manifest.get('hostingBase') != '/'):
            raise ValueError('Missing trial status or unexpected hosting base')
        if 'localLauncher' in manifest and (manifest['localLauncher'] != 'play-trial.py' or 'play-trial.py' not in names):
            raise ValueError('Incomplete local launcher')
        hashes = manifest.get('hashes')
        if not isinstance(hashes, dict) or set(hashes) != set(names) - {'trial-manifest.json'}:
            raise ValueError('Trial manifest and ZIP contain different file lists')
        for name, checksum in hashes.items():
            # Opening and reading to EOF also checks the ZIP member CRC.
            with archive.open(name) as f:
                if digest(f) != checksum:
                    raise ValueError('Trial file SHA-256 mismatch: ' + name)


def create(stage: Path, output: Path) -> None:
    # A failed rebuild must not leave a half-written download at the final path.
    with NamedTemporaryFile(dir=output.parent, suffix='.partial', delete=False) as f:
        temporary = Path(f.name)
    try:
        with ZipFile(temporary, 'w') as archive:
            for path in sorted(stage.rglob('*')):
                if path.is_symlink():
                    raise ValueError('Unexpected link in trial staging directory')
                if path.is_file():
                    # ZIP filesystem metadata varies across OS, timezone and
                    # checkout. Real build time lives in the hashed manifest.
                    entry = ZipInfo(path.relative_to(stage).as_posix())
                    entry.create_system = 3
                    entry.external_attr = 0o100644 << 16
                    entry.compress_type = ZIP_STORED if path.suffix.lower() in ALREADY_COMPRESSED else ZIP_DEFLATED
                    with path.open('rb') as source, archive.open(entry, 'w') as destination:
                        copyfileobj(source, destination)
        verify(temporary, check_sidecar=False)
        os.replace(temporary, output)
    finally:
        if temporary.exists():
            temporary.unlink()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest='command', required=True)
    build = actions.add_parser('create')
    build.add_argument('stage', type=Path)
    build.add_argument('archive', type=Path)
    check = actions.add_parser('verify')
    check.add_argument('archive', type=Path)
    check.add_argument('--quiet', action='store_true')
    args = parser.parse_args()
    if args.command == 'create':
        create(args.stage, args.archive)
    else:
        verify(args.archive)
        if not args.quiet:
            print('Verified trial ZIP and all file hashes:', args.archive.name)
