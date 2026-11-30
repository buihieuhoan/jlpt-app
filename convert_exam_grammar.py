"""Dựng bộ đề luyện 言語知識（文法）N3 (30 đề 2010-2025) cho app.

Chạy:  python convert_exam_grammar.py
  Đầu vào : n3_exam_grammar_content.json  ({questions, passages}: câu đề đã làm sạch, đáp án, furigana, lời giải)
  Đầu ra  : src/assets/n3_exam_grammar.json ({questions, passages})

Quy ước trong nguồn: furigana viết 漢字（よみ）; 問題1 ô trống （　　）; 問題2 bốn ô ［1］［2］［3］［4］
(ô ★ ở vị trí `star`); 問題3 chỗ trống trong đoạn văn （19）…（23） (đề 7/2010 có （19a）（19b）).
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'n3_exam_grammar_content.json'
OUT = ROOT / 'src' / 'assets' / 'n3_exam_grammar.json'

KANJI = re.compile(r'[㐀-鿿豈-﫿々〆ヶ]')
BLANK = re.compile(r'（[\s　]*）|\([\s　]*\)')
SLOT = re.compile(r'［([1-4１-４])］')
GAP = re.compile(r'[（(]\s*([0-9０-９]{2})\s*([abａｂ]?)\s*[）)]')
TO_ASCII = str.maketrans('０１２３４５６７８９ａｂ', '0123456789ab')


def parse(text, star=0):
    """'昨日（きのう）、［1］［2］［3］［4］本（ほん）' -> [{t, r?}, {slot, star?}, {blank}, {gap}...]"""
    segs, i = [], 0

    def add(t, r=None):
        if not r and segs and set(segs[-1]) == {'t'}:
            segs[-1]['t'] += t
        else:
            segs.append({'t': t, 'r': r} if r else {'t': t})

    while i < len(text):
        m = BLANK.match(text, i)
        if m:
            segs.append({'blank': True})
            i = m.end()
            continue
        m = SLOT.match(text, i)
        if m:
            n = int(m.group(1).translate(TO_ASCII))
            segs.append({'slot': n, 'star': True} if n == star else {'slot': n})
            i = m.end()
            continue
        m = GAP.match(text, i)
        if m:
            segs.append({'gap': (m.group(1) + m.group(2)).translate(TO_ASCII)})
            i = m.end()
            continue
        if KANJI.match(text[i]):
            j = i
            while j < len(text) and KANJI.match(text[j]):
                j += 1
            rm = re.match(r'（([ぁ-んァ-ヶー]+)）', text[j:])
            if rm:
                add(text[i:j], rm.group(1))
                i = j + rm.end()
            else:
                add(text[i:j])
                i = j
            continue
        add(text[i])
        i += 1
    return segs


def plain(segs, star=0):
    out = []
    for s in segs:
        if s.get('blank'):
            out.append('（　　）')
        elif s.get('slot'):
            out.append('＿★＿' if s.get('star') else '＿＿＿')
        elif s.get('gap'):
            out.append(f"（{s['gap']}）")
        else:
            out.append(s['t'])
    return ''.join(out)


def norm(text):
    """Chuẩn hoá để so khớp câu có / không furigana."""
    return plain(parse(text))


def label(exam_id):
    year, month = exam_id.split('-')
    return f'Tháng {int(month)}/{year}'


def gap_fill(no, option, gaps):
    """Chữ điền vào chỗ trống của câu `no` (đề 7/2010 câu 19 có hai chỗ 19a / 19b)."""
    mine = [g for g in gaps if re.sub(r'[ab]$', '', g) == str(no)]
    if len(mine) == 2:
        m = re.match(r'^\s*[aａ]\s*(.+?)\s*[bｂ]\s*(.+?)\s*$', option)
        if m:
            return {f'{no}a': m.group(1), f'{no}b': m.group(2)}
    return {g: option for g in mine}


def main():
    data = json.loads(SRC.read_text(encoding='utf-8'))
    problems = []

    passages, gaps_of = {}, {}
    for p in data['passages']:
        ruby = parse(p.get('passage_furigana') or p['passage'])
        if plain(ruby) != norm(p['passage']):
            problems.append(f"{p['exam']}: furigana đoạn văn lệch, dùng bản không furigana")
            ruby = parse(p['passage'])
        passages[p['exam']] = {'intro': p.get('intro', ''), 'title': p.get('title', ''), 'author': p.get('author', ''),
                               'ruby': ruby, 'translation': p.get('translation', '')}
        gaps_of[p['exam']] = [s['gap'] for s in ruby if s.get('gap')]

    out = []
    for it in sorted(data['questions'], key=lambda x: (x['exam'], x['no'])):
        exam, no, mondai = it['exam'], int(it['no']), int(it['mondai'])
        star = int(it.get('star') or 0) if mondai == 2 else 0
        answer = int(it['answer']) - 1
        if mondai == 3:
            q_ruby, question = [], f'（{no}）'
        else:
            q_ruby = parse(it.get('furigana') or it['question'], star)
            if plain(q_ruby) != plain(parse(it['question'], star)):
                problems.append(f'{exam}-{no}: furigana câu đề lệch, dùng câu không furigana')
                q_ruby = parse(it['question'], star)
            question = plain(q_ruby)

        options = []
        for k, (text, furi) in enumerate(zip(it['options'], it.get('options_furigana') or it['options'])):
            segs = parse(furi)
            if plain(segs) != norm(text):
                problems.append(f'{exam}-{no}: furigana phương án {k + 1} lệch')
                segs = parse(text)
            opt = {'text': text, 'note': (it.get('option_notes') or [''] * 4)[k]}
            if any('r' in s for s in segs):
                opt['ruby'] = segs
            options.append(opt)

        entry = {
            'id': f'g{exam}-{no}', 'exam': exam, 'examLabel': label(exam), 'mondai': mondai, 'no': no,
            'question': question, 'questionRuby': q_ruby, 'options': options, 'answer': answer,
            'grammar': it.get('grammar', ''), 'grammarVi': it.get('grammar_vi', ''),
            'translation': it.get('translation', ''), 'explanation': it.get('explanation', ''), 'full': it.get('full', ''),
        }
        if it.get('lesson'):
            entry['lesson'] = it['lesson']
        if mondai == 2:
            order = [int(x) - 1 for x in it['order']]
            if sorted(order) != [0, 1, 2, 3] or not 1 <= star <= 4 or order[star - 1] != answer:
                problems.append(f'{exam}-{no}: thứ tự / ô ★ không khớp đáp án')
            if sum(1 for s in q_ruby if s.get('slot')) != 4:
                problems.append(f'{exam}-{no}: câu đề không đủ 4 ô')
            entry['order'] = order
        # 問題1 thường có 1 ô trống; vài câu có 2 ô cùng điền một từ (vd 12/2020 câu 2: か…か)
        if mondai == 1 and not any(s.get('blank') for s in q_ruby):
            problems.append(f'{exam}-{no}: câu đề 問題1 không có ô trống')
        if mondai == 3:
            if exam not in passages:
                problems.append(f'{exam}-{no}: thiếu đoạn văn')
            fill = gap_fill(no, options[answer]['text'], gaps_of.get(exam, []))
            if not fill:
                problems.append(f'{exam}-{no}: không thấy chỗ trống （{no}） trong đoạn văn')
            entry['gapFill'] = fill
        out.append(entry)

    OUT.write_text(json.dumps({'questions': out, 'passages': passages}, ensure_ascii=False, separators=(',', ':')),
                   encoding='utf-8')
    exams = sorted({e['exam'] for e in out})
    print(f'{len(out)} câu, {len(exams)} đề, {len(passages)} đoạn văn -> {OUT.relative_to(ROOT)}')
    print('\n'.join(problems) if problems else 'Không có lỗi: furigana, ô trống, thứ tự 問題2 và chỗ trống 問題3 đều khớp.')


if __name__ == '__main__':
    main()
