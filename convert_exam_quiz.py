"""Dựng bộ đề luyện 言語知識（文字・語彙）N3 (30 đề 2010-2025) cho app.

Chạy:  python convert_exam_quiz.py
  Đầu vào : n3_exam_vocab_content.json  (câu hỏi + đáp án + furigana + lời giải, đã soát)
  Đầu ra  : src/assets/n3_exam_vocab.json

Furigana trong nguồn viết dạng 漢字（かんじ）; phần gạch chân bọc 【】; ô trống （　　）.
問題1 hỏi cách đọc nên câu đề có 2 bản: bản làm bài ẩn furigana của phần gạch chân,
bản sau khi trả lời hiện đủ. 問題2: furigana đáp án chỉ hiện sau khi trả lời (app xử lý).
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'n3_exam_vocab_content.json'
OUT = ROOT / 'src' / 'assets' / 'n3_exam_vocab.json'

KANJI = re.compile(r'[㐀-鿿豈-﫿々〆ヶ]')
KANA_ONLY = re.compile(r'^[ぁ-んァ-ヶー]+$')
BLANK = re.compile(r'（[\s　]*）|\([\s　]*\)')


def parse(text):
    """'【郵便（ゆうびん）】が届（とど）いた' -> [{t, r?, hl?}, ...]; ô trống -> {blank: true}."""
    segs, i, hl = [], 0, False

    def add(t, r=None):
        seg = {'t': t}
        if r:
            seg['r'] = r
        if hl:
            seg['hl'] = 1
        if not r and segs and 'r' not in segs[-1] and 'blank' not in segs[-1] and segs[-1].get('hl') == seg.get('hl'):
            segs[-1]['t'] += t
        else:
            segs.append(seg)

    while i < len(text):
        ch = text[i]
        if ch == '【':
            hl = True
            i += 1
            continue
        if ch == '】':
            hl = False
            i += 1
            continue
        m = BLANK.match(text, i)
        if m:
            segs.append({'blank': True})
            i = m.end()
            continue
        if KANJI.match(ch):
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
        add(ch)
        i += 1
    return segs


def plain(segs):
    return ''.join('（　　）' if s.get('blank') else s['t'] for s in segs)


def strip_marks(text):
    return BLANK.sub('（　　）', text.replace('【', '').replace('】', ''))


def label(exam_id):
    year, month = exam_id.split('-')
    return f'Tháng {int(month)}/{year}'


def main():
    items = json.loads(SRC.read_text(encoding='utf-8'))
    out, problems = [], []
    for it in items:
        q_full = parse(it.get('furigana') or it['question'])
        if plain(q_full) != strip_marks(it['question']):
            problems.append(f"{it['id']}: furigana câu đề lệch, dùng câu không furigana")
            q_full = parse(it['question'])
        # 問題1: ẩn cách đọc của phần gạch chân khi đang làm bài (đó chính là đáp án)
        q_play = [{k: v for k, v in s.items() if not (k == 'r' and s.get('hl'))} for s in q_full] \
            if it['mondai'] == 1 else q_full

        options = []
        for k, (text, furi) in enumerate(zip(it['options'], it.get('options_furigana') or it['options'])):
            segs = parse(furi)
            if plain(segs) != strip_marks(text):
                problems.append(f"{it['id']}: furigana phương án {k + 1} lệch")
                segs = parse(text)
            opt = {'text': text, 'note': (it.get('option_notes') or [''] * 4)[k]}
            if any('r' in s for s in segs):
                opt['ruby'] = segs
            options.append(opt)

        answer = int(it.get('fix_answer') or it['answer']) - 1
        entry = {
            'id': it['id'], 'exam': it['exam'], 'examLabel': label(it['exam']), 'mondai': it['mondai'], 'no': it['no'],
            'question': strip_marks(it['question']), 'questionRuby': q_play, 'options': options, 'answer': answer,
            'word': it['word'], 'reading': it['reading'], 'translation': it.get('translation', ''),
            'explanation': it.get('explanation', ''),
        }
        if q_play is not q_full:
            entry['questionRubyRevealed'] = q_full
        if it.get('paraphrase'):
            entry['paraphrase'] = it['paraphrase']
        out.append(entry)

    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    exams = sorted({e['exam'] for e in out})
    print(f'{len(out)} câu, {len(exams)} đề -> {OUT.relative_to(ROOT)}')
    print('\n'.join(problems) if problems else 'Furigana khớp toàn bộ câu đề và phương án.')


if __name__ == '__main__':
    main()
