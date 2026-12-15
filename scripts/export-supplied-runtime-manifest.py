"""Record reviewed public image provenance. Unknown groups fail closed."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'art/medical-illustration/raw'


def source_for(path):
    name = path.name
    relative = path.relative_to(ROOT / 'public').as_posix()
    if relative.startswith('assets/exam/'):
        return ROOT / 'เนื้อหาsimulation/course/quiz-final.docx', 'medical-illustration'
    if relative.startswith('assets/bedside-media/'):
        original = path.stem + '.mov' if path.stem in {'af', 'nsr', 'st', 'vt'} else name
        return ROOT / 'เนื้อหาsimulation/bedside-media' / original, 'medical-illustration'
    if relative == 'favicon.ico' or relative.startswith('icons/'):
        return ROOT / 'art/branding/cardiosim-icon.webp', 'user-supplied-branding'
    if relative.startswith('assets/clinical-handover/'):
        source = '03_รับข้อมูลผู้ป่วย_แก้.ai'
    elif relative.startswith('assets/ecg/'):
        source = '04_EKG_แก้.ai'
    elif relative == 'assets/environments/patient-room.webp' or relative == 'assets/props/nurse-character.webp' or relative == 'assets/patients/patient-character.webp':
        source = '03_รับข้อมูลผู้ป่วย_แก้.ai'
    elif relative == 'assets/environments/case-selection-bg.webp':
        source = '02_Case_แก้.ai'
    elif relative.startswith('assets/patients/patient-case-02'):
        source = 'Patient_แยกเลเยอร์คนไข้.psd'
    elif relative.startswith(('assets/ui/', 'game/medical-illustration/')):
        if name.startswith('patient-case-02'):
            source = 'Patient_แยกเลเยอร์คนไข้.psd'
        elif name == 'patient-room.webp':
            source = '03_รับข้อมูลผู้ป่วย_แก้.ai'
        elif name == 'login.webp':
            source = '01_Login_แก้.ai'
        elif name.startswith(('case-', 'case-board')):
            source = '02_Case_แก้.ai'
        elif name == 'certificate-frame.webp':
            return ROOT / 'เนื้อหาsimulation/เกียรติบัตรCardiosim heart hero simulation .pdf', 'user-supplied-branding'
        else:
            assert name.startswith(('cover', 'start-', 'btn-', 'logo')), f'Unreviewed UI image: {relative}'
            source = '01_ปกเกม_แก้.ai'
    else:
        raise ValueError(f'Unreviewed public image: {relative}')
    return RAW / source, 'medical-illustration'


def main():
    import sys
    media_only = '--bedside-media' in sys.argv
    existing = json.loads((ROOT / 'docs/supplied-runtime-assets.json').read_text(encoding='utf-8')) if media_only else []
    records = [item for item in existing if not item['file'].startswith('/assets/bedside-media/')]
    hashes = {}
    directory = ROOT / 'public/assets/bedside-media' if media_only else ROOT / 'public'
    for path in sorted(directory.rglob('*')):
        if path.suffix.lower() not in {'.webp', '.png', '.jpg', '.jpeg', '.svg', '.ico'}:
            continue
        source, provider = source_for(path)
        if source not in hashes:
            hashes[source] = hashlib.sha256(source.read_bytes()).hexdigest()
        records.append({'file': '/' + path.relative_to(ROOT / 'public').as_posix(), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'source': source.relative_to(ROOT).as_posix(), 'sourceSha256': hashes[source], 'provider': provider})
    if media_only:
        for asset in [ROOT / 'public/assets/audio/fancy-pop.mp3', *sorted(directory.glob('*.mp3')), *sorted(directory.glob('*.mp4'))]:
            url = '/' + asset.relative_to(ROOT / 'public').as_posix()
            records = [r for r in records if r['file'] != url]
            source = ROOT / 'เนื้อหาsimulation/bedside-media' / (asset.stem + '.mov') if asset.suffix == '.mp4' else asset
            records.append(dict(file=url, sha256=hashlib.sha256(asset.read_bytes()).hexdigest(),
                                source=source.relative_to(ROOT).as_posix(), sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                                provider='existing-audio' if asset.name == 'fancy-pop.mp3' else 'supplied-media'))
    (ROOT / 'docs/supplied-runtime-assets.json').write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Recorded {len(records)} public images; no generated or third-party pack assets')


if __name__ == '__main__':
    main()
