"""Build a local *pending* clinical and media review packet, never an approval."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / 'docs/clinical-review'
CONTROL_FILES = {'TRIAL_README.md', 'play-trial.py', 'trial-manifest.json'}
MEDIA = {'.webp', '.jpg', '.jpeg', '.png', '.svg', '.gif', '.ico', '.avif',
         '.mp4', '.webm', '.mp3', '.ogg', '.wav', '.woff', '.woff2', '.pdf'}
REVIEW_FILES = ('review-checklist.csv', 'content-snapshot.json', 'findings.md',
                'questions.md', 'references.md', 'knowledge-topics.md')


def run(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def digest(path):
    hasher = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(65536), b''):
            hasher.update(block)
    return hasher.hexdigest()


def save_csv(path, fields, rows):
    with path.open('x', encoding='utf-8-sig', newline='') as out:
        writer = csv.DictWriter(out, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def build(archive, out):
    if out == ROOT or ROOT in out.parents or out.exists():
        raise ValueError('Choose a NEW review directory outside the checkout.')
    if run('git', 'diff', '--name-only') or run('git', 'ls-files', '--others', '--exclude-standard'):
        raise ValueError('Unstaged or untracked inputs: stage the candidate files first.')
    revision, tree = run('git', 'rev-parse', 'HEAD'), run('git', 'write-tree')
    run('node', 'scripts/check-clinical-review.mjs')
    run(sys.executable, 'scripts/qa/trial_zip.py', 'verify', str(archive), '--quiet')
    with ZipFile(archive) as z:
        manifest = json.loads(z.read('trial-manifest.json'))
    if manifest['revision'] != revision:
        raise ValueError('ZIP base commit differs from this checkout. Use the tested build and its sources.')
    hashes = manifest['hashes']
    # A pre-existing dist may be stale even when HEAD and artifact headers agree.
    # Build once more into a disposable directory; never replace the tested dist.
    with TemporaryDirectory(prefix='cardiosim-review-build-') as tmp:
        dist = Path(tmp) / 'dist'
        run('node', './node_modules/vite/bin/vite.js', 'build', '--outDir', str(dist))
        built = {p.relative_to(dist).as_posix(): digest(p) for p in dist.rglob('*') if p.is_file()}
    if not built or built != {k: v for k, v in hashes.items() if k not in CONTROL_FILES}:
        raise ValueError('ZIP runtime files differ from a fresh build. Use the tested sources and build environment.')
    if tree != run('git', 'write-tree') or run('git', 'diff', '--name-only') or run(
            'git', 'ls-files', '--others', '--exclude-standard'):
        raise ValueError('Candidate changed during review preparation; restart from one version.')
    with (DOCS / 'review-checklist.csv').open(encoding='utf-8-sig', newline='') as source:
        rows = list(csv.DictReader(source))
    if (len(rows) != 40 or len({r['review_id'] for r in rows}) != 40
            or any(r['status'] != 'pending' or any(r[k].strip() for k in (
                'reviewer_name', 'reviewer_credentials', 'review_date', 'decision',
                'approved_wording_or_key', 'evidence_or_local_protocol', 'notes')) for r in rows)):
        raise ValueError('Expected the blank 40-row checklist. Keep completed decisions in a private revision-specific copy.')
    images = {row['file'].lstrip('/'): row for row in
              json.loads((ROOT / 'docs/supplied-runtime-assets.json').read_text(encoding='utf-8'))}
    media_rows = []
    for name, sha in sorted(built.items()):
        suffix = Path(name).suffix.lower()
        if suffix not in MEDIA:
            continue
        entry = images.get(name)
        if entry and entry['sha256'] != sha:
            raise ValueError(f'Media hash differs from supplied image manifest: {name}')
        source = entry['source'] if entry else ''
        if name.startswith('assets/achievement-') and suffix == '.jpg':
            source = 'src/course/achievement.jpg'
            category = 'printable-certificate-brand'
        elif 'certificate' in name or 'logo' in name or suffix == '.ico':
            category = 'branding-or-identity'
        elif name.startswith('assets/bedside-media/') and suffix == '.mp4':
            category = 'ECG-video'
        elif suffix in {'.mp3', '.ogg', '.wav'}:
            category = 'audio'
        else:
            category = 'visual-or-other-media'
        media_rows.append(dict(file=name, sha256=sha, category=category, source_reference=source,
                               rights_status='pending'))
    out.mkdir(mode=0o700, parents=False, exist_ok=False)
    for name in REVIEW_FILES:
        shutil.copyfile(DOCS / name, out / name)
    save_csv(out / 'media-rights.csv', ['file', 'sha256', 'category', 'source_reference',
             'rights_status', 'rights_holder', 'permitted_use_and_audience', 'limits_or_expiry',
             'evidence_reference', 'reviewer', 'review_date', 'decision'], media_rows)
    save_csv(out / 'course-decision.csv', ['question', 'demo_behavior', 'status', 'approved_scope_or_rule',
             'reviewer', 'role', 'date', 'evidence_reference'], [
        dict(question=q, demo_behavior=b, status='pending') for q, b in [
            ('ความหมายและอำนาจผู้ออกใบ', 'ใบจบกิจกรรมทดลอง ไม่ใช่การรับรองสมรรถนะ'),
            ('จำนวนเคสที่ต้องจบ', 'อย่างน้อย 1 เคสที่มีคะแนนจำลอง'),
            ('คะแนนขั้นต่ำ', 'ไม่มีเกณฑ์ผ่านขั้นต่ำ ค่าเฉลี่ยจะแสดงเมื่อมีคะแนนทั้งสองเคส'),
            ('แบบประเมินที่ต้องส่ง', 'ก่อนเรียน หลังเรียน ความมั่นใจก่อนและหลัง และความพึงพอใจ'),
            ('สิทธิ์ใช้ชื่อ/ตราสถาบันและเผยแพร่ใบ', 'มีภาพเกียรติบัตรในเดโม่ ไม่ใช่หลักฐานอนุญาตเผยแพร่')]])
    data = dict(status='pending-human-review', baseCommit=revision, candidateGitTree=tree,
                zipName=archive.name, zipSha256=digest(archive),
                clinicalSourceSnapshotSha256=digest(DOCS / 'content-snapshot.json'),
                clinicalChecklistSha256=digest(DOCS / 'review-checklist.csv'),
                clinicalRows=len(rows), mediaRows=len(media_rows),
                use='trial-and-review; no clinical, grading, institutional or distribution approval')
    (out / 'candidate.json').write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    (out / 'START-HERE.txt').write_text(
        'ชุดส่งตรวจเท่านั้น ยังไม่ได้อนุมัติให้เผยแพร่ ตัดเกรด หรือออกใบทางการ\n'
        '1. ผู้ดูแลรุ่นเทียบ ZIP SHA-256 กับ candidate.json ก่อนส่งให้ผู้ตรวจ\n'
        '2. ผู้เชี่ยวชาญกรอกสำเนา review-checklist.csv ตาม reviewer_role พร้อมมติและหลักฐานรายแถว\n'
        '3. เจ้าของหลักสูตรกรอก course-decision.csv เพื่อระบุเกณฑ์และขอบเขตการใช้ใบ\n'
        '4. ผู้ดูแลสิทธิ์กรอก media-rights.csv และตรวจสิทธิ์ใช้ชื่อสถาบันและสื่อภายนอกเพิ่มเติม\n'
        '5. เก็บสำเนาที่กรอกแล้วแยกจาก Git และเว็บไซต์ ไม่เผยแพร่หลักฐานส่วนบุคคล\n',
        encoding='utf-8')
    print(f'Prepared pending packet: {len(rows)} clinical rows, {len(media_rows)} shipped media files; no approvals recorded.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('trial_zip', type=Path)
    parser.add_argument('new_output_directory', type=Path)
    args = parser.parse_args()
    try:
        build(args.trial_zip.resolve(), args.new_output_directory.resolve())
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f'Review packet not prepared: {exc}\n')
