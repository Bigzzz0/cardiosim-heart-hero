"""Independent reader for three ephemeral, synthetic, browser-downloaded workbooks."""
from pathlib import Path
import json
import sys
from openpyxl import load_workbook

def rows(sheet):
    columns, *items = sheet.values
    return [dict(zip(columns, row)) for row in items]

def main(directory, expected):
    with (directory / 'roster.xlsx').open('rb') as f:
        book = load_workbook(f, read_only=True)
        assert book.sheetnames == ['ผู้เล่น']
        players = rows(book.active)
        book.close()
    assert len(players) == 2
    by_email = {p['อีเมล']: p for p in players}
    assert set(by_email) == {p['email'] for p in expected.values()}
    for tag, mistakes in [('kku', 2), ('gmail', 0)]:
        player = expected[tag]
        roster = by_email[player['email']]
        assert roster['ครั้งที่พลาด'] == mistakes and roster['รอบการเล่น'] == 1
        with (directory / (tag + '.xlsx')).open('rb') as f:
            book = load_workbook(f, read_only=True)
            assert book.sheetnames == ['รอบการเล่น', 'ผลเคส', 'คำตอบ']
            round_rows = rows(book['รอบการเล่น'])
            assert len(round_rows) == 1
            row = round_rows[0]
            assert row['อีเมล'] == player['email'] and row['รอบที่'] == 1
            assert row['พลาดจากเหตุการณ์ที่ซิงก์ (ครั้ง)'] == mistakes
            assert row['เหตุการณ์ที่ซิงก์ (ครั้ง)'] == roster['เหตุการณ์']
            assert row['คะแนนก่อนเรียน (เต็ม 10)'] == player['score']
            answers = rows(book['คำตอบ'])
            assert all(a['อีเมล'] == player['email'] and a['รอบที่'] == 1 for a in answers)
            quiz = {str(a['ข้อ']): a['คำตอบ'] for a in answers if a['แบบประเมิน'] == 'ก่อนเรียน'}
            assert len(quiz) == 10 and quiz == player['answers']
            book.close()
    print('PASS compiled UI → 3 XLSX opened by openpyxl; 2 KKU mistakes, 0 Gmail, 0 Guest rows; all 20 pretest answers and both round scores reconcile.')

if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Workbook validation requires Python assertions (do not use -O)')
    main(Path(sys.argv[1]), json.load(sys.stdin))
